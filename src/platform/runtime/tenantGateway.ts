/**
 * @fileoverview Strictly isolated `TenantDataGateway` implementation reading
 * workspace-scoped records exclusively from canonical `schoolWorkspaces/{schoolId}`
 * or `workWorkspaces/{companyId}` subcollections.
 *
 * Enforces:
 * - Active user + active org + active membership + RBAC permission
 * - Rejection of `platform` callers and cross-domain SCHOOL <-> WORK access
 * - Per-record verification via `assertSameOrganizationScope()` and
 *   `validateWorkspaceOwnership()`
 */

import { ACCESS_DOMAINS } from '../access/domains';
import { SchoolPermission, WorkPermission } from '../access/permissions';
import {
  SchoolSubcollection,
  WorkSubcollection,
  buildSchoolCollectionPath,
  buildSchoolDocumentPath,
  buildWorkCollectionPath,
  buildWorkDocumentPath,
  resolveCanonicalWorkspaceRoot,
} from '../database/collections';
import {
  DocumentValidationResult,
  validateWorkspaceOwnership,
} from '../database/validation';
import { SchoolScopedDocument, WorkScopedDocument } from '../database/types';
import {
  AuthenticatedCallerContext,
  BackendDataResult,
  TenantDataGateway,
} from '../organizations/contracts';
import { assertSameOrganizationScope } from '../organizations/isolation';
import {
  DocumentStorePort,
  RuntimeServiceError,
  okResult,
  toBackendErrorResult,
} from './ports';
import { TrustedSecurityGuard } from './securityGuard';

export type ScopedWorkspaceGatewayConfig<
  TRecord extends SchoolScopedDocument | WorkScopedDocument,
> =
  | {
      readonly store: DocumentStorePort;
      readonly guard: TrustedSecurityGuard;
      readonly domain: typeof ACCESS_DOMAINS.SCHOOL;
      readonly subcollection: SchoolSubcollection;
      readonly requiredPermission: SchoolPermission;
      readonly validateRecord?: (record: TRecord) => DocumentValidationResult;
    }
  | {
      readonly store: DocumentStorePort;
      readonly guard: TrustedSecurityGuard;
      readonly domain: typeof ACCESS_DOMAINS.WORK;
      readonly subcollection: WorkSubcollection;
      readonly requiredPermission: WorkPermission;
      readonly validateRecord?: (record: TRecord) => DocumentValidationResult;
    };

export class WorkspaceCollectionTenantGateway<
  TRecord extends SchoolScopedDocument | WorkScopedDocument,
> implements TenantDataGateway<TRecord>
{
  private readonly config: ScopedWorkspaceGatewayConfig<TRecord>;

  constructor(config: ScopedWorkspaceGatewayConfig<TRecord>) {
    this.config = config;
  }

  async listScopedRecords(
    caller: AuthenticatedCallerContext
  ): Promise<BackendDataResult<readonly TRecord[]>> {
    try {
      const workspaceCaller = this.config.guard.requireWorkspaceCaller(caller);
      if (workspaceCaller.scope.domain !== this.config.domain) {
        throw new RuntimeServiceError(
          'CROSS_DOMAIN_DENIED',
          `Gateway for "${this.config.domain}" domain rejected "${workspaceCaller.scope.domain}" caller.`
        );
      }

      const auth = await this.config.guard.authorizeOrganizationScope(
        this.config.store,
        workspaceCaller,
        [this.config.requiredPermission]
      );

      // Confirms org is active and resolves strict workspace namespace.
      resolveCanonicalWorkspaceRoot(auth.organization);

      const collectionPath =
        this.config.domain === ACCESS_DOMAINS.SCHOOL
          ? buildSchoolCollectionPath(auth.organization.id, this.config.subcollection)
          : buildWorkCollectionPath(auth.organization.id, this.config.subcollection);

      const records = await this.config.store.list<TRecord>(collectionPath);
      const verified = records.map((record) =>
        this.verifyScopedRecord(record, auth.organization.id, auth.organization.type)
      );

      return okResult(verified);
    } catch (err) {
      return toBackendErrorResult<readonly TRecord[]>(err);
    }
  }

  async getScopedRecordById(
    caller: AuthenticatedCallerContext,
    recordId: string
  ): Promise<BackendDataResult<TRecord | null>> {
    try {
      const workspaceCaller = this.config.guard.requireWorkspaceCaller(caller);
      if (workspaceCaller.scope.domain !== this.config.domain) {
        throw new RuntimeServiceError(
          'CROSS_DOMAIN_DENIED',
          `Gateway for "${this.config.domain}" domain rejected "${workspaceCaller.scope.domain}" caller.`
        );
      }

      const auth = await this.config.guard.authorizeOrganizationScope(
        this.config.store,
        workspaceCaller,
        [this.config.requiredPermission]
      );

      resolveCanonicalWorkspaceRoot(auth.organization);

      let documentPath: string;
      try {
        documentPath =
          this.config.domain === ACCESS_DOMAINS.SCHOOL
            ? buildSchoolDocumentPath(
                auth.organization.id,
                this.config.subcollection,
                recordId
              )
            : buildWorkDocumentPath(
                auth.organization.id,
                this.config.subcollection,
                recordId
              );
      } catch (err) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          err instanceof Error ? err.message : 'Invalid document ID.'
        );
      }

      const record = await this.config.store.get<TRecord>(documentPath);
      if (!record) {
        return okResult<TRecord | null>(null);
      }

      return okResult(
        this.verifyScopedRecord(record, auth.organization.id, auth.organization.type)
      );
    } catch (err) {
      return toBackendErrorResult<TRecord | null>(err);
    }
  }

  private verifyScopedRecord(
    record: TRecord,
    organizationId: string,
    organizationType: 'school' | 'company' | 'platform'
  ): TRecord {
    try {
      assertSameOrganizationScope(organizationId, organizationType, record);
    } catch (err) {
      throw new RuntimeServiceError(
        'CROSS_DOMAIN_DENIED',
        err instanceof Error ? err.message : 'Tenant boundary mismatch.'
      );
    }

    const ownershipCheck = validateWorkspaceOwnership(record, this.config.domain);
    if (!ownershipCheck.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Workspace record failed ownership check: ${ownershipCheck.errors[0]}`
      );
    }

    if (this.config.validateRecord) {
      const schemaCheck = this.config.validateRecord(record);
      if (!schemaCheck.valid) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `Workspace record failed schema validation: ${schemaCheck.errors[0]}`
        );
      }
    }

    return record;
  }
}
