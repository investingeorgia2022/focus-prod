/**
 * @fileoverview Public entry point for FOCUS foundational role and permission architecture.
 *
 * Provides:
 * - Domain & organization scope types (`./domains`)
 * - Strictly separated SCHOOL, WORK, and PLATFORM roles (`./roles`)
 * - Decoupled atomic permissions (`./permissions`)
 * - Compile-time isolated role-to-permission matrix (`./rolePermissions`)
 * - Organization-scoped assignment & multi-role validation (`./assignments`)
 * - Centralized permission evaluation helpers (`./evaluator`)
 */

export {
  ACCESS_DOMAINS,
  type AccessDomain,
  type SchoolScopeContext,
  type WorkScopeContext,
  type PlatformScopeContext,
  type AccessScopeContext,
} from './domains';

export {
  SCHOOL_ROLES,
  WORK_ROLES,
  PLATFORM_ROLES,
  SCHOOL_ROLE_DEFINITIONS,
  WORK_ROLE_DEFINITIONS,
  PLATFORM_ROLE_DEFINITIONS,
  ROLE_REGISTRY,
  isSchoolRole,
  isWorkRole,
  isPlatformRole,
  getRoleDomain,
  type SchoolRole,
  type WorkRole,
  type PlatformRole,
  type FocusRole,
  type RoleDefinition,
} from './roles';

export {
  SCHOOL_PERMISSIONS,
  WORK_PERMISSIONS,
  PLATFORM_PERMISSIONS,
  SCHOOL_PERMISSION_DEFINITIONS,
  WORK_PERMISSION_DEFINITIONS,
  PLATFORM_PERMISSION_DEFINITIONS,
  PERMISSION_REGISTRY,
  isSchoolPermission,
  isWorkPermission,
  isPlatformPermission,
  getPermissionDomain,
  type SchoolPermission,
  type WorkPermission,
  type PlatformPermission,
  type FocusPermission,
  type PermissionDefinition,
} from './permissions';

export {
  SCHOOL_ROLE_PERMISSIONS,
  WORK_ROLE_PERMISSIONS,
  PLATFORM_ROLE_PERMISSIONS,
  ROLE_PERMISSION_MATRIX,
  getPermissionsForRole,
} from './rolePermissions';

export {
  validateRoleAssignments,
  type SchoolRoleAssignment,
  type WorkRoleAssignment,
  type PlatformRoleAssignment,
  type RoleAssignment,
  type MultiRoleAuthorizationOptions,
  type AssignmentValidationResult,
} from './assignments';

export {
  getEffectivePermissions,
  hasPermission,
  hasAllPermissions,
  hasAnyPermission,
  type PermissionCheckResult,
} from './evaluator';
