import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';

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
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    dbPath,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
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
): Promise<{ status: number; data: T }> {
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
  return { status: res.status, data };
}

describe('Enterprise SaaS Onboarding, Access Codes, Role Transitions & Granular Permissions', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const tempFiles: string[] = [];

  const createTempDbPath = (name: string) => {
    const p = path.join(
      os.tmpdir(),
      `focus-onb-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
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

  it('1 & 2 & 3: enforces Business Owner paid guard, zero-charge Free Trial lifecycle & expiry, and server-side login auto-routing', async () => {
    const dbPath = createTempDbPath('owner-trial-login');
    const srv = await startTestServer(dbPath);
    try {
      // Bootstrap Root Super Admin first
      const bootRes = await apiJson<{
        token: string;
        workspace: { currentUser: { id: string; role: string } };
      }>(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          displayName: 'Platform Root',
          email: 'root@focusrewards.com',
          password: 'RootStrongPassword#2026!',
          organizationName: 'FOCUS Platform HQ',
        },
      });
      assert.equal(bootRes.status, 201);
      const rootToken = bootRes.data.token;

      // 1a. Paid Business Owner registration rejects missing payment confirmation
      const unpaidOwner = await apiJson<{ error: string }>(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'Apex Financial LLC',
          ownerName: 'Jordan Apex',
          email: 'owner@apexfin.com',
          password: 'StrongPassword#2026!',
          planTier: 'growth',
          billingCycle: 'monthly',
          seatLimit: 100,
          paymentConfirmed: false,
        },
      });
      assert.equal(unpaidOwner.status, 400);
      assert.equal(unpaidOwner.data.error, 'PAYMENT_CONFIRMATION_REQUIRED');

      // 1b. Paid Business Owner registration rejects privilege escalation
      const escalatedOwner = await apiJson<{ error: string }>(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'Apex Financial LLC',
          ownerName: 'Jordan Apex',
          email: 'owner@apexfin.com',
          password: 'StrongPassword#2026!',
          paymentConfirmed: true,
          role: 'platform:platform_admin',
        },
      });
      assert.equal(escalatedOwner.status, 403);
      assert.equal(escalatedOwner.data.error, 'PRIVILEGE_ESCALATION_DENIED');

      // 1c. Paid Business Owner succeeds and provisions isolated work:owner workspace
      const paidOwner = await apiJson<{
        token: string;
        workspace: {
          currentUser: { id: string; role: string; organizationId: string };
          organization: { id: string; subscriptionStatus: string; domain: string };
          subscriptionSummary: { isTrial: boolean; status: string };
        };
      }>(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'Apex Financial LLC',
          ownerName: 'Jordan Apex',
          email: 'owner@apexfin.com',
          password: 'StrongPassword#2026!',
          planTier: 'growth',
          billingCycle: 'monthly',
          seatLimit: 100,
          paymentConfirmed: true,
        },
      });
      assert.equal(paidOwner.status, 201);
      assert.equal(paidOwner.data.workspace.currentUser.role, 'work:owner');
      assert.equal(paidOwner.data.workspace.organization.domain, 'work');
      assert.equal(paidOwner.data.workspace.organization.subscriptionStatus, 'active');
      assert.equal(paidOwner.data.workspace.subscriptionSummary.isTrial, false);

      // 2a. Free Trial creates trialing org with $0 due and zero payment records
      const trialOwner = await apiJson<{
        token: string;
        workspace: {
          currentUser: { id: string; role: string; organizationId: string };
          organization: { id: string; subscriptionStatus: string; domain: string };
          subscriptionSummary: { isTrial: boolean; status: string; daysRemaining: number };
        };
      }>(srv.baseUrl, '/api/auth/start-trial', {
        method: 'POST',
        body: {
          businessName: 'Nova Cloud Studio',
          ownerName: 'Maya Nova',
          email: 'maya@novacloud.io',
          password: 'TrialPassword#2026!',
        },
      });
      assert.equal(trialOwner.status, 201);
      assert.equal(trialOwner.data.workspace.currentUser.role, 'work:owner');
      assert.equal(trialOwner.data.workspace.organization.subscriptionStatus, 'trialing');
      assert.equal(trialOwner.data.workspace.subscriptionSummary.isTrial, true);
      assert.ok(trialOwner.data.workspace.subscriptionSummary.daysRemaining >= 13);

      const trialOrgId = trialOwner.data.workspace.organization.id;
      assert.notEqual(trialOrgId, paidOwner.data.workspace.organization.id);

      const dbBeforeExpiry = JSON.parse(fs.readFileSync(dbPath, 'utf8')) as {
        subscriptions: Array<{ organizationId: string; isTrial?: boolean; trialEndsAt?: string; endDate: string; status: string }>;
        subscriptionPayments: Array<{ organizationId: string }>;
      };
      const trialSubPayments = dbBeforeExpiry.subscriptionPayments.filter(
        (p) => p.organizationId === trialOrgId
      );
      assert.equal(trialSubPayments.length, 0, 'Free Trial must create zero billing charges');

      // 2b. Simulate trial end & verify runSubscriptionExpirationChecks marks expired with zero auto-charge
      const pastIso = new Date(Date.now() - 86_400_000).toISOString();
      for (const sub of dbBeforeExpiry.subscriptions) {
        if (sub.organizationId === trialOrgId) {
          sub.trialEndsAt = pastIso;
          sub.endDate = pastIso;
        }
      }
      fs.writeFileSync(dbPath, JSON.stringify(dbBeforeExpiry, null, 2), 'utf8');

      // Restart server to reload modified DB cleanly and run expiration check as platform admin
      await srv.close();
      const srv2 = await startTestServer(dbPath);
      try {
        const expRes = await apiJson<{ ok?: boolean }>(
          srv2.baseUrl,
          '/api/owner/subscriptions/check-expirations',
          {
            method: 'POST',
            token: rootToken,
            body: {},
          }
        );
        assert.equal(expRes.status, 200);

        const dbAfterExpiry = JSON.parse(fs.readFileSync(dbPath, 'utf8')) as {
          subscriptions: Array<{ organizationId: string; status: string }>;
          subscriptionPayments: Array<{ organizationId: string }>;
        };
        const updatedTrialSub = dbAfterExpiry.subscriptions.find(
          (s) => s.organizationId === trialOrgId
        );
        assert.equal(updatedTrialSub?.status, 'expired');
        assert.equal(
          dbAfterExpiry.subscriptionPayments.filter((p) => p.organizationId === trialOrgId).length,
          0,
          'Trial expiration must NEVER auto-charge'
        );

        // 3. Login auto-routes strictly from verified DB role, ignoring spoofed role field
        const loginRes = await apiJson<{
          workspace: {
            currentUser: { role: string; email: string; effectivePermissions: string[] };
          };
        }>(srv2.baseUrl, '/api/auth/login', {
          method: 'POST',
          body: {
            email: 'owner@apexfin.com',
            password: 'StrongPassword#2026!',
            role: 'platform:platform_admin', // Spoofed attempt
          },
        });
        assert.equal(loginRes.status, 200);
        assert.equal(loginRes.data.workspace.currentUser.role, 'work:owner');
        assert.ok(Array.isArray(loginRes.data.workspace.currentUser.effectivePermissions));
        assert.ok(loginRes.data.workspace.currentUser.effectivePermissions.includes('org:manage_billing'));
      } finally {
        await srv2.close();
      }
    } finally {
      await srv.close().catch(() => {});
    }
  });

  it('4 & 5: enforces Platform Business Onboarding Invites (BIZ-) with step-up, revoke, regenerate, and Org MGR-/EMP- Access Codes with team binding, maxUses & isolation', async () => {
    const dbPath = createTempDbPath('invites-and-codes');
    const srv = await startTestServer(dbPath);
    try {
      const rootPassword = 'RootPlatformPassword#2026!';
      const bootRes = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          displayName: 'Platform Root',
          email: 'root@focusrewards.com',
          password: rootPassword,
          organizationName: 'FOCUS Global',
        },
      });
      assert.equal(bootRes.status, 201);
      const rootToken = bootRes.data.token;

      // Platform-created organization administrators receive an auditable 100-FocusCoin opening grant.
      const provisionedOrg = await apiJson<{
        invitation: { token: string; userId: string };
        createdOrganizationId: string;
      }>(srv.baseUrl, '/api/owner/subscriptions', {
        method: 'POST',
        token: rootToken,
        body: {
          organizationName: 'Ledger Audit Workspace',
          domain: 'work',
          adminName: 'Ledger Audit Admin',
          adminEmail: 'ledger.admin@audit-workspace.io',
          planName: 'FOCUS Rewards Enterprise',
          planTier: 'enterprise',
          billingCycle: 'monthly',
          monthlyPriceUsd: 0,
          seatLimit: 25,
          status: 'active',
          paymentStatus: 'paid',
        },
      });
      assert.equal(provisionedOrg.status, 201);
      assert.ok(provisionedOrg.data.invitation.token);

      const provisionedAdmin = await apiJson<{
        workspace: {
          currentUser: { id: string; coinsBalance: number };
          myLedger: Array<{ userId: string; entryType: string; source: string; amount: number; actorId: string }>;
        };
      }>(srv.baseUrl, '/api/auth/invitations/accept', {
        method: 'POST',
        body: {
          token: provisionedOrg.data.invitation.token,
          password: 'LedgerAdminPassword#2026!',
        },
      });
      assert.equal(provisionedAdmin.status, 200);
      const provisionedWelcome = provisionedAdmin.data.workspace.myLedger.filter((entry) => entry.source === 'welcome_bonus');
      assert.equal(provisionedWelcome.length, 1);
      assert.equal(provisionedWelcome[0].userId, provisionedAdmin.data.workspace.currentUser.id);
      assert.equal(provisionedWelcome[0].entryType, 'credit');
      assert.equal(provisionedWelcome[0].amount, 100);
      assert.equal(provisionedWelcome[0].amount, provisionedAdmin.data.workspace.currentUser.coinsBalance);
      const rootIdentity = await apiJson<{ currentUser: { id: string } }>(srv.baseUrl, '/api/workspace', { token: rootToken });
      assert.equal(provisionedWelcome[0].actorId, rootIdentity.data.currentUser.id);

      // Step-up is required before generating BIZ- invite
      const noStepUp = await apiJson<{ error: string }>(srv.baseUrl, '/api/platform/business-invitations', {
        method: 'POST',
        token: rootToken,
        body: { intendedCompanyName: 'Helios BioTech', planTier: 'enterprise', seatLimit: 350 },
      });
      assert.equal(noStepUp.status, 403);
      assert.equal(noStepUp.data.error, 'STEP_UP_REQUIRED');

      const stepUp = await apiJson(srv.baseUrl, '/api/platform/verify-step-up', {
        method: 'POST',
        token: rootToken,
        body: { password: rootPassword },
      });
      assert.equal(stepUp.status, 200);

      // Generate BIZ- invite
      const bizCreate = await apiJson<{
        invite: { id: string; status: string };
        code: string;
        token: string;
      }>(srv.baseUrl, '/api/platform/business-invitations', {
        method: 'POST',
        token: rootToken,
        body: {
          intendedCompanyName: 'Helios BioTech',
          planTier: 'enterprise',
          seatLimit: 250,
          maxUses: 2,
          expiresInDays: 10,
        },
      });
      assert.equal(bizCreate.status, 201);
      assert.ok(bizCreate.data.code.startsWith('BIZ-'));
      const firstBizCode = bizCreate.data.code;
      const bizInviteId = bizCreate.data.invite.id;

      // Public preview succeeds
      const previewBiz = await apiJson<{ valid: boolean; intendedCompanyName?: string; planTier?: string }>(
        srv.baseUrl,
        `/api/auth/business-invitations/preview?code=${encodeURIComponent(firstBizCode)}`
      );
      assert.equal(previewBiz.status, 200);
      assert.equal(previewBiz.data.valid, true);
      assert.equal(previewBiz.data.intendedCompanyName, 'Helios BioTech');

      // Escalation via business invite is rejected
      const badBizRedeem = await apiJson<{ error: string }>(
        srv.baseUrl,
        '/api/auth/register-with-business-invite',
        {
          method: 'POST',
          body: {
            codeOrToken: firstBizCode,
            businessName: 'Helios BioTech',
            ownerName: 'Elena Helios',
            email: 'elena@helios.io',
            password: 'HeliosPassword#2026!',
            role: 'platform:platform_admin',
          },
        }
      );
      assert.equal(badBizRedeem.status, 403);

      // Redeem business invite cleanly as work:owner
      const okBizRedeem = await apiJson<{
        token: string;
        workspace: {
          currentUser: { role: string; organizationId: string };
          organization: { id: string; name: string };
        };
      }>(srv.baseUrl, '/api/auth/register-with-business-invite', {
        method: 'POST',
        body: {
          codeOrToken: firstBizCode,
          ownerName: 'Elena Helios',
          email: 'elena@helios.io',
          password: 'HeliosPassword#2026!',
          startTrial: true,
        },
      });
      assert.equal(okBizRedeem.status, 201);
      assert.equal(okBizRedeem.data.workspace.currentUser.role, 'work:owner');
      const heliosToken = okBizRedeem.data.token;
      const heliosOrgId = okBizRedeem.data.workspace.organization.id;

      // Organization-bound Business Owner invitations must ledger their welcome grant.
      const boundInvite = await apiJson<{ code: string }>(
        srv.baseUrl,
        '/api/platform/business-invitations',
        {
          method: 'POST',
          token: rootToken,
          body: {
            organizationId: heliosOrgId,
            intendedEmail: 'second.owner@helios.io',
            maxUses: 1,
            expiresInDays: 7,
          },
        }
      );
      assert.equal(boundInvite.status, 201);
      const boundOwner = await apiJson<{
        token: string;
        workspace: {
          currentUser: { id: string; coinsBalance: number };
          myLedger: Array<{ userId: string; entryType: string; source: string; amount: number; actorId: string }>;
        };
      }>(srv.baseUrl, '/api/auth/register-with-business-invite', {
        method: 'POST',
        body: {
          codeOrToken: boundInvite.data.code,
          ownerName: 'Second Owner',
          email: 'second.owner@helios.io',
          password: 'SecondOwnerPassword#2026!',
        },
      });
      assert.equal(boundOwner.status, 201);
      const boundOwnerWelcome = boundOwner.data.workspace.myLedger.filter((entry) => entry.source === 'welcome_bonus');
      assert.equal(boundOwnerWelcome.length, 1);
      assert.equal(boundOwnerWelcome[0].userId, boundOwner.data.workspace.currentUser.id);
      assert.equal(boundOwnerWelcome[0].entryType, 'credit');
      assert.equal(boundOwnerWelcome[0].amount, boundOwner.data.workspace.currentUser.coinsBalance);
      const rootWorkspace = await apiJson<{ currentUser: { id: string } }>(srv.baseUrl, '/api/workspace', { token: rootToken });
      assert.equal(boundOwnerWelcome[0].actorId, rootWorkspace.data.currentUser.id);

      // Invitation-created employee welcome grants must also be represented in the personal ledger.
      const invitedEmployee = await apiJson<{
        invitation: { token: string; userId: string };
      }>(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: heliosToken,
        body: {
          displayName: 'Invited Ledger Employee',
          email: 'invited.ledger@helios.io',
          role: 'work:employee',
        },
      });
      assert.equal(invitedEmployee.status, 201);
      assert.ok(invitedEmployee.data.invitation.token);

      const acceptedEmployee = await apiJson<{
        token: string;
        workspace: {
          currentUser: { id: string; coinsBalance: number };
          myLedger: Array<{
            userId: string;
            entryType: string;
            source: string;
            amount: number;
            actorId: string;
          }>;
        };
      }>(srv.baseUrl, '/api/auth/invitations/accept', {
        method: 'POST',
        body: {
          token: invitedEmployee.data.invitation.token,
          password: 'InvitedPassword#2026!',
        },
      });
      assert.equal(acceptedEmployee.status, 200);
      const invitationWelcomeEntries = acceptedEmployee.data.workspace.myLedger.filter(
        (entry) => entry.source === 'welcome_bonus'
      );
      assert.equal(invitationWelcomeEntries.length, 1);
      assert.equal(invitationWelcomeEntries[0].userId, acceptedEmployee.data.workspace.currentUser.id);
      assert.equal(invitationWelcomeEntries[0].entryType, 'credit');
      assert.equal(
        invitationWelcomeEntries[0].amount,
        acceptedEmployee.data.workspace.currentUser.coinsBalance
      );
      assert.equal(invitationWelcomeEntries[0].actorId, (await apiJson<{ currentUser: { id: string } }>(
        srv.baseUrl,
        '/api/workspace',
        { token: heliosToken }
      )).data.currentUser.id);

      // Regenerate BIZ- invite invalidates first code and issues a new active invite + code
      const regenBiz = await apiJson<{ invite: { id: string }; code: string }>(
        srv.baseUrl,
        `/api/platform/business-invitations/${encodeURIComponent(bizInviteId)}/regenerate`,
        { method: 'POST', token: rootToken, body: {} }
      );
      assert.equal(regenBiz.status, 200);
      assert.notEqual(regenBiz.data.code, firstBizCode);

      const oldCodeRetry = await apiJson(
        srv.baseUrl,
        '/api/auth/register-with-business-invite',
        {
          method: 'POST',
          body: {
            codeOrToken: firstBizCode,
            businessName: 'Rogue Co',
            ownerName: 'Rogue',
            email: 'rogue@co.io',
            password: 'StrongPassword#2026!',
            startTrial: true,
          },
        }
      );
      assert.equal(oldCodeRetry.status, 410);

      // Revoke regenerated BIZ- invite blocks further redemptions
      const revokeBiz = await apiJson(
        srv.baseUrl,
        `/api/platform/business-invitations/${encodeURIComponent(regenBiz.data.invite.id)}/revoke`,
        { method: 'POST', token: rootToken, body: {} }
      );
      assert.equal(revokeBiz.status, 200);

      const revokedBizUse = await apiJson<{ error: string }>(
        srv.baseUrl,
        '/api/auth/register-with-business-invite',
        {
          method: 'POST',
          body: {
            codeOrToken: regenBiz.data.code,
            businessName: 'Blocked Co',
            ownerName: 'Blocked',
            email: 'blocked@co.io',
            password: 'StrongPassword#2026!',
            startTrial: true,
          },
        }
      );
      assert.equal(revokedBizUse.status, 410);

      // 5. Create team & Org MGR- / EMP- access codes inside Helios BioTech
      const teamRes = await apiJson<{ structures: Array<{ id: string; name: string }> }>(
        srv.baseUrl,
        '/api/teacher/structures',
        {
          method: 'POST',
          token: heliosToken,
          body: { name: 'R&D Core', structureType: 'department' },
        }
      );
      assert.equal(teamRes.status, 201);
      const rdTeam = teamRes.data.structures.find((s) => s.name === 'R&D Core');
      assert.ok(rdTeam);

      const mgrCodeRes = await apiJson<{ code: string; accessCode: { id: string } }>(
        srv.baseUrl,
        '/api/admin/access-codes',
        {
          method: 'POST',
          token: heliosToken,
          body: {
            codeType: 'manager',
            label: 'R&D Lead Onboarding',
            structureId: rdTeam.id,
            maxUses: 1,
            expiresInDays: 7,
          },
        }
      );
      assert.equal(mgrCodeRes.status, 201);
      assert.ok(mgrCodeRes.data.code.startsWith('MGR-'));

      const empCodeRes = await apiJson<{ code: string; accessCode: { id: string } }>(
        srv.baseUrl,
        '/api/admin/access-codes',
        {
          method: 'POST',
          token: heliosToken,
          body: {
            codeType: 'employee',
            label: 'R&D Engineers',
            structureId: rdTeam.id,
            maxUses: 5,
            expiresInDays: 7,
          },
        }
      );
      assert.equal(empCodeRes.status, 201);
      assert.ok(empCodeRes.data.code.startsWith('EMP-'));

      // Join via MGR- code -> auto assigns work:manager + R&D Core team
      const mgrJoin = await apiJson<{
        token: string;
        workspace: { currentUser: { role: string; structureId?: string; organizationId: string } };
      }>(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: mgrCodeRes.data.code,
          displayName: 'Liam Lead',
          email: 'liam@helios.io',
          password: 'ManagerPassword#2026!',
        },
      });
      assert.equal(mgrJoin.status, 201);
      assert.equal(mgrJoin.data.workspace.currentUser.role, 'work:manager');
      assert.equal(mgrJoin.data.workspace.currentUser.structureId, rdTeam.id);
      assert.equal(mgrJoin.data.workspace.currentUser.organizationId, heliosOrgId);

      // maxUses=1 exhausted -> second signup with MGR code fails
      const mgrExhausted = await apiJson<{ error: string }>(
        srv.baseUrl,
        '/api/auth/register-with-access-code',
        {
          method: 'POST',
          body: {
            code: mgrCodeRes.data.code,
            displayName: 'Second Manager',
            email: 'second.mgr@helios.io',
            password: 'ManagerPassword#2026!',
          },
        }
      );
      assert.equal(mgrExhausted.status, 410);

      // Join via EMP- code -> auto assigns work:employee
      const empJoin = await apiJson<{
        workspace: { currentUser: { role: string; structureId?: string } };
      }>(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: empCodeRes.data.code,
          displayName: 'Sara Engineer',
          email: 'sara@helios.io',
          password: 'EmpPassword#2026!',
        },
      });
      assert.equal(empJoin.status, 201);
      assert.equal(empJoin.data.workspace.currentUser.role, 'work:employee');
      assert.equal(empJoin.data.workspace.currentUser.structureId, rdTeam.id);

      // Revoke EMP code & ensure subsequent signup is blocked
      const revokeEmp = await apiJson(
        srv.baseUrl,
        `/api/admin/access-codes/${encodeURIComponent(empCodeRes.data.accessCode.id)}/revoke`,
        { method: 'POST', token: heliosToken, body: {} }
      );
      assert.equal(revokeEmp.status, 200);

      const revokedEmpJoin = await apiJson(
        srv.baseUrl,
        '/api/auth/register-with-access-code',
        {
          method: 'POST',
          body: {
            code: empCodeRes.data.code,
            displayName: 'Late Engineer',
            email: 'late@helios.io',
            password: 'EmpPassword#2026!',
          },
        }
      );
      assert.equal(revokedEmpJoin.status, 410);
    } finally {
      await srv.close();
    }
  });

  it('6 & 7 & 8: enforces Role Transitions with FocusCoins & session revocation, 5-Category Granular Matrix (granted & restricted), and Delegated Manager team-only boundaries', async () => {
    const dbPath = createTempDbPath('roles-permissions-delegation');
    const srv = await startTestServer(dbPath);
    try {
      const rootPassword = 'RootPlatformPassword#2026!';
      const bootRes = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          displayName: 'Platform Root',
          email: 'root@focusrewards.com',
          password: rootPassword,
          organizationName: 'FOCUS Global',
        },
      });
      assert.equal(bootRes.status, 201);
      const rootToken = bootRes.data.token;

      await apiJson(srv.baseUrl, '/api/platform/verify-step-up', {
        method: 'POST',
        token: rootToken,
        body: { password: rootPassword },
      });

      // Provision company workspace
      const ownerRes = await apiJson<{
        token: string;
        workspace: { currentUser: { id: string } };
      }>(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'Vertex Systems Inc',
          ownerName: 'Olivia Vertex',
          email: 'olivia@vertex.io',
          password: 'OwnerPassword#2026!',
          paymentConfirmed: true,
        },
      });
      assert.equal(ownerRes.status, 201);
      const ownerToken = ownerRes.data.token;

      // Create Team A and Team B
      const teamARes = await apiJson<{ structures: Array<{ id: string; name: string }> }>(
        srv.baseUrl,
        '/api/teacher/structures',
        { method: 'POST', token: ownerToken, body: { name: 'Team Alpha', structureType: 'team' } }
      );
      const teamBRes = await apiJson<{ structures: Array<{ id: string; name: string }> }>(
        srv.baseUrl,
        '/api/teacher/structures',
        { method: 'POST', token: ownerToken, body: { name: 'Team Beta', structureType: 'team' } }
      );
      const teamA = teamARes.data.structures.find((s) => s.name === 'Team Alpha')!;
      const teamB = teamBRes.data.structures.find((s) => s.name === 'Team Beta')!;

      // Issue access codes for Team A Manager, Team A Employee 1, Team A Employee 2, and Team B Employee
      const codeMgrA = await apiJson<{ code: string }>(srv.baseUrl, '/api/admin/access-codes', {
        method: 'POST',
        token: ownerToken,
        body: { codeType: 'manager', structureId: teamA.id, maxUses: 1 },
      });
      const codeEmpA = await apiJson<{ code: string }>(srv.baseUrl, '/api/admin/access-codes', {
        method: 'POST',
        token: ownerToken,
        body: { codeType: 'employee', structureId: teamA.id, maxUses: 5 },
      });
      const codeEmpB = await apiJson<{ code: string }>(srv.baseUrl, '/api/admin/access-codes', {
        method: 'POST',
        token: ownerToken,
        body: { codeType: 'employee', structureId: teamB.id, maxUses: 5 },
      });

      const mgrARes = await apiJson<{
        token: string;
        workspace: { currentUser: { id: string } };
      }>(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: codeMgrA.data.code,
          displayName: 'Marcus MgrA',
          email: 'marcus@vertex.io',
          password: 'Password#2026!',
        },
      });
      const empA1Res = await apiJson<{
        token: string;
        workspace: { currentUser: { id: string; coinsBalance: number } };
      }>(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: codeEmpA.data.code,
          displayName: 'Alice EmpA',
          email: 'alice@vertex.io',
          password: 'Password#2026!',
        },
      });
      const empA2Res = await apiJson<{
        token: string;
        workspace: { currentUser: { id: string } };
      }>(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: codeEmpA.data.code,
          displayName: 'Noah EmpA2',
          email: 'noah@vertex.io',
          password: 'Password#2026!',
        },
      });
      const empBRes = await apiJson<{
        token: string;
        workspace: { currentUser: { id: string } };
      }>(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: codeEmpB.data.code,
          displayName: 'Bella EmpB',
          email: 'bella@vertex.io',
          password: 'Password#2026!',
        },
      });

      const mgrAId = mgrARes.data.workspace.currentUser.id;
      let mgrAToken = mgrARes.data.token;
      const empA1Id = empA1Res.data.workspace.currentUser.id;
      const empA1InitialToken = empA1Res.data.token;
      const empA2Id = empA2Res.data.workspace.currentUser.id;
      const empBId = empBRes.data.workspace.currentUser.id;

      // Award Alice 75 bonus FocusCoins so we can verify preservation across transitions
      const bonusRes = await apiJson(srv.baseUrl, '/api/teacher/points', {
        method: 'POST',
        token: ownerToken,
        body: { targetUserId: empA1Id, mode: 'award', amount: 75, reason: 'Q4 excellence' },
      });
      assert.equal(bonusRes.status, 200);

      // 6a. Test allowManagerToAdminPromotion policy toggle
      await apiJson(srv.baseUrl, '/api/platform/settings', {
        method: 'PATCH',
        token: rootToken,
        body: { allowManagerToAdminPromotion: false },
      });
      const blockedAdminPromo = await apiJson<{ error: string }>(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empA1Id)}/role-transition`,
        {
          method: 'POST',
          token: ownerToken,
          body: { targetRole: 'work:admin' },
        }
      );
      assert.equal(blockedAdminPromo.status, 403);
      assert.equal(blockedAdminPromo.data.error, 'MANAGER_TO_ADMIN_DISABLED');

      await apiJson(srv.baseUrl, '/api/platform/settings', {
        method: 'PATCH',
        token: rootToken,
        body: { allowManagerToAdminPromotion: true },
      });

      // 6b. Promote Alice to work:manager -> old session immediately revoked -> re-login -> verify coins preserved
      const promoMgr = await apiJson<{
        adminUsers: Array<{ id: string; role: string; coinsBalance: number }>;
      }>(srv.baseUrl, `/api/admin/users/${encodeURIComponent(empA1Id)}/role-transition`, {
        method: 'POST',
        token: ownerToken,
        body: { targetRole: 'work:manager', reason: 'Lead appointment' },
      });
      assert.equal(promoMgr.status, 200);
      const aliceAfterPromo = promoMgr.data.adminUsers.find((u) => u.id === empA1Id)!;
      assert.equal(aliceAfterPromo.role, 'work:manager');
      assert.equal(aliceAfterPromo.coinsBalance, empA1Res.data.workspace.currentUser.coinsBalance + 75);

      const staleSessionCheck = await apiJson(srv.baseUrl, '/api/workspace', {
        token: empA1InitialToken,
      });
      assert.equal(staleSessionCheck.status, 401, 'Stale session after role transition must be revoked');

      // Promote Alice to work:admin, then demote back to work:employee
      const promoAdmin = await apiJson(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empA1Id)}/role-transition`,
        {
          method: 'POST',
          token: ownerToken,
          body: { targetRole: 'work:admin' },
        }
      );
      assert.equal(promoAdmin.status, 200);

      const demoteEmp = await apiJson<{
        adminUsers: Array<{ id: string; role: string; coinsBalance: number }>;
      }>(srv.baseUrl, `/api/admin/users/${encodeURIComponent(empA1Id)}/role-transition`, {
        method: 'POST',
        token: ownerToken,
        body: { targetRole: 'work:employee' },
      });
      assert.equal(demoteEmp.status, 200);
      const aliceDemoted = demoteEmp.data.adminUsers.find((u) => u.id === empA1Id)!;
      assert.equal(aliceDemoted.role, 'work:employee');
      assert.equal(aliceDemoted.coinsBalance, empA1Res.data.workspace.currentUser.coinsBalance + 75);

      // Re-login as Alice (now employee)
      const aliceRelogin = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'alice@vertex.io', password: 'Password#2026!' },
      });
      assert.equal(aliceRelogin.status, 200);
      const aliceToken = aliceRelogin.data.token;

      // 7. 5-Category Granular Custom Permissions: grant rewards:create to employee -> immediate API access WITHOUT re-login
      const deniedStore = await apiJson(srv.baseUrl, '/api/admin/store/items', {
        method: 'POST',
        token: aliceToken,
        body: { title: 'Gold Mug', description: 'Desk mug', category: 'Gear', coinCost: 120, stock: 5 },
      });
      assert.equal(deniedStore.status, 403);

      const grantStore = await apiJson(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empA1Id)}/permissions`,
        {
          method: 'PUT',
          token: ownerToken,
          body: { granted: ['rewards:create'], restricted: [] },
        }
      );
      assert.equal(grantStore.status, 200);

      const allowedStore = await apiJson(srv.baseUrl, '/api/admin/store/items', {
        method: 'POST',
        token: aliceToken, // Existing token works immediately
        body: { title: 'Gold Mug', description: 'Desk mug', category: 'Gear', coinCost: 120, stock: 5 },
      });
      assert.equal(allowedStore.status, 201);

      // Now restrict rewards:create alongside granted rewards:create -> restricted MUST win
      await apiJson(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empA1Id)}/permissions`,
        {
          method: 'PUT',
          token: ownerToken,
          body: { granted: ['rewards:create'], restricted: ['rewards:create'] },
        }
      );
      const restrictedStore = await apiJson(srv.baseUrl, '/api/admin/store/items', {
        method: 'POST',
        token: aliceToken,
        body: { title: 'Blocked Item', description: 'Should fail', category: 'Gear', coinCost: 50, stock: 2 },
      });
      assert.equal(restrictedStore.status, 403);

      // 8. Delegated Manager Team-Only Boundaries
      // Owner delegates Marcus (Team A Manager) and grants him 'analytics:view_org' (he does NOT have 'rewards:delete')
      const delegateMgr = await apiJson(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(mgrAId)}/permissions`,
        {
          method: 'PUT',
          token: ownerToken,
          body: {
            granted: ['analytics:view_org'],
            restricted: [],
            delegation: {
              canInviteEmployees: true,
              canGenerateEmployeeCodes: true,
              canPromoteToManager: true,
              canAssignPermissions: true,
            },
          },
        }
      );
      assert.equal(delegateMgr.status, 200);

      // Self-edit rejected
      const selfEdit = await apiJson<{ error: string }>(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(mgrAId)}/permissions`,
        {
          method: 'PUT',
          token: mgrAToken,
          body: { granted: ['org:manage_billing'] },
        }
      );
      assert.equal(selfEdit.status, 403);
      assert.equal(selfEdit.data.error, 'SELF_PERMISSION_EDIT_DENIED');

      // Delegated manager cannot promote out-of-team employee (Team B)
      const outTeamPromote = await apiJson<{ error: string }>(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empBId)}/role-transition`,
        {
          method: 'POST',
          token: mgrAToken,
          body: { targetRole: 'work:manager' },
        }
      );
      assert.equal(outTeamPromote.status, 403);
      assert.equal(outTeamPromote.data.error, 'CLASSROOM_SCOPE_DENIED');

      // Delegated manager cannot promote to Company Admin
      const promoteToAdminByMgr = await apiJson<{ error: string }>(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empA2Id)}/role-transition`,
        {
          method: 'POST',
          token: mgrAToken,
          body: { targetRole: 'work:admin' },
        }
      );
      assert.equal(promoteToAdminByMgr.status, 403);
      assert.equal(promoteToAdminByMgr.data.error, 'PRIVILEGE_ESCALATION_DENIED');

      // Delegated manager cannot grant permission they do NOT hold ('rewards:delete')
      const escalateGrant = await apiJson<{ error: string }>(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empA2Id)}/permissions`,
        {
          method: 'PUT',
          token: mgrAToken,
          body: { granted: ['rewards:delete'] },
        }
      );
      assert.equal(escalateGrant.status, 403);
      assert.equal(escalateGrant.data.error, 'PRIVILEGE_ESCALATION_DENIED');

      // Delegated manager CAN grant permission they hold ('analytics:view_org') to in-team employee A2
      const validGrant = await apiJson(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empA2Id)}/permissions`,
        {
          method: 'PUT',
          token: mgrAToken,
          body: { granted: ['analytics:view_org'], teamScopedOnly: true },
        }
      );
      assert.equal(validGrant.status, 200);

      // Delegated manager CAN promote in-team employee A2 to work:manager
      const validPromote = await apiJson(
        srv.baseUrl,
        `/api/admin/users/${encodeURIComponent(empA2Id)}/role-transition`,
        {
          method: 'POST',
          token: mgrAToken,
          body: { targetRole: 'work:manager' },
        }
      );
      assert.equal(validPromote.status, 200);
    } finally {
      await srv.close();
    }
  });

  it('9: preserves pre-existing legacy school records non-destructively across server initialization', async () => {
    const dbPath = createTempDbPath('legacy-preservation');
    // Pre-populate legacy school organization & users before booting createFocusApp
    const seedDb = {
      schemaVersion: 3,
      organizations: [
        {
          id: 'org_legacy_school',
          name: 'Legacy Academy',
          domain: 'school',
          ageGroupTier: 'high_school',
          currency: 'USD',
          timezone: 'UTC',
          subscriptionPlan: 'Growth',
          subscriptionStatus: 'active',
          seatLimit: 100,
          monthlyPriceEstimate: 449,
          pointsConfig: {
            pointsPerMinute: 1,
            dailyGoalBonus: 25,
            welcomeBonus: 50,
            requireReasonOnDeduct: true,
          },
          securityConfig: { allowSelfRegistration: true, singleActiveSessionOnly: true },
          createdAt: '2025-01-01T00:00:00.000Z',
        },
      ],
      structures: [],
      users: [
        {
          id: 'usr_legacy_student',
          organizationId: 'org_legacy_school',
          email: 'student@legacy.edu',
          displayName: 'Legacy Student',
          role: 'school:student',
          status: 'active',
          coinsBalance: 420,
          xpTotal: 900,
          level: 3,
          streakDays: 7,
          longestStreakDays: 10,
          lastFocusedDate: '2025-02-01',
          preferences: {
            language: 'en',
            dailyGoalMinutes: 60,
            weeklyGoalMinutes: 300,
            focusDurationMinutes: 25,
            shortBreakMinutes: 5,
            longBreakMinutes: 15,
            soundEffectsEnabled: true,
          },
          createdAt: '2025-01-01T00:00:00.000Z',
        },
      ],
      sessions: [],
      authSessions: [],
      invitations: [],
      subscriptions: [],
      subscriptionPayments: [],
      tasks: [],
      goals: [],
      rewardItems: [],
      redemptions: [],
      ledger: [],
      notifications: [],
      challenges: [],
      auditLogs: [],
    };
    fs.writeFileSync(dbPath, JSON.stringify(seedDb, null, 2), 'utf8');

    const srv = await startTestServer(dbPath);
    try {
      const bootInfo = await apiJson<{ publicBootstrap?: unknown; trialEnabled?: boolean }>(
        srv.baseUrl,
        '/api/bootstrap/public'
      );
      assert.equal(bootInfo.status, 200);

      const persisted = JSON.parse(fs.readFileSync(dbPath, 'utf8')) as {
        organizations: Array<{ id: string; domain: string }>;
        users: Array<{ id: string; role: string; coinsBalance: number }>;
      };
      const legacyOrg = persisted.organizations.find((o) => o.id === 'org_legacy_school');
      const legacyStudent = persisted.users.find((u) => u.id === 'usr_legacy_student');
      assert.ok(legacyOrg, 'Legacy school organization must remain preserved');
      assert.equal(legacyOrg.domain, 'school');
      assert.ok(legacyStudent, 'Legacy student record must remain preserved');
      assert.equal(legacyStudent.coinsBalance, 420);
    } finally {
      await srv.close();
    }
  });
});
