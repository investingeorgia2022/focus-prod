import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createFocusApp, createFocusAppWithStore } from '../../../server.ts';
import { inspectPostgresMigrationReadiness } from '../pgMigrationReadiness.ts';
import {
  redactPostgresUri,
  resolvePostgresSslConfig,
  type PostgresJsonDatabase,
} from '../pgPersistentStore.ts';
import { createInitialFocusDatabase } from '../seedData.ts';
import type { FocusDatabaseSchema } from '../types.ts';

describe('Production server & external PostgreSQL readiness', () => {
  const originalEnv = { ...process.env };
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);

    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('01. External PostgreSQL TLS & credential redaction enforce strict security for remote hosts', () => {
    const uriWithCreds =
      'postgresql://focus_user:SuperSecretPg99@db.prod.example.com:5432/focus?password=leak';
    const redacted = redactPostgresUri(uriWithCreds);
    assert.equal(redacted.includes('SuperSecretPg99'), false);
    assert.equal(redacted.includes('leak'), false);
    assert.ok(redacted.includes('focus_user:***@'));

    // Remote host enforces rejectUnauthorized: true by default
    const remoteSsl = resolvePostgresSslConfig(
      'postgresql://app:pw@ep-cool-host.us-east-2.aws.neon.tech:5432/focus',
      {}
    );
    assert.deepEqual(remoteSsl, { rejectUnauthorized: true });

    // Refuses disabling TLS on remote PostgreSQL hosts
    assert.throws(
      () =>
        resolvePostgresSslConfig(
          'postgresql://app:pw@34.120.1.5:5432/focus?sslmode=disable',
          {}
        ),
      /TLS\/SSL cannot be disabled/i
    );
    assert.throws(
      () =>
        resolvePostgresSslConfig('postgresql://app:pw@34.120.1.5:5432/focus', {
          DATABASE_SSL: 'false',
        }),
      /TLS\/SSL cannot be disabled/i
    );

    // Loopback & Unix socket connections permit non-TLS cleanly
    assert.equal(
      resolvePostgresSslConfig('postgresql://app:pw@127.0.0.1:5432/focus', {}),
      false
    );
    assert.equal(
      resolvePostgresSslConfig(
        'postgresql://app:pw@/focus?host=/cloudsql/proj:europe-west2:pg16',
        {}
      ),
      false
    );
  });

  it('02. Production bootstrap loads ZERO demo records and provisions only single Root Owner from env', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-prod-boot-'));
    tempDirs.push(tmpDir);
    const dbFile = path.join(tmpDir, 'prod-boot.json');

    process.env.NODE_ENV = 'production';
    process.env.ENABLE_DEV_PREVIEW_AUTH = 'true'; // Must remain ignored when NODE_ENV=production
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.ROOT_PLATFORM_OWNER_EMAIL = 'root.owner@example.com';
    process.env.ROOT_PLATFORM_OWNER_PASSWORD = 'StrongRoot#Password2026!';
    process.env.EMAIL_PROVIDER = 'resend';
    process.env.EMAIL_API_KEY = 're_test_key_placeholder';
    process.env.EMAIL_FROM = 'FOCUS <no-reply@example.com>';
    process.env.APP_PUBLIC_URL = 'https://focus.example.com';
    process.env.PAYMENT_PROVIDER = 'stripe';
    process.env.STRIPE_SECRET_KEY = 'sk_test_placeholder';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_placeholder';

    const app = createFocusApp(dbFile);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', () => resolve());
      server.once('error', reject);
    });
    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const bootRes = await fetch(`${baseUrl}/api/bootstrap/public`);
      assert.equal(bootRes.status, 200);
      const bootJson = (await bootRes.json()) as {
        setupRequired: boolean;
        demoAuthEnabled: boolean;
        organizations: Array<{ id: string; name: string }>;
        previewAccounts: unknown[];
      };

      assert.equal(bootJson.setupRequired, false);
      assert.equal(bootJson.demoAuthEnabled, false);
      assert.deepEqual(bootJson.previewAccounts, []);
      assert.equal(
        bootJson.organizations.some((o) => o.id === 'school-aurora' || o.id === 'work-meridian'),
        false,
        'Production bootstrap must never include demo seed organizations'
      );

      const readyRes = await fetch(`${baseUrl}/api/health/ready`);
      assert.equal(readyRes.status, 200);
      const readyJson = (await readyRes.json()) as {
        ok: boolean;
        setupRequired: boolean;
        integrations: {
          paymentGatewayConfigured: boolean;
          paymentProvider: string;
          paymentStrictMode: boolean;
          emailProviderConfigured: boolean;
          emailProvider: string;
          appPublicUrlConfigured: boolean;
        };
      };
      assert.equal(readyJson.ok, true);
      assert.equal(readyJson.setupRequired, false);
      assert.equal(readyJson.integrations.paymentGatewayConfigured, true);
      assert.equal(readyJson.integrations.paymentProvider, 'stripe');
      assert.equal(readyJson.integrations.paymentStrictMode, true);
      assert.equal(readyJson.integrations.emailProviderConfigured, true);
      assert.equal(readyJson.integrations.emailProvider, 'resend');
      assert.equal(readyJson.integrations.appPublicUrlConfigured, true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('03. createFocusAppWithStore flushes PostgreSQL store before HTTP mutation response & readiness returns 503 on DB failure', async () => {
    process.env.NODE_ENV = 'production';
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.ALLOW_CUSTOM_ROOT_BOOTSTRAP_EMAIL = 'true';

    let state = createInitialFocusDatabase();
    let revision = 1;
    let pending = false;
    let flushCount = 0;
    let pingOk = true;

    const fakePgStore: PostgresJsonDatabase<FocusDatabaseSchema> = {
      engine: 'postgresql',
      read: () => state,
      update: (mutator) => {
        const draft = structuredClone(state);
        const result = mutator(draft);
        state = draft;
        revision += 1;
        pending = true;
        return result;
      },
      transact: async (mutator) => {
        const draft = structuredClone(state);
        const result = await mutator(draft);
        state = draft;
        revision += 1;
        flushCount += 1;
        pending = false;
        return result;
      },
      getRevision: () => revision,
      getFilePath: () => 'postgresql://rpc:primary',
      createBackup: () => {
        throw new Error('unused');
      },
      verifyBackup: () => ({ valid: false }),
      restoreBackup: () => {
        throw new Error('unused');
      },
      listBackups: () => [],
      hasPendingWrites: () => pending,
      flush: async () => {
        if (pending) {
          flushCount += 1;
          pending = false;
        }
      },
      ping: async () => ({
        ok: pingOk,
        engine: 'postgresql',
        mode: 'rpc',
        latencyMs: 2,
        migrationVersion: 18,
        revision,
        ...(pingOk ? {} : { error: 'simulated outage' }),
      }),
      queryLoginRateLimit: async () =>
        ({ rows: [{ allowed: true, retry_after_seconds: 0 }], rowCount: 1 }) as never,
      close: async () => undefined,
    };

    const readiness = inspectPostgresMigrationReadiness(state, undefined, {
      activePostgresRuntime: true,
    });
    assert.equal(readiness.currentStorageEngine, 'postgresql_active');
    assert.equal(readiness.migrationFilesFound.length, 18);

    const app = createFocusAppWithStore(fakePgStore);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', () => resolve());
      server.once('error', reject);
    });
    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // Ready initially
      const readyRes = await fetch(`${baseUrl}/api/health/ready`);
      assert.equal(readyRes.status, 200);
      const readyBody = (await readyRes.json()) as {
        setupRequired: boolean;
        storage: { engine: string; mode: string; migrationVersion: number };
      };
      assert.equal(readyBody.setupRequired, true);
      assert.equal(readyBody.storage.engine, 'postgresql');
      assert.equal(readyBody.storage.mode, 'rpc');
      assert.equal(readyBody.storage.migrationVersion, 18);

      // Mutation awaits flush before returning 201
      const bootstrapRes = await fetch(`${baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
        },
        body: JSON.stringify({
          organizationName: 'Acme Production Test',
          displayName: 'Admin One',
          email: 'admin@acme-test.example',
          password: 'ValidStrong#Password2026!',
        }),
      });
      assert.equal(bootstrapRes.status, 201);
      assert.ok(flushCount >= 1, 'Expected PostgreSQL flush before returning mutation JSON');
      assert.equal(pending, false);

      // Returns 503 if PostgreSQL ping fails
      pingOk = false;
      const downRes = await fetch(`${baseUrl}/api/health/ready`);
      assert.equal(downRes.status, 503);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
