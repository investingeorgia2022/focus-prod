import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  DEFAULT_LOCK_TIMEOUT_MS,
  DEFAULT_STATEMENT_TIMEOUT_MS,
  EXPECTED_MIGRATION_SESSION_USER,
  MIGRATION_ADVISORY_LOCK_NS,
  buildMigrationExecutionPlan,
  buildMigrationPoolConfig,
  executeMigrationPlan,
  getMigrationConnectionString,
  redactConnectionString,
  resolveMigrationSslConfig,
} from '../../../scripts/db/migrate.mjs';
import {
  assertDisposableTestDatabase,
  createAsyncBarrier,
  getWebhookConnectionString,
  runConcurrentMigrationHarness,
  runConcurrentWebhookDuplicateTxHarness,
} from '../../../scripts/db/tests/012_two_session_concurrency_harness.mjs';

const ROOT_DIR = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'migrations');
const VALIDATION_SQL_PATH = path.join(ROOT_DIR, 'scripts/db/tests/010_stage2b1_security_validation.sql');
const HARNESS_PATH = path.join(ROOT_DIR, 'scripts/db/tests/012_two_session_concurrency_harness.mjs');

/**
 * Extracts the exact SQL body of `CREATE OR REPLACE FUNCTION public.<fnName>(...) ... AS $$ ... $$;`
 * so static security audits verify guards inside the exact function scope rather than arbitrary substrings.
 */
