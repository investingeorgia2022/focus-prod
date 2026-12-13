/**
 * @fileoverview Centralized permission model for FOCUS, defined independently of roles.
 *
 * Permissions represent atomic capabilities within a specific domain (`school`,
 * `work`, or `platform`). Keeping permissions decoupled from roles allows role
 * mappings to evolve without altering capability identifiers across modules.
 */

import { ACCESS_DOMAINS, AccessDomain } from './domains';

/**
 * Atomic capabilities within the FOCUS SCHOOL domain.
 */
export const SCHOOL_PERMISSIONS = {
  DASHBOARD_VIEW: 'school:dashboard:view',
  CLASSROOMS_VIEW: 'school:classrooms:view',
  CLASSROOMS_MANAGE: 'school:classrooms:manage',
  WELLBEING_VIEW: 'school:wellbeing:view',
  WELLBEING_SUPPORT: 'school:wellbeing:support',
  REWARDS_VIEW: 'school:rewards:view',
  REWARDS_MANAGE: 'school:rewards:manage',
  REPORTS_VIEW: 'school:reports:view',
  ORGANIZATION_MANAGE: 'school:organization:manage',
} as const;

/**
 * Union type of all FOCUS SCHOOL permissions.
 */
export type SchoolPermission =
  (typeof SCHOOL_PERMISSIONS)[keyof typeof SCHOOL_PERMISSIONS];

/**
 * Atomic capabilities within the FOCUS WORK domain.
 */
export const WORK_PERMISSIONS = {
  DASHBOARD_VIEW: 'work:dashboard:view',
  TEAMS_VIEW: 'work:teams:view',
  TEAMS_MANAGE: 'work:teams:manage',
  WELLBEING_VIEW: 'work:wellbeing:view',
  REWARDS_VIEW: 'work:rewards:view',
  REWARDS_MANAGE: 'work:rewards:manage',
  INSIGHTS_VIEW: 'work:insights:view',
  ORGANIZATION_MANAGE: 'work:organization:manage',
} as const;

/**
 * Union type of all FOCUS WORK permissions.
 */
export type WorkPermission =
  (typeof WORK_PERMISSIONS)[keyof typeof WORK_PERMISSIONS];

/**
 * Atomic capabilities within the FOCUS PLATFORM domain.
 */
export const PLATFORM_PERMISSIONS = {
  OVERVIEW_VIEW: 'platform:overview:view',
  PARTNERS_VIEW: 'platform:partners:view',
  PARTNERS_MANAGE: 'platform:partners:manage',
  ORGANIZATIONS_VIEW: 'platform:organizations:view',
  ORGANIZATIONS_MANAGE: 'platform:organizations:manage',
  ROLES_AUDIT: 'platform:roles:audit',
} as const;

/**
 * Union type of all FOCUS PLATFORM permissions.
 */
export type PlatformPermission =
  (typeof PLATFORM_PERMISSIONS)[keyof typeof PLATFORM_PERMISSIONS];

/**
 * Combined union type of every permission in FOCUS.
 */
export type FocusPermission =
  | SchoolPermission
  | WorkPermission
  | PlatformPermission;

/**
 * Metadata describing an atomic permission capability.
 */
export interface PermissionDefinition<
  TPermission extends FocusPermission = FocusPermission,
  TDomain extends AccessDomain = AccessDomain,
> {
  /** Unique permission identifier (`<domain>:<resource>:<action>`). */
  readonly id: TPermission;
  /** Domain to which this permission strictly belongs. */
  readonly domain: TDomain;
  /** Resource area targeted by the capability. */
  readonly resource: string;
  /** Operation permitted on the resource. */
  readonly action: 'view' | 'manage' | 'support' | 'audit';
  /** Clear description of what the capability authorizes structurally. */
  readonly description: string;
}

/**
 * Registry of all FOCUS SCHOOL permissions.
 */
export const SCHOOL_PERMISSION_DEFINITIONS: Record<
  SchoolPermission,
  PermissionDefinition<SchoolPermission, typeof ACCESS_DOMAINS.SCHOOL>
