/**
 * @fileoverview Create-only immutable audit log writer (`TrustedAuditLogWriter`)
 * and tenant/platform-scoped audit log reader (`AuditLogRepository`).
 */

import { ACCESS_DOMAINS } from '../access/domains';
import {
  PLATFORM_PERMISSIONS,
  SCHOOL_PERMISSIONS,
  WORK_PERMISSIONS,
} from '../access/permissions';
import {
  FIRESTORE_COLLECTIONS,
  assertSafeIdSegment,
} from '../database/collections';
import {
  AuditLogRepository,
  PlatformCallerContext,
  SchoolCallerContext,
  TrustedAuditLogWriter,
  WorkCallerContext,
} from '../database/repositories';
import { AuditLogDoc } from '../database/schemas/governance';
import { OrganizationDoc } from '../database/schemas/identity';
import { validateAuditLogDoc } from '../database/validation';
import { BackendDataResult } from '../organizations/contracts';
import {
  ClockPort,
  DocumentStorePort,
  IdGeneratorPort,
  RuntimeServiceError,
  TransactionContextPort,
  okResult,
  toBackendErrorResult,
} from './ports';
import { TrustedSecurityGuard } from './securityGuard';

export class RuntimeAuditService
  implements TrustedAuditLogWriter, AuditLogRepository
{
  private readonly store: DocumentStorePort;
  private readonly clock: ClockPort;
  private readonly idGenerator: IdGeneratorPort;
  private readonly guard: TrustedSecurityGuard;

  constructor(deps: {
    readonly store: DocumentStorePort;
    readonly clock: ClockPort;
    readonly idGenerator: IdGeneratorPort;
    readonly guard: TrustedSecurityGuard;
  }) {
    this.store = deps.store;
    this.clock = deps.clock;
    this.idGenerator = deps.idGenerator;
    this.guard = deps.guard;
  }

  /**
   * Appends a strictly create-only `AuditLogDoc` inside an existing atomic transaction.
   */
  async appendWithinTransaction(
    tx: TransactionContextPort,
    entry: Omit<AuditLogDoc, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<AuditLogDoc> {
    const nowIso = this.clock.nowIso();
    const rawId = this.idGenerator.nextId('audit');
    const safeId = assertSafeIdSegment(rawId, 'AuditLog.id');

    const doc: AuditLogDoc = {
      ...entry,
      id: safeId,
      createdAt: nowIso,
      updatedAt: nowIso,
      schemaVersion: entry.schemaVersion || 1,
    };

    const check = validateAuditLogDoc(doc);
    if (!check.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `AuditLogDoc failed validation: ${check.errors[0]}`
      );
    }

    const docPath = `${FIRESTORE_COLLECTIONS.AUDIT_LOGS}/${safeId}`;
    await tx.create(docPath, doc);
    return doc;
  }

  /**
   * Implements `TrustedAuditLogWriter.createImmutableAuditLog` using create-only semantics.
   */
  async createImmutableAuditLog(
    entry: Omit<AuditLogDoc, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<BackendDataResult<AuditLogDoc>> {
    try {
      const created = await this.store.runTransaction((tx) =>
        this.appendWithinTransaction(tx, entry)
      );
      return okResult(created);
    } catch (err) {
      return toBackendErrorResult<AuditLogDoc>(err);
    }
  }

  /**
   * Implements `AuditLogRepository.listScopedAuditLogs`:
   * - SCHOOL Admin (`school:organization:manage`) reads strictly their `organizationId` & `domain === 'school'`
   * - WORK Admin (`work:organization:manage`) reads strictly their `organizationId` & `domain === 'work'`
   * - PLATFORM Auditor (`platform:roles:audit`) reads global logs (or partner-scoped org logs when `partnerId` is set)
   */
  async listScopedAuditLogs(
    caller: SchoolCallerContext | WorkCallerContext | PlatformCallerContext
  ): Promise<BackendDataResult<readonly AuditLogDoc[]>> {
    try {
      if (caller.scope.domain === ACCESS_DOMAINS.PLATFORM) {
        const auth = await this.guard.authorizePlatformScope(
          this.store,
          caller as PlatformCallerContext,
          [PLATFORM_PERMISSIONS.ROLES_AUDIT]
        );
        const allLogs = await this.store.list<AuditLogDoc>(
          FIRESTORE_COLLECTIONS.AUDIT_LOGS
        );

        let partnerOrgIds: Set<string> | null = null;
        if (auth.scope.partnerId) {
          const allOrgs = await this.store.list<OrganizationDoc>(
            FIRESTORE_COLLECTIONS.ORGANIZATIONS
          );
          partnerOrgIds = new Set(
            allOrgs
              .filter((org) => org.partnerId === auth.scope.partnerId)
              .map((org) => org.id)
          );
        }

        const scopedLogs = allLogs.filter((log) => {
          const check = validateAuditLogDoc(log);
          if (!check.valid) return false;
          if (!partnerOrgIds) return true;
          return (
            log.organizationId !== null && partnerOrgIds.has(log.organizationId)
          );
        });

        return okResult(scopedLogs);
      }

      const requiredPermission =
        caller.scope.domain === ACCESS_DOMAINS.SCHOOL
          ? SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE
          : WORK_PERMISSIONS.ORGANIZATION_MANAGE;

      const auth = await this.guard.authorizeOrganizationScope(
        this.store,
        caller as SchoolCallerContext | WorkCallerContext,
        [requiredPermission]
      );

      const allLogs = await this.store.list<AuditLogDoc>(
        FIRESTORE_COLLECTIONS.AUDIT_LOGS
      );
      const scopedLogs = allLogs.filter((log) => {
        const check = validateAuditLogDoc(log);
        return (
          check.valid &&
          log.organizationId === auth.organization.id &&
          log.domain === auth.scope.domain
        );
      });

      return okResult(scopedLogs);
    } catch (err) {
      return toBackendErrorResult<readonly AuditLogDoc[]>(err);
    }
  }
}
