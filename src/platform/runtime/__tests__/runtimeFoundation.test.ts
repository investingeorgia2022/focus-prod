/**
 * @fileoverview Unit and security-boundary tests for FOCUS Phase 1 trusted runtime
 * foundation (`src/platform/runtime/`).
 *
 * Uses a strictly test-local transactional in-memory DocumentStorePort harness
 * implementing Firestore `.create()`, `.set()`, `.update()`, `.get()`, `.list()`,
 * and retry-capable `runTransaction()` semantics. Zero Firebase SDK, zero network
 * calls, and zero production credentials or seed records are created.
 *
 * Run via: `npx tsx src/platform/runtime/__tests__/runtimeFoundation.test.ts`
 */

import { ACCESS_DOMAINS } from '../../access/domains';
import { SCHOOL_PERMISSIONS, WORK_PERMISSIONS } from '../../access/permissions';
import { PLATFORM_ROLES, SCHOOL_ROLES, WORK_ROLES } from '../../access/roles';
import {
  FIRESTORE_COLLECTIONS,
  SCHOOL_SUBCOLLECTIONS,
  WORK_SUBCOLLECTIONS,
  buildOrganizationMembershipPath,
  buildSchoolDocumentPath,
  buildWorkDocumentPath,
} from '../../database/collections';
import {
  PLATFORM_IDEMPOTENCY_OPERATIONS,
  SchoolFocusSessionDoc,
  WORKSPACE_IDEMPOTENCY_OPERATIONS,
  WorkFocusSessionDoc,
} from '../../database/schemas/focusAndRewards';
import {
  OrganizationDoc,
  OrganizationMembershipDoc,
  UserDoc,
} from '../../database/schemas/identity';
import { ORGANIZATION_STATUSES, ORGANIZATION_TYPES } from '../../organizations/types';
import {
  AtomicIdempotencyCoordinator,
  ClockPort,
  DocumentStorePort,
  IdGeneratorPort,
  RuntimeAuditService,
  RuntimeOrganizationService,
  RuntimeRbacCatalogReader,
  RuntimeServiceError,
  TransactionContextPort,
  TrustedSecurityGuard,
  WorkspaceCollectionTenantGateway,
  buildValidatedRbacCatalogDocs,
  canonicalSerialize,
  sha256Hex,
} from '../index';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (expected: ${String(expected)}, actual: ${String(actual)})`
    );
  }
}

async function runTest(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`PASS: ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, error: message });
    console.error(`FAIL: ${name} -> ${message}`);
  }
}

/**
 * Test-only transactional document store implementing optimistic lock & `.create()`
 * uniqueness semantics matching Firestore Admin SDK transactions.
 */
class InMemoryTransactionalStore implements DocumentStorePort {
  private readonly docs = new Map<string, string>();
  private txDepth = 0;

  seedRaw(documentPath: string, doc: unknown): void {
    this.docs.set(documentPath, JSON.stringify(doc));
  }

