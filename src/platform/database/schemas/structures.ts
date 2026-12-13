/**
 * @fileoverview Firestore document schemas for separated organizational hierarchies:
 * 5. School structures (`schoolWorkspaces/{schoolId}/structures`, `rosterLinks`, `parentStudentLinks`)
 * 6. Company structures (`workWorkspaces/{companyId}/structures`, `teamLinks`)
 *
 * Authoritative structural membership lives strictly in `rosterLinks` (SCHOOL) and
 * `teamLinks` (WORK) using deterministic collision-free IDs `${structureId}:${userId}`
 * and `${parentUserId}:${studentUserId}` for `parentStudentLinks`.
 */

import { SchoolScopedDocument, WorkScopedDocument } from '../types';

/**
 * Structural unit kinds supported in FOCUS SCHOOL:
 * schools, campuses, grades, classrooms, and cohorts.
 * [OPEN]: Grade-level vs multi-campus hierarchy customization per country/district.
 */
export type SchoolStructureType =
  | 'school'
  | 'campus'
  | 'grade'
  | 'classroom'
  | 'cohort';

/**
 * 5A. SCHOOL STRUCTURES (`schoolWorkspaces/{schoolId}/structures/{structureId}`)
 *
 * Represents academic organizational units (schools, campuses, grades,
 * classrooms, cohorts) strictly isolated inside `schoolWorkspaces/{schoolId}`.
 *
 * Ownership: School-owned (`organizationType: 'school'`, `domain: 'school'`).
 */
export interface SchoolStructureUnitDoc extends SchoolScopedDocument {
  /** Structural unit type. */
  readonly structureType: SchoolStructureType;
  /** Display name (e.g., Campus/Classroom/Cohort label). */
  readonly name: string;
  /** Optional parent unit ID within the same school (e.g., classroom -> campus/school). */
  readonly parentStructureId?: string;
  /** Optional academic term or year label. */
  readonly academicPeriod?: string;
  /** Whether the unit is currently active. */
  readonly active: boolean;
}

/**
 * School roster association (`schoolWorkspaces/{schoolId}/rosterLinks/{structureId}:{userId}`).
 * Single authoritative source of truth connecting a school member (`Student` or `Teacher`)
 * to a `SchoolStructureUnitDoc`. Deterministic ID `${structureId}:${userId}` prevents
 * duplicate memberships on the same unit.
 *
 * Ownership: School-owned; managed by authorized School Admins / Teachers.
 */
export interface SchoolRosterLinkDoc extends SchoolScopedDocument {
  readonly structureId: string;
  readonly userId: string;
  readonly memberRole: 'school:student' | 'school:teacher';
  readonly active: boolean;
}

/**
 * Parent-to-Student guardian relationship
 * (`schoolWorkspaces/{schoolId}/parentStudentLinks/{parentUserId}:{studentUserId}`).
 * Deterministic ID `${parentUserId}:${studentUserId}` enables O(1) `exists()` / `get()`
 * authorization checks in Firestore Security Rules so `Parent` roles only access
 * linked children.
 *
 * [OPEN]: Guardian verification workflow and custody/consent rules.
 */
export interface ParentStudentLinkDoc extends SchoolScopedDocument {
  readonly parentUserId: string;
  readonly studentUserId: string;
  readonly verificationStatus: 'pending' | 'verified' | 'revoked';
}

/**
 * Structural unit kinds supported in FOCUS WORK:
 * divisions, departments, teams, and work units.
 */
export type CompanyStructureType =
  | 'division'
  | 'department'
  | 'team'
  | 'work_unit';

/**
 * 6A. COMPANY STRUCTURES (`workWorkspaces/{companyId}/structures/{structureId}`)
 *
 * Represents workplace organizational units (divisions, departments, teams)
 * strictly isolated inside `workWorkspaces/{companyId}`.
 *
 * Ownership: Company-owned (`organizationType: 'company'`, `domain: 'work'`).
 */
export interface CompanyStructureUnitDoc extends WorkScopedDocument {
  /** Structural unit type. */
  readonly structureType: CompanyStructureType;
  /** Display name of the department or team. */
  readonly name: string;
  /** Optional parent unit ID within the same company. */
  readonly parentStructureId?: string;
  /** Optional manager user ID responsible for this unit. */
  readonly managerUserId?: string;
  /** Whether the unit is currently active. */
  readonly active: boolean;
}

/**
 * Workplace team membership (`workWorkspaces/{companyId}/teamLinks/{structureId}:{userId}`).
 * Single authoritative source of truth connecting an `Employee` or `Manager` to a
 * `CompanyStructureUnitDoc`. Deterministic ID `${structureId}:${userId}` prevents
 * duplicate links for the same user and unit.
 *
 * Ownership: Company-owned; managed by authorized Company Admins / Managers.
 */
export interface CompanyTeamLinkDoc extends WorkScopedDocument {
  readonly structureId: string;
  readonly userId: string;
  readonly memberRole: 'work:employee' | 'work:manager';
  readonly active: boolean;
}
