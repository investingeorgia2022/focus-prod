/**
 * @fileoverview Strict persisted-document, transition, and cross-document validators
 * for FOCUS Firestore schemas.
 *
 * All persisted-document validators enforce mandatory `id`, `createdAt`, `updatedAt`
 * (`>= createdAt`), and `schemaVersion >= 1` so required metadata can never be
 * silently skipped. Partial updates and state transitions use dedicated transition
 * validators (`validateFocusSessionMutation`, `validateRewardRedemptionTransition`).
 *
 * Covers all 12 entity groups plus deterministic link, lock, and cross-document checks:
 * 1. `validateOrganizationDoc`
 * 2. `validateUserDoc`
 * 3. `validateMembershipDoc`
 * 4. `validateRoleDefinitionDoc`, `validatePermissionDefinitionDoc`
 * 5. `validateSchoolStructureUnitDoc`, `validateSchoolRosterLinkDoc`, `validateParentStudentLinkDoc`
 * 6. `validateCompanyStructureUnitDoc`, `validateCompanyTeamLinkDoc`
 * 7. `validateFocusSessionDoc`, `validateFocusSessionMutation`
 * 8. `validateFocusEventDoc` (requires parent `FocusSessionDoc`)
 * 9. `validateCoinAccountDoc`, `validateCoinLedgerEntryDoc`, `validateCoinLedgerEntryAgainstAccount`
 * 10. `validateRewardCatalogItemDoc`, `validateRewardRedemptionDoc`, `validateRewardRedemptionTransition`, `validateIdempotencyLockDoc`
 * 11. `validateSubscriptionPlanDoc`, `validateSubscriptionDoc` (requires `SubscriptionPlanDoc`),
 *     `validateActiveOrganizationSubscriptionDoc`, `validateOrganizationSubscriptionConsistency`
 * 12. `validateAuditLogDoc`
 */

import { SUPPORTED_LOCALES } from '../../i18n/locales';
import { LocaleCode } from '../../i18n/types';
import { RoleAssignment, validateRoleAssignments } from '../access/assignments';
import { ACCESS_DOMAINS, AccessDomain } from '../access/domains';
import { PERMISSION_REGISTRY, getPermissionDomain } from '../access/permissions';
import { ROLE_PERMISSION_MATRIX } from '../access/rolePermissions';
import {
  PlatformRole,
  ROLE_REGISTRY,
  SchoolRole,
  WorkRole,
  getRoleDomain,
} from '../access/roles';
import { ORGANIZATION_TYPES } from '../organizations/types';
import {
  getOrganizationAccessDomain,
  isValidIsoTimestamp,
  isValidOrganizationType,
  validateOrganization,
} from '../organizations/validation';
import {
  assertSafeIdSegment,
  buildIdempotencyLockId,
  buildParentStudentLinkId,
  buildRosterLinkId,
  buildTeamLinkId,
} from './collections';
import {
  FocusCoinAccountDoc,
  FocusCoinLedgerEntryDoc,
  FocusEventDoc,
  FocusEventType,
  FocusSessionDoc,
  FocusSessionStatus,
  IdempotencyLockDoc,
  PLATFORM_IDEMPOTENCY_OPERATIONS,
  PlatformIdempotencyOperationType,
  RedemptionStatus,
  RewardCatalogItemDoc,
  RewardRedemptionDoc,
  WORKSPACE_IDEMPOTENCY_OPERATIONS,
  WorkspaceIdempotencyOperationType,
} from './schemas/focusAndRewards';
import {
  ActiveOrganizationSubscriptionDoc,
  ActiveSubscriptionStatus,
  AuditLogDoc,
  PlatformIdempotencyLockDoc,
  SubscriptionDoc,
  SubscriptionPlanDoc,
  SubscriptionStatus,
} from './schemas/governance';
import {
  MembershipStatus,
  OrganizationDoc,
  OrganizationMembershipDoc,
  PermissionDefinitionDoc,
  RoleDefinitionDoc,
  UserAccountStatus,
  UserDoc,
} from './schemas/identity';
import {
  CompanyStructureType,
  CompanyStructureUnitDoc,
  CompanyTeamLinkDoc,
  ParentStudentLinkDoc,
  SchoolRosterLinkDoc,
  SchoolStructureType,
  SchoolStructureUnitDoc,
} from './schemas/structures';
import { FirestoreDocumentBase, TenantOwnershipFields } from './types';

export interface DocumentValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

const VALID_USER_STATUSES: readonly UserAccountStatus[] = [
  'active',
  'invited',
  'suspended',
  'deactivated',
];
const VALID_MEMBERSHIP_STATUSES: readonly MembershipStatus[] = [
  'invited',
  'active',
  'suspended',
  'revoked',
];
const VALID_SCHOOL_STRUCTURE_TYPES: readonly SchoolStructureType[] = [
  'school',
  'campus',
  'grade',
  'classroom',
  'cohort',
];
const VALID_COMPANY_STRUCTURE_TYPES: readonly CompanyStructureType[] = [
  'division',
  'department',
  'team',
  'work_unit',
];
const VALID_SESSION_STATUSES: readonly FocusSessionStatus[] = [
  'scheduled',
  'active',
  'paused',
  'completed',
  'cancelled',
];
const VALID_FOCUS_EVENT_TYPES: readonly FocusEventType[] = [
  'session_started',
  'session_paused',
  'session_resumed',
  'session_completed',
  'session_cancelled',
  'break_taken',
];
const VALID_REDEMPTION_STATUSES: readonly RedemptionStatus[] = [
  'requested',
  'approved',
  'fulfilled',
  'rejected',
  'cancelled',
];
const TERMINAL_REDEMPTION_STATUSES: readonly RedemptionStatus[] = [
  'fulfilled',
  'rejected',
  'cancelled',
];
const ALLOWED_REDEMPTION_TRANSITIONS: Readonly<
  Record<RedemptionStatus, readonly RedemptionStatus[]>
> = {
  requested: ['approved', 'rejected', 'cancelled'],
  approved: ['fulfilled', 'rejected', 'cancelled'],
  fulfilled: [],
  rejected: [],
  cancelled: [],
};
const VALID_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = [
  'trialing',
  'active',
  'past_due',
  'paused',
  'cancelled',
  'expired',
];
const VALID_ACTIVE_SUBSCRIPTION_STATUSES: readonly ActiveSubscriptionStatus[] = [
  'trialing',
  'active',
  'past_due',
  'paused',
];

function isNonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isSupportedLocale(locale: unknown): locale is LocaleCode {
  return typeof locale === 'string' && locale in SUPPORTED_LOCALES;
}

function isValidAccessDomain(domain: unknown): domain is AccessDomain {
  return (
    domain === ACCESS_DOMAINS.SCHOOL ||
    domain === ACCESS_DOMAINS.WORK ||
    domain === ACCESS_DOMAINS.PLATFORM
  );
}

function validateSafeId(
  value: unknown,
  label: string,
  errors: string[]
): value is string {
  if (!isNonEmpty(value)) {
    errors.push(`${label} is required and must be non-empty.`);
    return false;
  }
  try {
    assertSafeIdSegment(value, label);
    return true;
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    return false;
  }
}

/**
 * Mandatory persisted-document base metadata validation.
 * `id`, `createdAt`, `updatedAt` (`>= createdAt`), and `schemaVersion >= 1`
 * are strictly required on all persisted documents.
 */
function validateBaseMetadata(
  doc: Partial<FirestoreDocumentBase>,
  label: string,
  errors: string[]
): void {
  if (!isNonEmpty(doc.id)) {
    errors.push(`${label} id is required.`);
  }
  if (!isValidIsoTimestamp(doc.createdAt)) {
    errors.push(`${label} createdAt is required and must be a valid ISO 8601 timestamp.`);
  }
  if (!isValidIsoTimestamp(doc.updatedAt)) {
    errors.push(`${label} updatedAt is required and must be a valid ISO 8601 timestamp.`);
  }
  if (
    isValidIsoTimestamp(doc.createdAt) &&
    isValidIsoTimestamp(doc.updatedAt) &&
    Date.parse(doc.updatedAt) < Date.parse(doc.createdAt)
  ) {
    errors.push(`${label} updatedAt cannot be earlier than createdAt.`);
  }
  if (
    typeof doc.schemaVersion !== 'number' ||
    !Number.isInteger(doc.schemaVersion) ||
    doc.schemaVersion < 1
  ) {
    errors.push(`${label} schemaVersion is required and must be an integer >= 1.`);
  }
}

/**
 * Validates generic tenant ownership fields across all domains (`school`, `work`, `platform`):
 * - `organizationId` and `createdBy` are non-empty
 * - `organizationType` is valid (`school | company | platform`)
 * - `domain` strictly matches `organizationType` (`school->school`, `company->work`, `platform->platform`)
 */
