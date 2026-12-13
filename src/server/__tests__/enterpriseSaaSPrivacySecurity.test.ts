import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';

const TEST_STRONG_SECRET = 'R9#vP4kL7mZ2wC5tY8bF1jH3dG6sA0eU2nQ4xK8mV';
const OFFICIAL_ROOT_EMAIL = 'noamiosefi@gmail.com';
const ROOT_PW = 'RootOwner#Secure2026!';
const USER_PW = 'TenantUser#Secure2026!';

interface RunningServer {
  baseUrl: string;
  dbPath: string;
  close: () => Promise<void>;
}

async function startServer(dbPath: string): Promise<RunningServer> {
  const app = createFocusApp(dbPath);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    dbPath,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

async function apiJson<T = Record<string, any>>(
  baseUrl: string,
  route: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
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
  return { status: res.status, data };
}

describe('Enterprise SaaS Privacy Wall, Official Root Owner & 4-Level RBAC Security Suite (22 Tests)', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const origEnforceRoot = process.env.ENFORCE_ROOT_OWNER_EMAIL;
  const origRootEmail = process.env.ROOT_PLATFORM_OWNER_EMAIL;
  const origRootPw = process.env.ROOT_PLATFORM_OWNER_PASSWORD;

  let srv: RunningServer;
  let dbPath = '';

  // Shared test actors across the lifecycle
  let rootToken = '';
  let rootUserId = '';
  let orgAId = '';
  let orgBId = '';
  let ownerAToken = '';
  let ownerAId = '';
  let ownerBToken = '';
  let managerAToken = '';
  let managerAId = '';
  let employeeAToken = '';
  let employeeAId = '';
  let employeeBId = '';
  let teamAId = '';

  before(async () => {
    process.env.AUTH_SESSION_SECRET = TEST_STRONG_SECRET;
    process.env.NODE_ENV = 'test';
    process.env.ENABLE_DEV_PREVIEW_AUTH = 'false';
    process.env.ENFORCE_ROOT_OWNER_EMAIL = 'true';
    process.env.ROOT_PLATFORM_OWNER_EMAIL = OFFICIAL_ROOT_EMAIL;
    delete process.env.ROOT_PLATFORM_OWNER_PASSWORD;

    dbPath = path.join(
      os.tmpdir(),
      `focus-saas-privacy-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
    );
    srv = await startServer(dbPath);
  });

  after(async () => {
    if (srv) await srv.close();
    try {
      if (dbPath && fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    } catch {
      // ignore cleanup errors
    }
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;
    if (origSecret === undefined) delete process.env.AUTH_SESSION_SECRET;
    else process.env.AUTH_SESSION_SECRET = origSecret;
    if (origDevPreview === undefined) delete process.env.ENABLE_DEV_PREVIEW_AUTH;
    else process.env.ENABLE_DEV_PREVIEW_AUTH = origDevPreview;
    if (origEnforceRoot === undefined) delete process.env.ENFORCE_ROOT_OWNER_EMAIL;
    else process.env.ENFORCE_ROOT_OWNER_EMAIL = origEnforceRoot;
    if (origRootEmail === undefined) delete process.env.ROOT_PLATFORM_OWNER_EMAIL;
    else process.env.ROOT_PLATFORM_OWNER_EMAIL = origRootEmail;
    if (origRootPw === undefined) delete process.env.ROOT_PLATFORM_OWNER_PASSWORD;
    else process.env.ROOT_PLATFORM_OWNER_PASSWORD = origRootPw;
  });

  it('01. Official Root Platform Owner (noamiosefi@gmail.com) enforced on bootstrap & reserved against public takeover', async () => {
    // Unauthorized email must be rejected when attempting first-run bootstrap
    const unauthorizedBootstrap = await apiJson(srv.baseUrl, '/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        organizationName: 'Impostor Governance',
        displayName: 'Impostor Root',
        email: 'impostor@evil.com',
        password: ROOT_PW,
      },
    });
    assert.equal(unauthorizedBootstrap.status, 403);
    assert.equal(unauthorizedBootstrap.data.error, 'UNAUTHORIZED_ROOT_OWNER_EMAIL');

    // Official Root Platform Owner succeeds
    const rootBoot = await apiJson(srv.baseUrl, '/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        organizationName: 'FOCUS Rewards Governance',
        displayName: 'Noam Iosefi',
        email: OFFICIAL_ROOT_EMAIL,
        password: ROOT_PW,
      },
    });
    assert.equal(rootBoot.status, 201);
    assert.equal(rootBoot.data.workspace.currentUser.email, OFFICIAL_ROOT_EMAIL);
    assert.equal(rootBoot.data.workspace.currentUser.role, 'platform:platform_admin');
    assert.equal(rootBoot.data.workspace.currentUser.isRootSuperAdmin, true);
    rootToken = rootBoot.data.token;
    rootUserId = rootBoot.data.workspace.currentUser.id;

    // Verify step-up so Root can run sensitive commercial operations
    const stepUp = await apiJson(srv.baseUrl, '/api/platform/verify-step-up', {
      method: 'POST',
      token: rootToken,
      body: { password: ROOT_PW },
    });
    assert.equal(stepUp.status, 200);
    assert.equal(stepUp.data.verified, true);

    // Public registration cannot claim reserved Root email
    const reserveCheck = await apiJson(srv.baseUrl, '/api/auth/register-business', {
      method: 'POST',
      body: {
        businessName: 'Hijack Corp',
        ownerName: 'Attacker',
        email: OFFICIAL_ROOT_EMAIL,
        password: USER_PW,
        paymentConfirmed: true,
      },
    });
    assert.equal(reserveCheck.status, 403);
    assert.equal(reserveCheck.data.error, 'RESERVED_ROOT_OWNER_EMAIL');

    // Root cannot be suspended or revoked even via platform API
    const selfSuspend = await apiJson(
      srv.baseUrl,
      `/api/platform/super-admins/${encodeURIComponent(rootUserId)}`,
      {
        method: 'PATCH',
        token: rootToken,
        body: { action: 'suspend' },
      }
    );
    assert.equal(selfSuspend.status, 403);
  });

  it('02. Root provisions Org A & Org B commercially with zero simulated revenue and org-bound BIZ- codes', async () => {
    // Before any payments, financials must report $0 revenue and $0 MRR
    const initialFin = await apiJson(srv.baseUrl, '/api/platform/financials', {
      token: rootToken,
    });
    assert.equal(initialFin.status, 200);
    assert.equal(initialFin.data.summary.totalRevenueUsd, 0);
    assert.equal(initialFin.data.summary.mrrUsd, 0);
    assert.equal(initialFin.data.paymentGatewayConnected, false);

    // Provision Org A (paid, initial payment recorded) + org-bound BIZ- invite
    const createA = await apiJson(srv.baseUrl, '/api/platform/organizations', {
      method: 'POST',
      token: rootToken,
      body: {
        name: 'Alpha FinTech Ltd',
        contactEmail: 'owner-a@alpha.io',
        planTier: 'growth',
        monthlyPriceUsd: 490,
        seatLimit: 50,
        startTrial: false,
        recordInitialPayment: true,
        generateOwnerInvite: true,
        intendedOwnerEmail: 'owner-a@alpha.io',
      },
    });
    assert.equal(createA.status, 201);
    orgAId = createA.data.organization.id;
    const bizCodeA = createA.data.businessOwnerInvite.code;
    assert.ok(bizCodeA.startsWith('BIZ-'));
    assert.equal(createA.data.businessOwnerInvite.invite.targetOrganizationId, orgAId);

    // Provision Org B (trial — must NOT inflate MRR) + org-bound BIZ- invite
    const createB = await apiJson(srv.baseUrl, '/api/platform/organizations', {
      method: 'POST',
      token: rootToken,
      body: {
        name: 'Beta Biotech Inc',
        contactEmail: 'owner-b@beta.io',
        planTier: 'enterprise',
        monthlyPriceUsd: 1290,
        seatLimit: 100,
        startTrial: true,
        generateOwnerInvite: true,
        intendedOwnerEmail: 'owner-b@beta.io',
      },
    });
    assert.equal(createB.status, 201);
    orgBId = createB.data.organization.id;
    const bizCodeB = createB.data.businessOwnerInvite.code;

    // Test #6a: BIZ- code rejects client attempting to escalate to Platform Owner
    const tamperedRoleRedeem = await apiJson(srv.baseUrl, '/api/auth/register-with-business-invite', {
      method: 'POST',
      body: {
        codeOrToken: bizCodeA,
        ownerName: 'Alice Owner',
        email: 'owner-a@alpha.io',
        password: USER_PW,
        role: 'platform:platform_admin',
      },
    });
    assert.equal(tamperedRoleRedeem.status, 403);
    assert.equal(tamperedRoleRedeem.data.error, 'PRIVILEGE_ESCALATION_DENIED');

    // Test #6b: BIZ- code strictly binds to targetOrganizationId and rejects mismatched organizationId
    const tamperedOrgRedeem = await apiJson(srv.baseUrl, '/api/auth/register-with-business-invite', {
      method: 'POST',
      body: {
        codeOrToken: bizCodeA,
        organizationId: orgBId,
        ownerName: 'Alice Owner',
        email: 'owner-a@alpha.io',
        password: USER_PW,
      },
    });
    assert.equal(tamperedOrgRedeem.status, 403);
    assert.equal(tamperedOrgRedeem.data.error, 'ORG_BINDING_MISMATCH');

    // Legitimate redemption of BIZ- code A binds strictly to Org A as work:owner
    const redeemA = await apiJson(srv.baseUrl, '/api/auth/register-with-business-invite', {
      method: 'POST',
      body: {
        codeOrToken: bizCodeA,
        ownerName: 'Alice Owner',
        email: 'owner-a@alpha.io',
        password: USER_PW,
      },
    });
    assert.equal(redeemA.status, 201);
    assert.equal(redeemA.data.workspace.currentUser.role, 'work:owner');
    assert.equal(redeemA.data.workspace.currentUser.organizationId, orgAId);
    ownerAToken = redeemA.data.token;
    ownerAId = redeemA.data.workspace.currentUser.id;

    // Redeem BIZ- code B -> Owner B bound strictly to Org B
    const redeemB = await apiJson(srv.baseUrl, '/api/auth/register-with-business-invite', {
      method: 'POST',
      body: {
        codeOrToken: bizCodeB,
        ownerName: 'Bob Owner',
        email: 'owner-b@beta.io',
        password: USER_PW,
      },
    });
    assert.equal(redeemB.status, 201);
    assert.equal(redeemB.data.workspace.currentUser.role, 'work:owner');
    assert.equal(redeemB.data.workspace.currentUser.organizationId, orgBId);
    ownerBToken = redeemB.data.token;

    // Verify Global Financials reflects ONLY Org A's real $490 payment and excludes Org B's trial from MRR
    const finAfter = await apiJson(srv.baseUrl, '/api/platform/financials', {
      token: rootToken,
    });
    assert.equal(finAfter.status, 200);
    assert.equal(finAfter.data.summary.totalRevenueUsd, 490);
    assert.equal(finAfter.data.summary.mrrUsd, 490);
    assert.equal(finAfter.data.summary.arrUsd, 490 * 12);
    assert.equal(finAfter.data.summary.payingOrganizationsCount, 1);
  });

  it('03. Business Owner A provisions Team, Manager A (MGR-), Employee A (EMP-) & Owner B provisions Employee B', async () => {
    // Create Team A inside Org A
    const teamRes = await apiJson(srv.baseUrl, '/api/teacher/structures', {
      method: 'POST',
      token: ownerAToken,
      body: { name: 'Engineering Core', structureType: 'team' },
    });
    assert.equal(teamRes.status, 201);
    teamAId = teamRes.data.structures.find((s: any) => s.name === 'Engineering Core').id;

    // Create MGR- code scoped to Team A
    const mgrCodeRes = await apiJson(srv.baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: ownerAToken,
      body: {
        codeType: 'manager',
        label: 'Team A Manager',
        structureId: teamAId,
        maxUses: 1,
        expiresInDays: 7,
      },
    });
    assert.equal(mgrCodeRes.status, 201);
    const mgrCode = mgrCodeRes.data.code;
    assert.ok(mgrCode.startsWith('MGR-'));

    const mgrJoin = await apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
      method: 'POST',
      body: {
        code: mgrCode,
        displayName: 'Maya Manager',
        email: 'manager-a@alpha.io',
        password: USER_PW,
      },
    });
    assert.equal(mgrJoin.status, 201);
    assert.equal(mgrJoin.data.workspace.currentUser.role, 'work:manager');
    assert.equal(mgrJoin.data.workspace.currentUser.organizationId, orgAId);
    managerAToken = mgrJoin.data.token;
    managerAId = mgrJoin.data.workspace.currentUser.id;

    // Create EMP- code inside Org A
    const empCodeRes = await apiJson(srv.baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: ownerAToken,
      body: {
        codeType: 'employee',
        label: 'Team A Employees',
        structureId: teamAId,
        maxUses: 5,
        expiresInDays: 7,
      },
    });
    assert.equal(empCodeRes.status, 201);
    const empCodeA = empCodeRes.data.code;
    assert.ok(empCodeA.startsWith('EMP-'));

    // Test #7a: EMP- code rejects client attempting to escalate role to Business Owner
    const empTamperedJoin = await apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
      method: 'POST',
      body: {
        code: empCodeA,
        displayName: 'Eli Employee',
        email: 'emp-a@alpha.io',
        password: USER_PW,
        role: 'work:owner',
        organizationId: orgBId,
      },
    });
    assert.equal(empTamperedJoin.status, 403);

    // Test #7b: Legitimate EMP- code binds strictly to Org A as work:employee
    const empJoinA = await apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
      method: 'POST',
      body: {
        code: empCodeA,
        displayName: 'Eli Employee',
        email: 'emp-a@alpha.io',
        password: USER_PW,
      },
    });
    assert.equal(empJoinA.status, 201);
    assert.equal(empJoinA.data.workspace.currentUser.role, 'work:employee');
    assert.equal(empJoinA.data.workspace.currentUser.organizationId, orgAId);
    employeeAToken = empJoinA.data.token;
    employeeAId = empJoinA.data.workspace.currentUser.id;

    // Employee A starts & completes a focus session to create real internal operational data
    const startFocus = await apiJson(srv.baseUrl, '/api/focus/start', {
      method: 'POST',
      token: employeeAToken,
      body: {
        durationSeconds: 1500,
        structureId: teamAId,
        sessionMode: 'standard',
      },
    });
    assert.equal(startFocus.status, 201);

    // Owner B creates Employee B in Org B
    const empCodeB = await apiJson(srv.baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: ownerBToken,
      body: { codeType: 'employee', label: 'Org B Staff', maxUses: 2, expiresInDays: 7 },
    });
    assert.equal(empCodeB.status, 201);
    const empJoinB = await apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
      method: 'POST',
      body: {
        code: empCodeB.data.code,
        displayName: 'Ben Staff',
        email: 'emp-b@beta.io',
        password: USER_PW,
      },
    });
    assert.equal(empJoinB.status, 201);
    employeeBId = empJoinB.data.workspace.currentUser.id;
  });

  it('04. Unauthorized access to Platform Owner Dashboard, Subscriptions & Global Financials rejected (Tests #2, #4, #5, #11, #12)', async () => {
    const nonRootTokens = [
      { label: 'Business Owner A', token: ownerAToken },
      { label: 'Business Manager A', token: managerAToken },
      { label: 'Employee A', token: employeeAToken },
    ];

    for (const actor of nonRootTokens) {
      const overviewRes = await apiJson(srv.baseUrl, '/api/platform/overview', {
        token: actor.token,
      });
      assert.equal(overviewRes.status, 403, `${actor.label} blocked from /api/platform/overview`);

      const finRes = await apiJson(srv.baseUrl, '/api/platform/financials', {
        token: actor.token,
      });
      assert.equal(finRes.status, 403, `${actor.label} blocked from /api/platform/financials`);

      const subsRes = await apiJson(srv.baseUrl, '/api/owner/subscriptions', {
        token: actor.token,
      });
      assert.equal(subsRes.status, 403, `${actor.label} blocked from /api/owner/subscriptions`);

      const subMutRes = await apiJson(
        srv.baseUrl,
        `/api/owner/subscriptions/${encodeURIComponent(orgAId)}/action`,
        {
          method: 'POST',
          token: actor.token,
          body: { action: 'suspend' },
        }
      );
      assert.equal(subMutRes.status, 403, `${actor.label} blocked from subscription mutation`);

      const settingsRes = await apiJson(srv.baseUrl, '/api/platform/settings', {
        method: 'PATCH',
        token: actor.token,
        body: { platformName: 'Hacked' },
      });
      assert.equal(settingsRes.status, 403, `${actor.label} blocked from platform settings`);

      const bizInviteCreate = await apiJson(srv.baseUrl, '/api/platform/business-invitations', {
        method: 'POST',
        token: actor.token,
        body: { organizationId: orgAId },
      });
      assert.equal(
        bizInviteCreate.status,
        403,
        `${actor.label} blocked from creating BIZ- invites`
      );
    }

    // Employee blocked from org management endpoints (#5 & #15)
    const empCreateUser = await apiJson(srv.baseUrl, '/api/admin/users', {
      method: 'POST',
      token: employeeAToken,
      body: { displayName: 'Ghost', email: 'ghost@alpha.io', role: 'work:employee' },
    });
    assert.equal(empCreateUser.status, 403);

    const empCreateCode = await apiJson(srv.baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: employeeAToken,
      body: { codeType: 'employee', label: 'Rogue' },
    });
    assert.equal(empCreateCode.status, 403);

    const empOrgPatch = await apiJson(srv.baseUrl, '/api/admin/organization', {
      method: 'PATCH',
      token: employeeAToken,
      body: { name: 'Hacked Alpha' },
    });
    assert.equal(empOrgPatch.status, 403);
  });

  it('05. Cross-organization isolation & cross-tenant API rejection (Tests #3 & #10)', async () => {
    // Owner A cannot read Org B workspace, analytics, or tasks
    const wsCross = await apiJson(
      srv.baseUrl,
      `/api/workspace?orgId=${encodeURIComponent(orgBId)}`,
      { token: ownerAToken }
    );
    assert.equal(wsCross.status, 403);

    const analyticsCross = await apiJson(
      srv.baseUrl,
      `/api/analytics?orgId=${encodeURIComponent(orgBId)}`,
      { token: ownerAToken }
    );
    assert.equal(analyticsCross.status, 403);

    const exportCross = await apiJson(
      srv.baseUrl,
      `/api/admin/export?format=json&orgId=${encodeURIComponent(orgBId)}`,
      { token: ownerAToken }
    );
    assert.equal(exportCross.status, 403);

    // Owner A cannot modify Employee B from Org B
    const patchCrossUser = await apiJson(
      srv.baseUrl,
      `/api/admin/users/${encodeURIComponent(employeeBId)}`,
      {
        method: 'PATCH',
        token: ownerAToken,
        body: { status: 'suspended' },
      }
    );
    assert.equal(patchCrossUser.status, 403);
  });

  it('06. Expired and revoked invitation codes rejected (Tests #8 & #9)', async () => {
    // Create & immediately revoke a BIZ- code
    const bizRevokeTarget = await apiJson(srv.baseUrl, '/api/platform/business-invitations', {
      method: 'POST',
      token: rootToken,
      body: { organizationId: orgAId, maxUses: 1, expiresInDays: 7 },
    });
    assert.equal(bizRevokeTarget.status, 201);
    const revokedBizCode = bizRevokeTarget.data.code;
    const revokedBizId = bizRevokeTarget.data.invite.id;

    const doRevokeBiz = await apiJson(
      srv.baseUrl,
      `/api/platform/business-invitations/${encodeURIComponent(revokedBizId)}/revoke`,
      { method: 'POST', token: rootToken, body: {} }
    );
    assert.equal(doRevokeBiz.status, 200);

    const redeemRevokedBiz = await apiJson(srv.baseUrl, '/api/auth/register-with-business-invite', {
      method: 'POST',
      body: {
        codeOrToken: revokedBizCode,
        ownerName: 'Late Owner',
        email: 'late@alpha.io',
        password: USER_PW,
      },
    });
    assert.ok(redeemRevokedBiz.status === 410 || redeemRevokedBiz.status === 400);

    // Create & immediately revoke an EMP- code
    const empRevokeTarget = await apiJson(srv.baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: ownerAToken,
      body: { codeType: 'employee', label: 'Revoke Test', maxUses: 2, expiresInDays: 7 },
    });
    assert.equal(empRevokeTarget.status, 201);
    const revokedEmpCode = empRevokeTarget.data.code;
    const revokedEmpId = empRevokeTarget.data.accessCode.id;

    const doRevokeEmp = await apiJson(
      srv.baseUrl,
      `/api/admin/access-codes/${encodeURIComponent(revokedEmpId)}/revoke`,
      { method: 'POST', token: ownerAToken, body: {} }
    );
    assert.equal(doRevokeEmp.status, 200);

    const redeemRevokedEmp = await apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
      method: 'POST',
      body: {
        code: revokedEmpCode,
        displayName: 'Revoked Joiner',
        email: 'revoked-emp@alpha.io',
        password: USER_PW,
      },
    });
    assert.ok(redeemRevokedEmp.status === 410 || redeemRevokedEmp.status === 400);

    // Create an EMP- code and expire it in the persisted DB store, then verify server rejects it
    const expCodeRes = await apiJson(srv.baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: ownerAToken,
      body: { codeType: 'employee', label: 'Expiry Test', maxUses: 1, expiresInDays: 1 },
    });
    assert.equal(expCodeRes.status, 201);
    const expiredEmpCode = expCodeRes.data.code;
    const expiredEmpId = expCodeRes.data.accessCode.id;

    // Backdate expiresAt in DB and restart server instance on same DB file to test true expiration enforcement
    const raw = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    const targetCode = raw.orgAccessCodes.find((c: any) => c.id === expiredEmpId);
    assert.ok(targetCode);
    targetCode.expiresAt = new Date(Date.now() - 60_000).toISOString();
    fs.writeFileSync(dbPath, JSON.stringify(raw, null, 2));

    await srv.close();
    srv = await startServer(dbPath);

    const redeemExpiredEmp = await apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
      method: 'POST',
      body: {
        code: expiredEmpCode,
        displayName: 'Expired Joiner',
        email: 'expired-emp@alpha.io',
        password: USER_PW,
      },
    });
    assert.ok(redeemExpiredEmp.status === 410 || redeemExpiredEmp.status === 400);
  });

  it('07. Users cannot change their own roles & unauthenticated/forged direct API calls rejected (Tests #13 & #14)', async () => {
    // Re-login after server restart? Sessions are persisted in DB, so tokens remain valid!
    // Owner A attempting to change own role -> 403
    const selfRolePatch = await apiJson(
      srv.baseUrl,
      `/api/admin/users/${encodeURIComponent(ownerAId)}`,
      {
        method: 'PATCH',
        token: ownerAToken,
        body: { role: 'platform:platform_admin' },
      }
    );
    assert.equal(selfRolePatch.status, 403);

    // Manager A attempting to promote self -> 403
    const mgrSelfRole = await apiJson(
      srv.baseUrl,
      `/api/admin/users/${encodeURIComponent(managerAId)}/role-transition`,
      {
        method: 'POST',
        token: managerAToken,
        body: { targetRole: 'work:admin' },
      }
    );
    assert.equal(mgrSelfRole.status, 403);

    // Unauthenticated & forged token calls -> 401
    const unauthFin = await apiJson(srv.baseUrl, '/api/platform/financials');
    assert.equal(unauthFin.status, 401);

    const forgedTokenRes = await apiJson(srv.baseUrl, '/api/platform/overview', {
      token: 'forged.invalid.jwt.token',
    });
    assert.equal(forgedTokenRes.status, 401);
  });

  it('08. PLATFORM OWNER PRIVACY WALL: Root CANNOT access employee analytics, focus history, GPS, or internal org ops (Tests #16, #17, #18, #19)', async () => {
    // #16: Platform Owner cannot access employee performance graphs (/api/analytics)
    const rootAnalytics = await apiJson(
      srv.baseUrl,
      `/api/analytics?orgId=${encodeURIComponent(orgAId)}`,
      { token: rootToken }
    );
    assert.equal(rootAnalytics.status, 403);
    assert.equal(rootAnalytics.data.error, 'PLATFORM_PRIVACY_BOUNDARY_DENIED');

    // #17: Platform Owner cannot enter customer org workspace to view focus session histories
    const rootCustomerWs = await apiJson(
      srv.baseUrl,
      `/api/workspace?orgId=${encodeURIComponent(orgAId)}`,
      { token: rootToken }
    );
    assert.equal(rootCustomerWs.status, 403);
    assert.equal(rootCustomerWs.data.error, 'PLATFORM_PRIVACY_BOUNDARY_DENIED');

    // #18: Platform Owner cannot view GPS locations / monitoring
    const rootGps = await apiJson(
      srv.baseUrl,
      `/api/school/monitoring?orgId=${encodeURIComponent(orgAId)}`,
      { token: rootToken }
    );
    assert.equal(rootGps.status, 403);
    assert.equal(rootGps.data.error, 'PLATFORM_PRIVACY_BOUNDARY_DENIED');

    // #19: Platform Owner cannot browse internal org exports, tasks, org access codes, or create org employees
    const rootExport = await apiJson(
      srv.baseUrl,
      `/api/admin/export?format=json&orgId=${encodeURIComponent(orgAId)}`,
      { token: rootToken }
    );
    assert.equal(rootExport.status, 403);

    const rootTasks = await apiJson(srv.baseUrl, '/api/tasks', { token: rootToken });
    assert.equal(rootTasks.status, 403);
    assert.equal(rootTasks.data.error, 'PLATFORM_PRIVACY_BOUNDARY_DENIED');

    const rootOrgCodes = await apiJson(srv.baseUrl, '/api/admin/access-codes', {
      token: rootToken,
    });
    assert.equal(rootOrgCodes.status, 403);
    assert.equal(rootOrgCodes.data.error, 'PLATFORM_PRIVACY_BOUNDARY_DENIED');

    const rootAdminCreateUser = await apiJson(srv.baseUrl, '/api/admin/users', {
      method: 'POST',
      token: rootToken,
      body: {
        displayName: 'Spy',
        email: 'spy@alpha.io',
        role: 'work:employee',
        targetOrgId: orgAId,
      },
    });
    assert.equal(rootAdminCreateUser.status, 403);
    assert.equal(rootAdminCreateUser.data.error, 'PLATFORM_PRIVACY_BOUNDARY_DENIED');
  });

  it('09. Business Owner CAN access own analytics & Business Manager CAN access ONLY authorized team-scoped data (Tests #20 & #21)', async () => {
    // #20: Business Owner A accesses own org analytics
    const ownerAnalytics = await apiJson(srv.baseUrl, '/api/analytics', {
      token: ownerAToken,
    });
    assert.equal(ownerAnalytics.status, 200);
    assert.ok(ownerAnalytics.data.kpis);

    // #21: Business Manager A accesses own team-scoped analytics (200) but cannot access Org B (403)
    const mgrAnalytics = await apiJson(srv.baseUrl, '/api/analytics', {
      token: managerAToken,
    });
    assert.equal(mgrAnalytics.status, 200);
    assert.ok(mgrAnalytics.data.kpis);

    const mgrCrossOrg = await apiJson(
      srv.baseUrl,
      `/api/analytics?orgId=${encodeURIComponent(orgBId)}`,
      { token: managerAToken }
    );
    assert.equal(mgrCrossOrg.status, 403);
  });

  it('10. Platform Owner responses expose ONLY commercial & aggregate data — zero employee PII/GPS/sessions leak (Test #22)', async () => {
    // Root own /api/workspace must have zero operational arrays
    const rootOwnWs = await apiJson(srv.baseUrl, '/api/workspace', { token: rootToken });
    assert.equal(rootOwnWs.status, 200);
    assert.deepEqual(rootOwnWs.data.adminUsers, []);
    assert.deepEqual(rootOwnWs.data.mySessions, []);
    assert.deepEqual(rootOwnWs.data.tasks, []);
    assert.deepEqual(rootOwnWs.data.teacherRoster, []);
    assert.equal(rootOwnWs.data.orgAnalytics, null);
    assert.equal(rootOwnWs.data.advancedAnalytics, null);

    // /api/platform/overview must NOT include regular employees (emp-a@alpha.io, emp-b@beta.io) or focus minutes
    const overview = await apiJson(srv.baseUrl, '/api/platform/overview', { token: rootToken });
    assert.equal(overview.status, 200);
    assert.equal(overview.data.metrics.totalFocusMinutes, 0);
    assert.equal(overview.data.auditChain.valid, true);
    assert.ok(
      overview.data.recentSecurityEvents.some(
        (ev: any) => ev.action === 'SECURITY_PLATFORM_PRIVACY_DENIED'
      ),
      'Privacy boundary denials must be recorded in audit logs'
    );

    const overviewSerialized = JSON.stringify(overview.data);
    assert.equal(
      overviewSerialized.includes('emp-a@alpha.io'),
      false,
      'Employee A email must never appear in Platform Overview'
    );
    assert.equal(
      overviewSerialized.includes('emp-b@beta.io'),
      false,
      'Employee B email must never appear in Platform Overview'
    );
    assert.equal(
      overviewSerialized.includes('latitude'),
      false,
      'GPS coordinates must never appear in Platform Overview'
    );

    // /api/platform/business-owners returns ONLY Business Owners (not regular employees)
    const ownersList = await apiJson(srv.baseUrl, '/api/platform/business-owners', {
      token: rootToken,
    });
    assert.equal(ownersList.status, 200);
    assert.equal(ownersList.data.businessOwners.length, 2);
    assert.ok(
      ownersList.data.businessOwners.every(
        (b: any) => b.user.email === 'owner-a@alpha.io' || b.user.email === 'owner-b@beta.io'
      )
    );

    // /api/platform/financials returns accurate real-payment metrics and zero employee operational data
    const fin = await apiJson(srv.baseUrl, '/api/platform/financials', { token: rootToken });
    assert.equal(fin.status, 200);
    const finSerialized = JSON.stringify(fin.data);
    assert.equal(finSerialized.includes('emp-a@alpha.io'), false);
    assert.equal(finSerialized.includes('focusSessions'), false);
    assert.equal(fin.data.summary.totalRevenueUsd, 490);
    assert.equal(fin.data.summary.mrrUsd, 490);
  });
});
