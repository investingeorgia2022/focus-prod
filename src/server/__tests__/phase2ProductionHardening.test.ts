import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';
import { generateTotpCode } from '../authCrypto.ts';
import { renderTransactionalEmail, sendTransactionalEmail, type EmailDeliveryResult, type TransactionalEmailType } from '../emailService.ts';
import type { JsonFileDatabase } from '../persistentStore.ts';
import type { FocusDatabaseSchema } from '../types.ts';

interface CapturedEmail {
  to: string;
  type: TransactionalEmailType;
  variables: Record<string, string>;
}

async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  route: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    rawBody?: string;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; data: T; rawText: string; headers: Headers }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers ?? {}),
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method ?? 'GET',
    headers,
    body:
      options.rawBody !== undefined
        ? options.rawBody
        : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined,
  });
  const rawText = await res.text();
  let data: T;
  try {
    data = JSON.parse(rawText) as T;
  } catch {
    data = { rawText } as unknown as T;
  }
  return { status: res.status, data, rawText, headers: res.headers };
}

function signStripe(rawBody: string, secret: string, tsSec = Math.floor(Date.now() / 1000)): string {
  const hmac = crypto.createHmac('sha256', secret).update(`${tsSec}.${rawBody}`).digest('hex');
  return `t=${tsSec},v1=${hmac}`;
}

function signPaddle(rawBody: string, secret: string, tsSec = Math.floor(Date.now() / 1000)): string {
  const hmac = crypto.createHmac('sha256', secret).update(`${tsSec}:${rawBody}`).digest('hex');
  return `ts=${tsSec};h1=${hmac}`;
}

function signTranzila(rawBody: string, secret: string, tsSec = Math.floor(Date.now() / 1000)): {
  sig: string;
  ts: string;
} {
  const sig = crypto.createHmac('sha256', secret).update(`${tsSec}.${rawBody}`).digest('hex');
  return { sig, ts: String(tsSec) };
}

