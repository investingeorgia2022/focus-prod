/**
 * @fileoverview Dependency-injected runtime ports, error taxonomy, and result builders
 * for the FOCUS trusted service foundation.
 *
 * Designed so business and authorization logic execute identically against any
 * transactional store adapter (e.g., future Firebase Admin SDK `Firestore.runTransaction`
 * or in-memory test harnesses) without connecting Firebase yet.
 */

import { BackendDataResult } from '../organizations/contracts';
import { IsoTimestampString } from '../database/types';

export type RuntimeErrorCode =
  | 'UNAUTHENTICATED'
  | 'ACCOUNT_INACTIVE'
  | 'TENANT_INACTIVE'
  | 'CROSS_DOMAIN_DENIED'
  | 'FORBIDDEN'
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'IDEMPOTENCY_KEY_CONFLICT'
  | 'GATE_APPROVAL_REQUIRED'
  | 'INTERNAL_ERROR';

/**
 * Typed operational error thrown inside transactional boundaries and mapped cleanly
 * to `BackendDataResult` envelopes at service boundaries.
 */
export class RuntimeServiceError extends Error {
  readonly code: RuntimeErrorCode;

  constructor(code: RuntimeErrorCode, message: string) {
    super(message);
    this.name = 'RuntimeServiceError';
    this.code = code;
  }
}

export function okResult<TData>(data: TData): BackendDataResult<TData> {
  return { ok: true, data };
}

export function errorResult<TData = never>(
  code: RuntimeErrorCode,
  message: string
): BackendDataResult<TData> {
  return {
    ok: false,
    error: { code, message },
  };
}

export function toBackendErrorResult<TData = never>(
  err: unknown
): BackendDataResult<TData> {
  if (err instanceof RuntimeServiceError) {
    return errorResult<TData>(err.code, err.message);
  }
  const message =
    err instanceof Error ? err.message : 'Unexpected trusted service failure.';
  return errorResult<TData>('INTERNAL_ERROR', message);
}

/**
 * Server-authoritative UTC ISO 8601 clock port.
 */
export interface ClockPort {
  nowIso(): IsoTimestampString;
}

/**
 * Unique document ID generator port.
 */
export interface IdGeneratorPort {
  nextId(prefix?: string): string;
}

/**
 * Transactional read/write operations mirroring Firestore Admin SDK Transaction semantics:
 * - `.get(path)` reads a single document snapshot
 * - `.list(collectionPath)` lists documents strictly inside a single collection path
 * - `.create(path, doc)` fails with `CONFLICT` if a document already exists (create-only)
 * - `.set(path, doc)` writes/replaces a document
 * - `.update(path, patch)` fails with `NOT_FOUND` if document does not exist
 */
export interface TransactionContextPort {
  get<T>(documentPath: string): Promise<T | null>;
  list<T>(collectionPath: string): Promise<readonly T[]>;
  create<T>(documentPath: string, doc: T): Promise<void>;
  set<T>(documentPath: string, doc: T): Promise<void>;
  update<T extends Record<string, unknown>>(
    documentPath: string,
    patch: Partial<T>
  ): Promise<void>;
}

/**
 * Storage-agnostic persistence port that future Firebase Admin SDK adapters will implement.
 */
export interface DocumentStorePort {
  get<T>(documentPath: string): Promise<T | null>;
  list<T>(collectionPath: string): Promise<readonly T[]>;
  runTransaction<TResult>(
    fn: (tx: TransactionContextPort) => Promise<TResult>
  ): Promise<TResult>;
}

export interface RuntimeServiceDependencies {
  readonly store: DocumentStorePort;
  readonly clock: ClockPort;
  readonly idGenerator: IdGeneratorPort;
  readonly platformOrganizationId: string;
}
