import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface BackupSnapshotResult {
  readonly backupId: string;
  readonly filename: string;
  readonly absolutePath: string;
  readonly createdAt: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly revision: number;
}

export interface BackupVerificationResult {
  readonly valid: boolean;
  readonly sha256?: string;
  readonly sizeBytes?: number;
  readonly error?: string;
}

export interface RestoreBackupResult {
  readonly restoredRevision: number;
  readonly sha256: string;
}

export interface PersistentStateStore<TState> {
  read(): TState;
  update<TResult>(mutator: (draft: TState) => TResult): TResult;
  transact<TResult>(mutator: (draft: TState) => TResult | Promise<TResult>): Promise<TResult>;
  getRevision(): number;
  getFilePath(): string;
  createBackup(label?: string): BackupSnapshotResult;
  verifyBackup(backupFilename: string, expectedSha256?: string): BackupVerificationResult;
  listBackups(): Array<{ filename: string; sizeBytes: number; modifiedAt: string }>;
}

export interface JsonFileDatabase<TState> extends PersistentStateStore<TState> {
  restoreBackup(backupFilename: string, expectedSha256?: string): RestoreBackupResult;
}

function sha256Hex(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

function resolveConfinedPath(baseDir: string, filename: string): string {
  const cleanName = path.basename(filename);
  if (cleanName !== filename || !cleanName || cleanName === '.' || cleanName === '..') {
    throw new Error('Invalid backup filename: path traversal is not permitted.');
  }
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, cleanName);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error('Backup path escapes the configured backup directory.');
  }
  return resolved;
}

