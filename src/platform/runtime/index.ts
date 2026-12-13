/**
 * @fileoverview Public barrel export for FOCUS Phase 1 dependency-injected
 * runtime foundation services (storage-agnostic, no live Firebase connection).
 */

export {
  RuntimeServiceError,
  okResult,
  errorResult,
  toBackendErrorResult,
  type RuntimeErrorCode,
  type ClockPort,
  type IdGeneratorPort,
  type TransactionContextPort,
  type DocumentStorePort,
  type RuntimeServiceDependencies,
} from './ports';

export {
  TrustedSecurityGuard,
  type AuthorizedUserResult,
  type AuthorizedOrganizationResult,
  type AuthorizedPlatformResult,
} from './securityGuard';

export {
  canonicalSerialize,
  sha256Hex,
  computeRequestFingerprint,
  AtomicIdempotencyCoordinator,
  type VerifiedWorkspaceIdempotencyLockDoc,
  type VerifiedPlatformIdempotencyLockDoc,
  type WorkspaceIdempotentExecutionInput,
  type PlatformIdempotentExecutionInput,
  type IdempotentOutcome,
} from './idempotency';

export { RuntimeAuditService } from './auditService';

export { RuntimeOrganizationService } from './organizationService';

export {
  WorkspaceCollectionTenantGateway,
  type ScopedWorkspaceGatewayConfig,
} from './tenantGateway';

export {
  buildValidatedRbacCatalogDocs,
  RuntimeRbacCatalogReader,
} from './catalogService';

export {
  RuntimeSchoolStructureService,
  type CreateSchoolStructureUnitInput,
  type UpdateSchoolStructureUnitInput,
  type AssignSchoolRosterMemberInput,
} from './schoolStructureService';

export {
  RuntimeCompanyStructureService,
  type CreateCompanyStructureUnitInput,
  type UpdateCompanyStructureUnitInput,
  type AssignCompanyTeamMemberInput,
} from './companyStructureService';

export {
  FOCUS_SESSION_LIMITS,
  ALLOWED_FOCUS_EVENT_METADATA_KEYS,
  resolvePlannedDurationSeconds,
  isSessionActiveOrPaused,
  isSessionTerminal,
  validateNonSurveillanceEventMetadata,
  computeServerElapsedFocusedSeconds,
  buildSessionPauseOrResumeTransition,
  buildSessionCompletionOrAbandonTransition,
} from './focusSessionPolicy';

export {
  RuntimeSchoolFocusService,
  type ActiveSchoolFocusSessionLockDoc,
  type StartSchoolFocusSessionInput,
  type TransitionSchoolFocusSessionInput,
  type FinalizeSchoolFocusSessionInput,
} from './schoolFocusService';

export {
  RuntimeCompanyFocusService,
  type ActiveWorkFocusSessionLockDoc,
  type StartWorkFocusSessionInput,
  type TransitionWorkFocusSessionInput,
  type FinalizeWorkFocusSessionInput,
} from './companyFocusService';


