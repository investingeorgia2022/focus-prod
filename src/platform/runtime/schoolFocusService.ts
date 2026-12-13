/**
 * @fileoverview Runtime `SchoolFocusRepository` and session lifecycle service
 * for FOCUS SCHOOL (`schoolWorkspaces/{schoolId}/focusSessions`, `focusEvents`,
 * `idempotencyLocks`, and deterministic `activeFocusSessionLocks`).
 *
 * Enforces Founder Decisions D-3.08 through D-3.12:
 * - Strict SCHOOL domain & tenant isolation via `TrustedSecurityGuard`
 * - Self-only access to individual focus sessions and events (D-3.08)
 * - Default 25m (1500s), min 1s, max 180m (10800s), early completion allowed (D-3.09)
 * - Separate SCHOOL runtime service (D-3.10)
 * - Deterministic per-user active/paused session lock (D-3.11)
 * - Informational-only `break_taken` events & manual abandonment (`session_cancelled`) (D-3.12)
 * - Server-authoritative elapsed seconds, atomic idempotent finalization, and immutable audits
 * - Zero student behavioral surveillance and zero automatic TTL/deletion
 */

import { ACCESS_DOMAINS } from '../access/domains';
import { SCHOOL_PERMISSIONS } from '../access/permissions';
import {
  SCHOOL_SUBCOLLECTIONS,
  assertSafeIdSegment,
  buildSchoolCollectionPath,
  buildSchoolDocumentPath,
  resolveCanonicalWorkspaceRoot,
} from '../database/collections';
import { SchoolFocusRepository } from '../database/repositories';
import {
  FocusEventDoc,
  SchoolFocusEventDoc,
  SchoolFocusSessionDoc,
  WORKSPACE_IDEMPOTENCY_OPERATIONS,
} from '../database/schemas/focusAndRewards';
import { SchoolStructureUnitDoc } from '../database/schemas/structures';
import { IsoTimestampString } from '../database/types';
import {
  validateFocusEventDoc,
  validateFocusSessionDoc,
  validateFocusSessionFinalization,
  validateSchoolStructureUnitDoc,
} from '../database/validation';
import { BackendDataResult, SchoolCallerContext } from '../organizations/contracts';
import { assertSameOrganizationScope } from '../organizations/isolation';
import { isValidIsoTimestamp } from '../organizations/validation';
import { RuntimeAuditService } from './auditService';
import {
  buildSessionCompletionOrAbandonTransition,
  buildSessionPauseOrResumeTransition,
  computeServerElapsedFocusedSeconds,
  isSessionActiveOrPaused,
  isSessionTerminal,
  resolvePlannedDurationSeconds,
  validateNonSurveillanceEventMetadata,
} from './focusSessionPolicy';
import { AtomicIdempotencyCoordinator } from './idempotency';
import {
  ClockPort,
  DocumentStorePort,
  IdGeneratorPort,
  RuntimeServiceError,
  TransactionContextPort,
  okResult,
  toBackendErrorResult,
} from './ports';
import { TrustedSecurityGuard } from './securityGuard';

