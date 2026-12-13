#!/usr/bin/env node
/**
 * Real Two-Session PostgreSQL 16 Concurrency Harness (Stage 2B.2.4)
 *
 * Manual execution ONLY against an authorized disposable/ephemeral PG 16 test database.
 * NEVER run against production; enforces strict fail-closed disposable-DB environment
 * guards on every exported entrypoint before opening any connection pool:
 *   - NODE_ENV !== 'production'
 *   - FOCUS_DISPOSABLE_TEST_DB === 'true'
 *   - FOCUS_TEST_DB_NAME matching BOTH connection URIs' database names and test naming policy
 *
 * Verifies under real PG 16 MVCC:
 *   1. Concurrent two-runner `executeMigrationPlan()` advisory locking without
 *      duplicate DDL execution.
 *   2. Concurrent two-session `billing_apply_verified_webhook_outcome_v2()` synchronized
 *      at a pre-RPC transaction overlap barrier (after `BEGIN` + `SET LOCAL ROLE`)
 *      with two distinct `external_event_id`s sharing one `provider_transaction_id`,
 *      proving exactly one `applied = true`, one `applied = false`, one
 *      `subscription_payments` row, and one active contract/period extension.
 *
 * Required environment variables:
 *   - DATABASE_URL_MIGRATOR   (role: focus_migrate_service)
 *   - DATABASE_URL_WEBHOOK    (role: focus_webhook_service)
 *   - FOCUS_DISPOSABLE_TEST_DB=true
 *   - FOCUS_TEST_DB_NAME=<disposable_test_db_name>
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  buildMigrationPoolConfig,
  executeMigrationPlan,
  getMigrationConnectionString,
  parsePostgresUri,
  redactConnectionString,
} from '../migrate.mjs';

const __filename = fileURLToPath(import.meta.url);

const DISALLOWED_PROD_DB_OR_HOST_PATTERN = /(?:^|[._-])(prod|production|live|main|primary)(?:$|[._-])/i;
const DISALLOWED_PROD_SOCKET_OR_HOST_PATTERN = /(?:^|[._:/\\-])(prod|production|live|main|primary)(?:$|[._:/\\-])/i;
const REQUIRED_TEST_DB_NAME_PATTERN = /(?:test|ci|scratch|disposable|ephemeral|conc)/i;

export function getWebhookConnectionString(env = process.env) {
  const raw = env?.DATABASE_URL_WEBHOOK;
  if (!raw || typeof raw !== 'string' || raw.trim() === '') {
    throw new Error(
      'Missing DATABASE_URL_WEBHOOK environment variable (must connect as focus_webhook_service).'
    );
  }
  const trimmed = raw.trim();
  let parsed;
  try {
    parsed = parsePostgresUri(trimmed);
  } catch {
    throw new Error(
      `Invalid DATABASE_URL_WEBHOOK URI format: ${redactConnectionString(trimmed)}`
    );
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('Invalid DATABASE_URL_WEBHOOK protocol; expected postgresql://.');
  }
  return trimmed;
}

/**
 * Fail-closed disposable database guard invoked by all exported harness entrypoints
 * before creating any PostgreSQL pool or opening any connection.
 */
