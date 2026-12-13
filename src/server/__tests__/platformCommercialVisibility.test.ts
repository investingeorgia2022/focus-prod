import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';

const TEST_STRONG_SECRET = crypto.randomBytes(32).toString('hex');
const OFFICIAL_ROOT_EMAIL = 'noamiosefi@gmail.com';
const ROOT_PW = 'RootOwner#Commercial2026!';
const USER_PW = 'Employee#Commercial2026!';

interface RunningServer {
  baseUrl: string;
  dbPath: string;
  close: () => Promise<void>;
}

async function startServer(dbPath: string): Promise<RunningServer> {
  const app = createFocusApp(dbPath);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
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
  opts: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`;
  }
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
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

describe('ROOT PLATFORM OWNER Commercial Visibility, Seat Limits & Strict Privacy Wall', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const origEnforceRoot = process.env.ENFORCE_ROOT_OWNER_EMAIL;
  const origRootEmail = process.env.ROOT_PLATFORM_OWNER_EMAIL;
  const origRootPw = process.env.ROOT_PLATFORM_OWNER_PASSWORD;

  let srv: RunningServer;
  let dbPath = '';

  let rootToken = '';
  let orgActiveId = '';
  let orgTrialId = '';
  let orgSuspendedId = '';
  let orgCancelledId = '';
  let orgExpiredId = '';

  let activeOwnerToken = '';
  let emp1Token = '';
  let emp1UserId = '';
  let suspendedEmpId = '';
  let revokedInviteId = '';
  let revokedEmpUserId = '';
  let expiredInviteId = '';
  let expiredEmpUserId = '';
  let overLimitPendingToken = '';
  let overLimitPendingUserId = '';

  const LEAKED_EMPLOYEE_SECRET_NAME = 'SecretEmployeeHiddenName_991';
  const LEAKED_EMPLOYEE_SECRET_EMAIL = 'hidden-employee-991@alpha-commercial.io';
  const LEAKED_EMPLOYEE_SECRET_PHONE = '+972509919911';
  const LEAKED_FOCUS_NOTE = 'CONFIDENTIAL_Q4_MERGER_SESSION_991';

  before(async () => {
    process.env.AUTH_SESSION_SECRET = TEST_STRONG_SECRET;
    process.env.NODE_ENV = 'test';
    process.env.ENABLE_DEV_PREVIEW_AUTH = 'false';
    process.env.ENFORCE_ROOT_OWNER_EMAIL = 'true';
    process.env.ROOT_PLATFORM_OWNER_EMAIL = OFFICIAL_ROOT_EMAIL;
    delete process.env.ROOT_PLATFORM_OWNER_PASSWORD;

    dbPath = path.join(
      os.tmpdir(),
      `focus-commercial-vis-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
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
    const restore = (k: string, v: string | undefined) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    };
    restore('NODE_ENV', origNodeEnv);
    restore('AUTH_SESSION_SECRET', origSecret);
    restore('ENABLE_DEV_PREVIEW_AUTH', origDevPreview);
    restore('ENFORCE_ROOT_OWNER_EMAIL', origEnforceRoot);
    restore('ROOT_PLATFORM_OWNER_EMAIL', origRootEmail);
    restore('ROOT_PLATFORM_OWNER_PASSWORD', origRootPw);
  });

  it('01. Provisions organizations across active, trialing, suspended, cancelled, and expired states with commercial agreements', async () => {
    const boot = await apiJson(srv.baseUrl, '/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        organizationName: 'FOCUS Governance',
        displayName: 'Noam Iosefi',
        email: OFFICIAL_ROOT_EMAIL,
        password: ROOT_PW,
      },
    });
    assert.equal(boot.status, 201);
    rootToken = boot.data.token;

    const stepUp = await apiJson(srv.baseUrl, '/api/platform/verify-step-up', {
      method: 'POST',
      token: rootToken,
      body: { password: ROOT_PW },
    });
    assert.equal(stepUp.status, 200);

    // 1. Active paid org (seatLimit = 7 -> tests approaching limit at 6/7 = 85.7%)
    const createActive = await apiJson(srv.baseUrl, '/api/platform/organizations', {
      method: 'POST',
      token: rootToken,
      body: {
        name: 'Alpha Commercial Corp',
        contactEmail: 'owner@alpha-commercial.io',
        planTier: 'growth',
        monthlyPriceUsd: 490,
        seatLimit: 7,
        startTrial: false,
        recordInitialPayment: true,
        generateOwnerInvite: true,
        intendedOwnerEmail: 'owner@alpha-commercial.io',
      },
    });
    assert.equal(createActive.status, 201);
    orgActiveId = createActive.data.organization.id;
    const bizCodeActive = createActive.data.businessOwnerInvite.code;

    // Change commercial contract cycle/terms on Alpha Commercial Corp via subscription action
    const patchTerms = await apiJson(
      srv.baseUrl,
      `/api/owner/subscriptions/${encodeURIComponent(orgActiveId)}/action`,
      {
        method: 'POST',
        token: rootToken,
        body: {
          action: 'change_plan_price',
          billingCycle: 'annual',
          seatLimit: 7,
          monthlyPriceUsd: 490,
          reason: 'Signed negotiated commercial agreement',
        },
      }
    );
    assert.equal(patchTerms.status, 200);

    // Redeem Business Owner invite for Alpha Commercial Corp
    const ownerJoin = await apiJson(srv.baseUrl, '/api/auth/register-with-business-invite', {
      method: 'POST',
      body: {
        codeOrToken: bizCodeActive,
        ownerName: 'Alpha Business Owner',
        email: 'owner@alpha-commercial.io',
        password: USER_PW,
      },
    });
    assert.equal(ownerJoin.status, 201);
    activeOwnerToken = ownerJoin.data.token;

    // 2. Trialing org
    const createTrial = await apiJson(srv.baseUrl, '/api/platform/organizations', {
      method: 'POST',
      token: rootToken,
      body: {
        name: 'Beta Trial Labs',
        contactEmail: 'owner@beta-trial.io',
        planTier: 'starter',
        monthlyPriceUsd: 190,
        seatLimit: 10,
        startTrial: true,
      },
    });
    assert.equal(createTrial.status, 201);
    orgTrialId = createTrial.data.organization.id;

    // 3. Suspended org
    const createSuspended = await apiJson(srv.baseUrl, '/api/platform/organizations', {
      method: 'POST',
      token: rootToken,
      body: {
        name: 'Gamma Suspended Ltd',
        contactEmail: 'owner@gamma-susp.io',
        planTier: 'starter',
        monthlyPriceUsd: 190,
        seatLimit: 10,
        startTrial: false,
      },
    });
    assert.equal(createSuspended.status, 201);
    orgSuspendedId = createSuspended.data.organization.id;
    const suspendRes = await apiJson(
      srv.baseUrl,
      `/api/owner/subscriptions/${encodeURIComponent(orgSuspendedId)}/action`,
      {
        method: 'POST',
        token: rootToken,
        body: { action: 'suspend', reason: 'Non-payment suspension' },
      }
    );
    assert.equal(suspendRes.status, 200);

    // 4. Cancelled org
    const createCancelled = await apiJson(srv.baseUrl, '/api/platform/organizations', {
      method: 'POST',
      token: rootToken,
      body: {
        name: 'Delta Cancelled Inc',
        contactEmail: 'owner@delta-cancel.io',
        planTier: 'starter',
        monthlyPriceUsd: 190,
        seatLimit: 10,
        startTrial: false,
      },
    });
    assert.equal(createCancelled.status, 201);
    orgCancelledId = createCancelled.data.organization.id;
    const cancelRes = await apiJson(
      srv.baseUrl,
      `/api/owner/subscriptions/${encodeURIComponent(orgCancelledId)}/action`,
      {
        method: 'POST',
        token: rootToken,
        body: { action: 'cancel', reason: 'Customer churned' },
      }
    );
    assert.equal(cancelRes.status, 200);

    // 5. Expired org via end_contract commercial action
    const createExpired = await apiJson(srv.baseUrl, '/api/platform/organizations', {
      method: 'POST',
      token: rootToken,
      body: {
        name: 'Epsilon Expired Co',
        contactEmail: 'owner@epsilon-exp.io',
        planTier: 'starter',
        monthlyPriceUsd: 190,
        seatLimit: 10,
        startTrial: false,
      },
    });
    assert.equal(createExpired.status, 201);
    orgExpiredId = createExpired.data.organization.id;

    const endContractRes = await apiJson(
      srv.baseUrl,
      `/api/owner/subscriptions/${encodeURIComponent(orgExpiredId)}/action`,
      {
        method: 'POST',
        token: rootToken,
        body: { action: 'end_contract', reason: 'Contract term ended and expired' },
      }
    );
    assert.equal(endContractRes.status, 200);

    const overview = await apiJson(srv.baseUrl, '/api/platform/overview', { token: rootToken });
    assert.equal(overview.status, 200);
    const m = overview.data.metrics;
    assert.equal(m.totalOrganizations, 5);
    assert.equal(m.activeOrganizations, 1);
    assert.equal(m.trialingOrganizations, 1);
    assert.equal(m.suspendedOrganizations, 1);
    assert.equal(m.cancelledOrganizations, 1);
    assert.equal(m.expiredOrganizations, 1);
    assert.ok(m.verifiedRevenueUsd >= 490);
    assert.ok(m.verifiedMrrUsd >= 490);
    assert.ok(m.verifiedArrUsd >= 490 * 12);

    const alphaSummary = overview.data.organizations.find(
      (o: any) => o.organization.id === orgActiveId
    );
    assert.ok(alphaSummary);
    assert.equal(alphaSummary.commercialSummary.billingCycle, 'annual');
    assert.equal(alphaSummary.commercialSummary.contractPriceUsd, 490 * 12);
    assert.ok(alphaSummary.commercialSummary.totalPaidUsd >= 490);
    assert.ok(alphaSummary.contracts.length >= 1);
    assert.ok(alphaSummary.recentPayments.length >= 1);
    assert.ok(alphaSummary.recentBillingHistory.length >= 1);
  });

  it('02. Seat counting excludes suspended, revoked-invite, and expired-invite accounts; tracks real-time online count separately', async () => {
    // Currently Alpha has 1 active seat (the Business Owner), seatLimit = 5
    // Invite Employee 1 and accept
    const inv1 = await apiJson(srv.baseUrl, '/api/admin/users', {
      method: 'POST',
      token: activeOwnerToken,
      body: {
        displayName: LEAKED_EMPLOYEE_SECRET_NAME,
        email: LEAKED_EMPLOYEE_SECRET_EMAIL,
        role: 'work:employee',
      },
    });
    assert.equal(inv1.status, 201);
    const inv1Token = inv1.data.invitation.token;
    emp1UserId = inv1.data.invitation.userId;

    // Update phone on employee 1 to test privacy wall redaction later
    const updPhone = await apiJson(
      srv.baseUrl,
      `/api/admin/users/${encodeURIComponent(emp1UserId)}`,
      {
        method: 'PATCH',
        token: activeOwnerToken,
        body: { phoneNumber: LEAKED_EMPLOYEE_SECRET_PHONE },
      }
    );
    assert.equal(updPhone.status, 200);

    const accept1 = await apiJson(srv.baseUrl, '/api/auth/invitations/accept', {
      method: 'POST',
      body: { token: inv1Token, password: USER_PW },
    });
    assert.equal(accept1.status, 200);
    emp1Token = accept1.data.token;

    // Trigger real-time session activity & create focus session
    const empWs = await apiJson(srv.baseUrl, '/api/workspace', { token: emp1Token });
    assert.equal(empWs.status, 200);
    const focusStart = await apiJson(srv.baseUrl, '/api/focus/start', {
      method: 'POST',
      token: emp1Token,
      body: { targetDurationSeconds: 1500 },
    });
    assert.equal(focusStart.status, 201);

    // Create Employee 2, accept, then SUSPEND -> must NOT count toward active seats or online count
    const inv2 = await apiJson(srv.baseUrl, '/api/admin/users', {
      method: 'POST',
      token: activeOwnerToken,
      body: {
        displayName: 'Suspended Employee Hidden',
        email: 'suspended-emp@alpha-commercial.io',
        role: 'work:employee',
      },
    });
    assert.equal(inv2.status, 201);
    suspendedEmpId = inv2.data.invitation.userId;
    await apiJson(srv.baseUrl, '/api/auth/invitations/accept', {
      method: 'POST',
      body: { token: inv2.data.invitation.token, password: USER_PW },
    });
    const suspEmpRes = await apiJson(
      srv.baseUrl,
      `/api/admin/users/${encodeURIComponent(suspendedEmpId)}`,
      {
        method: 'PATCH',
        token: activeOwnerToken,
        body: { status: 'suspended' },
      }
    );
    assert.equal(suspEmpRes.status, 200);

    // Create Employee 3 invite then REVOKE it -> must NOT consume seat
    const inv3 = await apiJson(srv.baseUrl, '/api/admin/users', {
      method: 'POST',
      token: activeOwnerToken,
      body: {
        displayName: 'Revoked Invite Hidden',
        email: 'revoked-emp@alpha-commercial.io',
        role: 'work:employee',
      },
    });
    assert.equal(inv3.status, 201);
    revokedInviteId = inv3.data.invitation.invitationId;
    revokedEmpUserId = inv3.data.invitation.userId;
    const revokeRes = await apiJson(
      srv.baseUrl,
      `/api/admin/invitations/${encodeURIComponent(revokedInviteId)}/revoke`,
      { method: 'POST', token: activeOwnerToken }
    );
    assert.equal(revokeRes.status, 200);

    // Create Employee 4 invite then expire it in persisted DB & restart server -> must NOT consume seat
    const inv4 = await apiJson(srv.baseUrl, '/api/admin/users', {
      method: 'POST',
      token: activeOwnerToken,
      body: {
        displayName: 'Expired Invite Hidden',
        email: 'expired-emp@alpha-commercial.io',
        role: 'work:employee',
      },
    });
    assert.equal(inv4.status, 201);
    expiredInviteId = inv4.data.invitation.invitationId;
    expiredEmpUserId = inv4.data.invitation.userId;
    const rawAfterInv4 = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    const expInvRec = rawAfterInv4.invitations.find((i: any) => i.id === expiredInviteId);
    assert.ok(expInvRec);
    expInvRec.expiresAt = new Date(Date.now() - 3600_000).toISOString();
    fs.writeFileSync(dbPath, JSON.stringify(rawAfterInv4, null, 2));
    await srv.close();
    srv = await startServer(dbPath);

    // Create Employee 5 valid pending invite -> occupies 1 pending invite slot
    const inv5 = await apiJson(srv.baseUrl, '/api/admin/users', {
      method: 'POST',
      token: activeOwnerToken,
      body: {
        displayName: 'Pending Valid Employee',
        email: 'pending5@alpha-commercial.io',
        role: 'work:employee',
      },
    });
    assert.equal(inv5.status, 201);
    overLimitPendingToken = inv5.data.invitation.token;
    overLimitPendingUserId = inv5.data.invitation.userId;

    // Create Employee 6, 7, 8 & accept (Alpha has 5 active: Owner + Emp1 + Emp6 + Emp7 + Emp8, plus 1 pending valid = 6/7 = 85.7% approachingLimit!)
    for (const [idx, suffix] of [
      ['Six', 'emp6@alpha-commercial.io'],
      ['Seven', 'emp7@alpha-commercial.io'],
      ['Eight', 'emp8@alpha-commercial.io'],
    ] as const) {
      const invExtra = await apiJson(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: activeOwnerToken,
        body: {
          displayName: `Active Employee ${idx}`,
          email: suffix,
          role: 'work:employee',
        },
      });
      assert.equal(invExtra.status, 201);
      const accExtra = await apiJson(srv.baseUrl, '/api/auth/invitations/accept', {
        method: 'POST',
        body: { token: invExtra.data.invitation.token, password: USER_PW },
      });
      assert.equal(accExtra.status, 200);
    }

    // Check Platform Owner commercial overview
    const ov1 = await apiJson(srv.baseUrl, '/api/platform/overview', { token: rootToken });
    assert.equal(ov1.status, 200);
    const alpha1 = ov1.data.organizations.find((o: any) => o.organization.id === orgActiveId);
    assert.equal(alpha1.activeEmployeeCount, 5); // Owner + Emp1 + Emp6 + Emp7 + Emp8 (Suspended/Revoked/Expired excluded!)
    assert.equal(alpha1.pendingInvitationCount, 1); // Only pending5
    assert.equal(alpha1.occupiedSeats, 6);
    assert.equal(alpha1.seatLimit, 7);
    assert.equal(alpha1.remainingSeats, 1);
    assert.equal(alpha1.approachingLimit, true); // 6/7 = 85.7% >= 85%
    assert.equal(alpha1.overLimit, false);
    // Online employees: Owner + Emp1 + Emp6 + Emp7 + Emp8 are active & recently authenticated (5 online)
    assert.equal(alpha1.onlineEmployeeCount, 5);
    assert.equal(ov1.data.metrics.organizationsApproachingLimit, 1);

    // Emp1 logs out -> onlineEmployeeCount immediately drops by 1 WITHOUT reducing activeEmployeeCount
    const logoutEmp1 = await apiJson(srv.baseUrl, '/api/auth/logout', {
      method: 'POST',
      token: emp1Token,
    });
    assert.equal(logoutEmp1.status, 200);

    const ov2 = await apiJson(srv.baseUrl, '/api/platform/overview', { token: rootToken });
    const alpha2 = ov2.data.organizations.find((o: any) => o.organization.id === orgActiveId);
    assert.equal(alpha2.activeEmployeeCount, 5);
    assert.equal(alpha2.onlineEmployeeCount, 4);

    // Also verify subscription dashboard returns consistent seat/online/pending metrics
    const subDash = await apiJson(srv.baseUrl, '/api/owner/subscriptions', { token: rootToken });
    assert.equal(subDash.status, 200);
    const alphaSubRow = subDash.data.items.find((i: any) => i.organization.id === orgActiveId);
    assert.equal(alphaSubRow.activeUserCount, 5);
    assert.equal(alphaSubRow.onlineEmployeeCount, 4);
    assert.equal(alphaSubRow.pendingInvitationCount, 1);
    assert.equal(alphaSubRow.remainingSeats, 1);
    assert.equal(alphaSubRow.approachingLimit, true);
  });

  it('03. Seat limit downgrade triggers overLimit alert and blocks pending invite acceptance + reactivation + concurrent joins', async () => {
    // Lower seatLimit on Alpha from 7 -> 4 (currently 5 active accounts -> overLimit = true!)
    const lowerLimit = await apiJson(
      srv.baseUrl,
      `/api/owner/subscriptions/${encodeURIComponent(orgActiveId)}/action`,
      {
        method: 'POST',
        token: rootToken,
        body: { action: 'change_plan_price', seatLimit: 4, reason: 'Contract seat reduction test' },
      }
    );
    assert.equal(lowerLimit.status, 200);

    const ovOver = await apiJson(srv.baseUrl, '/api/platform/overview', { token: rootToken });
    const alphaOver = ovOver.data.organizations.find((o: any) => o.organization.id === orgActiveId);
    assert.equal(alphaOver.overLimit, true);
    assert.equal(alphaOver.remainingSeats, 0);
    assert.equal(ovOver.data.metrics.organizationsOverLimit, 1);

    // Pending invitation acceptance MUST fail with 403 SEAT_LIMIT_EXCEEDED while active >= seatLimit
    const blockedAccept = await apiJson(srv.baseUrl, '/api/auth/invitations/accept', {
      method: 'POST',
      body: { token: overLimitPendingToken, password: USER_PW },
    });
    assert.equal(blockedAccept.status, 403);
    assert.equal(blockedAccept.data.error, 'SEAT_LIMIT_EXCEEDED');

    // Reactivating suspended employee MUST also fail while at/over limit
    const blockedReactivate = await apiJson(
      srv.baseUrl,
      `/api/admin/users/${encodeURIComponent(suspendedEmpId)}`,
      {
        method: 'PATCH',
        token: activeOwnerToken,
        body: { status: 'active' },
      }
    );
    assert.equal(blockedReactivate.status, 403);
    assert.equal(blockedReactivate.data.error, 'SEAT_LIMIT_EXCEEDED');

    // Raise seatLimit to 7 (currently 5 active + 1 pending valid = 6 occupied -> only 1 remaining seat!)
    const raiseLimit = await apiJson(
      srv.baseUrl,
      `/api/owner/subscriptions/${encodeURIComponent(orgActiveId)}/action`,
      {
        method: 'POST',
        token: rootToken,
        body: {
          action: 'change_plan_price',
          seatLimit: 7,
          reason: 'Allow 1 concurrency test seat',
        },
      }
    );
    assert.equal(raiseLimit.status, 200);

    // Create multi-use employee org access code and fire concurrent signups (only 1 seat left!)
    const codeCreate = await apiJson(srv.baseUrl, '/api/admin/access-codes', {
      method: 'POST',
      token: activeOwnerToken,
      body: { codeType: 'employee', label: 'Concurrent Join Batch', maxUses: 5, expiresInDays: 7 },
    });
    assert.equal(codeCreate.status, 201);
    const accessCode = codeCreate.data.code;

    const concurrentJoins = await Promise.all([
      apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: accessCode,
          displayName: 'Concurrent Racer 1',
          email: 'racer1@alpha-commercial.io',
          password: USER_PW,
        },
      }),
      apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: accessCode,
          displayName: 'Concurrent Racer 2',
          email: 'racer2@alpha-commercial.io',
          password: USER_PW,
        },
      }),
      apiJson(srv.baseUrl, '/api/auth/register-with-access-code', {
        method: 'POST',
        body: {
          code: accessCode,
          displayName: 'Concurrent Racer 3',
          email: 'racer3@alpha-commercial.io',
          password: USER_PW,
        },
      }),
    ]);

    const succeeded = concurrentJoins.filter((r) => r.status === 201);
    const rejectedForSeatLimit = concurrentJoins.filter(
      (r) => r.status === 403 && r.data.error === 'SEAT_LIMIT_EXCEEDED'
    );
    assert.equal(succeeded.length, 1);
    assert.equal(rejectedForSeatLimit.length, 2);
  });

  it('04. Strict Privacy Wall: Platform Owner receives zero employee PII or operational data across all platform endpoints & is denied tenant endpoints', async () => {
    const [platformOverview, financials, subscriptions, businessOwners, workspace] =
      await Promise.all([
        apiJson(srv.baseUrl, '/api/platform/overview', { token: rootToken }),
        apiJson(srv.baseUrl, '/api/platform/financials', { token: rootToken }),
        apiJson(srv.baseUrl, '/api/owner/subscriptions', { token: rootToken }),
        apiJson(srv.baseUrl, '/api/platform/business-owners', { token: rootToken }),
        apiJson(srv.baseUrl, '/api/workspace', { token: rootToken }),
      ]);

    assert.equal(platformOverview.status, 200);
    assert.equal(financials.status, 200);
    assert.equal(subscriptions.status, 200);
    assert.equal(businessOwners.status, 200);
    assert.equal(workspace.status, 200);

    // Workspace for Platform Owner must not carry tenant operational arrays
    assert.equal(workspace.data.adminUsers.length, 0);
    assert.equal(workspace.data.orgLedger.length, 0);
    assert.equal(workspace.data.orgRedemptions.length, 0);
    assert.equal(workspace.data.orgAnalytics, null);
    assert.equal(workspace.data.advancedAnalytics, null);

    // Inspect serialized payloads across ALL 5 endpoints for leaked employee identities or operational text
    const serialized = JSON.stringify({
      platformOverview: platformOverview.data,
      financials: financials.data,
      subscriptions: subscriptions.data,
      businessOwners: businessOwners.data,
      workspace: workspace.data,
    });

    assert.ok(emp1UserId);
    assert.ok(suspendedEmpId);
    assert.ok(revokedEmpUserId);
    assert.ok(expiredEmpUserId);
    assert.ok(overLimitPendingUserId);

    for (const forbiddenNeedle of [
      LEAKED_EMPLOYEE_SECRET_NAME,
      LEAKED_EMPLOYEE_SECRET_EMAIL,
      LEAKED_EMPLOYEE_SECRET_PHONE,
      LEAKED_FOCUS_NOTE,
      emp1UserId,
      suspendedEmpId,
      revokedEmpUserId,
      expiredEmpUserId,
      overLimitPendingUserId,
      'pending5@alpha-commercial.io',
      'emp6@alpha-commercial.io',
      'racer1@alpha-commercial.io',
    ]) {
      assert.equal(
        serialized.includes(forbiddenNeedle),
        false,
        `Platform Owner payload leaked forbidden employee/operational identifier: ${forbiddenNeedle}`
      );
    }

    // Platform Owner MUST be blocked (403) from tenant employee/analytics endpoints
    const [deniedAnalytics, deniedAdminInvites, deniedCreateEmp] = await Promise.all([
      apiJson(srv.baseUrl, `/api/analytics?orgId=${encodeURIComponent(orgActiveId)}`, {
        token: rootToken,
      }),
      apiJson(srv.baseUrl, `/api/admin/invitations?orgId=${encodeURIComponent(orgActiveId)}`, {
        token: rootToken,
      }),
      apiJson(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: rootToken,
        body: {
          displayName: 'Platform Should Not Inspect',
          email: 'blocked-root-emp@alpha-commercial.io',
          role: 'work:employee',
          targetOrgId: orgActiveId,
        },
      }),
    ]);
    assert.equal(deniedAnalytics.status, 403);
    assert.equal(deniedAdminInvites.status, 403);
    assert.equal(deniedCreateEmp.status, 403);
  });

  it('05. Static SQL verification of Migration 008 hardening: SECURITY DEFINER, search_path, owner, FORCE RLS, and redacted audit/users policies', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'migrations/008_platform_commercial_visibility_and_seat_enforcement.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    assert.match(sql, /last_seen_at\s+TIMESTAMPTZ/i);
    assert.match(sql, /idx_user_sessions_org_online/i);
    assert.match(
      sql,
      /role\s+IN\s*\('platform:platform_admin',\s*'work:owner'\)/i,
      'Platform Owner RLS must exclude individual employees, managers, and work:admin'
    );
    assert.match(
      sql,
      /DROP POLICY IF EXISTS audit_logs_isolation_policy[\s\S]*CREATE POLICY audit_logs_isolation_policy[\s\S]*NOT public\.app_is_platform_owner\(\)/i
    );
    for (const fnName of [
      'platform_list_audit_logs',
      'platform_get_org_seat_counts',
      'auth_touch_session_activity',
      'platform_get_org_commercial_usage',
      'platform_get_dashboard_aggregates',
      'org_reserve_seat_for_update',
      'auth_accept_invitation_atomic',
      'onboarding_redeem_org_access_code_atomic',
    ]) {
      assert.ok(sql.includes(fnName), `Missing expected PG function ${fnName}`);
      assert.ok(
        sql.includes(`ALTER FUNCTION public.${fnName}(`),
        `Missing OWNER TO focus_definer for ${fnName}`
      );
    }
    assert.match(sql, /SECURITY DEFINER/i);
    assert.match(sql, /SET search_path = pg_catalog, public/i);
    assert.match(sql, /FOR UPDATE/i);
    assert.match(sql, /IF v_missing_rls IS NOT NULL THEN/i);
  });
});
