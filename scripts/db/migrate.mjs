#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

export const MIGRATION_009_TARGET_TABLES = Object.freeze([
  'audit_action_catalog',
  'platform_plans',
  'subscriptions',
  'organizations',
]);

export const MIGRATION_009_TEMP_POLICY_NAME = '_deploy_009_migrator';
export const MIGRATION_ADVISORY_LOCK_NS = 'focus_rewards_schema_migrations';
export const EXPECTED_MIGRATION_SESSION_USER = 'focus_migrate_service';
export const DEFAULT_STATEMENT_TIMEOUT_MS = 120_000;
export const DEFAULT_LOCK_TIMEOUT_MS = 15_000;

/**
 * Redacts credentials (username/password/sensitive query parameters) from any
 * PostgreSQL connection URI or error message before logging.
 */
export function redactConnectionString(input) {
  if (!input || typeof input !== 'string') return '';
  let sanitized = input.replace(
    /((?:postgres(?:ql)?):\/\/)([^:/\s@]+)(?::([^/\s@]*))?@/gi,
    '$1$2:***@'
  );
  sanitized = sanitized.replace(
    /([?&](?:password|token|secret|apikey|api_key|sslpassword)=)([^&\s]+)/gi,
    '$1***'
  );
  return sanitized;
}

export function parsePostgresUri(rawUri) {
  try {
    const parsed = new URL(rawUri);
    return {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      pathname: parsed.pathname,
      searchParams: parsed.searchParams,
    };
  } catch (err) {
    // Support libpq/pg Unix-socket URIs with userinfo and empty authority:
    // e.g. postgresql://user:pass@/dbname?host=/cloudsql/project:region:instance
    const emptyAuthMatch = rawUri.match(/^(postgres(?:ql)?:\/\/[^/@#?]+@)(\/.*)$/i);
    if (!emptyAuthMatch) {
      throw err;
    }
    const parsed = new URL(`${emptyAuthMatch[1]}localhost${emptyAuthMatch[2]}`);
    return {
      protocol: parsed.protocol,
      hostname: '',
      pathname: parsed.pathname,
      searchParams: parsed.searchParams,
    };
  }
}

export function validateTimeoutMs(rawValue, fallbackMs, label) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return fallbackMs;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < 1000 || parsed > 1_800_000) {
    throw new Error(
      `Invalid ${label}: expected integer milliseconds between 1000 and 1800000, received "${String(rawValue)}".`
    );
  }
  return parsed;
}

export function isLoopbackOrSocketHost(hostname) {
  if (!hostname) return true;
  const norm = hostname.trim().toLowerCase();
  return (
    norm === 'localhost' ||
    norm === '127.0.0.1' ||
    norm === '::1' ||
    norm === '[::1]' ||
    norm.startsWith('/')
  );
}

/**
 * Strictly requires DATABASE_URL_MIGRATOR. Refuses silent fallback to
 * DATABASE_URL so migrations never accidentally connect as app/runtime/superuser roles.
 */
export function getMigrationConnectionString(env = process.env) {
  const raw = env?.DATABASE_URL_MIGRATOR;
  if (!raw || typeof raw !== 'string' || raw.trim() === '') {
    throw new Error(
      'Missing DATABASE_URL_MIGRATOR environment variable. Silent fallback to DATABASE_URL is disabled; migrations must connect strictly as focus_migrate_service.'
    );
  }
  const trimmed = raw.trim();
  let parsed;
  try {
    parsed = parsePostgresUri(trimmed);
  } catch {
    throw new Error(
      `Invalid DATABASE_URL_MIGRATOR format (${redactConnectionString(trimmed)}). Expected a valid postgresql:// URI.`
    );
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error(`Invalid DATABASE_URL_MIGRATOR protocol "${parsed.protocol}". Expected postgresql://.`);
  }
  return trimmed;
}

const MIGRATION_SSL_QUERY_PARAMS = new Set([
  'ssl',
  'sslmode',
  'sslrootcert',
  'sslcert',
  'sslkey',
  'uselibpqcompat',
]);

export function stripMigrationSslParams(rawUri) {
  const hashIdx = rawUri.indexOf('#');
  const fragment = hashIdx >= 0 ? rawUri.slice(hashIdx) : '';
  const withoutHash = hashIdx >= 0 ? rawUri.slice(0, hashIdx) : rawUri;
  const queryIdx = withoutHash.indexOf('?');
  if (queryIdx < 0) return rawUri;

  const base = withoutHash.slice(0, queryIdx);
  const query = withoutHash.slice(queryIdx + 1);
  if (!query) return `${base}${fragment}`;

  const kept = [];
  for (const part of query.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const rawKey = eqIdx >= 0 ? part.slice(0, eqIdx) : part;
    let decodedKey = rawKey;
    try {
      decodedKey = decodeURIComponent(rawKey);
    } catch {
      // Keep original key
    }
    if (!MIGRATION_SSL_QUERY_PARAMS.has(decodedKey.trim().toLowerCase())) {
      kept.push(part);
    }
  }
  return kept.length > 0 ? `${base}?${kept.join('&')}${fragment}` : `${base}${fragment}`;
}

function normalizePemCertificate(raw) {
  let trimmed = String(raw).trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed.replace(/\\n/g, '\n').replace(/\r\n/g, '\n');
}

function resolveMigrationSslCa(parsed, env) {
  if (env?.DATABASE_SSL_CA && String(env.DATABASE_SSL_CA).trim()) {
    return normalizePemCertificate(env.DATABASE_SSL_CA);
  }
  const caPath = String(
    env?.DATABASE_SSL_CA_PATH || env?.PGSSLROOTCERT || parsed.searchParams.get('sslrootcert') || ''
  ).trim();
  if (caPath && caPath.toLowerCase() !== 'system') {
    if (!fs.existsSync(caPath)) {
      throw new Error(
        `SSL CA certificate file not found at "${caPath}". Check DATABASE_SSL_CA_PATH, PGSSLROOTCERT, or sslrootcert.`
      );
    }
    return normalizePemCertificate(fs.readFileSync(caPath, 'utf8'));
  }
  return undefined;
}

/**
 * Enforces TLS verification for remote PostgreSQL hosts while allowing local
 * Auth Proxy / loopback connections when explicitly loopback or socket-based.
 */
export function resolveMigrationSslConfig(connectionString, env = process.env) {
  let parsed;
  try {
    parsed = parsePostgresUri(connectionString);
  } catch {
    throw new Error('Cannot resolve SSL configuration from malformed migration connection string.');
  }

  const host = parsed.searchParams.get('host') || parsed.hostname || '';
  const isLocal = isLoopbackOrSocketHost(host);
  const sslMode = (parsed.searchParams.get('sslmode') || env?.PGSSLMODE || '').trim().toLowerCase();
  const envSsl = String(env?.DATABASE_SSL || '').trim().toLowerCase();
  const envSslDisable = envSsl === 'false';
  const ca = resolveMigrationSslCa(parsed, env);

  if (!isLocal) {
    if (sslMode === 'disable' || sslMode === 'allow' || envSslDisable) {
      throw new Error(
        `Security error: TLS/SSL cannot be disabled for non-local migration host "${host}" (${redactConnectionString(connectionString)}).`
      );
    }
    const explicitVerify = sslMode === 'verify-ca' || sslMode === 'verify-full';
    const explicitNoVerify =
      !explicitVerify &&
      (envSsl === 'no-verify' ||
        String(env?.DATABASE_SSL_REJECT_UNAUTHORIZED || '').trim().toLowerCase() === 'false' ||
        sslMode === 'no-verify');

    if (explicitNoVerify) {
      return ca ? { rejectUnauthorized: false, ca } : { rejectUnauthorized: false };
    }
    return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
  }

  if (sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full' || envSsl === 'true') {
    return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
  }

  return false;
}

export function buildMigrationPoolConfig(connectionString, env = process.env) {
  const statementTimeoutMs = validateTimeoutMs(
    env?.MIGRATION_STATEMENT_TIMEOUT_MS,
    DEFAULT_STATEMENT_TIMEOUT_MS,
    'MIGRATION_STATEMENT_TIMEOUT_MS'
  );
  const lockTimeoutMs = validateTimeoutMs(
    env?.MIGRATION_LOCK_TIMEOUT_MS,
    DEFAULT_LOCK_TIMEOUT_MS,
    'MIGRATION_LOCK_TIMEOUT_MS'
  );

  return {
    connectionString: stripMigrationSslParams(connectionString),
    max: 1,
    ssl: resolveMigrationSslConfig(connectionString, env),
    statement_timeout: statementTimeoutMs,
    lock_timeout: lockTimeoutMs,
  };
}

/**
 * Masks comments, single-quoted strings, and dollar-quoted blocks with spaces
 * while preserving exact character indices and line numbers. This allows reliable
 * detection of top-level SQL transaction boundaries without false-positives on
 * PL/pgSQL `DO $$ BEGIN ... END $$;` blocks or SQL comments.
 */
export function maskNonTopLevelSql(sql) {
  const chars = sql.split('');
  const out = new Array(chars.length).fill(' ');
  const len = sql.length;
  let i = 0;

  while (i < len) {
    const ch = sql[i];
    const next = i + 1 < len ? sql[i + 1] : '';

    // Line comment: -- ... \n
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n') i++;
      continue;
    }

    // Block comment (supports PostgreSQL nested /* ... */ comments)
    if (ch === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < len && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth--;
          i += 2;
        } else {
          if (sql[i] === '\n') out[i] = '\n';
          i++;
        }
      }
      continue;
    }

    // Single-quoted string literal ('...' with '' escape)
    if (ch === "'") {
      i++;
      while (i < len) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
        } else if (sql[i] === "'") {
          i++;
          break;
        } else {
          if (sql[i] === '\n') out[i] = '\n';
          i++;
        }
      }
      continue;
    }

    // Double-quoted identifier ("..." with "" escape)
    if (ch === '"') {
      out[i++] = ch;
      while (i < len) {
        out[i] = sql[i];
        if (sql[i] === '"' && sql[i + 1] === '"') {
          i++;
          out[i] = sql[i];
          i++;
        } else if (sql[i] === '"') {
          i++;
          break;
        } else {
          i++;
        }
      }
      continue;
    }

    // Dollar-quoted literal/block: $$...$$ or $tag$...$tag$
    if (ch === '$') {
      const tagMatch = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (tagMatch) {
        const tag = tagMatch[0];
        const endIdx = sql.indexOf(tag, i + tag.length);
        if (endIdx === -1) {
          throw new Error(`Unterminated dollar-quoted block starting at offset ${i}`);
        }
        for (let k = i; k < endIdx + tag.length; k++) {
          if (sql[k] === '\n') out[k] = '\n';
        }
        i = endIdx + tag.length;
        continue;
      }
    }

    out[i] = ch;
    i++;
  }

  return out.join('');
}

