/**
 * @fileoverview Focused Component 2 tests for `RuntimeSchoolFocusService` (SCHOOL)
 * and `RuntimeCompanyFocusService` (WORK).
 *
 * Uses a strictly test-local optimistic snapshot transactional store
 * (`OptimisticTestStore`) implementing `DocumentStorePort`. Distributed
 * multi-instance Firestore concurrency and Firestore Security Rules remain
 * unverified until a real Firebase Admin SDK adapter and integration suite exist.
 *
 * Run via: `npx tsx src/platform/runtime/__tests__/focusSessions.component2.test.ts`
 */

import { ACCESS_DOMAINS } from '../../access/domains';
import { SCHOOL_ROLES, WORK_ROLES } from '../../access/roles';
import {
  FIRESTORE_COLLECTIONS,
  SCHOOL_SUBCOLLECTIONS,
  WORK_SUBCOLLECTIONS,
  buildOrganizationMembershipPath,
  buildSchoolCollectionPath,
  buildSchoolDocumentPath,
  buildWorkCollectionPath,
  buildWorkDocumentPath,
} from '../../database/collections';
import {
  FocusEventDoc,
  SchoolFocusSessionDoc,
  WorkFocusSessionDoc,
} from '../../database/schemas/focusAndRewards';
import { AuditLogDoc } from '../../database/schemas/governance';
import {
  OrganizationDoc,
  OrganizationMembershipDoc,
  UserDoc,
} from '../../database/schemas/identity';
import {
  CompanyStructureUnitDoc,
  SchoolStructureUnitDoc,
} from '../../database/schemas/structures';
import {
  SchoolCallerContext,
  WorkCallerContext,
} from '../../organizations/contracts';
import { ORGANIZATION_STATUSES, ORGANIZATION_TYPES } from '../../organizations/types';
import {
  ActiveSchoolFocusSessionLockDoc,
  AtomicIdempotencyCoordinator,
  ClockPort,
  DocumentStorePort,
  IdGeneratorPort,
  RuntimeAuditService,
  RuntimeCompanyFocusService,
  RuntimeSchoolFocusService,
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
 * Test-local snapshot-isolated transactional store supporting optimistic read
 * validation and create-only conflict detection (not a distributed database).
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

const T0 = '2026-11-24T09:00:00Z';

function createHarness() {
  const store = new OptimisticTestStore();
  let nowMs = Date.parse('2026-11-24T10:00:00Z');
  let seq = 0;

  const clock: ClockPort = {
    nowIso: () => new Date(nowMs).toISOString(),
  };
  const setClock = (iso: string) => {
    nowMs = Date.parse(iso);
  };
  const advanceSeconds = (seconds: number) => {
    nowMs += seconds * 1000;
  };
  const idGenerator: IdGeneratorPort = {
    nextId: (prefix = 'id') => {
      seq += 1;
      return `${prefix}-${seq}`;
    },
  };

  const guard = new TrustedSecurityGuard('platform-root');
  const audit = new RuntimeAuditService({ store, clock, idGenerator, guard });
  const idempotency = new AtomicIdempotencyCoordinator();

  const schoolService = new RuntimeSchoolFocusService({
    store,
    clock,
    idGenerator,
    guard,
    audit,
    idempotency,
  });
  const companyService = new RuntimeCompanyFocusService({
    store,
    clock,
    idGenerator,
    guard,
    audit,
    idempotency,
  });

  const orgs: OrganizationDoc[] = [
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

  const users = [
    'u-student-1',
    'u-student-2',
    'u-parent-1',
    'u-teacher-1',
    'u-psych-1',
    'u-social-1',
    'u-school-admin',
    'u-revoked-student',
    'u-emp-1',
    'u-emp-2',
    'u-manager-1',
    'u-work-admin',
  ];
  for (const id of users) {
    const user: UserDoc = {
      id,
      displayName: id,
      preferredLocale: 'en',
      status: 'active',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    };
    store.seedRaw(`${FIRESTORE_COLLECTIONS.USERS}/${id}`, user);
  }

  const memberships: OrganizationMembershipDoc[] = [
    {
      id: 'u-student-1',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-student-1',
      roles: [SCHOOL_ROLES.STUDENT],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-student-2',
      organizationId: 'school-2',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-student-2',
      roles: [SCHOOL_ROLES.STUDENT],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-parent-1',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-parent-1',
      roles: [SCHOOL_ROLES.PARENT],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-teacher-1',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-teacher-1',
      roles: [SCHOOL_ROLES.TEACHER],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-psych-1',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-psych-1',
      roles: [SCHOOL_ROLES.PSYCHOLOGIST],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-social-1',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-social-1',
      roles: [SCHOOL_ROLES.SOCIAL_WORKER],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-school-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-school-admin',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-school-admin',
      roles: [SCHOOL_ROLES.SCHOOL_ADMIN],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-revoked-student',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: 'school',
      userId: 'u-revoked-student',
      roles: [SCHOOL_ROLES.STUDENT],
      multiRoleAuthorized: false,
      status: 'revoked',
      assignedBy: 'u-school-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-emp-1',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: 'work',
      userId: 'u-emp-1',
      roles: [WORK_ROLES.EMPLOYEE],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-work-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-emp-2',
      organizationId: 'company-2',
      organizationType: 'company',
      domain: 'work',
      userId: 'u-emp-2',
      roles: [WORK_ROLES.EMPLOYEE],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'system',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-manager-1',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: 'work',
      userId: 'u-manager-1',
      roles: [WORK_ROLES.MANAGER],
      multiRoleAuthorized: false,
      status: 'active',
      assignedBy: 'u-work-admin',
      createdAt: T0,
      updatedAt: T0,
      schemaVersion: 1,
    },
    {
      id: 'u-work-admin',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: 'work',
      userId: 'u-work-admin',
      roles: [WORK_ROLES.COMPANY_ADMIN],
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

  // Seed active structures in school-1 and company-1
  const schoolClass: SchoolStructureUnitDoc = {
    id: 'class-7a',
    organizationId: 'school-1',
    organizationType: 'school',
    domain: 'school',
    createdBy: 'u-school-admin',
    structureType: 'classroom',
    name: '7A',
    active: true,
    createdAt: T0,
    updatedAt: T0,
    schemaVersion: 1,
  };
  store.seedRaw(
    buildSchoolDocumentPath('school-1', SCHOOL_SUBCOLLECTIONS.STRUCTURES, 'class-7a'),
    schoolClass
  );

  const inactiveClass: SchoolStructureUnitDoc = {
    ...schoolClass,
    id: 'class-archived',
    name: 'Archived',
    active: false,
  };
  store.seedRaw(
    buildSchoolDocumentPath(
      'school-1',
      SCHOOL_SUBCOLLECTIONS.STRUCTURES,
      'class-archived'
    ),
    inactiveClass
  );

  const workTeam: CompanyStructureUnitDoc = {
    id: 'team-alpha',
    organizationId: 'company-1',
    organizationType: 'company',
    domain: 'work',
    createdBy: 'u-work-admin',
    structureType: 'team',
    name: 'Alpha Team',
    managerUserId: 'u-manager-1',
    active: true,
    createdAt: T0,
    updatedAt: T0,
    schemaVersion: 1,
  };
  store.seedRaw(
    buildWorkDocumentPath('company-1', WORK_SUBCOLLECTIONS.STRUCTURES, 'team-alpha'),
    workTeam
  );

  return {
    store,
    schoolService,
    companyService,
    setClock,
    advanceSeconds,
  };
}

const student1Caller: SchoolCallerContext = {
  callerUserId: 'u-student-1',
  scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
};
const emp1Caller: WorkCallerContext = {
  callerUserId: 'u-emp-1',
  scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' },
};

async function main(): Promise<void> {
  // 1. SCHOOL full lifecycle, duration bounds, unlimited pause/resume, break_taken, early completion, lock & audit
  await runTest('SCHOOL lifecycle enforces default 25m/min 1s/max 180m, pause/resume exclusion, break_taken, early completion, lock release, and audit', async () => {
    const { store, schoolService, advanceSeconds } = createHarness();

    // Invalid duration bounds rejected
    const tooShort = await schoolService.startSession(student1Caller, {
      targetDurationSeconds: 0,
    });
    assert(!tooShort.ok && tooShort.error?.code === 'VALIDATION_FAILED', '0s duration rejected');

    const tooLong = await schoolService.startSession(student1Caller, {
      targetDurationSeconds: 10801,
    });
    assert(!tooLong.ok && tooLong.error?.code === 'VALIDATION_FAILED', '>180m duration rejected');

    // Invalid/inactive structure reference rejected
    const badStruct = await schoolService.startSession(student1Caller, {
      structureId: 'class-archived',
    });
    assert(!badStruct.ok && badStruct.error?.code === 'VALIDATION_FAILED', 'Inactive structureId rejected');

    // Default 25m (1500s) start via createSession
    const started = await schoolService.createSession(student1Caller, {
      structureId: 'class-7a',
    });
    assert(Boolean(started.ok && started.data), 'Default SCHOOL session created and started directly in active');
    const sessId = started.data!.id;
    assertEqual(started.data!.status, 'active', 'Starts directly in active');
    assertEqual(started.data!.targetDurationSeconds, 1500, 'Default planned duration is 1500s');

    // Second start while active rejected with CONFLICT
    const secondStart = await schoolService.startSession(student1Caller, {
      targetDurationSeconds: 60,
    });
    assert(!secondStart.ok && secondStart.error?.code === 'CONFLICT', 'Second active session rejected');

    // Focus 120s -> Pause 1
    advanceSeconds(120);
    const paused1 = await schoolService.pauseSession(student1Caller, {
      sessionId: sessId,
    });
    assert(paused1.ok && paused1.data?.status === 'paused', 'Pause 1 succeeds');
    assertEqual(paused1.data!.elapsedFocusedSeconds, 120, 'Elapsed = 120s');

    // Second start while paused also rejected, and getActiveOrPausedSession returns it
    const activeWhilePaused = await schoolService.getActiveOrPausedSession(student1Caller);
    assert(activeWhilePaused.ok && activeWhilePaused.data?.id === sessId, 'Paused session returned as active/paused');
    const secondWhilePaused = await schoolService.startSession(student1Caller, {
      targetDurationSeconds: 1,
    });
    assert(!secondWhilePaused.ok && secondWhilePaused.error?.code === 'CONFLICT', 'Second session rejected while paused');

    // Verify lock retained on pause
    const lockPath = 'schoolWorkspaces/school-1/activeFocusSessionLocks/school-1:school:u-student-1';
    const lockPaused = await store.get<ActiveSchoolFocusSessionLockDoc>(lockPath);
    assertEqual(lockPaused?.sessionId, sessId, 'Deterministic lock retained during pause');

    // Informational break_taken during pause does NOT change status, elapsed time, or lock
    advanceSeconds(45);
    const breakEvt = await schoolService.appendSessionEventCreateOnly(student1Caller, {
      id: 'break-evt-1',
      organizationId: 'school-1',
      organizationType: 'school',
      domain: ACCESS_DOMAINS.SCHOOL,
      createdBy: 'u-student-1',
      sessionId: sessId,
      userId: 'u-student-1',
      eventType: 'break_taken',
      occurredAt: new Date(Date.parse(started.data!.startedAt) + 165_000).toISOString(),
      metadata: { breakType: 'stretch' },
      schemaVersion: 1,
    });
    assert(breakEvt.ok, 'Informational break_taken succeeds');

    // Wait more paused time (total paused = 300s), then Resume -> paused time excluded
    advanceSeconds(255);
    const resumed1 = await schoolService.resumeSession(student1Caller, {
      sessionId: sessId,
    });
    assert(resumed1.ok && resumed1.data?.status === 'active', 'Resume 1 succeeds');
    assertEqual(resumed1.data!.elapsedFocusedSeconds, 120, 'Paused time excluded');

    // Unlimited pause/resume extra cycle + 80s active focus
    advanceSeconds(30);
    const paused2 = await schoolService.pauseSession(student1Caller, { sessionId: sessId });
    assert(paused2.ok && paused2.data?.elapsedFocusedSeconds === 150, 'Pause 2 accumulates +30s');
    advanceSeconds(60);
    const resumed2 = await schoolService.resumeSession(student1Caller, { sessionId: sessId });
    assert(resumed2.ok && resumed2.data?.elapsedFocusedSeconds === 150, 'Resume 2 excludes 60s pause');
    advanceSeconds(50);

    // Early completion at 200s (< 1500s planned) preserves actual focused duration (200s) and releases lock
    const completed = await schoolService.completeSession(student1Caller, {
      sessionId: sessId,
      idempotencyKey: 'idem-school-complete-1',
    });
    assert(Boolean(completed.ok && completed.data), 'Early completion succeeds');
    assertEqual(completed.data!.status, 'completed', 'Status is completed');
    assertEqual(completed.data!.elapsedFocusedSeconds, 200, 'Actual focused duration preserved');
    assert(Boolean(completed.data!.endedAt) && Boolean(completed.data!.validatedAt), 'endedAt & validatedAt stamped');

    // Self-only listUserSessions succeeds for owning student
    const selfSessions = await schoolService.listUserSessions(student1Caller, 'u-student-1');
    assert(Boolean(selfSessions.ok && selfSessions.data?.length === 1), 'Student can list own sessions');

    const lockReleased = await store.get<ActiveSchoolFocusSessionLockDoc>(lockPath);
    assertEqual(lockReleased?.sessionId, null, 'Deterministic lock released on completion');

    // Idempotent replay with same key + payload returns identical result without duplicate event/audit
    const eventsBeforeReplay = await schoolService.listSessionEvents(student1Caller, sessId);
    const auditsBeforeReplay = await store.list<AuditLogDoc>(FIRESTORE_COLLECTIONS.AUDIT_LOGS);
    const replay = await schoolService.completeSession(student1Caller, {
      sessionId: sessId,
      idempotencyKey: 'idem-school-complete-1',
    });
    assert(replay.ok && replay.data?.validatedAt === completed.data!.validatedAt, 'Idempotent replay returns identical finalized session');
    const eventsAfterReplay = await schoolService.listSessionEvents(student1Caller, sessId);
    const auditsAfterReplay = await store.list<AuditLogDoc>(FIRESTORE_COLLECTIONS.AUDIT_LOGS);
    assertEqual(eventsAfterReplay.data?.length, eventsBeforeReplay.data?.length, 'Replay creates no duplicate events');
    assertEqual(auditsAfterReplay.length, auditsBeforeReplay.length, 'Replay creates no duplicate audit logs');

    // Different payload with reused idempotency key -> IDEMPOTENCY_KEY_CONFLICT
    const keyConflict = await schoolService.abandonSession(student1Caller, {
      sessionId: sessId,
      idempotencyKey: 'idem-school-complete-1',
    });
    assert(!keyConflict.ok && keyConflict.error?.code === 'IDEMPOTENCY_KEY_CONFLICT', 'Reused idempotency key with different action fails');

    // New 1-second minimum planned session can now start after lock release and be validated via repository contract!
    const minDurationStart = await schoolService.startSession(student1Caller, {
      targetDurationSeconds: 1,
    });
    assert(minDurationStart.ok && minDurationStart.data?.targetDurationSeconds === 1, '1s minimum duration & post-release start succeed');

    advanceSeconds(1);
    const repoFinalized = await schoolService.validateAndFinalizeSession(student1Caller, {
      sessionId: minDurationStart.data!.id,
      idempotencyKey: 'idem-school-validate-finalize-1',
    });
    assert(
      Boolean(repoFinalized.ok && repoFinalized.data?.status === 'completed' && repoFinalized.data?.validatedAt),
      'Repository validateAndFinalizeSession stamps validatedAt and completes session'
    );
    const repoDoubleFinalize = await schoolService.validateAndFinalizeSession(student1Caller, {
      sessionId: minDurationStart.data!.id,
      idempotencyKey: 'idem-school-validate-finalize-2',
    });
    assert(
      !repoDoubleFinalize.ok && repoDoubleFinalize.error?.code === 'CONFLICT',
      'Already-validated session rejects second finalization with new key'
    );
  });

  // 2. WORK lifecycle, max 180m, manual abandonment (`session_cancelled`), lock release
  await runTest('WORK lifecycle enforces 180m max, manual abandonment via session_cancelled, lock release, and audit atomicity', async () => {
    const { store, companyService, advanceSeconds } = createHarness();

    const started = await companyService.startSession(emp1Caller, {
      targetDurationSeconds: 10800,
      structureId: 'team-alpha',
    });
    assert(started.ok && started.data?.targetDurationSeconds === 10800, '180m WORK session started');

    advanceSeconds(90);
    const paused = await companyService.pauseSession(emp1Caller, {
      sessionId: started.data!.id,
    });
    assert(paused.ok && paused.data?.status === 'paused', 'WORK pause succeeds');

    // Manual abandonment from paused state -> status cancelled + session_cancelled event + lock released
    advanceSeconds(120);
    const abandoned = await companyService.abandonSession(emp1Caller, {
      sessionId: started.data!.id,
      idempotencyKey: 'idem-work-abandon-1',
    });
    assert(Boolean(abandoned.ok && abandoned.data), 'Manual abandonment succeeds');
    assertEqual(abandoned.data!.status, 'cancelled', 'Abandonment sets status cancelled');
    assertEqual(abandoned.data!.elapsedFocusedSeconds, 90, 'Abandonment preserves 90s focused time');

    const events = await companyService.listSessionEvents(emp1Caller, started.data!.id);
    assert(
      Boolean(events.ok && events.data?.some((e) => e.eventType === 'session_cancelled')),
      'Canonical session_cancelled event recorded'
    );

    const activeAfterAbandon = await companyService.getActiveOrPausedSession(emp1Caller);
    assert(activeAfterAbandon.ok && activeAfterAbandon.data === null, 'Lock released after manual abandonment');

    // Post-finalization event append rejected
    const postFinalBreak = await companyService.appendSessionEventCreateOnly(emp1Caller, {
      id: 'break-after-cancel',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: ACCESS_DOMAINS.WORK,
      createdBy: 'u-emp-1',
      sessionId: started.data!.id,
      userId: 'u-emp-1',
      eventType: 'break_taken',
      occurredAt: abandoned.data!.endedAt!,
      schemaVersion: 1,
    });
    assert(!postFinalBreak.ok && postFinalBreak.error?.code === 'CONFLICT', 'Post-finalization event append blocked');

    const audits = await store.list<AuditLogDoc>(FIRESTORE_COLLECTIONS.AUDIT_LOGS);
    assert(
      audits.some((a) => a.action === 'work.focus_session.cancelled' && a.targetDocumentId === started.data!.id),
      'Audit log created atomically for manual abandonment'
    );
  });

  // 3. Self-only access enforcement (D-3.08) across parent, teacher, psychologist, social worker, admins, manager
  await runTest('D-3.08 denies parent, teacher, psychologist, social worker, school admin, and work manager access to other users individual sessions and events', async () => {
    const { schoolService, companyService } = createHarness();

    const sSess = await schoolService.startSession(student1Caller, {});
    const wSess = await companyService.startSession(emp1Caller, {});
    assert(Boolean(sSess.ok && sSess.data && wSess.ok && wSess.data), 'Seed sessions created');

    const schoolOtherCallers: SchoolCallerContext[] = [
      { callerUserId: 'u-parent-1', scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' } },
      { callerUserId: 'u-teacher-1', scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' } },
      { callerUserId: 'u-psych-1', scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' } },
      { callerUserId: 'u-social-1', scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' } },
      { callerUserId: 'u-school-admin', scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' } },
    ];

    for (const c of schoolOtherCallers) {
      const listRes = await schoolService.listUserSessions(c, 'u-student-1');
      assert(!listRes.ok && listRes.error?.code === 'FORBIDDEN', `${c.callerUserId} denied listUserSessions`);

      const getRes = await schoolService.getSessionById(c, sSess.data!.id);
      assert(!getRes.ok && getRes.error?.code === 'FORBIDDEN', `${c.callerUserId} denied getSessionById`);

      const evtRes = await schoolService.listSessionEvents(c, sSess.data!.id);
      assert(!evtRes.ok && evtRes.error?.code === 'FORBIDDEN', `${c.callerUserId} denied listSessionEvents`);

      const activeRes = await schoolService.getActiveOrPausedSession(c, 'u-student-1');
      assert(!activeRes.ok && activeRes.error?.code === 'FORBIDDEN', `${c.callerUserId} denied getActiveOrPausedSession`);
    }

    const workOtherCallers: WorkCallerContext[] = [
      { callerUserId: 'u-manager-1', scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' } },
      { callerUserId: 'u-work-admin', scope: { domain: ACCESS_DOMAINS.WORK, organizationId: 'company-1' } },
    ];
    for (const c of workOtherCallers) {
      const listRes = await companyService.listUserSessions(c, 'u-emp-1');
      assert(!listRes.ok && listRes.error?.code === 'FORBIDDEN', `${c.callerUserId} denied WORK listUserSessions`);

      const getRes = await companyService.getSessionById(c, wSess.data!.id);
      assert(!getRes.ok && getRes.error?.code === 'FORBIDDEN', `${c.callerUserId} denied WORK getSessionById`);

      const evtRes = await companyService.listSessionEvents(c, wSess.data!.id);
      assert(!evtRes.ok && evtRes.error?.code === 'FORBIDDEN', `${c.callerUserId} denied WORK listSessionEvents`);
    }
  });

  // 4. Cross-tenant, cross-domain, inactive membership, stale lock fail-closed, anti-surveillance, and lifecycle spoofing checks
  await runTest('blocks cross-tenant/cross-domain access, revoked membership, stale locks, invasive metadata, and direct lifecycle event spoofing', async () => {
    const { store, schoolService, companyService } = createHarness();

    // Cross-domain caller rejected
    const schoolAsWork = await schoolService.startSession({
      callerUserId: 'u-student-1',
      scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'company-1' },
    });
    assert(!schoolAsWork.ok && schoolAsWork.error?.code === 'CROSS_DOMAIN_DENIED', 'SCHOOL caller targeting WORK org denied');

    // Cross-tenant student rejected
    const crossSchool = await schoolService.startSession({
      callerUserId: 'u-student-2',
      scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
    });
    assert(!crossSchool.ok && crossSchool.error?.code === 'FORBIDDEN', 'School-2 student denied School-1');

    // Revoked membership rejected
    const revoked = await schoolService.startSession({
      callerUserId: 'u-revoked-student',
      scope: { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
    });
    assert(!revoked.ok && revoked.error?.code === 'FORBIDDEN', 'Revoked membership denied');

    // Invasive metadata rejected
    const surveillanceStart = await companyService.startSession(emp1Caller, {
      metadata: { keystrokes: 100 } as unknown as Record<string, number>,
    });
    assert(!surveillanceStart.ok && surveillanceStart.error?.code === 'VALIDATION_FAILED', 'Surveillance metadata rejected');

    // Direct lifecycle event spoofing via appendSessionEventCreateOnly rejected
    const active = await companyService.startSession(emp1Caller, {});
    assert(Boolean(active.ok && active.data), 'Active work session created');
    const spoofedPause = await companyService.appendSessionEventCreateOnly(emp1Caller, {
      id: 'spoof-pause',
      organizationId: 'company-1',
      organizationType: 'company',
      domain: ACCESS_DOMAINS.WORK,
      createdBy: 'u-emp-1',
      sessionId: active.data!.id,
      userId: 'u-emp-1',
      eventType: 'session_paused',
      occurredAt: active.data!.startedAt,
      schemaVersion: 1,
    });
    assert(!spoofedPause.ok && spoofedPause.error?.code === 'VALIDATION_FAILED', 'Direct session_paused spoofing rejected');

    // Stale lock pointing to missing session fails closed and never silently overwrites
    store.seedRaw(
      'schoolWorkspaces/school-1/activeFocusSessionLocks/school-1:school:u-student-1',
      {
        organizationId: 'school-1',
        domain: 'school',
        userId: 'u-student-1',
        sessionId: 'missing-session-id',
        createdAt: T0,
        updatedAt: T0,
      }
    );
    const staleStart = await schoolService.startSession(student1Caller, {});
    assert(!staleStart.ok && staleStart.error?.code === 'CONFLICT', 'Stale lock pointing to missing session fails closed');
  });

  // 5. OptimisticTestStore concurrency checks (start race & lifecycle race)
  await runTest('detects concurrent start conflicts and concurrent lifecycle transitions on OptimisticTestStore', async () => {
    const { schoolService, companyService, advanceSeconds } = createHarness();

    // Concurrent start attempts -> exactly 1 succeeds, 1 fails with CONFLICT
    const [s1, s2] = await Promise.all([
      schoolService.startSession(student1Caller, { targetDurationSeconds: 1500 }),
      schoolService.startSession(student1Caller, { targetDurationSeconds: 1500 }),
    ]);
    const okStarts = [s1, s2].filter((r) => r.ok).length;
    const conflictStarts = [s1, s2].filter(
      (r) => !r.ok && r.error?.code === 'CONFLICT'
    ).length;
    assertEqual(okStarts, 1, 'Exactly one concurrent start succeeds');
    assertEqual(conflictStarts, 1, 'Second concurrent start fails with CONFLICT');

    // Concurrent lifecycle mutations (pause vs abandon) on same WORK session -> exactly 1 commits
    const wStart = await companyService.startSession(emp1Caller, {});
    assert(Boolean(wStart.ok && wStart.data), 'WORK session started for race test');
    advanceSeconds(30);

    const [pRes, aRes] = await Promise.all([
      companyService.pauseSession(emp1Caller, { sessionId: wStart.data!.id }),
      companyService.abandonSession(emp1Caller, {
        sessionId: wStart.data!.id,
        idempotencyKey: 'idem-race-abandon',
      }),
    ]);
    const okTransitions = [pRes, aRes].filter((r) => r.ok).length;
    const conflictTransitions = [pRes, aRes].filter(
      (r) => !r.ok && r.error?.code === 'CONFLICT'
    ).length;
    assertEqual(okTransitions, 1, 'Exactly one concurrent lifecycle mutation succeeds');
    assertEqual(conflictTransitions, 1, 'Conflicting concurrent lifecycle mutation fails with CONFLICT');
  });

  const failed = results.filter((r) => !r.passed);
  console.log(
    `\nCompleted ${results.length} Phase 3 Component 2 tests: ${results.length - failed.length} passed, ${failed.length} failed.`
  );
  if (failed.length > 0) {
    throw new Error(
      `Component 2 tests failed (${failed.length}): ${failed
        .map((f) => f.name)
        .join(', ')}`
    );
  }
}

void main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
