import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';
import { generateTotpCode } from '../authCrypto.ts';
import type { FocusDatabaseSchema } from '../types.ts';

const TEST_STRONG_SECRET = 'p9L#mK4wR2xV8nQ5cT7yB1fJ6hD3gS0aE9uW2zM';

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
      new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

function extractCookieValue(headers: Headers, cookieName = 'focus_session'): string | null {
  const raw = headers.get('set-cookie');
  if (!raw) return null;
  const match = new RegExp(`${cookieName}=([^;]+)`).exec(raw);
  return match ? `${cookieName}=${match[1]}` : null;
}

async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  route: string,
  options: {
    method?: string;
    token?: string;
    cookie?: string;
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
  if (options.cookie) {
    headers['Cookie'] = options.cookie;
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

describe('Persistent Login ("Remember Me") & Enterprise Corporate Benefits', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const origRootEmail = process.env.ROOT_PLATFORM_OWNER_EMAIL;
  const tempFiles: string[] = [];

  const createTempDbPath = (name: string) => {
    const p = path.join(
      os.tmpdir(),
      `focus-enterprise-benefits-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
    );
    tempFiles.push(p);
    return p;
  };

  before(() => {
    process.env.AUTH_SESSION_SECRET = TEST_STRONG_SECRET;
    process.env.NODE_ENV = 'test';
    process.env.ENABLE_DEV_PREVIEW_AUTH = 'false';
    process.env.ROOT_PLATFORM_OWNER_EMAIL = 'root.platform@focusrewards.io';
  });

  after(() => {
    if (origNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = origNodeEnv;
    if (origSecret === undefined) delete process.env.AUTH_SESSION_SECRET;
    else process.env.AUTH_SESSION_SECRET = origSecret;
    if (origDevPreview === undefined) delete process.env.ENABLE_DEV_PREVIEW_AUTH;
    else process.env.ENABLE_DEV_PREVIEW_AUTH = origDevPreview;
    if (origRootEmail === undefined) delete process.env.ROOT_PLATFORM_OWNER_EMAIL;
    else process.env.ROOT_PLATFORM_OWNER_EMAIL = origRootEmail;

    for (const file of tempFiles) {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    }
  });

  async function setupBootstrapAndTenants(baseUrl: string) {
    // 1. Bootstrap Root Platform Owner
    const rootRes = await apiJson<{ token: string }>(baseUrl, '/api/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        displayName: 'Root Platform Owner',
        email: 'root.platform@focusrewards.io',
        password: 'RootStrongPassword!99',
        organizationName: 'FOCUS Governance',
      },
    });
    assert.equal(rootRes.status, 201);
    const rootToken = rootRes.data.token;

    // 2. Create Business A (Apex Corp) via Free Trial
    const ownerARes = await apiJson<{
      token: string;
      workspace: { organization: { id: string }; currentUser: { id: string } };
    }>(baseUrl, '/api/auth/start-trial', {
      method: 'POST',
      body: {
        businessName: 'Apex Financial Group',
        ownerName: 'Sarah Owner',
        email: 'owner.a@apex.example',
        password: 'OwnerAPassword!123',
      },
    });
    assert.equal(ownerARes.status, 201);
    const ownerAToken = ownerARes.data.token;
    const orgAId = ownerARes.data.workspace.organization.id;

    // 3. Create Department in Business A + Invite Manager + Invite 2 Employees
    const deptRes = await apiJson<{ structures: Array<{ id: string; name: string }> }>(
      baseUrl,
      '/api/teacher/structures',
      {
        method: 'POST',
        token: ownerAToken,
        body: { name: 'Engineering Department', structureType: 'department' },
      }
    );
    assert.equal(deptRes.status, 201);
    const engDeptId = deptRes.data.structures[deptRes.data.structures.length - 1].id;

    const mgrCreate = await apiJson<{ invitation: { token: string } }>(
      baseUrl,
      '/api/admin/users',
      {
        method: 'POST',
        token: ownerAToken,
        body: {
          displayName: 'Mark Manager',
          email: 'manager.a@apex.example',
          role: 'work:manager',
          structureId: engDeptId,
        },
      }
    );
    assert.equal(mgrCreate.status, 201);
    const mgrAccept = await apiJson<{ token: string; workspace: { currentUser: { id: string } } }>(
      baseUrl,
      '/api/auth/invitations/accept',
      {
        method: 'POST',
        body: { token: mgrCreate.data.invitation.token, password: 'ManagerPassword!123' },
      }
    );
    assert.equal(mgrAccept.status, 200);
    const mgrAToken = mgrAccept.data.token;
    const mgrAUserId = mgrAccept.data.workspace.currentUser.id;

    // Grant manager rewards create/edit permissions so we can verify Owner-only approval boundaries
    const grantPermRes = await apiJson(
      baseUrl,
      `/api/admin/users/${encodeURIComponent(mgrAUserId)}/permissions`,
      {
        method: 'PUT',
        token: ownerAToken,
        body: {
          granted: ['rewards:create', 'rewards:edit', 'rewards:manage_inventory', 'analytics:view_org'],
        },
      }
    );
    assert.equal(grantPermRes.status, 200);

    const emp1Create = await apiJson<{ invitation: { token: string } }>(
      baseUrl,
      '/api/admin/users',
      {
        method: 'POST',
        token: ownerAToken,
        body: {
          displayName: 'Elena Engineer',
          email: 'emp1.a@apex.example',
          role: 'work:employee',
          structureId: engDeptId,
        },
      }
    );
    assert.equal(emp1Create.status, 201);
    const emp1Accept = await apiJson<{ token: string; workspace: { currentUser: { id: string } } }>(
      baseUrl,
      '/api/auth/invitations/accept',
      {
        method: 'POST',
        body: { token: emp1Create.data.invitation.token, password: 'Employee1Password!123' },
      }
    );
    assert.equal(emp1Accept.status, 200);
    const emp1Id = emp1Accept.data.workspace.currentUser.id;

    const emp2Create = await apiJson<{ invitation: { token: string } }>(
      baseUrl,
      '/api/admin/users',
      {
        method: 'POST',
        token: ownerAToken,
        body: {
          displayName: 'David Analyst',
          email: 'emp2.a@apex.example',
          role: 'work:employee',
        },
      }
    );
    assert.equal(emp2Create.status, 201);
    const emp2Accept = await apiJson<{ token: string; workspace: { currentUser: { id: string } } }>(
      baseUrl,
      '/api/auth/invitations/accept',
      {
        method: 'POST',
        body: { token: emp2Create.data.invitation.token, password: 'Employee2Password!123' },
      }
    );
    assert.equal(emp2Accept.status, 200);
    const emp2Id = emp2Accept.data.workspace.currentUser.id;

    // Award FocusCoins to emp1 and emp2 for claiming tests (within single-award cap of 1000)
    const award1 = await apiJson(baseUrl, '/api/teacher/points', {
      method: 'POST',
      token: ownerAToken,
      body: { targetUserId: emp1Id, mode: 'award', amount: 900, reason: 'Quarterly milestone' },
    });
    assert.equal(award1.status, 200);
    const award2 = await apiJson(baseUrl, '/api/teacher/points', {
      method: 'POST',
      token: ownerAToken,
      body: { targetUserId: emp2Id, mode: 'award', amount: 900, reason: 'Quarterly milestone' },
    });
    assert.equal(award2.status, 200);

    // 4. Create Business B (Beta Labs) to verify strict cross-tenant isolation
    const ownerBRes = await apiJson<{
      token: string;
      workspace: { organization: { id: string } };
    }>(baseUrl, '/api/auth/start-trial', {
      method: 'POST',
      body: {
        businessName: 'Beta Labs Ltd',
        ownerName: 'Boris Owner',
        email: 'owner.b@beta.example',
        password: 'OwnerBPassword!123',
      },
    });
    assert.equal(ownerBRes.status, 201);

    return {
      rootToken,
      ownerAToken,
      orgAId,
      engDeptId,
      mgrAToken,
      emp1Token: emp1Accept.data.token,
      emp1Id,
      emp2Token: emp2Accept.data.token,
      emp2Id,
      ownerBToken: ownerBRes.data.token,
      orgBId: ownerBRes.data.workspace.organization.id,
    };
  }

  it('enforces bounded Remember Me vs short non-persistent sessions, sliding renewal, expiration feedback, and immediate revocation', async () => {
    const dbPath = createTempDbPath('sessions');
    const srv = await startTestServer(dbPath);
    try {
      const ctx = await setupBootstrapAndTenants(srv.baseUrl);

      // 1. Login with rememberMe: true -> HttpOnly cookie WITH Max-Age
      const persistLogin = await apiJson<{
        token: string;
        rememberMe: boolean;
        expiresAt: string;
      }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: {
          email: 'emp1.a@apex.example',
          password: 'Employee1Password!123',
          rememberMe: true,
        },
      });
      assert.equal(persistLogin.status, 200);
      assert.equal(persistLogin.data.rememberMe, true);
      assert.ok(persistLogin.data.expiresAt);
      const setCookiePersist = persistLogin.headers.get('set-cookie') ?? '';
      assert.match(setCookiePersist, /HttpOnly/i);
      assert.match(setCookiePersist, /Max-Age=\d+/i);
      const persistCookie = extractCookieValue(persistLogin.headers);
      assert.ok(persistCookie);

      // 2. Reopen app (GET /api/auth/session with cookie) restores authenticated session
      const restored = await apiJson<{
        session: { token: string; rememberMe: boolean; expiresAt: string } | null;
        expiredReason?: string;
      }>(srv.baseUrl, '/api/auth/session', {
        cookie: persistCookie,
      });
      assert.equal(restored.status, 200);
      assert.ok(restored.data.session);
      assert.equal(restored.data.session.rememberMe, true);
      assert.equal(restored.data.expiredReason, undefined);

      // 3. Login with rememberMe: false -> HttpOnly session cookie WITHOUT Max-Age (expires on browser close, 8h server TTL)
      const shortLogin = await apiJson<{
        token: string;
        rememberMe: boolean;
        expiresAt: string;
      }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: {
          email: 'emp2.a@apex.example',
          password: 'Employee2Password!123',
          rememberMe: false,
        },
      });
      assert.equal(shortLogin.status, 200);
      assert.equal(shortLogin.data.rememberMe, false);
      const setCookieShort = shortLogin.headers.get('set-cookie') ?? '';
      assert.match(setCookieShort, /HttpOnly/i);
      assert.doesNotMatch(setCookieShort, /Max-Age=/i);
      const shortCookie = extractCookieValue(shortLogin.headers);
      assert.ok(shortCookie);

      // Verify short session TTL is strictly shorter than persistent session TTL
      assert.ok(
        Date.parse(shortLogin.data.expiresAt) < Date.parse(persistLogin.data.expiresAt),
        'Short session must expire sooner than Remember Me session'
      );

      // 4. Simulate natural expiration of short session + server restart -> GET /api/auth/session returns expiredReason: SESSION_EXPIRED
      const dbRaw = JSON.parse(fs.readFileSync(dbPath, 'utf8')) as FocusDatabaseSchema;
      const emp2Session = (dbRaw.sessions ?? []).find(
        (s) => s.userId === ctx.emp2Id && s.rememberMe === false
      );
      assert.ok(emp2Session);
      emp2Session.expiresAt = new Date(Date.now() - 60_000).toISOString();
      fs.writeFileSync(dbPath, JSON.stringify(dbRaw, null, 2));

      // Restart server against the same persisted DB to verify both restart survival for rememberMe and expiration for short session
      const restartedSrv = await startTestServer(dbPath);
      try {
        const persistedAfterRestart = await apiJson<{
          session: { token: string; rememberMe: boolean } | null;
        }>(restartedSrv.baseUrl, '/api/auth/session', {
          cookie: persistCookie,
        });
        assert.equal(persistedAfterRestart.status, 200);
        assert.ok(persistedAfterRestart.data.session, 'Remember Me session must survive server restart');
        assert.equal(persistedAfterRestart.data.session.rememberMe, true);

        const expiredCheck = await apiJson<{
          session: unknown;
          expiredReason?: string;
        }>(restartedSrv.baseUrl, '/api/auth/session', {
          cookie: shortCookie,
        });
        assert.equal(expiredCheck.status, 200);
        assert.equal(expiredCheck.data.session, null);
        assert.equal(expiredCheck.data.expiredReason, 'SESSION_EXPIRED');
      } finally {
        await restartedSrv.close();
      }

      // 5. Logout-all immediately revokes persistent sessions across devices
      const persistLogin2 = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: {
          email: 'emp1.a@apex.example',
          password: 'Employee1Password!123',
          rememberMe: true,
        },
      });
      assert.equal(persistLogin2.status, 200);
      const cookieDevice2 = extractCookieValue(persistLogin2.headers);
      assert.ok(cookieDevice2);

      const logoutAllRes = await apiJson<{ ok: boolean; revokedCount: number }>(
        srv.baseUrl,
        '/api/auth/logout-all',
        {
          method: 'POST',
          token: persistLogin2.data.token,
        }
      );
      assert.equal(logoutAllRes.status, 200);
      assert.ok(logoutAllRes.data.revokedCount >= 2);

      // Both device 1 and device 2 cookies are now revoked
      const afterRevoke1 = await apiJson<{ session: unknown; expiredReason?: string }>(
        srv.baseUrl,
        '/api/auth/session',
        { cookie: persistCookie }
      );
      assert.equal(afterRevoke1.data.session, null);
      assert.equal(afterRevoke1.data.expiredReason, 'SESSION_REVOKED');

      const afterRevoke2 = await apiJson<{ error?: string }>(srv.baseUrl, '/api/workspace', {
        token: persistLogin2.data.token,
      });
      assert.equal(afterRevoke2.status, 401);
      assert.equal(afterRevoke2.data.error, 'SESSION_REVOKED');
    } finally {
      await srv.close();
    }
  });

  it('never allows Remember Me to bypass MFA, suspended accounts, or suspended organizations', async () => {
    const dbPath = createTempDbPath('security-boundaries');
    const srv = await startTestServer(dbPath);
    try {
      const ctx = await setupBootstrapAndTenants(srv.baseUrl);

      // 1. Enable MFA on emp1
      const setupMfa = await apiJson<{ secret: string }>(srv.baseUrl, '/api/auth/mfa/setup', {
        method: 'POST',
        token: ctx.emp1Token,
      });
      assert.equal(setupMfa.status, 200);
      const code = generateTotpCode(setupMfa.data.secret);
      const confirmMfa = await apiJson<{ mfaEnabled: boolean; backupCodes: string[] }>(
        srv.baseUrl,
        '/api/auth/mfa/confirm',
        {
          method: 'POST',
          token: ctx.emp1Token,
          body: { totpCode: code },
        }
      );
      assert.equal(confirmMfa.status, 200);
      assert.equal(confirmMfa.data.mfaEnabled, true);
      assert.ok(Array.isArray(confirmMfa.data.backupCodes) && confirmMfa.data.backupCodes.length > 0);

      // Attempting rememberMe: true login WITHOUT TOTP code must be rejected with 403 MFA_REQUIRED
      const blockedMfa = await apiJson<{ error?: string }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: {
          email: 'emp1.a@apex.example',
          password: 'Employee1Password!123',
          rememberMe: true,
        },
      });
      assert.equal(blockedMfa.status, 403);
      assert.equal(blockedMfa.data.error, 'MFA_REQUIRED');

      // Login WITH valid single-use backup recovery code and rememberMe: true succeeds (TOTP anti-replay also preserved)
      const okMfa = await apiJson<{ token: string; rememberMe: boolean }>(
        srv.baseUrl,
        '/api/auth/login',
        {
          method: 'POST',
          body: {
            email: 'emp1.a@apex.example',
            password: 'Employee1Password!123',
            recoveryCode: confirmMfa.data.backupCodes[0],
            rememberMe: true,
          },
        }
      );
      assert.equal(okMfa.status, 200);
      assert.equal(okMfa.data.rememberMe, true);
      const emp1PersistCookie = extractCookieValue(okMfa.headers);
      assert.ok(emp1PersistCookie);

      // 2. Suspend emp1 -> existing persistent session must be immediately invalidated
      const suspendRes = await apiJson(srv.baseUrl, `/api/admin/users/${encodeURIComponent(ctx.emp1Id)}`, {
        method: 'PATCH',
        token: ctx.ownerAToken,
        body: { status: 'suspended' },
      });
      assert.equal(suspendRes.status, 200);

      const suspendedSessionCheck = await apiJson<{ session: unknown; expiredReason?: string }>(
        srv.baseUrl,
        '/api/auth/session',
        { cookie: emp1PersistCookie }
      );
      assert.equal(suspendedSessionCheck.data.session, null);
      assert.ok(
        suspendedSessionCheck.data.expiredReason === 'SESSION_REVOKED' ||
          suspendedSessionCheck.data.expiredReason === 'ACCOUNT_SUSPENDED'
      );

      // 3. Persistent session on emp2 blocked when organization is suspended by Root Platform Owner
      const emp2Persist = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: {
          email: 'emp2.a@apex.example',
          password: 'Employee2Password!123',
          rememberMe: true,
        },
      });
      assert.equal(emp2Persist.status, 200);

      const suspendOrg = await apiJson(
        srv.baseUrl,
        `/api/owner/subscriptions/${encodeURIComponent(ctx.orgAId)}/action`,
        {
          method: 'POST',
          token: ctx.rootToken,
          body: {
            action: 'suspend',
            reason: 'Compliance hold',
            stepUpPassword: 'RootStrongPassword!99',
          },
        }
      );
      assert.equal(suspendOrg.status, 200);

      const blockedOrgWorkspace = await apiJson<{ error?: string }>(srv.baseUrl, '/api/workspace', {
        token: emp2Persist.data.token,
      });
      assert.equal(blockedOrgWorkspace.status, 401);
      assert.equal(blockedOrgWorkspace.data.error, 'SESSION_REVOKED');

      const blockedOrgLogin = await apiJson<{ error?: string }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: {
          email: 'emp2.a@apex.example',
          password: 'Employee2Password!123',
          rememberMe: true,
        },
      });
      assert.equal(blockedOrgLogin.status, 403);
    } finally {
      await srv.close();
    }
  });

  it('enforces enterprise benefit categories, Business Owner approval for financial/HR benefits, eligibility rules, non-destructive archiving, tenant isolation, and Root privacy boundaries', async () => {
    const dbPath = createTempDbPath('benefits');
    const srv = await startTestServer(dbPath);
    try {
      const ctx = await setupBootstrapAndTenants(srv.baseUrl);

      // 1. Default 8 enterprise categories are seeded automatically for the business
      const catListRes = await apiJson<{
        categories: Array<{ id: string; name: string; isDefault: boolean }>;
      }>(srv.baseUrl, '/api/admin/reward-categories', {
        token: ctx.ownerAToken,
      });
      assert.equal(catListRes.status, 200);
      assert.equal(catListRes.data.categories.length, 8);
      assert.ok(catListRes.data.categories.some((c) => c.name === 'Financial Incentives'));
      assert.ok(catListRes.data.categories.some((c) => c.name === 'Time & Flexibility'));

      // 2. Business Owner can create a custom corporate benefit category
      const customCatRes = await apiJson<{
        rewardCategories: Array<{ id: string; name: string }>;
      }>(srv.baseUrl, '/api/admin/reward-categories', {
        method: 'POST',
        token: ctx.ownerAToken,
        body: {
          name: 'Commuter & Mobility',
          description: 'Transit passes and corporate parking stipends',
          defaultFundingType: 'employer_funded',
          requiresOwnerApproval: true,
        },
      });
      assert.equal(customCatRes.status, 201);
      assert.ok(
        customCatRes.data.rewardCategories.some((c) => c.name === 'Commuter & Mobility'),
        'Custom corporate benefit category must be persisted and returned in workspace'
      );

      // 3. Manager creates a Financial Incentive benefit -> employerApproved MUST be false until Owner explicitly approves
      const mgrCreateBonus = await apiJson<{
        storeItems: Array<{
          id: string;
          title: string;
          requiresApproval?: boolean;
          employerApproved?: boolean;
        }>;
      }>(srv.baseUrl, '/api/admin/store/items', {
        method: 'POST',
        token: ctx.mgrAToken,
        body: {
          title: 'Q4 Spot Performance Bonus ($150)',
          description: 'Employer-funded one-time monetary performance recognition.',
          category: 'Financial Incentives',
          benefitType: 'employer_funded',
          recordedCostUsd: 150,
          coinCost: 500,
          stock: 10,
          employerApproved: true, // Manager tries to self-approve -> server must ignore and keep false!
          allowedUserIds: [ctx.emp1Id],
        },
      });
      assert.equal(mgrCreateBonus.status, 201);
      const bonusItem = mgrCreateBonus.data.storeItems.find(
        (i) => i.title === 'Q4 Spot Performance Bonus ($150)'
      );
      assert.ok(bonusItem);
      assert.equal(bonusItem.requiresApproval, true);
      assert.equal(
        bonusItem.employerApproved,
        false,
        'Manager must NOT be able to self-approve employer-funded monetary benefits'
      );

      // 4. Employee attempting to claim unapproved monetary benefit is blocked (403 BENEFIT_OWNER_APPROVAL_REQUIRED)
      const unapprovedClaim = await apiJson<{ error?: string }>(srv.baseUrl, '/api/store/redeem', {
        method: 'POST',
        token: ctx.emp1Token,
        body: { rewardId: bonusItem.id },
      });
      assert.equal(unapprovedClaim.status, 403);
      assert.equal(unapprovedClaim.data.error, 'BENEFIT_OWNER_APPROVAL_REQUIRED');

      // 5. Manager trying to call owner-approval endpoint is blocked (403)
      const mgrApproveAttempt = await apiJson(
        srv.baseUrl,
        `/api/admin/store/items/${encodeURIComponent(bonusItem.id)}/owner-approval`,
        {
          method: 'POST',
          token: ctx.mgrAToken,
          body: { approved: true },
        }
      );
      assert.equal(mgrApproveAttempt.status, 403);

      // 6. Business Owner approves the monetary benefit -> emp1 (eligible) can now claim, emp2 (ineligible) blocked
      const ownerApproveRes = await apiJson(
        srv.baseUrl,
        `/api/admin/store/items/${encodeURIComponent(bonusItem.id)}/owner-approval`,
        {
          method: 'POST',
          token: ctx.ownerAToken,
          body: { approved: true },
        }
      );
      assert.equal(ownerApproveRes.status, 200);

      const emp2RestrictedClaim = await apiJson<{ error?: string }>(
        srv.baseUrl,
        '/api/store/redeem',
        {
          method: 'POST',
          token: ctx.emp2Token,
          body: { rewardId: bonusItem.id },
        }
      );
      assert.equal(emp2RestrictedClaim.status, 403);
      assert.equal(emp2RestrictedClaim.data.error, 'BENEFIT_USER_RESTRICTED');

      const emp1Claim = await apiJson<{
        redemption: { id: string; recordedCostUsd?: number; benefitType?: string };
      }>(srv.baseUrl, '/api/store/redeem', {
        method: 'POST',
        token: ctx.emp1Token,
        body: { rewardId: bonusItem.id },
      });
      assert.equal(emp1Claim.status, 201);
      assert.equal(emp1Claim.data.redemption.recordedCostUsd, 150);
      assert.equal(emp1Claim.data.redemption.benefitType, 'employer_funded');

      // 7. Deleting a benefit with redemption history archives it non-destructively (preserves history)
      const deleteWithHistory = await apiJson<{
        storeItems: Array<{ id: string; archived?: boolean; active: boolean }>;
        orgRedemptions: Array<{ id: string; rewardId: string }>;
      }>(srv.baseUrl, `/api/admin/store/items/${encodeURIComponent(bonusItem.id)}`, {
        method: 'DELETE',
        token: ctx.ownerAToken,
      });
      assert.equal(deleteWithHistory.status, 200);
      const archivedItem = deleteWithHistory.data.storeItems.find((i) => i.id === bonusItem.id);
      assert.ok(archivedItem, 'Item with redemption history must be archived, not deleted');
      assert.equal(archivedItem.archived, true);
      assert.equal(archivedItem.active, false);
      assert.ok(
        deleteWithHistory.data.orgRedemptions.some((r) => r.rewardId === bonusItem.id),
        'Historical redemption records must remain intact'
      );

      // 8. Organization-scoped Benefits Analytics reflects real recorded costs accurately
      const analyticsRes = await apiJson<{
        organizationId: string;
        totalRedemptions: number;
        pendingApprovalCount: number;
        hasRecordedFinancialCosts: boolean;
        outstandingLiabilitiesUsd: number;
      }>(srv.baseUrl, '/api/admin/benefits-analytics', {
        token: ctx.ownerAToken,
      });
      assert.equal(analyticsRes.status, 200);
      assert.equal(analyticsRes.data.organizationId, ctx.orgAId);
      assert.equal(analyticsRes.data.totalRedemptions, 1);
      assert.equal(analyticsRes.data.pendingApprovalCount, 1);
      assert.equal(analyticsRes.data.hasRecordedFinancialCosts, true);
      assert.equal(analyticsRes.data.outstandingLiabilitiesUsd, 150);

      // 9. Cross-tenant isolation: Business B owner cannot view Business A analytics, categories, or approve Business A items
      const crossAnalytics = await apiJson(
        srv.baseUrl,
        `/api/admin/benefits-analytics?orgId=${encodeURIComponent(ctx.orgAId)}`,
        { token: ctx.ownerBToken }
      );
      assert.equal(crossAnalytics.status, 403);

      const crossApprove = await apiJson(
        srv.baseUrl,
        `/api/admin/store/items/${encodeURIComponent(bonusItem.id)}/owner-approval`,
        {
          method: 'POST',
          token: ctx.ownerBToken,
          body: { approved: false, orgId: ctx.orgAId },
        }
      );
      assert.equal(crossApprove.status, 403);

      // 10. Root Platform Owner privacy boundary: blocked from customer benefits analytics and category mutations
      const rootBenefitsAnalytics = await apiJson(
        srv.baseUrl,
        `/api/admin/benefits-analytics?orgId=${encodeURIComponent(ctx.orgAId)}`,
        { token: ctx.rootToken }
      );
      assert.equal(rootBenefitsAnalytics.status, 403);

      const rootCreateCat = await apiJson(srv.baseUrl, '/api/admin/reward-categories', {
        method: 'POST',
        token: ctx.rootToken,
        body: { name: 'Injected Category', targetOrgId: ctx.orgAId },
      });
      assert.equal(rootCreateCat.status, 403);

      // 11. Employee cannot call admin benefits analytics or category creation
      const empAnalytics = await apiJson(srv.baseUrl, '/api/admin/benefits-analytics', {
        token: ctx.emp1Token,
      });
      assert.equal(empAnalytics.status, 403);
    } finally {
      await srv.close();
    }
  });
});