/**
 * Strips ONLY the outer file-boundary `BEGIN;` and `COMMIT;` from a migration script
 * while preserving every comment and statement of its inner logical body verbatim,
 * and rejects any nested top-level transaction control statement (`BEGIN`, `COMMIT`,
 * `ROLLBACK`, `START TRANSACTION`, `SAVEPOINT`).
 */
export function stripOuterSqlTransactionBoundaries(rawSql, label = 'migration.sql') {
  const masked = maskNonTopLevelSql(rawSql);
  const beginMatch = masked.match(/^\s*BEGIN\s*;/i);
  if (!beginMatch) {
    throw new Error(`${label}: expected outer opening "BEGIN;" transaction boundary.`);
  }

  const startOffset = beginMatch[0].length;
  const endTailMatch = masked.slice(startOffset).match(/\bCOMMIT\s*;\s*$/i);
  if (!endTailMatch) {
    throw new Error(`${label}: expected outer closing "COMMIT;" transaction boundary.`);
  }

  const endOffset = masked.length - endTailMatch[0].length;
  const innerRaw = rawSql.slice(startOffset, endOffset).trim();
  const innerMasked = masked.slice(startOffset, endOffset);

  const forbiddenTopLevel = innerMasked.match(
    /\b(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION|SAVEPOINT|RELEASE\s+SAVEPOINT)\b/i
  );
  if (forbiddenTopLevel) {
    throw new Error(
      `${label}: forbidden nested top-level transaction control keyword "${forbiddenTopLevel[1]}" detected inside migration body.`
    );
  }

  return innerRaw;
}

