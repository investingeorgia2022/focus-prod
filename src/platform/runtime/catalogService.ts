/**
 * @fileoverview Read-only RBAC catalog runtime service and authoritative
 * validator-backed document builder mirroring `src/platform/access/`.
 */

import { FocusPermission, PERMISSION_REGISTRY } from '../access/permissions';
import { ROLE_PERMISSION_MATRIX } from '../access/rolePermissions';
import { FocusRole, ROLE_REGISTRY } from '../access/roles';
import { FIRESTORE_COLLECTIONS } from '../database/collections';
import { IdentityRepositoryContracts } from '../database/repositories';
import {
  PermissionDefinitionDoc,
  RoleDefinitionDoc,
} from '../database/schemas/identity';
import { IsoTimestampString } from '../database/types';
import {
  validatePermissionDefinitionDoc,
  validateRoleDefinitionDoc,
} from '../database/validation';
import {
  AuthenticatedCallerContext,
  BackendDataResult,
} from '../organizations/contracts';
import {
  DocumentStorePort,
  RuntimeServiceError,
  okResult,
  toBackendErrorResult,
} from './ports';
import { TrustedSecurityGuard } from './securityGuard';

/**
 * Generates validated reference documents for `roleDefinitions` and
 * `permissionDefinitions` strictly from `src/platform/access/` registries.
 */
export function buildValidatedRbacCatalogDocs(nowIso: IsoTimestampString): {
  readonly roles: readonly RoleDefinitionDoc[];
  readonly permissions: readonly PermissionDefinitionDoc[];
} {
  const roles: RoleDefinitionDoc[] = (Object.keys(ROLE_REGISTRY) as FocusRole[]).map(
    (roleId) => {
      const def = ROLE_REGISTRY[roleId];
      const doc: RoleDefinitionDoc = {
        id: def.id,
        roleId: def.id,
        domain: def.domain,
        label: def.label,
        description: def.description,
        requiresOrganizationScope: def.requiresOrganizationScope,
        permissionIds: ROLE_PERMISSION_MATRIX[def.id],
        createdAt: nowIso,
        updatedAt: nowIso,
        schemaVersion: 1,
      };
      const check = validateRoleDefinitionDoc(doc);
      if (!check.valid) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `RoleDefinitionDoc "${roleId}" failed parity validation: ${check.errors[0]}`
        );
      }
      return doc;
    }
  );

  const permissions: PermissionDefinitionDoc[] = (
    Object.keys(PERMISSION_REGISTRY) as FocusPermission[]
  ).map((permissionId) => {
    const def = PERMISSION_REGISTRY[permissionId];
    const doc: PermissionDefinitionDoc = {
      id: def.id,
      permissionId: def.id,
      domain: def.domain,
      resource: def.resource,
      action: def.action,
      description: def.description,
      createdAt: nowIso,
      updatedAt: nowIso,
      schemaVersion: 1,
    };
    const check = validatePermissionDefinitionDoc(doc);
    if (!check.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `PermissionDefinitionDoc "${permissionId}" failed parity validation: ${check.errors[0]}`
      );
    }
    return doc;
  });

  return { roles, permissions };
}

export class RuntimeRbacCatalogReader
  implements
    Pick<
      IdentityRepositoryContracts,
      'listRoleDefinitions' | 'listPermissionDefinitions'
    >
{
  private readonly store: DocumentStorePort;
  private readonly guard: TrustedSecurityGuard;

  constructor(deps: {
    readonly store: DocumentStorePort;
    readonly guard: TrustedSecurityGuard;
  }) {
    this.store = deps.store;
    this.guard = deps.guard;
  }

  async listRoleDefinitions(
    caller: Pick<AuthenticatedCallerContext, 'callerUserId'>
  ): Promise<BackendDataResult<readonly RoleDefinitionDoc[]>> {
    try {
      await this.guard.requireActiveUser(this.store, caller.callerUserId);
      const docs = await this.store.list<RoleDefinitionDoc>(
        FIRESTORE_COLLECTIONS.ROLE_DEFINITIONS
      );

      for (const doc of docs) {
        const check = validateRoleDefinitionDoc(doc);
        if (!check.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Stored RoleDefinitionDoc "${doc.id}" failed parity validation: ${check.errors[0]}`
          );
        }
      }

      return okResult(docs);
    } catch (err) {
      return toBackendErrorResult<readonly RoleDefinitionDoc[]>(err);
    }
  }

  async listPermissionDefinitions(
    caller: Pick<AuthenticatedCallerContext, 'callerUserId'>
  ): Promise<BackendDataResult<readonly PermissionDefinitionDoc[]>> {
    try {
      await this.guard.requireActiveUser(this.store, caller.callerUserId);
      const docs = await this.store.list<PermissionDefinitionDoc>(
        FIRESTORE_COLLECTIONS.PERMISSION_DEFINITIONS
      );

      for (const doc of docs) {
        const check = validatePermissionDefinitionDoc(doc);
        if (!check.valid) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Stored PermissionDefinitionDoc "${doc.id}" failed parity validation: ${check.errors[0]}`
          );
        }
      }

      return okResult(docs);
    } catch (err) {
      return toBackendErrorResult<readonly PermissionDefinitionDoc[]>(err);
    }
  }
}