function atomicWriteJson(targetPath: string, payload: string): void {
  const uniqueSuffix = `${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  const tmpPath = `${targetPath}.${uniqueSuffix}.tmp`;
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, 'w', 0o600);
    fs.writeSync(fd, payload, 0, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore secondary close error
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

export function createJsonFileDatabase<TState>(
  dbFilePath: string,
  createInitialState: () => TState
): JsonFileDatabase<TState> {
  const resolvedPath = path.resolve(dbFilePath);
  const parentDir = path.dirname(resolvedPath);
  const backupsDir = path.join(parentDir, 'backups');
  fs.mkdirSync(parentDir, { recursive: true });
  fs.mkdirSync(backupsDir, { recursive: true });

  let state: TState;
  let revision = 0;
  let txTail: Promise<void> = Promise.resolve();

  if (fs.existsSync(resolvedPath)) {
    try {
      const raw = fs.readFileSync(resolvedPath, 'utf8');
      state = JSON.parse(raw) as TState;
      revision = 1;
    } catch {
      // Preserve corrupt file for forensic recovery before initializing fresh state
      const quarantineName = `corrupt-${Date.now()}-${path.basename(resolvedPath)}`;
      try {
        fs.copyFileSync(resolvedPath, path.join(backupsDir, quarantineName));
      } catch {
        // Best-effort quarantine
      }
      state = createInitialState();
      atomicWriteJson(resolvedPath, JSON.stringify(state, null, 2));
      revision = 1;
    }
  } else {
    state = createInitialState();
    atomicWriteJson(resolvedPath, JSON.stringify(state, null, 2));
    revision = 1;
  }

  const commitState = (nextState: TState) => {
    const serialized = JSON.stringify(nextState, null, 2);
    atomicWriteJson(resolvedPath, serialized);
    state = nextState;
    revision += 1;
  };

  const updateSync = <TResult>(mutator: (draft: TState) => TResult): TResult => {
    // Transactional copy-on-write: if mutator throws, live state remains completely untouched
    const draft = structuredClone(state);
    const result = mutator(draft);
    commitState(draft);
    return result;
  };

  const transact = <TResult>(
    mutator: (draft: TState) => TResult | Promise<TResult>
  ): Promise<TResult> => {
    const run = txTail.then(async () => {
      const draft = structuredClone(state);
      const result = await mutator(draft);
      commitState(draft);
      return result;
    });
    // Ensure queue continues even if a single transaction rejects
    txTail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };

  const createBackup = (label?: string): BackupSnapshotResult => {
    fs.mkdirSync(backupsDir, { recursive: true });
    const createdAt = new Date().toISOString();
    const safeLabel = (label ?? 'snapshot').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'snapshot';
    const backupId = `bkp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const filename = `${backupId}-${safeLabel}.json`;
    const absolutePath = resolveConfinedPath(backupsDir, filename);
    const payload = JSON.stringify(state, null, 2);
    atomicWriteJson(absolutePath, payload);
    const sha256 = sha256Hex(payload);
    atomicWriteJson(
      resolveConfinedPath(backupsDir, `${filename}.sha256`),
      JSON.stringify({ backupId, filename, createdAt, revision, sha256 }, null, 2)
    );
    return {
      backupId,
      filename,
      absolutePath,
      createdAt,
      sizeBytes: Buffer.byteLength(payload, 'utf8'),
      sha256,
      revision,
    };
  };

  const verifyBackup = (
    backupFilename: string,
    expectedSha256?: string
  ): BackupVerificationResult => {
    try {
      const targetPath = resolveConfinedPath(backupsDir, backupFilename);
      if (!fs.existsSync(targetPath)) {
        return { valid: false, error: 'Backup file does not exist.' };
      }
      const raw = fs.readFileSync(targetPath, 'utf8');
      const actualHash = sha256Hex(raw);
      const sidecarPath = resolveConfinedPath(backupsDir, `${backupFilename}.sha256`);

      if (expectedSha256) {
        const a = Buffer.from(actualHash, 'utf8');
        const b = Buffer.from(expectedSha256.trim().toLowerCase(), 'utf8');
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return { valid: false, sha256: actualHash, error: 'Backup SHA-256 checksum mismatch.' };
        }
      } else if (fs.existsSync(sidecarPath)) {
        const meta = JSON.parse(fs.readFileSync(sidecarPath, 'utf8')) as { sha256?: string };
        if (meta.sha256) {
          const a = Buffer.from(actualHash, 'utf8');
          const b = Buffer.from(meta.sha256, 'utf8');
          if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            return {
              valid: false,
              sha256: actualHash,
              error: 'Backup file failed sidecar SHA-256 integrity verification.',
            };
          }
        }
      }

      // Verify valid JSON structure
      JSON.parse(raw);
      return {
        valid: true,
        sha256: actualHash,
        sizeBytes: Buffer.byteLength(raw, 'utf8'),
      };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : 'Failed to verify backup.',
      };
    }
  };

  const restoreBackup = (backupFilename: string, expectedSha256?: string) => {
    const check = verifyBackup(backupFilename, expectedSha256);
    if (!check.valid || !check.sha256) {
      throw new Error(check.error ?? 'Backup verification failed.');
    }
    // Create a safety pre-restore snapshot so restore is never destructive
    createBackup('pre-restore');
    const targetPath = resolveConfinedPath(backupsDir, backupFilename);
    const raw = fs.readFileSync(targetPath, 'utf8');
    const parsed = JSON.parse(raw) as TState;
    commitState(parsed);
    return { restoredRevision: revision, sha256: check.sha256 };
  };

  const listBackups = () => {
    if (!fs.existsSync(backupsDir)) return [];
    return fs
      .readdirSync(backupsDir)
      .filter((name) => name.endsWith('.json') && !name.endsWith('.sha256'))
      .map((filename) => {
        const st = fs.statSync(resolveConfinedPath(backupsDir, filename));
        return {
          filename,
          sizeBytes: st.size,
          modifiedAt: st.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  };

  return {
    read: () => state,
    update: updateSync,
    transact,
    getRevision: () => revision,
    getFilePath: () => resolvedPath,
    createBackup,
    verifyBackup,
    restoreBackup,
    listBackups,
  };
}