> = {
  [SCHOOL_PERMISSIONS.DASHBOARD_VIEW]: {
    id: SCHOOL_PERMISSIONS.DASHBOARD_VIEW,
    domain: ACCESS_DOMAINS.SCHOOL,
    resource: 'dashboard',
    action: 'view',
    description: 'Access the school dashboard shell overview.',
  },
  [SCHOOL_PERMISSIONS.CLASSROOMS_VIEW]: {
    id: SCHOOL_PERMISSIONS.CLASSROOMS_VIEW,
    domain: ACCESS_DOMAINS.SCHOOL,
    resource: 'classrooms',
    action: 'view',
    description: 'View classrooms and cohorts within the assigned school.',
  },
  [SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE]: {
    id: SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE,
    domain: ACCESS_DOMAINS.SCHOOL,
    resource: 'classrooms',
    action: 'manage',
    description: 'Create or organize classrooms and cohorts within the assigned school.',
  },
  [SCHOOL_PERMISSIONS.WELLBEING_VIEW]: {
    id: SCHOOL_PERMISSIONS.WELLBEING_VIEW,
    domain: ACCESS_DOMAINS.SCHOOL,
    resource: 'wellbeing',
    action: 'view',
    description: 'View student wellbeing views within the assigned school.',
  },
  [SCHOOL_PERMISSIONS.WELLBEING_SUPPORT]: {
    id: SCHOOL_PERMISSIONS.WELLBEING_SUPPORT,
    domain: ACCESS_DOMAINS.SCHOOL,
    resource: 'wellbeing',
    action: 'support',
    description: 'Access specialist student wellbeing and guidance areas in the school.',
  },
  [SCHOOL_PERMISSIONS.REWARDS_VIEW]: {
    id: SCHOOL_PERMISSIONS.REWARDS_VIEW,
    domain: ACCESS_DOMAINS.SCHOOL,
    resource: 'rewards',
    action: 'view',
    description: 'View school rewards catalog areas.',
  },
  [SCHOOL_PERMISSIONS.REWARDS_MANAGE]: {
    id: SCHOOL_PERMISSIONS.REWARDS_MANAGE,
    domain: ACCESS_DOMAINS.SCHOOL,
    resource: 'rewards',
    action: 'manage',
    description: 'Administer school rewards configuration areas.',
  },
  [SCHOOL_PERMISSIONS.REPORTS_VIEW]: {
    id: SCHOOL_PERMISSIONS.REPORTS_VIEW,
    domain: ACCESS_DOMAINS.SCHOOL,
    resource: 'reports',
    action: 'view',
    description: 'View academic and institutional report areas.',
  },
  [SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE]: {
    id: SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE,
    domain: ACCESS_DOMAINS.SCHOOL,
    resource: 'organization',
    action: 'manage',
    description: 'Manage school organization configuration.',
  },
};

/**
 * Registry of all FOCUS WORK permissions.
 */
export const WORK_PERMISSION_DEFINITIONS: Record<
  WorkPermission,
  PermissionDefinition<WorkPermission, typeof ACCESS_DOMAINS.WORK>
> = {
  [WORK_PERMISSIONS.DASHBOARD_VIEW]: {
    id: WORK_PERMISSIONS.DASHBOARD_VIEW,
    domain: ACCESS_DOMAINS.WORK,
    resource: 'dashboard',
    action: 'view',
    description: 'Access the workplace dashboard shell overview.',
  },
  [WORK_PERMISSIONS.TEAMS_VIEW]: {
    id: WORK_PERMISSIONS.TEAMS_VIEW,
    domain: ACCESS_DOMAINS.WORK,
    resource: 'teams',
    action: 'view',
    description: 'View teams and departments within the assigned company.',
  },
  [WORK_PERMISSIONS.TEAMS_MANAGE]: {
    id: WORK_PERMISSIONS.TEAMS_MANAGE,
    domain: ACCESS_DOMAINS.WORK,
    resource: 'teams',
    action: 'manage',
    description: 'Organize teams and departments within the assigned company.',
  },
  [WORK_PERMISSIONS.WELLBEING_VIEW]: {
    id: WORK_PERMISSIONS.WELLBEING_VIEW,
    domain: ACCESS_DOMAINS.WORK,
    resource: 'wellbeing',
    action: 'view',
    description: 'View workplace wellbeing areas within the assigned company.',
  },
  [WORK_PERMISSIONS.REWARDS_VIEW]: {
    id: WORK_PERMISSIONS.REWARDS_VIEW,
    domain: ACCESS_DOMAINS.WORK,
    resource: 'rewards',
    action: 'view',
    description: 'View workplace rewards and perks catalog areas.',
  },
  [WORK_PERMISSIONS.REWARDS_MANAGE]: {
    id: WORK_PERMISSIONS.REWARDS_MANAGE,
    domain: ACCESS_DOMAINS.WORK,
    resource: 'rewards',
    action: 'manage',
    description: 'Administer workplace rewards program areas.',
  },
  [WORK_PERMISSIONS.INSIGHTS_VIEW]: {
    id: WORK_PERMISSIONS.INSIGHTS_VIEW,
    domain: ACCESS_DOMAINS.WORK,
    resource: 'insights',
    action: 'view',
    description: 'View organization insights and reporting areas.',
  },
  [WORK_PERMISSIONS.ORGANIZATION_MANAGE]: {
    id: WORK_PERMISSIONS.ORGANIZATION_MANAGE,
    domain: ACCESS_DOMAINS.WORK,
    resource: 'organization',
    action: 'manage',
    description: 'Manage company organization configuration.',
  },
};

