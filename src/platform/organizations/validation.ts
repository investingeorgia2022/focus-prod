/**
 * @fileoverview Pure validation functions for FOCUS organization entities and fields.
 *
 * Ensures structural integrity of organization ID, type, name, ISO country code,
 * status, settings, and creation timestamp without relying on a database or
 * inventing product-specific business rules.
 */

import { ACCESS_DOMAINS, AccessDomain, AccessScopeContext } from '../access/domains';
import { SUPPORTED_LOCALES } from '../../i18n/locales';
import { LocaleCode } from '../../i18n/types';
import {
  FocusOrganization,
  ORGANIZATION_STATUSES,
  ORGANIZATION_TYPES,
  OrganizationStatus,
  OrganizationType,
} from './types';

const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export interface OrganizationValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

/**
 * Checks whether a value is a recognized `OrganizationType`.
 */
export function isValidOrganizationType(
  value: unknown
): value is OrganizationType {
  return (
    typeof value === 'string' &&
    Object.values(ORGANIZATION_TYPES).includes(value as OrganizationType)
  );
}

/**
 * Checks whether a value is a recognized `OrganizationStatus`.
 */
export function isValidOrganizationStatus(
  value: unknown
): value is OrganizationStatus {
  return (
    typeof value === 'string' &&
    Object.values(ORGANIZATION_STATUSES).includes(value as OrganizationStatus)
  );
}

/**
 * Validates that a country code conforms to uppercase ISO 3166-1 alpha-2 (`XX`).
 */
export function isValidCountryCode(value: unknown): value is string {
  return typeof value === 'string' && COUNTRY_CODE_PATTERN.test(value);
}

/**
 * Validates that a timestamp string is a valid ISO 8601 date-time with timezone.
 */
export function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_TIMESTAMP_PATTERN.test(value)) {
    return false;
  }
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed);
}

function isSupportedLocale(locale: unknown): locale is LocaleCode {
  return typeof locale === 'string' && locale in SUPPORTED_LOCALES;
}

/**
 * Maps an `OrganizationType` to its strictly corresponding `AccessDomain`:
 * - `'school'` -> `'school'`
 * - `'company'` -> `'work'`
 * - `'platform'` -> `'platform'`
 */
export function getOrganizationAccessDomain(
  type: OrganizationType
): AccessDomain {
  switch (type) {
    case ORGANIZATION_TYPES.SCHOOL:
      return ACCESS_DOMAINS.SCHOOL;
    case ORGANIZATION_TYPES.COMPANY:
      return ACCESS_DOMAINS.WORK;
    case ORGANIZATION_TYPES.PLATFORM:
      return ACCESS_DOMAINS.PLATFORM;
  }
}

/**
 * Converts a validated `FocusOrganization` into an `AccessScopeContext`
 * compatible with the `src/platform/access` permission evaluator.
 */
export function toAccessScopeContext(
  organization: FocusOrganization
): AccessScopeContext {
  switch (organization.type) {
    case ORGANIZATION_TYPES.SCHOOL:
      return {
        domain: ACCESS_DOMAINS.SCHOOL,
        organizationId: organization.id,
      };
    case ORGANIZATION_TYPES.COMPANY:
      return {
        domain: ACCESS_DOMAINS.WORK,
        organizationId: organization.id,
      };
    case ORGANIZATION_TYPES.PLATFORM:
      return {
        domain: ACCESS_DOMAINS.PLATFORM,
      };
  }
}

/**
 * Validates all required fields of an organization model.
 */
export function validateOrganization(
  organization: Partial<FocusOrganization>
): OrganizationValidationResult {
  const errors: string[] = [];

  if (!organization.id || organization.id.trim() === '') {
    errors.push('Organization id must be a non-empty string.');
  }

  if (!isValidOrganizationType(organization.type)) {
    errors.push(
      `Invalid organization type: "${String(organization.type)}". Expected "school", "company", or "platform".`
    );
  }

  if (!organization.name || organization.name.trim() === '') {
    errors.push('Organization name must be a non-empty string.');
  }

  if (!isValidCountryCode(organization.countryCode)) {
    errors.push(
      `Invalid countryCode "${String(organization.countryCode)}". Must be uppercase ISO 3166-1 alpha-2 (e.g., "IL", "GE", "US").`
    );
  }

  if (!isValidOrganizationStatus(organization.status)) {
    errors.push(
      `Invalid organization status: "${String(organization.status)}".`
    );
  }

  if (!isValidIsoTimestamp(organization.createdAt)) {
    errors.push(
      `Invalid createdAt timestamp "${String(organization.createdAt)}". Expected ISO 8601 format with timezone.`
    );
  }

  if (!organization.settings) {
    errors.push('Organization settings object is required.');
  } else {
    if (!isSupportedLocale(organization.settings.defaultLocale)) {
      errors.push(
        `Invalid defaultLocale "${String(organization.settings.defaultLocale)}".`
      );
    }

    if (
      !Array.isArray(organization.settings.supportedLocales) ||
      organization.settings.supportedLocales.length === 0
    ) {
      errors.push('Organization settings.supportedLocales must be a non-empty array.');
    } else {
      for (const loc of organization.settings.supportedLocales) {
        if (!isSupportedLocale(loc)) {
          errors.push(`Unsupported locale "${String(loc)}" in settings.supportedLocales.`);
        }
      }
      if (
        isSupportedLocale(organization.settings.defaultLocale) &&
        !organization.settings.supportedLocales.includes(
          organization.settings.defaultLocale
        )
      ) {
        errors.push(
          'Organization settings.defaultLocale must be included in settings.supportedLocales.'
        );
      }
    }

    if (
      !organization.settings.timezone ||
      organization.settings.timezone.trim() === ''
    ) {
      errors.push('Organization settings.timezone must be a non-empty string.');
    }

    if (typeof organization.settings.rtlEnabled !== 'boolean') {
      errors.push('Organization settings.rtlEnabled must be a boolean.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