/**
 * Generates the fail-closed PostgreSQL 16 atomic wrapper for Migration 009
 * WITHOUT modifying `migrations/009_subscription_integrity_alignment.sql`.
 */
export function buildMigration009AtomicSql(raw009Sql) {
  const inner009Sql = stripOuterSqlTransactionBoundaries(
    raw009Sql,
    '009_subscription_integrity_alignment.sql'
  );

  const tableListSql = MIGRATION_009_TARGET_TABLES.map((t) => `'${t}'`).join(', ');
  const createTempPoliciesSql = MIGRATION_009_TARGET_TABLES.map(
    (tbl) => `DROP POLICY IF EXISTS ${MIGRATION_009_TEMP_POLICY_NAME} ON public.${tbl};
CREATE POLICY ${MIGRATION_009_TEMP_POLICY_NAME} ON public.${tbl}
  AS PERMISSIVE
  FOR ALL
  TO focus_migrator
  USING (CURRENT_USER = 'focus_migrator')
  WITH CHECK (CURRENT_USER = 'focus_migrator');`
  ).join('\n\n');

  const dropTempPoliciesSql = MIGRATION_009_TARGET_TABLES.map(
    (tbl) => `DROP POLICY IF EXISTS ${MIGRATION_009_TEMP_POLICY_NAME} ON public.${tbl};`
  ).join('\n');

  return `-- Atomic PostgreSQL 16 Wrapper for Unmodified Migration 009
BEGIN;

SELECT pg_advisory_xact_lock(hashtext('${MIGRATION_ADVISORY_LOCK_NS}')::BIGINT);
SET LOCAL ROLE focus_migrator;

DO $$
DECLARE
  v_missing_rls TEXT;
BEGIN
  IF CURRENT_USER <> 'focus_migrator' THEN
    RAISE EXCEPTION 'Migration 009 wrapper must execute as focus_migrator (current role: %)', CURRENT_USER;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = 8) THEN
    RAISE EXCEPTION 'Migration 008 prerequisite missing from schema_migrations before Migration 009.';
  END IF;

  SELECT string_agg(req.tbl, ', ')
  INTO v_missing_rls
  FROM unnest(ARRAY[${tableListSql}]) AS req(tbl)
  LEFT JOIN pg_class c
    ON c.relname = req.tbl
   AND c.relnamespace = 'public'::regnamespace
   AND c.relkind IN ('r', 'p')
  WHERE c.oid IS NULL
     OR c.relrowsecurity = FALSE
     OR c.relforcerowsecurity = FALSE;

  IF v_missing_rls IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 009 pre-check failed: tables missing ENABLE/FORCE ROW LEVEL SECURITY: %', v_missing_rls;
  END IF;
END $$;

${createTempPoliciesSql}

-- === BEGIN UNMODIFIED LOGICAL BODY OF 009_subscription_integrity_alignment.sql ===
${inner009Sql}
-- === END UNMODIFIED LOGICAL BODY OF 009_subscription_integrity_alignment.sql ===

${dropTempPoliciesSql}

DO $$
DECLARE
  v_leftover_deploy_policies TEXT;
BEGIN
  SELECT string_agg(schemaname || '.' || tablename || '.' || policyname, ', ')
  INTO v_leftover_deploy_policies
  FROM pg_policies
  WHERE schemaname = 'public'
    AND policyname LIKE '\\_deploy\\_%' ESCAPE '\\';

  IF v_leftover_deploy_policies IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 009 post-cleanup failed: temporary deploy policies remain: %', v_leftover_deploy_policies;
  END IF;
END $$;

COMMIT;
`;
}