/**
 * Registry of all FOCUS PLATFORM permissions.
 */
export const PLATFORM_PERMISSION_DEFINITIONS: Record<
  PlatformPermission,
  PermissionDefinition<PlatformPermission, typeof ACCESS_DOMAINS.PLATFORM>
> = {
  [PLATFORM_PERMISSIONS.OVERVIEW_VIEW]: {
    id: PLATFORM_PERMISSIONS.OVERVIEW_VIEW,
    domain: ACCESS_DOMAINS.PLATFORM,
    resource: 'overview',
    action: 'view',
    description: 'View global platform governance overview.',
  },
  [PLATFORM_PERMISSIONS.PARTNERS_VIEW]: {
    id: PLATFORM_PERMISSIONS.PARTNERS_VIEW,
    domain: ACCESS_DOMAINS.PLATFORM,
    resource: 'partners',
    action: 'view',
    description: 'View partner accounts and operator assignments.',
  },
  [PLATFORM_PERMISSIONS.PARTNERS_MANAGE]: {
    id: PLATFORM_PERMISSIONS.PARTNERS_MANAGE,
    domain: ACCESS_DOMAINS.PLATFORM,
    resource: 'partners',
    action: 'manage',
    description: 'Manage partner configurations and operator access.',
  },
  [PLATFORM_PERMISSIONS.ORGANIZATIONS_VIEW]: {
    id: PLATFORM_PERMISSIONS.ORGANIZATIONS_VIEW,
    domain: ACCESS_DOMAINS.PLATFORM,
    resource: 'organizations',
    action: 'view',
    description: 'View registered school and company tenant metadata.',
  },
  [PLATFORM_PERMISSIONS.ORGANIZATIONS_MANAGE]: {
    id: PLATFORM_PERMISSIONS.ORGANIZATIONS_MANAGE,
    domain: ACCESS_DOMAINS.PLATFORM,
    resource: 'organizations',
    action: 'manage',
    description: 'Provision or configure tenant organization records.',
  },
  [PLATFORM_PERMISSIONS.ROLES_AUDIT]: {
    id: PLATFORM_PERMISSIONS.ROLES_AUDIT,
    domain: ACCESS_DOMAINS.PLATFORM,
    resource: 'roles',
    action: 'audit',
    description: 'Inspect platform role and permission configuration.',
  },
};

/**
 * Combined registry of all permissions defined in FOCUS.
 */
export const PERMISSION_REGISTRY: Record<FocusPermission, PermissionDefinition> = {
  ...SCHOOL_PERMISSION_DEFINITIONS,
  ...WORK_PERMISSION_DEFINITIONS,
  ...PLATFORM_PERMISSION_DEFINITIONS,
};

/**
 * Type guard checking whether a permission belongs to FOCUS SCHOOL.
 */
export function isSchoolPermission(
  permission: FocusPermission
): permission is SchoolPermission {
  return permission in SCHOOL_PERMISSION_DEFINITIONS;
}

/**
 * Type guard checking whether a permission belongs to FOCUS WORK.
 */
export function isWorkPermission(
  permission: FocusPermission
): permission is WorkPermission {
  return permission in WORK_PERMISSION_DEFINITIONS;
}

/**
 * Type guard checking whether a permission belongs to FOCUS PLATFORM.
 */
export function isPlatformPermission(
  permission: FocusPermission
): permission is PlatformPermission {
  return permission in PLATFORM_PERMISSION_DEFINITIONS;
}

/**
 * Returns the canonical domain for a given permission.
 */
export function getPermissionDomain(permission: FocusPermission): AccessDomain {
  return PERMISSION_REGISTRY[permission].domain;
}