  readRaw<T>(documentPath: string): T | null {
    const raw = this.docs.get(documentPath);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async get<T>(documentPath: string): Promise<T | null> {
    return this.readRaw<T>(documentPath);
  }

  async list<T>(collectionPath: string): Promise<readonly T[]> {
    const prefix = `${collectionPath}/`;
    const matched: T[] = [];
    for (const [path, raw] of this.docs.entries()) {
      if (path.startsWith(prefix)) {
        const remainder = path.slice(prefix.length);
        if (!remainder.includes('/')) {
          matched.push(JSON.parse(raw) as T);
        }
      }
    }
    return matched;
  }

  async runTransaction<TResult>(
    fn: (tx: TransactionContextPort) => Promise<TResult>
  ): Promise<TResult> {
    if (this.txDepth > 0) {
      throw new Error('Nested runTransaction calls are forbidden.');
    }
    this.txDepth += 1;
    const staging = new Map<string, string>(this.docs);
    const tx: TransactionContextPort = {
      get: async <T>(documentPath: string): Promise<T | null> => {
        const raw = staging.get(documentPath);
        return raw ? (JSON.parse(raw) as T) : null;
      },
      list: async <T>(collectionPath: string): Promise<readonly T[]> => {
        const prefix = `${collectionPath}/`;
        const matched: T[] = [];
        for (const [path, raw] of staging.entries()) {
          if (path.startsWith(prefix) && !path.slice(prefix.length).includes('/')) {
            matched.push(JSON.parse(raw) as T);
          }
        }
        return matched;
      },
      create: async <T>(documentPath: string, doc: T): Promise<void> => {
        if (staging.has(documentPath)) {
          throw new RuntimeServiceError(
            'CONFLICT',
            `Document already exists at "${documentPath}".`
          );
        }
        staging.set(documentPath, JSON.stringify(doc));
      },
      set: async <T>(documentPath: string, doc: T): Promise<void> => {
        staging.set(documentPath, JSON.stringify(doc));
      },
      update: async <T extends Record<string, unknown>>(
        documentPath: string,
        patch: Partial<T>
      ): Promise<void> => {
        const raw = staging.get(documentPath);
        if (!raw) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Document does not exist at "${documentPath}".`
          );
        }
        const current = JSON.parse(raw) as Record<string, unknown>;
        staging.set(documentPath, JSON.stringify({ ...current, ...patch }));
      },
    };

    try {
      const result = await fn(tx);
      this.docs.clear();
      for (const [k, v] of staging.entries()) {
        this.docs.set(k, v);
      }
      return result;
    } finally {
      this.txDepth -= 1;
    }
  }
}

const NOW = '2026-11-24T18:30:00Z';
const LATER = '2026-11-24T18:31:00Z';

function createClock(initial = LATER): ClockPort {
  return { nowIso: () => initial };
}

function createIdGen(): IdGeneratorPort {
  let seq = 0;
  return {
    nextId: (prefix = 'id') => {
      seq += 1;
      return `${prefix}-${seq}`;
    },
  };
}

function seedFixtureStore(): InMemoryTransactionalStore {
  const store = new InMemoryTransactionalStore();

  const platformOrg: OrganizationDoc = {
    id: 'platform-root',
    type: ORGANIZATION_TYPES.PLATFORM,
    domain: ACCESS_DOMAINS.PLATFORM,
    name: 'FOCUS Platform Root',
    countryCode: 'IL',
    status: ORGANIZATION_STATUSES.ACTIVE,
    settings: {
      defaultLocale: 'en',
      supportedLocales: ['en', 'he', 'ka'],
      timezone: 'UTC',
      rtlEnabled: false,
    },
    createdAt: NOW,
    updatedAt: NOW,
    schemaVersion: 1,
  };

  const school1: OrganizationDoc = {
    id: 'school-1',
    type: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
    name: 'School One',
    countryCode: 'IL',
    status: ORGANIZATION_STATUSES.ACTIVE,
    partnerId: 'partner-il',
    settings: {
      defaultLocale: 'he',
      supportedLocales: ['he', 'en'],
      timezone: 'Asia/Jerusalem',
      rtlEnabled: true,
    },
    createdAt: NOW,
    updatedAt: NOW,
    schemaVersion: 1,
  };

  const school2: OrganizationDoc = {
    ...school1,
    id: 'school-2',
    name: 'School Two',
    partnerId: 'partner-ge',
  };

  const inactiveSchool: OrganizationDoc = {
    ...school1,
    id: 'school-inactive',
    name: 'Suspended School',
    status: ORGANIZATION_STATUSES.INACTIVE,
    partnerId: 'partner-ge',
  };

  const company1: OrganizationDoc = {
    id: 'company-1',
    type: ORGANIZATION_TYPES.COMPANY,
    domain: ACCESS_DOMAINS.WORK,
    name: 'Company One',
    countryCode: 'GE',
    status: ORGANIZATION_STATUSES.ACTIVE,
    partnerId: 'partner-ge',
    settings: {
      defaultLocale: 'ka',
      supportedLocales: ['ka', 'en'],
      timezone: 'Asia/Tbilisi',
      rtlEnabled: false,
    },
    createdAt: NOW,
    updatedAt: NOW,
    schemaVersion: 1,
  };

  store.seedRaw(`${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${platformOrg.id}`, platformOrg);
  store.seedRaw(`${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${school1.id}`, school1);
  store.seedRaw(`${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${school2.id}`, school2);
  store.seedRaw(
    `${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${inactiveSchool.id}`,
    inactiveSchool
  );
  store.seedRaw(`${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${company1.id}`, company1);

  const users: UserDoc[] = [
    {
      id: 'u-school-admin',
      displayName: 'School Admin',
      preferredLocale: 'he',
      status: 'active',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-student',
      displayName: 'Student',
      preferredLocale: 'he',
      status: 'active',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-work-admin',
      displayName: 'Company Admin',
      preferredLocale: 'ka',
      status: 'active',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-employee',
      displayName: 'Employee',
      preferredLocale: 'en',
      status: 'active',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-platform-admin',
      displayName: 'Platform Admin',
      preferredLocale: 'en',
      status: 'active',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-partner-il',
      displayName: 'Partner IL Admin',
      preferredLocale: 'he',
      status: 'active',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-suspended',
      displayName: 'Suspended User',
      preferredLocale: 'en',
      status: 'suspended',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-multi-unauth',
      displayName: 'Unauthorized Multi Role',
      preferredLocale: 'en',
      status: 'active',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
  ];
  for (const user of users) {
    store.seedRaw(`${FIRESTORE_COLLECTIONS.USERS}/${user.id}`, user);
  }

  const memberships: OrganizationMembershipDoc[] = [
    {
      id: 'u-school-admin',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      userId: 'u-school-admin',
      roles: [SCHOOL_ROLES.SCHOOL_ADMIN],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-student',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      userId: 'u-student',
      roles: [SCHOOL_ROLES.STUDENT],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school-admin',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-suspended',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      userId: 'u-suspended',
      roles: [SCHOOL_ROLES.SCHOOL_ADMIN],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-school-admin',
      organizationId: 'school-inactive',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      userId: 'u-school-admin',
      roles: [SCHOOL_ROLES.SCHOOL_ADMIN],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-multi-unauth',
      organizationId: 'school-1',
      organizationType: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      userId: 'u-multi-unauth',
      roles: [SCHOOL_ROLES.TEACHER, SCHOOL_ROLES.PSYCHOLOGIST],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school-admin',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-work-admin',
      organizationId: 'company-1',
      organizationType: ORGANIZATION_TYPES.COMPANY,
      domain: ACCESS_DOMAINS.WORK,
      userId: 'u-work-admin',
      roles: [WORK_ROLES.COMPANY_ADMIN],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-employee',
      organizationId: 'company-1',
      organizationType: ORGANIZATION_TYPES.COMPANY,
      domain: ACCESS_DOMAINS.WORK,
      userId: 'u-employee',
      roles: [WORK_ROLES.EMPLOYEE],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-work-admin',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-platform-admin',
      organizationId: 'platform-root',
      organizationType: ORGANIZATION_TYPES.PLATFORM,
      domain: ACCESS_DOMAINS.PLATFORM,
      userId: 'u-platform-admin',
      roles: [PLATFORM_ROLES.PLATFORM_ADMIN],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
    {
      id: 'u-partner-il',
      organizationId: 'platform-root',
      organizationType: ORGANIZATION_TYPES.PLATFORM,
      domain: ACCESS_DOMAINS.PLATFORM,
      userId: 'u-partner-il',
      roles: [PLATFORM_ROLES.PARTNER_ADMIN],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-platform-admin',
      partnerId: 'partner-il',
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    },
  ];

  for (const membership of memberships) {
    store.seedRaw(
      buildOrganizationMembershipPath(membership.organizationId, membership.userId),
      membership
    );
  }

  return store;
}

async function main(): Promise<void> {
  // 1. Canonical SHA-256 fingerprint determinism
  await runTest('computes FIPS 180-4 SHA-256 and key-order-invariant request fingerprints', () => {
    assertEqual(
      sha256Hex('abc'),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      'Known SHA-256 vector "abc"'
    );
    assertEqual(
      canonicalSerialize({ b: 2, a: { y: 1, x: 0 }, skipped: undefined }),
      '{"a":{"x":0,"y":1},"b":2}',
      'Canonical object serialization sorts keys and strips undefined'
    );
  });

  // 2. TrustedSecurityGuard denies unauthenticated, suspended, inactive-org, wrong-domain, and unauthorized multi-role callers
  await runTest('enforces TrustedSecurityGuard user/org/membership/RBAC/partner boundaries', async () => {
    const store = seedFixtureStore();
    const guard = new TrustedSecurityGuard('platform-root');

    // Empty caller rejected as UNAUTHENTICATED
    let errCode = '';
    try {
      await guard.requireActiveUser(store, '');
    } catch (err) {
      errCode = err instanceof RuntimeServiceError ? err.code : '';
    }
    assertEqual(errCode, 'UNAUTHENTICATED', 'Empty callerUserId rejected');

    // Suspended user rejected even if org membership is active
    errCode = '';
    try {
      await guard.authorizeOrganizationScope(
        store,
        {
          callerUserId: 'u-suspended',
          scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
        },
        [SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE]
      );
    } catch (err) {
      errCode = err instanceof RuntimeServiceError ? err.code : '';
    }
    assertEqual(errCode, 'ACCOUNT_INACTIVE', 'Suspended user rejected');

    // Inactive organization rejected even for active school admin
    errCode = '';
    try {
      await guard.authorizeOrganizationScope(
        store,
        {
          callerUserId: 'u-school-admin',
          scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-inactive' },
        },
        [SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE]
      );
    } catch (err) {
      errCode = err instanceof RuntimeServiceError ? err.code : '';
    }
    assertEqual(errCode, 'TENANT_INACTIVE', 'Inactive organization rejected');

    // Student cannot invoke school:organization:manage
    errCode = '';
    try {
      await guard.authorizeOrganizationScope(
        store,
        {
          callerUserId: 'u-student',
          scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
        },
        [SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE]
      );
    } catch (err) {
      errCode = err instanceof RuntimeServiceError ? err.code : '';
    }
    assertEqual(errCode, 'FORBIDDEN', 'Student denied organization management');

    // Corrupted multi-role membership with multiRoleAuthorized=false fails validation closed
    errCode = '';
    try {
      await guard.authorizeOrganizationScope(
        store,
        {
          callerUserId: 'u-multi-unauth',
          scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
        },
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
    } catch (err) {
      errCode = err instanceof RuntimeServiceError ? err.code : '';
    }
    assertEqual(errCode, 'VALIDATION_FAILED', 'Corrupted multiRoleAuthorized=false fails closed');

    // Valid multiRoleAuthorized=true membership still fails closed if caller disables allowMultipleRoles
    store.seedRaw(
      buildOrganizationMembershipPath('school-1', 'u-multi-unauth'),
      {
        id: 'u-multi-unauth',
        organizationId: 'school-1',
        organizationType: ORGANIZATION_TYPES.SCHOOL,
        domain: ACCESS_DOMAINS.SCHOOL,
        userId: 'u-multi-unauth',
        roles: [SCHOOL_ROLES.TEACHER, SCHOOL_ROLES.PSYCHOLOGIST],
        multiRoleAuthorized: true,
        status: 'active',
        assignedBy: 'u-school-admin',
        createdAt: NOW,
        updatedAt: NOW,
        schemaVersion: 1,
      }
    );
    errCode = '';
    try {
      await guard.authorizeOrganizationScope(
        store,
        {
          callerUserId: 'u-multi-unauth',
          scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
          allowMultipleRoles: false,
        },
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
    } catch (err) {
      errCode = err instanceof RuntimeServiceError ? err.code : '';
    }
    assertEqual(errCode, 'FORBIDDEN', 'Multi-role membership denied when caller.allowMultipleRoles=false');

    // Active school admin succeeds with matching permission
    const ok = await guard.authorizeOrganizationScope(
      store,
      {
        callerUserId: 'u-school-admin',
        scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
      },
      [SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE]
    );
    assertEqual(ok.organization.id, 'school-1', 'Authorized school admin succeeds');
  });

  // 3. OrganizationService isolation, partner scoping, audit trail & explicit Gate blocks
  await runTest('enforces OrganizationRepository isolation, audit emission on update, and fails closed on gated operations', async () => {
    const store = seedFixtureStore();
    const guard = new TrustedSecurityGuard('platform-root');
    const audit = new RuntimeAuditService({
      store,
      clock: createClock(),
      idGenerator: createIdGen(),
      guard,
    });
    const orgService = new RuntimeOrganizationService({
      store,
      clock: createClock(),
      guard,
      audit,
    });

    // School-1 admin cannot read school-2 or company-1
    const crossSchool = await orgService.findById(
      {
        callerUserId: 'u-school-admin',
        scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
      },
      'school-2'
    );
    assert(!crossSchool.ok && crossSchool.error?.code === 'FORBIDDEN', 'Cross-school findById denied');

    const crossDomain = await orgService.findById(
      {
        callerUserId: 'u-school-admin',
        scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'company-1' as string },
      },
      'company-1'
    );
    assert(
      !crossDomain.ok && crossDomain.error?.code === 'CROSS_DOMAIN_DENIED',
      'SCHOOL caller targeting company org denied with CROSS_DOMAIN_DENIED'
    );

    // Partner IL admin can list/read partner-il orgs only, denied from partner-ge orgs
    const partnerList = await orgService.listByFilter(
      {
        callerUserId: 'u-partner-il',
        scope: { domain: ACCESS_DOMAINS.PLATFORM, partnerId: 'partner-il' },
      },
      {}
    );
    assert(partnerList.ok && partnerList.data?.length === 1, 'Partner IL sees only its 1 valid org');
    assertEqual(partnerList.data?.[0].id, 'school-1', 'Partner IL only receives school-1');

    const partnerCrossRead = await orgService.findById(
      {
        callerUserId: 'u-partner-il',
        scope: { domain: ACCESS_DOMAINS.PLATFORM, partnerId: 'partner-il' },
      },
      'school-2'
    );
    assert(
      !partnerCrossRead.ok && partnerCrossRead.error?.code === 'FORBIDDEN',
      'Partner IL denied from reading partner-ge org school-2'
    );

    // Gate 2 check: Partner Admin update fails closed pending policy approval
    const partnerUpdate = await orgService.update(
      {
        callerUserId: 'u-partner-il',
        scope: { domain: ACCESS_DOMAINS.PLATFORM, partnerId: 'partner-il' },
      },
      'school-1',
      { name: 'Tampered Name' }
    );
    assert(
      !partnerUpdate.ok && partnerUpdate.error?.code === 'GATE_APPROVAL_REQUIRED',
      'Partner post-onboarding update fails closed pending Gate 2'
    );

    // Gate 1/2 check: Organization creation fails closed pending Gate approval
    const gatedCreate = await orgService.create(
      {
        callerUserId: 'u-platform-admin',
        scope: { domain: ACCESS_DOMAINS.PLATFORM },
      },
      {
        type: ORGANIZATION_TYPES.SCHOOL,
        name: 'Future School',
        countryCode: 'IL',
        settings: {
          defaultLocale: 'he',
          supportedLocales: ['he', 'en'],
          timezone: 'Asia/Jerusalem',
          rtlEnabled: true,
        },
      }
    );
    assert(
      !gatedCreate.ok && gatedCreate.error?.code === 'GATE_APPROVAL_REQUIRED',
      'Organization provisioning fails closed pending Gate 1/2'
    );

    // Authorized School Admin update succeeds, preserves immutable fields, and creates AuditLogDoc
    const validUpdate = await orgService.update(
      {
        callerUserId: 'u-school-admin',
        scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
      },
      'school-1',
      { name: 'School One Updated' }
    );
    assert(validUpdate.ok && validUpdate.data?.name === 'School One Updated', 'Authorized org update succeeds');
    assertEqual(validUpdate.data?.type, ORGANIZATION_TYPES.SCHOOL, 'Organization type remains immutable');

    const schoolAuditLogs = await audit.listScopedAuditLogs({
      callerUserId: 'u-school-admin',
      scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
    });
    assert(
      schoolAuditLogs.ok &&
        schoolAuditLogs.data?.length === 1 &&
        schoolAuditLogs.data[0].action === 'organization.updated',
      'School Admin sees exactly their org audit log'
    );

    // Work Admin cannot read School Audit Logs
    const workAdminAuditLogs = await audit.listScopedAuditLogs({
      callerUserId: 'u-work-admin',
      scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' },
    });
    assert(
      workAdminAuditLogs.ok && workAdminAuditLogs.data?.length === 0,
      'WORK Admin sees zero SCHOOL audit logs'
    );

    // Student cannot read Audit Logs at all
    const studentAuditAttempt = await audit.listScopedAuditLogs({
      callerUserId: 'u-student',
      scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
    });
    assert(
      !studentAuditAttempt.ok && studentAuditAttempt.error?.code === 'FORBIDDEN',
      'Non-admin student denied from reading auditLogs'
    );
  });

  // 4. TenantDataGateway isolates SCHOOL vs WORK & validates returned ownership
  await runTest('enforces strict SCHOOL/WORK isolation and record ownership validation in WorkspaceCollectionTenantGateway', async () => {
    const store = seedFixtureStore();
    const guard = new TrustedSecurityGuard('platform-root');

    const schoolSession: SchoolFocusSessionDoc = {
      id: 'sess-s1',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      createdBy: 'u-student',
      userId: 'u-student',
      status: 'active',
      targetDurationSeconds: 1500,
      elapsedFocusedSeconds: 100,
      startedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    };

    const workSession: WorkFocusSessionDoc = {
      id: 'sess-w1',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: 'work',
      createdBy: 'u-employee',
      userId: 'u-employee',
      status: 'active',
      targetDurationSeconds: 1500,
      elapsedFocusedSeconds: 200,
      startedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
      schemaVersion: 1,
    };

    store.seedRaw(
      buildSchoolDocumentPath('school-1', SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS, 'sess-s1'),
      schoolSession
    );
    store.seedRaw(
      buildWorkDocumentPath('company-1', WORK_SUBCOLLECTIONS.FOCUS_SESSIONS, 'sess-w1'),
      workSession
    );

    const schoolGateway = new WorkspaceCollectionTenantGateway<SchoolFocusSessionDoc>({
      store,
      guard,
      domain: ACCESS_DOMAINS.SCHOOL,
      subcollection: SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS,
      requiredPermission: SCHOOL_PERMISSIONS.DASHBOARD_VIEW,
    });

    // Authorized student reads own school workspace
    const listRes = await schoolGateway.listScopedRecords({
      callerUserId: 'u-student',
      scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
    });
    assert(listRes.ok && listRes.data?.length === 1 && listRes.data[0].id === 'sess-s1', 'School member reads school workspace');

    // WORK or PLATFORM caller rejected by SCHOOL gateway
    const workCrossAttempt = await schoolGateway.listScopedRecords({
      callerUserId: 'u-employee',
      scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' },
    });
    assert(!workCrossAttempt.ok && workCrossAttempt.error?.code === 'CROSS_DOMAIN_DENIED', 'WORK caller denied on SCHOOL gateway');

    const platformAttempt = await schoolGateway.getScopedRecordById(
      {
        callerUserId: 'u-platform-admin',
        scope: { domain: ACCESS_DOMAINS.PLATFORM },
      },
      'sess-s1'
    );
    assert(!platformAttempt.ok && platformAttempt.error?.code === 'CROSS_DOMAIN_DENIED', 'Platform caller denied on workspace gateway');

    // Corrupted/injected cross-tenant record inside schoolWorkspaces/school-1 fails closed
    store.seedRaw(
      buildSchoolDocumentPath('school-1', SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS, 'sess-tampered'),
      { ...workSession, id: 'sess-tampered' }
    );
    const tamperedRead = await schoolGateway.getScopedRecordById(
      {
        callerUserId: 'u-student',
        scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
      },
      'sess-tampered'
    );
    assert(!tamperedRead.ok && tamperedRead.error?.code === 'CROSS_DOMAIN_DENIED', 'Cross-domain document stored under wrong workspace rejected');

    const workGateway = new WorkspaceCollectionTenantGateway<WorkFocusSessionDoc>({
      store,
      guard,
      domain: ACCESS_DOMAINS.WORK,
      subcollection: WORK_SUBCOLLECTIONS.FOCUS_SESSIONS,
      requiredPermission: WORK_PERMISSIONS.DASHBOARD_VIEW,
    });
    const workRead = await workGateway.getScopedRecordById(
      {
        callerUserId: 'u-employee',
        scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' },
      },
      'sess-w1'
    );
    assert(workRead.ok && workRead.data?.id === 'sess-w1', 'Employee reads work workspace cleanly');
  });

  // 5. AtomicIdempotencyCoordinator: all 7 operations, exact replay deduplication, caller & payload conflict detection
  await runTest('enforces AtomicIdempotencyCoordinator across all 7 operations and blocks caller/payload replay conflicts', async () => {
    const store = seedFixtureStore();
    const coordinator = new AtomicIdempotencyCoordinator();

    // Workspace operations (all 4)
    for (const op of Object.values(WORKSPACE_IDEMPOTENCY_OPERATIONS)) {
      let executions = 0;
      const first = await store.runTransaction((tx) =>
        coordinator.executeWorkspaceOperation(
          tx,
          {
            operation: op,
            idempotencyKey: `idem-${op}-1`,
            organizationId: 'school-1',
            domain: 'school',
            userId: 'u-student',
            callerUserId: 'u-school-admin',
            callerDomain: 'school',
            payload: { action: op, seq: 1 },
            nowIso: NOW,
          },
          async () => {
            executions += 1;
            return { targetDocumentId: `target-${op}-1`, result: 'created' };
          }
        )
      );
      assert(!first.deduplicated && executions === 1, `First execution runs once for ${op}`);

      // Identical retry deduplicates cleanly (keys in different order -> identical fingerprint)
      const retry = await store.runTransaction((tx) =>
        coordinator.executeWorkspaceOperation(
          tx,
          {
            operation: op,
            idempotencyKey: `idem-${op}-1`,
            organizationId: 'school-1',
            domain: 'school',
            userId: 'u-student',
            callerUserId: 'u-school-admin',
            callerDomain: 'school',
            payload: { seq: 1, action: op },
            nowIso: LATER,
          },
          async () => {
            executions += 1;
            return { targetDocumentId: `target-${op}-1`, result: 'should-not-run' };
          }
        )
      );
      assert(retry.deduplicated && executions === 1, `Identical retry deduplicates cleanly for ${op}`);

      // Different caller reusing the same idempotencyKey throws IDEMPOTENCY_KEY_CONFLICT
      let conflictCode = '';
      try {
        await store.runTransaction((tx) =>
          coordinator.executeWorkspaceOperation(
            tx,
            {
              operation: op,
              idempotencyKey: `idem-${op}-1`,
              organizationId: 'school-1',
              domain: 'school',
              userId: 'u-student',
              callerUserId: 'u-other-caller',
              callerDomain: 'school',
              payload: { action: op, seq: 1 },
              nowIso: LATER,
            },
            async () => ({ targetDocumentId: 'x', result: 'x' })
          )
        );
      } catch (err) {
        conflictCode = err instanceof RuntimeServiceError ? err.code : '';
      }
      assertEqual(conflictCode, 'IDEMPOTENCY_KEY_CONFLICT', `Different caller rejected on ${op}`);

      // Same caller modifying payload with same key throws IDEMPOTENCY_KEY_CONFLICT
      conflictCode = '';
      try {
        await store.runTransaction((tx) =>
          coordinator.executeWorkspaceOperation(
            tx,
            {
              operation: op,
              idempotencyKey: `idem-${op}-1`,
              organizationId: 'school-1',
              domain: 'school',
              userId: 'u-student',
              callerUserId: 'u-school-admin',
              callerDomain: 'school',
              payload: { action: op, seq: 999 },
              nowIso: LATER,
            },
            async () => ({ targetDocumentId: 'x', result: 'x' })
          )
        );
      } catch (err) {
        conflictCode = err instanceof RuntimeServiceError ? err.code : '';
      }
      assertEqual(conflictCode, 'IDEMPOTENCY_KEY_CONFLICT', `Mutated payload rejected on ${op}`);
    }

    // Platform operations (all 3)
    for (const op of Object.values(PLATFORM_IDEMPOTENCY_OPERATIONS)) {
      let executions = 0;
      const first = await store.runTransaction((tx) =>
        coordinator.executePlatformOperation(
          tx,
          {
            operation: op,
            idempotencyKey: `plat-${op}-1`,
            organizationId: 'school-1',
            organizationType: 'school',
            domain: 'school',
            callerUserId: 'u-platform-admin',
            callerDomain: 'platform',
            payload: { op, target: 'school-1' },
            nowIso: NOW,
          },
          async () => {
            executions += 1;
            return { targetDocumentId: 'school-1', result: 'done' };
          }
        )
      );
      assert(!first.deduplicated && executions === 1, `First platform op executes once for ${op}`);

      const retry = await store.runTransaction((tx) =>
        coordinator.executePlatformOperation(
          tx,
          {
            operation: op,
            idempotencyKey: `plat-${op}-1`,
            organizationId: 'school-1',
            organizationType: 'school',
            domain: 'school',
            callerUserId: 'u-platform-admin',
            callerDomain: 'platform',
            payload: { target: 'school-1', op },
            nowIso: LATER,
          },
          async () => {
            executions += 1;
            return { targetDocumentId: 'school-1', result: 'should-not-run' };
          }
        )
      );
      assert(retry.deduplicated && executions === 1, `Platform retry deduplicates cleanly for ${op}`);
    }
  });

  // 6. RBAC Catalog builder & reader parity
  await runTest('validates and reads RBAC catalog documents for active users only', async () => {
    const store = seedFixtureStore();
    const guard = new TrustedSecurityGuard('platform-root');
    const catalog = buildValidatedRbacCatalogDocs(NOW);

    assertEqual(catalog.roles.length, 12, 'Builds all 12 authoritative role docs (6 SCHOOL + 3 WORK + 3 PLATFORM)');
    assert(catalog.permissions.length >= 23, 'Builds all permission definitions');

    for (const r of catalog.roles) {
      store.seedRaw(`${FIRESTORE_COLLECTIONS.ROLE_DEFINITIONS}/${r.id}`, r);
    }
    for (const p of catalog.permissions) {
      store.seedRaw(`${FIRESTORE_COLLECTIONS.PERMISSION_DEFINITIONS}/${p.id}`, p);
    }

    const reader = new RuntimeRbacCatalogReader({ store, guard });
    const rolesRes = await reader.listRoleDefinitions({ callerUserId: 'u-student' });
    assert(rolesRes.ok && rolesRes.data?.length === 12, 'Active user can read validated role definitions');

    const suspendedAttempt = await reader.listPermissionDefinitions({
      callerUserId: 'u-suspended',
    });
    assert(
      !suspendedAttempt.ok && suspendedAttempt.error?.code === 'ACCOUNT_INACTIVE',
      'Suspended user cannot read RBAC catalogs'
    );
  });

  const failed = results.filter((r) => !r.passed);
  console.log(
    `\nCompleted ${results.length} runtime foundation tests: ${results.length - failed.length} passed, ${failed.length} failed.`
  );

  if (failed.length > 0) {
    throw new Error(
      `Runtime foundation tests failed (${failed.length}): ${failed
        .map((f) => f.name)
        .join(', ')}`
    );
  }
}

void main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
