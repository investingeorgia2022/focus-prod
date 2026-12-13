/**
 * @fileoverview Runtime `WorkFocusRepository` and session lifecycle service
 * for FOCUS WORK (`workWorkspaces/{companyId}/focusSessions`, `focusEvents`,
 * `idempotencyLocks`, and deterministic `activeFocusSessionLocks`).
 *
 * Enforces Founder Decisions D-3.08 through D-3.12:
 * - Strict WORK domain & company isolation via `TrustedSecurityGuard`
 * - Self-only access to individual focus sessions and events (D-3.08)
 * - Default 25m (1500s), min 1s, max 180m (10800s), early completion allowed (D-3.09)
 * - Separate WORK runtime service (D-3.10)
 * - Deterministic per-user active/paused session lock (D-3.11)
 * - Informational-only `break_taken` events & manual abandonment (`session_cancelled`) (D-3.12)
 * - Server-authoritative elapsed seconds, atomic idempotent finalization, and immutable audits
 * - Zero employee surveillance and zero automatic TTL/deletion
 */

import { ACCESS_DOMAINS } from '../access/domains';
import { WORK_PERMISSIONS } from '../access/permissions';
import {
  WORK_SUBCOLLECTIONS,
  assertSafeIdSegment,
  buildWorkCollectionPath,
  buildWorkDocumentPath,
  resolveCanonicalWorkspaceRoot,
} from '../database/collections';
import { WorkFocusRepository } from '../database/repositories';
import {
  FocusEventDoc,
  WORKSPACE_IDEMPOTENCY_OPERATIONS,
  WorkFocusEventDoc,
  WorkFocusSessionDoc,
} from '../database/schemas/focusAndRewards';
import { CompanyStructureUnitDoc } from '../database/schemas/structures';
import { IsoTimestampString } from '../database/types';
import {
  validateCompanyStructureUnitDoc,
  validateFocusEventDoc,
  validateFocusSessionDoc,
  validateFocusSessionFinalization,
} from '../database/validation';
import { BackendDataResult, WorkCallerContext } from '../organizations/contracts';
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
  okResult,
  toBackendErrorResult,
} from './ports';
import { TrustedSecurityGuard } from './securityGuard';

export interface ActiveWorkFocusSessionLockDoc {
  readonly organizationId: string;
  readonly domain: 'work';
  readonly userId: string;
  readonly sessionId: string | null;
  readonly createdAt: IsoTimestampString;
  readonly updatedAt: IsoTimestampString;
}

