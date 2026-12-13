/**
 * @fileoverview Strict organization-scoped data access isolation rules.
 *
 * Enforces core multi-tenant invariants:
 * 1. A school can NEVER access another school's data.
 * 2. A company can NEVER access another company's data.
 * 3. SCHOOL and WORK data remain strictly separated at all times.
 * 4. Platform-level administration operates in the `platform` domain and does not
 *    implicitly access tenant school/company records.
 */

import {
  FocusOrganization,
  ORGANIZATION_STATUSES,
  ORGANIZATION_TYPES,
  OrganizationAccessDecision,
  OrganizationScopedResource,
  OrganizationType,
} from './types';
import { getOrganizationAccessDomain, validateOrganization } from './validation';

/**
 * Evaluates whether `actorOrganization` is structurally permitted to access
 * `targetResource` under strict tenant and domain isolation rules.
 */
export function canOrganizationAccessResource(
  actorOrganization: FocusOrganization,
  targetResource: OrganizationScopedResource
): OrganizationAccessDecision {
  const validation = validateOrganization(actorOrganization);
  if (!validation.valid) {
    return {
      allowed: false,
      reason: `Actor organization failed validation: ${validation.errors[0]}`,
    };
  }

  if (actorOrganization.status !== ORGANIZATION_STATUSES.ACTIVE) {
    return {
      allowed: false,
      reason: `Organization "${actorOrganization.id}" is "${actorOrganization.status}" and cannot access scoped data.`,
    };
  }

  const expectedDomain = getOrganizationAccessDomain(actorOrganization.type);

  // Enforce strict SCHOOL vs WORK vs PLATFORM domain separation
  if (
    actorOrganization.type !== targetResource.organizationType ||
    expectedDomain !== targetResource.domain
  ) {
    return {
      allowed: false,
      reason: `Cross-domain access denied: "${actorOrganization.type}" organization cannot access "${targetResource.organizationType}" (${targetResource.domain}) data.`,
    };
  }

  // Enforce strict tenant isolation within the same organization type
  if (
    (actorOrganization.type === ORGANIZATION_TYPES.SCHOOL ||
      actorOrganization.type === ORGANIZATION_TYPES.COMPANY) &&
    actorOrganization.id !== targetResource.organizationId
  ) {
    return {
      allowed: false,
      reason: `Cross-tenant isolation: ${actorOrganization.type} "${actorOrganization.id}" cannot access data owned by "${targetResource.organizationId}".`,
    };
  }

  // Platform resources must still match their declared organizationId if scoped
  if (
    actorOrganization.type === ORGANIZATION_TYPES.PLATFORM &&
    targetResource.organizationId !== actorOrganization.id
  ) {
    return {
      allowed: false,
      reason: `Platform scope mismatch: "${actorOrganization.id}" cannot access platform resource owned by "${targetResource.organizationId}".`,
    };
  }

  return {
    allowed: true,
    reason: `Access permitted within isolated ${actorOrganization.type} scope "${actorOrganization.id}".`,
  };
}

/**
 * Throws an Error if `actorOrganization` is not allowed to access `targetResource`.
 */
export function assertOrganizationAccess(
  actorOrganization: FocusOrganization,
  targetResource: OrganizationScopedResource
): void {
  const decision = canOrganizationAccessResource(
    actorOrganization,
    targetResource
  );
  if (!decision.allowed) {
    throw new Error(decision.reason);
  }
}

/**
 * Verifies that a resource belongs strictly to the expected organization ID and type.
 */
export function assertSameOrganizationScope(
  expectedOrganizationId: string,
  expectedType: OrganizationType,
  resource: OrganizationScopedResource
): void {
  const expectedDomain = getOrganizationAccessDomain(expectedType);

  if (
    resource.organizationType !== expectedType ||
    resource.domain !== expectedDomain
  ) {
    throw new Error(
      `Domain mismatch: expected ${expectedType}/${expectedDomain}, received ${resource.organizationType}/${resource.domain}.`
    );
  }

  if (resource.organizationId !== expectedOrganizationId) {
    throw new Error(
      `Tenant boundary violation: expected organization "${expectedOrganizationId}", received "${resource.organizationId}".`
    );
  }
}
