/**
 * @fileoverview Shared multi-organization and tenant data isolation models for FOCUS.
 *
 * Supports three organization types:
 * - `school`: Educational institutions operating within FOCUS SCHOOL
 * - `company`: Businesses/organizations operating within FOCUS WORK
 * - `platform`: Platform-level administration entities
 *
 * No real database or mock organizations are created here; this module defines
 * strongly typed contracts for future backend persistence and tenant enforcement.
 */

import { AccessDomain } from '../access/domains';
import { LocaleCode } from '../../i18n/types';

/**
 * Canonical organization types across the FOCUS platform.
 */
export const ORGANIZATION_TYPES = {
  SCHOOL: 'school',
  COMPANY: 'company',
  PLATFORM: 'platform',
} as const;

/**
 * Union type of supported organization types.
 */
export type OrganizationType =
  (typeof ORGANIZATION_TYPES)[keyof typeof ORGANIZATION_TYPES];

/**
 * Lifecycle status of an organization record.
 */
export const ORGANIZATION_STATUSES = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  PENDING: 'pending',
  ARCHIVED: 'archived',
} as const;

/**
 * Union type of supported organization lifecycle statuses.
 */
export type OrganizationStatus =
  (typeof ORGANIZATION_STATUSES)[keyof typeof ORGANIZATION_STATUSES];

/**
 * Structural configuration settings shared by all FOCUS organizations.
 * Intentionally excludes billing, subscriptions, FocusCoins, or unrequested
 * business rules.
 */
export interface OrganizationSettings {
  /** Primary default language configured for the organization. */
  readonly defaultLocale: LocaleCode;
  /** Languages enabled for members of this organization. */
  readonly supportedLocales: readonly LocaleCode[];
  /** IANA timezone identifier (e.g., `'Asia/Jerusalem'`, `'Asia/Tbilisi'`, `'UTC'`). */
  readonly timezone: string;
  /** Whether right-to-left layout support (e.g., Hebrew) is enabled for this tenant. */
  readonly rtlEnabled: boolean;
}

/**
 * Base multi-organization model shared by Schools, Companies, and Platform Administration.
 */
export interface BaseOrganization<
  TType extends OrganizationType = OrganizationType,
> {
  /** Globally unique organization identifier. */
  readonly id: string;
  /** Discriminator identifying whether the tenant is a school, company, or platform admin unit. */
  readonly type: TType;
  /** Human-readable organization display name. */
  readonly name: string;
  /** Uppercase ISO 3166-1 alpha-2 country code (e.g., `'IL'`, `'GE'`, `'US'`). */
  readonly countryCode: string;
  /** Current lifecycle status of the organization. */
  readonly status: OrganizationStatus;
  /** Organization-level configuration settings. */
  readonly settings: OrganizationSettings;
  /** ISO 8601 UTC creation timestamp. */
  readonly createdAt: string;
}

/**
 * Strongly typed organization record for FOCUS SCHOOL tenants.
 */
export type SchoolOrganization = BaseOrganization<
  typeof ORGANIZATION_TYPES.SCHOOL
>;

/**
 * Strongly typed organization record for FOCUS WORK tenants.
 */
export type CompanyOrganization = BaseOrganization<
  typeof ORGANIZATION_TYPES.COMPANY
>;

/**
 * Strongly typed organization record for FOCUS PLATFORM administration.
 */
export type PlatformOrganization = BaseOrganization<
  typeof ORGANIZATION_TYPES.PLATFORM
>;

/**
 * Discriminated union of all valid FOCUS organization entities.
 */
export type FocusOrganization =
  | SchoolOrganization
  | CompanyOrganization
  | PlatformOrganization;

/**
 * Marker interface for any tenant-owned record or resource in FOCUS.
 * Every organization-scoped data entity must carry both `organizationId` and
 * `organizationType` alongside its `domain` so cross-tenant and cross-product
 * boundaries remain verifiable.
 */
export interface OrganizationScopedResource<
  TOrgType extends OrganizationType = OrganizationType,
  TDomain extends AccessDomain = AccessDomain,
> {
  /** Owning organization's unique ID. */
  readonly organizationId: string;
  /** Owning organization's type (`school`, `company`, or `platform`). */
  readonly organizationType: TOrgType;
  /** Access domain to which the resource belongs (`school`, `work`, or `platform`). */
  readonly domain: TDomain;
}

/**
 * Outcome of an organization-scoped data access evaluation.
 */
export interface OrganizationAccessDecision {
  readonly allowed: boolean;
  readonly reason: string;
}
