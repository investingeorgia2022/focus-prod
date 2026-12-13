/**
 * @fileoverview Backend integration contracts (interfaces only) for multi-organization persistence.
 *
 * No database, HTTP client, or mock store is implemented here. Future backend
 * adapters must implement these contracts while enforcing verified caller
 * authorization, strict tenant scoping, and RBAC checks on every operation.
 */

import {
  AccessScopeContext,
  PlatformScopeContext,
  SchoolScopeContext,
  WorkScopeContext,
} from '../access/domains';
import {
  FocusOrganization,
  OrganizationScopedResource,
  OrganizationSettings,
  OrganizationStatus,
  OrganizationType,
} from './types';

/**
 * Mandatory server-verified caller authorization context passed into every
 * sensitive repository or backend service call. `callerUserId` MUST originate
 * from a verified authentication token, never from an untrusted client payload.
 */
export interface AuthenticatedCallerContext<
  TScope extends AccessScopeContext = AccessScopeContext,
> {
  readonly callerUserId: string;
  readonly scope: TScope;
  readonly allowMultipleRoles?: boolean;
}

export type SchoolCallerContext = AuthenticatedCallerContext<SchoolScopeContext>;
export type WorkCallerContext = AuthenticatedCallerContext<WorkScopeContext>;
export type PlatformCallerContext = AuthenticatedCallerContext<PlatformScopeContext>;

/**
 * Input payload contract for provisioning a future organization record.
 */
export interface OrganizationCreateInput<
  TType extends OrganizationType = OrganizationType,
> {
  readonly type: TType;
  readonly name: string;
  readonly countryCode: string;
  readonly settings: OrganizationSettings;
  readonly partnerId?: string;
}

/**
 * Input payload contract for updating an existing organization record.
 */
export interface OrganizationUpdateInput {
  readonly name?: string;
  readonly countryCode?: string;
  readonly status?: OrganizationStatus;
  readonly settings?: Partial<OrganizationSettings>;
}

/**
 * Filter criteria for future platform-level organization queries.
 */
export interface OrganizationQueryFilter {
  readonly type?: OrganizationType;
  readonly status?: OrganizationStatus;
  readonly countryCode?: string;
  readonly partnerId?: string;
}

/**
 * Standardized async envelope for future backend integration adapters.
 */
export interface BackendDataResult<TData> {
  readonly ok: boolean;
  readonly data?: TData;
  readonly error?: {
    readonly code: string;
    readonly message: string;
  };
}

/**
 * Repository interface for managing `FocusOrganization` records in a future backend.
 * Every operation requires an explicit verified caller authorization context;
 * platform callers never bypass RBAC or partner-scope checks.
 */
export interface OrganizationRepository {
  /**
   * Reads a single organization record.
   * Server MUST verify either `caller.scope.organizationId === organizationId`
   * with active membership, OR authorized `PlatformCallerContext` (scoped to `partnerId` if applicable).
   */
  findById(
    caller: AuthenticatedCallerContext,
    organizationId: string
  ): Promise<BackendDataResult<FocusOrganization | null>>;

  /**
   * Lists organizations matching `filter`. Restricted strictly to verified
   * `PlatformCallerContext` (and partner-scoped when `caller.scope.partnerId` is set).
   */
  listByFilter(
    caller: PlatformCallerContext,
    filter: OrganizationQueryFilter
  ): Promise<BackendDataResult<readonly FocusOrganization[]>>;

  /**
   * Provisions a new organization. Restricted to verified `PlatformCallerContext`
   * with `platform:organizations:manage` (and partner scope validation when applicable).
   */
  create<TType extends OrganizationType>(
    caller: PlatformCallerContext,
    input: OrganizationCreateInput<TType>
  ): Promise<BackendDataResult<FocusOrganization>>;

  /**
   * Updates permitted settings on an organization.
   * Server MUST verify `school:organization:manage` / `work:organization:manage`
   * within matching `organizationId`, or authorized `PlatformCallerContext`
   * without bypassing tenant/partner RBAC or mutating immutable `type`/`domain`.
   */
  update(
    caller: AuthenticatedCallerContext,
    organizationId: string,
    input: OrganizationUpdateInput
  ): Promise<BackendDataResult<FocusOrganization>>;
}

/**
 * Required gateway contract for reading and writing tenant-scoped domain records.
 * Every operation requires an explicit `AuthenticatedCallerContext` so queries and
 * mutations enforce verified caller identity, RBAC, and organization isolation.
 */
export interface TenantDataGateway<
  TRecord extends OrganizationScopedResource = OrganizationScopedResource,
> {
  listScopedRecords(
    caller: AuthenticatedCallerContext
  ): Promise<BackendDataResult<readonly TRecord[]>>;
  getScopedRecordById(
    caller: AuthenticatedCallerContext,
    recordId: string
  ): Promise<BackendDataResult<TRecord | null>>;
}
