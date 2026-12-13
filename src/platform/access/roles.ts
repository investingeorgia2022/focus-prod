/**
 * @fileoverview Centralized, strongly typed role definitions for FOCUS.
 *
 * Roles are strictly partitioned across three disjoint namespaces:
 * - `SCHOOL_ROLES`: Student, Parent, Teacher, School Admin, Psychologist, Social Worker
 * - `WORK_ROLES`: Employee, Manager, Company Admin
 * - `PLATFORM_ROLES`: Partner Admin, Partner Operator, Platform Admin
 *
 * Note: Roles identify *who* an actor is within a scope; permissions are defined
 * separately in `./permissions.ts` and linked explicitly in `./rolePermissions.ts`.
 */

import { ACCESS_DOMAINS, AccessDomain } from './domains';

/**
 * Role identifiers exclusive to the FOCUS SCHOOL product line.
 */
export const SCHOOL_ROLES = {
  STUDENT: 'school:student',
  PARENT: 'school:parent',
  TEACHER: 'school:teacher',
  SCHOOL_ADMIN: 'school:admin',
  PSYCHOLOGIST: 'school:psychologist',
  SOCIAL_WORKER: 'school:social_worker',
} as const;

/**
 * Union type of all valid FOCUS SCHOOL roles.
 */
export type SchoolRole = (typeof SCHOOL_ROLES)[keyof typeof SCHOOL_ROLES];

/**
 * Role identifiers exclusive to the FOCUS WORK product line.
 */
export const WORK_ROLES = {
  EMPLOYEE: 'work:employee',
  MANAGER: 'work:manager',
  COMPANY_ADMIN: 'work:admin',
} as const;

/**
 * Union type of all valid FOCUS WORK roles.
 */
export type WorkRole = (typeof WORK_ROLES)[keyof typeof WORK_ROLES];

/**
 * Role identifiers exclusive to FOCUS PLATFORM administration and partner operations.
 */
export const PLATFORM_ROLES = {
  PARTNER_ADMIN: 'platform:partner_admin',
  PARTNER_OPERATOR: 'platform:partner_operator',
  PLATFORM_ADMIN: 'platform:admin',
} as const;

/**
 * Union type of all valid FOCUS PLATFORM roles.
 */
export type PlatformRole = (typeof PLATFORM_ROLES)[keyof typeof PLATFORM_ROLES];

/**
 * Combined union type of every role recognized across FOCUS.
 */
export type FocusRole = SchoolRole | WorkRole | PlatformRole;

/**
 * Structural metadata describing a role without embedding permission lists.
 */
export interface RoleDefinition<
  TRole extends FocusRole = FocusRole,
  TDomain extends AccessDomain = AccessDomain,
> {
  /** Unique, namespaced role identifier. */
  readonly id: TRole;
  /** Access domain to which this role strictly belongs. */
  readonly domain: TDomain;
  /** Human-readable display name. */
  readonly label: string;
  /** Concise summary of the role's structural scope. */
  readonly description: string;
  /** Whether assignments for this role must bind to a specific organizationId. */
  readonly requiresOrganizationScope: boolean;
}

/**
 * Authoritative registry of all SCHOOL role definitions.
 */
export const SCHOOL_ROLE_DEFINITIONS: Record<
  SchoolRole,
  RoleDefinition<SchoolRole, typeof ACCESS_DOMAINS.SCHOOL>
> = {
  [SCHOOL_ROLES.STUDENT]: {
    id: SCHOOL_ROLES.STUDENT,
    domain: ACCESS_DOMAINS.SCHOOL,
    label: 'Student',
    description: 'Learner role within a specific school organization.',
    requiresOrganizationScope: true,
  },
  [SCHOOL_ROLES.PARENT]: {
    id: SCHOOL_ROLES.PARENT,
    domain: ACCESS_DOMAINS.SCHOOL,
    label: 'Parent',
    description: 'Guardian role associated with a specific school organization.',
    requiresOrganizationScope: true,
  },
  [SCHOOL_ROLES.TEACHER]: {
    id: SCHOOL_ROLES.TEACHER,
    domain: ACCESS_DOMAINS.SCHOOL,
    label: 'Teacher',
    description: 'Educator role responsible for classrooms within a school.',
    requiresOrganizationScope: true,
  },
  [SCHOOL_ROLES.SCHOOL_ADMIN]: {
    id: SCHOOL_ROLES.SCHOOL_ADMIN,
    domain: ACCESS_DOMAINS.SCHOOL,
    label: 'School Admin',
    description: 'Administrative role overseeing a single school organization.',
    requiresOrganizationScope: true,
  },
  [SCHOOL_ROLES.PSYCHOLOGIST]: {
    id: SCHOOL_ROLES.PSYCHOLOGIST,
    domain: ACCESS_DOMAINS.SCHOOL,
    label: 'Psychologist',
    description: 'School wellbeing specialist role scoped to a school organization.',
    requiresOrganizationScope: true,
  },
  [SCHOOL_ROLES.SOCIAL_WORKER]: {
    id: SCHOOL_ROLES.SOCIAL_WORKER,
    domain: ACCESS_DOMAINS.SCHOOL,
    label: 'Social Worker',
    description: 'Student support specialist role scoped to a school organization.',
    requiresOrganizationScope: true,
  },
};

