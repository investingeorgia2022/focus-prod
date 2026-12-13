/**
 * @fileoverview Centralized permission evaluator enforcing domain and organization isolation.
 *
 * Evaluation is strictly deny-by-default:
 * - Only assignments matching the exact target `domain` and `organizationId` (or
 *   `partnerId` for partner-scoped platform roles) contribute permissions.
 * - Invalid assignments (failed validation) yield zero permissions.
 * - SCHOOL roles never evaluate to WORK permissions and WORK roles never evaluate
 *   to SCHOOL permissions.
 */

import { ACCESS_DOMAINS, AccessScopeContext } from './domains';
import {
  MultiRoleAuthorizationOptions,
  RoleAssignment,
  validateRoleAssignments,
} from './assignments';
import { FocusPermission, getPermissionDomain } from './permissions';
import { getPermissionsForRole } from './rolePermissions';
import { FocusRole } from './roles';

/**
 * Detailed outcome of a permission check.
 */
export interface PermissionCheckResult {
  /** Whether the requested permission is granted within the evaluated scope. */
  readonly allowed: boolean;
  /** Roles in the evaluated scope that contributed to granting the permission. */
  readonly matchedRoles: readonly FocusRole[];
  /** Human-readable explanation of the evaluation decision. */
  readonly reason: string;
}

function matchesScope(
  assignment: RoleAssignment,
  context: AccessScopeContext
): boolean {
  if (assignment.domain !== context.domain) {
    return false;
  }

  if (
    assignment.domain === ACCESS_DOMAINS.SCHOOL &&
    context.domain === ACCESS_DOMAINS.SCHOOL
  ) {
    return assignment.organizationId === context.organizationId;
  }

  if (
    assignment.domain === ACCESS_DOMAINS.WORK &&
    context.domain === ACCESS_DOMAINS.WORK
  ) {
    return assignment.organizationId === context.organizationId;
  }

  if (
    assignment.domain === ACCESS_DOMAINS.PLATFORM &&
    context.domain === ACCESS_DOMAINS.PLATFORM
  ) {
    // If the assignment is bound to a specific partnerId, the context must match it.
    if (assignment.partnerId) {
      return assignment.partnerId === context.partnerId;
    }
    return true;
  }

  return false;
}

/**
 * Resolves all unique permissions effective for the given assignments within
 * a single target `AccessScopeContext`.
 *
 * Returns an empty set if assignment validation fails under `options`.
 */
export function getEffectivePermissions(
  assignments: readonly RoleAssignment[],
  context: AccessScopeContext,
  options: MultiRoleAuthorizationOptions = {}
): ReadonlySet<FocusPermission> {
  const validation = validateRoleAssignments(assignments, options);
  if (!validation.valid) {
    return new Set<FocusPermission>();
  }

  const effective = new Set<FocusPermission>();

  for (const assignment of assignments) {
    if (!matchesScope(assignment, context)) {
      continue;
    }

    const rolePermissions = getPermissionsForRole(assignment.role);
    for (const permission of rolePermissions) {
      if (getPermissionDomain(permission) === context.domain) {
        effective.add(permission);
      }
    }
  }

  return effective;
}

/**
 * Evaluates whether `assignments` grant `permission` within `context`.
 */
export function hasPermission(
  assignments: readonly RoleAssignment[],
  permission: FocusPermission,
  context: AccessScopeContext,
  options: MultiRoleAuthorizationOptions = {}
): PermissionCheckResult {
  const validation = validateRoleAssignments(assignments, options);
  if (!validation.valid) {
    return {
      allowed: false,
      matchedRoles: [],
      reason: `Invalid role assignments: ${validation.errors[0]}`,
    };
  }

  const permissionDomain = getPermissionDomain(permission);
  if (permissionDomain !== context.domain) {
    return {
      allowed: false,
      matchedRoles: [],
      reason: `Domain isolation: permission "${permission}" (${permissionDomain}) cannot be evaluated in "${context.domain}" scope.`,
    };
  }

  const matchedRoles: FocusRole[] = [];

  for (const assignment of assignments) {
    if (!matchesScope(assignment, context)) {
      continue;
    }

    const rolePermissions = getPermissionsForRole(assignment.role);
    if (rolePermissions.includes(permission)) {
      matchedRoles.push(assignment.role);
    }
  }

  if (matchedRoles.length === 0) {
    return {
      allowed: false,
      matchedRoles: [],
      reason: `Permission "${permission}" is not granted by any role in the target "${context.domain}" scope.`,
    };
  }

  return {
    allowed: true,
    matchedRoles,
    reason: `Granted by role(s): ${matchedRoles.join(', ')}.`,
  };
}

/**
 * Returns `true` only if every requested permission is granted within `context`.
 */
export function hasAllPermissions(
  assignments: readonly RoleAssignment[],
  permissions: readonly FocusPermission[],
  context: AccessScopeContext,
  options: MultiRoleAuthorizationOptions = {}
): boolean {
  if (permissions.length === 0) {
    return false;
  }
  return permissions.every(
    (permission) => hasPermission(assignments, permission, context, options).allowed
  );
}

/**
 * Returns `true` if at least one requested permission is granted within `context`.
 */
export function hasAnyPermission(
  assignments: readonly RoleAssignment[],
  permissions: readonly FocusPermission[],
  context: AccessScopeContext,
  options: MultiRoleAuthorizationOptions = {}
): boolean {
  return permissions.some(
    (permission) => hasPermission(assignments, permission, context, options).allowed
  );
}