export interface ActiveSchoolFocusSessionLockDoc {
  readonly organizationId: string;
  readonly domain: 'school';
  readonly userId: string;
  readonly sessionId: string | null;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface StartSchoolFocusSessionInput {
  readonly sessionId?: string;
  readonly targetDurationSeconds?: number;
  readonly structureId?: string;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface TransitionSchoolFocusSessionInput {
  readonly sessionId: string;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface FinalizeSchoolFocusSessionInput {
  readonly sessionId: string;
  readonly idempotencyKey: string;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

const ACTIVE_LOCK_SUBCOLLECTION = 'activeFocusSessionLocks';

export class RuntimeSchoolFocusService implements SchoolFocusRepository {
  private readonly store: DocumentStorePort;
  private readonly clock: ClockPort;
  private readonly idGenerator: IdGeneratorPort;
  private readonly guard: TrustedSecurityGuard;
  private readonly audit: RuntimeAuditService;
  private readonly idempotency: AtomicIdempotencyCoordinator;

  constructor(deps: {
    readonly store: DocumentStorePort;
    readonly clock: ClockPort;
    readonly idGenerator: IdGeneratorPort;
    readonly guard: TrustedSecurityGuard;
    readonly audit: RuntimeAuditService;
    readonly idempotency: AtomicIdempotencyCoordinator;
  }) {
    this.store = deps.store;
    this.clock = deps.clock;
    this.idGenerator = deps.idGenerator;
    this.guard = deps.guard;
    this.audit = deps.audit;
    this.idempotency = deps.idempotency;
  }

  async createSession(
    caller: SchoolCallerContext,
    input: StartSchoolFocusSessionInput = {}
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>> {
    return this.startSession(caller, input);
  }

  async startSession(
    caller: SchoolCallerContext,
    input: StartSchoolFocusSessionInput = {}
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
      const workspaceRoot = resolveCanonicalWorkspaceRoot(auth.organization);

      const plannedDuration = resolvePlannedDurationSeconds(
        input.targetDurationSeconds
      );
      const sanitizedMetadata = validateNonSurveillanceEventMetadata(
        input.metadata
      );

      const safeSessionId =
        input.sessionId !== undefined
          ? this.safeId(input.sessionId, 'FocusSession.id')
          : this.safeId(this.idGenerator.nextId('fsess'), 'FocusSession.id');

      const safeStructureId =
        input.structureId !== undefined
          ? this.safeId(input.structureId, 'structureId')
          : undefined;

      const eventId = this.safeId(
        this.idGenerator.nextId('fevt'),
        'FocusEvent.id'
      );
      const nowIso = this.clock.nowIso();
      if (!isValidIsoTimestamp(nowIso)) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          'Server clock returned an invalid ISO timestamp.'
        );
      }

      const schoolId = auth.organization.id;
      const userId = auth.callerUserId;
      const lockPath = this.buildLockPath(workspaceRoot, schoolId, userId);
      const sessionPath = buildSchoolDocumentPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const eventPath = buildSchoolDocumentPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.FOCUS_EVENTS,
        eventId
      );

      const created = await this.store.runTransaction(async (tx) => {
        // 1. Read lock, optional referenced session, and optional structure before writes.
        const existingLock =
          await tx.get<ActiveSchoolFocusSessionLockDoc>(lockPath);

        if (existingLock) {
          this.verifyLockOwnership(existingLock, schoolId, userId);

          if (existingLock.sessionId !== null) {
            const lockedSessionPath = buildSchoolDocumentPath(
              schoolId,
              SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS,
              this.safeId(existingLock.sessionId, 'ActiveFocusSessionLock.sessionId')
            );
            const lockedSession =
              await tx.get<SchoolFocusSessionDoc>(lockedSessionPath);
            if (!lockedSession) {
              throw new RuntimeServiceError(
                'CONFLICT',
                `Active session lock for user "${userId}" points to missing session "${existingLock.sessionId}" and requires reconciliation.`
              );
            }
            this.verifySessionRecord(lockedSession, schoolId);
            if (lockedSession.userId !== userId) {
              throw new RuntimeServiceError(
                'CONFLICT',
                `Active session lock for user "${userId}" points to inconsistent session ownership and requires reconciliation.`
              );
            }
            if (
              isSessionTerminal(lockedSession.status) ||
              lockedSession.validatedAt !== undefined
            ) {
              throw new RuntimeServiceError(
                'CONFLICT',
                `Active session lock for user "${userId}" points to already finalized session "${lockedSession.id}" and requires reconciliation.`
              );
            }
            throw new RuntimeServiceError(
              'CONFLICT',
              `User "${userId}" already has an active or paused focus session in school "${schoolId}".`
            );
          }
        }

        if (safeStructureId !== undefined) {
          const structurePath = buildSchoolDocumentPath(
            schoolId,
            SCHOOL_SUBCOLLECTIONS.STRUCTURES,
            safeStructureId
          );
          const structure =
            await tx.get<SchoolStructureUnitDoc>(structurePath);
          if (!structure) {
            throw new RuntimeServiceError(
              'NOT_FOUND',
              `School structure "${safeStructureId}" was not found.`
            );
          }
          try {
            assertSameOrganizationScope(schoolId, 'school', structure);
          } catch (err) {
            throw new RuntimeServiceError(
              'CROSS_DOMAIN_DENIED',
              err instanceof Error ? err.message : 'Tenant boundary mismatch.'
            );
          }
          const structCheck = validateSchoolStructureUnitDoc(structure);
          if (!structCheck.valid || !structure.active) {
            throw new RuntimeServiceError(
              'VALIDATION_FAILED',
              `School structure "${safeStructureId}" is invalid or inactive.`
            );
          }
        }

        const sessionDoc: SchoolFocusSessionDoc = {
          id: safeSessionId,
          organizationId: schoolId,
          organizationType: 'school',
          domain: ACCESS_DOMAINS.SCHOOL,
          createdBy: userId,
          userId,
          status: 'active',
          targetDurationSeconds: plannedDuration,
          elapsedFocusedSeconds: 0,
          startedAt: nowIso,
          ...(safeStructureId !== undefined ? { structureId: safeStructureId } : {}),
          createdAt: nowIso,
          updatedAt: nowIso,
          schemaVersion: 1,
        };

        const sessionCheck = validateFocusSessionDoc(sessionDoc);
        if (!sessionCheck.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `SchoolFocusSessionDoc failed validation: ${sessionCheck.errors[0]}`
          );
        }

        const startEvent: SchoolFocusEventDoc = {
          id: eventId,
          organizationId: schoolId,
          organizationType: 'school',
          domain: ACCESS_DOMAINS.SCHOOL,
          createdBy: userId,
          sessionId: sessionDoc.id,
          userId,
          eventType: 'session_started',
          occurredAt: nowIso,
          ...(sanitizedMetadata ? { metadata: sanitizedMetadata } : {}),
          createdAt: nowIso,
          updatedAt: nowIso,
          schemaVersion: 1,
        };

        const eventCheck = validateFocusEventDoc(startEvent, sessionDoc);
        if (!eventCheck.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Initial session_started event failed validation: ${eventCheck.errors[0]}`
          );
        }

        const nextLock: ActiveSchoolFocusSessionLockDoc = {
          organizationId: schoolId,
          domain: 'school',
          userId,
          sessionId: sessionDoc.id,
          createdAt: existingLock ? existingLock.createdAt : nowIso,
          updatedAt: nowIso,
        };

        // 2. Transactional writes
        await tx.create(sessionPath, sessionDoc);
        await tx.create(eventPath, startEvent);
        if (existingLock) {
          await tx.set(lockPath, nextLock);
        } else {
          await tx.create(lockPath, nextLock);
        }

        await this.audit.appendWithinTransaction(tx, {
          organizationId: schoolId,
          domain: ACCESS_DOMAINS.SCHOOL,
          actorUserId: userId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'school.focus_session.started',
          targetCollection: buildSchoolCollectionPath(
            schoolId,
            SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS
          ),
          targetDocumentId: sessionDoc.id,
          occurredAt: nowIso,
          metadata: {
            targetDurationSeconds: plannedDuration,
          },
          schemaVersion: 1,
        });

        return sessionDoc;
      });

      return okResult(created);
    } catch (err) {
      return toBackendErrorResult<SchoolFocusSessionDoc>(err);
    }
  }

  async getSessionById(
    caller: SchoolCallerContext,
    sessionId: string
  ): Promise<BackendDataResult<SchoolFocusSessionDoc | null>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeSessionId = this.safeId(sessionId, 'sessionId');
      const sessionPath = buildSchoolDocumentPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const session = await this.store.get<SchoolFocusSessionDoc>(sessionPath);
      if (!session) {
        return okResult<SchoolFocusSessionDoc | null>(null);
      }

      const verified = this.verifySessionRecord(session, auth.organization.id);
      this.assertSelfOwnership(verified.userId, auth.callerUserId);

      return okResult(verified);
    } catch (err) {
      return toBackendErrorResult<SchoolFocusSessionDoc | null>(err);
    }
  }

  async getActiveOrPausedSession(
    caller: SchoolCallerContext,
    userId?: string
  ): Promise<BackendDataResult<SchoolFocusSessionDoc | null>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
      const workspaceRoot = resolveCanonicalWorkspaceRoot(auth.organization);

      if (userId !== undefined) {
        const safeRequestedUserId = this.safeId(userId, 'userId');
        this.assertSelfOwnership(safeRequestedUserId, auth.callerUserId);
      }

      const lockPath = this.buildLockPath(
        workspaceRoot,
        auth.organization.id,
        auth.callerUserId
      );
      const lock = await this.store.get<ActiveSchoolFocusSessionLockDoc>(lockPath);
      if (!lock || lock.sessionId === null) {
        return okResult<SchoolFocusSessionDoc | null>(null);
      }

      this.verifyLockOwnership(lock, auth.organization.id, auth.callerUserId);
      const sessionPath = buildSchoolDocumentPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS,
        this.safeId(lock.sessionId, 'ActiveFocusSessionLock.sessionId')
      );
      const session = await this.store.get<SchoolFocusSessionDoc>(sessionPath);
      if (!session) {
        throw new RuntimeServiceError(
          'CONFLICT',
          `Active session lock for user "${auth.callerUserId}" references missing session "${lock.sessionId}".`
        );
      }
      const verified = this.verifySessionRecord(session, auth.organization.id);
      this.assertSelfOwnership(verified.userId, auth.callerUserId);

      if (!isSessionActiveOrPaused(verified.status) || verified.validatedAt !== undefined) {
        throw new RuntimeServiceError(
          'CONFLICT',
          `Active session lock references non-active session "${verified.id}" (${verified.status}).`
        );
      }

      return okResult(verified);
    } catch (err) {
      return toBackendErrorResult<SchoolFocusSessionDoc | null>(err);
    }
  }

  async listUserSessions(
    caller: SchoolCallerContext,
    userId: string
  ): Promise<BackendDataResult<readonly SchoolFocusSessionDoc[]>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeTargetUserId = this.safeId(userId, 'userId');
      this.assertSelfOwnership(safeTargetUserId, auth.callerUserId);

      const collectionPath = buildSchoolCollectionPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS
      );
      const rawDocs = await this.store.list<SchoolFocusSessionDoc>(collectionPath);

      const owned = rawDocs
        .map((doc) => this.verifySessionRecord(doc, auth.organization.id))
        .filter((doc) => doc.userId === auth.callerUserId);

      return okResult(owned);
    } catch (err) {
      return toBackendErrorResult<readonly SchoolFocusSessionDoc[]>(err);
    }
  }

  async listSessionEvents(
    caller: SchoolCallerContext,
    sessionId: string
  ): Promise<BackendDataResult<readonly FocusEventDoc[]>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeSessionId = this.safeId(sessionId, 'sessionId');
      const sessionPath = buildSchoolDocumentPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const session = await this.store.get<SchoolFocusSessionDoc>(sessionPath);
      if (!session) {
        throw new RuntimeServiceError(
          'NOT_FOUND',
          `Focus session "${safeSessionId}" was not found.`
        );
      }

      const verifiedSession = this.verifySessionRecord(session, auth.organization.id);
      this.assertSelfOwnership(verifiedSession.userId, auth.callerUserId);

      const eventsPath = buildSchoolCollectionPath(
        auth.organization.id,
        SCHOOL_SUBCOLLECTIONS.FOCUS_EVENTS
      );
      const allEvents = await this.store.list<FocusEventDoc>(eventsPath);
      const sessionEvents = allEvents
        .filter((ev) => ev.sessionId === verifiedSession.id)
        .map((ev) => this.verifyStoredEvent(ev, verifiedSession))
        .sort(
          (a, b) =>
            Date.parse(a.occurredAt) - Date.parse(b.occurredAt) ||
            Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
            a.id.localeCompare(b.id)
        );

      return okResult(sessionEvents);
    } catch (err) {
      return toBackendErrorResult<readonly FocusEventDoc[]>(err);
    }
  }

  async pauseSession(
    caller: SchoolCallerContext,
    input: TransitionSchoolFocusSessionInput
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>> {
    return this.runPauseOrResume(caller, input, 'pause');
  }

  async resumeSession(
    caller: SchoolCallerContext,
    input: TransitionSchoolFocusSessionInput
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>> {
    return this.runPauseOrResume(caller, input, 'resume');
  }

  async completeSession(
    caller: SchoolCallerContext,
    input: FinalizeSchoolFocusSessionInput
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>> {
    return this.runIdempotentFinalization(
      caller,
      input.sessionId,
      input.idempotencyKey,
      'completed',
      'complete',
      input.metadata
    );
  }

  async abandonSession(
    caller: SchoolCallerContext,
    input: FinalizeSchoolFocusSessionInput
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>> {
    return this.runIdempotentFinalization(
      caller,
      input.sessionId,
      input.idempotencyKey,
      'cancelled',
      'abandon',
      input.metadata
    );
  }

  /**
   * Implements `SchoolFocusRepository.appendSessionEventCreateOnly`.
   * Strictly restricted to informational non-surveillance `break_taken` events
   * on an active or paused self-owned session. Lifecycle events MUST flow
   * through `startSession`/`pauseSession`/`resumeSession`/`completeSession`/`abandonSession`.
   */
  async appendSessionEventCreateOnly(
    caller: SchoolCallerContext,
    event: Omit<FocusEventDoc, 'createdAt' | 'updatedAt'>
  ): Promise<BackendDataResult<FocusEventDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
      const workspaceRoot = resolveCanonicalWorkspaceRoot(auth.organization);

      const schoolId = auth.organization.id;
      const safeEventId = this.safeId(event.id, 'FocusEvent.id');
      const safeSessionId = this.safeId(event.sessionId, 'FocusEvent.sessionId');
      const safeUserId = this.safeId(event.userId, 'FocusEvent.userId');
      const safeOrgId = this.safeId(event.organizationId, 'FocusEvent.organizationId');

      if (
        safeOrgId !== schoolId ||
        event.organizationType !== 'school' ||
        event.domain !== ACCESS_DOMAINS.SCHOOL
      ) {
        throw new RuntimeServiceError(
          'CROSS_DOMAIN_DENIED',
          'FocusEvent organization/domain does not match caller SCHOOL workspace.'
        );
      }

      this.assertSelfOwnership(safeUserId, auth.callerUserId);
      if (event.createdBy !== auth.callerUserId) {
        throw new RuntimeServiceError(
          'FORBIDDEN',
          'FocusEvent createdBy must equal authenticated caller.'
        );
      }

      if (event.eventType !== 'break_taken') {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `Direct event append supports informational "break_taken" only; "${event.eventType}" must be recorded via session lifecycle operations.`
        );
      }

      const sanitizedMetadata = validateNonSurveillanceEventMetadata(
        event.metadata
      );
      const nowIso = this.clock.nowIso();
      if (!isValidIsoTimestamp(event.occurredAt) || !isValidIsoTimestamp(nowIso)) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          'FocusEvent occurredAt and server clock must be valid ISO 8601 timestamps.'
        );
      }
      if (Date.parse(event.occurredAt) > Date.parse(nowIso)) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          'FocusEvent occurredAt cannot be in the future relative to server clock.'
        );
      }

      const sessionPath = buildSchoolDocumentPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const eventPath = buildSchoolDocumentPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.FOCUS_EVENTS,
        safeEventId
      );
      const lockPath = this.buildLockPath(workspaceRoot, schoolId, auth.callerUserId);

      const created = await this.store.runTransaction(async (tx) => {
        const session = await tx.get<SchoolFocusSessionDoc>(sessionPath);
        if (!session) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Parent focus session "${safeSessionId}" was not found.`
          );
        }
        const verifiedSession = this.verifySessionRecord(session, schoolId);
        this.assertSelfOwnership(verifiedSession.userId, auth.callerUserId);

        if (
          verifiedSession.validatedAt !== undefined ||
          !isSessionActiveOrPaused(verifiedSession.status)
        ) {
          throw new RuntimeServiceError(
            'CONFLICT',
            `Cannot append FocusEvent to finalized or non-active session "${safeSessionId}".`
          );
        }

        const lock = await tx.get<ActiveSchoolFocusSessionLockDoc>(lockPath);
        this.verifyHeldLockForSession(lock, schoolId, auth.callerUserId, verifiedSession.id);

        const fullEvent: SchoolFocusEventDoc = {
          id: safeEventId,
          organizationId: schoolId,
          organizationType: 'school',
          domain: ACCESS_DOMAINS.SCHOOL,
          createdBy: auth.callerUserId,
          sessionId: verifiedSession.id,
          userId: auth.callerUserId,
          eventType: 'break_taken',
          occurredAt: event.occurredAt,
          ...(sanitizedMetadata ? { metadata: sanitizedMetadata } : {}),
          createdAt: nowIso,
          updatedAt: nowIso,
          schemaVersion: event.schemaVersion || 1,
        };

        const check = validateFocusEventDoc(fullEvent, verifiedSession);
        if (!check.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `FocusEvent failed validation: ${check.errors[0]}`
          );
        }

        await tx.create(eventPath, fullEvent);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: schoolId,
          domain: ACCESS_DOMAINS.SCHOOL,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'school.focus_event.break_taken',
          targetCollection: buildSchoolCollectionPath(
            schoolId,
            SCHOOL_SUBCOLLECTIONS.FOCUS_EVENTS
          ),
          targetDocumentId: fullEvent.id,
          occurredAt: nowIso,
          metadata: {
            sessionId: verifiedSession.id,
          },
          schemaVersion: 1,
        });