export interface StartWorkFocusSessionInput {
  readonly sessionId?: string;
  readonly targetDurationSeconds?: number;
  readonly structureId?: string;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface TransitionWorkFocusSessionInput {
  readonly sessionId: string;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface FinalizeWorkFocusSessionInput {
  readonly sessionId: string;
  readonly idempotencyKey: string;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

const ACTIVE_LOCK_SUBCOLLECTION = 'activeFocusSessionLocks';

export class RuntimeCompanyFocusService implements WorkFocusRepository {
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
    caller: WorkCallerContext,
    input: StartWorkFocusSessionInput = {}
  ): Promise<BackendDataResult<WorkFocusSessionDoc>> {
    return this.startSession(caller, input);
  }

  async startSession(
    caller: WorkCallerContext,
    input: StartWorkFocusSessionInput = {}
  ): Promise<BackendDataResult<WorkFocusSessionDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.DASHBOARD_VIEW]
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

      const companyId = auth.organization.id;
      const userId = auth.callerUserId;
      const lockPath = this.buildLockPath(workspaceRoot, companyId, userId);
      const sessionPath = buildWorkDocumentPath(
        companyId,
        WORK_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const eventPath = buildWorkDocumentPath(
        companyId,
        WORK_SUBCOLLECTIONS.FOCUS_EVENTS,
        eventId
      );

      const created = await this.store.runTransaction(async (tx) => {
        // 1. Read lock, optional referenced session, and optional structure before writes.
        const existingLock =
          await tx.get<ActiveWorkFocusSessionLockDoc>(lockPath);

        if (existingLock) {
          this.verifyLockOwnership(existingLock, companyId, userId);

          if (existingLock.sessionId !== null) {
            const lockedSessionPath = buildWorkDocumentPath(
              companyId,
              WORK_SUBCOLLECTIONS.FOCUS_SESSIONS,
              this.safeId(existingLock.sessionId, 'ActiveFocusSessionLock.sessionId')
            );
            const lockedSession =
              await tx.get<WorkFocusSessionDoc>(lockedSessionPath);
            if (!lockedSession) {
              throw new RuntimeServiceError(
                'CONFLICT',
                `Active session lock for user "${userId}" points to missing session "${existingLock.sessionId}" and requires reconciliation.`
              );
            }
            this.verifySessionRecord(lockedSession, companyId);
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
              `User "${userId}" already has an active or paused focus session in company "${companyId}".`
            );
          }
        }

        if (safeStructureId !== undefined) {
          const structurePath = buildWorkDocumentPath(
            companyId,
            WORK_SUBCOLLECTIONS.STRUCTURES,
            safeStructureId
          );
          const structure =
            await tx.get<CompanyStructureUnitDoc>(structurePath);
          if (!structure) {
            throw new RuntimeServiceError(
              'NOT_FOUND',
              `Company structure "${safeStructureId}" was not found.`
            );
          }
          try {
            assertSameOrganizationScope(companyId, 'company', structure);
          } catch (err) {
            throw new RuntimeServiceError(
              'CROSS_DOMAIN_DENIED',
              err instanceof Error ? err.message : 'Tenant boundary mismatch.'
            );
          }
          const structCheck = validateCompanyStructureUnitDoc(structure);
          if (!structCheck.valid || !structure.active) {
            throw new RuntimeServiceError(
              'VALIDATION_FAILED',
              `Company structure "${safeStructureId}" is invalid or inactive.`
            );
          }
        }

        const sessionDoc: WorkFocusSessionDoc = {
          id: safeSessionId,
          organizationId: companyId,
          organizationType: 'company',
          domain: ACCESS_DOMAINS.WORK,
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
            `WorkFocusSessionDoc failed validation: ${sessionCheck.errors[0]}`
          );
        }

        const startEvent: WorkFocusEventDoc = {
          id: eventId,
          organizationId: companyId,
          organizationType: 'company',
          domain: ACCESS_DOMAINS.WORK,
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

        const nextLock: ActiveWorkFocusSessionLockDoc = {
          organizationId: companyId,
          domain: 'work',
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
          organizationId: companyId,
          domain: ACCESS_DOMAINS.WORK,
          actorUserId: userId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'work.focus_session.started',
          targetCollection: buildWorkCollectionPath(
            companyId,
            WORK_SUBCOLLECTIONS.FOCUS_SESSIONS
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
      return toBackendErrorResult<WorkFocusSessionDoc>(err);
    }
  }

  async getSessionById(
    caller: WorkCallerContext,
    sessionId: string
  ): Promise<BackendDataResult<WorkFocusSessionDoc | null>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.DASHBOARD_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeSessionId = this.safeId(sessionId, 'sessionId');
      const sessionPath = buildWorkDocumentPath(
        auth.organization.id,
        WORK_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const session = await this.store.get<WorkFocusSessionDoc>(sessionPath);
      if (!session) {
        return okResult<WorkFocusSessionDoc | null>(null);
      }

      const verified = this.verifySessionRecord(session, auth.organization.id);
      this.assertSelfOwnership(verified.userId, auth.callerUserId);

      return okResult(verified);
    } catch (err) {
      return toBackendErrorResult<WorkFocusSessionDoc | null>(err);
    }
  }

  async getActiveOrPausedSession(
    caller: WorkCallerContext,
    userId?: string
  ): Promise<BackendDataResult<WorkFocusSessionDoc | null>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.DASHBOARD_VIEW]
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
      const lock = await this.store.get<ActiveWorkFocusSessionLockDoc>(lockPath);
      if (!lock || lock.sessionId === null) {
        return okResult<WorkFocusSessionDoc | null>(null);
      }

      this.verifyLockOwnership(lock, auth.organization.id, auth.callerUserId);
      const sessionPath = buildWorkDocumentPath(
        auth.organization.id,
        WORK_SUBCOLLECTIONS.FOCUS_SESSIONS,
        this.safeId(lock.sessionId, 'ActiveFocusSessionLock.sessionId')
      );
      const session = await this.store.get<WorkFocusSessionDoc>(sessionPath);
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
      return toBackendErrorResult<WorkFocusSessionDoc | null>(err);
    }
  }

  async listUserSessions(
    caller: WorkCallerContext,
    userId: string
  ): Promise<BackendDataResult<readonly WorkFocusSessionDoc[]>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.DASHBOARD_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeTargetUserId = this.safeId(userId, 'userId');
      this.assertSelfOwnership(safeTargetUserId, auth.callerUserId);

      const collectionPath = buildWorkCollectionPath(
        auth.organization.id,
        WORK_SUBCOLLECTIONS.FOCUS_SESSIONS
      );
      const rawDocs = await this.store.list<WorkFocusSessionDoc>(collectionPath);

      const owned = rawDocs
        .map((doc) => this.verifySessionRecord(doc, auth.organization.id))
        .filter((doc) => doc.userId === auth.callerUserId);

      return okResult(owned);
    } catch (err) {
      return toBackendErrorResult<readonly WorkFocusSessionDoc[]>(err);
    }
  }

  async listSessionEvents(
    caller: WorkCallerContext,
    sessionId: string
  ): Promise<BackendDataResult<readonly FocusEventDoc[]>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.DASHBOARD_VIEW]
      );
      resolveCanonicalWorkspaceRoot(auth.organization);

      const safeSessionId = this.safeId(sessionId, 'sessionId');
      const sessionPath = buildWorkDocumentPath(
        auth.organization.id,
        WORK_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const session = await this.store.get<WorkFocusSessionDoc>(sessionPath);
      if (!session) {
        throw new RuntimeServiceError(
          'NOT_FOUND',
          `Focus session "${safeSessionId}" was not found.`
        );
      }

      const verifiedSession = this.verifySessionRecord(session, auth.organization.id);
      this.assertSelfOwnership(verifiedSession.userId, auth.callerUserId);

      const eventsPath = buildWorkCollectionPath(
        auth.organization.id,
        WORK_SUBCOLLECTIONS.FOCUS_EVENTS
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
    caller: WorkCallerContext,
    input: TransitionWorkFocusSessionInput
  ): Promise<BackendDataResult<WorkFocusSessionDoc>> {
    return this.runPauseOrResume(caller, input, 'pause');
  }

  async resumeSession(
    caller: WorkCallerContext,
    input: TransitionWorkFocusSessionInput
  ): Promise<BackendDataResult<WorkFocusSessionDoc>> {
    return this.runPauseOrResume(caller, input, 'resume');
  }

  async completeSession(
    caller: WorkCallerContext,
    input: FinalizeWorkFocusSessionInput
  ): Promise<BackendDataResult<WorkFocusSessionDoc>> {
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
    caller: WorkCallerContext,
    input: FinalizeWorkFocusSessionInput
  ): Promise<BackendDataResult<WorkFocusSessionDoc>> {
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
   * Implements `WorkFocusRepository.appendSessionEventCreateOnly`.
   * Strictly restricted to informational non-surveillance `break_taken` events
   * on an active or paused self-owned session.
   */
  async appendSessionEventCreateOnly(
    caller: WorkCallerContext,
    event: Omit<FocusEventDoc, 'createdAt' | 'updatedAt'>
  ): Promise<BackendDataResult<FocusEventDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.DASHBOARD_VIEW]
      );
      const workspaceRoot = resolveCanonicalWorkspaceRoot(auth.organization);

      const companyId = auth.organization.id;
      const safeEventId = this.safeId(event.id, 'FocusEvent.id');
      const safeSessionId = this.safeId(event.sessionId, 'FocusEvent.sessionId');
      const safeUserId = this.safeId(event.userId, 'FocusEvent.userId');
      const safeOrgId = this.safeId(event.organizationId, 'FocusEvent.organizationId');

      if (
        safeOrgId !== companyId ||
        event.organizationType !== 'company' ||
        event.domain !== ACCESS_DOMAINS.WORK
      ) {
        throw new RuntimeServiceError(
          'CROSS_DOMAIN_DENIED',
          'FocusEvent organization/domain does not match caller WORK workspace.'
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

      const sessionPath = buildWorkDocumentPath(
        companyId,
        WORK_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const eventPath = buildWorkDocumentPath(
        companyId,
        WORK_SUBCOLLECTIONS.FOCUS_EVENTS,
        safeEventId
      );
      const lockPath = this.buildLockPath(workspaceRoot, companyId, auth.callerUserId);

      const created = await this.store.runTransaction(async (tx) => {
        const session = await tx.get<WorkFocusSessionDoc>(sessionPath);
        if (!session) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Parent focus session "${safeSessionId}" was not found.`
          );
        }
        const verifiedSession = this.verifySessionRecord(session, companyId);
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

        const lock = await tx.get<ActiveWorkFocusSessionLockDoc>(lockPath);
        this.verifyHeldLockForSession(lock, companyId, auth.callerUserId, verifiedSession.id);

        const fullEvent: WorkFocusEventDoc = {
          id: safeEventId,
          organizationId: companyId,
          organizationType: 'company',
          domain: ACCESS_DOMAINS.WORK,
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
          organizationId: companyId,
          domain: ACCESS_DOMAINS.WORK,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action: 'work.focus_event.break_taken',
          targetCollection: buildWorkCollectionPath(
            companyId,
            WORK_SUBCOLLECTIONS.FOCUS_EVENTS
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
   * Implements `WorkFocusRepository.validateAndFinalizeSession`.
   */
  async validateAndFinalizeSession(
    caller: WorkCallerContext,
    request: {
      readonly sessionId: string;
      readonly idempotencyKey: string;
    }
  ): Promise<BackendDataResult<WorkFocusSessionDoc>> {
    return this.runIdempotentFinalization(
      caller,
      request.sessionId,
      request.idempotencyKey,
      'completed',
      'validate_and_finalize'
    );
  }

  private async runPauseOrResume(
    caller: WorkCallerContext,
    input: TransitionWorkFocusSessionInput,
    action: 'pause' | 'resume'
  ): Promise<BackendDataResult<WorkFocusSessionDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.DASHBOARD_VIEW]
      );
      const workspaceRoot = resolveCanonicalWorkspaceRoot(auth.organization);

      const companyId = auth.organization.id;
      const safeSessionId = this.safeId(input.sessionId, 'sessionId');
      const eventId = this.safeId(
        this.idGenerator.nextId('fevt'),
        'FocusEvent.id'
      );
      const nowIso = this.clock.nowIso();

      const sessionPath = buildWorkDocumentPath(
        companyId,
        WORK_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const eventsPath = buildWorkCollectionPath(
        companyId,
        WORK_SUBCOLLECTIONS.FOCUS_EVENTS
      );
      const eventPath = buildWorkDocumentPath(
        companyId,
        WORK_SUBCOLLECTIONS.FOCUS_EVENTS,
        eventId
      );
      const lockPath = this.buildLockPath(workspaceRoot, companyId, auth.callerUserId);

      const updated = await this.store.runTransaction(async (tx) => {
        const existingSession = await tx.get<WorkFocusSessionDoc>(sessionPath);
        if (!existingSession) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Focus session "${safeSessionId}" was not found.`
          );
        }
        const verifiedSession = this.verifySessionRecord(existingSession, companyId);
        this.assertSelfOwnership(verifiedSession.userId, auth.callerUserId);

        const lock = await tx.get<ActiveWorkFocusSessionLockDoc>(lockPath);
        if (
          isSessionActiveOrPaused(verifiedSession.status) &&
          verifiedSession.validatedAt === undefined
        ) {
          this.verifyHeldLockForSession(
            lock,
            companyId,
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

        await tx.create(eventPath, event);
        await tx.set(sessionPath, nextSession);

        await this.audit.appendWithinTransaction(tx, {
          organizationId: companyId,
          domain: ACCESS_DOMAINS.WORK,
          actorUserId: auth.callerUserId,
          actorType: 'human',
          actorRoles: auth.membership.roles,
          action:
            action === 'pause'
              ? 'work.focus_session.paused'
              : 'work.focus_session.resumed',
          targetCollection: buildWorkCollectionPath(
            companyId,
            WORK_SUBCOLLECTIONS.FOCUS_SESSIONS
          ),
          targetDocumentId: nextSession.id,
          occurredAt: nowIso,
          metadata: {
            elapsedFocusedSeconds: nextSession.elapsedFocusedSeconds,
          },
          schemaVersion: 1,
        });

        return nextSession as WorkFocusSessionDoc;
      });

      return okResult(updated);
    } catch (err) {
      return toBackendErrorResult<WorkFocusSessionDoc>(err);
    }
  }

  private async runIdempotentFinalization(
    caller: WorkCallerContext,
    sessionId: string,
    idempotencyKey: string,
    targetTerminalStatus: 'completed' | 'cancelled',
    operationTag: 'complete' | 'abandon' | 'validate_and_finalize',
    metadata?: Readonly<Record<string, string | number | boolean>>
  ): Promise<BackendDataResult<WorkFocusSessionDoc>> {
    try {
      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller,
        [WORK_PERMISSIONS.DASHBOARD_VIEW]
      );
      const workspaceRoot = resolveCanonicalWorkspaceRoot(auth.organization);

      const companyId = auth.organization.id;
      const safeSessionId = this.safeId(sessionId, 'sessionId');
      const safeIdemKey = this.safeId(idempotencyKey, 'idempotencyKey');
      const sanitizedMetadata = validateNonSurveillanceEventMetadata(metadata);
      const nowIso = this.clock.nowIso();

      const sessionPath = buildWorkDocumentPath(
        companyId,
        WORK_SUBCOLLECTIONS.FOCUS_SESSIONS,
        safeSessionId
      );
      const eventsPath = buildWorkCollectionPath(
        companyId,
        WORK_SUBCOLLECTIONS.FOCUS_EVENTS
      );
      const lockPath = this.buildLockPath(workspaceRoot, companyId, auth.callerUserId);

      const resultDoc = await this.store.runTransaction(async (tx) => {
        const outcome = await this.idempotency.executeWorkspaceOperation(
          tx,
          {
            operation: WORKSPACE_IDEMPOTENCY_OPERATIONS.FOCUS_SESSION_FINALIZATION,
            idempotencyKey: safeIdemKey,
            organizationId: companyId,
            domain: ACCESS_DOMAINS.WORK,
            userId: auth.callerUserId,
            callerUserId: auth.callerUserId,
            callerDomain: ACCESS_DOMAINS.WORK,
            payload: {
              sessionId: safeSessionId,
              action: operationTag,
              ...(sanitizedMetadata ? { metadata: sanitizedMetadata } : {}),
            },
            nowIso,
          },
          async (innerTx) => {
            const existingSession =
              await innerTx.get<WorkFocusSessionDoc>(sessionPath);
            if (!existingSession) {
              throw new RuntimeServiceError(
                'NOT_FOUND',
                `Focus session "${safeSessionId}" was not found.`
              );
            }
            const verifiedSession = this.verifySessionRecord(
              existingSession,
              companyId
            );
            this.assertSelfOwnership(verifiedSession.userId, auth.callerUserId);

            if (verifiedSession.validatedAt !== undefined) {
              throw new RuntimeServiceError(
                'CONFLICT',
                `Focus session "${verifiedSession.id}" is already validated and cannot be finalized again.`
              );
            }

            const lock =
              await innerTx.get<ActiveWorkFocusSessionLockDoc>(lockPath);

            const rawEvents = await innerTx.list<FocusEventDoc>(eventsPath);
            const sessionEvents = rawEvents
              .filter((ev) => ev.sessionId === verifiedSession.id)
              .map((ev) => this.verifyStoredEvent(ev, verifiedSession));

            let finalizedSession: WorkFocusSessionDoc;
            let createdEvent: FocusEventDoc | null = null;

            if (isSessionActiveOrPaused(verifiedSession.status)) {
              this.verifyHeldLockForSession(
                lock,
                companyId,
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
              finalizedSession = built.finalizedSession as WorkFocusSessionDoc;
              createdEvent = built.event;
            } else if (isSessionTerminal(verifiedSession.status)) {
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
              const eventPath = buildWorkDocumentPath(
                companyId,
                WORK_SUBCOLLECTIONS.FOCUS_EVENTS,
                createdEvent.id
              );
              await innerTx.create(eventPath, createdEvent);
            }

            await innerTx.set(sessionPath, finalizedSession);

            if (lock && lock.sessionId === finalizedSession.id) {
              this.verifyLockOwnership(lock, companyId, auth.callerUserId);
              const releasedLock: ActiveWorkFocusSessionLockDoc = {
                organizationId: lock.organizationId,
                domain: 'work',
                userId: lock.userId,
                sessionId: null,
                createdAt: lock.createdAt,
                updatedAt: nowIso,
              };
              await innerTx.set(lockPath, releasedLock);
            }

            await this.audit.appendWithinTransaction(innerTx, {
              organizationId: companyId,
              domain: ACCESS_DOMAINS.WORK,
              actorUserId: auth.callerUserId,
              actorType: 'human',
              actorRoles: auth.membership.roles,
              action:
                finalizedSession.status === 'cancelled'
                  ? 'work.focus_session.cancelled'
                  : 'work.focus_session.completed',
              targetCollection: buildWorkCollectionPath(
                companyId,
                WORK_SUBCOLLECTIONS.FOCUS_SESSIONS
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
          await tx.get<WorkFocusSessionDoc>(sessionPath);
        if (!existingFinalized) {
          throw new RuntimeServiceError(
            'NOT_FOUND',
            `Finalized session "${safeSessionId}" could not be reloaded for idempotent replay.`
          );
        }
        const verified = this.verifySessionRecord(existingFinalized, companyId);
        this.assertSelfOwnership(verified.userId, auth.callerUserId);
        return verified;
      });

      return okResult(resultDoc);
    } catch (err) {
      return toBackendErrorResult<WorkFocusSessionDoc>(err);
    }
  }

  private buildLockPath(
    workspaceRoot: string,
    companyId: string,
    userId: string
  ): string {
    const safeCompany = this.safeId(companyId, 'companyId');
    const safeUser = this.safeId(userId, 'userId');
    return `${workspaceRoot}/${ACTIVE_LOCK_SUBCOLLECTION}/${safeCompany}:work:${safeUser}`;
  }

  private verifyLockOwnership(
    lock: ActiveWorkFocusSessionLockDoc,
    companyId: string,
    userId: string
  ): void {
    if (
      lock.organizationId !== companyId ||
      lock.domain !== ACCESS_DOMAINS.WORK ||
      lock.userId !== userId ||
      !isValidIsoTimestamp(lock.createdAt) ||
      !isValidIsoTimestamp(lock.updatedAt)
    ) {
      throw new RuntimeServiceError(
        'CONFLICT',
        `Active session lock for user "${userId}" in company "${companyId}" failed integrity check and requires reconciliation.`
      );
    }
  }

  private verifyHeldLockForSession(
    lock: ActiveWorkFocusSessionLockDoc | null,
    companyId: string,
    userId: string,
    sessionId: string
  ): void {
    if (!lock) {
      throw new RuntimeServiceError(
        'CONFLICT',
        `Missing active session lock for session "${sessionId}"; reconciliation required.`
      );
    }
    this.verifyLockOwnership(lock, companyId, userId);
    if (lock.sessionId !== sessionId) {
      throw new RuntimeServiceError(
        'CONFLICT',
        `Active session lock mismatch for session "${sessionId}" (locked session: "${String(lock.sessionId)}").`
      );
    }
  }

  private verifySessionRecord(
    doc: WorkFocusSessionDoc,
    companyId: string
  ): WorkFocusSessionDoc {
    try {
      assertSameOrganizationScope(companyId, 'company', doc);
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
        `WorkFocusSessionDoc failed validation: ${check.errors[0]}`
      );
    }
    return doc;
  }

  private verifyStoredEvent(
    event: FocusEventDoc,
    parentSession: WorkFocusSessionDoc
  ): FocusEventDoc {
    try {
      assertSameOrganizationScope(parentSession.organizationId, 'company', event);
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