/**
 * Generates the fail-closed atomic wrapper for unmodified Migration 007
 * WITHOUT modifying `migrations/007_security_roles_preauth_and_privacy.sql`
 * (preserving its immutable SHA-256 checksum in `scripts/db/migrations.sha256`).
 *
 * Earlier deployments may have created legacy `public.focus_runtime_state`
 * before Migration 007 ran (without RLS). This idempotently enables and forces
 * Row-Level Security and revokes PUBLIC/runtime/definer grants on that table
 * strictly when it already exists, preserving all rows for Migration 016's
 * non-destructive forensic transition and decommission.
 */
export function buildMigration007AtomicSql(raw007Sql) {
  const inner007Sql = stripOuterSqlTransactionBoundaries(
    raw007Sql,
    '007_security_roles_preauth_and_privacy.sql'
  );

  return `-- Atomic PostgreSQL 16 Wrapper for 007_security_roles_preauth_and_privacy.sql
BEGIN;

SELECT pg_advisory_xact_lock(hashtext('${MIGRATION_ADVISORY_LOCK_NS}')::BIGINT);
SET LOCAL ROLE focus_migrator;

-- Fail-closed RLS hardening for pre-existing legacy focus_runtime_state (no-op on fresh DBs).
DO $$
BEGIN
  IF to_regclass('public.focus_runtime_state') IS NOT NULL THEN
    ALTER TABLE public.focus_runtime_state ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.focus_runtime_state FORCE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.focus_runtime_state FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;
  END IF;
END $$;

${inner007Sql}

COMMIT;
`;
}

