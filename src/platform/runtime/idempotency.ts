/**
 * @fileoverview Canonical request fingerprinting and atomic create-only idempotency
 * coordinator covering all 7 operations defined in `TRUSTED_BACKEND_OPERATIONS`.
 *
 * Addresses the security audit requirement that lock collisions NEVER falsely
 * deduplicate across different callers, target users/organizations, or mutated
 * request payloads:
 * - Workspace operations: `coin_ledger`, `focus_session_finalization`,
 *   `reward_redemption`, `redemption_resolution`
 *   -> `{workspace}/{orgId}/idempotencyLocks/{operation}:{idempotencyKey}`
 * - Platform operations: `subscription_sync`, `organization_provisioning`,
 *   `membership_provisioning`
 *   -> `platformIdempotencyLocks/{operation}:{organizationId}:{idempotencyKey}`
 */

import { ACCESS_DOMAINS, AccessDomain } from '../access/domains';
import {
  SCHOOL_SUBCOLLECTIONS,
  WORK_SUBCOLLECTIONS,
  assertSafeIdSegment,
  buildIdempotencyLockId,
  buildPlatformIdempotencyLockPath,
  buildSchoolDocumentPath,
  buildWorkDocumentPath,
} from '../database/collections';
import {
  IdempotencyLockDoc,
  PlatformIdempotencyOperationType,
  WorkspaceIdempotencyOperationType,
} from '../database/schemas/focusAndRewards';
import { PlatformIdempotencyLockDoc } from '../database/schemas/governance';
import { IsoTimestampString } from '../database/types';
import {
  validateIdempotencyLockDoc,
  validatePlatformIdempotencyLockDoc,
} from '../database/validation';
import { OrganizationType } from '../organizations/types';
import { RuntimeServiceError, TransactionContextPort } from './ports';

const SCHEMA_VERSION = 1;

/**
 * Runtime lock extensions preserving strict compatibility with
 * `IdempotencyLockDoc` and `PlatformIdempotencyLockDoc` while binding a
 * deterministic SHA-256 request fingerprint for safe replay verification.
 */
export type VerifiedWorkspaceIdempotencyLockDoc = IdempotencyLockDoc & {
  readonly requestFingerprint: string;
};

export type VerifiedPlatformIdempotencyLockDoc = PlatformIdempotencyLockDoc & {
  readonly requestFingerprint: string;
};

/**
 * Deterministic key-sorted JSON serializer for request fingerprinting.
 */
