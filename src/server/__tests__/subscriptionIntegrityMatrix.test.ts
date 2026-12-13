import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';
import type {
  AdvancedAnalyticsPayload,
  BusinessSubscriptionBundle,
  EntitlementFeatureKey,
  FeatureEntitlementAuditBundle,
  PlatformPlanConfigRecord,
} from '../types.ts';
import type { WorkspacePayload as WorkspaceSnapshot } from '../../services/focusApiClient.ts';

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
): Promise<{ status: number; data: T; text: string }> {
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
  return { status: res.status, data, text };
}

describe('FOCUS Rewards Subscription Integrity — Full Feature-by-Plan Verification Matrix', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const tempFiles: string[] = [];

  const createTempDbPath = (name: string) => {
    const p = path.join(
      os.tmpdir(),
      `focus-sub-matrix-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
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

  it('verifies canonical catalog, all 17 entitlements positive/negative across starter/growth/enterprise, direct-API bypass prevention, and lifecycle state transitions', async () => {
    const dbPath = createTempDbPath('full-matrix');
    const srv = await startTestServer(dbPath);
    try {
      // 1. Canonical Public Catalog Contract Verification
      const bootPublic = await apiJson<{
        plans: PlatformPlanConfigRecord[];
      }>(srv.baseUrl, '/api/bootstrap/public');
      assert.equal(bootPublic.status, 200);
      assert.equal(bootPublic.data.plans.length, 3);

      const starterPlan = bootPublic.data.plans.find((p) => p.tier === 'starter');
      const growthPlan = bootPublic.data.plans.find((p) => p.tier === 'growth');
      const enterprisePlan = bootPublic.data.plans.find((p) => p.tier === 'enterprise');
      assert.ok(starterPlan && growthPlan && enterprisePlan);

      assert.equal(starterPlan.monthlyPriceUsd, 199);
      assert.equal(starterPlan.annualPriceUsd, 2149);
      assert.equal(starterPlan.includedSeats, 25);
      assert.equal(starterPlan.maxTeams, 5);
      assert.equal(starterPlan.allowsAdditionalSeats, false);
      assert.equal(starterPlan.perExtraSeatUsd, 0);

      assert.equal(growthPlan.monthlyPriceUsd, 449);
      assert.equal(growthPlan.annualPriceUsd, 4849);
      assert.equal(growthPlan.includedSeats, 100);
      assert.equal(growthPlan.maxTeams, null);
      assert.equal(growthPlan.allowsAdditionalSeats, false);
      assert.equal(growthPlan.perExtraSeatUsd, 0);

      assert.equal(enterprisePlan.monthlyPriceUsd, 899);
      assert.equal(enterprisePlan.annualPriceUsd, 9709);
      assert.equal(enterprisePlan.includedSeats, 350);
      assert.equal(enterprisePlan.maxTeams, null);
      assert.equal(enterprisePlan.allowsAdditionalSeats, true);
      assert.equal(enterprisePlan.perExtraSeatUsd, 4);

      // 2. Bootstrap Root Platform Owner + Verify Step-Up
      const rootPassword = 'RootPlatformPassword#2026!';
      const rootBoot = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/bootstrap-admin',
        {
          method: 'POST',
          body: {
            displayName: 'Root Owner',
            email: 'root@focusrewards.com',
            password: rootPassword,
            organizationName: 'FOCUS Platform HQ',
          },
        }
      );
      assert.equal(rootBoot.status, 201);
      const rootToken = rootBoot.data.token;

      const stepUpRes = await apiJson(srv.baseUrl, '/api/platform/verify-step-up', {
        method: 'POST',
        token: rootToken,
        body: { password: rootPassword },
      });
      assert.equal(stepUpRes.status, 200);

      // 3. Enforce fixed seat ceilings during self-serve business registration
      const overStarterRes = await apiJson(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'OverStarter LLC',
          ownerName: 'Starter Oversize',
          email: 'oversize-starter@example.com',
          password: 'Password#1234',
          planTier: 'starter',
          billingCycle: 'monthly',
          seatLimit: 40,
          paymentConfirmed: true,
        },
      });
      assert.equal(overStarterRes.status, 403);

      const overGrowthRes = await apiJson(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'OverGrowth LLC',
          ownerName: 'Growth Oversize',
          email: 'oversize-growth@example.com',
          password: 'Password#1234',
          planTier: 'growth',
          billingCycle: 'monthly',
          seatLimit: 150,
          paymentConfirmed: true,
        },
      });
      assert.equal(overGrowthRes.status, 403);

      // 4. Register 3 Tenant Organizations (Starter, Growth, Enterprise)
      const regStarter = await apiJson<{ token: string; workspace: WorkspaceSnapshot }>(
        srv.baseUrl,
        '/api/auth/register-business',
        {
          method: 'POST',
          body: {
            businessName: 'Starter Corp',
            ownerName: 'Starter Owner',
            email: 'owner@starter.example.com',
            password: 'Password#1234',
            planTier: 'starter',
            billingCycle: 'annual',
            seatLimit: 25,
            paymentConfirmed: true,
          },
        }
      );
      assert.equal(regStarter.status, 201);
      const starterToken = regStarter.data.token;
      const starterOrgId = regStarter.data.workspace.organization.id;
      assert.equal(regStarter.data.workspace.entitlements?.planTier, 'starter');
      assert.equal(regStarter.data.workspace.organization.seatLimit, 25);

      const regGrowth = await apiJson<{ token: string; workspace: WorkspaceSnapshot }>(
        srv.baseUrl,
        '/api/auth/register-business',
        {
          method: 'POST',
          body: {
            businessName: 'Growth Corp',
            ownerName: 'Growth Owner',
            email: 'owner@growth.example.com',
            password: 'Password#1234',
            planTier: 'growth',
            billingCycle: 'annual',
            seatLimit: 100,
            paymentConfirmed: true,
          },
        }
      );
      assert.equal(regGrowth.status, 201);
      const growthToken = regGrowth.data.token;
      const growthOrgId = regGrowth.data.workspace.organization.id;
      assert.equal(regGrowth.data.workspace.entitlements?.planTier, 'growth');
      assert.equal(regGrowth.data.workspace.organization.seatLimit, 100);

      const regEnterprise = await apiJson<{ token: string; workspace: WorkspaceSnapshot }>(
        srv.baseUrl,
        '/api/auth/register-business',
        {
          method: 'POST',
          body: {
            businessName: 'Enterprise Corp',
            ownerName: 'Enterprise Owner',
            email: 'owner@enterprise.example.com',
            password: 'Password#1234',
            planTier: 'enterprise',
            billingCycle: 'annual',
            seatLimit: 350,
            paymentConfirmed: true,
          },
        }
      );
      assert.equal(regEnterprise.status, 201);
      const enterpriseToken = regEnterprise.data.token;
      const enterpriseOrgId = regEnterprise.data.workspace.organization.id;
      assert.equal(regEnterprise.data.workspace.entitlements?.planTier, 'enterprise');
      assert.equal(regEnterprise.data.workspace.organization.seatLimit, 350);

      // Provision one work:admin and one work:employee inside Enterprise Corp to verify role + billing security
      const entAdminCreate = await apiJson<{
        invitation: { token: string };
      }>(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: enterpriseToken,
        body: {
          displayName: 'Ent Admin',
          email: 'admin@enterprise.example.com',
          role: 'work:admin',
        },
      });
      assert.equal(entAdminCreate.status, 201);
      const entAdminAccept = await apiJson<{ token: string }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: { token: entAdminCreate.data.invitation.token, password: 'Password#1234' },
        }
      );
      assert.equal(entAdminAccept.status, 200);
      const entAdminToken = entAdminAccept.data.token;

      const entEmpCreate = await apiJson<{
        invitation: { token: string };
      }>(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: enterpriseToken,
        body: {
          displayName: 'Ent Employee',
          email: 'emp@enterprise.example.com',
          role: 'work:employee',
        },
      });
      assert.equal(entEmpCreate.status, 201);
      const entEmpAccept = await apiJson<{ token: string; workspace: WorkspaceSnapshot }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: { token: entEmpCreate.data.invitation.token, password: 'Password#1234' },
        }
      );
      assert.equal(entEmpAccept.status, 200);
      const entEmpToken = entEmpAccept.data.token;
      const entEmpId = entEmpAccept.data.workspace.currentUser.id;

      // Also provision an employee in Starter to verify standard FocusCoins & Store redemption work
      const stEmpCreate = await apiJson<{
        invitation: { token: string };
      }>(srv.baseUrl, '/api/admin/users', {
        method: 'POST',
        token: starterToken,
        body: {
          displayName: 'Starter Employee',
          email: 'emp@starter.example.com',
          role: 'work:employee',
        },
      });
      assert.equal(stEmpCreate.status, 201);
      const stEmpAccept = await apiJson<{ token: string; workspace: WorkspaceSnapshot }>(
        srv.baseUrl,
        '/api/auth/invitations/accept',
        {
          method: 'POST',
          body: { token: stEmpCreate.data.invitation.token, password: 'Password#1234' },
        }
      );
      assert.equal(stEmpAccept.status, 200);
      const stEmpToken = stEmpAccept.data.token;
      const stEmpId = stEmpAccept.data.workspace.currentUser.id;

      // 5. Verify Exact Snapshot Feature Maps across all 3 tiers (all 17 EntitlementFeatureKey keys)
      const expectedFeatureTiers: Record<
        EntitlementFeatureKey,
        { starter: boolean; growth: boolean; enterprise: boolean }
      > = {
        focus_coins_standard: { starter: true, growth: true, enterprise: true },
        standard_rewards_catalog: { starter: true, growth: true, enterprise: true },
        basic_weekly_analytics: { starter: true, growth: true, enterprise: true },
        privacy_d308: { starter: true, growth: true, enterprise: true },
        localization_en_he_rtl: { starter: true, growth: true, enterprise: true },
        unlimited_teams_departments: { starter: false, growth: true, enterprise: true },
        full_analytics_center: { starter: false, growth: true, enterprise: true },
        csv_json_exports: { starter: false, growth: true, enterprise: true },
        customized_rewards_catalog: { starter: false, growth: true, enterprise: true },
        monthly_coin_budgets: { starter: false, growth: true, enterprise: true },
        multi_branch_hierarchy: { starter: false, growth: false, enterprise: true },
        enterprise_analytics: { starter: false, growth: false, enterprise: true },
        enterprise_sla_config: { starter: false, growth: false, enterprise: true },
        enterprise_department_budgets: { starter: false, growth: false, enterprise: true },
        enterprise_approval_workflows: { starter: false, growth: false, enterprise: true },
        enterprise_audit_logs: { starter: false, growth: false, enterprise: true },
        enterprise_seat_expansion: { starter: false, growth: false, enterprise: true },
      };

      const stMap = regStarter.data.workspace.entitlements!.featureMap;
      const grMap = regGrowth.data.workspace.entitlements!.featureMap;
      const enMap = regEnterprise.data.workspace.entitlements!.featureMap;
      for (const [featureKey, expected] of Object.entries(expectedFeatureTiers) as Array<
        [EntitlementFeatureKey, { starter: boolean; growth: boolean; enterprise: boolean }]
      >) {
        assert.equal(stMap[featureKey], expected.starter, `Starter feature mismatch: ${featureKey}`);
        assert.equal(grMap[featureKey], expected.growth, `Growth feature mismatch: ${featureKey}`);
        assert.equal(enMap[featureKey], expected.enterprise, `Enterprise feature mismatch: ${featureKey}`);
      }

      // 6. Functional & API Authorization Tests — STARTER TIER
      // 6a. Core features work: Focus session, Tasks, Goals, Coins & Standard Store Redemption
      const stFocusStart = await apiJson<WorkspaceSnapshot>(srv.baseUrl, '/api/focus/start', {
        method: 'POST',
        token: stEmpToken,
        body: { targetDurationSeconds: 1500, sessionMode: 'free_focus' },
      });
      assert.equal(stFocusStart.status, 201);
      const stSessionId = stFocusStart.data.activeSession!.id;
      const stFocusComplete = await apiJson<WorkspaceSnapshot>(
        srv.baseUrl,
        `/api/focus/${stSessionId}/complete`,
        {
          method: 'POST',
          token: stEmpToken,
          body: { elapsedFocusedSeconds: 1500 },
        }
      );
      assert.equal(stFocusComplete.status, 200);

      const stAdjustCoins = await apiJson(srv.baseUrl, '/api/teacher/points', {
        method: 'POST',
        token: starterToken,
        body: {
          targetUserId: stEmpId,
          mode: 'award',
          amount: 500,
          reason: 'Starter milestone',
        },
      });
      assert.equal(stAdjustCoins.status, 200);

      const starterStoreItem = regStarter.data.workspace.storeItems[0];
      assert.ok(starterStoreItem);
      const stRedeem = await apiJson(srv.baseUrl, '/api/store/redeem', {
        method: 'POST',
        token: stEmpToken,
        body: { rewardId: starterStoreItem.id },
      });
      assert.equal(stRedeem.status, 201);

      const stTaskCreate = await apiJson(srv.baseUrl, '/api/tasks', {
        method: 'POST',
        token: starterToken,
        body: {
          title: 'Starter Task',
          description: 'Deliverable',
          assigneeId: stEmpId,
          coinReward: 25,
          dueDate: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
        },
      });
      assert.equal(stTaskCreate.status, 201);

      const stGoalCreate = await apiJson(srv.baseUrl, '/api/goals', {
        method: 'POST',
        token: starterToken,
        body: {
          title: 'Starter Weekly Goal',
          targetValue: 120,
          unit: 'minutes',
          scope: 'organization',
        },
      });
      assert.equal(stGoalCreate.status, 201);

      // 6b. Starter Team Limit (Core Team + 4 more = 5 teams allowed, 6th blocked, department/branch blocked)
      assert.equal(regStarter.data.workspace.structures.length, 1);
      for (let i = 2; i <= 5; i++) {
        const res = await apiJson(srv.baseUrl, '/api/teacher/structures', {
          method: 'POST',
          token: starterToken,
          body: { name: `Starter Team ${i}`, structureType: 'team' },
        });
        assert.equal(res.status, 201, `Expected Starter Team ${i} to succeed`);
      }
      const stSixthTeam = await apiJson(srv.baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: starterToken,
        body: { name: 'Starter Team 6', structureType: 'team' },
      });
      assert.equal(stSixthTeam.status, 403);
      assert.equal(stSixthTeam.data.error, 'TEAM_LIMIT_REACHED');

      const stDepartment = await apiJson(srv.baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: starterToken,
        body: { name: 'Engineering Dept', structureType: 'department' },
      });
      assert.equal(stDepartment.status, 403);
      assert.equal(stDepartment.data.error, 'FEATURE_NOT_INCLUDED');

      const stBranch = await apiJson(srv.baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: starterToken,
        body: { name: 'NYC Branch', structureType: 'branch' },
      });
      assert.equal(stBranch.status, 403);

      // 6c. Starter negative checks for Growth & Enterprise features
      const stCreateStore = await apiJson(srv.baseUrl, '/api/admin/store/items', {
        method: 'POST',
        token: starterToken,
        body: {
          title: 'Custom Reward',
          description: 'Unauthorized on Starter',
          coinCost: 100,
          category: 'perks',
          stock: 10,
        },
      });
      assert.equal(stCreateStore.status, 403);

      const stBasicAnalytics = await apiJson<AdvancedAnalyticsPayload>(
        srv.baseUrl,
        '/api/analytics?preset=week',
        { token: starterToken }
      );
      assert.equal(stBasicAnalytics.status, 200);
      assert.equal(stBasicAnalytics.data.enterpriseAnalyticsSummary, undefined);

      const stMonthAnalytics = await apiJson(srv.baseUrl, '/api/analytics?preset=month', {
        token: starterToken,
      });
      assert.equal(stMonthAnalytics.status, 403);

      const stBenefitsAnalytics = await apiJson(srv.baseUrl, '/api/admin/benefits-analytics', {
        token: starterToken,
      });
      assert.equal(stBenefitsAnalytics.status, 403);

      const stExport = await apiJson(srv.baseUrl, '/api/admin/export?format=csv', {
        token: starterToken,
      });
      assert.equal(stExport.status, 403);

      const stBonusBudget = await apiJson(srv.baseUrl, '/api/bonus/budgets', {
        method: 'POST',
        token: starterToken,
        body: { periodMonth: '2026-12', monthlyLimit: 2000, pools: { focusCoins: 1000 } },
      });
      assert.equal(stBonusBudget.status, 403);

      const stBonusReports = await apiJson(srv.baseUrl, '/api/bonus/reports', {
        token: starterToken,
      });
      assert.equal(stBonusReports.status, 403);

      const stAuditLogs = await apiJson(srv.baseUrl, '/api/admin/audit-logs', {
        token: starterToken,
      });
      assert.equal(stAuditLogs.status, 403);

      const stSla = await apiJson(srv.baseUrl, '/api/enterprise/sla', {
        method: 'PUT',
        token: starterToken,
        body: {
          responseTargetHours: 4,
          uptimeCommitmentPct: 99.9,
          dedicatedSupportChannel: 'Slack',
          escalationEmail: 'sla@starter.example.com',
        },
      });
      assert.equal(stSla.status, 403);

      const stAddSeats = await apiJson(srv.baseUrl, '/api/business/subscription/seats', {
        method: 'POST',
        token: starterToken,
        body: { additionalSeats: 10, paymentConfirmed: true },
      });
      assert.equal(stAddSeats.status, 403);

      // 7. Functional & API Authorization Tests — GROWTH TIER
      // 7a. Unlimited teams (6+) and Departments allowed, Branch blocked
      for (let i = 1; i <= 6; i++) {
        const res = await apiJson(srv.baseUrl, '/api/teacher/structures', {
          method: 'POST',
          token: growthToken,
          body: { name: `Growth Team ${i}`, structureType: 'team' },
        });
        assert.equal(res.status, 201);
      }
      const grDept = await apiJson<WorkspaceSnapshot>(srv.baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: growthToken,
        body: { name: 'Growth Sales Dept', structureType: 'department' },
      });
      assert.equal(grDept.status, 201);
      const grDeptId = grDept.data.structures[grDept.data.structures.length - 1]!.id;

      const grBranch = await apiJson(srv.baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: growthToken,
        body: { name: 'Growth HQ Branch', structureType: 'branch' },
      });
      assert.equal(grBranch.status, 403);

      // 7b. Custom store catalog, Full analytics center, CSV/JSON export, Monthly budgets allowed
      const grStore = await apiJson(srv.baseUrl, '/api/admin/store/items', {
        method: 'POST',
        token: growthToken,
        body: {
          title: 'Growth Team Lunch',
          description: 'Custom curated reward',
          coinCost: 250,
          category: 'experiences',
          stock: 15,
        },
      });
      assert.equal(grStore.status, 201);

      const grMonthAnalytics = await apiJson<AdvancedAnalyticsPayload>(
        srv.baseUrl,
        '/api/analytics?preset=month',
        { token: growthToken }
      );
      assert.equal(grMonthAnalytics.status, 200);
      assert.equal(grMonthAnalytics.data.enterpriseAnalyticsSummary, undefined);

      const grBenefits = await apiJson(srv.baseUrl, '/api/admin/benefits-analytics', {
        token: growthToken,
      });
      assert.equal(grBenefits.status, 200);

      const grExport = await apiJson(srv.baseUrl, '/api/admin/export?format=csv', {
        token: growthToken,
      });
      assert.equal(grExport.status, 200);

      const grBonusBudget = await apiJson<{ budget: { id: string } }>(
        srv.baseUrl,
        '/api/bonus/budgets',
        {
          method: 'POST',
          token: growthToken,
          body: {
            periodMonth: '2026-12',
            monthlyLimit: 5000,
            pools: { cash: 2500, giftCards: 1500, physicalRewards: 1000, focusCoins: 10000 },
          },
        }
      );
      assert.equal(grBonusBudget.status, 201);

      const grBonusReports = await apiJson(srv.baseUrl, '/api/bonus/reports', {
        token: growthToken,
      });
      assert.equal(grBonusReports.status, 200);

      // 7c. Growth negative checks for Enterprise-only features
      const grBonusDeptAlloc = await apiJson(
        srv.baseUrl,
        `/api/bonus/budgets/${grBonusBudget.data.budget.id}/allocations`,
        {
          method: 'POST',
          token: growthToken,
          body: { structureId: grDeptId, cashAllocated: 500, focusCoinsAllocated: 1000 },
        }
      );
      assert.equal(grBonusDeptAlloc.status, 403);

      const grAuditLogs = await apiJson(srv.baseUrl, '/api/admin/audit-logs', {
        token: growthToken,
      });
      assert.equal(grAuditLogs.status, 403);

      const grGovernance = await apiJson(srv.baseUrl, '/api/enterprise/governance', {
        token: growthToken,
      });
      assert.equal(grGovernance.status, 403);

      const grAddSeats = await apiJson(srv.baseUrl, '/api/business/subscription/seats', {
        method: 'POST',
        token: growthToken,
        body: { additionalSeats: 10, paymentConfirmed: true },
      });
      assert.equal(grAddSeats.status, 403);

      // 8. Functional & API Authorization Tests — ENTERPRISE TIER
      const enBranchRes = await apiJson<WorkspaceSnapshot>(srv.baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: enterpriseToken,
        body: { name: 'London EMEA Branch', structureType: 'branch' },
      });
      assert.equal(enBranchRes.status, 201);
      const enBranchId =
        enBranchRes.data.structures[enBranchRes.data.structures.length - 1]!.id;

      const enAnalytics = await apiJson<AdvancedAnalyticsPayload>(
        srv.baseUrl,
        '/api/analytics?preset=month',
        { token: enterpriseToken }
      );
      assert.equal(enAnalytics.status, 200);
      assert.ok(enAnalytics.data.enterpriseAnalyticsSummary);

      const enAuditLogs = await apiJson<{ auditLogs: unknown[] }>(
        srv.baseUrl,
        '/api/admin/audit-logs',
        { token: enterpriseToken }
      );
      assert.equal(enAuditLogs.status, 200);
      assert.ok(Array.isArray(enAuditLogs.data.auditLogs));

      const enSlaPut = await apiJson(srv.baseUrl, '/api/enterprise/sla', {
        method: 'PUT',
        token: enterpriseToken,
        body: {
          responseTargetHours: 2,
          uptimeCommitmentPct: 99.95,
          dedicatedSupportChannel: 'Slack Connect + TAM',
          escalationEmail: 'exec-sla@enterprise.example.com',
        },
      });
      assert.equal(enSlaPut.status, 200);

      const enDeptBudgetPut = await apiJson(srv.baseUrl, '/api/enterprise/department-budgets', {
        method: 'PUT',
        token: enterpriseToken,
        body: {
          structureId: enBranchId,
          monthlyCoinBudget: 12000,
          monthlyCashBudgetUsd: 3500,
          alertThresholdPct: 80,
        },
      });
      assert.equal(enDeptBudgetPut.status, 200);

      const enWorkflowPut = await apiJson(srv.baseUrl, '/api/enterprise/approval-workflows', {
        method: 'PUT',
        token: enterpriseToken,
        body: {
          enabled: true,
          autoApproveBelowCoins: 100,
          requireManagerApproval: true,
          requireOwnerApprovalAboveCoins: 750,
        },
      });
      assert.equal(enWorkflowPut.status, 200);

      const enGovGet = await apiJson<{
        slaConfig: { uptimeCommitmentPct: number } | null;
        departmentBudgets: unknown[];
        approvalWorkflow: { enabled: boolean } | null;
      }>(srv.baseUrl, '/api/enterprise/governance', { token: enterpriseToken });
      assert.equal(enGovGet.status, 200);
      assert.equal(enGovGet.data.slaConfig?.uptimeCommitmentPct, 99.95);
      assert.equal(enGovGet.data.departmentBudgets.length, 1);
      assert.equal(enGovGet.data.approvalWorkflow?.enabled, true);

      // Paid Seat Expansion on Enterprise ($4/seat/mo -> 25 * $4 * 12 * 0.9 = $1,080 annual)
      const enSeatExpand = await apiJson<{
        purchase: { seatDelta: number; unitPriceUsd: number; totalAmountUsd: number };
        subscription: BusinessSubscriptionBundle;
      }>(srv.baseUrl, '/api/business/subscription/seats', {
        method: 'POST',
        token: enterpriseToken,
        body: {
          additionalSeats: 25,
          paymentConfirmed: true,
          reason: 'EMEA Q1 Expansion',
        },
      });
      assert.equal(enSeatExpand.status, 201);
      assert.equal(enSeatExpand.data.purchase.seatDelta, 25);
      assert.equal(enSeatExpand.data.purchase.unitPriceUsd, 4);
      assert.equal(enSeatExpand.data.purchase.totalAmountUsd, 1080);
      assert.equal(enSeatExpand.data.subscription.item.subscription.seatLimit, 375);

      const enBonusBudget = await apiJson<{ budget: { id: string } }>(
        srv.baseUrl,
        '/api/bonus/budgets',
        {
          method: 'POST',
          token: enterpriseToken,
          body: {
            periodMonth: '2026-12',
            monthlyLimit: 15000,
            pools: { cash: 8000, giftCards: 4000, physicalRewards: 3000, focusCoins: 25000 },
          },
        }
      );
      assert.equal(enBonusBudget.status, 201);

      const enBonusAlloc = await apiJson(
        srv.baseUrl,
        `/api/bonus/budgets/${enBonusBudget.data.budget.id}/allocations`,
        {
          method: 'POST',
          token: enterpriseToken,
          body: { structureId: enBranchId, cashAllocated: 2500, focusCoinsAllocated: 8000 },
        }
      );
      assert.equal(enBonusAlloc.status, 201);

      // 9. Security & Direct-API Bypass Prevention
      // Cross-org targetOrgId spoofing by Starter Owner targeting Enterprise Org
      const spoofedGovernance = await apiJson(
        srv.baseUrl,
        `/api/enterprise/governance?targetOrgId=${encodeURIComponent(enterpriseOrgId)}`,
        { token: starterToken }
      );
      assert.equal(spoofedGovernance.status, 403);

      // Unpaid/forged payment confirmation rejected
      const unpaidSeats = await apiJson(srv.baseUrl, '/api/business/subscription/seats', {
        method: 'POST',
        token: enterpriseToken,
        body: { additionalSeats: 10, paymentConfirmed: false },
      });
      assert.equal(unpaidSeats.status, 400);

      // Employee calling privileged admin/enterprise/billing endpoints rejected
      const empSla = await apiJson(srv.baseUrl, '/api/enterprise/sla', {
        method: 'PUT',
        token: entEmpToken,
        body: {
          responseTargetHours: 4,
          uptimeCommitmentPct: 99.9,
          dedicatedSupportChannel: 'Slack',
          escalationEmail: 'x@enterprise.example.com',
        },
      });
      assert.equal(empSla.status, 403);

      const empAudit = await apiJson(srv.baseUrl, '/api/admin/audit-logs', {
        token: entEmpToken,
      });
      assert.equal(empAudit.status, 403);

      const empSeats = await apiJson(srv.baseUrl, '/api/business/subscription/seats', {
        method: 'POST',
        token: entEmpToken,
        body: { additionalSeats: 5, paymentConfirmed: true },
      });
      assert.equal(empSeats.status, 403);

      // Non-owner work:admin blocked from self-service billing actions
      const adminSeats = await apiJson(srv.baseUrl, '/api/business/subscription/seats', {
        method: 'POST',
        token: entAdminToken,
        body: { additionalSeats: 5, paymentConfirmed: true },
      });
      assert.equal(adminSeats.status, 403);

      const adminRenew = await apiJson(srv.baseUrl, '/api/business/subscription/renew', {
        method: 'POST',
        token: entAdminToken,
        body: { planTier: 'starter', billingCycle: 'monthly', seatLimit: 25 },
      });
      assert.equal(adminRenew.status, 403);

      // Also verify entEmpId exists to satisfy lint cleanly
      assert.ok(entEmpId.length > 0);

      // 10. Subscription Lifecycle Transitions (Downgrade scheduling, Cancel, Upgrade, Suspension/Reactivation, Root Temp Grants)
      // 10a. Mid-cycle Downgrade Enterprise -> Starter creates scheduledPlanChange & preserves Enterprise until renewal
      const schedDowngrade = await apiJson<BusinessSubscriptionBundle>(
        srv.baseUrl,
        '/api/business/subscription',
        {
          method: 'PATCH',
          token: enterpriseToken,
          body: {
            planTier: 'starter',
            billingCycle: 'monthly',
            seatLimit: 25,
            reason: 'Planned mid-cycle downgrade',
          },
        }
      );
      assert.equal(schedDowngrade.status, 200);
      assert.equal(schedDowngrade.data.item.subscription.planTier, 'enterprise');
      assert.equal(schedDowngrade.data.item.subscription.scheduledPlanChange?.targetPlanTier, 'starter');

      // Cancel scheduled downgrade
      const cancelDowngrade = await apiJson<BusinessSubscriptionBundle>(
        srv.baseUrl,
        '/api/business/subscription/scheduled-change/cancel',
        {
          method: 'POST',
          token: enterpriseToken,
          body: {},
        }
      );
      assert.equal(cancelDowngrade.status, 200);
      assert.equal(cancelDowngrade.data.item.subscription.scheduledPlanChange, undefined);

      // 10b. Upgrade Starter -> Growth immediately unlocks Growth features
      const starterUpgrade = await apiJson<BusinessSubscriptionBundle>(
        srv.baseUrl,
        '/api/business/subscription/renew',
        {
          method: 'POST',
          token: starterToken,
          body: {
            planTier: 'growth',
            billingCycle: 'monthly',
            seatLimit: 100,
            paymentMethod: 'card',
          },
        }
      );
      assert.equal(starterUpgrade.status, 200);
      assert.equal(starterUpgrade.data.item.subscription.planTier, 'growth');

      const starterNowGrowthMonth = await apiJson(srv.baseUrl, '/api/analytics?preset=month', {
        token: starterToken,
      });
      assert.equal(starterNowGrowthMonth.status, 200);

      // 10c. Suspension & Reactivation lock/unlock access consistently (sessions revoked + login blocked until reactivated)
      const suspendRes = await apiJson(
        srv.baseUrl,
        `/api/owner/subscriptions/${encodeURIComponent(growthOrgId)}/action`,
        {
          method: 'POST',
          token: rootToken,
          body: { action: 'suspend', reason: 'Billing review hold' },
        }
      );
      assert.equal(suspendRes.status, 200);

      const lockedAnalytics = await apiJson(srv.baseUrl, '/api/analytics?preset=month', {
        token: growthToken,
      });
      assert.equal(lockedAnalytics.status, 401);

      const lockedBonus = await apiJson(srv.baseUrl, '/api/bonus/reports', {
        token: growthToken,
      });
      assert.equal(lockedBonus.status, 401);

      const suspendedLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'owner@growth.example.com', password: 'Password#1234' },
      });
      assert.equal(suspendedLogin.status, 403);

      const reactivateRes = await apiJson(
        srv.baseUrl,
        `/api/owner/subscriptions/${encodeURIComponent(growthOrgId)}/action`,
        {
          method: 'POST',
          token: rootToken,
          body: { action: 'reactivate', reason: 'Cleared billing hold' },
        }
      );
      assert.equal(reactivateRes.status, 200);

      const reactivatedLogin = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: 'owner@growth.example.com', password: 'Password#1234' },
      });
      assert.equal(reactivatedLogin.status, 200);

      const unlockedAnalytics = await apiJson(srv.baseUrl, '/api/analytics?preset=month', {
        token: reactivatedLogin.data.token,
      });
      assert.equal(unlockedAnalytics.status, 200);

      // 10d. Platform Owner Entitlement Audit & Temporary Grant + Revoke
      const entAudit = await apiJson<FeatureEntitlementAuditBundle>(
        srv.baseUrl,
        '/api/platform/entitlements/audit',
        { token: rootToken }
      );
      assert.equal(entAudit.status, 200);
      assert.equal(entAudit.data.summary.totalOrganizations, 3);
      assert.equal(entAudit.data.summary.compliantCount, 1);
      assert.equal(entAudit.data.summary.violationCount, 2);
      const entRow = entAudit.data.organizations.find((o) => o.organizationId === enterpriseOrgId);
      assert.equal(entRow?.complianceStatus, 'COMPLIANT');
      assert.equal(entRow?.openViolationsCount, 0);
      assert.ok(entAudit.data.violations.length > 0);

      // Grant temporary `enterprise_audit_logs` to Starter (now Growth) org, verify unlock, then revoke
      const preGrantAudit = await apiJson(srv.baseUrl, '/api/admin/audit-logs', {
        token: starterToken,
      });
      assert.equal(preGrantAudit.status, 403);

      const tempGrant = await apiJson<{
        grant: { id: string };
      }>(srv.baseUrl, '/api/platform/entitlement-grants', {
        method: 'POST',
        token: rootToken,
        body: {
          organizationId: starterOrgId,
          featureKey: 'enterprise_audit_logs',
          expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          reason: 'Compliance trial review',
        },
      });
      assert.equal(tempGrant.status, 201);

      const postGrantAudit = await apiJson(srv.baseUrl, '/api/admin/audit-logs', {
        token: starterToken,
      });
      assert.equal(postGrantAudit.status, 200);

      const revokeGrant = await apiJson(
        srv.baseUrl,
        `/api/platform/entitlement-grants/${encodeURIComponent(tempGrant.data.grant.id)}/revoke`,
        {
          method: 'POST',
          token: rootToken,
          body: { reason: 'Review ended' },
        }
      );
      assert.equal(revokeGrant.status, 200);

      const postRevokeAudit = await apiJson(srv.baseUrl, '/api/admin/audit-logs', {
        token: starterToken,
      });
      assert.equal(postRevokeAudit.status, 403);
    } finally {
      await srv.close();
    }
  });
});
