#!/usr/bin/env node
/**
 * Isolated CI Docker Runtime Verification Harness (Stage 2B.8.3)
 *
 * Verifies the running production Docker container against a disposable PG16 service:
 *   - before-pg-down: liveness, PG readiness, auth bootstrap, login, persisted mutation
 *   - pg-down: readiness returns 503 DATABASE_UNAVAILABLE when PostgreSQL is unavailable
 *   - after-pg-up: readiness recovers to 200 when PostgreSQL becomes ready again
 *   - after-app-restart: persisted org & mutation survive container replacement/restart
 */
import assert from 'node:assert/strict';

const BASE_URL = (process.env.CI_APP_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const phaseArg = process.argv.find((a) => a.startsWith('--phase='));
const phase = phaseArg ? phaseArg.slice('--phase='.length).trim() : '';

const ALLOWED_PHASES = new Set([
  'before-pg-down',
  'pg-down',
  'after-pg-up',
  'after-app-restart',
]);

if (!ALLOWED_PHASES.has(phase)) {
  console.error(`Invalid or missing --phase. Expected one of: ${[...ALLOWED_PHASES].join(', ')}`);
  process.exit(1);
}

// Fail-closed loopback guard so this verification script never targets a remote/production URL
const parsedBase = new URL(BASE_URL);
if (
  parsedBase.hostname !== '127.0.0.1' &&
  parsedBase.hostname !== 'localhost' &&
  parsedBase.hostname !== '::1'
) {
  console.error(`Refusing CI verification against non-loopback host "${parsedBase.hostname}".`);
  process.exit(1);
}

async function fetchJson(routePath, options = {}) {
  const headers = {
    Origin: BASE_URL,
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${BASE_URL}${routePath}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data };
}

async function waitForHttp(routePath, predicate, timeoutMs = 45_000, label = routePath) {
  const deadline = Date.now() + timeoutMs;
  let lastInfo = 'no response';
  while (Date.now() < deadline) {
    try {
      const res = await fetchJson(routePath);
      if (predicate(res)) {
        return res;
      }
      lastInfo = `status=${res.status}`;
    } catch (err) {
      lastInfo = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms (last: ${lastInfo}).`);
}

async function main() {
  const rootEmail = process.env.CI_TEST_ROOT_EMAIL || 'ci-root@focus-ci.local';
  const ownerEmail = process.env.CI_TEST_OWNER_EMAIL || 'ci-owner@focus-ci.local';
  const rootPassword = process.env.CI_TEST_ROOT_PASSWORD || '';
  const ownerPassword = process.env.CI_TEST_OWNER_PASSWORD || '';

  if ((phase === 'before-pg-down' || phase === 'after-app-restart') && (!rootPassword || !ownerPassword)) {
    throw new Error('CI_TEST_ROOT_PASSWORD and CI_TEST_OWNER_PASSWORD must be provided by CI.');
  }

  if (phase === 'before-pg-down') {
    const health = await waitForHttp(
      '/api/health',
      (r) => r.status === 200 && r.data?.ok === true,
      45_000,
      'GET /api/health'
    );
    assert.equal(health.data.service, 'focus-rewards-api');

    const ready = await waitForHttp(
      '/api/health/ready',
      (r) => r.status === 200 && r.data?.ok === true,
      45_000,
      'GET /api/health/ready'
    );
    assert.equal(ready.data.storage?.engine, 'postgresql');
    assert.equal(ready.data.storage?.mode, 'rpc');
    assert.equal(ready.data.storage?.migrationVersion, 15);
    assert.equal(ready.data.setupRequired, true);

    const bootstrap = await fetchJson('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        organizationName: 'FOCUS CI Platform Root',
        displayName: 'CI Root Owner',
        email: rootEmail,
        password: rootPassword,
      },
    });
    assert.equal(bootstrap.status, 201, `Bootstrap failed with status ${bootstrap.status}`);

    const startTrial = await fetchJson('/api/auth/start-trial', {
      method: 'POST',
      body: {
        businessName: 'CI Docker Verification Corp',
        ownerName: 'CI Owner',
        email: ownerEmail,
        password: ownerPassword,
        currency: 'USD',
      },
    });
    assert.equal(startTrial.status, 201, `Start trial failed with status ${startTrial.status}`);

    const login = await fetchJson('/api/auth/login', {
      method: 'POST',
      body: {
        email: ownerEmail,
        password: ownerPassword,
      },
    });
    assert.equal(login.status, 200, `Owner login failed with status ${login.status}`);
    assert.ok(typeof login.data?.token === 'string' && login.data.token.length > 20);

    const createTeam = await fetchJson('/api/teacher/structures', {
      method: 'POST',
      token: login.data.token,
      body: {
        name: 'CI Docker Persisted Team',
        structureType: 'team',
      },
    });
    assert.equal(createTeam.status, 201, `Mutation failed with status ${createTeam.status}`);

    const ws = await fetchJson('/api/workspace', { token: login.data.token });
    assert.equal(ws.status, 200);
    assert.equal(ws.data?.organization?.name, 'CI Docker Verification Corp');
    assert.ok(
      Array.isArray(ws.data?.structures) &&
        ws.data.structures.some((s) => s.name === 'CI Docker Persisted Team'),
      'Created team missing from workspace immediately after write'
    );

    console.log('[ci-verify] before-pg-down: health, ready, auth, and mutation verified.');
    return;
  }

  if (phase === 'pg-down') {
    const health = await fetchJson('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data?.ok, true);

    const downReady = await fetchJson('/api/health/ready');
    assert.equal(
      downReady.status,
      503,
      `Expected /api/health/ready to return 503 while PostgreSQL is stopped, got ${downReady.status}`
    );
    assert.equal(downReady.data?.ok, false);
    assert.equal(downReady.data?.error, 'DATABASE_UNAVAILABLE');
    console.log('[ci-verify] pg-down: /api/health/ready returned 503 DATABASE_UNAVAILABLE as expected.');
    return;
  }

  if (phase === 'after-pg-up') {
    const ready = await waitForHttp(
      '/api/health/ready',
      (r) => r.status === 200 && r.data?.ok === true,
      30_000,
      'GET /api/health/ready recovery after PG start'
    );
    assert.equal(ready.data.storage?.engine, 'postgresql');
    assert.equal(ready.data.storage?.mode, 'rpc');
    assert.equal(ready.data.storage?.migrationVersion, 15);
    console.log('[ci-verify] after-pg-up: /api/health/ready recovered cleanly to 200.');
    return;
  }

  if (phase === 'after-app-restart') {
    const health = await waitForHttp(
      '/api/health',
      (r) => r.status === 200 && r.data?.ok === true,
      45_000,
      'GET /api/health after container restart'
    );
    assert.equal(health.data.service, 'focus-rewards-api');

    const ready = await waitForHttp(
      '/api/health/ready',
      (r) => r.status === 200 && r.data?.ok === true,
      45_000,
      'GET /api/health/ready after container restart'
    );
    assert.equal(ready.data.setupRequired, false);
    assert.equal(ready.data.storage?.engine, 'postgresql');
    assert.equal(ready.data.storage?.mode, 'rpc');
    assert.ok(Number(ready.data.storage?.revision) >= 3);

    const login = await fetchJson('/api/auth/login', {
      method: 'POST',
      body: {
        email: ownerEmail,
        password: ownerPassword,
      },
    });
    assert.equal(login.status, 200, `Login after container restart failed (${login.status})`);

    const ws = await fetchJson('/api/workspace', { token: login.data.token });
    assert.equal(ws.status, 200);
    assert.equal(ws.data?.organization?.name, 'CI Docker Verification Corp');
    assert.ok(
      Array.isArray(ws.data?.structures) &&
        ws.data.structures.some((s) => s.name === 'CI Docker Persisted Team'),
      'Persisted mutation did not survive container replacement restart'
    );
    console.log('[ci-verify] after-app-restart: authenticated read confirmed PG durability across container restart.');
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : String(err));
  process.exit(1);
});
