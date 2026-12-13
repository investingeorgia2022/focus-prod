/**
 * @fileoverview Core Firestore-compatible TypeScript primitives and ownership metadata.
 *
 * Designed for future Firebase Firestore integration without importing or
 * connecting the Firebase SDK yet. Timestamps are represented as ISO 8601
 * strings or typed placeholder wrappers compatible with Firestore Timestamp
 * serialization at the repository boundary.
 */

import { AccessDomain } from '../access/domains';
import { OrganizationType } from '../organizations/types';

/**
 * Serialized ISO 8601 UTC timestamp string (maps to Firestore `Timestamp` via
 * future converter layer).
 */
export type IsoTimestampString = string;

/**
 * Base metadata present on every Firestore document in FOCUS.
 */
export interface FirestoreDocumentBase {
  /** Firestore document ID (mirrored on typed DTOs returned by converters). */
  readonly id: string;
  /** Document creation timestamp (immutable after creation). */
  readonly createdAt: IsoTimestampString;
  /** Last update timestamp. */
  readonly updatedAt: IsoTimestampString;
  /** Schema version integer for forward migrations. */
  readonly schemaVersion: number;
}

/**
 * Ownership and multi-tenant scoping metadata required on all tenant-owned
 * documents to enforce strict SCHOOL vs WORK and org-to-org boundaries.
 */
export interface TenantOwnershipFields<
  TOrgType extends OrganizationType = OrganizationType,
  TDomain extends AccessDomain = AccessDomain,
> {
  /** Owning organization ID (immutable after document creation). */
  readonly organizationId: string;
  /** Owning organization type (`'school' | 'company' | 'platform'`). */
  readonly organizationType: TOrgType;
  /** Access domain (`'school' | 'work' | 'platform'`). */
  readonly domain: TDomain;
  /** User ID of the creator or `"system"` for server-generated records. */
  readonly createdBy: string;
}

/**
 * Base document shape for SCHOOL-scoped Firestore records.
 */
export interface SchoolScopedDocument
  extends FirestoreDocumentBase,
    TenantOwnershipFields<'school', 'school'> {}

/**
 * Base document shape for WORK-scoped Firestore records.
 */
export interface WorkScopedDocument
  extends FirestoreDocumentBase,
    TenantOwnershipFields<'company', 'work'> {}
