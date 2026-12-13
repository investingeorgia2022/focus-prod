/**
 * @fileoverview Firestore document schemas for:
 * 1. Organizations (`organizations/{organizationId}`)
 * 2. Users (`users/{userId}`)
 * 3. Organization memberships (`organizations/{organizationId}/memberships/{userId}`)
 * 4. Roles and permissions (`roleDefinitions/{roleId}`, `permissionDefinitions/{permissionId}`)
 */

import { AccessDomain } from '../../access/domains';
import { FocusPermission } from '../../access/permissions';
import { FocusRole } from '../../access/roles';
import {
  OrganizationSettings,
  OrganizationStatus,
  OrganizationType,
} from '../../organizations/types';
import { LocaleCode } from '../../../i18n/types';
import { FirestoreDocumentBase, IsoTimestampString } from '../types';

/**
 * 1. ORGANIZATIONS (`organizations/{organizationId}`)
 *
 * Single canonical tenant identity source across FOCUS. `organizationId` MUST
 * equal `{schoolId}` in `schoolWorkspaces/{schoolId}` for `'school'` orgs and
 * `{companyId}` in `workWorkspaces/{companyId}` for `'company'` orgs.
 *
 * Ownership: Platform governance creates/provisions organizations; organization
 * admins may update permitted tenant settings once authorized.
 */
export interface OrganizationDoc extends FirestoreDocumentBase {
  /** Discriminator: `'school' | 'company' | 'platform'`. */
  readonly type: OrganizationType;
  /** Corresponding access domain: `'school' | 'work' | 'platform'`. */
  readonly domain: AccessDomain;
  /** Official organization name. */
  readonly name: string;
  /** Uppercase ISO 3166-1 alpha-2 country code. */
  readonly countryCode: string;
  /** Lifecycle status. */
  readonly status: OrganizationStatus;
  /** Localization and layout configuration. */
  readonly settings: OrganizationSettings;
  /**
   * Optional partner scope reference aligned with `PlatformRoleAssignment.partnerId`
   * when onboarded by a partner.
   * [OPEN]: Partner entity hierarchy (standalone partner org vs platform partner scope)
   * and post-onboarding partner permissions remain unresolved.
   */
  readonly partnerId?: string;
  /**
   * Optional pointer to the single currently active `SubscriptionDoc` ID
   * mirrored at `activeSubscriptions/{organizationId}` (server-managed only).
   */
  readonly activeSubscriptionId?: string;
}

/**
 * Lifecycle status of a user account.
 * [OPEN]: Exact suspension, deletion/anonymization, and minor consent states.
 */
export type UserAccountStatus = 'active' | 'invited' | 'suspended' | 'deactivated';

/**
 * 2. USERS (`users/{userId}`)
 *
 * Global identity profile keyed by Firebase Auth UID.
 * Intentionally stores NO organization roles or permissions directly on the user
 * document; tenant authorization always resolves through
 * `organizations/{organizationId}/memberships/{userId}`.
 *
 * Ownership: Self-owned for limited profile preferences; system-managed for
 * account status.
 */
export interface UserDoc extends FirestoreDocumentBase {
  /** Primary email address (optional for minor student accounts if managed by school). [OPEN: student identifier policy] */
  readonly email?: string;
  /** Display name shown within authorized workspaces. */
  readonly displayName: string;
  /** Preferred UI language (`'en' | 'he' | 'ka'`). */
  readonly preferredLocale: LocaleCode;
  /** Account lifecycle status. */
  readonly status: UserAccountStatus;
  /** Timestamp of most recent authenticated activity (optional). */
  readonly lastActiveAt?: IsoTimestampString;
}

/**
 * Lifecycle status of an organization membership.
 */
export type MembershipStatus = 'invited' | 'active' | 'suspended' | 'revoked';

/**
 * 3. ORGANIZATION MEMBERSHIPS (`organizations/{organizationId}/memberships/{userId}`)
 *
 * Scoped subcollection document connecting a `UserDoc` (`id === userId`) to a single
 * `OrganizationDoc` (`organizationId`) with strictly domain-validated roles.
 * Storing memberships under `organizations/{organizationId}/memberships/{userId}`
 * eliminates composite-ID delimiter collisions while preserving O(1) `get()` lookups
 * in Firestore Security Rules.
 *
 * Structural assignments (classrooms, cohorts, teams) are NOT duplicated here;
 * workspace `rosterLinks` (SCHOOL) and `teamLinks` (WORK) are the single
 * authoritative source of truth.
 *
 * Ownership: Managed by authorized organization admins or platform admins;
 * readable by the member user and authorized tenant admins.
 *
 * [OPEN]: Whether a single user may hold active memberships across both a
 * `school` and a `company` concurrently, and invitation acceptance workflow.
 */
export interface OrganizationMembershipDoc extends FirestoreDocumentBase {
  /** Target organization ID (immutable; matches parent `organizations/{organizationId}`). */
  readonly organizationId: string;
  /** Target organization type (immutable). */
  readonly organizationType: OrganizationType;
  /** Target access domain (immutable; must match `organizationType`). */
  readonly domain: AccessDomain;
  /** Target user ID / Firebase Auth UID (immutable; MUST equal document `id`). */
  readonly userId: string;
  /** Assigned roles within this organization (must all belong to `domain`). */
  readonly roles: readonly FocusRole[];
  /** Must be `true` when `roles.length > 1` (explicit multi-role authorization). */
  readonly multiRoleAuthorized: boolean;
  /** Membership status. */
  readonly status: MembershipStatus;
  /** User ID or `"system"` that granted this membership. */
  readonly assignedBy: string;
  /**
   * Optional partner scope identifier strictly for `domain === 'platform'`
   * partner-scoped role assignments (aligned with `PlatformRoleAssignment.partnerId`).
   * Must be undefined on `school` and `work` memberships.
   * [OPEN]: Partner hierarchy rules.
   */
  readonly partnerId?: string;
}

/**
 * 4A. ROLES (`roleDefinitions/{roleId}`)
 *
 * Reference catalog mirroring `src/platform/access/roles.ts` and
 * `rolePermissions.ts` for server/auditing consistency.
 *
 * Ownership: Platform-owned (`domain: 'platform'`), read-only for clients; written
 * only by trusted platform deployment/admin pipelines.
 */
export interface RoleDefinitionDoc extends FirestoreDocumentBase {
  readonly roleId: FocusRole;
  readonly domain: AccessDomain;
  readonly label: string;
  readonly description: string;
  readonly requiresOrganizationScope: boolean;
  /** Permission IDs linked to this role (must belong to the same `domain`). */
  readonly permissionIds: readonly FocusPermission[];
}

/**
 * 4B. PERMISSIONS (`permissionDefinitions/{permissionId}`)
 *
 * Reference catalog of atomic permissions decoupled from roles.
 *
 * Ownership: Platform-owned (`domain: 'platform'`), read-only for clients.
 */
export interface PermissionDefinitionDoc extends FirestoreDocumentBase {
  readonly permissionId: FocusPermission;
  readonly domain: AccessDomain;
  readonly resource: string;
  readonly action: 'view' | 'manage' | 'support' | 'audit';
  readonly description: string;
}