/**
 * Wraps a standard migration (`001`–`006`, `008`, `010`+) in a single atomic transaction
 * with `pg_advisory_xact_lock` and `SET LOCAL ROLE focus_migrator`.
 */
export function buildStandardAtomicMigrationSql(rawSql, filename) {
  const innerSql = stripOuterSqlTransactionBoundaries(rawSql, filename);
  return `-- Atomic PostgreSQL 16 Wrapper for ${filename}
BEGIN;

SELECT pg_advisory_xact_lock(hashtext('${MIGRATION_ADVISORY_LOCK_NS}')::BIGINT);
SET LOCAL ROLE focus_migrator;

${innerSql}

COMMIT;
`;
}

export function discoverMigrationFiles(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => /^\d{3}_.+\.sql$/i.test(f))
    .sort((a, b) => a.localeCompare(b));

  const parsed = files.map((filename) => {
    const version = Number.parseInt(filename.slice(0, 3), 10);
    return {
      version,
      filename,
      fullPath: path.join(migrationsDir, filename),
      requires007LegacyStateRlsGuard: version === 7,
      requires009TemporaryPolicyWrapper: version === 9,
    };
  });

  for (let i = 0; i < parsed.length; i++) {
    const expectedVersion = i + 1;
    if (parsed[i].version !== expectedVersion) {
      throw new Error(
        `Non-contiguous migration version at index ${i}: expected ${String(expectedVersion).padStart(3, '0')}, found ${parsed[i].filename}`
      );
    }
  }

  return parsed;
}

export function buildMigrationExecutionPlan(migrationsDir = DEFAULT_MIGRATIONS_DIR, maxVersion = Infinity) {
  const discovered = discoverMigrationFiles(migrationsDir).filter((m) => m.version <= maxVersion);
  return discovered.map((entry) => {
    const rawSql = fs.readFileSync(entry.fullPath, 'utf8');
    const executableSql = entry.requires009TemporaryPolicyWrapper
      ? buildMigration009AtomicSql(rawSql)
      : entry.requires007LegacyStateRlsGuard
      ? buildMigration007AtomicSql(rawSql)
      : buildStandardAtomicMigrationSql(rawSql, entry.filename);

    return {
      ...entry,
      executableSql,
    };
  });
}