export function assertDisposableTestDatabase(connectionStrings, env = process.env) {
  if (!Array.isArray(connectionStrings) || connectionStrings.length === 0) {
    throw new Error('assertDisposableTestDatabase requires at least one connection string.');
  }

  const nodeEnv = String(env?.NODE_ENV || '').trim().toLowerCase();
  if (nodeEnv === 'production') {
    throw new Error(
      'REFUSING CONCURRENCY HARNESS: NODE_ENV=production is forbidden; use an isolated disposable test database.'
    );
  }

  if (String(env?.FOCUS_DISPOSABLE_TEST_DB || '').trim() !== 'true') {
    throw new Error(
      'REFUSING CONCURRENCY HARNESS: FOCUS_DISPOSABLE_TEST_DB=true must be explicitly set for disposable test database execution.'
    );
  }

  const expectedDbName = String(env?.FOCUS_TEST_DB_NAME || '').trim();
  if (!expectedDbName) {
    throw new Error(
      'REFUSING CONCURRENCY HARNESS: FOCUS_TEST_DB_NAME must specify the disposable test database name.'
    );
  }

  if (DISALLOWED_PROD_DB_OR_HOST_PATTERN.test(expectedDbName)) {
    throw new Error(
      `REFUSING CONCURRENCY HARNESS: FOCUS_TEST_DB_NAME "${expectedDbName}" matches forbidden production naming pattern.`
    );
  }

  if (!REQUIRED_TEST_DB_NAME_PATTERN.test(expectedDbName)) {
    throw new Error(
      `REFUSING CONCURRENCY HARNESS: FOCUS_TEST_DB_NAME "${expectedDbName}" must include an explicit test/disposable marker (test, ci, scratch, disposable, ephemeral, or conc).`
    );
  }

  for (const rawUri of connectionStrings) {
    if (typeof rawUri !== 'string' || rawUri.trim() === '') {
      throw new Error('REFUSING CONCURRENCY HARNESS: empty connection string supplied.');
    }

    let parsed;
    try {
      parsed = parsePostgresUri(rawUri.trim());
    } catch {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: invalid database URI (${redactConnectionString(rawUri)}).`
      );
    }

    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: invalid protocol in ${redactConnectionString(rawUri)}.`
      );
    }

    const host = String(parsed.hostname || '').trim();
    const queryHostParams = parsed.searchParams.getAll('host');
    if (queryHostParams.length > 1) {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: multiple ?host= parameters in ${redactConnectionString(rawUri)} are disallowed.`
      );
    }

    const hasQueryHostParam = parsed.searchParams.has('host');
    const queryHost = hasQueryHostParam ? String(queryHostParams[0] ?? '').trim() : '';
    if (hasQueryHostParam && !queryHost) {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: empty ?host= parameter in ${redactConnectionString(rawUri)}.`
      );
    }

    if (!host && !queryHost) {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: missing hostname or ?host= socket target in ${redactConnectionString(rawUri)}.`
      );
    }

    if (queryHost) {
      if (/[\r\n\0]/.test(queryHost) || queryHost.includes('..')) {
        throw new Error(
          `REFUSING CONCURRENCY HARNESS: unsafe ?host= socket/host parameter in ${redactConnectionString(rawUri)}.`
        );
      }
      if (DISALLOWED_PROD_SOCKET_OR_HOST_PATTERN.test(queryHost)) {
        throw new Error(
          `REFUSING CONCURRENCY HARNESS: ?host= target "${queryHost}" in ${redactConnectionString(rawUri)} appears to target a production environment.`
        );
      }
    }

    if (host && (DISALLOWED_PROD_DB_OR_HOST_PATTERN.test(host) || DISALLOWED_PROD_SOCKET_OR_HOST_PATTERN.test(host))) {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: hostname "${host}" in ${redactConnectionString(rawUri)} appears to target a production environment.`
      );
    }

    const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '').trim();
    if (!dbName) {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: missing database name in ${redactConnectionString(rawUri)}.`
      );
    }

    if (DISALLOWED_PROD_DB_OR_HOST_PATTERN.test(dbName)) {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: database name "${dbName}" in ${redactConnectionString(rawUri)} matches forbidden production naming pattern.`
      );
    }

    if (!REQUIRED_TEST_DB_NAME_PATTERN.test(dbName)) {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: database name "${dbName}" in ${redactConnectionString(rawUri)} lacks a disposable/test marker.`
      );
    }

    if (dbName !== expectedDbName) {
      throw new Error(
        `REFUSING CONCURRENCY HARNESS: database "${dbName}" in ${redactConnectionString(rawUri)} does not match FOCUS_TEST_DB_NAME "${expectedDbName}".`
      );
    }
  }

  return {
    databaseName: expectedDbName,
    verifiedUriCount: connectionStrings.length,
  };
}

/**
 * Deterministic async N-party synchronization barrier ensuring all competing
 * sessions reach the same transaction stage before racing the target RPC.
 */
export function createAsyncBarrier(parties = 2) {
  if (!Number.isInteger(parties) || parties < 1) {
    throw new Error(`Invalid barrier party count: ${parties}`);
  }

  let arrived = 0;
  let abortedError = null;
  const waiters = [];

  return {
    get arrivedCount() {
      return arrived;
    },
    arrive() {
      if (abortedError) {
        return Promise.reject(abortedError);
      }
      arrived += 1;
      if (arrived >= parties) {
        while (waiters.length > 0) {
          waiters.shift().resolve();
        }
        return Promise.resolve();
      }
      return new Promise((resolve, reject) => {
        waiters.push({ resolve, reject });
      });
    },
    abort(err) {
      if (abortedError) return;
      abortedError = err instanceof Error ? err : new Error(String(err));
      while (waiters.length > 0) {
        waiters.shift().reject(abortedError);
      }
    },
  };
}

/**
 * Runs two independent PostgreSQL sessions concurrently through `executeMigrationPlan`
 * using the advisory lock path, proving serialized execution without duplicate DDL.
 */
export async function runConcurrentMigrationHarness({
  migratorConnectionString,
  env = process.env,
  createPool = (cfg) => new pg.Pool(cfg),
}) {
  assertDisposableTestDatabase([migratorConnectionString], env);

  const poolConfig = buildMigrationPoolConfig(migratorConnectionString, env);
  const poolA = createPool(poolConfig);
  const poolB = createPool(poolConfig);
  let clientA = null;
  let clientB = null;

  try {
    clientA = await poolA.connect();
    clientB = await poolB.connect();

    const [resA, resB] = await Promise.all([
      executeMigrationPlan({ client: clientA, log: () => {} }),
      executeMigrationPlan({ client: clientB, log: () => {} }),
    ]);

    const totalAppliedVersions = new Set([...resA.applied, ...resB.applied]);
    assert.equal(
      resA.applied.length + resB.applied.length,
      totalAppliedVersions.size,
      'No migration version may be applied by both concurrent runners'
    );

    return { runnerA: resA, runnerB: resB };
  } finally {
    if (clientA) clientA.release();
    if (clientB) clientB.release();
    await Promise.all([poolA.end(), poolB.end()]);
  }
}

/**
 * Seeds a disposable test organization/subscription + two distinct claimed webhook
 * events sharing one `provider_transaction_id`, aligns two independent webhook
 * sessions inside open transactions at a shared pre-RPC barrier, races them
 * concurrently against PostgreSQL 16, verifies invariants, and fails loudly if
 * disposable fixture decommissioning encounters any error.
 *
 * Immutable ledger/audit tables (`subscription_payments`, `subscription_history`,
 * `audit_logs`, `payment_webhook_events`) intentionally disallow `DELETE` for
 * `focus_definer` under migrations 011–012 and are preserved inside the strictly
 * enforced disposable test database until that database is dropped/recreated.
 */
export async function runConcurrentWebhookDuplicateTxHarness({
  migratorConnectionString,
  webhookConnectionString,
  env = process.env,
  createPool = (cfg) => new pg.Pool(cfg),
}) {
  assertDisposableTestDatabase([migratorConnectionString, webhookConnectionString], env);

  const migratorPool = createPool(buildMigrationPoolConfig(migratorConnectionString, env));
  const webhookPoolA = createPool(buildMigrationPoolConfig(webhookConnectionString, env));
  const webhookPoolB = createPool(buildMigrationPoolConfig(webhookConnectionString, env));

  let setupClient = null;
  let whClientA = null;
  let whClientB = null;

  const suffix = crypto.randomBytes(6).toString('hex');
  const orgId = `conc-org-${suffix}`;
  const subId = `conc-sub-${suffix}`;
  const provider = 'stripe';
  const sharedTxId = `ch_conc_${suffix}`;
  const eventIdA = `evt_conc_a_${suffix}`;
  const eventIdB = `evt_conc_b_${suffix}`;
  const initialEnd = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);

  let fixtureSeeded = false;
  let testError = null;
  let cleanupError = null;

  try {
    setupClient = await migratorPool.connect();
    whClientA = await webhookPoolA.connect();
    whClientB = await webhookPoolB.connect();

    // Seed disposable fixture under focus_definer
    await setupClient.query('BEGIN;');
    await setupClient.query('SET LOCAL ROLE focus_definer;');
    await setupClient.query(
      `INSERT INTO public.organizations (
         id, name, slug, domain, subscription_plan, subscription_status, seat_limit, monthly_price_estimate
       ) VALUES ($1, $2, $3, 'work', 'FOCUS Starter', 'active', 25, 199.00);`,
      [orgId, `Concurrency Probe ${suffix}`, `conc-probe-${suffix}`]
    );
    await setupClient.query(
      `INSERT INTO public.subscriptions (
         id, organization_id, plan_tier, plan_name, status, payment_status, billing_cycle,
         seat_limit, included_seats, additional_purchased_seats, monthly_price_usd, contract_price_usd,
         start_date, end_date, currency
       ) VALUES ($1, $2, 'starter', 'FOCUS Starter', 'active', 'paid', 'monthly', 25, 25, 0, 199.00, 199.00, NOW(), $3, 'USD');`,
      [subId, orgId, initialEnd.toISOString()]
    );
    await setupClient.query(
      `INSERT INTO public.payment_webhook_events (id, provider, external_event_id, event_type, organization_id, payload_sha256)
       VALUES ($1, $2, $3, 'invoice.paid', $4, $5),
              ($6, $2, $7, 'invoice.paid', $4, $8);`,
      [
        `whk-a-${suffix}`,
        provider,
        eventIdA,
        orgId,
        crypto.createHash('sha256').update(`payload-a-${suffix}`).digest('hex'),
        `whk-b-${suffix}`,
        eventIdB,
        crypto.createHash('sha256').update(`payload-b-${suffix}`).digest('hex'),
      ]
    );
    await setupClient.query('COMMIT;');
    fixtureSeeded = true;

    // Synchronize both independent PostgreSQL sessions inside active transactions
    // as `focus_webhook_runtime` before simultaneously invoking the billing RPC.
    const overlapBarrier = createAsyncBarrier(2);
    const invokeSession = async (client, eventId) => {
      let txOpen = false;
      try {
        await client.query('BEGIN;');
        txOpen = true;
        await client.query('SET LOCAL ROLE focus_webhook_runtime;');
        await overlapBarrier.arrive();
        const res = await client.query(
          `SELECT * FROM public.billing_apply_verified_webhook_outcome_v2(
             $1, $2, 'invoice.paid', $3, NULL,
             199.00, 'USD', $4, NULL, NULL, NULL, NULL, NULL, NOW(),
             'monthly', 'starter', NULL, NULL, NULL, FALSE, FALSE
           );`,
          [provider, eventId, orgId, sharedTxId]
        );
        await client.query('COMMIT;');
        txOpen = false;
        return res.rows[0];
      } catch (err) {
        overlapBarrier.abort(err);
        if (txOpen) {
          try {
            await client.query('ROLLBACK;');
          } catch (rbErr) {
            throw new AggregateError(
              [err, rbErr],
              `Webhook harness session failed and ROLLBACK also failed: ${rbErr instanceof Error ? rbErr.message : String(rbErr)}`
            );
          }
        }
        throw err;
      }
    };

    const [outcomeA, outcomeB] = await Promise.all([
      invokeSession(whClientA, eventIdA),
      invokeSession(whClientB, eventIdB),
    ]);

    const appliedFlags = [Boolean(outcomeA?.applied), Boolean(outcomeB?.applied)].sort();
    assert.deepEqual(
      appliedFlags,
      [false, true],
      `Expected exactly one applied=true and one applied=false, got A=${outcomeA?.applied}, B=${outcomeB?.applied}`
    );

    // Assert exact single settlement & single period extension
    let verifyTxOpen = false;
    let payCountRes;
    let activeContractRes;
    let subRes;
    try {
      await setupClient.query('BEGIN;');
      verifyTxOpen = true;
      await setupClient.query('SET LOCAL ROLE focus_definer;');
      payCountRes = await setupClient.query(
        `SELECT COUNT(*)::INTEGER AS cnt
         FROM public.subscription_payments
         WHERE provider = $1 AND provider_transaction_id = $2;`,
        [provider, sharedTxId]
      );
      activeContractRes = await setupClient.query(
        `SELECT COUNT(*)::INTEGER AS cnt
         FROM public.subscription_contracts
         WHERE subscription_id = $1 AND status = 'active';`,
        [subId]
      );
      subRes = await setupClient.query(
        `SELECT end_date FROM public.subscriptions WHERE id = $1;`,
        [subId]
      );
      await setupClient.query('COMMIT;');
      verifyTxOpen = false;
    } catch (verifyErr) {
      if (verifyTxOpen) {
        try {
          await setupClient.query('ROLLBACK;');
        } catch (rbErr) {
          throw new AggregateError(
            [verifyErr, rbErr],
            `Harness invariant verification query failed and ROLLBACK also failed: ${rbErr instanceof Error ? rbErr.message : String(rbErr)}`
          );
        }
      }
      throw verifyErr;
    }

    assert.equal(payCountRes.rows[0]?.cnt, 1, 'Expected exactly 1 subscription_payments row');
    assert.equal(activeContractRes.rows[0]?.cnt, 1, 'Expected exactly 1 active contract row');

    const finalEndMs = new Date(subRes.rows[0].end_date).getTime();
    const expectedSingleExtMs = initialEnd.getTime() + 30 * 24 * 60 * 60 * 1000;
    assert.ok(
      Math.abs(finalEndMs - expectedSingleExtMs) < 60_000,
      `Expected exactly one +30d period extension, got diff ${(finalEndMs - expectedSingleExtMs) / 1000}s`
    );

    return {
      outcomeA,
      outcomeB,
      paymentCount: 1,
      activeContracts: 1,
      cleanup: {
        mode: 'decommissioned_in_disposable_db',
        immutableLedgerPreserved: true,
        organizationId: orgId,
        subscriptionId: subId,
      },
    };
  } catch (err) {
    testError = err;
    throw err;
  } finally {
    try {
      if (setupClient && fixtureSeeded) {
        let cleanupTxOpen = false;
        try {
          await setupClient.query('BEGIN;');
          cleanupTxOpen = true;
          await setupClient.query('SET LOCAL ROLE focus_definer;');
          await setupClient.query(
            `UPDATE public.subscription_contracts
             SET status = 'cancelled'
             WHERE subscription_id = $1
               AND status IN ('active', 'extended', 'renewed');`,
            [subId]
          );
          await setupClient.query(
            `UPDATE public.subscriptions
             SET status = 'cancelled',
                 access_blocked = TRUE,
                 auto_renew = FALSE,
                 suspension_reason = 'Disposable concurrency harness fixture decommissioned',
                 updated_at = NOW()
             WHERE id = $1;`,
            [subId]
          );
          await setupClient.query(
            `UPDATE public.organizations
             SET subscription_status = 'cancelled',
                 access_blocked = TRUE,
                 updated_at = NOW()
             WHERE id = $1;`,
            [orgId]
          );
          await setupClient.query('COMMIT;');
          cleanupTxOpen = false;
        } catch (err) {
          cleanupError = err;
          if (cleanupTxOpen) {
            try {
              await setupClient.query('ROLLBACK;');
            } catch (rbErr) {
              cleanupError = new AggregateError(
                [err, rbErr],
                `Disposable fixture cleanup failed and ROLLBACK failed: ${rbErr instanceof Error ? rbErr.message : String(rbErr)}`
              );
            }
          }
        }
      }
    } finally {
      if (setupClient) setupClient.release();
      if (whClientA) whClientA.release();
      if (whClientB) whClientB.release();
      await Promise.all([migratorPool.end(), webhookPoolA.end(), webhookPoolB.end()]);
    }

    if (cleanupError) {
      if (testError) {
        throw new AggregateError(
          [testError, cleanupError],
          `Harness test failed AND disposable fixture cleanup failed: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`
        );
      }
      throw cleanupError;
    }
  }
}

async function main() {
  const migratorConn = getMigrationConnectionString(process.env);
  const webhookConn = getWebhookConnectionString(process.env);
  assertDisposableTestDatabase([migratorConn, webhookConn], process.env);

  const migResult = await runConcurrentMigrationHarness({ migratorConnectionString: migratorConn });
  const whkResult = await runConcurrentWebhookDuplicateTxHarness({
    migratorConnectionString: migratorConn,
    webhookConnectionString: webhookConn,
  });

  process.stdout.write(
    `${JSON.stringify({ ok: true, concurrentMigrations: migResult, concurrentWebhook: whkResult }, null, 2)}\n`
  );
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isEntrypoint) {
  main().catch((err) => {
    const msg = redactConnectionString(err instanceof Error ? err.stack ?? err.message : String(err));
    process.stderr.write(`${msg}\n`);
    process.exitCode = 1;
  });
}