export function canonicalSerialize(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';

  switch (typeof value) {
    case 'boolean':
    case 'number':
      if (typeof value === 'number' && !Number.isFinite(value)) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          'Non-finite numbers cannot be included in an idempotent request fingerprint.'
        );
      }
      return JSON.stringify(value);
    case 'string':
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) {
        return `[${value.map((item) => canonicalSerialize(item)).join(',')}]`;
      }
      const entries = Object.entries(value as Record<string, unknown>)
        .filter(([, entryValue]) => entryValue !== undefined)
        .sort(([keyA], [keyB]) => (keyA < keyB ? -1 : keyA > keyB ? 1 : 0));
      return `{${entries
        .map(([k, v]) => `${JSON.stringify(k)}:${canonicalSerialize(v)}`)
        .join(',')}}`;
    }
    default:
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Unsupported value type "${typeof value}" in request fingerprint.`
      );
  }
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/**
 * Pure TypeScript FIPS 180-4 SHA-256 hex digest (runtime-independent across
 * Node, browser, and edge runtimes without async crypto dependencies).
 */
export function sha256Hex(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const hash = new Uint32Array(SHA256_INIT);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  return Array.from(hash, (word) => word.toString(16).padStart(8, '0')).join('');
}

export function computeRequestFingerprint(params: {
  readonly operation: string;
  readonly organizationId: string;
  readonly domain: AccessDomain;
  readonly callerUserId: string;
  readonly callerDomain: AccessDomain;
  readonly userId?: string;
  readonly payload: unknown;
}): string {
  return sha256Hex(
    canonicalSerialize({
      operation: params.operation,
      organizationId: params.organizationId,
      domain: params.domain,
      callerUserId: params.callerUserId,
      callerDomain: params.callerDomain,
      userId: params.userId ?? null,
      payload: params.payload,
    })
  );
}

export interface WorkspaceIdempotentExecutionInput {
  readonly operation: WorkspaceIdempotencyOperationType;
  readonly idempotencyKey: string;
  readonly organizationId: string;
  readonly domain: 'school' | 'work';
  readonly userId: string;
  readonly callerUserId: string;
  readonly callerDomain: 'school' | 'work';
  readonly payload: unknown;
  readonly nowIso: IsoTimestampString;
}

export interface PlatformIdempotentExecutionInput {
  readonly operation: PlatformIdempotencyOperationType;
  readonly idempotencyKey: string;
  readonly organizationId: string;
  readonly organizationType: OrganizationType;
  readonly domain: AccessDomain;
  readonly callerUserId: string;
  readonly callerDomain: AccessDomain;
  readonly payload: unknown;
  readonly nowIso: IsoTimestampString;
}

export type IdempotentOutcome<TResult, TLock> =
  | {
      readonly deduplicated: true;
      readonly lock: TLock;
      readonly targetDocumentId: string;
    }
  | {
      readonly deduplicated: false;
      readonly lock: TLock;
      readonly targetDocumentId: string;
      readonly result: TResult;
    };

/**
 * Atomic transaction helper enforcing create-only deterministic idempotency locks
 * paired with caller-identity and SHA-256 request-fingerprint replay verification.
 */
export class AtomicIdempotencyCoordinator {
  async executeWorkspaceOperation<TResult>(
    tx: TransactionContextPort,
    input: WorkspaceIdempotentExecutionInput,
    executor: (tx: TransactionContextPort) => Promise<{
      readonly targetDocumentId: string;
      readonly result: TResult;
    }>
  ): Promise<IdempotentOutcome<TResult, VerifiedWorkspaceIdempotencyLockDoc>> {
    const safeOrgId = this.safeSegment(input.organizationId, 'organizationId');
    const safeUserId = this.safeSegment(input.userId, 'userId');
    const safeCallerId = this.safeSegment(input.callerUserId, 'callerUserId');
    const safeKey = this.safeSegment(input.idempotencyKey, 'idempotencyKey');

    const lockId = buildIdempotencyLockId(input.operation, safeKey);
    const lockPath =
      input.domain === ACCESS_DOMAINS.SCHOOL
        ? buildSchoolDocumentPath(
            safeOrgId,
            SCHOOL_SUBCOLLECTIONS.IDEMPOTENCY_LOCKS,
            lockId
          )
        : buildWorkDocumentPath(
            safeOrgId,
            WORK_SUBCOLLECTIONS.IDEMPOTENCY_LOCKS,
            lockId
          );

    const requestFingerprint = computeRequestFingerprint({
      operation: input.operation,
      organizationId: safeOrgId,
      domain: input.domain,
      callerUserId: safeCallerId,
      callerDomain: input.callerDomain,
      userId: safeUserId,
      payload: input.payload,
    });

    const existing = await tx.get<VerifiedWorkspaceIdempotencyLockDoc>(lockPath);
    if (existing) {
      if (
        existing.operation !== input.operation ||
        existing.organizationId !== safeOrgId ||
        existing.domain !== input.domain ||
        existing.callerUserId !== safeCallerId ||
        existing.callerDomain !== input.callerDomain ||
        existing.userId !== safeUserId ||
        existing.requestFingerprint !== requestFingerprint
      ) {
        throw new RuntimeServiceError(
          'IDEMPOTENCY_KEY_CONFLICT',
          `Idempotency key "${safeKey}" for "${input.operation}" collides with a different caller, user, or request payload.`
        );
      }

      return {
        deduplicated: true,
        lock: existing,
        targetDocumentId: existing.targetDocumentId,
      };
    }

    const execution = await executor(tx);

    const lockDoc: VerifiedWorkspaceIdempotencyLockDoc =
      input.domain === ACCESS_DOMAINS.SCHOOL
        ? {
            id: lockId,
            organizationId: safeOrgId,
            organizationType: 'school',
            domain: 'school',
            createdBy: safeCallerId,
            createdAt: input.nowIso,
            updatedAt: input.nowIso,
            schemaVersion: SCHEMA_VERSION,
            operation: input.operation,
            idempotencyKey: safeKey,
            userId: safeUserId,
            callerUserId: safeCallerId,
            callerDomain: 'school',
            targetDocumentId: execution.targetDocumentId,
            requestFingerprint,
          }
        : {
            id: lockId,
            organizationId: safeOrgId,
            organizationType: 'company',
            domain: 'work',
            createdBy: safeCallerId,
            createdAt: input.nowIso,
            updatedAt: input.nowIso,
            schemaVersion: SCHEMA_VERSION,
            operation: input.operation,
            idempotencyKey: safeKey,
            userId: safeUserId,
            callerUserId: safeCallerId,
            callerDomain: 'work',
            targetDocumentId: execution.targetDocumentId,
            requestFingerprint,
          };

    const validation = validateIdempotencyLockDoc(lockDoc);
    if (!validation.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Workspace idempotency lock failed validation: ${validation.errors[0]}`
      );
    }

    await tx.create(lockPath, lockDoc);

    return {
      deduplicated: false,
      lock: lockDoc,
      targetDocumentId: execution.targetDocumentId,
      result: execution.result,
    };
  }

  async executePlatformOperation<TResult>(
    tx: TransactionContextPort,
    input: PlatformIdempotentExecutionInput,
    executor: (tx: TransactionContextPort) => Promise<{
      readonly targetDocumentId: string;
      readonly result: TResult;
    }>
  ): Promise<IdempotentOutcome<TResult, VerifiedPlatformIdempotencyLockDoc>> {
    const safeOrgId = this.safeSegment(input.organizationId, 'organizationId');
    const safeCallerId = this.safeSegment(input.callerUserId, 'callerUserId');
    const safeKey = this.safeSegment(input.idempotencyKey, 'idempotencyKey');

    const lockId = buildIdempotencyLockId(input.operation, safeKey, safeOrgId);
    const lockPath = buildPlatformIdempotencyLockPath(
      input.operation,
      safeOrgId,
      safeKey
    );

    const requestFingerprint = computeRequestFingerprint({
      operation: input.operation,
      organizationId: safeOrgId,
      domain: input.domain,
      callerUserId: safeCallerId,
      callerDomain: input.callerDomain,
      payload: input.payload,
    });

    const existing = await tx.get<VerifiedPlatformIdempotencyLockDoc>(lockPath);
    if (existing) {
      if (
        existing.operation !== input.operation ||
        existing.organizationId !== safeOrgId ||
        existing.organizationType !== input.organizationType ||
        existing.domain !== input.domain ||
        existing.callerUserId !== safeCallerId ||
        existing.callerDomain !== input.callerDomain ||
        existing.requestFingerprint !== requestFingerprint
      ) {
        throw new RuntimeServiceError(
          'IDEMPOTENCY_KEY_CONFLICT',
          `Platform idempotency key "${safeKey}" for "${input.operation}" collides with a different caller, tenant, or request payload.`
        );
      }

      return {
        deduplicated: true,
        lock: existing,
        targetDocumentId: existing.targetDocumentId,
      };
    }

    const execution = await executor(tx);

    const lockDoc: VerifiedPlatformIdempotencyLockDoc = {
      id: lockId,
      createdAt: input.nowIso,
      updatedAt: input.nowIso,
      schemaVersion: SCHEMA_VERSION,
      operation: input.operation,
      idempotencyKey: safeKey,
      organizationId: safeOrgId,
      organizationType: input.organizationType,
      domain: input.domain,
      callerDomain: input.callerDomain,
      callerUserId: safeCallerId,
      targetDocumentId: execution.targetDocumentId,
      requestFingerprint,
    };

    const validation = validatePlatformIdempotencyLockDoc(lockDoc);
    if (!validation.valid) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Platform idempotency lock failed validation: ${validation.errors[0]}`
      );
    }

    await tx.create(lockPath, lockDoc);

    return {
      deduplicated: false,
      lock: lockDoc,
      targetDocumentId: execution.targetDocumentId,
      result: execution.result,
    };
  }

  private safeSegment(value: string, label: string): string {
    try {
      return assertSafeIdSegment(value, label);
    } catch (err) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        err instanceof Error ? err.message : `Invalid ${label}.`
      );
    }
  }
}