        return fullEvent;
      });

      return okResult(created);
    } catch (err) {
      return toBackendErrorResult<FocusEventDoc>(err);
    }
  }

  /**
   * Implements `SchoolFocusRepository.validateAndFinalizeSession`.
   */
  async validateAndFinalizeSession(
    caller: SchoolCallerContext,
    request: {
      readonly sessionId: string;
      readonly idempotencyKey: string;
    }
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>> {
    return this.runIdempotentFinalization(
      caller,
      request.sessionId,
      request.idempotencyKey,
      'completed',
      'validate_and_finalize'
    );
  }

  private async runPauseOrResume(
    caller: SchoolCallerContext,
    input: TransitionSchoolFocusSessionInput,
    action: 'pause' | 'resume'
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
      const workspaceRoot = resolveCanonicalWorkspaceRoot(auth.organization);

      const schoolId = auth.organization.id;
      const safeSessionId = this.safeId(input.sessionId, 'sessionId');
      const eventId = this.safeId(
        this.idGenerator.nextId('fevt'),
        'FocusEvent.id'
      );
      const nowIso = this.clock.nowIso();

      const sessionPath = buildSchoolDocumentPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const eventsPath = buildSchoolCollectionPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.FOCUS_EVENTS
      );
      const eventPath = buildSchoolDocumentPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.FOCUS_EVENTS,
        eventId
      );
      const lockPath = this.buildLockPath(workspaceRoot, schoolId, auth.callerUserId);

      const updated = await this.store.runTransaction(async (tx) => {
        // Reads before writes
        const existingSession = await tx.get<SchoolFocusSessionDoc>(sessionPath);
        if (!existingSession) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Focus session "${safeSessionId}" was not found.`
          );
        }
        const verifiedSession = this.verifySessionRecord(existingSession, schoolId);
        this.assertSelfOwnership(verifiedSession.userId, auth.callerUserId);

        const lock = await tx.get<ActiveSchoolFocusSessionLockDoc>(lockPath);
        if (
          isSessionActiveOrPaused(verifiedSession.status) &&
          verifiedSession.validatedAt === undefined
        ) {
          this.verifyHeldLockForSession(
            lock,
            schoolId,
            auth.callerUserId,
            verifiedSession.id
          );
        }

        const rawEvents = await tx.list<FocusEventDoc>(eventsPath);
        const sessionEvents = rawEvents
          .filter((ev) => ev.sessionId === verifiedSession.id)
          .map((ev) => this.verifyStoredEvent(ev, verifiedSession));

        const { nextSession, event } = buildSessionPauseOrResumeTransition({
          existingSession: verifiedSession,
          existingEvents: sessionEvents,
          action,
          eventId,
          nowIso,
          metadata: input.metadata,
        });

        // Writes
        await tx.create(eventPath, event);
        await tx.set(sessionPath, nextSession);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: schoolId,
          domain: ACCESS_DOMAINS.SCHOOL,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action:
            action === 'pause'
              ? 'school.focus_session.paused'
              : 'school.focus_session.resumed',
          targetCollection: buildSchoolCollectionPath(
            schoolId,
            SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS
          ),
          targetDocumentId: nextSession.id,
          occurredAt: nowIso,
          metadata: {
            elapsedFocusedSeconds: nextSession.elapsedFocusedSeconds,
          },
          schemaVersion: 1,
        });

        return nextSession as SchoolFocusSessionDoc;
      });

      return okResult(updated);
    } catch (err) {
      return toBackendErrorResult<SchoolFocusSessionDoc>(err);
    }
  }

  private async runIdempotentFinalization(
    caller: SchoolCallerContext,
    sessionId: string,
    idempotencyKey: string,
    targetTerminalStatus: 'completed' | 'cancelled',
    operationTag: 'complete' | 'abandon' | 'validate_and_finalize',
    metadata?: Readonly<Record<string, string | number | boolean>>
  ): Promise<BackendDataResult<SchoolFocusSessionDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]
      );
      const workspaceRoot = resolveCanonicalWorkspaceRoot(auth.organization);

      const schoolId = auth.organization.id;
      const safeSessionId = this.safeId(sessionId, 'sessionId');
      const safeIdemKey = this.safeId(idempotencyKey, 'idempotencyKey');
      const sanitizedMetadata = validateNonSurveillanceEventMetadata(metadata);
      const nowIso = this.clock.nowIso();

      const sessionPath = buildSchoolDocumentPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const eventsPath = buildSchoolCollectionPath(
        schoolId,
        SCHOOL_SUBCOLLECTIONS.FOCUS_EVENTS
      );
      const lockPath = this.buildLockPath(workspaceRoot, schoolId, auth.callerUserId);

      const resultDoc = await this.store.runTransaction(async (tx) => {
        const outcome = await this.idempotency.executeWorkspaceOperation(
          tx,
          {
            operation: WORKSPACE_IDEMPOTENCY_OPERATIONS.FOCUS_SESSION_FINALIZATION,
            idempotencyKey: safeIdemKey,
            organizationId: schoolId,
            domain: ACCESS_DOMAINS.SCHOOL,
            userId: auth.callerUserId,
            callerUserId: auth.callerUserId,
            callerDomain: ACCESS_DOMAINS.SCHOOL,
            payload: {
              sessionId: safeSessionId,
              action: operationTag,
              ...(sanitizedMetadata ? { metadata: sanitizedMetadata } : {}),
            },
            nowIso,
          },
          async (innerTx) => {
            const existingSession =
              await innerTx.get<SchoolFocusSessionDoc>(sessionPath);
            if (!existingSession) {
              throw new RuntimeServiceError(
                'NOT_FOUND',
                `Focus session "${safeSessionId}" was not found.`
              );
            }
            const verifiedSession = this.verifySessionRecord(
              existingSession,
              schoolId
            );
            this.assertSelfOwnership(verifiedSession.userId, auth.callerUserId);

            if (verifiedSession.validatedAt !== undefined) {
              throw new RuntimeServiceError(
                'CONFLICT',
                `Focus session "${verifiedSession.id}" is already validated and cannot be finalized again.`
              );
            }

            const lock =
              await innerTx.get<ActiveSchoolFocusSessionLockDoc>(lockPath);

            const rawEvents = await innerTx.list<FocusEventDoc>(eventsPath);
            const sessionEvents = rawEvents
              .filter((ev) => ev.sessionId === verifiedSession.id)
              .map((ev) => this.verifyStoredEvent(ev, verifiedSession));

            let finalizedSession: SchoolFocusSessionDoc;
            let createdEvent: FocusEventDoc | null = null;

            if (isSessionActiveOrPaused(verifiedSession.status)) {
              this.verifyHeldLockForSession(
                lock,
                schoolId,
                auth.callerUserId,
                verifiedSession.id
              );

              const eventId = this.safeId(
                this.idGenerator.nextId('fevt'),
                'FocusEvent.id'
              );
              const built = buildSessionCompletionOrAbandonTransition({
                existingSession: verifiedSession,
                existingEvents: sessionEvents,
                terminalStatus: targetTerminalStatus,
                eventId,
                nowIso,
                metadata: sanitizedMetadata,
              });
              finalizedSession = built.finalizedSession as SchoolFocusSessionDoc;
              createdEvent = built.event;
            } else if (isSessionTerminal(verifiedSession.status)) {
              // Existing terminal session not yet validatedAt-stamped (e.g., repository finalization)
              const elapsedFocusedSeconds = computeServerElapsedFocusedSeconds(
                verifiedSession,
                sessionEvents,
                nowIso
              );
              const finalCheck = validateFocusSessionFinalization(
                verifiedSession,
                {
                  status: verifiedSession.status as 'completed' | 'cancelled',
                  endedAt: verifiedSession.endedAt ?? nowIso,
                  validatedAt: nowIso,
                  updatedAt: nowIso,
                  elapsedFocusedSeconds,
                }
              );
              if (!finalCheck.valid) {
                throw new RuntimeServiceError(
                  'VALIDATION_FAILED',
                  `FocusSession finalization failed validation: ${finalCheck.errors[0]}`
                );
              }
              finalizedSession = {
                ...verifiedSession,
                elapsedFocusedSeconds,
                endedAt: verifiedSession.endedAt ?? nowIso,
                validatedAt: nowIso,
                updatedAt: nowIso,
              };
            } else {
              throw new RuntimeServiceError(
                'CONFLICT',
                `Cannot finalize session "${verifiedSession.id}" from status "${verifiedSession.status}".`
              );
            }

            if (createdEvent) {
              const eventPath = buildSchoolDocumentPath(
                schoolId,
                SCHOOL_SUBCOLLECTIONS.FOCUS_EVENTS,
                createdEvent.id
              );
              await innerTx.create(eventPath, createdEvent);
            }

            await innerTx.set(sessionPath, finalizedSession);

            if (lock && lock.sessionId === finalizedSession.id) {
              this.verifyLockOwnership(lock, schoolId, auth.callerUserId);
              const releasedLock: ActiveSchoolFocusSessionLockDoc = {
                organizationId: lock.organizationId,
                domain: 'school',
                userId: lock.userId,
                sessionId: null,
                createdAt: lock.createdAt,
                updatedAt: nowIso,
              };
              await innerTx.set(lockPath, releasedLock);
            }

            await this.audit.appendWithinTransaction(innerTx, {
              organizationId: schoolId,
              domain: ACCESS_DOMAINS.SCHOOL,
              actorUserId: auth.callerUserId,
              actorType: 'human',
              actorRoles: auth.membership.roles,
              action:
                finalizedSession.status === 'cancelled'
                  ? 'school.focus_session.cancelled'
                  : 'school.focus_session.completed',
              targetCollection: buildSchoolCollectionPath(
                schoolId,
                SCHOOL_SUBCOLLECTIONS.FOCUS_SESSIONS
              ),
              targetDocumentId: finalizedSession.id,
              occurredAt: nowIso,
              metadata: {
                elapsedFocusedSeconds: finalizedSession.elapsedFocusedSeconds,
                status: finalizedSession.status,
              },
              schemaVersion: 1,
            });

            return {
              targetDocumentId: finalizedSession.id,
              result: finalizedSession,
            };
          }
        );

        if (!outcome.deduplicated) {
          return outcome.result;
        }

        const existingFinalized =
          await tx.get<SchoolFocusSessionDoc>(sessionPath);
        if (!existingFinalized) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Finalized session "${safeSessionId}" could not be reloaded for idempotent replay.`
          );
        }
        const verified = this.verifySessionRecord(existingFinalized, schoolId);
        this.assertSelfOwnership(verified.userId, auth.callerUserId);
        return verified;
      });

      return okResult(resultDoc);
    } catch (err) {
      return toBackendErrorResult<SchoolFocusSessionDoc>(err);
    }
  }

  private buildLockPath(
    workspaceRoot: string,
    schoolId: string,
    userId: string
  ): string {
    const safeSchool = this.safeId(schoolId, 'schoolId');
    const safeUser = this.safeId(userId, 'userId');
    return `${workspaceRoot}/${ACTIVE_LOCK_SUBCOLLECTION}/${safeSchool}:school:${safeUser}`;
  }

  private verifyLockOwnership(
    lock: ActiveSchoolFocusSessionLockDoc,
    schoolId: string,
    userId: string
  ): void {
    if (
      lock.organizationId !== schoolId ||
      lock.domain !== ACCESS_DOMAINS.SCHOOL ||
      lock.userId !== userId ||
      !isValidIsoTimestamp(lock.createdAt) ||
      !isValidIsoTimestamp(lock.updatedAt)
    ) {
      throw new RuntimeServiceError(
        'CONFLICT',
        `Active session lock for user "${userId}" in school "${schoolId}" failed integrity check and requires reconciliation.`
      );
    }
  }

  private verifyHeldLockForSession(
    lock: ActiveSchoolFocusSessionLockDoc | null,
    schoolId: string,
    userId: string,
    sessionId: string
  ): void {
    if (!lock) {
      throw new RuntimeServiceError(
        'CONFLICT',
        `Missing active session lock for session "${sessionId}"; reconciliation required.`
      );
    }
    this.verifyLockOwnership(lock, schoolId, userId);
    if (lock.sessionId !== sessionId) {
      throw new RuntimeServiceError(
        'CONFLICT',
        `Active session lock mismatch for session "${sessionId}" (locked session: "${String(lock.sessionId)}").`
      );
    }
  }

  private verifySessionRecord(
    doc: SchoolFocusSessionDoc,
    schoolId: string
  ): SchoolFocusSessionDoc {
    try {
      assertSameOrganizationScope(schoolId, 'school', doc);
    } catch (err) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        err instanceof Error ? err.message : 'Tenant boundary violation.'
      );
    }
    const check = validateFocusSessionDoc(doc);
    if (!check.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `SchoolFocusSessionDoc failed validation: ${check.errors[0]}`
      );
    }
    return doc;
  }

  private verifyStoredEvent(
    event: FocusEventDoc,
    parentSession: SchoolFocusSessionDoc
  ): FocusEventDoc {
    try {
      assertSameOrganizationScope(parentSession.organizationId, 'school', event);
    } catch (err) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        err instanceof Error ? err.message : 'Tenant boundary violation.'
      );
    }
    if (
      event.sessionId !== parentSession.id ||
      event.userId !== parentSession.userId ||
      !isValidIsoTimestamp(event.occurredAt) ||
      !isValidIsoTimestamp(event.createdAt) ||
      !isValidIsoTimestamp(event.updatedAt) ||
      Date.parse(event.occurredAt) < Date.parse(parentSession.startedAt)
    ) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Stored FocusEvent "${event.id}" failed ownership or chronological validation.`
      );
    }
    validateNonSurveillanceEventMetadata(event.metadata);
    return event;
  }

  private assertSelfOwnership(ownerUserId: string, callerUserId: string): void {
    if (ownerUserId !== callerUserId) {
      throw new RuntimeServiceError(
        'FORBIDDEN',
        'Individual focus sessions and events are strictly self-only.'
      );
    }
  }

  private safeId(value: string, label: string): string {
    try {
      return assertSafeIdSegment(value, label);
    } catch (err) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        err instanceof Error ? err.message : `Invalid ${label}.`
      );
    }
  }
}
