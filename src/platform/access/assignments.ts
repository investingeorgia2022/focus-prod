/**
 * @fileoverview Organization-scoped role assignment structures and multi-role validation.
 *
 * Supports:
 * - Binding SCHOOL and WORK roles strictly to a specific `organizationId`.
 * - Preparing for multiple roles per scope ONLY when explicitly authorized
 *   (`allowMultipleRoles: true`) and free of incompatible role combinations.
 * - Validating that role domains always match their assignment scope.
 *
 * Note: This module defines abstract structural types and validators only.
 * It does not authenticate users, persist assignments, or attach to a database.
 */

import { ACCESS_DOMAINS, AccessDomain } from './domains';
import {
  FocusRole,
  PlatformRole,
  ROLE_REGISTRY,
  SCHOOL_ROLES,
  SchoolRole,
  WORK_ROLES,
  WorkRole,
  getRoleDomain,
} from './roles';

/**
 * Role assignment bound to a specific FOCUS SCHOOL organization.
 */
export interface SchoolRoleAssignment {
  readonly domain: typeof ACCESS_DOMAINS.SCHOOL;
  readonly organizationId: string;
  readonly role: SchoolRole;
}

/**
 * Role assignment bound to a specific FOCUS WORK organization.
 */
export interface WorkRoleAssignment {
  readonly domain: typeof ACCESS_DOMAINS.WORK;
  readonly organizationId: string;
  readonly role: WorkRole;
}

/**
 * Role assignment within the FOCUS PLATFORM domain.
 */
export interface PlatformRoleAssignment {
  readonly domain: typeof ACCESS_DOMAINS.PLATFORM;
  readonly partnerId?: string;
  readonly role: PlatformRole;
}

/**
 * Any valid scoped role assignment across FOCUS.
 */
export type RoleAssignment =
  | SchoolRoleAssignment
  | WorkRoleAssignment
  | PlatformRoleAssignment;

/**
 * Explicit authorization policy governing whether multiple roles are permitted
 * for a set of assignments.
 */
export interface MultiRoleAuthorizationOptions {
  /**
   * Must be explicitly set to `true` to authorize more than one role within the
   * same organization or platform scope. Defaults to `false` (single role per scope).
   */
  readonly allowMultipleRoles?: boolean;
}

/**
 * Structural validation result for one or more role assignments.
 */
export interface AssignmentValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

/**
 * Role pairs that cannot co-exist within the same organization even when
 * multi-role assignment is explicitly enabled.
 */
const INCOMPATIBLE_SAME_ORG_ROLE_PAIRS: ReadonlyArray<
  readonly [FocusRole, FocusRole]
> = [
  [SCHOOL_ROLES.STUDENT, SCHOOL_ROLES.SCHOOL_ADMIN],
  [SCHOOL_ROLES.STUDENT, SCHOOL_ROLES.TEACHER],
  [SCHOOL_ROLES.STUDENT, SCHOOL_ROLES.PSYCHOLOGIST],
  [SCHOOL_ROLES.STUDENT, SCHOOL_ROLES.SOCIAL_WORKER],
  [SCHOOL_ROLES.PARENT, SCHOOL_ROLES.SCHOOL_ADMIN],
  [WORK_ROLES.EMPLOYEE, WORK_ROLES.COMPANY_ADMIN],
];

function getScopeKey(assignment: RoleAssignment): string {
  if (assignment.domain === ACCESS_DOMAINS.PLATFORM) {
    return `${assignment.domain}:${assignment.partnerId ?? 'global'}`;
  }
  return `${assignment.domain}:${assignment.organizationId.trim()}`;
}

function isIncompatiblePair(roleA: FocusRole, roleB: FocusRole): boolean {
  return INCOMPATIBLE_SAME_ORG_ROLE_PAIRS.some(
    ([left, right]) =>
      (left === roleA && right === roleB) || (left === roleB && right === roleA)
  );
}

/**
 * Validates a collection of role assignments against domain isolation,
 * organization-scope requirements, duplicate prevention, and explicit
 * multi-role authorization rules.
 */
export function validateRoleAssignments(
  assignments: readonly RoleAssignment[],
  options: MultiRoleAuthorizationOptions = {}
): AssignmentValidationResult {
  const errors: string[] = [];
  const allowMultipleRoles = options.allowMultipleRoles === true;
  const rolesByScope = new Map<string, FocusRole[]>();

  for (const assignment of assignments) {
    const roleDef = ROLE_REGISTRY[assignment.role];
    if (!roleDef) {
      errors.push(`Unknown role: "${String(assignment.role)}".`);
      continue;
    }

    const expectedDomain: AccessDomain = getRoleDomain(assignment.role);
    if (assignment.domain !== expectedDomain) {
      errors.push(
        `Role "${assignment.role}" belongs to domain "${expectedDomain}" and cannot be assigned in "${assignment.domain}".`
      );
      continue;
    }

    if (assignment.domain !== ACCESS_DOMAINS.PLATFORM) {
      if (!assignment.organizationId || assignment.organizationId.trim() === '') {
        errors.push(
          `Organization-scoped role "${assignment.role}" requires a non-empty organizationId.`
        );
        continue;
      }
    }

    const scopeKey = getScopeKey(assignment);
    const existingRoles = rolesByScope.get(scopeKey) ?? [];

    if (existingRoles.includes(assignment.role)) {
      errors.push(
        `Duplicate assignment for role "${assignment.role}" in scope "${scopeKey}".`
      );
      continue;
    }

    if (existingRoles.length > 0 && !allowMultipleRoles) {
      errors.push(
        `Multiple roles in scope "${scopeKey}" require explicit authorization (allowMultipleRoles: true).`
      );
      continue;
    }

    for (const priorRole of existingRoles) {
      if (isIncompatiblePair(priorRole, assignment.role)) {
        errors.push(
          `Incompatible multi-role combination in scope "${scopeKey}": "${priorRole}" cannot be combined with "${assignment.role}".`
        );
      }
    }

    rolesByScope.set(scopeKey, [...existingRoles, assignment.role]);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