/**
 * Authoritative registry of all WORK role definitions.
 */
export const WORK_ROLE_DEFINITIONS: Record<
  WorkRole,
  RoleDefinition<WorkRole, typeof ACCESS_DOMAINS.WORK>
> = {
  [WORK_ROLES.EMPLOYEE]: {
    id: WORK_ROLES.EMPLOYEE,
    domain: ACCESS_DOMAINS.WORK,
    label: 'Employee',
    description: 'Standard member role within a workplace organization.',
    requiresOrganizationScope: true,
  },
  [WORK_ROLES.MANAGER]: {
    id: WORK_ROLES.MANAGER,
    domain: ACCESS_DOMAINS.WORK,
    label: 'Manager',
    description: 'Team leadership role scoped to a workplace organization.',
    requiresOrganizationScope: true,
  },
  [WORK_ROLES.COMPANY_ADMIN]: {
    id: WORK_ROLES.COMPANY_ADMIN,
    domain: ACCESS_DOMAINS.WORK,
    label: 'Company Admin',
    description: 'Administrative role overseeing a single workplace organization.',
    requiresOrganizationScope: true,
  },
};

/**
 * Authoritative registry of all PLATFORM role definitions.
 */
export const PLATFORM_ROLE_DEFINITIONS: Record<
  PlatformRole,
  RoleDefinition<PlatformRole, typeof ACCESS_DOMAINS.PLATFORM>
> = {
  [PLATFORM_ROLES.PARTNER_ADMIN]: {
    id: PLATFORM_ROLES.PARTNER_ADMIN,
    domain: ACCESS_DOMAINS.PLATFORM,
    label: 'Partner Admin',
    description: 'Administrative role for managing partner-level operations.',
    requiresOrganizationScope: false,
  },
  [PLATFORM_ROLES.PARTNER_OPERATOR]: {
    id: PLATFORM_ROLES.PARTNER_OPERATOR,
    domain: ACCESS_DOMAINS.PLATFORM,
    label: 'Partner Operator',
    description: 'Operational role supporting partner-managed onboarding and oversight.',
    requiresOrganizationScope: false,
  },
  [PLATFORM_ROLES.PLATFORM_ADMIN]: {
    id: PLATFORM_ROLES.PLATFORM_ADMIN,
    domain: ACCESS_DOMAINS.PLATFORM,
    label: 'Platform Admin',
    description: 'Global platform governance role restricted to platform-level controls.',
    requiresOrganizationScope: false,
  },
};

/**
 * Combined immutable registry of every role across SCHOOL, WORK, and PLATFORM.
 */
export const ROLE_REGISTRY: Record<FocusRole, RoleDefinition> = {
  ...SCHOOL_ROLE_DEFINITIONS,
  ...WORK_ROLE_DEFINITIONS,
  ...PLATFORM_ROLE_DEFINITIONS,
};

/**
 * Type guard checking whether a role belongs strictly to FOCUS SCHOOL.
 */
export function isSchoolRole(role: FocusRole): role is SchoolRole {
  return role in SCHOOL_ROLE_DEFINITIONS;
}

/**
 * Type guard checking whether a role belongs strictly to FOCUS WORK.
 */
export function isWorkRole(role: FocusRole): role is WorkRole {
  return role in WORK_ROLE_DEFINITIONS;
}

/**
 * Type guard checking whether a role belongs strictly to FOCUS PLATFORM.
 */
export function isPlatformRole(role: FocusRole): role is PlatformRole {
  return role in PLATFORM_ROLE_DEFINITIONS;
}

/**
 * Returns the canonical access domain associated with a given role.
 */
export function getRoleDomain(role: FocusRole): AccessDomain {
  return ROLE_REGISTRY[role].domain;
}
