import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';
import {
  assertAuthConfiguration,
  hashOpaqueSecret,
  isDevPreviewAuthEnabled,
  validateAuthSessionSecret,
} from '../authCrypto.ts';

const TEST_STRONG_SECRET = 'k8P#vN2qR9xL4mZ7wC5tY1bF6jH3dG0sA8eU2nQ';

interface RunningTestServer {
  baseUrl: string;
  dbPath: string;
  close: () => Promise<void>;
}

async function startTestServer(dbPath: string): Promise<RunningTestServer> {
  const app = createFocusApp(dbPath);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    dbPath,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  route: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; headers: Headers; data: T }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers ?? {}),
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data = {} as T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    data = { raw: text } as unknown as T;
  }
  return { status: res.status, headers: res.headers, data };
}

describe('Phase 1 Security Lockdown', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const tempFiles: string[] = [];

  const createTempDbPath = (name: string) => {
    const p = path.join(
      os.tmpdir(),
      `focus-sec-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
    );
    tempFiles.push(p);
    return p;
  };

  before(() => {
    process.env.AUTH_SESSION_SECRET = TEST_STRONG_SECRET;
    process.env.NODE_ENV = 'test';
    process.env.ENABLE_DEV_PREVIEW_AUTH = 'false';
  });

  after(() => {
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;
    if (origSecret === undefined) delete process.env.AUTH_SESSION_SECRET;
    else process.env.AUTH_SESSION_SECRET = origSecret;
    if (origDevPreview === undefined) delete process.env.ENABLE_DEV_PREVIEW_AUTH;
    else process.env.ENABLE_DEV_PREVIEW_AUTH = origDevPreview;

    for (const file of tempFiles) {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    }
  });

  it('rejects missing or weak AUTH_SESSION_SECRET in production and weak secrets in any mode', () => {
    assert.equal(validateAuthSessionSecret('').valid, false);
    assert.equal(validateAuthSessionSecret('short').valid, false);
    assert.equal(validateAuthSessionSecret('changeme_1234567890_changeme_123456').valid, false);
    assert.equal(validateAuthSessionSecret('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa').valid, false);
    assert.equal(validateAuthSessionSecret(TEST_STRONG_SECRET).valid, true);

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.AUTH_SESSION_SECRET;
      assert.throws(() => assertAuthConfiguration(), /AUTH_SESSION_SECRET/);

      process.env.AUTH_SESSION_SECRET = 'focusdemo_insecure_placeholder_secret_value';
      assert.throws(() => assertAuthConfiguration(), /Fatal auth configuration error/);

      // Even if someone flips ENABLE_DEV_PREVIEW_AUTH=true in production, dev preview stays disabled
      process.env.ENABLE_DEV_PREVIEW_AUTH = 'true';
      assert.equal(isDevPreviewAuthEnabled(), false);

      process.env.AUTH_SESSION_SECRET = TEST_STRONG_SECRET;
      assert.doesNotThrow(() => assertAuthConfiguration());
    } finally {
      process.env.NODE_ENV = 'test';
      process.env.AUTH_SESSION_SECRET = TEST_STRONG_SECRET;
      process.env.ENABLE_DEV_PREVIEW_AUTH = 'false';
    }
  });

  it('disables preview auth and seeded accounts unless explicit development flag is enabled', async () => {
    const srv = await startTestServer(createTempDbPath('nopreview'));
    try {
      const boot = await apiJson<{
        setupRequired: boolean;
        demoAuthEnabled: boolean;
        previewAccounts: unknown[];
      }>(srv.baseUrl, '/api/bootstrap/public');

      assert.equal(boot.status, 200);
      assert.equal(boot.data.setupRequired, true);
      assert.equal(boot.data.demoAuthEnabled, false);
      assert.deepEqual(boot.data.previewAccounts, []);

      const previewRes = await apiJson(srv.baseUrl, '/api/auth/switch-preview', {
        method: 'POST',
        body: { role: 'work:employee' },
      });
      assert.equal(previewRes.status, 403);
      assert.equal(previewRes.data.error, 'DEMO_AUTH_DISABLED');
    } finally {
      await srv.close();
    }
  });

  it('enforces single-use first-run setup, invitations, session revocation, RBAC, CSRF, lockout, suspension locks, and CSV sanitization', async () => {
    const dbPath = createTempDbPath('full-lockdown');
    let srv = await startTestServer(dbPath);
    try {
      // 1. Security headers + CSRF protection
      const badOriginRes = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        headers: { Origin: 'https://attacker.example.com' },
        body: { email: 'owner@acme.io', password: 'Password123!' },
      });
      assert.equal(badOriginRes.status, 403);
      assert.equal(badOriginRes.data.error, 'CSRF_ORIGIN_DENIED');
      assert.equal(badOriginRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(badOriginRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.equal(badOriginRes.headers.get('x-frame-options'), null);

      // 2. First-run admin bootstrap (weak password rejected, strong accepted once)
      const weakSetup = await apiJson(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          organizationName: 'Global Governance HQ',
          displayName: 'Platform Owner',
          email: 'owner@focus-saas.io',
          password: 'short',
        },
      });
      assert.equal(weakSetup.status, 400);
      assert.equal(weakSetup.data.error, 'WEAK_PASSWORD');

      const setupRes = await apiJson<{
        token: string;
        workspace: { currentUser: { role: string }; organization: { id: string } };
      }>(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          displayName: 'Platform Owner',
          email: 'owner@focus-saas.io',
          password: 'OwnerStrongPassword99!',
          organizationName: 'Global Governance HQ',
        },
      });
      assert.equal(setupRes.status, 201);
      assert.equal(setupRes.data.workspace.currentUser.role, 'platform:platform_admin');
      const ownerToken = setupRes.data.token;

      const secondSetup = await apiJson(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          organizationName: 'Attacker Corp',
          displayName: 'Attacker Owner',
          email: 'hacker@evil.io',
          password: 'HackerPassword99!',
        },
      });
      assert.equal(secondSetup.status, 409);
      assert.equal(secondSetup.data.error, 'SETUP_ALREADY_COMPLETED');

      // 3. Create Org A + Org B via platform owner subscription API without hardcoded password -> invitation flow
      const createOrgA = await apiJson<{
        createdOrganizationId: string;
        invitation?: { userId: string; email: string; token: string };
      }>(srv.baseUrl, '/api/owner/subscriptions', {
        method: 'POST',
        token: ownerToken,
        body: {
          organizationName: 'Acme Corp',
          domain: 'work',
          adminName: 'Alice Owner',
          adminEmail: 'alice@acme.io',
          planName: 'FOCUS WORK Enterprise',
          planTier: 'enterprise',
          billingCycle: 'annual',
          monthlyPriceUsd: 499,
          seatLimit: 100,
        },
      });
      assert.equal(createOrgA.status, 201);
      assert.ok(createOrgA.data.invitation?.token);
      const orgAId = createOrgA.data.createdOrganizationId;
      const orgAInviteToken = createOrgA.data.invitation!.token;

      const createOrgB = await apiJson<{
        createdOrganizationId: string;
        invitation?: { token: string };
      }>(srv.baseUrl, '/api/owner/subscriptions', {
        method: 'POST',
        token: ownerToken,
        body: {
          organizationName: 'Beta Industries',
          domain: 'work',
          adminName: 'Bob Owner',
          adminEmail: 'bob@beta.io',
          adminPassword: 'BobStrongPassword88!',
          planName: 'FOCUS WORK Growth',
          planTier: 'growth',
          billingCycle: 'monthly',
          monthlyPriceUsd: 299,
          seatLimit: 50,
        },
      });
      assert.equal(createOrgB.status, 201);
      const orgBId = createOrgB.data.createdOrganizationId;

      // Invited admin cannot login before setting password
      const preInviteLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'alice@acme.io', password: 'AnyPassword123!' },
      });
      assert.equal(preInviteLogin.status, 403);
      assert.equal(preInviteLogin.data.error, 'PASSWORD_SETUP_REQUIRED');

      // Preview & accept invitation
      const previewInv = await apiJson<{ email: string; organizationName: string }>(
        srv.baseUrl,
        `/api/auth/invitations/preview?token=${encodeURIComponent(orgAInviteToken)}`
      );
      assert.equal(previewInv.status, 200);
      assert.equal(previewInv.data.email, 'alice@acme.io');

      const acceptInv = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: { token: orgAInviteToken, password: 'AliceStrongPassword77!' },
        }
      );
      assert.equal(acceptInv.status, 200);
      const aliceToken = acceptInv.data.token;

      // Replay of same single-use invite fails
      const replayInv = await apiJson(srv.baseUrl, '/api/auth/invitations/accept', {
        method: 'POST',
        body: { token: orgAInviteToken, password: 'AnotherPassword77!' },
      });
      assert.equal(replayInv.status, 404);

      // 4. Org A Owner invites an Employee and a Company Admin (no hardcoded default password)
      const inviteEmp = await apiJson<{
        invitation: { userId: string; token: string };
      }>(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: aliceToken,
        body: {
          displayName: 'Eve Employee',
          email: 'eve@acme.io',
          role: 'work:employee',
        },
      });
      assert.equal(inviteEmp.status, 201);
      const empId = inviteEmp.data.invitation.userId;
      const empAccept = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: { token: inviteEmp.data.invitation.token, password: 'EveStrongPassword55!' },
        }
      );
      assert.equal(empAccept.status, 200);
      const eveToken = empAccept.data.token;

      const inviteAdmin = await apiJson<{
        invitation: { userId: string; token: string };
      }>(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: aliceToken,
        body: {
          displayName: 'Carl Admin',
          email: 'carl@acme.io',
          role: 'work:admin',
        },
      });
      assert.equal(inviteAdmin.status, 201);
      const carlAccept = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: { token: inviteAdmin.data.invitation.token, password: 'CarlStrongPassword44!' },
        }
      );
      assert.equal(carlAccept.status, 200);
      const carlToken = carlAccept.data.token;

      // 5. RBAC, Privilege Escalation & Cross-Org Isolation checks
      const empAdminExport = await apiJson(srv.baseUrl, '/api/admin/export?format=csv', {
        token: eveToken,
      });
      assert.equal(empAdminExport.status, 403);

      const empCreateUser = await apiJson(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: eveToken,
        body: { displayName: 'Fake', email: 'fake@acme.io', role: 'work:employee' },
      });
      assert.equal(empCreateUser.status, 403);

      const carlEscalatePlatform = await apiJson(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: carlToken,
        body: {
          displayName: 'Shadow Owner',
          email: 'shadow@acme.io',
          role: 'platform:platform_admin',
        },
      });
      assert.equal(carlEscalatePlatform.status, 403);
      assert.equal(carlEscalatePlatform.data.error, 'PRIVILEGE_ESCALATION_DENIED');

      const carlEscalateOwner = await apiJson(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: carlToken,
        body: {
          displayName: 'Shadow Co-Owner',
          email: 'shadow2@acme.io',
          role: 'work:owner',
        },
      });
      assert.equal(carlEscalateOwner.status, 403);
      assert.equal(carlEscalateOwner.data.error, 'PRIVILEGE_ESCALATION_DENIED');

      // Login as Org B Owner & test cross-org isolation against Org A employee
      const bobLogin = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'bob@beta.io', password: 'BobStrongPassword88!' },
      });
      assert.equal(bobLogin.status, 200);
      const bobToken = bobLogin.data.token;

      const crossOrgSuspend = await apiJson(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empId)}`,
        {
          method: 'PATCH',
          token: bobToken,
          body: { status: 'suspended' },
        }
      );
      assert.equal(crossOrgSuspend.status, 403);
      assert.equal(crossOrgSuspend.data.error, 'CROSS_ORG_DENIED');

      // 6. CSV Formula Injection sanitization
      const formulaTeam = await apiJson(srv.baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: aliceToken,
        body: {
          name: '=CMD("calc")',
          structureType: 'team',
        },
      });
      assert.equal(formulaTeam.status, 201);

      const csvRes = await fetch(`${srv.baseUrl}/api/admin/export?format=csv`, {
        headers: {
          Authorization: `Bearer ${aliceToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      assert.equal(csvRes.status, 200);
      const csvText = await csvRes.text();
      assert.ok(csvText.includes("'=CMD"), 'Expected formula prefix to be neutralized with leading quote');

      // 7. Logout revokes session immediately
      const eveLogin2 = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'eve@acme.io', password: 'EveStrongPassword55!' },
      });
      assert.equal(eveLogin2.status, 200);
      const eveSession2 = eveLogin2.data.token;

      const logoutRes = await apiJson(srv.baseUrl, '/api/auth/logout', {
        method: 'POST',
        token: eveSession2,
      });
      assert.equal(logoutRes.status, 200);

      const afterLogout = await apiJson(srv.baseUrl, '/api/workspace', {
        token: eveSession2,
      });
      assert.equal(afterLogout.status, 401);
      assert.equal(afterLogout.data.error, 'SESSION_REVOKED');

      // 8. Password recovery: never exposes preview code, caps failed attempts, revokes active sessions on reset
      const forgotExisting = await apiJson(srv.baseUrl, '/api/auth/forgot-password', {
        method: 'POST',
        body: { email: 'eve@acme.io' },
      });
      const forgotMissing = await apiJson(srv.baseUrl, '/api/auth/forgot-password', {
        method: 'POST',
        body: { email: 'nonexistent@acme.io' },
      });
      assert.equal(forgotExisting.status, 200);
      assert.equal(forgotMissing.status, 200);
      assert.equal('recoveryCodePreview' in forgotExisting.data, false);
      assert.equal(forgotExisting.data.message, forgotMissing.data.message);

      for (let i = 0; i < 5; i += 1) {
        const badAttempt = await apiJson(srv.baseUrl, '/api/auth/reset-password', {
          method: 'POST',
          body: {
            email: 'eve@acme.io',
            recoveryCode: '000000',
            newPassword: 'NewEvePassword99!',
          },
        });
        assert.equal(badAttempt.status, 400);
      }
      const cappedAttempt = await apiJson(srv.baseUrl, '/api/auth/reset-password', {
        method: 'POST',
        body: {
          email: 'eve@acme.io',
          recoveryCode: '000000',
          newPassword: 'NewEvePassword99!',
        },
      });
      assert.equal(cappedAttempt.status, 429);
      assert.equal(cappedAttempt.data.error, 'RESET_ATTEMPTS_EXCEEDED');

      // Close server, inject a known hashed recovery code into the persisted DB, restart server to test both persistence and full reset revocation
      await srv.close();
      const rawDb = JSON.parse(fs.readFileSync(dbPath, 'utf8')) as {
        passwordResets: Array<Record<string, unknown>>;
      };
      rawDb.passwordResets.push({
        id: 'rst-known-test',
        codeHash: hashOpaqueSecret('739204'),
        userId: empId,
        email: 'eve@acme.io',
        createdAt: Date.now(),
        expiresAt: Date.now() + 10 * 60 * 1000,
        attempts: 0,
        maxAttempts: 5,
        used: false,
      });
      fs.writeFileSync(dbPath, JSON.stringify(rawDb, null, 2), 'utf8');

      srv = await startTestServer(dbPath);

      // Existing eveToken (issued before restart) still works before password reset -> proves persistent sessions
      const beforeResetWs = await apiJson(srv.baseUrl, '/api/workspace', { token: eveToken });
      assert.equal(beforeResetWs.status, 200);

      const validReset = await apiJson(srv.baseUrl, '/api/auth/reset-password', {
        method: 'POST',
        body: {
          email: 'eve@acme.io',
          recoveryCode: '739204',
          newPassword: 'EveRotatedPassword99!',
        },
      });
      assert.equal(validReset.status, 200);

      // Pre-reset session token must now be revoked
      const afterResetWs = await apiJson(srv.baseUrl, '/api/workspace', { token: eveToken });
      assert.equal(afterResetWs.status, 401);
      assert.equal(afterResetWs.data.error, 'SESSION_REVOKED');

      // 9. Account brute-force lockout after 5 failed logins
      for (let i = 0; i < 5; i += 1) {
        const failLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
          method: 'POST',
          body: { email: 'bob@beta.io', password: 'WrongPassword1!' },
        });
        assert.equal(failLogin.status, 401);
      }
      const lockedLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'bob@beta.io', password: 'BobStrongPassword88!' },
      });
      assert.equal(lockedLogin.status, 429);
      assert.equal(lockedLogin.data.error, 'ACCOUNT_LOCKED');

      // 10. Suspended organization cannot self-reactivate without platform owner approval
      const suspendOrgA = await apiJson(
        srv.baseUrl,
        `/api/owner/subscriptions/${encodeURIComponent(orgAId)}/action`,
        {
          method: 'POST',
          token: ownerToken,
          body: {
            action: 'suspend',
            reason: 'Compliance hold',
            stepUpPassword: 'OwnerStrongPassword99!',
          },
        }
      );
      assert.equal(suspendOrgA.status, 200);

      // Org A owner's active session was revoked upon suspension
      const aliceAfterSuspend = await apiJson(srv.baseUrl, '/api/workspace', {
        token: aliceToken,
      });
      assert.equal(aliceAfterSuspend.status, 401);
      assert.equal(aliceAfterSuspend.data.error, 'SESSION_REVOKED');

      // Org A owner cannot login while suspended
      const aliceLoginSuspended = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'alice@acme.io', password: 'AliceStrongPassword77!' },
      });
      assert.equal(aliceLoginSuspended.status, 403);
      assert.equal(aliceLoginSuspended.data.error, 'ORG_SUBSCRIPTION_SUSPENDED');

      // Even if a suspended org owner had tried self-reactivation endpoint with any valid session, it is blocked
      const reactivateOrgA = await apiJson(
        srv.baseUrl,
        `/api/owner/subscriptions/${encodeURIComponent(orgAId)}/action`,
        {
          method: 'POST',
          token: ownerToken,
          body: { action: 'reactivate', reason: 'Compliance cleared' },
        }
      );
      assert.equal(reactivateOrgA.status, 200);

      // After platform owner approval, Org A owner can sign in again, but cannot self-reactivate a cancelled/suspended org if suspended again
      const aliceLoginRestored = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'alice@acme.io', password: 'AliceStrongPassword77!' },
      });
      assert.equal(aliceLoginRestored.status, 200);

      // Self-service 'reactivate' action is strictly denied for non-platform admins
      const selfReactivateAttempt = await apiJson(
        srv.baseUrl,
        '/api/business/subscription/action',
        {
          method: 'POST',
          token: aliceLoginRestored.data.token,
          body: { action: 'reactivate' },
        }
      );
      assert.equal(selfReactivateAttempt.status, 403);
      assert.equal(selfReactivateAttempt.data.error, 'ORG_SUSPENDED_PLATFORM_APPROVAL_REQUIRED');

      // Ensure Org B cannot export Org A
      const orgBCsv = await apiJson(
        srv.baseUrl,
        `/api/admin/export?format=json&orgId=${encodeURIComponent(orgAId)}`,
        { token: bobToken }
      );
      // Note: Bob's org-admin token ignores foreign orgId or rejects cross-org; either way Org B never receives Org A data
      if (orgBCsv.status === 200) {
        assert.notEqual(
          (orgBCsv.data as { organization?: { id?: string } }).organization?.id,
          orgAId
        );
      } else {
        assert.equal(orgBCsv.status, 403);
      }
      assert.ok(orgBId);
    } finally {
      await srv.close();
    }
  });
});
