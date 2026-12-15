import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';

const OFFICIAL_ROOT_EMAIL = 'noamiosefi@gmail.com';

interface TestServer {
  baseUrl: string;
  dbPath: string;
  close: () => Promise<void>;
}

async function startServer(dbPath: string): Promise<TestServer> {
  const app = createFocusApp(dbPath);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    dbPath,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

async function apiJson<T = any>(
  baseUrl: string,
  route: string,
  opts: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Origin: baseUrl,
  };
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`;
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

describe('ROOT Platform Owner Provisioning, Auth, Credential Sync & Control Center Access', () => {
  const origSessionSecret = process.env.AUTH_SESSION_SECRET;
  const origRootEmail = process.env.ROOT_PLATFORM_OWNER_EMAIL;
  const origRootPw = process.env.ROOT_PLATFORM_OWNER_PASSWORD;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const origEnforce = process.env.ENFORCE_ROOT_OWNER_EMAIL;
  const tempFiles: string[] = [];

  const makeTempDb = () => {
    const p = path.join(
      os.tmpdir(),
      `focus-root-owner-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
    );
    tempFiles.push(p);
    return p;
  };

  afterEach(() => {
    const restore = (k: string, v: string | undefined) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    };
    restore('AUTH_SESSION_SECRET', origSessionSecret);
    restore('ROOT_PLATFORM_OWNER_EMAIL', origRootEmail);
    restore('ROOT_PLATFORM_OWNER_PASSWORD', origRootPw);
    restore('ENABLE_DEV_PREVIEW_AUTH', origDevPreview);
    restore('ENFORCE_ROOT_OWNER_EMAIL', origEnforce);
    while (tempFiles.length > 0) {
      const f = tempFiles.pop()!;
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // ignore cleanup error
      }
    }
  });

  it('01. Provisions official Root Platform Owner via ROOT_PLATFORM_OWNER_PASSWORD, preserves data & syncs rotated secret without duplicates', async () => {
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.ENABLE_DEV_PREVIEW_AUTH = 'false';
    process.env.ENFORCE_ROOT_OWNER_EMAIL = 'true';
    process.env.ROOT_PLATFORM_OWNER_EMAIL = OFFICIAL_ROOT_EMAIL;

    const initialRootPw = 'RootOwnerInit#2026!';
    const rotatedRootPw = 'RootOwnerRotated#2026!';
    process.env.ROOT_PLATFORM_OWNER_PASSWORD = initialRootPw;

    const dbPath = makeTempDb();
    let srv = await startServer(dbPath);
    let rootUserId = '';

    try {
      // Bootstrap must report setupRequired === false since Root was securely provisioned
      const boot = await apiJson(srv.baseUrl, '/api/bootstrap/public');
      assert.equal(boot.status, 200);
      assert.equal(boot.data.setupRequired, false);

      // Root logs in cleanly with server-side secret password
      const login = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: OFFICIAL_ROOT_EMAIL, password: initialRootPw },
      });
      assert.equal(login.status, 200);
      assert.equal(login.data.workspace.currentUser.email, OFFICIAL_ROOT_EMAIL);
      assert.equal(login.data.workspace.currentUser.displayName, 'Noam Iosefi');
      assert.equal(login.data.workspace.currentUser.identificationCode, 'ioni2010');
      assert.equal(login.data.workspace.currentUser.role, 'platform:platform_admin');
      assert.equal(login.data.workspace.currentUser.isRootSuperAdmin, true);
      assert.equal(login.data.workspace.currentUser.emailVerified, true);
      rootUserId = login.data.workspace.currentUser.id;
      const rootToken = login.data.token as string;

      // Register a business organization to confirm data preservation across restarts
      const trial = await apiJson(srv.baseUrl, '/api/auth/start-trial', {
        method: 'POST',
        body: {
          businessName: 'Meridian Analytics Ltd',
          ownerName: 'Dana Cohen',
          email: 'dana@meridian-analytics.example',
          password: 'OwnerStrong#2026!',
        },
      });
      assert.equal(trial.status, 201);
      const businessOwnerToken = trial.data.token as string;

      // Verify Step-Up authentication for sensitive Platform Control Center actions
      const stepUp = await apiJson(srv.baseUrl, '/api/platform/verify-step-up', {
        method: 'POST',
        token: rootToken,
        body: { password: initialRootPw },
      });
      assert.equal(stepUp.status, 200);
      assert.equal(stepUp.data.verified, true);

      // Verify full Platform Control Center access: organizations, owners, subscriptions, financials, invites, settings, audit
      const controlOverview = await apiJson(srv.baseUrl, '/api/platform/overview', {
        token: rootToken,
      });
      assert.equal(controlOverview.status, 200);
      assert.ok(
        controlOverview.data.organizations.some(
          (entry: { organization: { name: string } }) =>
            entry.organization.name === 'Meridian Analytics Ltd'
        )
      );
      assert.ok(
        controlOverview.data.businessOwners.some(
          (entry: { user: { email: string } }) =>
            entry.user.email === 'dana@meridian-analytics.example'
        )
      );
      assert.ok(Array.isArray(controlOverview.data.recentAuditLogs));
      assert.ok(controlOverview.data.platformSettings);

      const subs = await apiJson(srv.baseUrl, '/api/owner/subscriptions', {
        token: rootToken,
      });
      assert.equal(subs.status, 200);
      assert.ok(Array.isArray(subs.data.items));
      assert.ok(
        subs.data.items.some(
          (entry: { subscription: { organizationName: string } }) =>
            entry.subscription.organizationName === 'Meridian Analytics Ltd'
        )
      );

      const fins = await apiJson(srv.baseUrl, '/api/platform/financials', {
        token: rootToken,
      });
      assert.equal(fins.status, 200);
      assert.equal(typeof fins.data.summary?.totalRevenueUsd, 'number');

      const invite = await apiJson(srv.baseUrl, '/api/platform/business-invitations', {
        method: 'POST',
        token: rootToken,
        body: {
          intendedCompanyName: 'Atlas Logistics',
          intendedEmail: 'ceo@atlas-logistics.example',
          planTier: 'growth',
          seatLimit: 50,
          maxUses: 1,
          expiresInDays: 14,
        },
      });
      assert.equal(invite.status, 201);
      assert.ok(String(invite.data.code ?? '').startsWith('BIZ-'));

      // Privacy boundary: Root Owner CANNOT access private customer employee Bonus Management dashboard
      const bonusWall = await apiJson(srv.baseUrl, '/api/bonus/dashboard', {
        token: rootToken,
      });
      assert.equal(bonusWall.status, 403);

      // Security boundary: Ordinary Business Owner CANNOT access Platform Control Center
      const ownerBlocked = await apiJson(srv.baseUrl, '/api/platform/overview', {
        token: businessOwnerToken,
      });
      assert.equal(ownerBlocked.status, 403);
    } finally {
      await srv.close();
    }

    // Restart server with rotated ROOT_PLATFORM_OWNER_PASSWORD on the SAME database
    process.env.ROOT_PLATFORM_OWNER_PASSWORD = rotatedRootPw;
    srv = await startServer(dbPath);
    try {
      // Old password must now fail
      const oldLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: OFFICIAL_ROOT_EMAIL, password: initialRootPw },
      });
      assert.equal(oldLogin.status, 401);

      // Rotated env password must succeed & preserve exact user ID and business data without duplicates
      const newLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: OFFICIAL_ROOT_EMAIL, password: rotatedRootPw },
      });
      assert.equal(newLogin.status, 200);
      assert.equal(newLogin.data.workspace.currentUser.id, rootUserId);
      assert.equal(newLogin.data.workspace.currentUser.role, 'platform:platform_admin');
      assert.equal(newLogin.data.workspace.currentUser.isRootSuperAdmin, true);

      const overviewAfterRestart = await apiJson(srv.baseUrl, '/api/platform/overview', {
        token: newLogin.data.token,
      });
      assert.equal(overviewAfterRestart.status, 200);
      assert.ok(
        overviewAfterRestart.data.organizations.some(
          (entry: { organization: { name: string } }) =>
            entry.organization.name === 'Meridian Analytics Ltd'
        )
      );
      const rawDb = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
      const rootMatches = rawDb.users.filter(
        (u: { email: string }) => u.email.toLowerCase() === OFFICIAL_ROOT_EMAIL
      );
      assert.equal(rootMatches.length, 1);
    } finally {
      await srv.close();
    }
  });

  it('02. Customer trial registration before Root provisioning does NOT lock out one-time official Root bootstrap', async () => {
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.ENABLE_DEV_PREVIEW_AUTH = 'false';
    process.env.ENFORCE_ROOT_OWNER_EMAIL = 'true';
    process.env.ROOT_PLATFORM_OWNER_EMAIL = OFFICIAL_ROOT_EMAIL;
    delete process.env.ROOT_PLATFORM_OWNER_PASSWORD;

    const dbPath = makeTempDb();
    const srv = await startServer(dbPath);
    try {
      // Customer starts a free trial BEFORE root has been claimed
      const trial = await apiJson(srv.baseUrl, '/api/auth/start-trial', {
        method: 'POST',
        body: {
          businessName: 'Early Adopter Co',
          ownerName: 'Eli Levy',
          email: 'eli@early-adopter.example',
          password: 'TrialOwner#2026!',
        },
      });
      assert.equal(trial.status, 201);

      // setupRequired must STILL be true because no platform_admin exists yet
      const bootBefore = await apiJson(srv.baseUrl, '/api/bootstrap/public');
      assert.equal(bootBefore.data.setupRequired, true);

      // Non-official email MUST still be rejected
      const badBoot = await apiJson(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          organizationName: 'Fake Gov',
          displayName: 'Impostor',
          email: 'not-owner@evil.example',
          password: 'ValidPass#2026!',
        },
      });
      assert.equal(badBoot.status, 403);
      assert.equal(badBoot.data.error, 'UNAUTHORIZED_ROOT_OWNER_EMAIL');

      // Official Root Platform Owner CAN complete one-time bootstrap
      const rootBoot = await apiJson(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          organizationName: 'FOCUS Rewards Governance',
          displayName: 'Noam Iosefi',
          email: OFFICIAL_ROOT_EMAIL,
          password: 'RootBootstrap#2026!',
        },
      });
      assert.equal(rootBoot.status, 201);
      assert.equal(rootBoot.data.workspace.currentUser.email, OFFICIAL_ROOT_EMAIL);
      assert.equal(rootBoot.data.workspace.currentUser.displayName, 'Noam Iosefi');
      assert.equal(rootBoot.data.workspace.currentUser.identificationCode, 'ioni2010');
      assert.equal(rootBoot.data.workspace.currentUser.role, 'platform:platform_admin');
      assert.equal(rootBoot.data.workspace.currentUser.isRootSuperAdmin, true);
      assert.equal(rootBoot.data.workspace.currentUser.emailVerified, true);

      // Second bootstrap attempt is permanently locked (409)
      const secondBoot = await apiJson(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          organizationName: 'Second Attempt',
          displayName: 'Noam Iosefi',
          email: OFFICIAL_ROOT_EMAIL,
          password: 'RootBootstrap#2026!',
        },
      });
      assert.equal(secondBoot.status, 409);
      assert.equal(secondBoot.data.error, 'SETUP_ALREADY_COMPLETED');

      // Root immediately sees Early Adopter Co in Platform Control Center
      const overview = await apiJson(srv.baseUrl, '/api/platform/overview', {
        token: rootBoot.data.token,
      });
      assert.equal(overview.status, 200);
      assert.ok(
        overview.data.organizations.some(
          (entry: { organization: { name: string } }) =>
            entry.organization.name === 'Early Adopter Co'
        )
      );
    } finally {
      await srv.close();
    }
  });

  it('03. Enforces ioni2010 as non-credential metadata, blocks employee/manager/owner from ROOT routes, prevents self-promotion, and preserves privacy boundary', async () => {
    process.env.AUTH_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.ENABLE_DEV_PREVIEW_AUTH = 'false';
    process.env.ENFORCE_ROOT_OWNER_EMAIL = 'true';
    process.env.ROOT_PLATFORM_OWNER_EMAIL = OFFICIAL_ROOT_EMAIL;
    const rootPw = 'OfficialRootStrong#2026!';
    process.env.ROOT_PLATFORM_OWNER_PASSWORD = rootPw;

    const dbPath = makeTempDb();
    let srv = await startServer(dbPath);
    try {
      // 1. Attempting login using identification code ioni2010 as password MUST fail (401)
      const codeAsPwLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: OFFICIAL_ROOT_EMAIL, password: 'ioni2010' },
      });
      assert.equal(codeAsPwLogin.status, 401);

      // 2. Official Root login succeeds
      const rootLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: OFFICIAL_ROOT_EMAIL, password: rootPw },
      });
      assert.equal(rootLogin.status, 200);
      const rootToken = rootLogin.data.token as string;
      assert.equal(rootLogin.data.workspace.currentUser.displayName, 'Noam Iosefi');
      assert.equal(rootLogin.data.workspace.currentUser.identificationCode, 'ioni2010');

      // 3. Step-up verification + reserved official email guards on invites/subscriptions
      const stepUp = await apiJson(srv.baseUrl, '/api/platform/verify-step-up', {
        method: 'POST',
        token: rootToken,
        body: { password: rootPw },
      });
      assert.equal(stepUp.status, 200);

      const inviteReserved = await apiJson(srv.baseUrl, '/api/platform/super-admins', {
        method: 'POST',
        token: rootToken,
        body: { displayName: 'Impostor', email: OFFICIAL_ROOT_EMAIL },
      });
      assert.equal(inviteReserved.status, 403);
      assert.equal(inviteReserved.data.error, 'RESERVED_ROOT_OWNER_EMAIL');

      const subReserved = await apiJson(srv.baseUrl, '/api/owner/subscriptions', {
        method: 'POST',
        token: rootToken,
        body: {
          organizationName: 'Fake Root Org',
          domain: 'work',
          adminName: 'Impostor',
          adminEmail: OFFICIAL_ROOT_EMAIL,
          planName: 'Growth',
          seatLimit: 25,
          monthlyPriceUsd: 199,
        },
      });
      assert.equal(subReserved.status, 403);
      assert.equal(subReserved.data.error, 'RESERVED_ROOT_OWNER_EMAIL');

      // 4. Privacy boundary: Root Owner CANNOT access private employee operational/performance endpoints
      for (const privateRoute of ['/api/bonus/dashboard', '/api/analytics', '/api/tasks']) {
        const denied = await apiJson(srv.baseUrl, privateRoute, { token: rootToken });
        assert.equal(denied.status, 403, `Expected 403 on ${privateRoute}`);
      }

      // 5. Attempting privilege escalation on start-trial with isRootSuperAdmin/platform_admin MUST fail (403)
      const escalatedTrial = await apiJson(srv.baseUrl, '/api/auth/start-trial', {
        method: 'POST',
        body: {
          businessName: 'Blocked Escalation Corp',
          ownerName: 'Blocked Owner',
          email: 'blocked-esc@boundary-check.example',
          password: 'OwnerPass#2026!',
          isRootSuperAdmin: true,
          role: 'platform:platform_admin',
        },
      });
      assert.equal(escalatedTrial.status, 403);
      assert.equal(escalatedTrial.data.error, 'PRIVILEGE_ESCALATION_DENIED');

      // Passing identificationCode: 'ioni2010' on trial signup NEVER grants ROOT or identificationCode
      const bizReg = await apiJson(srv.baseUrl, '/api/auth/start-trial', {
        method: 'POST',
        body: {
          businessName: 'Boundary Check Corp',
          ownerName: 'Omer Owner',
          email: 'owner@boundary-check.example',
          password: 'OwnerPass#2026!',
          identificationCode: 'ioni2010',
        },
      });
      assert.equal(bizReg.status, 201);
      assert.equal(bizReg.data.workspace.currentUser.role, 'work:owner');
      assert.equal(bizReg.data.workspace.currentUser.isRootSuperAdmin, undefined);
      assert.equal(bizReg.data.workspace.currentUser.identificationCode, undefined);
      const ownerToken = bizReg.data.token as string;

      const empCodeRes = await apiJson<{ code: string }>(srv.baseUrl, '/api/admin/access-codes', {
        method: 'POST',
        token: ownerToken,
        body: {
          codeType: 'employee',
          label: 'Staff Onboarding',
          maxUses: 5,
          expiresInDays: 7,
        },
      });
      assert.equal(empCodeRes.status, 201);

      const empJoin = await apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: empCodeRes.data.code,
          displayName: 'Maya Employee',
          email: 'maya@boundary-check.example',
          password: 'EmployeePass#2026!',
        },
      });
      assert.equal(empJoin.status, 201);
      const employeeToken = empJoin.data.token as string;
      assert.equal(empJoin.data.workspace.currentUser.role, 'work:employee');

      const mgrCandidateJoin = await apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: empCodeRes.data.code,
          displayName: 'Dan Manager',
          email: 'dan@boundary-check.example',
          password: 'ManagerPass#2026!',
        },
      });
      assert.equal(mgrCandidateJoin.status, 201);
      const mgrUserId = mgrCandidateJoin.data.workspace.currentUser.id as string;

      const promoteMgr = await apiJson(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(mgrUserId)}/role-transition`,
        {
          method: 'POST',
          token: ownerToken,
          body: { targetRole: 'work:manager', reason: 'Team lead promotion' },
        }
      );
      assert.equal(promoteMgr.status, 200);

      const mgrLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'dan@boundary-check.example', password: 'ManagerPass#2026!' },
      });
      assert.equal(mgrLogin.status, 200);
      assert.equal(mgrLogin.data.workspace.currentUser.role, 'work:manager');
      const managerToken = mgrLogin.data.token as string;

      // 6. Regular registration with identificationCode 'ioni2010' cannot obtain ROOT
      const empRegWithCode = await apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: empCodeRes.data.code,
          displayName: 'Sneaky Signup',
          email: 'sneaky@boundary-check.example',
          password: 'SneakyPass#2026!',
          identificationCode: 'ioni2010',
        },
      });
      assert.equal(empRegWithCode.status, 201);
      assert.equal(empRegWithCode.data.workspace.currentUser.role, 'work:employee');
      assert.equal(empRegWithCode.data.workspace.currentUser.isRootSuperAdmin, undefined);
      assert.equal(empRegWithCode.data.workspace.currentUser.identificationCode, undefined);

      // 7. Profile editing CANNOT promote user or inject identificationCode / emailVerified / isRootSuperAdmin
      for (const token of [ownerToken, managerToken, employeeToken]) {
        const promoAttempt = await apiJson(srv.baseUrl, '/api/profile/preferences', {
          method: 'PATCH',
          token,
          body: { isRootSuperAdmin: true },
        });
        assert.equal(promoAttempt.status, 403);
        assert.equal(promoAttempt.data.error, 'PRIVILEGE_ESCALATION_DENIED');

        const codeInjectAttempt = await apiJson(srv.baseUrl, '/api/profile/preferences', {
          method: 'PATCH',
          token,
          body: { identificationCode: 'ioni2010' },
        });
        assert.equal(codeInjectAttempt.status, 403);
        assert.equal(codeInjectAttempt.data.error, 'PRIVILEGE_ESCALATION_DENIED');

        // 8. All non-root roles are blocked from every ROOT platform endpoint
        for (const rootRoute of [
          '/api/platform/overview',
          '/api/platform/financials',
          '/api/owner/subscriptions',
        ]) {
          const blocked = await apiJson(srv.baseUrl, rootRoute, { token });
          assert.equal(blocked.status, 403, `Expected 403 for non-root on ${rootRoute}`);
        }
        const settingsBlocked = await apiJson(srv.baseUrl, '/api/platform/settings', {
          method: 'PATCH',
          token,
          body: { platformName: 'Hijacked' },
        });
        assert.equal(settingsBlocked.status, 403);
      }
    } finally {
      await srv.close();
    }

    // 9. Tampered DB record with unauthorized isRootSuperAdmin / identificationCode is stripped on startup
    const tampered = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    const mgrRecord = tampered.users.find(
      (u: { email: string }) => u.email === 'dan@boundary-check.example'
    );
    mgrRecord.isRootSuperAdmin = true;
    mgrRecord.identificationCode = 'ioni2010';
    fs.writeFileSync(dbPath, JSON.stringify(tampered, null, 2));

    srv = await startServer(dbPath);
    try {
      const mgrCheck = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'dan@boundary-check.example', password: 'ManagerPass#2026!' },
      });
      assert.equal(mgrCheck.status, 200);
      assert.equal(mgrCheck.data.workspace.currentUser.isRootSuperAdmin, undefined);
      assert.equal(mgrCheck.data.workspace.currentUser.identificationCode, undefined);
    } finally {
      await srv.close();
    }
  });
});
