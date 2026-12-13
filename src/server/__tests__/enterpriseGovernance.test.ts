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

describe('Enterprise Multi-Tenant Architecture & Platform Governance', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const tempFiles: string[] = [];

  const createTempDbPath = (name: string) => {
    const p = path.join(
      os.tmpdir(),
      `focus-ent-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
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

  it('enforces Root Super Admin protection, step-up verification, secondary Super Admin governance, Org RBAC, seat limits, invitation revocation, subdomain/branding, work schedule, and tamper-evident audit hash chain', async () => {
    const dbPath = createTempDbPath('full-governance');
    let srv = await startTestServer(dbPath);
    try {
      // 1. Bootstrap Root Super Admin
      const rootPassword = 'RootPlatformPassword#2026!';
      const bootRes = await apiJson<{
        token: string;
        workspace: {
          currentUser: { id: string; role: string; isRootSuperAdmin?: boolean };
        };
      }>(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          displayName: 'Root Owner',
          email: 'root@focusrewards.com',
          password: rootPassword,
          organizationName: 'FOCUS Global HQ',
        },
      });
      assert.equal(bootRes.status, 201);
      assert.equal(bootRes.data.workspace.currentUser.role, 'platform:platform_admin');
      assert.equal(bootRes.data.workspace.currentUser.isRootSuperAdmin, true);
      const rootId = bootRes.data.workspace.currentUser.id;
      const rootToken = bootRes.data.token;

      // 2. Sensitive platform actions require step-up verification first
      const unverifiedInvite = await apiJson(srv.baseUrl, '/api/platform/super-admins', {
        method: 'POST',
        token: rootToken,
        body: { displayName: 'Second SA', email: 'second.sa@focusrewards.com' },
      });
      assert.equal(unverifiedInvite.status, 403);
      assert.equal(unverifiedInvite.data.error, 'STEP_UP_REQUIRED');

      const badStepUp = await apiJson(srv.baseUrl, '/api/platform/verify-step-up', {
        method: 'POST',
        token: rootToken,
        body: { password: 'WrongPassword123!' },
      });
      assert.equal(badStepUp.status, 401);
      assert.equal(badStepUp.data.error, 'STEP_UP_INVALID_PASSWORD');

      const okStepUp = await apiJson<{ verified: boolean; stepUpVerifiedUntil: string }>(
        srv.baseUrl,
        '/api/platform/verify-step-up',
        {
          method: 'POST',
          token: rootToken,
          body: { password: rootPassword },
        }
      );
      assert.equal(okStepUp.status, 200);
      assert.equal(okStepUp.data.verified, true);
      assert.ok(Date.parse(okStepUp.data.stepUpVerifiedUntil) > Date.now());

      // 3. Root Super Admin invites a secondary Super Admin
      const inviteSa = await apiJson<{
        invitation: { userId: string; token: string; email: string };
      }>(srv.baseUrl, '/api/platform/super-admins', {
        method: 'POST',
        token: rootToken,
        body: { displayName: 'Deputy Admin', email: 'deputy@focusrewards.com' },
      });
      assert.equal(inviteSa.status, 201);
      const deputyId = inviteSa.data.invitation.userId;

      const deputyPassword = 'DeputyStrongPassword#2026!';
      const acceptSa = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: { token: inviteSa.data.invitation.token, password: deputyPassword },
        }
      );
      assert.equal(acceptSa.status, 200);
      const deputyToken = acceptSa.data.token;

      // Deputy cannot create new Super Admins or modify global settings (ROOT_SUPER_ADMIN_ONLY)
      await apiJson(srv.baseUrl, '/api/platform/verify-step-up', {
        method: 'POST',
        token: deputyToken,
        body: { password: deputyPassword },
      });
      const deputyCreateSa = await apiJson(srv.baseUrl, '/api/platform/super-admins', {
        method: 'POST',
        token: deputyToken,
        body: { displayName: 'Rogue SA', email: 'rogue@focusrewards.com' },
      });
      assert.equal(deputyCreateSa.status, 403);
      assert.equal(deputyCreateSa.data.error, 'ROOT_SUPER_ADMIN_ONLY');

      const deputySettings = await apiJson(srv.baseUrl, '/api/platform/settings', {
        method: 'PATCH',
        token: deputyToken,
        body: { platformName: 'Hijacked Platform' },
      });
      assert.equal(deputySettings.status, 403);
      assert.equal(deputySettings.data.error, 'ROOT_SUPER_ADMIN_ONLY');

      // Deputy cannot suspend/revoke Root Super Admin (ROOT_SUPER_ADMIN_PROTECTED)
      const deputyAttackRoot = await apiJson(
        srv.baseUrl,
        `/api/platform/super-admins/${encodeURIComponent(rootId)}`,
        {
          method: 'PATCH',
          token: deputyToken,
          body: { action: 'suspend', reason: 'Attempted takeover' },
        }
      );
      assert.equal(deputyAttackRoot.status, 403);
      assert.equal(deputyAttackRoot.data.error, 'ROOT_SUPER_ADMIN_PROTECTED');

      // Root cannot even suspend themselves
      const rootSelfSuspend = await apiJson(
        srv.baseUrl,
        `/api/platform/super-admins/${encodeURIComponent(rootId)}`,
        {
          method: 'PATCH',
          token: rootToken,
          body: { action: 'revoke' },
        }
      );
      assert.equal(rootSelfSuspend.status, 403);
      assert.equal(rootSelfSuspend.data.error, 'ROOT_SUPER_ADMIN_PROTECTED');

      // Root updates global settings & plan pricing, then suspends and revokes deputy
      const updateSettings = await apiJson<{
        platformSettings: { platformName: string; defaultSeatLimit: number };
      }>(srv.baseUrl, '/api/platform/settings', {
        method: 'PATCH',
        token: rootToken,
        body: { platformName: 'FOCUS Enterprise Cloud', defaultSeatLimit: 80 },
      });
      assert.equal(updateSettings.status, 200);
      assert.equal(updateSettings.data.platformSettings.platformName, 'FOCUS Enterprise Cloud');

      const updatePlan = await apiJson<{
        platformPlans: Array<{ tier: string; monthlyPriceUsd: number }>;
      }>(srv.baseUrl, '/api/platform/plans', {
        method: 'PUT',
        token: rootToken,
        body: {
          tier: 'growth',
          name: 'FOCUS Growth Custom',
          monthlyPriceUsd: 520,
          includedSeats: 100,
          perExtraSeatUsd: 6,
          active: true,
        },
      });
      assert.equal(updatePlan.status, 200);
      const updatedGrowth = updatePlan.data.platformPlans.find((p) => p.tier === 'growth');
      assert.equal(updatedGrowth?.monthlyPriceUsd, 520);

      const suspendDeputy = await apiJson(
        srv.baseUrl,
        `/api/platform/super-admins/${encodeURIComponent(deputyId)}`,
        {
          method: 'PATCH',
          token: rootToken,
          body: { action: 'suspend', reason: 'Security rotation' },
        }
      );
      assert.equal(suspendDeputy.status, 200);

      const deputyAfterSuspend = await apiJson(srv.baseUrl, '/api/platform/overview', {
        token: deputyToken,
      });
      assert.equal(deputyAfterSuspend.status, 401);

      // 4. Create two Organizations (Org A with seatLimit = 3, Org B with customSubdomain)
      const createOrgA = await apiJson<{
        createdOrganizationId: string;
        invitation?: { userId: string; token: string };
      }>(srv.baseUrl, '/api/owner/subscriptions', {
        method: 'POST',
        token: rootToken,
        body: {
          organizationName: 'Alpha FinTech',
          domain: 'work',
          adminName: 'Alpha Owner',
          adminEmail: 'owner@alphafintech.com',
          planName: 'FOCUS WORK Starter',
          planTier: 'starter',
          billingCycle: 'monthly',
          monthlyPriceUsd: 199,
          seatLimit: 3,
          customSubdomain: 'alpha-fintech',
          logoUrl: 'https://cdn.example.com/alpha-logo.png',
        },
      });
      assert.equal(createOrgA.status, 201);
      const orgAId = createOrgA.data.createdOrganizationId;

      const acceptAlphaOwner = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: {
            token: createOrgA.data.invitation!.token,
            password: 'AlphaOwnerPassword#123!',
          },
        }
      );
      assert.equal(acceptAlphaOwner.status, 200);
      const alphaOwnerToken = acceptAlphaOwner.data.token;

      // Public bootstrap matches custom subdomain & exposes safe logoUrl
      const subBoot = await apiJson<{
        matchedOrganizationId?: string;
        organizations: Array<{ id: string; customSubdomain?: string; logoUrl?: string }>;
      }>(srv.baseUrl, '/api/bootstrap/public?subdomain=alpha-fintech');
      assert.equal(subBoot.status, 200);
      assert.equal(subBoot.data.matchedOrganizationId, orgAId);

      // Org B cannot steal Org A's subdomain
      const createOrgB = await apiJson<{
        createdOrganizationId: string;
        invitation?: { token: string };
      }>(srv.baseUrl, '/api/owner/subscriptions', {
        method: 'POST',
        token: rootToken,
        body: {
          organizationName: 'Beta Logistics',
          domain: 'work',
          adminName: 'Beta Owner',
          adminEmail: 'owner@betalogistics.com',
          planName: 'FOCUS WORK Growth',
          planTier: 'growth',
          billingCycle: 'monthly',
          monthlyPriceUsd: 520,
          seatLimit: 10,
          customSubdomain: 'beta-logistics',
        },
      });
      assert.equal(createOrgB.status, 201);
      const acceptBetaOwner = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: {
            token: createOrgB.data.invitation!.token,
            password: 'BetaOwnerPassword#123!',
          },
        }
      );
      const betaOwnerToken = acceptBetaOwner.data.token;

      const hijackSubdomain = await apiJson(srv.baseUrl, '/api/admin/organization', {
        method: 'PATCH',
        token: betaOwnerToken,
        body: { customSubdomain: 'alpha-fintech' },
      });
      assert.equal(hijackSubdomain.status, 409);
      assert.equal(hijackSubdomain.data.error, 'SUBDOMAIN_TAKEN');

      // 5. Granular Business Admin Permissions & Billing Owner-Only rule
      // Seat 1 is Alpha Owner. Invite Seat 2: limited work:admin (no manage_settings / no view_audit)
      const inviteLimitedAdmin = await apiJson<{
        invitation: { userId: string; token: string };
      }>(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: alphaOwnerToken,
        body: {
          displayName: 'Limited Admin',
          email: 'limited@alphafintech.com',
          role: 'work:admin',
          adminPermissions: ['manage_users', 'view_analytics'],
        },
      });
      assert.equal(inviteLimitedAdmin.status, 201);
      const limitedAdminId = inviteLimitedAdmin.data.invitation.userId;

      const acceptLimited = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: {
            token: inviteLimitedAdmin.data.invitation.token,
            password: 'LimitedAdminPass#123!',
          },
        }
      );
      assert.equal(acceptLimited.status, 200);
      const limitedToken = acceptLimited.data.token;

      // Limited admin cannot access billing subscription or org settings
      const limitedBilling = await apiJson(srv.baseUrl, '/api/business/subscription', {
        token: limitedToken,
      });
      assert.equal(limitedBilling.status, 403);
      assert.equal(limitedBilling.data.error, 'BILLING_OWNER_ONLY');

      const limitedOrgUpdate = await apiJson(srv.baseUrl, '/api/admin/organization', {
        method: 'PATCH',
        token: limitedToken,
        body: { tagline: 'Unauthorized change' },
      });
      assert.equal(limitedOrgUpdate.status, 403);
      assert.equal(limitedOrgUpdate.data.error, 'PERMISSION_DENIED');

      // Seat 3: invite employee, then test SEAT_LIMIT_EXCEEDED on Seat 4
      const inviteEmp1 = await apiJson<{
        invitation: { userId: string; token: string };
      }>(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: alphaOwnerToken,
        body: {
          displayName: 'Alpha Employee',
          email: 'emp1@alphafintech.com',
          role: 'work:employee',
        },
      });
      assert.equal(inviteEmp1.status, 201);
      const emp1Accept = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: {
            token: inviteEmp1.data.invitation.token,
            password: 'AlphaEmployeePass#123!',
          },
        }
      );
      assert.equal(emp1Accept.status, 200);
      const emp1Token = emp1Accept.data.token;

      // 4th seat exceeds seatLimit = 3
      const seatOverflow = await apiJson(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: alphaOwnerToken,
        body: {
          displayName: 'Fourth Person',
          email: 'fourth@alphafintech.com',
          role: 'work:employee',
        },
      });
      assert.equal(seatOverflow.status, 403);
      assert.equal(seatOverflow.data.error, 'SEAT_LIMIT_EXCEEDED');

      // 6. Test Invitation Listing & Revocation (expand seat limit or use Org B to verify revocation cleanly)
      const betaInvite = await apiJson<{
        invitation: { userId: string; token: string };
      }>(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: betaOwnerToken,
        body: {
          displayName: 'Revoked Prospect',
          email: 'prospect@betalogistics.com',
          role: 'work:employee',
        },
      });
      assert.equal(betaInvite.status, 201);
      const prospectToken = betaInvite.data.invitation.token;

      const listInvites = await apiJson<{
        invitations: Array<{ id: string; email: string; status: string }>;
      }>(srv.baseUrl, '/api/admin/invitations', { token: betaOwnerToken });
      assert.equal(listInvites.status, 200);
      const targetInv = listInvites.data.invitations.find(
        (i) => i.email === 'prospect@betalogistics.com'
      );
      assert.ok(targetInv && targetInv.status === 'pending');

      const revokeInv = await apiJson(
        srv.baseUrl,
        `/api/admin/invitations/${encodeURIComponent(targetInv!.id)}/revoke`,
        {
          method: 'POST',
          token: betaOwnerToken,
        }
      );
      assert.equal(revokeInv.status, 200);

      const acceptRevoked = await apiJson(srv.baseUrl, '/api/auth/invitations/accept', {
        method: 'POST',
        body: { token: prospectToken, password: 'ProspectPassword#123!' },
      });
      assert.equal(acceptRevoked.status, 403);
      assert.equal(acceptRevoked.data.error, 'INVITATION_REVOKED');

      // 7. Root Super Admin revokes Org Admin access -> demotes limitedAdmin to employee & revokes their session
      const demoteOrgAdmin = await apiJson(
        srv.baseUrl,
        `/api/platform/organizations/${encodeURIComponent(orgAId)}/admins/${encodeURIComponent(limitedAdminId)}/revoke`,
        {
          method: 'POST',
          token: rootToken,
          body: { mode: 'demote_to_employee', reason: 'Privilege review' },
        }
      );
      assert.equal(demoteOrgAdmin.status, 200);

      const limitedSessionAfterDemote = await apiJson(srv.baseUrl, '/api/workspace', {
        token: limitedToken,
      });
      assert.equal(limitedSessionAfterDemote.status, 401);

      // 8. Corporate Work Schedule Hours Enforcement
      const wrongDayOfWeek = (new Date().getUTCDay() + 1) % 7;
      const setBlockedSchedule = await apiJson(srv.baseUrl, '/api/admin/organization', {
        method: 'PATCH',
        token: alphaOwnerToken,
        body: {
          timezone: 'UTC',
          workSchedule: {
            enforceSchedule: true,
            workDays: [wrongDayOfWeek],
            startTime: '09:00',
            endTime: '17:00',
          },
        },
      });
      assert.equal(setBlockedSchedule.status, 200);

      const outsideFocusStart = await apiJson(srv.baseUrl, '/api/focus/start', {
        method: 'POST',
        token: emp1Token,
        body: { targetDurationSeconds: 1500, sessionMode: 'focus' },
      });
      assert.equal(outsideFocusStart.status, 403);
      assert.equal(outsideFocusStart.data.error, 'WORK_SCHEDULE_OUTSIDE_HOURS');

      // Update schedule to include today UTC 00:00-23:59 -> focus starts cleanly
      const todayUtcDay = new Date().getUTCDay();
      const setOpenSchedule = await apiJson(srv.baseUrl, '/api/admin/organization', {
        method: 'PATCH',
        token: alphaOwnerToken,
        body: {
          timezone: 'UTC',
          workSchedule: {
            enforceSchedule: true,
            workDays: [todayUtcDay],
            startTime: '00:00',
            endTime: '23:59',
          },
        },
      });
      assert.equal(setOpenSchedule.status, 200);

      const validFocusStart = await apiJson(srv.baseUrl, '/api/focus/start', {
        method: 'POST',
        token: emp1Token,
        body: { targetDurationSeconds: 1500, sessionMode: 'focus' },
      });
      assert.equal(validFocusStart.status, 201);

      // 9. Verify tamper-evident audit hash chain is valid, then tamper DB on disk and verify detection
      const intactOverview = await apiJson<{
        auditChain: { valid: boolean; totalChecked: number; brokenAtSequence?: number };
      }>(srv.baseUrl, '/api/platform/overview', { token: rootToken });
      assert.equal(intactOverview.status, 200);
      assert.equal(intactOverview.data.auditChain.valid, true);
      assert.ok(intactOverview.data.auditChain.totalChecked >= 5);

      await srv.close();
      const rawDb = JSON.parse(fs.readFileSync(dbPath, 'utf8')) as {
        auditLogs: Array<{ summary: string; sequence?: number }>;
      };
      const sealedEntry = rawDb.auditLogs.find((l) => typeof l.sequence === 'number');
      assert.ok(sealedEntry);
      sealedEntry!.summary = 'TAMPERED_AUDIT_RECORD';
      fs.writeFileSync(dbPath, JSON.stringify(rawDb, null, 2), 'utf8');

      srv = await startTestServer(dbPath);
      const tamperedOverview = await apiJson<{
        auditChain: { valid: boolean; totalChecked: number; brokenAtSequence?: number };
      }>(srv.baseUrl, '/api/platform/overview', { token: rootToken });
      assert.equal(tamperedOverview.status, 200);
      assert.equal(tamperedOverview.data.auditChain.valid, false);
      assert.equal(tamperedOverview.data.auditChain.brokenAtSequence, sealedEntry!.sequence);
    } finally {
      await srv.close();
    }
  });
});
