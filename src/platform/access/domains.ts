/**
 * @fileoverview Domain and scope definitions for the FOCUS access control architecture.
 *
 * FOCUS strictly separates three access domains:
 * - `school`: Educational institutions (FOCUS SCHOOL)
 * - `work`: Organizations and workplaces (FOCUS WORK)
 * - `platform`: Global platform & partner operations (FOCUS PLATFORM)
 *
 * Permissions and role assignments are evaluated strictly within their declared
 * domain and organization scope so tenant boundaries cannot be crossed implicitly.
 */

/**
 * Canonical domain identifiers within the FOCUS platform.
 */
export const ACCESS_DOMAINS = {
  SCHOOL: 'school',
  WORK: 'work',
  PLATFORM: 'platform',
} as const;

/**
 * Union type of all supported access domains.
 */
export type AccessDomain = (typeof ACCESS_DOMAINS)[keyof typeof ACCESS_DOMAINS];

/**
 * Scope context for evaluating permissions within a specific SCHOOL organization.
 */
export interface SchoolScopeContext {
  readonly domain: typeof ACCESS_DOMAINS.SCHOOL;
  /** Unique identifier of the target school organization. */
  readonly organizationId: string;
}

/**
 * Scope context for evaluating permissions within a specific WORK organization.
 */
export interface WorkScopeContext {
  readonly domain: typeof ACCESS_DOMAINS.WORK;
  /** Unique identifier of the target company/workplace organization. */
  readonly organizationId: string;
}

/**
 * Scope context for evaluating permissions within the global PLATFORM domain.
 */
export interface PlatformScopeContext {
  readonly domain: typeof ACCESS_DOMAINS.PLATFORM;
  /**
   * Optional partner identifier when evaluating partner-scoped operations
   * (e.g., Partner Admin or Partner Operator).
   */
  readonly partnerId?: string;
}

/**
 * Discriminated union of all valid evaluation scope contexts.
 */
export type AccessScopeContext =
  | SchoolScopeContext
  | WorkScopeContext
  | PlatformScopeContext;
