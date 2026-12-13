/**
 * @fileoverview Public barrel export for the FOCUS multi-organization architecture.
 */

export {
  ORGANIZATION_TYPES,
  ORGANIZATION_STATUSES,
  type OrganizationType,
  type OrganizationStatus,
  type OrganizationSettings,
  type BaseOrganization,
  type SchoolOrganization,
  type CompanyOrganization,
  type PlatformOrganization,
  type FocusOrganization,
  type OrganizationScopedResource,
  type OrganizationAccessDecision,
} from './types';

export {
  isValidOrganizationType,
  isValidOrganizationStatus,
  isValidCountryCode,
  isValidIsoTimestamp,
  getOrganizationAccessDomain,
  toAccessScopeContext,
  validateOrganization,
  type OrganizationValidationResult,
} from './validation';

export {
  canOrganizationAccessResource,
  assertOrganizationAccess,
  assertSameOrganizationScope,
} from './isolation';

export {
  type AuthenticatedCallerContext,
  type SchoolCallerContext,
  type WorkCallerContext,
  type PlatformCallerContext,
  type OrganizationCreateInput,
  type OrganizationUpdateInput,
  type OrganizationQueryFilter,
  type BackendDataResult,
  type OrganizationRepository,
  type TenantDataGateway,
} from './contracts';