describe('Phase 2 Production Readiness, Security Hardening, Webhooks, MFA & Concurrency Suite', () => {
  let tmpDir = '';
  let dbPath = '';
  let baseUrl = '';
  let server: ReturnType<ReturnType<typeof createFocusApp>['listen']>;
  let appDb: JsonFileDatabase<FocusDatabaseSchema>;
  const capturedEmails: CapturedEmail[] = [];

  const prevEnv: Record<string, string | undefined> = {};
  const setEnv = (k: string, v: string | undefined) => {
    if (!(k in prevEnv)) prevEnv[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  };

  let rootToken = '';
  const rootPassword = 'RootOwner#Phase2Secure99!';
  let orgAId = '';
  let ownerAToken = '';
  let ownerAEmail = 'owner-a@phase2corp.io';
  const ownerAPassword = 'OwnerA#Secure99!';
  let empAToken = '';
  let empAEmail = 'emp-a@phase2corp.io';
  const empAPassword = 'EmpA#Secure99!';

  const stripeSecret = 'whsec_test_stripe_phase2_key_9f8e7d6c5b4a';
  const paddleSecret = 'pdl_ntfset_test_phase2_key_1a2b3c4d5e6f';
  const tranzilaSecret = 'trnz_test_phase2_webhook_secret_77889900';

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-phase2-'));
    dbPath = path.join(tmpDir, 'focus-db.json');

    setEnv('NODE_ENV', 'test');
    setEnv('ENABLE_DEV_PREVIEW_AUTH', 'false');
    setEnv('AUTH_SESSION_SECRET', 'Phase2ProductionTestSecretKey_9f8e7d6c5b4a3210XYZ!');
    setEnv('ROOT_PLATFORM_OWNER_EMAIL', 'noamiosefi@gmail.com');
    setEnv('ROOT_PLATFORM_OWNER_PASSWORD', undefined);
    setEnv('STRIPE_WEBHOOK_SECRET', stripeSecret);
    setEnv('PADDLE_WEBHOOK_SECRET', paddleSecret);
    setEnv('TRANZILA_WEBHOOK_SECRET', tranzilaSecret);
    setEnv('PAYMENT_GATEWAY_STRICT_MODE', undefined);

    const app = createFocusApp(dbPath, {
      emailDispatcher: async (params): Promise<EmailDeliveryResult> => {
        capturedEmails.push(params);
        return {
          delivered: false,
          status: 'not_configured',
          provider: 'none',
          reason: 'Captured by test email dispatcher.',
        };
      },
    });
    appDb = app.locals.focusDb as JsonFileDatabase<FocusDatabaseSchema>;

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    // Bootstrap official Root Platform Owner
    const boot = await apiJson<{ token: string }>(baseUrl, '/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        organizationName: 'FOCUS Rewards Platform HQ',
        displayName: 'Noam Iosefi',
        email: 'noamiosefi@gmail.com',
        password: rootPassword,
      },
    });
    assert.equal(boot.status, 201);
    rootToken = boot.data.token;

    // Step-up verify root session
    const stepUp = await apiJson(baseUrl, '/api/platform/verify-step-up', {
      method: 'POST',
      token: rootToken,
      body: { password: rootPassword },
    });
    assert.equal(stepUp.status, 200);

    // Provision Org A with org-bound BIZ- invite
    const orgRes = await apiJson<{
      organization: { id: string };
      businessOwnerInvite: { code: string };
    }>(baseUrl, '/api/platform/organizations', {
      method: 'POST',
      token: rootToken,
      body: {
        name: 'Phase2 Alpha Corp',
        contactEmail: ownerAEmail,
        planTier: 'growth',
        billingCycle: 'monthly',
        seatLimit: 50,
        startTrial: true,
        generateOwnerInvite: true,
      },
    });
    assert.equal(orgRes.status, 201);
    orgAId = orgRes.data.organization.id;

    // Redeem BIZ- code as Owner A
    const ownerJoin = await apiJson<{ token: string }>(
      baseUrl,
      '/api/auth/register-with-business-invite',
      {
        method: 'POST',
        body: {
          codeOrToken: orgRes.data.businessOwnerInvite.code,
          ownerName: 'Alice Owner',
          email: ownerAEmail,
          password: ownerAPassword,
        },
      }
    );
    assert.equal(ownerJoin.status, 201);
    ownerAToken = ownerJoin.data.token;

    // Create EMP- code and join as Employee A
    const empCodeRes = await apiJson<{ code: string }>(baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: ownerAToken,
      body: {
        codeType: 'employee',
        label: 'Phase2 Staff',
        maxUses: 1,
        expiresInDays: 7,
      },
    });
    assert.equal(empCodeRes.status, 201);

    const empJoin = await apiJson<{ token: string }>(
      baseUrl,
      '/api/auth/register-with-access-code',
      {
        method: 'POST',
        body: {
          code: empCodeRes.data.code,
          displayName: 'Bob Employee',
          email: empAEmail,
          password: empAPassword,
        },
      }
    );
    assert.equal(empJoin.status, 201);
    empAToken = empJoin.data.token;
  });

  after(async () => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('01. Persistence transactional rollback, concurrent write serialization & duplicate-redemption race prevention', async () => {
    const revBefore = appDb.getRevision();
    const orgCountBefore = appDb.read().organizations.length;

    // Throw inside mutator -> live state MUST remain completely untouched (rollback)
    assert.throws(() => {
      appDb.update((draft) => {
        draft.organizations.push({
          ...draft.organizations[0]!,
          id: 'org-corrupt-partial',
          name: 'Should Rollback',
        });
        throw new Error('Simulated mid-transaction failure');
      });
    }, /Simulated mid-transaction failure/);

    assert.equal(appDb.getRevision(), revBefore);
    assert.equal(appDb.read().organizations.length, orgCountBefore);
    assert.equal(
      appDb.read().organizations.some((o) => o.id === 'org-corrupt-partial'),
      false
    );

    // Concurrent serialized async transactions never lose updates
    const revStart = appDb.getRevision();
    await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        appDb.transact((draft) => {
          draft.notifications.push({
            id: `ntf-conc-${idx}`,
            organizationId: orgAId,
            userId: 'system',
            title: `Concurrent ${idx}`,
            message: 'Serialized transaction check',
            kind: 'system',
            read: false,
            createdAt: new Date().toISOString(),
          });
        })
      )
    );
    assert.equal(appDb.getRevision(), revStart + 10);
    const createdNotifs = appDb.read().notifications.filter((n) => n.id.startsWith('ntf-conc-'));
    assert.equal(createdNotifs.length, 10);

    // Single-use EMP- code concurrent redemption race: strictly 1 succeeds, 2nd rejected
    const raceCodeRes = await apiJson<{ code: string }>(baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: ownerAToken,
      body: { codeType: 'employee', label: 'Race Guard', maxUses: 1, expiresInDays: 7 },
    });
    assert.equal(raceCodeRes.status, 201);

    const [r1, r2] = await Promise.all([
      apiJson(baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: raceCodeRes.data.code,
          displayName: 'Racer One',
          email: 'racer1@phase2corp.io',
          password: 'Racer1#Password99',
        },
      }),
      apiJson(baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: raceCodeRes.data.code,
          displayName: 'Racer Two',
          email: 'racer2@phase2corp.io',
          password: 'Racer2#Password99',
        },
      }),
    ]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.equal(statuses[0], 201, 'Exactly one concurrent single-use redemption must succeed');
    assert.ok(statuses[1] >= 400, 'Second concurrent redemption must be rejected');
  });

  it('02. Verified SHA-256 backups, tamper detection, path traversal rejection & PostgreSQL migration readiness', async () => {
    // Business Owner & Employee CANNOT access system readiness or create backups
    const ownerReadiness = await apiJson(baseUrl, '/api/platform/system-readiness', {
      token: ownerAToken,
    });
    assert.equal(ownerReadiness.status, 403);

    const empBackup = await apiJson(baseUrl, '/api/platform/backups', {
      method: 'POST',
      token: empAToken,
      body: { label: 'unauthorized' },
    });
    assert.equal(empBackup.status, 403);

    // Root Platform Owner creates verified backup
    const bkp = await apiJson<{ filename: string; sha256: string; revision: number }>(
      baseUrl,
      '/api/platform/backups',
      {
        method: 'POST',
        token: rootToken,
        body: { label: 'pre-migration', stepUpPassword: rootPassword },
      }
    );
    assert.equal(bkp.status, 201);
    assert.equal(bkp.data.sha256.length, 64);

    // Verify backup passes checksum verification
    const verifyOk = appDb.verifyBackup(bkp.data.filename, bkp.data.sha256);
    assert.equal(verifyOk.valid, true);

    // Path traversal rejected
    const traversal = appDb.verifyBackup('../focus-db.json');
    assert.equal(traversal.valid, false);
    assert.match(traversal.error ?? '', /path traversal/i);

    // Tampering with backup file causes verification & restore to fail
    const backupFullPath = path.join(path.dirname(dbPath), 'backups', bkp.data.filename);
    const origContent = fs.readFileSync(backupFullPath, 'utf8');
    fs.writeFileSync(backupFullPath, origContent + '\n ', 'utf8');
    const verifyTampered = appDb.verifyBackup(bkp.data.filename, bkp.data.sha256);
    assert.equal(verifyTampered.valid, false);
    assert.throws(() => appDb.restoreBackup(bkp.data.filename, bkp.data.sha256));
    fs.writeFileSync(backupFullPath, origContent, 'utf8');

    // Positive end-to-end backup restoration round-trip: mutate state -> restoreBackup -> verify exact recovery
    const orgCountBeforeMutate = appDb.read().organizations.length;
    appDb.update((draft) => {
      draft.organizations.push({
        ...draft.organizations[0]!,
        id: 'org-mutated-after-backup',
        name: 'Transient Post-Backup Org',
      });
    });
    assert.equal(appDb.read().organizations.length, orgCountBeforeMutate + 1);
    const restoreResult = appDb.restoreBackup(bkp.data.filename, bkp.data.sha256);
    assert.equal(restoreResult.sha256, bkp.data.sha256);
    assert.ok(typeof restoreResult.restoredRevision === 'number' && restoreResult.restoredRevision >= 1);
    const backupsAfterRestore = appDb.listBackups();
    assert.ok(
      backupsAfterRestore.some((b) => b.filename.includes('pre-restore')),
      'Restoring a backup must automatically save a pre-restore safety snapshot'
    );
    assert.equal(appDb.read().organizations.length, orgCountBeforeMutate);
    assert.equal(
      appDb.read().organizations.some((o) => o.id === 'org-mutated-after-backup'),
      false,
      'Restoring verified backup must cleanly revert post-backup mutations'
    );

    // PostgreSQL migration readiness report passes with 0 integrity errors
    const readiness = await apiJson<{
      postgresMigration: {
        readyForDryRunImport: boolean;
        migrationFilesFound: string[];
        issues: unknown[];
      };
      auditIntegrity: { valid: boolean };
    }>(baseUrl, '/api/platform/system-readiness', { token: rootToken });
    assert.equal(readiness.status, 200);
    assert.equal(readiness.data.postgresMigration.readyForDryRunImport, true);
    assert.equal(readiness.data.postgresMigration.issues.length, 0);
    assert.ok(
      readiness.data.postgresMigration.migrationFilesFound.includes('001_initial_enterprise_schema.sql')
    );
    assert.ok(
      readiness.data.postgresMigration.migrationFilesFound.includes('002_row_level_security.sql')
    );
    assert.equal(readiness.data.auditIntegrity.valid, true);
  });

  it('03. Payment webhook signature verification (Stripe/Paddle/Tranzila), replay/idempotency protection & anti-spoofing', async () => {
    const stripePayload = JSON.stringify({
      id: 'evt_stripe_paid_001',
      type: 'invoice.paid',
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: 'in_stripe_001',
          charge: 'ch_stripe_001',
          customer: 'cus_alpha_001',
          subscription: 'sub_alpha_001',
          amount_paid: 49000, // $490.00
          currency: 'usd',
          number: 'INV-2026-STR001',
          hosted_invoice_url: 'https://invoice.stripe.com/i/test_001',
          metadata: { organizationId: orgAId, billingCycle: 'monthly', planTier: 'growth' },
        },
      },
    });

    // 1) Missing signature -> 401
    const noSig = await apiJson(baseUrl, '/api/billing/webhooks/stripe', {
      method: 'POST',
      rawBody: stripePayload,
    });
    assert.equal(noSig.status, 401);

    // 2) Forged signature -> 401
    const forgedSig = await apiJson(baseUrl, '/api/billing/webhooks/stripe', {
      method: 'POST',
      rawBody: stripePayload,
      headers: {
        'Stripe-Signature': signStripe(stripePayload, 'wrong_attacker_secret'),
      },
    });
    assert.equal(forgedSig.status, 401);

    // 3) Tampered payload after signing -> 401
    const validSigForOrig = signStripe(stripePayload, stripeSecret);
    const tamperedPayload = stripePayload.replace('49000', '9999900');
    const tamperedRes = await apiJson(baseUrl, '/api/billing/webhooks/stripe', {
      method: 'POST',
      rawBody: tamperedPayload,
      headers: { 'Stripe-Signature': validSigForOrig },
    });
    assert.equal(tamperedRes.status, 401);

    // 4) Stale timestamp (>5 min replay window) -> 401
    const staleTs = Math.floor(Date.now() / 1000) - 600;
    const staleRes = await apiJson(baseUrl, '/api/billing/webhooks/stripe', {
      method: 'POST',
      rawBody: stripePayload,
      headers: { 'Stripe-Signature': signStripe(stripePayload, stripeSecret, staleTs) },
    });
    assert.equal(staleRes.status, 401);

    // 5) Valid Stripe webhook -> 201 processed
    const okStripe = await apiJson<{ processed: boolean; duplicate: boolean; invoiceNumber: string }>(
      baseUrl,
      '/api/billing/webhooks/stripe',
      {
        method: 'POST',
        rawBody: stripePayload,
        headers: { 'Stripe-Signature': validSigForOrig },
      }
    );
    assert.equal(okStripe.status, 201);
    assert.equal(okStripe.data.processed, true);
    assert.equal(okStripe.data.duplicate, false);
    assert.equal(okStripe.data.invoiceNumber, 'INV-2026-STR001');

    // Verify Global Financials reflects EXACTLY $490
    const fin1 = await apiJson<{ summary: { totalRevenueUsd: number } }>(
      baseUrl,
      '/api/platform/financials',
      { token: rootToken }
    );
    assert.equal(fin1.status, 200);
    assert.equal(fin1.data.summary.totalRevenueUsd, 490);

    // 6) Duplicate event replay -> 200 idempotent, ZERO double-counting
    const replayStripe = await apiJson<{ processed: boolean; duplicate: boolean }>(
      baseUrl,
      '/api/billing/webhooks/stripe',
      {
        method: 'POST',
        rawBody: stripePayload,
        headers: { 'Stripe-Signature': signStripe(stripePayload, stripeSecret) },
      }
    );
    assert.equal(replayStripe.status, 200);
    assert.equal(replayStripe.data.duplicate, true);
    assert.equal(replayStripe.data.processed, false);

    const fin2 = await apiJson<{ summary: { totalRevenueUsd: number } }>(
      baseUrl,
      '/api/platform/financials',
      { token: rootToken }
    );
    assert.equal(fin2.data.summary.totalRevenueUsd, 490, 'Duplicate webhook must never double-count revenue');

    // 7) Valid Paddle failed payment webhook -> records failure + retry schedule + payment_failure email
    const paddleFailBody = JSON.stringify({
      event_id: 'evt_paddle_fail_001',
      event_type: 'transaction.payment_failed',
      occurred_at: new Date().toISOString(),
      data: {
        id: 'txn_paddle_fail_001',
        amountUsd: 490,
        currency: 'USD',
        failureReason: 'Insufficient funds',
        custom_data: { organizationId: orgAId },
      },
    });
    const okPaddle = await apiJson<{ processed: boolean }>(baseUrl, '/api/billing/webhooks/paddle', {
      method: 'POST',
      rawBody: paddleFailBody,
      headers: { 'Paddle-Signature': signPaddle(paddleFailBody, paddleSecret) },
    });
    assert.equal(okPaddle.status, 201);
    assert.equal(okPaddle.data.processed, true);
    assert.ok(
      capturedEmails.some((e) => e.type === 'payment_failure' && e.to === ownerAEmail),
      'Failed payment webhook should trigger payment_failure email dispatch'
    );

    // 8) Client paymentStatus spoofing rejected -> 403
    const spoofSub = await apiJson<{ error: string }>(baseUrl, '/api/business/subscription', {
      method: 'PATCH',
      token: ownerAToken,
      body: { paymentStatus: 'paid', status: 'active' },
    });
    assert.equal(spoofSub.status, 403);
    assert.equal(spoofSub.data.error, 'PAYMENT_STATUS_CLIENT_FORBIDDEN');

    // 9) Strict mode blocks client-confirmed payment signup & self-renewal -> 402
    process.env.PAYMENT_GATEWAY_STRICT_MODE = 'true';
    try {
      const strictReg = await apiJson<{ error: string }>(baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'Spoof Pay Co',
          ownerName: 'Spoofer',
          email: 'spoof@payco.io',
          password: 'Spoof#Password99',
          paymentConfirmed: true,
        },
      });
      assert.equal(strictReg.status, 402);
      assert.equal(strictReg.data.error, 'PAYMENT_GATEWAY_VERIFICATION_REQUIRED');

      const strictRenew = await apiJson<{ error: string }>(
        baseUrl,
        '/api/business/subscription/renew',
        {
          method: 'POST',
          token: ownerAToken,
          body: { billingCycle: 'monthly' },
        }
      );
      assert.equal(strictRenew.status, 402);
      assert.equal(strictRenew.data.error, 'PAYMENT_GATEWAY_VERIFICATION_REQUIRED');
    } finally {
      delete process.env.PAYMENT_GATEWAY_STRICT_MODE;
    }

    // 10) Valid Tranzila cancellation webhook revokes org sessions & blocks access
    const tranzilaCancelBody = JSON.stringify({
      eventId: 'evt_tranzila_cancel_001',
      eventType: 'subscription.cancelled',
      organizationId: orgAId,
      data: { id: 'trnz_cancel_001', failureReason: 'Chargeback dispute' },
    });
    const trnz = signTranzila(tranzilaCancelBody, tranzilaSecret);
    const okTranzila = await apiJson<{ processed: boolean }>(
      baseUrl,
      '/api/billing/webhooks/tranzila',
      {
        method: 'POST',
        rawBody: tranzilaCancelBody,
        headers: {
          'X-Tranzila-Signature': trnz.sig,
          'X-Tranzila-Timestamp': trnz.ts,
        },
      }
    );
    assert.equal(okTranzila.status, 201);
    assert.equal(okTranzila.data.processed, true);

    // Employee A's session is immediately revoked by cancellation
    const empAfterCancel = await apiJson(baseUrl, '/api/workspace', { token: empAToken });
    assert.equal(empAfterCancel.status, 401);

    // Reactivate Org A via Root Platform Owner for subsequent tests
    const reactivate = await apiJson(baseUrl, `/api/owner/subscriptions/${orgAId}/action`, {
      method: 'POST',
      token: rootToken,
      body: { action: 'reactivate', reason: 'Restored after test verification' },
    });
    assert.equal(reactivate.status, 200);

    // Re-login Owner A & Employee A
    const reLoginOwner = await apiJson<{ token: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ownerAEmail, password: ownerAPassword },
    });
    assert.equal(reLoginOwner.status, 200);
    ownerAToken = reLoginOwner.data.token;

    const reLoginEmp = await apiJson<{ token: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: empAEmail, password: empAPassword },
    });
    assert.equal(reLoginEmp.status, 200);
    empAToken = reLoginEmp.data.token;
  });

  it('04. RFC 6238 TOTP MFA enrollment, anti-replay, single-use backup codes & session revocation', async () => {
    // Open a second session for Owner A (simulate another device)
    const device2 = await apiJson<{ token: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ownerAEmail, password: ownerAPassword },
    });
    assert.equal(device2.status, 200);
    const device2Token = device2.data.token;

    // Begin MFA setup
    const setup = await apiJson<{ secret: string; otpauthUri: string }>(
      baseUrl,
      '/api/auth/mfa/setup',
      { method: 'POST', token: ownerAToken }
    );
    assert.equal(setup.status, 200);
    assert.ok(setup.data.secret.length >= 16);
    assert.ok(setup.data.otpauthUri.startsWith('otpauth://totp/'));

    // Wrong code rejected
    const badConfirm = await apiJson<{ error: string }>(baseUrl, '/api/auth/mfa/confirm', {
      method: 'POST',
      token: ownerAToken,
      body: { totpCode: '000000' },
    });
    assert.equal(badConfirm.status, 400);

    // Valid TOTP confirms MFA and returns 8 single-use backup codes
    const validCode = generateTotpCode(setup.data.secret);
    const confirm = await apiJson<{ mfaEnabled: boolean; backupCodes: string[] }>(
      baseUrl,
      '/api/auth/mfa/confirm',
      {
        method: 'POST',
        token: ownerAToken,
        body: { totpCode: validCode },
      }
    );
    assert.equal(confirm.status, 200);
    assert.equal(confirm.data.mfaEnabled, true);
    assert.equal(confirm.data.backupCodes.length, 8);

    // Other device session was automatically revoked upon MFA activation!
    const device2Check = await apiJson(baseUrl, '/api/workspace', { token: device2Token });
    assert.equal(device2Check.status, 401);

    // Login without TOTP -> 403 MFA_REQUIRED
    const loginNoMfa = await apiJson<{ error: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ownerAEmail, password: ownerAPassword },
    });
    assert.equal(loginNoMfa.status, 403);
    assert.equal(loginNoMfa.data.error, 'MFA_REQUIRED');

    // Replaying the exact TOTP code from the same 30s step -> 401 INVALID_MFA_CODE (anti-replay!)
    const replayTotp = await apiJson<{ error: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ownerAEmail, password: ownerAPassword, totpCode: validCode },
    });
    assert.equal(replayTotp.status, 401);
    assert.equal(replayTotp.data.error, 'INVALID_MFA_CODE');

    // Login with single-use backup code succeeds ONCE
    const backupCode1 = confirm.data.backupCodes[0]!;
    const loginBackup1 = await apiJson<{ token: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ownerAEmail, password: ownerAPassword, recoveryCode: backupCode1 },
    });
    assert.equal(loginBackup1.status, 200);
    ownerAToken = loginBackup1.data.token;

    // Re-using the consumed backup code is rejected!
    const loginBackupReplay = await apiJson<{ error: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: ownerAEmail, password: ownerAPassword, recoveryCode: backupCode1 },
    });
    assert.equal(loginBackupReplay.status, 401);
    assert.equal(loginBackupReplay.data.error, 'INVALID_MFA_CODE');

    // Disable MFA requires valid password + valid backup/TOTP code
    const badDisable = await apiJson(baseUrl, '/api/auth/mfa/disable', {
      method: 'POST',
      token: ownerAToken,
      body: { password: 'WrongPassword123', code: confirm.data.backupCodes[1] },
    });
    assert.equal(badDisable.status, 401);

    const okDisable = await apiJson<{ mfaEnabled: boolean }>(baseUrl, '/api/auth/mfa/disable', {
      method: 'POST',
      token: ownerAToken,
      body: { password: ownerAPassword, code: confirm.data.backupCodes[1] },
    });
    assert.equal(okDisable.status, 200);
    assert.equal(okDisable.data.mfaEnabled, false);
  });

  it('05. Email verification enforcement, single-use token security & logout-all session revocation', async () => {
    // Enable platform-wide email verification requirement as Root Platform Owner
    const enableVerif = await apiJson(baseUrl, '/api/platform/settings', {
      method: 'PATCH',
      token: rootToken,
      body: { requireEmailVerification: true },
    });
    assert.equal(enableVerif.status, 200);

    // Unverified employee login blocked -> 403 EMAIL_VERIFICATION_REQUIRED
    const blockedLogin = await apiJson<{ error: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: empAEmail, password: empAPassword },
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.data.error, 'EMAIL_VERIFICATION_REQUIRED');

    // Request verification email (HTTP response MUST NOT leak raw verification token!)
    const reqVerif = await apiJson<{ accepted: boolean }>(
      baseUrl,
      '/api/auth/email-verification/request',
      { method: 'POST', token: empAToken }
    );
    assert.equal(reqVerif.status, 200);
    assert.equal(reqVerif.data.accepted, true);
    const dispatched = capturedEmails
      .filter((e) => e.type === 'email_verification' && e.to === empAEmail)
      .at(-1);
    assert.ok(dispatched?.variables.verificationCode, 'Verification code dispatched to email transport');
    assert.equal(
      reqVerif.rawText.includes(dispatched!.variables.verificationCode),
      false,
      'Raw email verification token must NEVER leak in HTTP response'
    );

    // Forged token rejected
    const forgedVerif = await apiJson(baseUrl, '/api/auth/email-verification/verify', {
      method: 'POST',
      body: { token: 'forged-token-0000000000000000' },
    });
    assert.equal(forgedVerif.status, 400);

    // Valid token verifies email once
    const okVerif = await apiJson<{ verified: boolean }>(
      baseUrl,
      '/api/auth/email-verification/verify',
      {
        method: 'POST',
        body: { token: dispatched!.variables.verificationCode },
      }
    );
    assert.equal(okVerif.status, 200);
    assert.equal(okVerif.data.verified, true);

    // Reusing verification token fails
    const replayVerif = await apiJson(baseUrl, '/api/auth/email-verification/verify', {
      method: 'POST',
      body: { token: dispatched!.variables.verificationCode },
    });
    assert.equal(replayVerif.status, 400);

    // Verified employee can now log in across 2 devices
    const s1 = await apiJson<{ token: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: empAEmail, password: empAPassword },
    });
    const s2 = await apiJson<{ token: string }>(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: empAEmail, password: empAPassword },
    });
    assert.equal(s1.status, 200);
    assert.equal(s2.status, 200);

    // logout-all revokes EVERY session for Employee A immediately
    const logoutAll = await apiJson<{ ok: boolean; revokedCount: number }>(
      baseUrl,
      '/api/auth/logout-all',
      { method: 'POST', token: s1.data.token }
    );
    assert.equal(logoutAll.status, 200);
    assert.ok(logoutAll.data.revokedCount >= 2);

    assert.equal((await apiJson(baseUrl, '/api/workspace', { token: s1.data.token })).status, 401);
    assert.equal((await apiJson(baseUrl, '/api/workspace', { token: s2.data.token })).status, 401);

    // Disable requireEmailVerification back to default
    await apiJson(baseUrl, '/api/platform/settings', {
      method: 'PATCH',
      token: rootToken,
      body: { requireEmailVerification: false },
    });
  });

  it('06. CSRF protection, API data leakage audit, email HTML XSS escaping & readiness probes', async () => {
    // Cross-origin CSRF mutation rejected
    const csrfOrigin = await apiJson<{ error: string }>(baseUrl, '/api/profile/preferences', {
      method: 'PATCH',
      token: ownerAToken,
      headers: { Origin: 'https://evil-attacker.example' },
      body: { compactMode: true },
    });
    assert.equal(csrfOrigin.status, 403);
    assert.equal(csrfOrigin.data.error, 'CSRF_ORIGIN_DENIED');

    // Cookie-only mutation without same-origin Origin/Referer or X-Requested-With rejected
    const csrfCookie = await apiJson<{ error: string }>(baseUrl, '/api/profile/preferences', {
      method: 'PATCH',
      headers: { Cookie: `focus_session=${encodeURIComponent(ownerAToken)}` },
      body: { compactMode: true },
    });
    assert.equal(csrfCookie.status, 403);
    assert.equal(csrfCookie.data.error, 'CSRF_HEADER_REQUIRED');

    // Deep API response secret/credential leakage scan across all major endpoints
    const sensitiveSubstrings = [
      'passwordHash',
      'mfaSecretEncrypted',
      'mfaPendingSecretEncrypted',
      'mfaBackupCodeHashes',
      'codeHash',
      'tokenHash',
      stripeSecret,
      paddleSecret,
      tranzilaSecret,
      process.env.AUTH_SESSION_SECRET!,
    ];

    const inspectedResponses = await Promise.all([
      apiJson(baseUrl, '/api/health/ready'),
      apiJson(baseUrl, '/api/workspace', { token: ownerAToken }),
      apiJson(baseUrl, '/api/platform/overview', { token: rootToken }),
      apiJson(baseUrl, '/api/platform/financials', { token: rootToken }),
      apiJson(baseUrl, '/api/platform/system-readiness', { token: rootToken }),
    ]);

    for (const resp of inspectedResponses) {
      assert.equal(resp.status, 200);
      for (const secretKey of sensitiveSubstrings) {
        assert.equal(
          resp.rawText.includes(secretKey),
          false,
          `API response leaked sensitive field or secret: ${secretKey}`
        );
      }
    }

    // Email renderer escapes HTML/XSS payloads and blocks javascript: URLs
    const rendered = renderTransactionalEmail('business_owner_invitation', {
      platformName: 'FOCUS Rewards',
      recipientName: '<script>alert(1)</script>',
      organizationName: '<b>Evil & Co</b>',
      inviteCode: 'BIZ-ABCD-1234',
      actionUrl: 'javascript:alert(1)',
      expiresAt: '2026-12-31',
    });
    assert.equal(rendered.html.includes('<script>'), false);
    assert.ok(rendered.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.equal(rendered.html.includes('javascript:alert'), false);

    // Direct email send with no provider configured honestly reports not_configured
    const directSend = await sendTransactionalEmail({
      to: 'test@example.com',
      type: 'security_alert',
      variables: { recipientName: 'Test', eventSummary: 'Verification check' },
    });
    assert.equal(directSend.delivered, false);
    assert.equal(directSend.status, 'not_configured');

    // Maintenance sweep endpoint restricted to Root Platform Owner
    const ownerSweep = await apiJson(baseUrl, '/api/platform/maintenance/sweep', {
      method: 'POST',
      token: ownerAToken,
    });
    assert.equal(ownerSweep.status, 403);

    const rootSweep = await apiJson<{ checkedSubscriptions: number }>(
      baseUrl,
      '/api/platform/maintenance/sweep',
      { method: 'POST', token: rootToken }
    );
    assert.equal(rootSweep.status, 200);
    assert.ok(rootSweep.data.checkedSubscriptions >= 1);
  });
});