export function validateTenantOwnership(
  fields: Partial<TenantOwnershipFields>
): DocumentValidationResult {
  const errors: string[] = [];

  validateSafeId(fields.organizationId, 'organizationId', errors);
  if (!isNonEmpty(fields.createdBy)) {
    errors.push('createdBy is required and must be non-empty.');
  }

  if (!isValidOrganizationType(fields.organizationType)) {
    errors.push(
      `Invalid organizationType "${String(fields.organizationType)}". Expected "school", "company", or "platform".`
    );
  } else if (!isValidAccessDomain(fields.domain)) {
    errors.push(
      `Invalid domain "${String(fields.domain)}". Expected "school", "work", or "platform".`
    );
  } else {
    const expectedDomain = getOrganizationAccessDomain(fields.organizationType);
    if (fields.domain !== expectedDomain) {
      errors.push(
        `Domain mismatch: organizationType "${fields.organizationType}" must map to domain "${expectedDomain}", got "${fields.domain}".`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Strictly validates SCHOOL or WORK workspace ownership:
 * - Rejects `'platform'` organizations/domains inside operational workspaces
 * - Rejects mismatched `organizationType` / `domain` combinations
 */
export function validateWorkspaceOwnership(
  fields: Partial<TenantOwnershipFields>,
  expectedDomain?: 'school' | 'work'
): DocumentValidationResult {
  const baseResult = validateTenantOwnership(fields);
  const errors = [...baseResult.errors];

  if (
    fields.organizationType === ORGANIZATION_TYPES.PLATFORM ||
    fields.domain === ACCESS_DOMAINS.PLATFORM
  ) {
    errors.push(
      'Platform organizations/domains are forbidden inside SCHOOL and WORK workspace schemas.'
    );
  }

  if (expectedDomain === ACCESS_DOMAINS.SCHOOL) {
    if (
      fields.organizationType !== ORGANIZATION_TYPES.SCHOOL ||
      fields.domain !== ACCESS_DOMAINS.SCHOOL
    ) {
      errors.push(
        'SCHOOL workspace document requires organizationType === "school" and domain === "school".'
      );
    }
  } else if (expectedDomain === ACCESS_DOMAINS.WORK) {
    if (
      fields.organizationType !== ORGANIZATION_TYPES.COMPANY ||
      fields.domain !== ACCESS_DOMAINS.WORK
    ) {
      errors.push(
        'WORK workspace document requires organizationType === "company" and domain === "work".'
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 1. Validates a persisted `OrganizationDoc`.
 */
export function validateOrganizationDoc(
  doc: Partial<OrganizationDoc>
): DocumentValidationResult {
  const errors: string[] = [];
  const orgResult = validateOrganization(doc);
  if (!orgResult.valid) {
    errors.push(...orgResult.errors);
  }

  if (isNonEmpty(doc.id)) {
    validateSafeId(doc.id, 'OrganizationDoc.id', errors);
  }
  validateBaseMetadata(doc, 'OrganizationDoc', errors);

  if (isValidOrganizationType(doc.type) && isValidAccessDomain(doc.domain)) {
    const expectedDomain = getOrganizationAccessDomain(doc.type);
    if (doc.domain !== expectedDomain) {
      errors.push(
        `OrganizationDoc domain "${doc.domain}" does not match type "${doc.type}".`
      );
    }
  } else {
    errors.push('OrganizationDoc requires valid matching type and domain.');
  }

  if (doc.partnerId !== undefined) {
    validateSafeId(doc.partnerId, 'OrganizationDoc.partnerId', errors);
  }

  if (doc.activeSubscriptionId !== undefined) {
    validateSafeId(
      doc.activeSubscriptionId,
      'OrganizationDoc.activeSubscriptionId',
      errors
    );
    if (doc.type === ORGANIZATION_TYPES.PLATFORM) {
      errors.push('Platform organizations cannot hold commercial activeSubscriptionId.');
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 2. Validates a persisted `UserDoc` (`users/{userId}`).
 */
export function validateUserDoc(doc: Partial<UserDoc>): DocumentValidationResult {
  const errors: string[] = [];
  validateSafeId(doc.id, 'UserDoc.id', errors);
  validateBaseMetadata(doc, 'UserDoc', errors);

  if (!isNonEmpty(doc.displayName)) {
    errors.push('UserDoc displayName is required.');
  }

  if (!isSupportedLocale(doc.preferredLocale)) {
    errors.push(
      `UserDoc preferredLocale "${String(doc.preferredLocale)}" is not supported.`
    );
  }

  if (!doc.status || !VALID_USER_STATUSES.includes(doc.status)) {
    errors.push(`UserDoc invalid status "${String(doc.status)}".`);
  }

  if (doc.email !== undefined && !isNonEmpty(doc.email)) {
    errors.push('UserDoc email, when provided, must be non-empty.');
  }

  if (doc.lastActiveAt !== undefined && !isValidIsoTimestamp(doc.lastActiveAt)) {
    errors.push('UserDoc lastActiveAt, when provided, must be a valid ISO 8601 timestamp.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 3. Validates a persisted `OrganizationMembershipDoc`
 * (`organizations/{organizationId}/memberships/{userId}`).
 */
export function validateMembershipDoc(
  doc: Partial<OrganizationMembershipDoc>
): DocumentValidationResult {
  const errors: string[] = [];

  validateSafeId(doc.id, 'Membership.id', errors);
  validateSafeId(doc.organizationId, 'Membership.organizationId', errors);
  validateSafeId(doc.userId, 'Membership.userId', errors);
  if (!isNonEmpty(doc.assignedBy)) errors.push('assignedBy is required.');
  validateBaseMetadata(doc, 'Membership', errors);

  if (isNonEmpty(doc.id) && isNonEmpty(doc.userId) && doc.id !== doc.userId) {
    errors.push(
      `Membership id "${doc.id}" must equal userId "${doc.userId}" under organizations/{organizationId}/memberships/{userId}.`
    );
  }

  if (!isValidOrganizationType(doc.organizationType) || !isValidAccessDomain(doc.domain)) {
    errors.push('Valid organizationType and domain are required.');
  } else {
    const expectedDomain = getOrganizationAccessDomain(doc.organizationType);
    if (doc.domain !== expectedDomain) {
      errors.push(
        `Membership domain "${doc.domain}" does not match organizationType "${doc.organizationType}".`
      );
    }
  }

  if (!doc.status || !VALID_MEMBERSHIP_STATUSES.includes(doc.status)) {
    errors.push(
      `Membership status is required and must be one of ${VALID_MEMBERSHIP_STATUSES.join(', ')}.`
    );
  }

  if (typeof doc.multiRoleAuthorized !== 'boolean') {
    errors.push('Membership multiRoleAuthorized is required and must be a boolean.');
  }

  if (doc.partnerId !== undefined) {
    if (doc.domain !== ACCESS_DOMAINS.PLATFORM) {
      errors.push(
        'partnerId on OrganizationMembershipDoc is only valid in the "platform" domain.'
      );
    } else {
      validateSafeId(doc.partnerId, 'Membership.partnerId', errors);
    }
  }

  if (!Array.isArray(doc.roles) || doc.roles.length === 0) {
    errors.push('Membership must contain at least one role.');
  } else if (doc.roles.length > 1 && doc.multiRoleAuthorized !== true) {
    errors.push(
      'Multiple roles on a membership require multiRoleAuthorized === true.'
    );
  }

  if (isValidAccessDomain(doc.domain) && Array.isArray(doc.roles) && doc.roles.length > 0) {
    const assignments: RoleAssignment[] = doc.roles.map((role) => {
      if (doc.domain === ACCESS_DOMAINS.PLATFORM) {
        return {
          domain: ACCESS_DOMAINS.PLATFORM,
          partnerId: doc.partnerId,
          role: role as PlatformRole,
        };
      }
      if (doc.domain === ACCESS_DOMAINS.SCHOOL) {
        return {
          domain: ACCESS_DOMAINS.SCHOOL,
          organizationId: doc.organizationId ?? '',
          role: role as SchoolRole,
        };
      }
      return {
        domain: ACCESS_DOMAINS.WORK,
        organizationId: doc.organizationId ?? '',
        role: role as WorkRole,
      };
    });

    const rbacCheck = validateRoleAssignments(assignments, {
      allowMultipleRoles: doc.multiRoleAuthorized === true,
    });
    if (!rbacCheck.valid) {
      errors.push(...rbacCheck.errors);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 4A. Validates a persisted `RoleDefinitionDoc` against authoritative `ROLE_REGISTRY`
 * and `ROLE_PERMISSION_MATRIX` definitions.
 */
export function validateRoleDefinitionDoc(
  doc: Partial<RoleDefinitionDoc>
): DocumentValidationResult {
  const errors: string[] = [];
  validateBaseMetadata(doc, 'RoleDefinitionDoc', errors);

  const hasValidRole = Boolean(doc.roleId && doc.roleId in ROLE_REGISTRY);
  if (!hasValidRole) {
    errors.push(`Invalid roleId "${String(doc.roleId)}".`);
  } else if (doc.roleId) {
    const registryDef = ROLE_REGISTRY[doc.roleId];
    const expectedDomain = getRoleDomain(doc.roleId);
    if (doc.domain !== expectedDomain) {
      errors.push(
        `RoleDefinitionDoc domain "${String(doc.domain)}" must equal "${expectedDomain}".`
      );
    }
    if (doc.requiresOrganizationScope !== registryDef.requiresOrganizationScope) {
      errors.push(
        `RoleDefinitionDoc requiresOrganizationScope for "${doc.roleId}" must equal ${String(registryDef.requiresOrganizationScope)}.`
      );
    }
  }

  if (doc.id && doc.roleId && doc.id !== doc.roleId) {
    errors.push('RoleDefinitionDoc id must equal roleId.');
  }
  if (!isNonEmpty(doc.label)) errors.push('RoleDefinitionDoc label is required.');
  if (!isNonEmpty(doc.description)) errors.push('RoleDefinitionDoc description is required.');
  if (typeof doc.requiresOrganizationScope !== 'boolean') {
    errors.push('RoleDefinitionDoc requiresOrganizationScope must be a boolean.');
  }

  if (!Array.isArray(doc.permissionIds) || doc.permissionIds.length === 0) {
    errors.push('RoleDefinitionDoc permissionIds must be a non-empty array.');
  } else {
    const seen = new Set<string>();
    for (const perm of doc.permissionIds) {
      if (seen.has(perm)) {
        errors.push(`Duplicate permissionId "${String(perm)}" in RoleDefinitionDoc.`);
      }
      seen.add(perm);

      if (!(perm in PERMISSION_REGISTRY)) {
        errors.push(`Unknown permissionId "${String(perm)}" in RoleDefinitionDoc.`);
      } else if (isValidAccessDomain(doc.domain) && getPermissionDomain(perm) !== doc.domain) {
        errors.push(
          `Permission "${perm}" does not match RoleDefinitionDoc domain "${doc.domain}".`
        );
      }
    }

    if (hasValidRole && doc.roleId) {
      const expectedPermissions = new Set<string>(ROLE_PERMISSION_MATRIX[doc.roleId]);
      for (const perm of doc.permissionIds) {
        if (!expectedPermissions.has(perm)) {
          errors.push(
            `Permission "${String(perm)}" is not authorized for role "${doc.roleId}" in ROLE_PERMISSION_MATRIX.`
          );
        }
      }
      for (const expectedPerm of expectedPermissions) {
        if (!seen.has(expectedPerm)) {
          errors.push(
            `RoleDefinitionDoc for "${doc.roleId}" is missing authoritative permission "${expectedPerm}".`
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 4B. Validates a persisted `PermissionDefinitionDoc` against authoritative
 * `PERMISSION_REGISTRY` metadata.
 */
export function validatePermissionDefinitionDoc(
  doc: Partial<PermissionDefinitionDoc>
): DocumentValidationResult {
  const errors: string[] = [];
  validateBaseMetadata(doc, 'PermissionDefinitionDoc', errors);

  if (!doc.permissionId || !(doc.permissionId in PERMISSION_REGISTRY)) {
    errors.push(`Invalid permissionId "${String(doc.permissionId)}".`);
  } else {
    const registryDef = PERMISSION_REGISTRY[doc.permissionId];
    const expectedDomain = getPermissionDomain(doc.permissionId);
    if (doc.domain !== expectedDomain) {
      errors.push(
        `PermissionDefinitionDoc domain "${String(doc.domain)}" must equal "${expectedDomain}".`
      );
    }
    if (doc.resource !== registryDef.resource) {
      errors.push(
        `PermissionDefinitionDoc resource "${String(doc.resource)}" must equal "${registryDef.resource}".`
      );
    }
    if (doc.action !== registryDef.action) {
      errors.push(
        `PermissionDefinitionDoc action "${String(doc.action)}" must equal "${registryDef.action}".`
      );
    }
  }

  if (doc.id && doc.permissionId && doc.id !== doc.permissionId) {
    errors.push('PermissionDefinitionDoc id must equal permissionId.');
  }
  if (!isNonEmpty(doc.resource)) errors.push('PermissionDefinitionDoc resource is required.');
  if (!isNonEmpty(doc.description)) {
    errors.push('PermissionDefinitionDoc description is required.');
  }
  if (
    doc.action !== 'view' &&
    doc.action !== 'manage' &&
    doc.action !== 'support' &&
    doc.action !== 'audit'
  ) {
    errors.push('PermissionDefinitionDoc action must be view | manage | support | audit.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 5A. Validates a persisted `SchoolStructureUnitDoc`.
 */
export function validateSchoolStructureUnitDoc(
  doc: Partial<SchoolStructureUnitDoc>
): DocumentValidationResult {
  const errors: string[] = [
    ...validateWorkspaceOwnership(doc, ACCESS_DOMAINS.SCHOOL).errors,
  ];
  validateSafeId(doc.id, 'SchoolStructureUnitDoc.id', errors);
  validateBaseMetadata(doc, 'SchoolStructureUnitDoc', errors);

  if (!doc.structureType || !VALID_SCHOOL_STRUCTURE_TYPES.includes(doc.structureType)) {
    errors.push(`Invalid SchoolStructureType "${String(doc.structureType)}".`);
  }
  if (!isNonEmpty(doc.name)) errors.push('SchoolStructureUnitDoc name is required.');
  if (typeof doc.active !== 'boolean') {
    errors.push('SchoolStructureUnitDoc active must be a boolean.');
  }
  if (doc.parentStructureId !== undefined) {
    validateSafeId(doc.parentStructureId, 'parentStructureId', errors);
    if (doc.parentStructureId === doc.id) {
      errors.push('SchoolStructureUnitDoc cannot reference itself as parentStructureId.');
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 5B. Validates a persisted `SchoolRosterLinkDoc` enforcing deterministic ID `${structureId}:${userId}`.
 */
export function validateSchoolRosterLinkDoc(
  doc: Partial<SchoolRosterLinkDoc>
): DocumentValidationResult {
  const errors: string[] = [
    ...validateWorkspaceOwnership(doc, ACCESS_DOMAINS.SCHOOL).errors,
  ];
  validateBaseMetadata(doc, 'SchoolRosterLinkDoc', errors);

  const hasStructure = validateSafeId(doc.structureId, 'structureId', errors);
  const hasUser = validateSafeId(doc.userId, 'userId', errors);

  if (hasStructure && hasUser && isNonEmpty(doc.id)) {
    const expectedId = buildRosterLinkId(doc.structureId!, doc.userId!);
    if (doc.id !== expectedId) {
      errors.push(
        `SchoolRosterLinkDoc id "${doc.id}" must equal deterministic key "${expectedId}".`
      );
    }
  }

  if (doc.memberRole !== 'school:student' && doc.memberRole !== 'school:teacher') {
    errors.push(
      'SchoolRosterLinkDoc memberRole must be "school:student" or "school:teacher".'
    );
  }
  if (typeof doc.active !== 'boolean') {
    errors.push('SchoolRosterLinkDoc active must be a boolean.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 5C. Validates a persisted `ParentStudentLinkDoc` enforcing deterministic ID `${parentUserId}:${studentUserId}`.
 */
export function validateParentStudentLinkDoc(
  doc: Partial<ParentStudentLinkDoc>
): DocumentValidationResult {
  const errors: string[] = [
    ...validateWorkspaceOwnership(doc, ACCESS_DOMAINS.SCHOOL).errors,
  ];
  validateBaseMetadata(doc, 'ParentStudentLinkDoc', errors);

  const hasParent = validateSafeId(doc.parentUserId, 'parentUserId', errors);
  const hasStudent = validateSafeId(doc.studentUserId, 'studentUserId', errors);

  if (hasParent && hasStudent) {
    if (doc.parentUserId === doc.studentUserId) {
      errors.push('ParentStudentLinkDoc parentUserId and studentUserId must differ.');
    } else if (isNonEmpty(doc.id)) {
      const expectedId = buildParentStudentLinkId(
        doc.parentUserId!,
        doc.studentUserId!
      );
      if (doc.id !== expectedId) {
        errors.push(
          `ParentStudentLinkDoc id "${doc.id}" must equal deterministic key "${expectedId}".`
        );
      }
    }
  }

  if (
    doc.verificationStatus !== 'pending' &&
    doc.verificationStatus !== 'verified' &&
    doc.verificationStatus !== 'revoked'
  ) {
    errors.push(
      'ParentStudentLinkDoc verificationStatus must be "pending", "verified", or "revoked".'
    );
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 6A. Validates a persisted `CompanyStructureUnitDoc`.
 */
export function validateCompanyStructureUnitDoc(
  doc: Partial<CompanyStructureUnitDoc>
): DocumentValidationResult {
  const errors: string[] = [
    ...validateWorkspaceOwnership(doc, ACCESS_DOMAINS.WORK).errors,
  ];
  validateSafeId(doc.id, 'CompanyStructureUnitDoc.id', errors);
  validateBaseMetadata(doc, 'CompanyStructureUnitDoc', errors);

  if (!doc.structureType || !VALID_COMPANY_STRUCTURE_TYPES.includes(doc.structureType)) {
    errors.push(`Invalid CompanyStructureType "${String(doc.structureType)}".`);
  }
  if (!isNonEmpty(doc.name)) errors.push('CompanyStructureUnitDoc name is required.');
  if (typeof doc.active !== 'boolean') {
    errors.push('CompanyStructureUnitDoc active must be a boolean.');
  }
  if (doc.parentStructureId !== undefined) {
    validateSafeId(doc.parentStructureId, 'parentStructureId', errors);
    if (doc.parentStructureId === doc.id) {
      errors.push('CompanyStructureUnitDoc cannot reference itself as parentStructureId.');
    }
  }
  if (doc.managerUserId !== undefined) {
    validateSafeId(doc.managerUserId, 'managerUserId', errors);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 6B. Validates a persisted `CompanyTeamLinkDoc` enforcing deterministic ID `${structureId}:${userId}`.
 */
export function validateCompanyTeamLinkDoc(
  doc: Partial<CompanyTeamLinkDoc>
): DocumentValidationResult {
  const errors: string[] = [
    ...validateWorkspaceOwnership(doc, ACCESS_DOMAINS.WORK).errors,
  ];
  validateBaseMetadata(doc, 'CompanyTeamLinkDoc', errors);

  const hasStructure = validateSafeId(doc.structureId, 'structureId', errors);
  const hasUser = validateSafeId(doc.userId, 'userId', errors);

  if (hasStructure && hasUser && isNonEmpty(doc.id)) {
    const expectedId = buildTeamLinkId(doc.structureId!, doc.userId!);
    if (doc.id !== expectedId) {
      errors.push(
        `CompanyTeamLinkDoc id "${doc.id}" must equal deterministic key "${expectedId}".`
      );
    }
  }

  if (doc.memberRole !== 'work:employee' && doc.memberRole !== 'work:manager') {
    errors.push(
      'CompanyTeamLinkDoc memberRole must be "work:employee" or "work:manager".'
    );
  }
  if (typeof doc.active !== 'boolean') {
    errors.push('CompanyTeamLinkDoc active must be a boolean.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 7A. Validates structural bounds and historical invariants on a persisted `FocusSessionDoc`.
 */
export function validateFocusSessionDoc(
  doc: Partial<FocusSessionDoc>
): DocumentValidationResult {
  const errors: string[] = [...validateWorkspaceOwnership(doc).errors];

  validateSafeId(doc.id, 'FocusSession.id', errors);
  validateSafeId(doc.userId, 'FocusSession.userId', errors);
  validateBaseMetadata(doc, 'FocusSession', errors);

  if (!doc.status || !VALID_SESSION_STATUSES.includes(doc.status)) {
    errors.push(`Invalid FocusSession status "${String(doc.status)}".`);
  }

  if (
    typeof doc.targetDurationSeconds !== 'number' ||
    !Number.isFinite(doc.targetDurationSeconds) ||
    doc.targetDurationSeconds <= 0
  ) {
    errors.push('targetDurationSeconds must be a finite positive number.');
  }

  if (
    typeof doc.elapsedFocusedSeconds !== 'number' ||
    !Number.isFinite(doc.elapsedFocusedSeconds) ||
    doc.elapsedFocusedSeconds < 0
  ) {
    errors.push('elapsedFocusedSeconds must be a finite number >= 0.');
  }

  if (!isValidIsoTimestamp(doc.startedAt)) {
    errors.push('startedAt must be a valid ISO 8601 timestamp.');
  }

  const isTerminalStatus = doc.status === 'completed' || doc.status === 'cancelled';

  if (isTerminalStatus && doc.endedAt === undefined) {
    errors.push(`endedAt is required when session status is "${doc.status}".`);
  }

  if (doc.endedAt !== undefined) {
    if (!isValidIsoTimestamp(doc.endedAt)) {
      errors.push('endedAt, when provided, must be a valid ISO 8601 timestamp.');
    } else if (
      isValidIsoTimestamp(doc.startedAt) &&
      Date.parse(doc.endedAt) < Date.parse(doc.startedAt)
    ) {
      errors.push('endedAt cannot be earlier than startedAt.');
    }
  }

  if (doc.validatedAt !== undefined) {
    if (!isValidIsoTimestamp(doc.validatedAt)) {
      errors.push('validatedAt, when provided, must be a valid ISO 8601 timestamp.');
    }
    if (!isTerminalStatus) {
      errors.push(
        'validatedAt may only be stamped on a "completed" or "cancelled" session.'
      );
    }
    if (
      isValidIsoTimestamp(doc.validatedAt) &&
      isValidIsoTimestamp(doc.endedAt) &&
      Date.parse(doc.validatedAt) < Date.parse(doc.endedAt)
    ) {
      errors.push('validatedAt cannot be earlier than endedAt.');
    }
  }

  if (doc.structureId !== undefined) {
    validateSafeId(doc.structureId, 'FocusSession.structureId', errors);
  }

  return { valid: errors.length === 0, errors };
}

const SESSION_IMMUTABLE_FIELDS: ReadonlyArray<keyof FocusSessionDoc> = [
  'id',
  'organizationId',
  'organizationType',
  'domain',
  'userId',
  'createdBy',
  'createdAt',
  'startedAt',
];

function validateSessionImmutableFields(
  existing: FocusSessionDoc,
  proposed: Partial<FocusSessionDoc>,
  errors: string[]
): void {
  for (const field of SESSION_IMMUTABLE_FIELDS) {
    if (field in proposed) {
      if (proposed[field] === undefined) {
        errors.push(
          `Immutable FocusSession field "${String(field)}" cannot be cleared with undefined.`
        );
      } else if (proposed[field] !== existing[field]) {
        errors.push(
          `Immutable FocusSession field "${String(field)}" cannot be modified.`
        );
      }
    }
  }
}

/**
 * 7B. Partial-update validator for `FocusSessionDoc` (ordinary updates).
 * - Rejects any update once `validatedAt` is set
 * - Protects immutable fields (`id`, `organizationId`, `organizationType`, `domain`,
 *   `userId`, `createdBy`, `createdAt`, `startedAt`) from changes or `undefined` clearing
 * - Rejects arbitrary client/ordinary writes to `validatedAt` (must use trusted `validateFocusSessionFinalization`)
 * - Prevents `completed` / `cancelled` sessions from regressing to earlier statuses
 * - Prevents `elapsedFocusedSeconds` from decreasing
 */
export function validateFocusSessionMutation(
  existing: FocusSessionDoc,
  proposed: Partial<FocusSessionDoc>
): DocumentValidationResult {
  const errors: string[] = [];

  const existingCheck = validateFocusSessionDoc(existing);
  if (!existingCheck.valid) {
    errors.push(...existingCheck.errors);
  }

  if (existing.validatedAt !== undefined) {
    errors.push(
      'Validated focus sessions are immutable and cannot be modified or deleted.'
    );
    return { valid: false, errors };
  }

  validateSessionImmutableFields(existing, proposed, errors);

  if ('validatedAt' in proposed) {
    errors.push(
      'FocusSession validatedAt cannot be arbitrarily modified; use trusted finalization contract validateFocusSessionFinalization().'
    );
  }

  const isExistingTerminal =
    existing.status === 'completed' || existing.status === 'cancelled';
  if (
    isExistingTerminal &&
    'status' in proposed &&
    proposed.status !== existing.status
  ) {
    errors.push(
      `Terminal FocusSession status "${existing.status}" cannot transition to "${String(proposed.status)}".`
    );
  }

  if ('elapsedFocusedSeconds' in proposed) {
    if (proposed.elapsedFocusedSeconds === undefined) {
      errors.push('FocusSession elapsedFocusedSeconds cannot be cleared with undefined.');
    } else if (
      typeof proposed.elapsedFocusedSeconds === 'number' &&
      proposed.elapsedFocusedSeconds < existing.elapsedFocusedSeconds
    ) {
      errors.push(
        `FocusSession elapsedFocusedSeconds cannot decrease (${proposed.elapsedFocusedSeconds} < ${existing.elapsedFocusedSeconds}).`
      );
    }
  }

  const mergedDoc = {
    ...existing,
    ...proposed,
  } as Partial<FocusSessionDoc>;
  const mergedResult = validateFocusSessionDoc(mergedDoc);
  if (!mergedResult.valid) {
    errors.push(...mergedResult.errors);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 7C. Trusted server-side finalization validator for `FocusSessionDoc`.
 * Only trusted finalization operations (`validateAndFinalizeSession`) may stamp
 * server-authoritative `validatedAt` after checking immutability, monotonicity, and bounds.
 */
export function validateFocusSessionFinalization(
  existing: FocusSessionDoc,
  finalization: {
    readonly status: 'completed' | 'cancelled';
    readonly endedAt: string;
    readonly validatedAt: string;
    readonly updatedAt: string;
    readonly elapsedFocusedSeconds?: number;
  }
): DocumentValidationResult {
  const errors: string[] = [];

  const existingCheck = validateFocusSessionDoc(existing);
  if (!existingCheck.valid) {
    errors.push(...existingCheck.errors);
  }

  if (existing.validatedAt !== undefined) {
    errors.push(
      'FocusSession already has validatedAt stamped and cannot be re-finalized.'
    );
    return { valid: false, errors };
  }

  if (finalization.status !== 'completed' && finalization.status !== 'cancelled') {
    errors.push(
      'Trusted finalization requires terminal status "completed" or "cancelled".'
    );
  }

  if (
    (existing.status === 'completed' || existing.status === 'cancelled') &&
    finalization.status !== existing.status
  ) {
    errors.push(
      `Finalized FocusSession status "${existing.status}" cannot change to "${finalization.status}".`
    );
  }

  if (
    finalization.elapsedFocusedSeconds !== undefined &&
    finalization.elapsedFocusedSeconds < existing.elapsedFocusedSeconds
  ) {
    errors.push(
      `FocusSession elapsedFocusedSeconds cannot decrease during finalization (${finalization.elapsedFocusedSeconds} < ${existing.elapsedFocusedSeconds}).`
    );
  }

  if (!isValidIsoTimestamp(finalization.validatedAt)) {
    errors.push('Trusted finalization requires a valid ISO 8601 validatedAt timestamp.');
  }

  const mergedDoc: Partial<FocusSessionDoc> = {
    ...existing,
    status: finalization.status,
    endedAt: finalization.endedAt,
    validatedAt: finalization.validatedAt,
    updatedAt: finalization.updatedAt,
    elapsedFocusedSeconds:
      finalization.elapsedFocusedSeconds ?? existing.elapsedFocusedSeconds,
  };

  const mergedResult = validateFocusSessionDoc(mergedDoc);
  if (!mergedResult.valid) {
    errors.push(...mergedResult.errors);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 7D. Deletion protection validator for `FocusSessionDoc`.
 * Validated, finalized, and historically active/recorded sessions (as well as
 * persisted sessions under ordinary repository paths) must not be deleted.
 */
export function validateFocusSessionDeletion(
  existing: Partial<FocusSessionDoc>
): DocumentValidationResult {
  const errors: string[] = [];

  if (!existing || typeof existing !== 'object') {
    errors.push('Existing FocusSessionDoc is required to evaluate deletion protection.');
    return { valid: false, errors };
  }

  const docCheck = validateFocusSessionDoc(existing);
  if (!docCheck.valid) {
    errors.push(...docCheck.errors);
  }

  if (existing.validatedAt !== undefined) {
    errors.push('Validated focus sessions are immutable and cannot be deleted.');
  }

  if (existing.status === 'completed' || existing.status === 'cancelled') {
    errors.push(
      `Finalized focus session with status "${existing.status}" is historical and cannot be deleted.`
    );
  }

  if (
    existing.status === 'active' ||
    existing.status === 'paused' ||
    (typeof existing.elapsedFocusedSeconds === 'number' &&
      existing.elapsedFocusedSeconds > 0)
  ) {
    errors.push(
      'Historically relevant focus sessions with active/paused state or recorded focus seconds cannot be deleted.'
    );
  }

  errors.push(
    'FocusSession records cannot be deleted through ordinary repository operations; use lifecycle status transitions instead.'
  );

  return { valid: false, errors };
}

/**
 * 8. Validates a persisted `FocusEventDoc`.
 * Parent `FocusSessionDoc` context is REQUIRED and fully validated via
 * `validateFocusSessionDoc(parentSession)` so malformed/tampered parents,
 * chronological violations (`occurredAt < startedAt`), finalized-session
 * locking, and cross-tenant/cross-user checks can never be bypassed.
 */
export function validateFocusEventDoc(
  doc: Partial<FocusEventDoc>,
  parentSession: FocusSessionDoc
): DocumentValidationResult {
  const errors: string[] = [...validateWorkspaceOwnership(doc).errors];

  validateSafeId(doc.id, 'FocusEvent.id', errors);
  validateSafeId(doc.sessionId, 'FocusEvent.sessionId', errors);
  validateSafeId(doc.userId, 'FocusEvent.userId', errors);
  validateBaseMetadata(doc, 'FocusEvent', errors);

  if (!doc.eventType || !VALID_FOCUS_EVENT_TYPES.includes(doc.eventType)) {
    errors.push(`Invalid FocusEventType "${String(doc.eventType)}".`);
  }

  if (!isValidIsoTimestamp(doc.occurredAt)) {
    errors.push('FocusEvent occurredAt must be a valid ISO 8601 timestamp.');
  }

  if (!parentSession || typeof parentSession !== 'object') {
    errors.push(
      'Parent FocusSessionDoc context is required when validating a persisted FocusEventDoc.'
    );
    return { valid: false, errors };
  }

  const parentCheck = validateFocusSessionDoc(parentSession);
  if (!parentCheck.valid) {
    for (const parentError of parentCheck.errors) {
      errors.push(`Invalid parent FocusSession: ${parentError}`);
    }
  }

  if (parentSession.id !== doc.sessionId) {
    errors.push('FocusEvent sessionId does not match parent FocusSession id.');
  }
  if (
    parentSession.organizationId !== doc.organizationId ||
    parentSession.organizationType !== doc.organizationType ||
    parentSession.domain !== doc.domain
  ) {
    errors.push(
      'FocusEvent tenant ownership must strictly match its parent FocusSession.'
    );
  }
  if (parentSession.userId !== doc.userId) {
    errors.push('FocusEvent userId must match parent FocusSession userId.');
  }
  if (
    isValidIsoTimestamp(doc.occurredAt) &&
    isValidIsoTimestamp(parentSession.startedAt) &&
    Date.parse(doc.occurredAt) < Date.parse(parentSession.startedAt)
  ) {
    errors.push(
      'FocusEvent occurredAt cannot be earlier than parent FocusSession startedAt.'
    );
  }
  if (
    parentSession.validatedAt !== undefined ||
    parentSession.status === 'completed' ||
    parentSession.status === 'cancelled'
  ) {
    errors.push(
      'Cannot append FocusEvent to a finalized or validated FocusSession.'
    );
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 9A. Validates structural invariants for a persisted `FocusCoinAccountDoc`.
 */
export function validateCoinAccountDoc(
  doc: Partial<FocusCoinAccountDoc>
): DocumentValidationResult {
  const errors: string[] = [...validateWorkspaceOwnership(doc).errors];

  validateSafeId(doc.id, 'CoinAccount.id', errors);
  validateSafeId(doc.userId, 'CoinAccount.userId', errors);
  validateBaseMetadata(doc, 'CoinAccount', errors);

  if (isNonEmpty(doc.id) && isNonEmpty(doc.userId) && doc.id !== doc.userId) {
    errors.push(
      `CoinAccount id "${doc.id}" must equal userId "${doc.userId}" at {workspace}/{orgId}/coinAccounts/{userId}.`
    );
  }

  if (doc.pointUnit !== 'internal_points') {
    errors.push('CoinAccount pointUnit must equal "internal_points" (not money).');
  }

  if (
    typeof doc.currentBalance !== 'number' ||
    !Number.isInteger(doc.currentBalance) ||
    doc.currentBalance < 0
  ) {
    errors.push('CoinAccount currentBalance must be an integer >= 0.');
  }

  if (
    typeof doc.lifetimeEarned !== 'number' ||
    !Number.isInteger(doc.lifetimeEarned) ||
    doc.lifetimeEarned < 0
  ) {
    errors.push('CoinAccount lifetimeEarned must be an integer >= 0.');
  }

  if (
    typeof doc.lifetimeRedeemed !== 'number' ||
    !Number.isInteger(doc.lifetimeRedeemed) ||
    doc.lifetimeRedeemed < 0
  ) {
    errors.push('CoinAccount lifetimeRedeemed must be an integer >= 0.');
  }

  if (doc.lastLedgerEntryId !== undefined) {
    validateSafeId(doc.lastLedgerEntryId, 'CoinAccount.lastLedgerEntryId', errors);
  }

  if (
    doc.lastTransactionAt !== undefined &&
    !isValidIsoTimestamp(doc.lastTransactionAt)
  ) {
    errors.push('CoinAccount lastTransactionAt must be a valid ISO 8601 timestamp.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 9B. Validates structural invariants for a persisted immutable `FocusCoinLedgerEntryDoc`.
 */
export function validateCoinLedgerEntryDoc(
  doc: Partial<FocusCoinLedgerEntryDoc>
): DocumentValidationResult {
  const errors: string[] = [...validateWorkspaceOwnership(doc).errors];

  validateSafeId(doc.id, 'LedgerEntry.id', errors);
  validateSafeId(doc.accountId, 'LedgerEntry.accountId', errors);
  validateSafeId(doc.userId, 'LedgerEntry.userId', errors);
  validateSafeId(doc.idempotencyKey, 'LedgerEntry.idempotencyKey', errors);
  validateBaseMetadata(doc, 'LedgerEntry', errors);

  if (
    isNonEmpty(doc.accountId) &&
    isNonEmpty(doc.userId) &&
    doc.accountId !== doc.userId
  ) {
    errors.push(
      `Ledger accountId "${doc.accountId}" must equal userId "${doc.userId}".`
    );
  }

  if (
    doc.entryType !== 'credit' &&
    doc.entryType !== 'debit' &&
    doc.entryType !== 'reversal'
  ) {
    errors.push('Ledger entryType must be "credit", "debit", or "reversal".');
  }

  if (doc.entryType === 'reversal') {
    const validRef = validateSafeId(
      doc.relatedLedgerEntryId,
      'LedgerEntry.relatedLedgerEntryId',
      errors
    );
    if (validRef && doc.relatedLedgerEntryId === doc.id) {
      errors.push('Reversal relatedLedgerEntryId cannot reference itself.');
    }
  } else if (doc.relatedLedgerEntryId !== undefined) {
    const validRef = validateSafeId(
      doc.relatedLedgerEntryId,
      'LedgerEntry.relatedLedgerEntryId',
      errors
    );
    if (validRef && doc.relatedLedgerEntryId === doc.id) {
      errors.push('Ledger relatedLedgerEntryId cannot reference itself.');
    }
  }

  if (doc.sourceEntityId !== undefined) {
    validateSafeId(doc.sourceEntityId, 'LedgerEntry.sourceEntityId', errors);
  }

  if (!isNonEmpty(doc.sourceType)) errors.push('Ledger sourceType is required.');

  if (
    typeof doc.amount !== 'number' ||
    !Number.isInteger(doc.amount) ||
    doc.amount <= 0
  ) {
    errors.push('Ledger amount must be a positive integer (> 0).');
  }

  if (
    typeof doc.balanceAfter !== 'number' ||
    !Number.isInteger(doc.balanceAfter) ||
    doc.balanceAfter < 0
  ) {
    errors.push('Ledger balanceAfter must be an integer >= 0.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 9C. Cross-document validation verifying consistency between a `FocusCoinLedgerEntryDoc`
 * and its target `FocusCoinAccountDoc` without inventing earning/cap/balance rules.
 */
export function validateCoinLedgerEntryAgainstAccount(
  entry: Partial<FocusCoinLedgerEntryDoc>,
  account: FocusCoinAccountDoc
): DocumentValidationResult {
  const errors: string[] = [];

  const entryCheck = validateCoinLedgerEntryDoc(entry);
  if (!entryCheck.valid) {
    errors.push(...entryCheck.errors);
  }

  if (!account || typeof account !== 'object') {
    errors.push('Target FocusCoinAccountDoc is required for cross-document ledger validation.');
    return { valid: false, errors };
  }

  const accountCheck = validateCoinAccountDoc(account);
  if (!accountCheck.valid) {
    errors.push(...accountCheck.errors);
  }

  if (account.pointUnit !== 'internal_points') {
    errors.push('FocusCoinAccountDoc pointUnit must equal "internal_points".');
  }
  if (entry.accountId !== account.id) {
    errors.push(
      `Ledger accountId "${String(entry.accountId)}" does not match FocusCoinAccountDoc id "${account.id}".`
    );
  }
  if (entry.userId !== account.userId) {
    errors.push(
      `Ledger userId "${String(entry.userId)}" does not match FocusCoinAccountDoc userId "${account.userId}".`
    );
  }
  if (entry.organizationId !== account.organizationId) {
    errors.push(
      `Ledger organizationId "${String(entry.organizationId)}" does not match FocusCoinAccountDoc organizationId "${account.organizationId}".`
    );
  }
  if (
    entry.organizationType !== account.organizationType ||
    entry.domain !== account.domain
  ) {
    errors.push(
      'Ledger entry domain/organizationType must match target FocusCoinAccountDoc.'
    );
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 10A. Validates structural invariants for a persisted `RewardCatalogItemDoc`.
 */
export function validateRewardCatalogItemDoc(
  doc: Partial<RewardCatalogItemDoc>
): DocumentValidationResult {
  const errors: string[] = [...validateWorkspaceOwnership(doc).errors];

  validateSafeId(doc.id, 'Reward.id', errors);
  validateBaseMetadata(doc, 'Reward', errors);

  if (!isNonEmpty(doc.title)) errors.push('Reward title is required.');
  if (typeof doc.active !== 'boolean') errors.push('Reward active must be a boolean.');

  if (
    typeof doc.coinCost !== 'number' ||
    !Number.isInteger(doc.coinCost) ||
    doc.coinCost <= 0
  ) {
    errors.push('Reward coinCost must be a positive integer (> 0).');
  }

  if (
    doc.maxQuantityAvailable !== undefined &&
    (typeof doc.maxQuantityAvailable !== 'number' ||
      !Number.isInteger(doc.maxQuantityAvailable) ||
      doc.maxQuantityAvailable <= 0)
  ) {
    errors.push('Reward maxQuantityAvailable, when provided, must be an integer > 0.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 10B. Validates structural invariants and idempotency requirements for a
 * persisted `RewardRedemptionDoc`.
 */
export function validateRewardRedemptionDoc(
  doc: Partial<RewardRedemptionDoc>
): DocumentValidationResult {
  const errors: string[] = [...validateWorkspaceOwnership(doc).errors];

  validateSafeId(doc.id, 'RewardRedemption.id', errors);
  validateSafeId(doc.rewardId, 'RewardRedemption.rewardId', errors);
  validateSafeId(doc.accountId, 'RewardRedemption.accountId', errors);
  validateSafeId(doc.userId, 'RewardRedemption.userId', errors);
  validateSafeId(doc.idempotencyKey, 'RewardRedemption.idempotencyKey', errors);
  validateBaseMetadata(doc, 'RewardRedemption', errors);

  if (
    isNonEmpty(doc.accountId) &&
    isNonEmpty(doc.userId) &&
    doc.accountId !== doc.userId
  ) {
    errors.push(
      `RewardRedemption accountId "${doc.accountId}" must equal userId "${doc.userId}".`
    );
  }

  if (
    typeof doc.coinCostSnapshot !== 'number' ||
    !Number.isInteger(doc.coinCostSnapshot) ||
    doc.coinCostSnapshot <= 0
  ) {
    errors.push('RewardRedemption coinCostSnapshot must be an integer > 0.');
  }

  if (!doc.status || !VALID_REDEMPTION_STATUSES.includes(doc.status)) {
    errors.push(`Invalid RewardRedemption status "${String(doc.status)}".`);
  }

  if (!isValidIsoTimestamp(doc.requestedAt)) {
    errors.push('RewardRedemption requestedAt must be a valid ISO 8601 timestamp.');
  }

  if (doc.ledgerEntryId !== undefined) {
    validateSafeId(doc.ledgerEntryId, 'RewardRedemption.ledgerEntryId', errors);
  }

  if (doc.reversalLedgerEntryId !== undefined) {
    validateSafeId(
      doc.reversalLedgerEntryId,
      'RewardRedemption.reversalLedgerEntryId',
      errors
    );
  }

  const isResolved =
    doc.status === 'approved' ||
    doc.status === 'fulfilled' ||
    doc.status === 'rejected' ||
    doc.status === 'cancelled';

  if (doc.resolvedAt !== undefined) {
    if (!isValidIsoTimestamp(doc.resolvedAt)) {
      errors.push('RewardRedemption resolvedAt must be a valid ISO 8601 timestamp.');
    } else if (
      isValidIsoTimestamp(doc.requestedAt) &&
      Date.parse(doc.resolvedAt) < Date.parse(doc.requestedAt)
    ) {
      errors.push('RewardRedemption resolvedAt cannot be earlier than requestedAt.');
    }
  } else if (isResolved) {
    errors.push(
      `RewardRedemption resolvedAt is required when status is "${doc.status}".`
    );
  }

  if (isResolved && !isNonEmpty(doc.resolvedBy)) {
    errors.push(
      `RewardRedemption resolvedBy (human reviewer) is required when status is "${doc.status}".`
    );
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 10C. State-transition validator for `RewardRedemptionDoc`.
 * - Prevents any re-resolution or modification once terminal (`fulfilled`, `rejected`, `cancelled`)
 * - Prevents mutating immutable request fields or already-recorded settlement fields
 * - Preserves human reviewer (`resolvedBy`) requirement without inventing approval policies
 */
export function validateRewardRedemptionTransition(
  existing: RewardRedemptionDoc,
  proposed: Partial<RewardRedemptionDoc>
): DocumentValidationResult {
  const errors: string[] = [];

  const existingCheck = validateRewardRedemptionDoc(existing);
  if (!existingCheck.valid) {
    errors.push(...existingCheck.errors);
  }

  if (TERMINAL_REDEMPTION_STATUSES.includes(existing.status)) {
    errors.push(
      `RewardRedemption in terminal status "${existing.status}" cannot be re-resolved or modified.`
    );
    return { valid: false, errors };
  }

  const immutableRequestFields: Array<keyof RewardRedemptionDoc> = [
    'id',
    'organizationId',
    'organizationType',
    'domain',
    'rewardId',
    'accountId',
    'userId',
    'coinCostSnapshot',
    'idempotencyKey',
    'requestedAt',
    'createdBy',
    'createdAt',
  ];

  for (const field of immutableRequestFields) {
    if (field in proposed && proposed[field] !== existing[field]) {
      errors.push(
        `Immutable RewardRedemption field "${String(field)}" cannot be modified.`
      );
    }
  }

  const writeOnceSettlementFields: Array<
    'ledgerEntryId' | 'reversalLedgerEntryId' | 'resolvedAt' | 'resolvedBy'
  > = ['ledgerEntryId', 'reversalLedgerEntryId', 'resolvedAt', 'resolvedBy'];

  for (const field of writeOnceSettlementFields) {
    if (
      existing[field] !== undefined &&
      field in proposed &&
      proposed[field] !== existing[field]
    ) {
      errors.push(
        `RewardRedemption settlement field "${field}" cannot be changed once recorded.`
      );
    }
  }

  if (proposed.status !== undefined && proposed.status !== existing.status) {
    const allowedNext = ALLOWED_REDEMPTION_TRANSITIONS[existing.status];
    if (!allowedNext.includes(proposed.status)) {
      errors.push(
        `Invalid RewardRedemption status transition from "${existing.status}" to "${proposed.status}".`
      );
    }
  }

  const mergedDoc = {
    ...existing,
    ...proposed,
  } as Partial<RewardRedemptionDoc>;
  const mergedResult = validateRewardRedemptionDoc(mergedDoc);
  if (!mergedResult.valid) {
    errors.push(...mergedResult.errors);
  }

  return { valid: errors.length === 0, errors };
}

const WORKSPACE_OPERATION_VALUES: readonly string[] = Object.values(
  WORKSPACE_IDEMPOTENCY_OPERATIONS
);
const PLATFORM_OPERATION_VALUES: readonly string[] = Object.values(
  PLATFORM_IDEMPOTENCY_OPERATIONS
);

/**
 * 10D. Validates a persisted workspace `IdempotencyLockDoc`
 * (`{workspace}/{orgId}/idempotencyLocks/{operation}:{idempotencyKey}`).
 *
 * Strictly permits ONLY workspace operations (`coin_ledger`,
 * `focus_session_finalization`, `reward_redemption`, `redemption_resolution`)
 * and rejects platform operations or mismatched caller domains.
 */
export function validateIdempotencyLockDoc(
  doc: Partial<IdempotencyLockDoc>
): DocumentValidationResult {
  const errors: string[] = [...validateWorkspaceOwnership(doc).errors];

  validateSafeId(doc.userId, 'IdempotencyLock.userId', errors);
  validateSafeId(doc.callerUserId, 'IdempotencyLock.callerUserId', errors);
  const hasSafeKey = validateSafeId(
    doc.idempotencyKey,
    'IdempotencyLock.idempotencyKey',
    errors
  );
  validateSafeId(doc.targetDocumentId, 'IdempotencyLock.targetDocumentId', errors);
  validateBaseMetadata(doc, 'IdempotencyLock', errors);

  if (doc.callerDomain !== 'school' && doc.callerDomain !== 'work') {
    errors.push(
      'IdempotencyLock callerDomain must be "school" or "work".'
    );
  } else if (
    (doc.domain === 'school' || doc.domain === 'work') &&
    doc.callerDomain !== doc.domain
  ) {
    errors.push(
      `IdempotencyLock callerDomain "${doc.callerDomain}" must match workspace domain "${doc.domain}".`
    );
  }

  if (typeof doc.operation !== 'string' || !WORKSPACE_OPERATION_VALUES.includes(doc.operation)) {
    if (typeof doc.operation === 'string' && PLATFORM_OPERATION_VALUES.includes(doc.operation)) {
      errors.push(
        `Platform idempotency operation "${doc.operation}" is forbidden inside SCHOOL/WORK workspace idempotencyLocks.`
      );
    } else {
      errors.push(
        `Unsupported workspace IdempotencyLock operation "${String(doc.operation)}". Expected one of: ${WORKSPACE_OPERATION_VALUES.join(', ')}.`
      );
    }
  } else if (isNonEmpty(doc.id) && hasSafeKey && doc.idempotencyKey) {
    const expectedId = buildIdempotencyLockId(
      doc.operation as WorkspaceIdempotencyOperationType,
      doc.idempotencyKey
    );
    if (doc.id !== expectedId) {
      errors.push(
        `IdempotencyLock id "${doc.id}" must equal deterministic key "${expectedId}".`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 13. Validates a persisted top-level governance `PlatformIdempotencyLockDoc`
 * (`platformIdempotencyLocks/{operation}:{organizationId}:{idempotencyKey}`).
 *
 * Enforces deterministic 3-segment IDs preventing cross-tenant and cross-operation
 * collisions while verifying caller scope consistency per operation.
 */
export function validatePlatformIdempotencyLockDoc(
  doc: Partial<PlatformIdempotencyLockDoc>
): DocumentValidationResult {
  const errors: string[] = [];

  validateBaseMetadata(doc, 'PlatformIdempotencyLock', errors);
  const hasSafeOrg = validateSafeId(
    doc.organizationId,
    'PlatformIdempotencyLock.organizationId',
    errors
  );
  const hasSafeKey = validateSafeId(
    doc.idempotencyKey,
    'PlatformIdempotencyLock.idempotencyKey',
    errors
  );
  validateSafeId(
    doc.callerUserId,
    'PlatformIdempotencyLock.callerUserId',
    errors
  );
  validateSafeId(
    doc.targetDocumentId,
    'PlatformIdempotencyLock.targetDocumentId',
    errors
  );

  if (!isValidOrganizationType(doc.organizationType)) {
    errors.push(
      `Invalid PlatformIdempotencyLock organizationType "${String(doc.organizationType)}".`
    );
  } else if (!isValidAccessDomain(doc.domain)) {
    errors.push(
      `Invalid PlatformIdempotencyLock domain "${String(doc.domain)}".`
    );
  } else {
    const expectedDomain = getOrganizationAccessDomain(doc.organizationType);
    if (doc.domain !== expectedDomain) {
      errors.push(
        `PlatformIdempotencyLock domain "${doc.domain}" must match organizationType "${doc.organizationType}".`
      );
    }
  }

  if (!isValidAccessDomain(doc.callerDomain)) {
    errors.push(
      `Invalid PlatformIdempotencyLock callerDomain "${String(doc.callerDomain)}".`
    );
  }

  if (typeof doc.operation !== 'string' || !PLATFORM_OPERATION_VALUES.includes(doc.operation)) {
    errors.push(
      `Unsupported platform IdempotencyLock operation "${String(doc.operation)}". Expected one of: ${PLATFORM_OPERATION_VALUES.join(', ')}.`
    );
  } else {
    if (doc.operation === PLATFORM_IDEMPOTENCY_OPERATIONS.ORGANIZATION_PROVISIONING) {
      if (doc.callerDomain !== ACCESS_DOMAINS.PLATFORM) {
        errors.push(
          'organization_provisioning idempotency lock requires callerDomain === "platform".'
        );
      }
      if (
        isNonEmpty(doc.targetDocumentId) &&
        isNonEmpty(doc.organizationId) &&
        doc.targetDocumentId !== doc.organizationId
      ) {
        errors.push(
          'organization_provisioning targetDocumentId must equal organizationId.'
        );
      }
    } else if (doc.operation === PLATFORM_IDEMPOTENCY_OPERATIONS.SUBSCRIPTION_SYNC) {
      if (doc.callerDomain !== ACCESS_DOMAINS.PLATFORM) {
        errors.push(
          'subscription_sync idempotency lock requires callerDomain === "platform".'
        );
      }
      if (
        doc.organizationType === ORGANIZATION_TYPES.PLATFORM ||
        doc.domain === ACCESS_DOMAINS.PLATFORM
      ) {
        errors.push(
          'subscription_sync idempotency lock cannot target a "platform" organization.'
        );
      }
    } else if (
      doc.operation === PLATFORM_IDEMPOTENCY_OPERATIONS.MEMBERSHIP_PROVISIONING
    ) {
      if (
        isValidAccessDomain(doc.callerDomain) &&
        isValidAccessDomain(doc.domain) &&
        doc.callerDomain !== ACCESS_DOMAINS.PLATFORM &&
        doc.callerDomain !== doc.domain
      ) {
        errors.push(
          `membership_provisioning callerDomain "${doc.callerDomain}" cannot provision memberships in "${doc.domain}" domain.`
        );
      }
    }

    if (isNonEmpty(doc.id) && hasSafeOrg && hasSafeKey && doc.organizationId && doc.idempotencyKey) {
      const expectedId = buildIdempotencyLockId(
        doc.operation as PlatformIdempotencyOperationType,
        doc.idempotencyKey,
        doc.organizationId
      );
      if (doc.id !== expectedId) {
        errors.push(
          `PlatformIdempotencyLock id "${doc.id}" must equal deterministic key "${expectedId}".`
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 11A. Validates structural invariants for a persisted `SubscriptionPlanDoc` template.
 */
export function validateSubscriptionPlanDoc(
  doc: Partial<SubscriptionPlanDoc>
): DocumentValidationResult {
  const errors: string[] = [];

  validateSafeId(doc.id, 'SubscriptionPlan.id', errors);
  validateBaseMetadata(doc, 'SubscriptionPlan', errors);

  if (!isNonEmpty(doc.planCode)) errors.push('SubscriptionPlan planCode is required.');
  if (!isNonEmpty(doc.name)) errors.push('SubscriptionPlan name is required.');

  if (doc.targetDomain !== 'school' && doc.targetDomain !== 'work') {
    errors.push('SubscriptionPlan targetDomain must be "school" or "work".');
  }

  if (typeof doc.active !== 'boolean') {
    errors.push('SubscriptionPlan active must be a boolean.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 11B. Validates a persisted `SubscriptionDoc`.
 * Corresponding `SubscriptionPlanDoc` is REQUIRED so `targetDomain` and `planId`
 * alignment are always verified.
 */
export function validateSubscriptionDoc(
  doc: Partial<SubscriptionDoc>,
  plan: SubscriptionPlanDoc
): DocumentValidationResult {
  const errors: string[] = [];

  validateSafeId(doc.id, 'Subscription.id', errors);
  validateSafeId(doc.organizationId, 'Subscription.organizationId', errors);
  validateSafeId(doc.planId, 'Subscription.planId', errors);
  validateBaseMetadata(doc, 'Subscription', errors);

  if (!isNonEmpty(doc.planCode)) errors.push('Subscription planCode is required.');

  const validSchoolSub =
    doc.organizationType === ORGANIZATION_TYPES.SCHOOL &&
    doc.domain === ACCESS_DOMAINS.SCHOOL;
  const validWorkSub =
    doc.organizationType === ORGANIZATION_TYPES.COMPANY &&
    doc.domain === ACCESS_DOMAINS.WORK;

  if (!validSchoolSub && !validWorkSub) {
    errors.push(
      'SubscriptionDoc must belong strictly to school/school or company/work (platform subscriptions are forbidden).'
    );
  }

  if (!doc.status || !VALID_SUBSCRIPTION_STATUSES.includes(doc.status)) {
    errors.push(`Invalid Subscription status "${String(doc.status)}".`);
  }

  if (!isValidIsoTimestamp(doc.currentPeriodStart)) {
    errors.push('Subscription currentPeriodStart must be a valid ISO 8601 timestamp.');
  }
  if (!isValidIsoTimestamp(doc.currentPeriodEnd)) {
    errors.push('Subscription currentPeriodEnd must be a valid ISO 8601 timestamp.');
  }
  if (
    isValidIsoTimestamp(doc.currentPeriodStart) &&
    isValidIsoTimestamp(doc.currentPeriodEnd) &&
    Date.parse(doc.currentPeriodEnd) < Date.parse(doc.currentPeriodStart)
  ) {
    errors.push('Subscription currentPeriodEnd cannot be earlier than currentPeriodStart.');
  }

  if (
    doc.seatLimit !== undefined &&
    (typeof doc.seatLimit !== 'number' ||
      !Number.isInteger(doc.seatLimit) ||
      doc.seatLimit <= 0)
  ) {
    errors.push('Subscription seatLimit, when provided, must be an integer > 0.');
  }

  if (!plan || typeof plan !== 'object') {
    errors.push(
      'Corresponding SubscriptionPlanDoc is required when validating a persisted SubscriptionDoc.'
    );
    return { valid: false, errors };
  }

  const planCheck = validateSubscriptionPlanDoc(plan);
  if (!planCheck.valid) {
    errors.push(...planCheck.errors);
  }

  if (plan.id !== doc.planId) {
    errors.push('Subscription planId does not match SubscriptionPlanDoc id.');
  }
  if (plan.planCode !== doc.planCode) {
    errors.push('Subscription planCode does not match SubscriptionPlanDoc planCode.');
  }
  if (doc.domain && plan.targetDomain !== doc.domain) {
    errors.push(
      `Subscription domain "${doc.domain}" does not match plan targetDomain "${plan.targetDomain}".`
    );
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 11C. Validates the persisted single-active-subscription pointer document
 * (`activeSubscriptions/{organizationId}`).
 */
export function validateActiveOrganizationSubscriptionDoc(
  doc: Partial<ActiveOrganizationSubscriptionDoc>
): DocumentValidationResult {
  const errors: string[] = [];

  validateSafeId(doc.id, 'ActiveSubscription.id', errors);
  validateSafeId(doc.organizationId, 'ActiveSubscription.organizationId', errors);
  validateSafeId(
    doc.activeSubscriptionId,
    'ActiveSubscription.activeSubscriptionId',
    errors
  );
  validateSafeId(doc.planId, 'ActiveSubscription.planId', errors);
  validateBaseMetadata(doc, 'ActiveSubscription', errors);

  if (isNonEmpty(doc.id) && isNonEmpty(doc.organizationId) && doc.id !== doc.organizationId) {
    errors.push(
      `ActiveOrganizationSubscriptionDoc id "${doc.id}" must equal organizationId "${doc.organizationId}" to enforce one active subscription per organization.`
    );
  }

  const validSchool =
    doc.organizationType === ORGANIZATION_TYPES.SCHOOL &&
    doc.domain === ACCESS_DOMAINS.SCHOOL;
  const validWork =
    doc.organizationType === ORGANIZATION_TYPES.COMPANY &&
    doc.domain === ACCESS_DOMAINS.WORK;

  if (!validSchool && !validWork) {
    errors.push(
      'ActiveOrganizationSubscriptionDoc must be school/school or company/work.'
    );
  }

  if (
    !doc.status ||
    !VALID_ACTIVE_SUBSCRIPTION_STATUSES.includes(doc.status)
  ) {
    errors.push(
      `ActiveOrganizationSubscriptionDoc status "${String(doc.status)}" must be an active/non-terminal status.`
    );
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 11D. Cross-document consistency validator for
 * `(OrganizationDoc, ActiveOrganizationSubscriptionDoc, SubscriptionDoc, SubscriptionPlanDoc)`.
 */
export function validateOrganizationSubscriptionConsistency(
  organization: OrganizationDoc,
  activePointer: ActiveOrganizationSubscriptionDoc,
  subscription: SubscriptionDoc,
  plan: SubscriptionPlanDoc
): DocumentValidationResult {
  const errors: string[] = [];

  if (!organization || typeof organization !== 'object') {
    errors.push('OrganizationDoc is required.');
    return { valid: false, errors };
  }
  if (!activePointer || typeof activePointer !== 'object') {
    errors.push('ActiveOrganizationSubscriptionDoc is required.');
    return { valid: false, errors };
  }
  if (!subscription || typeof subscription !== 'object') {
    errors.push('SubscriptionDoc is required.');
    return { valid: false, errors };
  }

  const orgCheck = validateOrganizationDoc(organization);
  if (!orgCheck.valid) errors.push(...orgCheck.errors);

  const pointerCheck = validateActiveOrganizationSubscriptionDoc(activePointer);
  if (!pointerCheck.valid) errors.push(...pointerCheck.errors);

  const subCheck = validateSubscriptionDoc(subscription, plan);
  if (!subCheck.valid) errors.push(...subCheck.errors);

  if (
    organization.type === ORGANIZATION_TYPES.PLATFORM ||
    organization.domain === ACCESS_DOMAINS.PLATFORM
  ) {
    errors.push(
      'Platform organizations cannot hold an active commercial subscription.'
    );
  }

  if (activePointer.organizationId !== organization.id) {
    errors.push(
      `ActiveOrganizationSubscriptionDoc organizationId "${activePointer.organizationId}" must match OrganizationDoc id "${organization.id}".`
    );
  }
  if (subscription.organizationId !== organization.id) {
    errors.push(
      `SubscriptionDoc organizationId "${subscription.organizationId}" must match OrganizationDoc id "${organization.id}".`
    );
  }
  if (
    activePointer.organizationType !== organization.type ||
    activePointer.domain !== organization.domain
  ) {
    errors.push(
      'ActiveOrganizationSubscriptionDoc type/domain must match OrganizationDoc.'
    );
  }
  if (
    subscription.organizationType !== organization.type ||
    subscription.domain !== organization.domain
  ) {
    errors.push('SubscriptionDoc type/domain must match OrganizationDoc.');
  }
  if (organization.activeSubscriptionId !== activePointer.activeSubscriptionId) {
    errors.push(
      `OrganizationDoc activeSubscriptionId "${String(organization.activeSubscriptionId)}" must match ActiveOrganizationSubscriptionDoc activeSubscriptionId "${activePointer.activeSubscriptionId}".`
    );
  }
  if (activePointer.activeSubscriptionId !== subscription.id) {
    errors.push(
      `ActiveOrganizationSubscriptionDoc activeSubscriptionId "${activePointer.activeSubscriptionId}" must match SubscriptionDoc id "${subscription.id}".`
    );
  }
  if (activePointer.planId !== subscription.planId) {
    errors.push(
      `ActiveOrganizationSubscriptionDoc planId "${activePointer.planId}" must match SubscriptionDoc planId "${subscription.planId}".`
    );
  }
  if (activePointer.status !== subscription.status) {
    errors.push(
      `ActiveOrganizationSubscriptionDoc status "${activePointer.status}" must match SubscriptionDoc status "${subscription.status}".`
    );
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 12. Validates an immutable create-only `AuditLogDoc`.
 */
export function validateAuditLogDoc(
  doc: Partial<AuditLogDoc>
): DocumentValidationResult {
  const errors: string[] = [];

  validateSafeId(doc.id, 'AuditLog.id', errors);
  validateBaseMetadata(doc, 'AuditLog', errors);

  if (!isValidAccessDomain(doc.domain)) {
    errors.push(`Invalid AuditLog domain "${String(doc.domain)}".`);
  }

  if (doc.domain === ACCESS_DOMAINS.PLATFORM) {
    if (doc.organizationId !== null && !isNonEmpty(doc.organizationId)) {
      errors.push(
        'Platform AuditLog organizationId must be null or a non-empty string.'
      );
    }
  } else if (isValidAccessDomain(doc.domain)) {
    validateSafeId(doc.organizationId, 'AuditLog.organizationId', errors);
  }

  if (!isNonEmpty(doc.actorUserId)) errors.push('AuditLog actorUserId is required.');
  if (doc.actorType !== 'human' && doc.actorType !== 'system') {
    errors.push('AuditLog actorType must be "human" or "system".');
  }
  if (!Array.isArray(doc.actorRoles)) {
    errors.push('AuditLog actorRoles must be an array.');
  } else {
    for (const role of doc.actorRoles) {
      if (!(role in ROLE_REGISTRY)) {
        errors.push(`AuditLog actorRoles contains unknown role "${String(role)}".`);
      }
    }
  }
  if (!isNonEmpty(doc.action)) errors.push('AuditLog action is required.');
  if (!isNonEmpty(doc.targetCollection)) {
    errors.push('AuditLog targetCollection is required.');
  }
  if (!isNonEmpty(doc.targetDocumentId)) {
    errors.push('AuditLog targetDocumentId is required.');
  }
  if (!isValidIsoTimestamp(doc.occurredAt)) {
    errors.push('AuditLog occurredAt must be a valid ISO 8601 timestamp.');
  }

  return { valid: errors.length === 0, errors };
}
