/**
 * @fileoverview Comprehensive Phase 2 unit and security-boundary tests for
 * `RuntimeSchoolStructureService` (SCHOOL) and `RuntimeCompanyStructureService` (WORK).
 *
 * Uses a strictly test-local optimistic-snapshot transactional store implementing
 * `DocumentStorePort` conflict detection (`.create()` uniqueness and write-skew
 * version checks on `runTransaction()`). Zero Firebase SDK, zero network calls,
 * and zero production secrets or live records exist.
 *
 * Run via: `npx tsx src/platform/runtime/__tests__/structures.test.ts`
 */

import { ACCESS_DOMAINS } from '../../access/domains';
import { SCHOOL_ROLES, WORK_ROLES } from '../../access/roles';
import {
  FIRESTORE_COLLECTIONS,
  SCHOOL_SUBCOLLECTIONS,
  WORK_SUBCOLLECTIONS,
  buildOrganizationMembershipPath,
  buildParentStudentLinkId,
  buildSchoolDocumentPath,
  buildWorkDocumentPath,
} from '../../database/collections';
import {
  OrganizationDoc,
  OrganizationMembershipDoc,
  UserDoc,
} from '../../database/schemas/identity';
import { ParentStudentLinkDoc } from '../../database/schemas/structures';
import {
  SchoolCallerContext,
  WorkCallerContext,
} from '../../organizations/contracts';
import { ORGANIZATION_STATUSES, ORGANIZATION_TYPES } from '../../organizations/types';
import {
  ClockPort,
  DocumentStorePort,
  IdGeneratorPort,
  RuntimeAuditService,
  RuntimeCompanyStructureService,
  RuntimeSchoolStructureService,
  RuntimeServiceError,
  TransactionContextPort,
  TrustedSecurityGuard,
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
 * Test-only snapshot-isolated transactional store supporting concurrent async
 * `runTransaction` calls with optimistic version checks and `.create()` guards.
 */
class OptimisticTestStore implements DocumentStorePort {
  private readonly docs = new Map<string, { json: string; version: number }>();

  seedRaw(documentPath: string, doc: unknown): void {
    const prev = this.docs.get(documentPath)?.version ?? 0;
    this.docs.set(documentPath, { json: JSON.stringify(doc), version: prev + 1 });
  }

  async get<T>(documentPath: string): Promise<T | null> {
    const entry = this.docs.get(documentPath);
    return entry ? (JSON.parse(entry.json) as T) : null;
  }

  async list<T>(collectionPath: string): Promise<readonly T[]> {
    const prefix = `${collectionPath}/`;
    const matched: T[] = [];
    for (const [path, entry] of this.docs.entries()) {
      if (path.startsWith(prefix) && !path.slice(prefix.length).includes('/')) {
        matched.push(JSON.parse(entry.json) as T);
      }
    }
    return matched;
  }

  async runTransaction<TResult>(
    fn: (tx: TransactionContextPort) => Promise<TResult>
  ): Promise<TResult> {
    const snapshot = new Map<string, { json: string; version: number }>(this.docs);
    const readVersions = new Map<string, number>();
    const writes = new Map<string, { op: 'create' | 'set'; json: string }>();

    const tx: TransactionContextPort = {
      get: async <T>(documentPath: string): Promise<T | null> => {
        // Yield once so concurrent Promise.all transactions can overlap reads.
        await Promise.resolve();
        if (writes.has(documentPath)) {
          return JSON.parse(writes.get(documentPath)!.json) as T;
        }
        const snap = snapshot.get(documentPath);
        if (!readVersions.has(documentPath)) {
          readVersions.set(documentPath, snap?.version ?? 0);
        }
        return snap ? (JSON.parse(snap.json) as T) : null;
      },
      list: async <T>(collectionPath: string): Promise<readonly T[]> => {
        const prefix = `${collectionPath}/`;
        const merged = new Map<string, string>();
        for (const [path, entry] of snapshot.entries()) {
          if (path.startsWith(prefix) && !path.slice(prefix.length).includes('/')) {
            merged.set(path, entry.json);
          }
        }
        for (const [path, write] of writes.entries()) {
          if (path.startsWith(prefix) && !path.slice(prefix.length).includes('/')) {
            merged.set(path, write.json);
          }
        }
        return Array.from(merged.values()).map((raw) => JSON.parse(raw) as T);
      },
      create: async <T>(documentPath: string, doc: T): Promise<void> => {
        if (writes.has(documentPath) || snapshot.has(documentPath)) {
          throw new RuntimeServiceError(
            'CONFLICT',
            `Document already exists at "${documentPath}".`
          );
        }
        if (!readVersions.has(documentPath)) {
          readVersions.set(documentPath, snapshot.get(documentPath)?.version ?? 0);
        }
        writes.set(documentPath, { op: 'create', json: JSON.stringify(doc) });
      },
      set: async <T>(documentPath: string, doc: T): Promise<void> => {
        if (!readVersions.has(documentPath)) {
          readVersions.set(documentPath, snapshot.get(documentPath)?.version ?? 0);
        }
        writes.set(documentPath, { op: 'set', json: JSON.stringify(doc) });
      },
      update: async <T extends Record<string, unknown>>(
        documentPath: string,
        patch: Partial<T>
      ): Promise<void> => {
        const current = await tx.get<Record<string, unknown>>(documentPath);
        if (!current) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Document does not exist at "${documentPath}".`
          );
        }
        writes.set(documentPath, {
          op: 'set',
          json: JSON.stringify({ ...current, ...patch }),
        });
      },
    };

    const result = await fn(tx);

    // Commit phase: verify no read or create-target path changed since snapshot.
    for (const [path, expectedVersion] of readVersions.entries()) {
      const currentVersion = this.docs.get(path)?.version ?? 0;
      if (currentVersion !== expectedVersion) {
        throw new RuntimeServiceError(
          'CONFLICT',
          `Concurrent modification conflict detected on "${path}".`
        );
      }
    }
    for (const [path, write] of writes.entries()) {
      const current = this.docs.get(path);
      if (write.op === 'create' && current) {
        throw new RuntimeServiceError(
          'CONFLICT',
          `Concurrent create conflict on "${path}".`
        );
      }
      this.docs.set(path, {
        json: write.json,
        version: (current?.version ?? 0) + 1,
      });
    }

    return result;
  }
}

const T0 = '2026-11-24T19:00:00Z';
const T1 = '2026-11-24T19:01:00Z';

function createDeps() {
  const store = new OptimisticTestStore();
  let seq = 0;
  const clock: ClockPort = { nowIso: () => T1 };
  const idGenerator: IdGeneratorPort = {
    nextId: (prefix = 'id') => {
      seq += 1;
      return `${prefix}-${seq}`;
    },
  };
  const guard = new TrustedSecurityGuard('platform-root');
  const audit = new RuntimeAuditService({ store, clock, idGenerator, guard });
  const schoolService = new RuntimeSchoolStructureService({
    store,
    clock,
    guard,
    audit,
  });
  const companyService = new RuntimeCompanyStructureService({
    store,
    clock,
    guard,
    audit,
  });

  const orgs: OrganizationDoc[] = [
    {
      id: 'platform-root',
      type: ORGANIZATION_TYPES.PLATFORM,
      domain: ACCESS_DOMAINS.PLATFORM,
      name: 'Platform Root',
      countryCode: 'IL',
      status: ORGANIZATION_STATUSES.ACTIVE,
      settings: {
        defaultLocale: 'en',
        supportedLocales: ['en', 'he', 'ka'],
        timezone: 'UTC',
        rtlEnabled: false,
      },
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'school-1',
      type: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      name: 'School 1',
      countryCode: 'IL',
      status: ORGANIZATION_STATUSES.ACTIVE,
      settings: {
        defaultLocale: 'he',
        supportedLocales: ['he', 'en'],
        timezone: 'Asia/Jerusalem',
        rtlEnabled: true,
      },
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'school-2',
      type: ORGANIZATION_TYPES.SCHOOL,
      domain: ACCESS_DOMAINS.SCHOOL,
      name: 'School 2',
      countryCode: 'IL',
      status: ORGANIZATION_STATUSES.ACTIVE,
      settings: {
        defaultLocale: 'he',
        supportedLocales: ['he', 'en'],
        timezone: 'Asia/Jerusalem',
        rtlEnabled: true,
      },
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'company-1',
      type: ORGANIZATION_TYPES.COMPANY,
      domain: ACCESS_DOMAINS.WORK,
      name: 'Company 1',
      countryCode: 'GE',
      status: ORGANIZATION_STATUSES.ACTIVE,
      settings: {
        defaultLocale: 'ka',
        supportedLocales: ['ka', 'en'],
        timezone: 'Asia/Tbilisi',
        rtlEnabled: false,
      },
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'company-2',
      type: ORGANIZATION_TYPES.COMPANY,
      domain: ACCESS_DOMAINS.WORK,
      name: 'Company 2',
      countryCode: 'GE',
      status: ORGANIZATION_STATUSES.ACTIVE,
      settings: {
        defaultLocale: 'ka',
        supportedLocales: ['ka', 'en'],
        timezone: 'Asia/Tbilisi',
        rtlEnabled: false,
      },
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
  ];
  for (const o of orgs) {
    store.seedRaw(`${FIRESTORE_COLLECTIONS.ORGANIZATIONS}/${o.id}`, o);
  }

  const userIds = [
    ['u-school1-admin', 'active'],
    ['u-school1-teacher', 'active'],
    ['u-school1-student', 'active'],
    ['u-school1-parent', 'active'],
    ['u-school1-psych', 'active'],
    ['u-school1-social', 'active'],
    ['u-school2-student', 'active'],
    ['u-work1-admin', 'active'],
    ['u-work1-manager', 'active'],
    ['u-work1-emp', 'active'],
    ['u-work2-emp', 'active'],
    ['u-inactive-emp', 'suspended'],
    ['u-revoked-teacher', 'active'],
  ] as const;

  for (const [id, status] of userIds) {
    const user: UserDoc = {
      id,
      displayName: id,
      preferredLocale: 'en',
      status,
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    };
    store.seedRaw(`${FIRESTORE_COLLECTIONS.USERS}/${id}`, user);
  }

  const memberships: OrganizationMembershipDoc[] = [
    {
      id: 'u-school1-admin',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-school1-admin',
      roles: [SCHOOL_ROLES.SCHOOL_ADMIN],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-school1-teacher',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-school1-teacher',
      roles: [SCHOOL_ROLES.TEACHER],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school1-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-school1-student',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-school1-student',
      roles: [SCHOOL_ROLES.STUDENT],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school1-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-school1-parent',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-school1-parent',
      roles: [SCHOOL_ROLES.PARENT],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school1-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-school1-psych',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-school1-psych',
      roles: [SCHOOL_ROLES.PSYCHOLOGIST],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school1-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-school1-social',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-school1-social',
      roles: [SCHOOL_ROLES.SOCIAL_WORKER],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school1-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-revoked-teacher',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-revoked-teacher',
      roles: [SCHOOL_ROLES.TEACHER],
      multiRoleAuthorized: false,
      status: 'revoked',
      assignedBy: 'u-school1-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-school2-student',
      organizationId: 'school-2',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-school2-student',
      roles: [SCHOOL_ROLES.STUDENT],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-work1-admin',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: 'work',
      userId: 'u-work1-admin',
      roles: [WORK_ROLES.COMPANY_ADMIN],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-work1-manager',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: 'work',
      userId: 'u-work1-manager',
      roles: [WORK_ROLES.MANAGER],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-work1-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-work1-emp',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: 'work',
      userId: 'u-work1-emp',
      roles: [WORK_ROLES.EMPLOYEE],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-work1-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-inactive-emp',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: 'work',
      userId: 'u-inactive-emp',
      roles: [WORK_ROLES.EMPLOYEE],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-work1-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-work2-emp',
      organizationId: 'company-2',
      organizationType: 'company',
      domain: 'work',
      userId: 'u-work2-emp',
      roles: [WORK_ROLES.EMPLOYEE],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
  ];
  for (const m of memberships) {
    store.seedRaw(buildOrganizationMembershipPath(m.organizationId, m.userId), m);
  }

  return { store, schoolService, companyService };
}

const schoolAdminCaller: SchoolCallerContext = {
  callerUserId: 'u-school1-admin',
  scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
};

const schoolStudentCaller: SchoolCallerContext = {
  callerUserId: 'u-school1-student',
  scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
};

const schoolParentCaller: SchoolCallerContext = {
  callerUserId: 'u-school1-parent',
  scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
};

const workAdminCaller: WorkCallerContext = {
  callerUserId: 'u-work1-admin',
  scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' },
};

const workManagerCaller: WorkCallerContext = {
  callerUserId: 'u-work1-manager',
  scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' },
};

const workEmployeeCaller: WorkCallerContext = {
  callerUserId: 'u-work1-emp',
  scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' },
};

async function main(): Promise<void> {
  // 1. SCHOOL hierarchy validation: valid parent-child, invalid/missing parent, cycle detection, inactive parent
  await runTest('SCHOOL structures validate parent-child relationships, reject cycles and missing/inactive/invalid parents', async () => {
    const { schoolService } = createDeps();

    // Valid root campus
    const campus = await schoolService.createStructureUnit(schoolAdminCaller, {
      id: 'campus-north',
      structureType: 'campus',
      name: 'North Campus',
      active: true,
    });
    assert(campus.ok, 'Root campus creation succeeds');

    // Valid child grade under campus
    const grade = await schoolService.createStructureUnit(schoolAdminCaller, {
      id: 'grade-7',
      structureType: 'grade',
      name: 'Grade 7',
      parentStructureId: 'campus-north',
      active: true,
    });
    assert(grade.ok, 'Child grade under campus succeeds');

    // Invalid IDs rejected
    const badId = await schoolService.createStructureUnit(schoolAdminCaller, {
      id: 'bad:unit/id',
      structureType: 'classroom',
      name: 'Bad ID Class',
      active: true,
    });
    assert(!badId.ok && badId.error?.code === 'VALIDATION_FAILED', 'Invalid structure ID rejected');

    // Missing parent rejected
    const missingParent = await schoolService.createStructureUnit(schoolAdminCaller, {
      id: 'class-orphan',
      structureType: 'classroom',
      name: 'Orphan Class',
      parentStructureId: 'non-existent-unit',
      active: true,
    });
    assert(!missingParent.ok && missingParent.error?.code === 'NOT_FOUND', 'Missing parent structure rejected');

    // Self-parenting rejected
    const selfParent = await schoolService.updateStructureUnit(
      schoolAdminCaller,
      'campus-north',
      { parentStructureId: 'campus-north' }
    );
    assert(!selfParent.ok && selfParent.error?.code === 'VALIDATION_FAILED', 'Self parent reference rejected');

    // 2-hop cycle rejected (campus-north -> grade-7 -> campus-north)
    const cycle = await schoolService.updateStructureUnit(
      schoolAdminCaller,
      'campus-north',
      { parentStructureId: 'grade-7' }
    );
    assert(!cycle.ok && cycle.error?.code === 'VALIDATION_FAILED', 'Circular hierarchy rejected');

    // Inactive parent cannot accept new active child
    await schoolService.createStructureUnit(schoolAdminCaller, {
      id: 'campus-closed',
      structureType: 'campus',
      name: 'Closed Campus',
      active: false,
    });
    const inactiveParentChild = await schoolService.createStructureUnit(
      schoolAdminCaller,
      {
        id: 'class-under-closed',
        structureType: 'classroom',
        name: 'Under Closed',
        parentStructureId: 'campus-closed',
        active: true,
      }
    );
    assert(
      !inactiveParentChild.ok && inactiveParentChild.error?.code === 'VALIDATION_FAILED',
      'Active unit cannot attach to inactive parent'
    );
  });

  // 2. SCHOOL roster tenant isolation, role verification, duplicate rejection, and RBAC checks
  await runTest('SCHOOL roster assignments enforce tenant scoping, membership status, role match, and reject duplicates & unauthorized callers', async () => {
    const { schoolService } = createDeps();

    await schoolService.createStructureUnit(schoolAdminCaller, {
      id: 'class-1',
      structureType: 'classroom',
      name: 'Class 1',
      active: true,
    });

    // Student cannot create units or assign roster members
    const studentCreate = await schoolService.createStructureUnit(schoolStudentCaller, {
      id: 'class-hack',
      structureType: 'classroom',
      name: 'Hack Class',
      active: true,
    });
    assert(!studentCreate.ok && studentCreate.error?.code === 'FORBIDDEN', 'Student denied structure creation');

    // Revoked teacher membership denied
    const revokedCaller = await schoolService.createStructureUnit(
      {
        callerUserId: 'u-revoked-teacher',
        scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
      },
      { id: 'class-rev', structureType: 'classroom', name: 'Revoked', active: true }
    );
    assert(!revokedCaller.ok && revokedCaller.error?.code === 'FORBIDDEN', 'Revoked membership denied');

    // Valid student assignment succeeds
    const assignOk = await schoolService.assignRosterMember(schoolAdminCaller, {
      structureId: 'class-1',
      userId: 'u-school1-student',
      memberRole: 'school:student',
      active: true,
    });
    assert(assignOk.ok && assignOk.data?.id === 'class-1:u-school1-student', 'Valid student roster assignment succeeds');

    // Duplicate assignment rejected with CONFLICT
    const dupAssign = await schoolService.assignRosterMember(schoolAdminCaller, {
      structureId: 'class-1',
      userId: 'u-school1-student',
      memberRole: 'school:student',
      active: true,
    });
    assert(!dupAssign.ok && dupAssign.error?.code === 'CONFLICT', 'Duplicate roster assignment rejected');

    // Assigning student from school-2 into school-1 class rejected
    const crossSchoolTarget = await schoolService.assignRosterMember(schoolAdminCaller, {
      structureId: 'class-1',
      userId: 'u-school2-student',
      memberRole: 'school:student',
      active: true,
    });
    assert(!crossSchoolTarget.ok && crossSchoolTarget.error?.code === 'FORBIDDEN', 'Cross-school student rejected from school-1 roster');

    // Assigning WORK employee into school-1 class rejected
    const workUserInSchool = await schoolService.assignRosterMember(schoolAdminCaller, {
      structureId: 'class-1',
      userId: 'u-work1-emp',
      memberRole: 'school:student',
      active: true,
    });
    assert(!workUserInSchool.ok && workUserInSchool.error?.code === 'FORBIDDEN', 'WORK employee rejected from school roster');

    // Role mismatch (student assigned as school:teacher) rejected
    const wrongRole = await schoolService.assignRosterMember(schoolAdminCaller, {
      structureId: 'class-1',
      userId: 'u-school1-student',
      memberRole: 'school:teacher',
      active: true,
    });
    assert(!wrongRole.ok && wrongRole.error?.code === 'FORBIDDEN', 'Role mismatch on roster assignment rejected');

    // Non-existent user rejected with NOT_FOUND
    const missingUser = await schoolService.assignRosterMember(schoolAdminCaller, {
      structureId: 'class-1',
      userId: 'u-does-not-exist',
      memberRole: 'school:student',
      active: true,
    });
    assert(!missingUser.ok && missingUser.error?.code === 'NOT_FOUND', 'Missing user rejected from school roster');

    // listStructures & listRosterLinks & updateRosterLinkStatus work for authorized callers
    const listedStructures = await schoolService.listStructures(schoolStudentCaller);
    assert(listedStructures.ok && listedStructures.data?.length === 1, 'Student can list school structures');

    const listedRoster = await schoolService.listRosterLinks(schoolStudentCaller, 'class-1');
    assert(listedRoster.ok && listedRoster.data?.length === 1, 'Authorized caller can list roster links');

    const deactivated = await schoolService.updateRosterLinkStatus(
      schoolAdminCaller,
      'class-1',
      'u-school1-student',
      false
    );
    assert(deactivated.ok && deactivated.data?.active === false, 'Admin can deactivate roster link');
  });

  // 3. Parent-student isolation & Gate 1 / Gate 3 blocks
  await runTest('Parent-student links never auto-grant access and Gate 1 / Gate 3 policies fail closed', async () => {
    const { store, schoolService } = createDeps();

    await schoolService.createStructureUnit(schoolAdminCaller, {
      id: 'class-p1',
      structureType: 'classroom',
      name: 'Class P1',
      active: true,
    });

    // Seed an existing verified ParentStudentLinkDoc directly in storage
    const linkId = buildParentStudentLinkId('u-school1-parent', 'u-school1-student');
    const verifiedLink: ParentStudentLinkDoc = {
      id: linkId,
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      createdBy: 'u-school1-admin',
      parentUserId: 'u-school1-parent',
      studentUserId: 'u-school1-student',
      verificationStatus: 'verified',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    };
    store.seedRaw(
      buildSchoolDocumentPath('school-1', SCHOOL_SUBCOLLECTIONS.PARENT_STUDENT_LINKS, linkId),
      verifiedLink
    );

    // Verified link does NOT grant parent automatic access to structures, roster, or link listing
    const parentListStruct = await schoolService.listStructures(schoolParentCaller);
    assert(!parentListStruct.ok && parentListStruct.error?.code === 'FORBIDDEN', 'Parent link does not grant structure read access');

    const parentListLinks = await schoolService.listParentStudentLinks(
      schoolParentCaller,
      'u-school1-parent'
    );
    assert(!parentListLinks.ok && parentListLinks.error?.code === 'FORBIDDEN', 'Parent denied admin link listing');

    // Gate 1: Guardian verification & consent fails closed
    const verifyGate1 = await schoolService.provisionOrVerifyParentStudentLink(
      schoolAdminCaller,
      'u-school1-parent',
      'u-school1-student'
    );
    assert(!verifyGate1.ok && verifyGate1.error?.code === 'GATE_APPROVAL_REQUIRED', 'Parent verification blocked by Gate 1');

    // Gate 3: Psychologist / Social Worker / Admin wellbeing visibility fails closed
    for (const caller of [
      schoolAdminCaller,
      {
        callerUserId: 'u-school1-psych',
        scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
      } as SchoolCallerContext,
      {
        callerUserId: 'u-school1-social',
        scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
      } as SchoolCallerContext,
    ]) {
      const wellbeingAttempt = await schoolService.accessStudentWellbeingScope(caller);
      assert(
        !wellbeingAttempt.ok && wellbeingAttempt.error?.code === 'GATE_APPROVAL_REQUIRED',
        `Wellbeing access blocked pending Gate 3 for ${caller.callerUserId}`
      );
    }

    // Admin can still read structural parent-student link list
    const adminLinks = await schoolService.listParentStudentLinks(
      schoolAdminCaller,
      'u-school1-parent'
    );
    assert(adminLinks.ok && adminLinks.data?.length === 1, 'School Admin can view structural links');
  });

  // 4. WORK structure runtime: hierarchy, manager validation, company isolation, zero surveillance & Gate 3
  await runTest('WORK structures enforce company isolation, acyclic parents, manager eligibility, and Gate 3 privacy bounds', async () => {
    const { companyService } = createDeps();

    // Valid division -> department -> team hierarchy
    const div = await companyService.createStructureUnit(workAdminCaller, {
      id: 'div-eng',
      structureType: 'division',
      name: 'Engineering',
      managerUserId: 'u-work1-manager',
      active: true,
    });
    assert(div.ok, 'Division creation with valid company manager succeeds');

    const team = await companyService.createStructureUnit(workManagerCaller, {
      id: 'team-core',
      structureType: 'team',
      name: 'Core Team',
      parentStructureId: 'div-eng',
      active: true,
    });
    assert(team.ok, 'Team under division succeeds for work:manager');

    // Assigning non-manager employee or external user as managerUserId fails
    const empAsMgr = await companyService.createStructureUnit(workAdminCaller, {
      id: 'team-bad-mgr',
      structureType: 'team',
      name: 'Bad Manager Team',
      managerUserId: 'u-work1-emp',
      active: true,
    });
    assert(!empAsMgr.ok && empAsMgr.error?.code === 'FORBIDDEN', 'Regular employee cannot be assigned as unit manager');

    const crossCompanyMgr = await companyService.createStructureUnit(workAdminCaller, {
      id: 'team-cross-mgr',
      structureType: 'team',
      name: 'Cross Company Mgr',
      managerUserId: 'u-work2-emp',
      active: true,
    });
    assert(!crossCompanyMgr.ok && crossCompanyMgr.error?.code === 'FORBIDDEN', 'Cross-company user cannot manage unit');

    // Cycle check in WORK
    const workCycle = await companyService.updateStructureUnit(
      workAdminCaller,
      'div-eng',
      { parentStructureId: 'team-core' }
    );
    assert(!workCycle.ok && workCycle.error?.code === 'VALIDATION_FAILED', 'WORK circular hierarchy rejected');

    // Employee denied creation/assignment
    const empCreate = await companyService.createStructureUnit(workEmployeeCaller, {
      id: 'team-emp-hack',
      structureType: 'team',
      name: 'Hack',
      active: true,
    });
    assert(!empCreate.ok && empCreate.error?.code === 'FORBIDDEN', 'Employee denied team creation');

    // Assign valid company-1 employee & reject suspended / cross-company employee
    const assignEmp = await companyService.assignTeamMember(workManagerCaller, {
      structureId: 'team-core',
      userId: 'u-work1-emp',
      memberRole: 'work:employee',
      active: true,
    });
    assert(assignEmp.ok && assignEmp.data?.id === 'team-core:u-work1-emp', 'Valid company-1 team assignment succeeds');

    const inactiveTarget = await companyService.assignTeamMember(workManagerCaller, {
      structureId: 'team-core',
      userId: 'u-inactive-emp',
      memberRole: 'work:employee',
      active: true,
    });
    assert(!inactiveTarget.ok && inactiveTarget.error?.code === 'ACCOUNT_INACTIVE', 'Suspended user rejected from team assignment');

    const crossCompTarget = await companyService.assignTeamMember(workManagerCaller, {
      structureId: 'team-core',
      userId: 'u-work2-emp',
      memberRole: 'work:employee',
      active: true,
    });
    assert(!crossCompTarget.ok && crossCompTarget.error?.code === 'FORBIDDEN', 'Company-2 employee rejected from Company-1 team');

    // Cross-company read denial
    const crossCompanyCaller: WorkCallerContext = {
      callerUserId: 'u-work2-emp',
      scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' },
    };
    const crossRead = await companyService.listStructures(crossCompanyCaller);
    assert(!crossRead.ok && crossRead.error?.code === 'FORBIDDEN', 'Company-2 user denied Company-1 structures');

    // List structures, list team links, and update team link status
    const workStructs = await companyService.listStructures(workEmployeeCaller);
    assert(workStructs.ok && workStructs.data?.length === 2, 'Company-1 employee can list company structures');

    const teamLinks = await companyService.listTeamLinks(workEmployeeCaller, 'team-core');
    assert(teamLinks.ok && teamLinks.data?.length === 1, 'Company-1 employee can list team links');

    const teamLinkDeactivate = await companyService.updateTeamLinkStatus(
      workManagerCaller,
      'team-core',
      'u-work1-emp',
      false
    );
    assert(teamLinkDeactivate.ok && teamLinkDeactivate.data?.active === false, 'Manager can deactivate team link');

    // Gate 3 manager individual focus/wellbeing access blocked
    const managerWellbeing = await companyService.accessEmployeeWellbeingOrActivityScope(
      workManagerCaller
    );
    assert(
      !managerWellbeing.ok && managerWellbeing.error?.code === 'GATE_APPROVAL_REQUIRED',
      'Individual employee focus/wellbeing access blocked pending Gate 3'
    );
  });

  // 5. SCHOOL vs WORK domain substitution & cross-workspace storage poisoning checks
  await runTest('blocks SCHOOL/WORK domain substitution and rejects misplaced structure docs inside workspaces', async () => {
    const { store, schoolService, companyService } = createDeps();

    // School caller targeting company-1 fails with CROSS_DOMAIN_DENIED
    const schoolAsWork = await schoolService.listStructures({
      callerUserId: 'u-school1-admin',
      scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'company-1' },
    });
    assert(
      !schoolAsWork.ok && schoolAsWork.error?.code === 'CROSS_DOMAIN_DENIED',
      'SCHOOL caller targeting WORK org denied'
    );

    // Work caller targeting school-1 fails with CROSS_DOMAIN_DENIED
    const workAsSchool = await companyService.listStructures({
      callerUserId: 'u-work1-admin',
      scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'school-1' },
    });
    assert(
      !workAsSchool.ok && workAsSchool.error?.code === 'CROSS_DOMAIN_DENIED',
      'WORK caller targeting SCHOOL org denied'
    );

    // Cross-domain poisoned structure document stored under school-1 fails closed on read
    store.seedRaw(
      buildSchoolDocumentPath('school-1', SCHOOL_SUBCOLLECTIONS.STRUCTURES, 'poison-unit'),
      {
        id: 'poison-unit',
        organizationId: 'company-1',
        organizationType: 'company',
        domain: 'work',
        createdBy: 'attacker',
        structureType: 'team',
        name: 'Poisoned Team',
        active: true,
        createdAt: T0,
        updatedAt: T0,
        schemaVersion: 1,
      }
    );
    const poisonedRead = await schoolService.getStructureById(
      schoolAdminCaller,
      'poison-unit'
    );
    assert(
      !poisonedRead.ok && poisonedRead.error?.code === 'CROSS_DOMAIN_DENIED',
      'Poisoned WORK record inside SCHOOL workspace rejected on read'
    );

    // Cross-school poisoned roster link stored under work-1 fails closed
    store.seedRaw(
      buildWorkDocumentPath('company-1', WORK_SUBCOLLECTIONS.STRUCTURES, 'team-poison'),
      {
        id: 'team-poison',
        organizationId: 'school-1',
        organizationType: 'school',
        domain: 'school',
        createdBy: 'attacker',
        structureType: 'classroom',
        name: 'Poisoned Class',
        active: true,
        createdAt: T0,
        updatedAt: T0,
        schemaVersion: 1,
      }
    );
    const poisonedWorkRead = await companyService.getStructureById(
      workAdminCaller,
      'team-poison'
    );
    assert(
      !poisonedWorkRead.ok && poisonedWorkRead.error?.code === 'CROSS_DOMAIN_DENIED',
      'Poisoned SCHOOL record inside WORK workspace rejected on read'
    );
  });

  // 6. Concurrent assignment & concurrent structure update conflict checks (optimistic test store)
  await runTest('rejects concurrent duplicate assignments and detects concurrent structure write conflicts on OptimisticTestStore', async () => {
    const { schoolService, companyService } = createDeps();

    await schoolService.createStructureUnit(schoolAdminCaller, {
      id: 'class-race',
      structureType: 'classroom',
      name: 'Race Class',
      active: true,
    });

    // Overlapping concurrent duplicate roster assignments -> exactly 1 succeeds, 1 fails with CONFLICT
    const [r1, r2] = await Promise.all([
      schoolService.assignRosterMember(schoolAdminCaller, {
        structureId: 'class-race',
        userId: 'u-school1-student',
        memberRole: 'school:student',
        active: true,
      }),
      schoolService.assignRosterMember(schoolAdminCaller, {
        structureId: 'class-race',
        userId: 'u-school1-student',
        memberRole: 'school:student',
        active: true,
      }),
    ]);
    const okCount = [r1, r2].filter((r) => r.ok).length;
    const conflictCount = [r1, r2].filter(
      (r) => !r.ok && r.error?.code === 'CONFLICT'
    ).length;
    assertEqual(okCount, 1, 'Exactly one concurrent roster assignment commits');
    assertEqual(conflictCount, 1, 'Second concurrent assignment rejected with CONFLICT');

    // Overlapping concurrent updates on the same company structure -> 1 succeeds, 1 detects CONFLICT
    await companyService.createStructureUnit(workAdminCaller, {
      id: 'team-race',
      structureType: 'team',
      name: 'Initial Team',
      active: true,
    });

    const [u1, u2] = await Promise.all([
      companyService.updateStructureUnit(workAdminCaller, 'team-race', {
        name: 'Rename A',
      }),
      companyService.updateStructureUnit(workAdminCaller, 'team-race', {
        name: 'Rename B',
      }),
    ]);
    const updateOkCount = [u1, u2].filter((u) => u.ok).length;
    const updateConflictCount = [u1, u2].filter(
      (u) => !u.ok && u.error?.code === 'CONFLICT'
    ).length;
    assertEqual(updateOkCount, 1, 'Exactly one concurrent structure update commits');
    assertEqual(updateConflictCount, 1, 'Conflicting concurrent structure update rejected with CONFLICT');
  });

  const failed = results.filter((r) => !r.passed);
  console.log(
    `\nCompleted ${results.length} Phase 2 structure tests: ${results.length - failed.length} passed, ${failed.length} failed.`
  );

  if (failed.length > 0) {
    throw new Error(
      `Phase 2 structure tests failed (${failed.length}): ${failed
        .map((f) => f.name)
        .join(', ')}`
    );
  }
}

void main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