export async function executeMigrationPlan({
  client,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  maxVersion = Infinity,
  statementTimeoutMs = DEFAULT_STATEMENT_TIMEOUT_MS,
  lockTimeoutMs = DEFAULT_LOCK_TIMEOUT_MS,
  log = (msg) => process.stdout.write(msg),
}) {
  if (!client || typeof client.query !== 'function') {
    throw new Error('executeMigrationPlan requires a connected PostgreSQL client.');
  }

  const stmtTimeout = validateTimeoutMs(statementTimeoutMs, DEFAULT_STATEMENT_TIMEOUT_MS, 'statementTimeoutMs');
  const lockTimeout = validateTimeoutMs(lockTimeoutMs, DEFAULT_LOCK_TIMEOUT_MS, 'lockTimeoutMs');

  const plan = buildMigrationExecutionPlan(migrationsDir, maxVersion);
  const applied = [];
  const skipped = [];
  let lockAcquired = false;

  const readAppliedVersionsUnderLock = async () => {
    const versions = new Set();
    const tblCheck = await client.query(`SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists`);
    if (tblCheck.rows[0]?.exists) {
      const existing = await client.query(`SELECT version FROM public.schema_migrations ORDER BY version ASC`);
      for (const row of existing.rows) {
        versions.add(Number(row.version));
      }
    }
    return versions;
  };

  try {
    // 1. Enforce bounded session statement and lock timeouts on this migration connection.
    await client.query(`SET statement_timeout = '${stmtTimeout}ms';`);
    await client.query(`SET lock_timeout = '${lockTimeout}ms';`);

    // 2. Verify connected login role BEFORE acquiring locks or mutating anything:
    //    must connect strictly as focus_migrate_service and BOTH login & target roles
    //    must remain NOSUPERUSER NOBYPASSRLS.
    const preRoleCheck = await client.query(
      `SELECT SESSION_USER AS session_user,
              CURRENT_USER AS current_user,
              (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = SESSION_USER) AS session_unsafe_attrs,
              (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = 'focus_migrator') AS migrator_unsafe_attrs`
    );
    const preRow = preRoleCheck.rows[0];
    if (preRow?.session_user !== EXPECTED_MIGRATION_SESSION_USER) {
      throw new Error(
        `Security check failed: migrations must connect as SESSION_USER ${EXPECTED_MIGRATION_SESSION_USER}; got ${preRow?.session_user}`
      );
    }
    if (preRow?.session_unsafe_attrs) {
      throw new Error(
        `Security check failed: login role ${EXPECTED_MIGRATION_SESSION_USER} must remain NOSUPERUSER NOBYPASSRLS.`
      );
    }
    if (preRow?.migrator_unsafe_attrs) {
      throw new Error('Security check failed: focus_migrator must remain NOSUPERUSER NOBYPASSRLS.');
    }

    // 3. Acquire session-level advisory lock strictly BEFORE inspecting schema_migrations so
    //    concurrent runners cannot cache a stale appliedVersions snapshot before another commits.
    await client.query(`SELECT pg_advisory_lock(hashtext($1)::BIGINT);`, [MIGRATION_ADVISORY_LOCK_NS]);
    lockAcquired = true;

    // 4. Assume focus_migrator up front so schema_migrations SELECT passes FORCE RLS, then verify again.
    await client.query('SET ROLE focus_migrator;');

    const roleCheck = await client.query(
      `SELECT SESSION_USER AS session_user,
              CURRENT_USER AS current_user,
              (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = 'focus_migrator') AS unsafe_attrs`
    );
    const postRow = roleCheck.rows[0];
    if (postRow?.session_user !== EXPECTED_MIGRATION_SESSION_USER) {
      throw new Error(
        `Security check failed: unexpected SESSION_USER ${postRow?.session_user} after SET ROLE.`
      );
    }
    if (postRow?.current_user !== 'focus_migrator') {
      throw new Error(`Connected migration role must assume focus_migrator; got ${postRow?.current_user}`);
    }
    if (postRow?.unsafe_attrs) {
      throw new Error('Security check failed: focus_migrator must remain NOSUPERUSER NOBYPASSRLS.');
    }

    // 5. Authoritative read of committed migrations strictly AFTER acquiring the advisory lock.
    let appliedVersions = await readAppliedVersionsUnderLock();

    for (const step of plan) {
      if (appliedVersions.has(step.version)) {
        log(`[skip] Migration ${step.version} (${step.filename}) already recorded.\n`);
        skipped.push(step.version);
        continue;
      }

      log(
        `[apply] Migration ${step.version} (${step.filename})${
          step.requires009TemporaryPolicyWrapper
            ? ' [atomic _deploy_009_migrator wrapper]'
            : step.requires007LegacyStateRlsGuard
            ? ' [atomic legacy focus_runtime_state RLS guard]'
            : ''
        }...\n`
      );
      try {
        await client.query(step.executableSql);
      } catch (err) {
        await client.query('ROLLBACK;').catch(() => {});
        const msg = redactConnectionString(err instanceof Error ? err.message : String(err));
        throw new Error(`Migration ${step.filename} failed and rolled back cleanly: ${msg}`);
      }

      // Refresh from DB while still holding the session lock
      appliedVersions = await readAppliedVersionsUnderLock();
      applied.push(step.version);
    }

    // 6. Final safety assertion on the connection while still holding the lock
    const leftover = await client.query(
      `SELECT schemaname || '.' || tablename || '.' || policyname AS fq_policy
       FROM pg_policies
       WHERE schemaname = 'public' AND policyname LIKE '\\_deploy\\_%' ESCAPE '\\'`
    );
    if (leftover.rows.length > 0) {
      throw new Error(
        `Unexpected temporary _deploy_* policies present after migration run: ${leftover.rows.map((r) => r.fq_policy).join(', ')}`
      );
    }

    log('[done] All planned migrations verified and applied atomically.\n');
    return { applied, skipped };
  } finally {
    if (lockAcquired) {
      await client
        .query(`SELECT pg_advisory_unlock(hashtext($1)::BIGINT);`, [MIGRATION_ADVISORY_LOCK_NS])
        .catch(() => {});
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRunPlan = args.includes('--plan') || args.includes('--verify-only');
  const print009 = args.includes('--print-009-wrapper');
  const targetArg = args.find((a) => a.startsWith('--target='));
  const maxVersion = targetArg ? Number.parseInt(targetArg.split('=')[1], 10) : Infinity;

  if (Number.isNaN(maxVersion)) {
    throw new Error(`Invalid --target argument: ${targetArg}`);
  }

  const plan = buildMigrationExecutionPlan(DEFAULT_MIGRATIONS_DIR, maxVersion);

  if (print009) {
    const m009 = plan.find((m) => m.version === 9);
    if (!m009) {
      throw new Error('Migration 009 not found in planned sequence.');
    }
    process.stdout.write(m009.executableSql);
    return;
  }

  if (dryRunPlan) {
    const summary = plan.map((m) => ({
      version: m.version,
      filename: m.filename,
      mode: m.requires009TemporaryPolicyWrapper
        ? 'atomic_temp_focus_migrator_policy_wrapper'
        : m.requires007LegacyStateRlsGuard
        ? 'atomic_legacy_state_rls_guard_wrapper'
        : 'atomic_standard_transaction',
      bytes: Buffer.byteLength(m.executableSql, 'utf8'),
    }));
    process.stdout.write(`${JSON.stringify({ ok: true, mode: 'plan-only', migrations: summary }, null, 2)}\n`);
    return;
  }

  const connectionString = getMigrationConnectionString(process.env);
  const poolConfig = buildMigrationPoolConfig(connectionString, process.env);
  const pool = new pg.Pool(poolConfig);
  const client = await pool.connect();

  try {
    await executeMigrationPlan({
      client,
      migrationsDir: DEFAULT_MIGRATIONS_DIR,
      maxVersion,
      statementTimeoutMs: poolConfig.statement_timeout,
      lockTimeoutMs: poolConfig.lock_timeout,
    });
  } finally {
    client.release();
    await pool.end();
  }
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isEntrypoint) {
  main().catch((err) => {
    const msg = redactConnectionString(err instanceof Error ? err.stack ?? err.message : String(err));
    process.stderr.write(`${msg}\n`);
    process.exitCode = 1;
  });
}
