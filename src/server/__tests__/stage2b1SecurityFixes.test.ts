import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { normalizeVerifiedWebhookEvent } from '../paymentGateway.ts';
import {
  MIGRATION_009_TARGET_TABLES,
  MIGRATION_009_TEMP_POLICY_NAME,
  buildMigration009AtomicSql,
  buildMigrationExecutionPlan,
  discoverMigrationFiles,
  stripOuterSqlTransactionBoundaries,
} from '../../../scripts/db/migrate.mjs';

const ROOT_DIR = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'migrations');

describe('Stage 2B.1 — Security, Migration 009 Wrapper & Webhook Intent Binding Unit Verification', () => {
  it('01. normalizeVerifiedWebhookEvent extracts pendingUpgradeId and seatPurchaseId across Stripe, Paddle, and Tranzila', () => {
    const stripeObj = {
      id: 'evt_stripe_upg_1',
      type: 'invoice.paid',
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: 'in_upg_1',
          charge: 'ch_upg_1',
          customer: 'cus_1',
          subscription: 'sub_1',
          amount_paid: 89900,
          currency: 'usd',
          metadata: {
            organizationId: 'org-alpha',
            planTier: 'enterprise',
            billingCycle: 'monthly',
            pendingUpgradeId: 'chk-up-stripe-001',
          },
        },
      },
    };
    const stripeEvent = normalizeVerifiedWebhookEvent(
      'stripe',
      Buffer.from(JSON.stringify(stripeObj), 'utf8'),
      stripeObj
    );
    assert.equal(stripeEvent.pendingUpgradeId, 'chk-up-stripe-001');
    assert.equal(stripeEvent.seatPurchaseId, undefined);
    assert.equal(stripeEvent.planTier, 'enterprise');

    const paddleObj = {
      event_id: 'evt_paddle_upg_1',
      event_type: 'transaction.completed',
      occurred_at: new Date().toISOString(),
      data: {
        id: 'txn_pdl_1',
        amountUsd: 449,
        currency: 'USD',
        custom_data: {
          organization_id: 'org-beta',
          planTier: 'growth',
          billingCycle: 'monthly',
          pending_upgrade_id: 'chk-up-paddle-002',
        },
      },
    };
    const paddleEvent = normalizeVerifiedWebhookEvent(
      'paddle',
      Buffer.from(JSON.stringify(paddleObj), 'utf8'),
      paddleObj
    );
    assert.equal(paddleEvent.organizationId, 'org-beta');
    assert.equal(paddleEvent.pendingUpgradeId, 'chk-up-paddle-002');

    const tranzilaSeatObj = {
      eventId: 'evt_trnz_seat_1',
      eventType: 'payment.succeeded',
      metadata: {
        organizationId: 'org-gamma',
        seat_purchase_id: 'seat-trnz-003',
        additionalSeats: 25,
      },
      data: {
        id: 'trnz_003',
        amountUsd: 100,
        currency: 'USD',
      },
    };
    const tranzilaEvent = normalizeVerifiedWebhookEvent(
      'tranzila',
      Buffer.from(JSON.stringify(tranzilaSeatObj), 'utf8'),
      tranzilaSeatObj
    );
    assert.equal(tranzilaEvent.seatPurchaseId, 'seat-trnz-003');
    assert.equal(tranzilaEvent.pendingUpgradeId, undefined);
    assert.equal(tranzilaEvent.additionalSeats, 25);

    const normalRenewalObj = {
      id: 'evt_stripe_renew_plain',
      type: 'subscription.renewed',
      data: {
        object: {
          id: 'in_renew_plain',
          amount_due: 19900,
          currency: 'usd',
          metadata: { organizationId: 'org-alpha', pendingUpgradeId: '   ' },
        },
      },
    };
    const renewalEvent = normalizeVerifiedWebhookEvent(
      'stripe',
      Buffer.from(JSON.stringify(normalRenewalObj), 'utf8'),
      normalRenewalObj
    );
    assert.equal(renewalEvent.pendingUpgradeId, undefined);
  });

  it('02. Migration runner builds atomic 009 wrapper keeping FORCE RLS enabled and rejects nested transaction boundaries', () => {
    const discovered = discoverMigrationFiles(MIGRATIONS_DIR);
    assert.equal(discovered.length, 18);
    assert.equal(discovered[8]?.version, 9);
    assert.equal(discovered[8]?.requires009TemporaryPolicyWrapper, true);
    assert.equal(discovered[9]?.version, 10);
    assert.equal(discovered[9]?.requires009TemporaryPolicyWrapper, false);
    assert.equal(discovered[10]?.version, 11);
    assert.equal(discovered[10]?.requires009TemporaryPolicyWrapper, false);
    assert.equal(discovered[11]?.version, 12);
    assert.equal(discovered[11]?.requires009TemporaryPolicyWrapper, false);
    assert.equal(discovered[12]?.version, 13);
    assert.equal(discovered[12]?.requires009TemporaryPolicyWrapper, false);
    assert.equal(discovered[13]?.version, 14);
    assert.equal(discovered[13]?.requires009TemporaryPolicyWrapper, false);
    assert.equal(discovered[14]?.version, 15);
    assert.equal(discovered[16]?.version, 17);
    assert.equal(discovered[14]?.requires009TemporaryPolicyWrapper, false);

    const raw009 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '009_subscription_integrity_alignment.sql'),
      'utf8'
    );
    const wrapped009 = buildMigration009AtomicSql(raw009);

    // Wrapped cleanly in ONE outer BEGIN; ... COMMIT; with advisory lock and focus_migrator
    assert.equal((wrapped009.match(/^\s*BEGIN;/m) ?? []).length, 1);
    assert.ok(wrapped009.includes("pg_advisory_xact_lock(hashtext('focus_rewards_schema_migrations')::BIGINT)"));
    assert.ok(wrapped009.includes('SET LOCAL ROLE focus_migrator;'));
    assert.ok(wrapped009.trimEnd().endsWith('COMMIT;'));

    // Never disables FORCE ROW LEVEL SECURITY
    assert.equal(/NO\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/i.test(wrapped009), false);

    // Creates & drops _deploy_009_migrator TO focus_migrator ONLY on the 4 required tables
    for (const tbl of MIGRATION_009_TARGET_TABLES) {
      const createRegex = new RegExp(
        `CREATE POLICY ${MIGRATION_009_TEMP_POLICY_NAME} ON public\\.${tbl}[\\s\\S]*?TO focus_migrator`,
        'm'
      );
      const dropRegex = new RegExp(
        `DROP POLICY IF EXISTS ${MIGRATION_009_TEMP_POLICY_NAME} ON public\\.${tbl};`,
        'm'
      );
      assert.match(wrapped009, createRegex, `Missing temporary TO focus_migrator policy for ${tbl}`);
      assert.match(wrapped009, dropRegex, `Missing temporary policy drop for ${tbl}`);
    }

    // Preserves Migration 009's unmodified inner body including FORCE RLS self-check
    assert.ok(wrapped009.includes("VALUES (9, '009_subscription_integrity_alignment')"));
    assert.ok(wrapped009.includes('c.relrowsecurity = FALSE OR c.relforcerowsecurity = FALSE'));
    assert.ok(wrapped009.includes("policyname LIKE '\\_deploy\\_%' ESCAPE '\\'"));

    // Rejects any nested top-level transaction control statement inside migration body
    assert.throws(
      () =>
        stripOuterSqlTransactionBoundaries(
          'BEGIN;\nSELECT 1;\nCOMMIT;\nSELECT 2;\nCOMMIT;',
          'bad-nested.sql'
        ),
      /forbidden nested top-level transaction control/i
    );

    // Full execution plan covers 001..018 deterministically without DB connection (and --target=10 slices 001..010)
    const planUpTo10 = buildMigrationExecutionPlan(MIGRATIONS_DIR, 10);
    assert.equal(planUpTo10.length, 10);
    const fullPlan = buildMigrationExecutionPlan(MIGRATIONS_DIR);
    assert.equal(fullPlan.length, 18);
    assert.deepEqual(
      fullPlan.map((m) => m.version),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]
    );
    assert.ok(fullPlan.every((m) => m.executableSql.includes('pg_advisory_xact_lock')));
  });

  it('03. Migration 010 static SQL audit confirms Stage 2B.1 security fixes and absence of draft placeholders', () => {
    const sql010 = fs.readFileSync(
      path.join(MIGRATIONS_DIR, '010_stage2b_entitlement_and_webhook_parity.sql'),
      'utf8'
    );

    assert.equal(sql010.includes('c_late_grace_dummy'), false, 'Draft variable must not remain in Migration 010');
    assert.equal(
      /p_pending_upgrade_id\s+IS\s+NULL\s+OR/i.test(sql010),
      false,
      'Pending upgrade lookup must never fall back on NULL p_pending_upgrade_id'
    );

    // Durable checkout intent registry & unique active upgrade index
    assert.ok(sql010.includes('CREATE TABLE IF NOT EXISTS public.billing_checkout_intents'));
    assert.ok(sql010.includes('idx_billing_intents_one_active_upgrade_per_sub'));
    assert.ok(sql010.includes("ERRCODE = '23505'"));
    assert.ok(sql010.includes('PENDING_UPGRADE_INTENT_ID_REQUIRED'));
    assert.ok(sql010.includes('PENDING_UPGRADE_INTENT_MISMATCH'));
    assert.ok(sql010.includes('PENDING_UPGRADE_INTENT_EXPIRED'));
    assert.ok(sql010.includes("c_late_delivery_grace CONSTANT INTERVAL := INTERVAL '1 hour'"));

    // Tightened RLS & SELECT-only runtime grants on locked commercial/security tables
    assert.match(
      sql010,
      /CREATE POLICY rls_seat_purchases_tenant ON public\.additional_seat_purchases[\s\S]*?WITH CHECK \(\s*CURRENT_USER = 'focus_definer'\s*\)/
    );
    assert.match(
      sql010,
      /CREATE POLICY rls_entitlement_violations_tenant ON public\.entitlement_violations[\s\S]*?NOT public\.app_is_platform_owner\(\)[\s\S]*?WITH CHECK \(\s*CURRENT_USER = 'focus_definer'\s*\)/
    );
    assert.match(
      sql010,
      /GRANT SELECT ON TABLE\s+public\.legacy_audit_archive,\s+public\.billing_checkout_intents,\s+public\.additional_seat_purchases,\s+public\.entitlement_violations\s+TO focus_app_runtime;/
    );

    // Narrow SECURITY DEFINER violation RPCs & audit action catalog entries
    assert.ok(sql010.includes('CREATE OR REPLACE FUNCTION public.entitlement_record_violation('));
    assert.ok(sql010.includes('CREATE OR REPLACE FUNCTION public.platform_list_entitlement_violations('));
    assert.ok(sql010.includes('CREATE OR REPLACE FUNCTION public.platform_resolve_entitlement_violation('));
    assert.ok(sql010.includes("'ENTITLEMENT_VIOLATION_RECORDED'"));
    assert.ok(sql010.includes("'ENTITLEMENT_VIOLATION_RESOLVED'"));
    assert.ok(sql010.includes("'[redacted-tenant-member]'"));
    assert.ok(sql010.includes("'[redacted-email]'"));

    // Post-migration verification assertions inside 010
    assert.ok(sql010.includes("has_table_privilege('focus_app_runtime', tbl, 'INSERT')"));
    assert.ok(sql010.includes('temporary deploy policies remain'));
  });
});