function extractFunctionBody(sql: string, fnName: string): string {
  const escaped = fnName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startRegex = new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${escaped}\\s*\\(`, 'i');
  const match = startRegex.exec(sql);
  assert.ok(match, `Missing CREATE OR REPLACE FUNCTION public.${fnName}(...)`);
  const startIdx = match.index;
  const asDollarIdx = sql.indexOf('AS $$', startIdx);
  assert.ok(asDollarIdx !== -1, `Missing AS $$ delimiter for public.${fnName}`);
  const endIdx = sql.indexOf('$$;', asDollarIdx + 5);
  assert.ok(endIdx !== -1, `Missing closing $$; delimiter for public.${fnName}`);
  return sql.slice(startIdx, endIdx + 3);
}

/**
 * Simulates a shared PostgreSQL 16 cluster with session-level advisory locking,
 * SESSION_USER / pg_roles security enforcement, bounded timeouts, and schema_migrations commits.
 */
function createSimulatedPgCluster(
  initialAppliedVersions: number[],
  opts?: {
    failOnVersion?: number;
    sessionUser?: string;
    sessionUnsafeAttrs?: boolean;
    migratorUnsafeAttrs?: boolean;
  }
) {
  const committedVersions = new Set<number>(initialAppliedVersions);
  const executionCounts = new Map<number, number>();
  let lockHolder: string | null = null;
  const lockWaiters: Array<() => void> = [];
  const sessionUser = opts?.sessionUser ?? EXPECTED_MIGRATION_SESSION_USER;
  const sessionUnsafeAttrs = opts?.sessionUnsafeAttrs ?? false;
  const migratorUnsafeAttrs = opts?.migratorUnsafeAttrs ?? false;

  const acquireAdvisoryLock = async (runnerName: string) => {
    while (lockHolder !== null) {
      await new Promise<void>((resolve) => lockWaiters.push(resolve));
    }
    lockHolder = runnerName;
  };

  const releaseAdvisoryLock = (runnerName: string) => {
    if (lockHolder === runnerName) {
      lockHolder = null;
      const next = lockWaiters.shift();
      if (next) next();
    }
  };

  const createClient = (runnerName: string) => {
    const queryLog: string[] = [];
    let currentRole = sessionUser;

    return {
      queryLog,
      async query(sql: string, params?: unknown[]) {
        const trimmed = sql.trim();

        const stmtTimeoutMatch = trimmed.match(/^SET\s+statement_timeout\s*=\s*'(\d+ms)';$/i);
        if (stmtTimeoutMatch) {
          queryLog.push(`SET_STATEMENT_TIMEOUT:${stmtTimeoutMatch[1]}`);
          return { rows: [] };
        }

        const lockTimeoutMatch = trimmed.match(/^SET\s+lock_timeout\s*=\s*'(\d+ms)';$/i);
        if (lockTimeoutMatch) {
          queryLog.push(`SET_LOCK_TIMEOUT:${lockTimeoutMatch[1]}`);
          return { rows: [] };
        }

        if (trimmed.includes('AS session_unsafe_attrs') && trimmed.includes('AS migrator_unsafe_attrs')) {
          queryLog.push('PRE_ROLE_CHECK');
          return {
            rows: [
              {
                session_user: sessionUser,
                current_user: currentRole,
                session_unsafe_attrs: sessionUnsafeAttrs,
                migrator_unsafe_attrs: migratorUnsafeAttrs,
              },
            ],
          };
        }

        if (trimmed.startsWith('SELECT pg_advisory_lock(')) {
          assert.equal(params?.[0], MIGRATION_ADVISORY_LOCK_NS);
          queryLog.push('ADVISORY_LOCK');
          await acquireAdvisoryLock(runnerName);
          return { rows: [{ pg_advisory_lock: '' }] };
        }

        if (trimmed.startsWith('SELECT pg_advisory_unlock(')) {
          assert.equal(params?.[0], MIGRATION_ADVISORY_LOCK_NS);
          queryLog.push('ADVISORY_UNLOCK');
          releaseAdvisoryLock(runnerName);
          return { rows: [{ pg_advisory_unlock: true }] };
        }

        if (trimmed === 'SET ROLE focus_migrator;') {
          currentRole = 'focus_migrator';
          queryLog.push('SET_ROLE_MIGRATOR');
          return { rows: [] };
        }

        if (trimmed.includes('AS unsafe_attrs')) {
          queryLog.push('POST_ROLE_CHECK');
          return {
            rows: [
              {
                session_user: sessionUser,
                current_user: currentRole,
                unsafe_attrs: migratorUnsafeAttrs,
              },
            ],
          };
        }

        if (trimmed.includes("to_regclass('public.schema_migrations')")) {
          queryLog.push('CHECK_SCHEMA_MIGRATIONS_EXISTS');
          return { rows: [{ exists: committedVersions.size > 0 }] };
        }

        if (trimmed.startsWith('SELECT version FROM public.schema_migrations')) {
          queryLog.push(`READ_APPLIED:${Array.from(committedVersions).sort((a, b) => a - b).join(',')}`);
          return {
            rows: Array.from(committedVersions)
              .sort((a, b) => a - b)
              .map((version) => ({ version })),
          };
        }

        const applyMatch = trimmed.match(/-- Atomic PostgreSQL 16 Wrapper for (?:Unmodified Migration (\d{3})|(\d{3})_)/);
        if (applyMatch) {
          assert.equal(lockHolder, runnerName, `${runnerName} must hold advisory lock while applying migrations`);
          const version = Number.parseInt(applyMatch[1] ?? applyMatch[2], 10);
          queryLog.push(`APPLY:${version}`);

          await new Promise((resolve) => setTimeout(resolve, 15));

          if (opts?.failOnVersion === version) {
            throw new Error(`Simulated SQL failure on migration ${version}`);
          }

          executionCounts.set(version, (executionCounts.get(version) ?? 0) + 1);
          committedVersions.add(version);
          return { rows: [] };
        }

        if (trimmed === 'ROLLBACK;') {
          queryLog.push('ROLLBACK');
          return { rows: [] };
        }

        if (trimmed.includes('FROM pg_policies')) {
          queryLog.push('CHECK_LEFTOVER_POLICIES');
          return { rows: [] };
        }

        throw new Error(`Unexpected SQL in simulated PG client: ${trimmed.slice(0, 140)}`);
      },
    };
  };

  return {
    committedVersions,
    executionCounts,
    getLockHolder: () => lockHolder,
    createClient,
  };
}

describe('Stage 2B.2 & Stage 2B.2.2 — Concurrency, Webhook Integrity, Migration Runner Hardening & Validation Suite', () => {
  it('01. Migration runner enforces timeouts & role checks, acquires advisory lock BEFORE reading schema_migrations, and handles concurrent races cleanly', async () => {
    const cluster = createSimulatedPgCluster([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const clientA = cluster.createClient('runner-A');
    const clientB = cluster.createClient('runner-B');

    const [resA, resB] = await Promise.all([
      executeMigrationPlan({
        client: clientA,
        migrationsDir: MIGRATIONS_DIR,
        log: () => true,
      }),
      executeMigrationPlan({
        client: clientB,
        migrationsDir: MIGRATIONS_DIR,
        log: () => true,
      }),
    ]);

    assert.deepEqual(clientA.queryLog.slice(0, 4), [
      `SET_STATEMENT_TIMEOUT:${DEFAULT_STATEMENT_TIMEOUT_MS}ms`,
      `SET_LOCK_TIMEOUT:${DEFAULT_LOCK_TIMEOUT_MS}ms`,
      'PRE_ROLE_CHECK',
      'ADVISORY_LOCK',
    ]);
    assert.ok(
      clientA.queryLog.indexOf('ADVISORY_LOCK') <
        clientA.queryLog.findIndex((entry) => entry.startsWith('READ_APPLIED:')),
      'Runner A must acquire advisory lock before reading schema_migrations'
    );
    assert.ok(
      clientB.queryLog.indexOf('ADVISORY_LOCK') <
        clientB.queryLog.findIndex((entry) => entry.startsWith('READ_APPLIED:')),
      'Runner B must acquire advisory lock before reading schema_migrations'
    );

    // Runner A applies 10..18; Runner B waits on advisory lock and skips 1..18 cleanly
    assert.deepEqual(resA.applied, [10, 11, 12, 13, 14, 15, 16, 17, 18]);
    assert.deepEqual(resA.skipped, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.deepEqual(resB.applied, []);
    assert.deepEqual(resB.skipped, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);

    assert.equal(cluster.executionCounts.get(10), 1);
    assert.equal(cluster.executionCounts.get(11), 1);
    assert.equal(cluster.executionCounts.get(12), 1);
    assert.equal(cluster.executionCounts.get(13), 1);
    assert.equal(cluster.executionCounts.get(14), 1);
    assert.equal(cluster.executionCounts.get(15), 1);
    assert.equal(cluster.executionCounts.get(16), 1);
    assert.equal(cluster.getLockHolder(), null, 'Advisory lock must be released cleanly');
    assert.equal(clientA.queryLog.at(-1), 'ADVISORY_UNLOCK');
    assert.equal(clientB.queryLog.at(-1), 'ADVISORY_UNLOCK');
  });

  it('02. Migration runner rolls back cleanly and always releases advisory lock after SQL failure so retries remain safe', async () => {
    const cluster = createSimulatedPgCluster([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], { failOnVersion: 12 });
    const clientFail = cluster.createClient('runner-fail');

    await assert.rejects(
      () =>
        executeMigrationPlan({
          client: clientFail,
          migrationsDir: MIGRATIONS_DIR,
          log: () => true,
        }),
      /failed and rolled back cleanly.*Simulated SQL failure on migration 12/i
    );

    assert.ok(clientFail.queryLog.includes('ROLLBACK'), 'Failed migration step must issue ROLLBACK;');
    assert.equal(clientFail.queryLog.at(-1), 'ADVISORY_UNLOCK', 'Advisory lock must unlock in finally after failure');
    assert.equal(cluster.getLockHolder(), null);
    assert.equal(cluster.committedVersions.has(12), false);

    // Retry succeeds cleanly once transient error is gone
    const retryCluster = createSimulatedPgCluster([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    const clientRetry = retryCluster.createClient('runner-retry');
    const retryRes = await executeMigrationPlan({
      client: clientRetry,
      migrationsDir: MIGRATIONS_DIR,
      log: () => true,
    });
    assert.deepEqual(retryRes.applied, [12, 13, 14, 15, 16, 17, 18]);
    assert.deepEqual(retryRes.skipped, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('03. Hardened migration runner unit tests enforce DATABASE_URL_MIGRATOR, TLS, credential redaction, timeouts & role constraints', async () => {
    // 1. Refuse silent fallback to DATABASE_URL
    assert.throws(
      () =>
        getMigrationConnectionString({
          DATABASE_URL: 'postgresql://postgres:secretPass123@db.example.internal:5432/focus',
        }),
      /Missing DATABASE_URL_MIGRATOR/i
    );

    // 2. Credentials redacted from connection URIs and errors
    const leakedUri = 'postgresql://focus_migrate_service:SuperSecretP@ss!@34.10.20.30:5432/focus?password=abc';
    const redacted = redactConnectionString(leakedUri);
    assert.equal(redacted.includes('SuperSecretP@ss!'), false);
    assert.equal(redacted.includes('=abc'), false);
    assert.ok(redacted.includes('focus_migrate_service:***@'));

    assert.throws(
      () => getMigrationConnectionString({ DATABASE_URL_MIGRATOR: 'not a uri postgres://u:MyHiddenSecret@host' }),
      (err: Error) => !err.message.includes('MyHiddenSecret')
    );

    // 3. Remote TLS enforcement vs loopback proxy allowance
    assert.throws(
      () =>
        resolveMigrationSslConfig(
          'postgresql://focus_migrate_service:pw@10.20.30.40:5432/focus?sslmode=disable',
          {}
        ),
      /TLS\/SSL cannot be disabled for non-local/i
    );
    assert.throws(
      () =>
        resolveMigrationSslConfig('postgresql://focus_migrate_service:pw@10.20.30.40:5432/focus', {
          DATABASE_SSL: 'false',
        }),
      /TLS\/SSL cannot be disabled for non-local/i
    );
    assert.deepEqual(
      resolveMigrationSslConfig('postgresql://focus_migrate_service:pw@34.120.1.5:5432/focus?sslmode=require', {}),
      { rejectUnauthorized: true }
    );
    assert.equal(
      resolveMigrationSslConfig('postgresql://focus_migrate_service:pw@127.0.0.1:5432/focus', {}),
      false
    );

    // 4. Pool timeout validation
    const poolCfg = buildMigrationPoolConfig('postgresql://focus_migrate_service:pw@34.120.1.5:5432/focus', {
      MIGRATION_STATEMENT_TIMEOUT_MS: '60000',
      MIGRATION_LOCK_TIMEOUT_MS: '10000',
    });
    assert.equal(poolCfg.statement_timeout, 60_000);
    assert.equal(poolCfg.lock_timeout, 10_000);
    assert.throws(
      () =>
        buildMigrationPoolConfig('postgresql://focus_migrate_service:pw@127.0.0.1:5432/focus', {
          MIGRATION_STATEMENT_TIMEOUT_MS: '50',
        }),
      /Invalid MIGRATION_STATEMENT_TIMEOUT_MS/i
    );

    // 5. Reject non-focus_migrate_service SESSION_USER and superuser/bypassrls attributes
    const badUserCluster = createSimulatedPgCluster([1, 2, 3], { sessionUser: 'focus_app_service' });
    await assert.rejects(
      () => executeMigrationPlan({ client: badUserCluster.createClient('bad-user'), migrationsDir: MIGRATIONS_DIR, log: () => true }),
      /SESSION_USER focus_migrate_service; got focus_app_service/i
    );

    const badAttrCluster = createSimulatedPgCluster([1, 2, 3], { migratorUnsafeAttrs: true });
    await assert.rejects(
      () => executeMigrationPlan({ client: badAttrCluster.createClient('bad-attr'), migrationsDir: MIGRATIONS_DIR, log: () => true }),
      /must remain NOSUPERUSER NOBYPASSRLS/i
    );
  });

  it('04. Static schema-to-test parser verifies EVERY audit_verify_chain() column in 010_stage2b1_security_validation.sql matches Migration 007 RETURNS TABLE', () => {
    const sql007 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '007_security_roles_preauth_and_privacy.sql'),
      'utf8'
    );
    const valSql = fs.readFileSync(VALIDATION_SQL_PATH, 'utf8');

    const auditFnMatch = sql007.match(
      /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.audit_verify_chain\s*\(\s*\)\s*RETURNS\s+TABLE\s*\(([\s\S]*?)\)/i
    );
    assert.ok(auditFnMatch, 'Expected RETURNS TABLE declaration on public.audit_verify_chain() in Migration 007');

    const declaredColumns = new Set(
      auditFnMatch[1]
        .split(',')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => line.split(/\s+/)[0].toLowerCase())
    );
    assert.deepEqual(
      Array.from(declaredColumns).sort(),
      ['broken_at_sequence', 'total_checked', 'valid']
    );

    // Extract every row-field reference on variables receiving audit_verify_chain() results
    const chainMatches = Array.from(valSql.matchAll(/v_chain\.([a-zA-Z_][a-zA-Z0-9_]*)/g));
    assert.ok(chainMatches.length >= 9, `Expected >= 9 v_chain.<col> assertions, found ${chainMatches.length}`);

    for (const m of chainMatches) {
      const col = m[1].toLowerCase();
      assert.ok(
        declaredColumns.has(col),
        `Invalid column reference v_chain.${col} in validation SQL; valid RETURNS TABLE columns: ${Array.from(declaredColumns).join(', ')}`
      );
    }

    // Confirm zero stale columns remain anywhere in the validation SQL
    assert.equal(/\b(chain_valid|checked_rows|error_detail)\b/.test(valSql), false);
  });

  it('05. Static AST/function-body audit of Migration 011 and Migration 012 confirms all P0/P1 remediations', () => {
    const fullPlan = buildMigrationExecutionPlan(MIGRATIONS_DIR);
    assert.equal(fullPlan.length, 18);

    const sql012 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '012_stage2b2_remediation_hardening.sql'),
      'utf8'
    );

    // 1. Append-only immutability trigger on public.subscription_history
    assert.match(sql012, /REVOKE ALL ON TABLE public\.subscription_history FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_definer;/);
    assert.match(sql012, /GRANT SELECT, INSERT ON TABLE public\.subscription_history TO focus_definer;/);
    assert.match(
      sql012,
      /CREATE TRIGGER trg_subscription_history_immutable\s+BEFORE UPDATE OR DELETE ON public\.subscription_history\s+FOR EACH ROW EXECUTE FUNCTION public\.prevent_subscription_history_mutation\(\);/i
    );
    const immutFnBody = extractFunctionBody(sql012, 'prevent_subscription_history_mutation');
    assert.match(immutFnBody, /SECURITY DEFINER[\s\S]*SET search_path = pg_catalog, public[\s\S]*SUBSCRIPTION_HISTORY_IMMUTABLE[\s\S]*ERRCODE = '42501'/i);

    // 2. Webhook billing-cycle + plan-change integrity & refund hardening inside billing_apply_verified_webhook_outcome_v2
    const webhookBody = extractFunctionBody(sql012, 'billing_apply_verified_webhook_outcome_v2');
    assert.match(webhookBody, /INVALID_BILLING_CYCLE/);
    assert.match(webhookBody, /INVALID_PLAN_TIER/);
    assert.match(webhookBody, /v_plan_changed := \(v_norm_req_tier IS NOT NULL AND v_norm_req_tier <> v_sub_official_tier\);/);
    assert.match(webhookBody, /v_cycle_changed := \(v_cycle <> v_sub\.billing_cycle\);/);
    assert.match(webhookBody, /ELSIF v_plan_changed OR v_cycle_changed THEN/);
    assert.match(webhookBody, /SEATS_IN_USE:/);
    assert.match(webhookBody, /PENDING_UPGRADE_INTENT_ID_REQUIRED/);
    assert.match(webhookBody, /PENDING_UPGRADE_CYCLE_MISMATCH/);
    assert.match(webhookBody, /INSUFFICIENT_PLAN_CHANGE_AMOUNT/);
    assert.match(webhookBody, /DUPLICATE_INVOICE_NUMBER:/);
    assert.match(webhookBody, /DUPLICATE_PAYMENT_ID:/);
    assert.match(webhookBody, /AND status IN \('active', 'extended', 'renewed'\)/);
    assert.match(webhookBody, /AMBIGUOUS_SEAT_PACK_REFUND/);
    // Zero $0 refund bypass inside refund.issued branch
    const refundIdx = webhookBody.indexOf("ELSIF p_event_type = 'refund.issued' THEN");
    assert.ok(refundIdx !== -1);
    const refundBody = webhookBody.slice(refundIdx);
    assert.match(refundBody, /IF v_provider_tx_id IS NULL THEN/);
    assert.match(refundBody, /IF v_amt <= 0 THEN/);
    assert.match(refundBody, /IF v_clean_currency <> v_sub_currency THEN/);
    assert.match(refundBody, /SEAT_PURCHASE_NOT_FOUND_FOR_REFUND/);

    // 3. org_update_operational_settings currency sync, budget entitlement, and strict validation
    const orgOpsBody = extractFunctionBody(sql012, 'org_update_operational_settings');
    assert.match(orgOpsBody, /NOT IN \('USD', 'ILS', 'EUR', 'GBP', 'GEL'\)/);
    assert.match(orgOpsBody, /CURRENCY_CHANGE_BLOCKED_PENDING_CHECKOUT/);
    assert.match(orgOpsBody, /UPDATE public\.subscriptions[\s\S]*SET currency = v_currency/);
    assert.match(orgOpsBody, /tg\.feature_key = 'monthly_coin_budgets'/);
    assert.match(orgOpsBody, /ENTITLEMENT_REQUIRED: monthly_coin_budgets/);
    assert.match(orgOpsBody, /UNSUPPORTED_WORK_SCHEDULE_FIELD/);
    assert.match(orgOpsBody, /UNSUPPORTED_GEOFENCE_FIELD/);
    assert.match(orgOpsBody, /UNSUPPORTED_POINTS_CONFIG_FIELD/);
    assert.match(orgOpsBody, /UNSUPPORTED_REWARD_BUDGET_FIELD/);
    assert.match(orgOpsBody, /UNSUPPORTED_ORG_SETTINGS_SUBKEY/);

    // 4. Lifecycle, manual payment & cancel scheduled change lock guards
    const cancelSchedBody = extractFunctionBody(sql012, 'billing_cancel_scheduled_plan_change');
    assert.match(cancelSchedBody, /SUBSCRIPTION_LOCKED_PLATFORM_APPROVAL_REQUIRED/);

    const lifeBody = extractFunctionBody(sql012, 'platform_update_subscription_lifecycle');
    assert.match(lifeBody, /IF v_sub\.status = 'cancelled' THEN[\s\S]*INVALID_LIFECYCLE_TRANSITION: cannot extend cancelled/);
    assert.match(lifeBody, /IF p_new_end_date <= v_sub\.start_date OR p_new_end_date <= v_now THEN/);
    assert.match(lifeBody, /WHEN v_sub\.status = 'suspended' THEN TRUE/);
    assert.match(lifeBody, /IF v_sub\.status IN \('cancelled', 'suspended'\) THEN[\s\S]*cannot grant grace period/);
    assert.match(lifeBody, /v_prev_values,/);

    const manualPayBody = extractFunctionBody(sql012, 'platform_record_manual_subscription_payment');
    assert.match(manualPayBody, /WHEN v_sub\.status IN \('cancelled', 'suspended'\) THEN TRUE/);
    assert.match(manualPayBody, /WHEN v_sub\.status IN \('cancelled', 'suspended'\) THEN v_sub\.status/);

    // 5. Post-migration assertions inside 012 include immutability trigger check & schema DDL lockdown
    assert.ok(sql012.includes('REVOKE CREATE ON SCHEMA public FROM focus_definer;'));
    assert.ok(sql012.includes('trg_subscription_history_immutable'));
    assert.ok(sql012.includes("VALUES (12, '012_stage2b2_remediation_hardening')"));
  });

  it('06. PostgreSQL 16 validation suite balances transactions, keeps single auth_init_session_context per tx, and validates Group 8 + two-session harness', () => {
    const valSql = fs.readFileSync(VALIDATION_SQL_PATH, 'utf8');

    const begins = valSql.match(/^BEGIN;/gm) ?? [];
    const rollbacks = valSql.match(/^ROLLBACK;/gm) ?? [];
    assert.equal(begins.length, rollbacks.length, 'Every BEGIN; test block must end cleanly in ROLLBACK;');
    assert.ok(begins.length >= 13, `Expected at least 13 isolated test blocks including Group 8, found ${begins.length}`);

    const txBlocks = valSql.split(/^BEGIN;/m).slice(1);
    for (let i = 0; i < txBlocks.length; i++) {
      const block = txBlocks[i];
      const initCalls = block.match(/public\.auth_init_session_context\(/g) ?? [];
      assert.ok(
        initCalls.length <= 1,
        `Test transaction block #${i + 1} invokes write-once auth_init_session_context ${initCalls.length} times (would trigger CONTEXT_ALREADY_INITIALIZED)`
      );
    }

    const requiredAssertions = [
      'T1.4-NEGa FAILED',
      'T1.4-NEGb FAILED',
      'T2.3 FAILED',
      'T3.3c FAILED',
      'T4.1j FAILED',
      'T4.2e FAILED',
      'T5.2a FAILED',
      'T5.2b FAILED',
      'T5.2m FAILED',
      'T5.3c FAILED',
      'T6.1a FAILED',
      'T6.2q FAILED',
      'T6.3a-0 FAILED',
      'T6.3b-1 FAILED',
      'T6.4l FAILED',
      'T7.1a FAILED',
      'T7.2 FAILED',
      'T8.1a FAILED',
      'T8.1b FAILED',
      'T8.1c FAILED',
      'T8.1d FAILED',
      'T8.1e FAILED',
      'T8.1f FAILED',
      'T8.1g FAILED',
      'T8.2a FAILED',
      'T8.2b FAILED',
      'T8.2c FAILED',
      'T8.2d1 FAILED',
      'T8.2e FAILED',
      'T8.2f1 FAILED',
      'T8.2f2 FAILED',
      'T8.3a1 FAILED',
      'T8.3a2 FAILED',
      'T8.3b1 FAILED',
      'T8.3b2 FAILED',
      'T8.3c1 FAILED',
      'T8.3c2 FAILED',
      'T8.3d FAILED',
    ];
    for (const marker of requiredAssertions) {
      assert.ok(valSql.includes(marker), `Missing validation assertion marker: ${marker}`);
    }

    // Verify two-session real PG concurrency harness exists, uses payload_sha256, and validates env vars strictly
    assert.ok(fs.existsSync(HARNESS_PATH), 'Missing 012_two_session_concurrency_harness.mjs');
    const harnessSrc = fs.readFileSync(HARNESS_PATH, 'utf8');
    assert.equal(harnessSrc.includes('payload_hash'), false, 'Harness must use payload_sha256, not payload_hash');
    assert.ok(harnessSrc.includes('payload_sha256'));
    assert.equal(valSql.includes('payload_hash'), false, 'Validation SQL must use payload_sha256, not payload_hash');
    assert.throws(() => getWebhookConnectionString({}), /Missing DATABASE_URL_WEBHOOK/i);
  });

  it('07. Migration 012 enforces PG 16 INHERIT FALSE trigger-function privilege sequence and post-migration EXECUTE revocations', () => {
    const sql012 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '012_stage2b2_remediation_hardening.sql'),
      'utf8'
    );

    const idxGrantCreate = sql012.indexOf('GRANT CREATE ON SCHEMA public TO focus_definer;');
    const idxRoleDefinerCreate = sql012.indexOf('SET LOCAL ROLE focus_definer;', idxGrantCreate);
    const idxCreateTriggerFn = sql012.indexOf('CREATE OR REPLACE FUNCTION public.prevent_subscription_history_mutation()');
    const idxGrantExecMigrator = sql012.indexOf(
      'GRANT EXECUTE ON FUNCTION public.prevent_subscription_history_mutation() TO focus_migrator;'
    );
    const idxRoleMigratorTrigger = sql012.indexOf('SET LOCAL ROLE focus_migrator;', idxGrantExecMigrator);
    const idxCreateTrigger = sql012.indexOf('CREATE TRIGGER trg_subscription_history_immutable');
    const idxRoleDefinerRevoke = sql012.indexOf('SET LOCAL ROLE focus_definer;', idxCreateTrigger);
    const idxPostTriggerRevoke = sql012.indexOf(
      'REVOKE ALL ON FUNCTION public.prevent_subscription_history_mutation() FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_migrator;',
      idxRoleDefinerRevoke
    );

    assert.ok(idxGrantCreate !== -1, 'Missing GRANT CREATE ON SCHEMA public TO focus_definer');
    assert.ok(idxRoleDefinerCreate > idxGrantCreate, 'Must switch to focus_definer before creating trigger function');
    assert.ok(idxCreateTriggerFn > idxRoleDefinerCreate, 'Trigger function must be created as focus_definer');
    assert.ok(
      idxGrantExecMigrator > idxCreateTriggerFn,
      'Must grant temporary EXECUTE on trigger function to focus_migrator for INHERIT FALSE compatibility'
    );
    assert.ok(
      idxRoleMigratorTrigger > idxGrantExecMigrator,
      'Must switch back to focus_migrator after temporary EXECUTE grant'
    );
    assert.ok(idxCreateTrigger > idxRoleMigratorTrigger, 'Trigger must be created as table owner focus_migrator');
    assert.ok(
      idxRoleDefinerRevoke > idxCreateTrigger,
      'Must switch back to grantor/owner focus_definer to revoke temporary EXECUTE grant cleanly'
    );
    assert.ok(
      idxPostTriggerRevoke > idxRoleDefinerRevoke,
      'Must revoke EXECUTE on prevent_subscription_history_mutation() from PUBLIC, runtime roles, and focus_migrator after trigger creation'
    );

    // Section 3 & Section 4 checks
    const section3Idx = sql012.indexOf('-- 3. Ownership, Schema Lockdown & Least-Privilege Grants');
    assert.ok(section3Idx !== -1);
    assert.ok(
      sql012.includes(
        'REVOKE ALL ON FUNCTION public.prevent_subscription_history_mutation() FROM PUBLIC, focus_app_runtime, focus_webhook_runtime, focus_migrator;',
        section3Idx
      ),
      'Section 3 must also keep focus_migrator revoked from prevent_subscription_history_mutation()'
    );
    assert.match(
      sql012,
      /has_function_privilege\('public', 'public\.prevent_subscription_history_mutation\(\)', 'EXECUTE'\)/
    );
    assert.match(
      sql012,
      /has_function_privilege\('focus_migrator', 'public\.prevent_subscription_history_mutation\(\)', 'EXECUTE'\)/
    );
    assert.match(
      sql012,
      /has_function_privilege\('focus_app_runtime', 'public\.prevent_subscription_history_mutation\(\)', 'EXECUTE'\)/
    );
    assert.match(
      sql012,
      /has_function_privilege\('focus_webhook_runtime', 'public\.prevent_subscription_history_mutation\(\)', 'EXECUTE'\)/
    );
    assert.match(sql012, /p\.proname = 'prevent_subscription_history_mutation'[\s\S]*p\.prosecdef = TRUE[\s\S]*'focus_definer'/);
  });

  it('08. Migration 012 enforces full nested branding sub-key validation parity and Enterprise seat-pack refund predicate parity', () => {
    const sql012 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '012_stage2b2_remediation_hardening.sql'),
      'utf8'
    );

    // Nested branding validation parity inside org_update_operational_settings
    const orgOpsBody = extractFunctionBody(sql012, 'org_update_operational_settings');
    const topLogoStart = orgOpsBody.indexOf("IF (p_patch ? 'logoUrl') OR (p_patch ? 'logo_url') THEN");
    const topLogoEnd = orgOpsBody.indexOf("IF (p_patch ? 'ageGroupTier') OR (p_patch ? 'age_group_tier') THEN");
    assert.ok(topLogoStart !== -1 && topLogoEnd > topLogoStart);
    const topLogoBlock = orgOpsBody.slice(topLogoStart, topLogoEnd);
    assert.match(topLogoBlock, /v_logo_url !~ '\^\/\/'/);

    const brandingStart = orgOpsBody.indexOf("IF p_patch ? 'branding' THEN");
    const brandingEnd = orgOpsBody.indexOf("IF (p_patch ? 'workSchedule') OR (p_patch ? 'work_schedule') THEN");
    assert.ok(brandingStart !== -1 && brandingEnd > brandingStart);
    const brandingBlock = orgOpsBody.slice(brandingStart, brandingEnd);

    assert.match(brandingBlock, /jsonb_typeof\(\(p_patch->'branding'\)->v_subkey\) <> 'string'/);
    assert.match(brandingBlock, /INVALID_BRANDING_LOGO_URL/);
    assert.match(brandingBlock, /\^https:\/\/\[A-Za-z0-9\._~:\/\?#\\\[\\\]@!\$&''\(\)\*\+,;=%-\]\+\$/);
    assert.match(brandingBlock, /\^\/\[A-Za-z0-9\._~:\/\?#\\\[\\\]@!\$&''\(\)\*\+,;=%-\]\+\$/);
    assert.match(brandingBlock, /v_branding_logo_url !~ '\^\/\/'/);
    assert.match(brandingBlock, /\^data:image\/\(png\|jpeg\|jpg\|webp\|gif\);base64,\[A-Za-z0-9\+\/=\]\+\$/);
    assert.match(brandingBlock, /LENGTH\(v_branding_logo_url\) > 2048/);
    assert.match(brandingBlock, /INVALID_BRANDING_DISPLAY_NAME/);
    assert.match(brandingBlock, /\[\[:cntrl:\]\]/);
    assert.match(brandingBlock, /INVALID_BRANDING_THEME/);
    assert.match(brandingBlock, /INVALID_BRANDING_DARK_MODE/);
    assert.match(brandingBlock, /jsonb_typeof\(\(p_patch->'branding'\)->'darkMode'\) <> 'boolean'/);

    // Enterprise seat-pack refund COUNT vs SELECT INTO STRICT predicate parity (NULL-safe notes check)
    const webhookBody = extractFunctionBody(sql012, 'billing_apply_verified_webhook_outcome_v2');
    const countIdx = webhookBody.indexOf('SELECT COUNT(*)::INTEGER INTO v_refund_match_count');
    const strictIdx = webhookBody.indexOf('SELECT sp.* INTO STRICT v_seat_purchase', countIdx);
    const updateIdx = webhookBody.indexOf('IF v_seat_purchase.id IS NOT NULL THEN', strictIdx);
    assert.ok(countIdx !== -1 && strictIdx > countIdx && updateIdx > strictIdx);

    const countSection = webhookBody.slice(countIdx, strictIdx);
    const selectSection = webhookBody.slice(strictIdx, updateIdx);
    const expectedNotExistsFragment = 'AND pay.provider_transaction_id IS DISTINCT FROM sp.provider_transaction_id';
    const expectedNullSafeNotesFragment = "AND COALESCE(pay.notes, '') NOT LIKE '%seat expansion%'";
    assert.ok(countSection.includes(expectedNotExistsFragment));
    assert.ok(selectSection.includes(expectedNotExistsFragment));
    assert.ok(countSection.includes(expectedNullSafeNotesFragment));
    assert.ok(selectSection.includes(expectedNullSafeNotesFragment));
    assert.equal(countSection.includes('pay.notes NOT LIKE'), false);
    assert.equal(selectSection.includes('pay.notes NOT LIKE'), false);
    assert.ok(selectSection.includes('WHEN too_many_rows THEN'));
  });

  it('09. Concurrency harness enforces disposable-DB guards across ALL entrypoints, pre-RPC barrier ordering, and fail-loud cleanup', async () => {
    const validMigratorUri = 'postgresql://focus_migrate_service:SecretMig123@127.0.0.1:5432/focus_conc_test';
    const validWebhookUri = 'postgresql://focus_webhook_service:SecretWhk456@127.0.0.1:5432/focus_conc_test';
    const validEnv = {
      NODE_ENV: 'test',
      FOCUS_DISPOSABLE_TEST_DB: 'true',
      FOCUS_TEST_DB_NAME: 'focus_conc_test',
    };

    assert.deepEqual(assertDisposableTestDatabase([validMigratorUri, validWebhookUri], validEnv), {
      databaseName: 'focus_conc_test',
      verifiedUriCount: 2,
    });

    // Reject production & non-disposable contexts and redact credentials
    assert.throws(
      () =>
        assertDisposableTestDatabase([validMigratorUri], {
          ...validEnv,
          NODE_ENV: 'production',
        }),
      /NODE_ENV=production is forbidden/i
    );
    assert.throws(
      () =>
        assertDisposableTestDatabase([validMigratorUri], {
          NODE_ENV: 'test',
          FOCUS_TEST_DB_NAME: 'focus_conc_test',
        }),
      /FOCUS_DISPOSABLE_TEST_DB=true/i
    );
    assert.throws(
      () =>
        assertDisposableTestDatabase([validMigratorUri], {
          NODE_ENV: 'test',
          FOCUS_DISPOSABLE_TEST_DB: 'true',
        }),
      /FOCUS_TEST_DB_NAME/i
    );
    assert.throws(
      () =>
        assertDisposableTestDatabase(
          ['postgresql://focus_migrate_service:SuperSecret99@db.internal:5432/focus_prod'],
          {
            NODE_ENV: 'test',
            FOCUS_DISPOSABLE_TEST_DB: 'true',
            FOCUS_TEST_DB_NAME: 'focus_prod',
          }
        ),
      (err: Error) => /forbidden production naming/i.test(err.message) && !err.message.includes('SuperSecret99')
    );
    assert.throws(
      () =>
        assertDisposableTestDatabase(
          ['postgresql://focus_migrate_service:SuperSecret99@prod-db.internal:5432/focus_conc_test'],
          validEnv
        ),
      (err: Error) => /production environment/i.test(err.message) && !err.message.includes('SuperSecret99')
    );
    assert.throws(
      () =>
        assertDisposableTestDatabase(
          ['postgresql://focus_migrate_service:SuperSecret99@127.0.0.1:5432/other_test_db'],
          validEnv
        ),
      (err: Error) => /does not match FOCUS_TEST_DB_NAME/i.test(err.message) && !err.message.includes('SuperSecret99')
    );

    // Both exported runner entrypoints MUST reject BEFORE calling createPool
    const poisonCreatePool = () => {
      throw new Error('POOL_MUST_NOT_BE_CREATED');
    };
    await assert.rejects(
      () =>
        runConcurrentMigrationHarness({
          migratorConnectionString: validMigratorUri,
          env: { NODE_ENV: 'test' },
          createPool: poisonCreatePool,
        }),
      /FOCUS_DISPOSABLE_TEST_DB=true/i
    );
    await assert.rejects(
      () =>
        runConcurrentWebhookDuplicateTxHarness({
          migratorConnectionString: validMigratorUri,
          webhookConnectionString: validWebhookUri,
          env: { NODE_ENV: 'production', FOCUS_DISPOSABLE_TEST_DB: 'true', FOCUS_TEST_DB_NAME: 'focus_conc_test' },
          createPool: poisonCreatePool,
        }),
      /NODE_ENV=production is forbidden/i
    );

    // Inspect and validate ?host= socket/host parameters so Unix sockets cannot bypass host restrictions
    assert.deepEqual(
      assertDisposableTestDatabase(
        [
          'postgresql://focus_migrate_service:pw@/focus_conc_test?host=/var/run/postgresql',
          'postgresql://focus_webhook_service:pw@/focus_conc_test?host=/cloudsql/focus-ci:us-east1:pg16-test',
        ],
        validEnv
      ),
      {
        databaseName: 'focus_conc_test',
        verifiedUriCount: 2,
      }
    );

    const disallowedHostSocketUris = [
      'postgresql://focus_migrate_service:SuperSecret99@/focus_conc_test?host=/cloudsql/my-proj:us-central1:prod',
      'postgresql://focus_migrate_service:SuperSecret99@127.0.0.1:5432/focus_conc_test?host=/cloudsql/prod:us-central1:focus-db',
      'postgresql://focus_migrate_service:SuperSecret99@/focus_conc_test?host=/var/run/prod-pg',
      'postgresql://focus_migrate_service:SuperSecret99@127.0.0.1:5432/focus_conc_test?host=primary-db.internal',
    ];
    for (const uri of disallowedHostSocketUris) {
      assert.throws(
        () => assertDisposableTestDatabase([uri], validEnv),
        (err: Error) =>
          /appears to target a production environment/i.test(err.message) && !err.message.includes('SuperSecret99')
      );
      await assert.rejects(
        () =>
          runConcurrentMigrationHarness({
            migratorConnectionString: uri,
            env: validEnv,
            createPool: poisonCreatePool,
          }),
        /appears to target a production environment/i
      );
    }

    assert.throws(
      () =>
        assertDisposableTestDatabase(
          ['postgresql://focus_migrate_service:SuperSecret99@/focus_conc_test?host='],
          validEnv
        ),
      (err: Error) => /empty \?host= parameter/i.test(err.message) && !err.message.includes('SuperSecret99')
    );
    assert.throws(
      () =>
        assertDisposableTestDatabase(
          ['postgresql://focus_migrate_service:SuperSecret99@/focus_conc_test?host=/tmp/a&host=/tmp/b'],
          validEnv
        ),
      /multiple \?host= parameters/i
    );
    assert.throws(
      () =>
        assertDisposableTestDatabase(
          ['postgresql://focus_migrate_service:SuperSecret99@/focus_conc_test'],
          validEnv
        ),
      /missing hostname or \?host= socket target/i
    );
    assert.throws(
      () =>
        assertDisposableTestDatabase(
          ['postgresql://focus_migrate_service:SuperSecret99@/focus_conc_test?host=/var/run/../prod'],
          validEnv
        ),
      /unsafe \?host= socket\/host parameter/i
    );

    // Async barrier waits until both parties arrive and aborts cleanly on error
    const barrier = createAsyncBarrier(2);
    const order: string[] = [];
    await Promise.all([
      (async () => {
        order.push('A:begin');
        await barrier.arrive();
        order.push('A:rpc');
      })(),
      (async () => {
        await new Promise((r) => setTimeout(r, 15));
        order.push('B:begin');
        await barrier.arrive();
        order.push('B:rpc');
      })(),
    ]);
    assert.deepEqual(order.slice(0, 2), ['A:begin', 'B:begin']);
    assert.equal(new Set(order.slice(2)).size, 2);

    const abortBarrier = createAsyncBarrier(2);
    const waiter = abortBarrier.arrive();
    abortBarrier.abort(new Error('peer failed before barrier'));
    await assert.rejects(() => waiter, /peer failed before barrier/);

    // Simulated end-to-end two-session harness run verifying pre-RPC barrier ordering,
    // zero unauthorized DELETEs, and fail-loud cleanup errors.
    const createMockHarnessPools = (failCleanup: boolean) => {
      let seededEndIso = new Date().toISOString();
      let settledCount = 0;
      const events: string[] = [];
      const released: string[] = [];
      const ended: number[] = [];
      let poolSeq = 0;

      const createPool = (_cfg: { connectionTimeoutMillis?: number; user?: string }) => {
        const idx = poolSeq++;
        return {
          async connect() {
            const clientTag = `client-${idx}`;
            return {
              async query(sql: string, params?: unknown[]) {
                const s = sql.trim();
                if (s.includes('INSERT INTO public.subscriptions') && params?.[2]) {
                  seededEndIso = String(params[2]);
                  events.push(`${clientTag}:SEED_SUB`);
                  return { rows: [] };
                }
                if (s === 'BEGIN;' || s === 'COMMIT;' || s === 'ROLLBACK;' || s.startsWith('SET LOCAL ROLE')) {
                  events.push(`${clientTag}:${s.replace(/;$/, '')}`);
                  return { rows: [] };
                }
                if (s.includes('DELETE FROM')) {
                  throw new Error(`Unauthorized DELETE executed in harness cleanup: ${s}`);
                }
                if (s.includes('billing_apply_verified_webhook_outcome_v2')) {
                  events.push(`${clientTag}:RPC`);
                  const won = settledCount === 0;
                  if (won) {
                    settledCount += 1;
                    seededEndIso = new Date(new Date(seededEndIso).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
                  }
                  return {
                    rows: [
                      {
                        applied: won,
                        subscription_status: 'active',
                        payment_status: 'paid',
                        revoked_sessions: 0,
                        effective_seat_limit: 25,
                        effective_plan_tier: 'starter',
                      },
                    ],
                  };
                }
                if (s.includes('FROM public.subscription_payments')) {
                  return { rows: [{ cnt: settledCount }] };
                }
                if (s.includes('FROM public.subscription_contracts')) {
                  return { rows: [{ cnt: 1 }] };
                }
                if (s.includes('SELECT end_date FROM public.subscriptions')) {
                  return { rows: [{ end_date: seededEndIso }] };
                }
                if (s.includes('UPDATE public.subscription_contracts') || s.includes('UPDATE public.subscriptions') || s.includes('UPDATE public.organizations')) {
                  events.push(`${clientTag}:DECOMMISSION`);
                  if (failCleanup && s.includes('UPDATE public.organizations')) {
                    throw new Error('SIMULATED_CLEANUP_PERMISSION_FAILURE');
                  }
                  return { rows: [] };
                }
                return { rows: [] };
              },
              release() {
                released.push(clientTag);
              },
            };
          },
          async end() {
            ended.push(idx);
          },
        };
      };

      return { createPool, events, released, ended, cfgUsed: { ...validEnv } };
    };

    const okSim = createMockHarnessPools(false);
    const simResult = await runConcurrentWebhookDuplicateTxHarness({
      migratorConnectionString: validMigratorUri,
      webhookConnectionString: validWebhookUri,
      env: validEnv,
      createPool: okSim.createPool as never,
    });
    assert.equal(simResult.cleanup.mode, 'decommissioned_in_disposable_db');
    assert.equal(simResult.cleanup.immutableLedgerPreserved, true);
    assert.equal(okSim.released.length, 3);
    assert.equal(okSim.ended.length, 3);

    // Verify BOTH webhook sessions entered BEGIN + SET LOCAL ROLE focus_webhook_runtime BEFORE EITHER executed the RPC
    const firstRpcIdx = Math.min(okSim.events.indexOf('client-1:RPC'), okSim.events.indexOf('client-2:RPC'));
    const roleAIdx = okSim.events.indexOf('client-1:SET LOCAL ROLE focus_webhook_runtime');
    const roleBIdx = okSim.events.indexOf('client-2:SET LOCAL ROLE focus_webhook_runtime');
    assert.ok(roleAIdx !== -1 && roleBIdx !== -1 && firstRpcIdx !== -1);
    assert.ok(roleAIdx < firstRpcIdx && roleBIdx < firstRpcIdx, 'Both sessions must hold open tx + role before either RPC runs');

    // Verify cleanup failure is NEVER swallowed and STILL closes all clients & pools
    const failSim = createMockHarnessPools(true);
    await assert.rejects(
      () =>
        runConcurrentWebhookDuplicateTxHarness({
          migratorConnectionString: validMigratorUri,
          webhookConnectionString: validWebhookUri,
          env: validEnv,
          createPool: failSim.createPool as never,
        }),
      /SIMULATED_CLEANUP_PERMISSION_FAILURE/
    );
    assert.equal(failSim.released.length, 3);
    assert.equal(failSim.ended.length, 3);

    // Verify setupClient invariant SELECT transaction failure triggers ROLLBACK BEFORE cleanup BEGIN,
    // leaving setupClient out of 25P02 aborted state so fixture cleanup still succeeds (or reports AggregateError).
    const createVerifyTxFailPools = (failRollback: boolean, failCleanupAlso: boolean) => {
      const events: string[] = [];
      const released: string[] = [];
      const ended: number[] = [];
      let poolSeq = 0;
      let setupAborted = false;
      let setupInTx = false;

      const createPool = () => {
        const idx = poolSeq++;
        return {
          async connect() {
            const tag = `client-${idx}`;
            return {
              async query(sql: string) {
                const s = sql.trim();
                if (idx === 0) {
                  if (s === 'BEGIN;') {
                    if (setupAborted) {
                      throw new Error('25P02: current transaction is aborted');
                    }
                    setupInTx = true;
                    events.push(`${tag}:BEGIN`);
                    return { rows: [] };
                  }
                  if (s === 'COMMIT;') {
                    setupInTx = false;
                    events.push(`${tag}:COMMIT`);
                    return { rows: [] };
                  }
                  if (s === 'ROLLBACK;') {
                    events.push(`${tag}:ROLLBACK`);
                    if (failRollback) {
                      throw new Error('SIMULATED_VERIFY_ROLLBACK_FAILURE');
                    }
                    setupInTx = false;
                    setupAborted = false;
                    return { rows: [] };
                  }
                  if (s.includes('FROM public.subscription_payments')) {
                    if (setupInTx) setupAborted = true;
                    throw new Error('SIMULATED_VERIFY_SELECT_FAILURE');
                  }
                  if (s.includes('UPDATE public.organizations') && failCleanupAlso) {
                    throw new Error('SIMULATED_CLEANUP_AFTER_VERIFY_FAIL');
                  }
                  if (s.includes('UPDATE public.')) {
                    events.push(`${tag}:DECOMMISSION`);
                    return { rows: [] };
                  }
                }
                if (s.includes('billing_apply_verified_webhook_outcome_v2')) {
                  return { rows: [{ applied: idx === 1 }] };
                }
                return { rows: [] };
              },
              release() {
                released.push(tag);
              },
            };
          },
          async end() {
            ended.push(idx);
          },
        };
      };

      return { createPool, events, released, ended };
    };

    const verifyFailClean = createVerifyTxFailPools(false, false);
    await assert.rejects(
      () =>
        runConcurrentWebhookDuplicateTxHarness({
          migratorConnectionString: validMigratorUri,
          webhookConnectionString: validWebhookUri,
          env: validEnv,
          createPool: verifyFailClean.createPool as never,
        }),
      /SIMULATED_VERIFY_SELECT_FAILURE/
    );
    const rbIdx = verifyFailClean.events.indexOf('client-0:ROLLBACK');
    const decommIdx = verifyFailClean.events.indexOf('client-0:DECOMMISSION');
    assert.ok(rbIdx !== -1 && decommIdx > rbIdx, 'setupClient must ROLLBACK failed verify tx before running cleanup BEGIN');
    assert.equal(verifyFailClean.released.length, 3);
    assert.equal(verifyFailClean.ended.length, 3);

    const verifyAndCleanupFail = createVerifyTxFailPools(true, true);
    await assert.rejects(
      () =>
        runConcurrentWebhookDuplicateTxHarness({
          migratorConnectionString: validMigratorUri,
          webhookConnectionString: validWebhookUri,
          env: validEnv,
          createPool: verifyAndCleanupFail.createPool as never,
        }),
      (err: unknown) => {
        assert.ok(err instanceof AggregateError);
        const flatMessages = err.errors.flatMap((inner: unknown) =>
          inner instanceof AggregateError ? inner.errors.map((e: Error) => e.message) : [(inner as Error).message]
        );
        return (
          flatMessages.some((m) => m.includes('SIMULATED_VERIFY_SELECT_FAILURE')) &&
          flatMessages.some((m) => m.includes('SIMULATED_VERIFY_ROLLBACK_FAILURE')) &&
          flatMessages.some((m) => m.includes('25P02'))
        );
      }
    );
    assert.equal(verifyAndCleanupFail.released.length, 3);
    assert.equal(verifyAndCleanupFail.ended.length, 3);
  });

  it('10. Static audit across migrations 007-012 enforces audit_action_catalog emitter_class constraint parity and Migration 010 update ordering', () => {
    const extractEmitterClassCheckValues = (sql: string, regex: RegExp, label: string): Set<string> => {
      const m = sql.match(regex);
      assert.ok(m, `Missing emitter_class CHECK constraint definition in ${label}`);
      const values = Array.from(m[1].matchAll(/'([a-z0-9_]+)'/gi)).map((hit) => hit[1]);
      assert.ok(values.length > 0, `Empty emitter_class CHECK allowlist in ${label}`);
      return new Set(values);
    };

    const extractInsertedEmitterClasses = (sql: string, filename: string): Array<{ actionCode: string; emitterClass: string }> => {
      const results: Array<{ actionCode: string; emitterClass: string }> = [];
      const insertRegex =
        /INSERT\s+INTO\s+public\.audit_action_catalog\s*\(([^)]+)\)\s*VALUES([\s\S]*?)(?:\bON\s+CONFLICT\b|;)/gi;

      for (const match of sql.matchAll(insertRegex)) {
        const cols = match[1].split(',').map((c) => c.trim().toLowerCase());
        const actionIdx = cols.indexOf('action_code');
        const emitterIdx = cols.indexOf('emitter_class');
        assert.notEqual(actionIdx, -1, `${filename}: audit_action_catalog INSERT missing action_code column`);
        assert.notEqual(emitterIdx, -1, `${filename}: audit_action_catalog INSERT missing emitter_class column`);

        const valuesBody = match[2];
        let i = 0;
        while (i < valuesBody.length) {
          if (valuesBody[i] === '-' && valuesBody[i + 1] === '-') {
            while (i < valuesBody.length && valuesBody[i] !== '\n') i++;
            continue;
          }
          if (valuesBody[i] === '(') {
            // Split top-level fields inside this VALUES (...) tuple
            const fields: string[] = [];
            let parenDepth = 1;
            let bracketDepth = 0;
            let inString = false;
            let current = '';
            i++;
            while (i < valuesBody.length && parenDepth > 0) {
              const ch = valuesBody[i];
              const next = valuesBody[i + 1];
              if (inString) {
                current += ch;
                if (ch === "'" && next === "'") {
                  current += next;
                  i += 2;
                  continue;
                }
                if (ch === "'") inString = false;
              } else {
                if (ch === "'") {
                  inString = true;
                  current += ch;
                } else if (ch === '[') {
                  bracketDepth++;
                  current += ch;
                } else if (ch === ']') {
                  bracketDepth--;
                  current += ch;
                } else if (ch === '(') {
                  parenDepth++;
                  current += ch;
                } else if (ch === ')') {
                  parenDepth--;
                  if (parenDepth === 0) {
                    fields.push(current.trim());
                    i++;
                    break;
                  }
                  current += ch;
                } else if (ch === ',' && parenDepth === 1 && bracketDepth === 0) {
                  fields.push(current.trim());
                  current = '';
                  i++;
                  continue;
                } else {
                  current += ch;
                }
              }
              i++;
            }

            const rawAction = fields[actionIdx] ?? '';
            const rawEmitter = fields[emitterIdx] ?? '';
            const actionMatch = rawAction.match(/^'([^']+)'$/);
            const emitterMatch = rawEmitter.match(/^'([^']+)'$/);
            assert.ok(actionMatch, `${filename}: unable to parse action_code literal "${rawAction}"`);
            assert.ok(emitterMatch, `${filename}: unable to parse emitter_class literal "${rawEmitter}"`);
            results.push({ actionCode: actionMatch[1], emitterClass: emitterMatch[1] });
          } else {
            i++;
          }
        }
      }
      return results;
    };

    const sql007 = fs.readFileSync(path.join(MIGRATIONS_DIR, '007_security_roles_preauth_and_privacy.sql'), 'utf8');
    const sql010 = fs.readFileSync(path.join(MIGRATIONS_DIR, '010_stage2b_entitlement_and_webhook_parity.sql'), 'utf8');

    const baseAllowed = extractEmitterClassCheckValues(
      sql007,
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.audit_action_catalog[\s\S]*?emitter_class\s+TEXT\s+NOT\s+NULL\s+CHECK\s*\(\s*emitter_class\s+IN\s*\(([\s\S]*?)\)\s*\)/i,
      'Migration 007'
    );
    const updatedAllowed = extractEmitterClassCheckValues(
      sql010,
      /ADD\s+CONSTRAINT\s+audit_action_catalog_emitter_class_check\s+CHECK\s*\(\s*emitter_class\s+IN\s*\(([\s\S]*?)\)\s*\)/i,
      'Migration 010'
    );

    // All 7 original classes remain supported; internal_security is added in Migration 010
    for (const cls of baseAllowed) {
      assert.ok(updatedAllowed.has(cls), `Migration 010 must preserve existing emitter_class "${cls}"`);
    }
    assert.ok(updatedAllowed.has('internal_security'), 'Migration 010 constraint must allow internal_security');

    // Verify ordering inside Migration 010: NO FORCE RLS -> DROP CONSTRAINT -> ADD CONSTRAINT -> INSERT -> FORCE RLS
    const idxNoForce = sql010.indexOf('ALTER TABLE public.audit_action_catalog NO FORCE ROW LEVEL SECURITY;');
    const idxDropConstraint = sql010.indexOf('DROP CONSTRAINT IF EXISTS audit_action_catalog_emitter_class_check;');
    const idxAddConstraint = sql010.indexOf('ADD CONSTRAINT audit_action_catalog_emitter_class_check CHECK');
    const idxInsertCatalog = sql010.indexOf('INSERT INTO public.audit_action_catalog');
    const idxRestoreForce = sql010.indexOf('ALTER TABLE public.audit_action_catalog FORCE ROW LEVEL SECURITY;');
    assert.ok(idxNoForce !== -1 && idxDropConstraint > idxNoForce);
    assert.ok(idxAddConstraint > idxDropConstraint);
    assert.ok(idxInsertCatalog > idxAddConstraint, 'Constraint update must precede INSERT INTO public.audit_action_catalog');
    assert.ok(idxRestoreForce > idxInsertCatalog, 'FORCE ROW LEVEL SECURITY must be restored after catalog update');

    // Validate every inserted catalog tuple across migrations 001..012 against active constraint for its version
    const migrationFiles = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d{3}_.+\.sql$/i.test(f)).sort();
    let totalTuplesChecked = 0;
    for (const file of migrationFiles) {
      const version = Number.parseInt(file.slice(0, 3), 10);
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      const tuples = extractInsertedEmitterClasses(sql, file);
      const activeSet = version >= 10 ? updatedAllowed : baseAllowed;

      for (const { actionCode, emitterClass } of tuples) {
        totalTuplesChecked += 1;
        assert.ok(
          activeSet.has(emitterClass),
          `${file}: action ${actionCode} uses emitter_class "${emitterClass}" disallowed at migration v${version}`
        );
      }
    }
    assert.ok(totalTuplesChecked >= 90, `Expected >= 90 catalog tuples checked across migrations, found ${totalTuplesChecked}`);

    // Confirm audit_append_authenticated_event still blocks internal_security from direct runtime emission
    const authAppendBody = extractFunctionBody(sql010, 'audit_append_authenticated_event');
    assert.match(authAppendBody, /v_cat\.emitter_class NOT IN \('authenticated', 'authenticated_self', 'authenticated_security'\)/);
    assert.equal(authAppendBody.includes("'internal_security'"), false);
  });

  it('11. Migration 013 preserves signatures/ACLs verbatim, eliminates all 5 unqualified PL/pgSQL references, and passes static collision audit across 001-013', () => {
    const migration013File = '013_stage2b3_plpgsql_column_qualification.sql';
    const migration013Path = path.join(MIGRATIONS_DIR, migration013File);
    assert.ok(fs.existsSync(migration013Path), `Missing ${migration013File}`);

    const fullPlan = buildMigrationExecutionPlan(MIGRATIONS_DIR);
    assert.equal(fullPlan.length, 18);
    assert.deepEqual(
      fullPlan.map((m) => m.version),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]
    );
    assert.equal(fullPlan[12]?.filename, migration013File);
    assert.equal(fullPlan[12]?.requires009TemporaryPolicyWrapper, false);
    assert.ok(fullPlan[12]?.executableSql.includes('pg_advisory_xact_lock'));
    assert.ok(fullPlan[12]?.executableSql.includes('SET LOCAL ROLE focus_migrator;'));

    const sql013 = fs.readFileSync(migration013Path, 'utf8');

    // 1. Verify exact function headers (params, defaults, RETURNS TABLE, volatility, SECURITY DEFINER, search_path) match prior origins
    const remediatedOrigins: Array<{ fnName: string; originFile: string }> = [
      { fnName: 'auth_verify_and_consume_email_verification', originFile: '007_security_roles_preauth_and_privacy.sql' },
      { fnName: 'billing_create_checkout_intent', originFile: '010_stage2b_entitlement_and_webhook_parity.sql' },
      { fnName: 'platform_upsert_plan', originFile: '011_commercial_runtime_privilege_lockdown.sql' },
      { fnName: 'platform_update_subscription_lifecycle', originFile: '012_stage2b2_remediation_hardening.sql' },
      { fnName: 'platform_record_manual_subscription_payment', originFile: '012_stage2b2_remediation_hardening.sql' },
    ];

    const extractNormalizedHeader = (fnSql: string): string => {
      const asIdx = fnSql.indexOf('AS $$');
      assert.ok(asIdx !== -1, 'Expected AS $$ in function definition');
      return fnSql.slice(0, asIdx).replace(/\s+/g, ' ').trim();
    };

    for (const { fnName, originFile } of remediatedOrigins) {
      const originSql = fs.readFileSync(path.join(MIGRATIONS_DIR, originFile), 'utf8');
      const originHeader = extractNormalizedHeader(extractFunctionBody(originSql, fnName));
      const newHeader = extractNormalizedHeader(extractFunctionBody(sql013, fnName));
      assert.equal(newHeader, originHeader, `Signature/RETURNS TABLE/attribute drift detected for ${fnName}`);
    }

    // 2. Verify schema lockdown, ownership, and per-function ACL sequence in Migration 013
    const idxGrantCreate = sql013.indexOf('GRANT CREATE ON SCHEMA public TO focus_definer;');
    const idxRoleDefiner = sql013.indexOf('SET LOCAL ROLE focus_definer;', idxGrantCreate);
    const idxSection2 = sql013.indexOf('-- 2. Individual Ownership');
    const idxLastFnEnd = sql013.lastIndexOf('$$;', idxSection2);
    const idxRoleMigrator = sql013.indexOf('SET LOCAL ROLE focus_migrator;', idxSection2);
    const idxRevokeCreate = sql013.indexOf('REVOKE CREATE ON SCHEMA public FROM focus_definer;', idxRoleMigrator);
    assert.ok(idxGrantCreate !== -1 && idxRoleDefiner > idxGrantCreate && idxSection2 > idxRoleDefiner);
    assert.ok(idxLastFnEnd > idxRoleDefiner && idxRoleMigrator > idxLastFnEnd && idxRevokeCreate > idxRoleMigrator);

    const exactSigs = [
      'public.auth_verify_and_consume_email_verification(TEXT)',
      'public.billing_create_checkout_intent(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT)',
      'public.platform_upsert_plan(TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, INTEGER, BOOLEAN, BOOLEAN, NUMERIC, JSONB, JSONB, BOOLEAN)',
      'public.platform_update_subscription_lifecycle(TEXT, TEXT, TEXT, INTEGER, TIMESTAMPTZ, INTEGER, TIMESTAMPTZ, BOOLEAN, BOOLEAN, BOOLEAN)',
      'public.platform_record_manual_subscription_payment(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT)',
    ];
    for (const sig of exactSigs) {
      assert.ok(sql013.includes(`ALTER FUNCTION ${sig} OWNER TO focus_definer;`), `Missing OWNER TO focus_definer for ${sig}`);
      assert.ok(
        sql013.includes(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, focus_webhook_runtime;`),
        `Missing REVOKE ALL for ${sig}`
      );
      assert.ok(
        sql013.includes(`GRANT EXECUTE ON FUNCTION ${sig} TO focus_app_runtime;`),
        `Missing GRANT EXECUTE TO focus_app_runtime for ${sig}`
      );
      assert.ok(sql013.includes(`'${sig}'`), `Missing post-migration ACL assertion entry for ${sig}`);
    }
    assert.ok(sql013.includes("VALUES (13, '013_stage2b3_plpgsql_column_qualification')"));
    assert.ok(sql013.includes("has_schema_privilege('focus_definer', 'public', 'CREATE')"));

    // 3. Targeted pattern checks inside each remediated function in Migration 013
    const stripComments = (sql: string): string =>
      sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

    const fnAuthVerify = stripComments(extractFunctionBody(sql013, 'auth_verify_and_consume_email_verification'));
    assert.match(fnAuthVerify, /UPDATE\s+public\.email_verifications\s+AS\s+ev\s+SET\s+used\s*=\s*TRUE\s+WHERE\s+ev\.user_id\s*=\s*v_user\.id\s+AND\s+ev\.used\s*=\s*FALSE;/i);
    assert.match(fnAuthVerify, /UPDATE\s+public\.users\s+AS\s+u[\s\S]*?WHERE\s+u\.id\s*=\s*v_user\.id;/i);
    assert.equal(/\bWHERE\s+user_id\s*=/.test(fnAuthVerify), false);

    const fnCheckout = stripComments(extractFunctionBody(sql013, 'billing_create_checkout_intent'));
    assert.match(fnCheckout, /UPDATE\s+public\.billing_checkout_intents\s+AS\s+bci[\s\S]*?WHERE\s+bci\.subscription_id\s*=\s*v_sub\.id[\s\S]*?AND\s+bci\.status\s*=\s*'pending_payment'[\s\S]*?AND\s+bci\.expires_at\s*\+\s*c_late_grace\s*<=\s*v_now;/i);
    assert.match(fnCheckout, /UPDATE\s+public\.billing_checkout_intents\s+AS\s+bci[\s\S]*?WHERE\s+bci\.subscription_id\s*=\s*v_sub\.id[\s\S]*?AND\s+bci\.status\s*=\s*'pending_payment'[\s\S]*?AND\s+bci\.intent_kind\s+IN\s*\('plan_upgrade',\s*'renewal'\)\s*RETURNING\s+bci\.id\s+INTO\s+v_superseded_id;/i);
    assert.match(fnCheckout, /UPDATE\s+public\.subscriptions\s+AS\s+sub[\s\S]*?WHERE\s+sub\.id\s*=\s*v_sub\.id;/i);
    assert.equal(/\bAND\s+intent_kind\s+IN\b/i.test(fnCheckout), false);
    assert.equal(/\bWHERE\s+subscription_id\s*=/i.test(fnCheckout), false);

    const fnUpsertPlan = stripComments(extractFunctionBody(sql013, 'platform_upsert_plan'));
    assert.match(fnUpsertPlan, /ON\s+CONFLICT\s+ON\s+CONSTRAINT\s+platform_plans_pkey\s+DO\s+UPDATE\s+SET/i);
    assert.equal(/\bON\s+CONFLICT\s*\(\s*tier\s*\)/i.test(fnUpsertPlan), false);

    const fnLifecycle = stripComments(extractFunctionBody(sql013, 'platform_update_subscription_lifecycle'));
    assert.match(fnLifecycle, /UPDATE\s+public\.subscriptions\s+AS\s+sub[\s\S]*?status\s*=\s*CASE\s+WHEN\s+sub\.status\s*=\s*'suspended'\s+THEN\s+'active'\s+ELSE\s+sub\.status\s+END/i);
    assert.match(fnLifecycle, /UPDATE\s+public\.organizations\s+AS\s+org[\s\S]*?subscription_status\s*=\s*CASE\s+WHEN\s+org\.subscription_status\s*=\s*'suspended'\s+THEN\s+'active'\s+ELSE\s+org\.subscription_status\s+END/i);
    assert.match(fnLifecycle, /WHERE\s+us\.organization_id\s*=\s*v_org\.id\s+AND\s+us\.revoked_at\s+IS\s+NULL;/i);
    assert.match(fnLifecycle, /WHERE\s+sc\.organization_id\s*=\s*v_org\.id\s+AND\s+sc\.subscription_id\s*=\s*v_sub\.id/i);
    assert.equal(/\bWHEN\s+status\s*=\s*'suspended'/i.test(fnLifecycle), false);
    assert.equal(/\bWHERE\s+organization_id\s*=/i.test(fnLifecycle), false);

    const fnManualPay = stripComments(extractFunctionBody(sql013, 'platform_record_manual_subscription_payment'));
    assert.match(fnManualPay, /WHEN\s+sub\.block_when_unpaid\s+THEN\s+'pending_payment'/i);
    assert.match(fnManualPay, /WHERE\s+us\.organization_id\s*=\s*v_org\.id\s+AND\s+us\.revoked_at\s+IS\s+NULL;/i);
    assert.equal(/\bWHEN\s+block_when_unpaid\b/i.test(fnManualPay), false);
    assert.equal(/\bWHERE\s+organization_id\s*=/i.test(fnManualPay), false);

    // 4. Conservative static PL/pgSQL variable-vs-column collision scanner across ALL active functions in 001..013
    // Heuristic scope & documented limitations:
    // - Collects CREATE TABLE / ALTER TABLE ADD COLUMN definitions and latest CREATE OR REPLACE FUNCTION definitions.
    // - Strips SQL comments and single-quoted literals (so dynamic SQL inside EXECUTE '...' is not AST-parsed).
    // - Extracts PL/pgSQL variable names (parameters, RETURNS TABLE columns, DECLARE vars, FOR loop vars).
    // - Scans SQL statements referencing known tables, excluding INSERT target col lists, UPDATE SET LHS col names,
    //   qualified names (alias.col), EXCLUDED.col, AS aliases, function calls, and ON CONFLICT ON CONSTRAINT names.
    // - Does not resolve deep multi-level CTE / subquery alias scoping; instead checks unqualified identifiers against
    //   the intersection of function variables and columns of tables explicitly referenced in that statement.
    const stripCommentsAndStrings = (sql: string): string => {
      let out = '';
      let i = 0;
      while (i < sql.length) {
        if (sql[i] === '-' && sql[i + 1] === '-') {
          while (i < sql.length && sql[i] !== '\n') i++;
          out += ' ';
        } else if (sql[i] === '/' && sql[i + 1] === '*') {
          let depth = 1;
          i += 2;
          while (i < sql.length && depth > 0) {
            if (sql[i] === '/' && sql[i + 1] === '*') {
              depth++;
              i += 2;
            } else if (sql[i] === '*' && sql[i + 1] === '/') {
              depth--;
              i += 2;
            } else {
              if (sql[i] === '\n') out += '\n';
              i++;
            }
          }
          out += ' ';
        } else if (sql[i] === "'") {
          i++;
          while (i < sql.length) {
            if (sql[i] === "'" && sql[i + 1] === "'") {
              i += 2;
            } else if (sql[i] === "'") {
              i++;
              break;
            } else {
              if (sql[i] === '\n') out += '\n';
              i++;
            }
          }
          out += " '' ";
        } else {
          out += sql[i];
          i++;
        }
      }
      return out;
    };

    const splitTopLevelComma = (text: string): string[] => {
      const parts: string[] = [];
      let depth = 0;
      let cur = '';
      for (const ch of text) {
        if (ch === '(') depth++;
        else if (ch === ')' && depth > 0) depth--;
        if (ch === ',' && depth === 0) {
          if (cur.trim()) parts.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) parts.push(cur.trim());
      return parts;
    };

    const findMatchingParen = (text: string, openIdx: number): number => {
      let depth = 0;
      for (let i = openIdx; i < text.length; i++) {
        if (text[i] === '(') depth++;
        else if (text[i] === ')') {
          depth--;
          if (depth === 0) return i;
        }
      }
      return -1;
    };

    const collectTableSchemas = (sqlChunks: string[]): Map<string, Set<string>> => {
      const tables = new Map<string, Set<string>>();
      const constraintKeywords = new Set([
        'constraint', 'primary', 'unique', 'check', 'foreign', 'exclude', 'like',
      ]);

      for (const rawChunk of sqlChunks) {
        const clean = stripCommentsAndStrings(rawChunk);
        const createRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-z_][a-z0-9_]*)\s*\(/gi;
        for (const m of clean.matchAll(createRegex)) {
          const tbl = m[1].toLowerCase();
          const openIdx = (m.index ?? 0) + m[0].length - 1;
          const closeIdx = findMatchingParen(clean, openIdx);
          if (closeIdx === -1) continue;
          const cols = tables.get(tbl) ?? new Set<string>();
          for (const item of splitTopLevelComma(clean.slice(openIdx + 1, closeIdx))) {
            const firstTok = item.trim().split(/\s+/)[0]?.replace(/"/g, '').toLowerCase();
            if (firstTok && !constraintKeywords.has(firstTok) && /^[a-z_][a-z0-9_]*$/.test(firstTok)) {
              cols.add(firstTok);
            }
          }
          tables.set(tbl, cols);
        }

        const alterRegex = /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?([a-z_][a-z0-9_]*)\s+([\s\S]*?);/gi;
        for (const m of clean.matchAll(alterRegex)) {
          const tbl = m[1].toLowerCase();
          const cols = tables.get(tbl) ?? new Set<string>();
          for (const addMatch of m[2].matchAll(/ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_][a-z0-9_]*)\s+/gi)) {
            cols.add(addMatch[1].toLowerCase());
          }
          if (cols.size > 0) tables.set(tbl, cols);
        }
      }
      return tables;
    };

    interface ParsedFn {
      fnName: string;
      paramsRaw: string;
      returnsTableRaw: string;
      language: string;
      declareRaw: string;
      bodyRaw: string;
    }

    const extractAllFunctions = (sql: string): ParsedFn[] => {
      const fns: ParsedFn[] = [];
      const regex = /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+(?:public\.)?([a-z_][a-z0-9_]*)\s*\(/gi;
      for (const m of sql.matchAll(regex)) {
        const fnName = m[1].toLowerCase();
        const openIdx = (m.index ?? 0) + m[0].length - 1;
        const closeIdx = findMatchingParen(sql, openIdx);
        if (closeIdx === -1) continue;
        const paramsRaw = sql.slice(openIdx + 1, closeIdx);
        const asIdx = sql.indexOf('AS $$', closeIdx);
        if (asIdx === -1) continue;
        const endIdx = sql.indexOf('$$;', asIdx + 5);
        if (endIdx === -1) continue;

        const attrHeader = sql.slice(closeIdx + 1, asIdx);
        const langMatch = attrHeader.match(/LANGUAGE\s+([a-z_]+)/i);
        const language = (langMatch?.[1] ?? 'sql').toLowerCase();
        let returnsTableRaw = '';
        const rtMatch = attrHeader.match(/RETURNS\s+TABLE\s*\(/i);
        if (rtMatch && rtMatch.index !== undefined) {
          const rtOpen = rtMatch.index + rtMatch[0].length - 1;
          const rtClose = findMatchingParen(attrHeader, rtOpen);
          if (rtClose !== -1) returnsTableRaw = attrHeader.slice(rtOpen + 1, rtClose);
        }

        const dollarBody = stripCommentsAndStrings(sql.slice(asIdx + 5, endIdx));
        if (language !== 'plpgsql') {
          fns.push({ fnName, paramsRaw, returnsTableRaw, language, declareRaw: '', bodyRaw: dollarBody });
          continue;
        }
        const beginMatch = dollarBody.match(/\bBEGIN\b/i);
        if (!beginMatch || beginMatch.index === undefined) continue;
        const declareRaw = dollarBody.slice(0, beginMatch.index);
        const endBodyIdx = dollarBody.search(/\bEND\s*;?\s*$/i);
        const bodyRaw =
          endBodyIdx > beginMatch.index
            ? dollarBody.slice(beginMatch.index + 5, endBodyIdx)
            : dollarBody.slice(beginMatch.index + 5);

        fns.push({ fnName, paramsRaw, returnsTableRaw, language, declareRaw, bodyRaw });
      }
      return fns;
    };

    const maskUpdateSetLhs = (stmt: string): string => {
      const updateMatch = stmt.match(/\bUPDATE\b/i);
      if (!updateMatch || updateMatch.index === undefined) return stmt;
      const setMatch = stmt.slice(updateMatch.index).match(/\bSET\b/i);
      if (!setMatch || setMatch.index === undefined) return stmt;
      const setEndIdx = updateMatch.index + setMatch.index + setMatch[0].length;

      // Locate WHERE / FROM / RETURNING at parenthesis depth 0 after SET
      let clauseEnd = stmt.length;
      let depth = 0;
      for (let i = setEndIdx; i < stmt.length; i++) {
        if (stmt[i] === '(') depth++;
        else if (stmt[i] === ')' && depth > 0) depth--;
        else if (depth === 0) {
          const tail = stmt.slice(i);
          if (/^(?:FROM|WHERE|RETURNING)\b/i.test(tail) && (i === 0 || !/[a-z0-9_]/i.test(stmt[i - 1]))) {
            clauseEnd = i;
            break;
          }
        }
      }

      const setSegment = stmt.slice(setEndIdx, clauseEnd);
      // Replace top-level LHS target column identifier before '=' inside SET segment
      let out = '';
      depth = 0;
      let expectLhs = true;
      for (let i = 0; i < setSegment.length; i++) {
        const ch = setSegment[i];
        if (ch === '(') {
          depth++;
          out += ch;
        } else if (ch === ')' && depth > 0) {
          depth--;
          out += ch;
        } else if (depth === 0 && ch === ',') {
          expectLhs = true;
          out += ch;
        } else if (expectLhs && depth === 0) {
          const lhsMatch = setSegment.slice(i).match(/^(\s*)([a-z_][a-z0-9_]*)(\s*=)/i);
          if (lhsMatch) {
            out += lhsMatch[1] + ' '.repeat(lhsMatch[2].length) + lhsMatch[3];
            i += lhsMatch[0].length - 1;
            expectLhs = false;
            continue;
          }
          if (!/\s/.test(ch)) expectLhs = false;
          out += ch;
        } else {
          out += ch;
        }
      }
      return stmt.slice(0, setEndIdx) + out + stmt.slice(clauseEnd);
    };

    const maskInsertTargetColumnList = (stmt: string): string => {
      const m = stmt.match(/\bINSERT\s+INTO\s+(?:public\.)?[a-z_][a-z0-9_]*\s*\(/i);
      if (!m || m.index === undefined) return stmt;
      const openIdx = m.index + m[0].length - 1;
      const closeIdx = findMatchingParen(stmt, openIdx);
      if (closeIdx === -1) return stmt;
      return stmt.slice(0, openIdx + 1) + ' '.repeat(closeIdx - openIdx - 1) + stmt.slice(closeIdx);
    };

    interface CollisionFinding {
      fnName: string;
      identifier: string;
      tables: string[];
      statementSnippet: string;
    }

    const scanPlpgsqlVariableColumnCollisions = (sqlChunks: string[]): CollisionFinding[] => {
      const tableSchemas = collectTableSchemas(sqlChunks);
      const activeFunctions = new Map<string, ParsedFn>();
      for (const chunk of sqlChunks) {
        for (const fn of extractAllFunctions(chunk)) {
          activeFunctions.set(fn.fnName, fn);
        }
      }

      const findings: CollisionFinding[] = [];
      for (const fn of activeFunctions.values()) {
        if (fn.language !== 'plpgsql') continue;

        const vars = new Set<string>();
        // Extract parameter names (including OUT/INOUT/IN)
        for (const param of splitTopLevelComma(fn.paramsRaw)) {
          const cleaned = param.replace(/^(?:IN|OUT|INOUT|VARIADIC)\s+/i, '').trim();
          const name = cleaned.split(/\s+/)[0]?.toLowerCase();
          if (name && /^[a-z_][a-z0-9_]*$/.test(name)) vars.add(name);
        }
        // Extract RETURNS TABLE column variables
        for (const rtCol of splitTopLevelComma(fn.returnsTableRaw)) {
          const name = rtCol.trim().split(/\s+/)[0]?.toLowerCase();
          if (name && /^[a-z_][a-z0-9_]*$/.test(name)) vars.add(name);
        }
        // Extract DECLARE variables (excluding CONSTANT names starting with anything, still extract all declared names)
        for (const declLine of fn.declareRaw.split(';')) {
          const trimmed = declLine.replace(/^\s*DECLARE\b/i, '').trim();
          if (!trimmed) continue;
          const m = trimmed.match(/^([a-z_][a-z0-9_]*)\s+/i);
          if (m) vars.add(m[1].toLowerCase());
        }
        // Extract FOR <var> IN loop variables
        for (const forMatch of fn.bodyRaw.matchAll(/\bFOR\s+([a-z_][a-z0-9_]*)\s+IN\b/gi)) {
          vars.add(forMatch[1].toLowerCase());
        }

        if (vars.size === 0) continue;

        // Split function body into individual statements by ';'
        for (const rawStmt of fn.bodyRaw.split(';')) {
          const stmt = rawStmt.trim();
          if (!stmt) continue;

          // Ignore pure PL/pgSQL control/assignment statements that contain no table DML/query
          const referencedTables = new Set<string>();
          for (const tm of stmt.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+(?:public\.)?([a-z_][a-z0-9_]*)\b/gi)) {
            const tbl = tm[1].toLowerCase();
            if (tableSchemas.has(tbl)) referencedTables.add(tbl);
          }
          if (referencedTables.size === 0) continue;

          const activeCols = new Set<string>();
          for (const tbl of referencedTables) {
            for (const c of tableSchemas.get(tbl) ?? []) activeCols.add(c);
          }

          const collidingCandidates = new Set<string>();
          for (const v of vars) {
            if (activeCols.has(v)) collidingCandidates.add(v);
          }
          if (collidingCandidates.size === 0) continue;

          // Normalize away safe non-ambiguous SQL positions before checking bare identifiers
          let scrubbed = maskInsertTargetColumnList(stmt);
          scrubbed = maskUpdateSetLhs(scrubbed);
          // Mask ON CONFLICT ON CONSTRAINT <constraint_name>
          scrubbed = scrubbed.replace(/\bON\s+CONFLICT\s+ON\s+CONSTRAINT\s+[a-z_][a-z0-9_]*/gi, 'ON CONFLICT ON CONSTRAINT ');
          // Mask output aliases (`AS alias`) and table refs (`FROM|JOIN|UPDATE|INTO [public.]tbl`)
          scrubbed = scrubbed.replace(/\bAS\s+[a-z_][a-z0-9_]*/gi, 'AS ');
          scrubbed = scrubbed.replace(/\b(FROM|JOIN|UPDATE|INTO)\s+(?:public\.)?[a-z_][a-z0-9_]*/gi, '$1 ');
          // Mask named parameter arguments (`arg_name =>`)
          scrubbed = scrubbed.replace(/\b[a-z_][a-z0-9_]*\s*=>/gi, ' ');
          // Mask PL/pgSQL `INTO [STRICT] var1, var2` target variables (PostgreSQL resolves INTO targets strictly as PL/pgSQL variables)
          scrubbed = scrubbed.replace(/\bINTO\s+(?:STRICT\s+)?[a-z_][a-z0-9_]*(?:\s*,\s*[a-z_][a-z0-9_]*)*/gi, 'INTO ');
          // Mask RETURN QUERY SELECT ...? No, expressions in RETURN QUERY SELECT CAN collide! Keep expressions.

          const identRegex = /\b([a-z_][a-z0-9_]*)\b/gi;
          let match: RegExpExecArray | null;
          while ((match = identRegex.exec(scrubbed)) !== null) {
            const ident = match[1].toLowerCase();
            if (!collidingCandidates.has(ident)) continue;

            const startIdx = match.index;
            const endIdx = startIdx + match[0].length;
            const prevChar = startIdx > 0 ? scrubbed[startIdx - 1] : '';
            const prevTwo = startIdx > 1 ? scrubbed.slice(startIdx - 2, startIdx) : '';
            const afterSlice = scrubbed.slice(endIdx);

            // Skip qualified references (alias.col), type casts (::col), and function calls (fn(...))
            if (prevChar === '.' || prevTwo === '::') continue;
            if (/^\s*\(/.test(afterSlice)) continue;

            findings.push({
              fnName: fn.fnName,
              identifier: ident,
              tables: Array.from(referencedTables),
              statementSnippet: stmt.replace(/\s+/g, ' ').slice(0, 140),
            });
          }
        }
      }
      return findings;
    };

    const allMigrationChunks = fullPlan.map((m) => fs.readFileSync(m.fullPath, 'utf8'));
    const liveFindings = scanPlpgsqlVariableColumnCollisions(allMigrationChunks);
    assert.deepEqual(
      liveFindings,
      [],
      `Detected unresolved PL/pgSQL variable-vs-column collisions in active migrations 001-013: ${JSON.stringify(liveFindings)}`
    );

    // Positive & negative synthetic detector fixture verification
    const syntheticSchemaSql = `
      CREATE TABLE public.billing_checkout_intents (
        id TEXT PRIMARY KEY,
        subscription_id TEXT NOT NULL,
        intent_kind TEXT NOT NULL,
        status TEXT NOT NULL
      );
    `;
    const vulnerableSyntheticFn = `
      CREATE OR REPLACE FUNCTION public.test_ambiguous_intent(p_sub_id TEXT)
      RETURNS TABLE (intent_kind TEXT, status TEXT)
      LANGUAGE plpgsql
      AS $$
      BEGIN
        UPDATE public.billing_checkout_intents
        SET status = 'superseded'
        WHERE subscription_id = p_sub_id
          AND intent_kind IN ('renewal');
        RETURN QUERY SELECT 'renewal'::TEXT, 'superseded'::TEXT;
      END;
      $$;
    `;
    const safeAliasedSyntheticFn = `
      CREATE OR REPLACE FUNCTION public.test_ambiguous_intent(p_sub_id TEXT)
      RETURNS TABLE (intent_kind TEXT, status TEXT)
      LANGUAGE plpgsql
      AS $$
      BEGIN
        UPDATE public.billing_checkout_intents AS bci
        SET status = 'superseded'
        WHERE bci.subscription_id = p_sub_id
          AND bci.intent_kind IN ('renewal');
        RETURN QUERY SELECT 'renewal'::TEXT, 'superseded'::TEXT;
      END;
      $$;
    `;

    const positiveHits = scanPlpgsqlVariableColumnCollisions([syntheticSchemaSql, vulnerableSyntheticFn]);
    assert.equal(positiveHits.length, 1);
    assert.equal(positiveHits[0]?.identifier, 'intent_kind');

    const negativeHits = scanPlpgsqlVariableColumnCollisions([syntheticSchemaSql, safeAliasedSyntheticFn]);
    assert.deepEqual(negativeHits, []);
  });

  it('12. Migrations 014 & 015 remove FOR UPDATE on append-only subscription_payments, preserve webhook ACLs, and secure runtime_app_state', () => {
    const sql014 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '014_stage2b3_subscription_payments_readonly_dedup.sql'),
      'utf8'
    );
    const sql012 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '012_stage2b2_remediation_hardening.sql'),
      'utf8'
    );

    const fn012 = extractFunctionBody(sql012, 'billing_apply_verified_webhook_outcome_v2');
    const fn014 = extractFunctionBody(sql014, 'billing_apply_verified_webhook_outcome_v2');

    assert.equal(
      fn014.slice(0, fn014.indexOf('AS $$')).replace(/\s+/g, ' ').trim(),
      fn012.slice(0, fn012.indexOf('AS $$')).replace(/\s+/g, ' ').trim(),
      'Migration 014 must preserve billing_apply_verified_webhook_outcome_v2 header and RETURNS TABLE signature verbatim'
    );

    // Zero FOR UPDATE / FOR NO KEY UPDATE / FOR SHARE on public.subscription_payments inside Migration 014
    const spLockRegex = /FROM\s+public\.subscription_payments[\s\S]{0,240}?FOR\s+(?:UPDATE|NO\s+KEY\s+UPDATE|SHARE|KEY\s+SHARE)\b/gi;
    assert.deepEqual(Array.from(fn014.matchAll(spLockRegex)), []);

    // Still acquires transaction-scoped billing_tx advisory lock prior to org/sub/payment checks
    assert.ok(fn014.includes("pg_advisory_xact_lock(hashtext('billing_tx:' || v_provider || ':' || v_provider_tx_id)::BIGINT)"));

    // Never grants UPDATE or DELETE on subscription_payments
    assert.equal(/GRANT[^;]*\b(?:UPDATE|DELETE|TRUNCATE)\b[^;]*ON[^;]*subscription_payments/i.test(sql014), false);
    assert.ok(sql014.includes('GRANT EXECUTE ON FUNCTION public.billing_apply_verified_webhook_outcome_v2'));
    assert.ok(sql014.includes('TO focus_webhook_runtime;'));
    assert.ok(sql014.includes("VALUES (14, '014_stage2b3_subscription_payments_readonly_dedup')"));

    const sql015 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '015_stage2b4_runtime_app_state.sql'),
      'utf8'
    );
    assert.ok(sql015.includes('CREATE TABLE IF NOT EXISTS public.focus_runtime_state'));
    assert.ok(sql015.includes('ALTER TABLE public.focus_runtime_state ENABLE ROW LEVEL SECURITY;'));
    assert.ok(sql015.includes('ALTER TABLE public.focus_runtime_state FORCE ROW LEVEL SECURITY;'));
    assert.ok(sql015.includes('REVOKE ALL ON TABLE public.focus_runtime_state FROM PUBLIC, focus_app_runtime, focus_webhook_runtime;'));
    assert.ok(sql015.includes('GRANT EXECUTE ON FUNCTION public.runtime_app_state_load(TEXT) TO focus_app_runtime;'));
    assert.ok(sql015.includes('GRANT EXECUTE ON FUNCTION public.runtime_app_state_save(TEXT, BIGINT, JSONB) TO focus_app_runtime;'));
    assert.ok(sql015.includes("VALUES (15, '015_stage2b4_runtime_app_state')"));
  });
});



