import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';
import type {
  BonusDashboardPayload,
  BonusDistributionRecord,
  BonusRecommendationRecord,
  BonusReportsPayload,
  EmployeeBonusSummaryPayload,
  GoalMeasurementRecord,
  PerformanceGoalRecord,
} from '../types.ts';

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
  } = {}
): Promise<{ status: number; data: T; text: string; headers: Headers }> {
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
  return { status: res.status, data, text, headers: res.headers };
}

describe('Bonus Management Module — End-to-End Governance, Calculations & Isolation', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const tempFiles: string[] = [];

  const createTempDbPath = (name: string) => {
    const p = path.join(
      os.tmpdir(),
      `focus-bonus-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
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

  it('covers budgets, rollover, department caps, quantitative/qualitative goals, verification, weighted math, excused leave, multi-stage approvals, idempotent distributions (cash/catalog/FocusCoins), CSV injection safety, employee isolation, tenant isolation, and Platform Owner privacy wall', async () => {
    const dbPath = createTempDbPath('full-suite');
    const srv = await startTestServer(dbPath);
    try {
      // 1. Bootstrap Platform Owner
      const rootRes = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          displayName: 'Platform Root',
          email: 'root@focusrewards.test',
          password: 'RootPassword#2026!',
          organizationName: 'FOCUS Platform HQ',
        },
      });
      assert.equal(rootRes.status, 201);
      const rootToken = rootRes.data.token;

      // Platform Owner Privacy Wall check on /api/bonus/dashboard
      const wallRes = await apiJson<{ error: string }>(srv.baseUrl, '/api/bonus/dashboard', {
        token: rootToken,
      });
      assert.equal(wallRes.status, 403);
      assert.equal(wallRes.data.error, 'PLATFORM_PRIVACY_WALL');

      // 2. Register Org A (EUR currency) and Org B (USD currency)
      const orgARes = await apiJson<{
        token: string;
        workspace: { organization: { id: string; currency: string }; currentUser: { id: string } };
      }>(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'Helios Engineering',
          ownerName: 'Dana Owner',
          email: 'owner@helios.test',
          password: 'OwnerPassword#2026!',
          currency: 'EUR',
          planTier: 'enterprise',
          billingCycle: 'monthly',
          seatLimit: 50,
          paymentConfirmed: true,
        },
      });
      assert.equal(orgARes.status, 201);
      const ownerToken = orgARes.data.token;
      assert.equal(orgARes.data.workspace.organization.currency, 'EUR');

      const orgBRes = await apiJson<{
        token: string;
        workspace: { organization: { id: string } };
      }>(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'Other Tenant LLC',
          ownerName: 'Bob Other',
          email: 'owner@other.test',
          password: 'OtherPassword#2026!',
          currency: 'USD',
          planTier: 'starter',
          billingCycle: 'monthly',
          seatLimit: 25,
          paymentConfirmed: true,
        },
      });
      assert.equal(orgBRes.status, 201);
      const orgBToken = orgBRes.data.token;

      // 3. Create two departments in Org A: Sales & Engineering
      const salesStructRes = await apiJson<{
        structures: Array<{ id: string; name: string }>;
      }>(srv.baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: ownerToken,
        body: { name: 'Sales Team', structureType: 'department' },
      });
      assert.equal(salesStructRes.status, 201);
      const salesDept = salesStructRes.data.structures.find((s) => s.name === 'Sales Team');
      assert.ok(salesDept);

      const engStructRes = await apiJson<{
        structures: Array<{ id: string; name: string }>;
      }>(srv.baseUrl, '/api/teacher/structures', {
        method: 'POST',
        token: ownerToken,
        body: { name: 'Engineering', structureType: 'department' },
      });
      assert.equal(engStructRes.status, 201);
      const engDept = engStructRes.data.structures.find((s) => s.name === 'Engineering');
      assert.ok(engDept);

      // 4. Create Manager (Sales-scoped), HR Admin, Employee 1 (Sales, CSV-injection test name), Employee 2 (Engineering)
      const createAndAccept = async (payload: {
        displayName: string;
        email: string;
        role: string;
        structureId?: string;
      }) => {
        const invRes = await apiJson<{
          invitation: { userId: string; token: string };
        }>(srv.baseUrl, '/api/admin/users', {
          method: 'POST',
          token: ownerToken,
          body: payload,
        });
        assert.equal(invRes.status, 201, `failed creating ${payload.email}: ${invRes.text}`);
        const accRes = await apiJson<{
          token: string;
          workspace: { currentUser: { id: string; coinsBalance: number } };
        }>(srv.baseUrl, '/api/auth/invitations/accept', {
          method: 'POST',
          body: { token: invRes.data.invitation.token, password: 'MemberPassword#2026!' },
        });
        assert.equal(accRes.status, 200);
        return {
          userId: invRes.data.invitation.userId,
          token: accRes.data.token,
          initialCoins: accRes.data.workspace.currentUser.coinsBalance,
        };
      };

      const salesManager = await createAndAccept({
        displayName: 'Maya Sales Manager',
        email: 'maya.mgr@helios.test',
        role: 'work:manager',
        structureId: salesDept.id,
      });

      const hrReviewer = await createAndAccept({
        displayName: 'Hannah HR',
        email: 'hannah.hr@helios.test',
        role: 'work:admin',
      });

      const empSales = await createAndAccept({
        displayName: '=CMD("calc") Alice',
        email: 'alice@helios.test',
        role: 'work:employee',
        structureId: salesDept.id,
      });

      const empEng = await createAndAccept({
        displayName: 'Eli Engineer',
        email: 'eli@helios.test',
        role: 'work:employee',
        structureId: engDept.id,
      });

      // 5. Configure Bonus Settings: enable HR stage + focus sessions criterion + verify weight sum validation
      const badSettings = await apiJson(srv.baseUrl, '/api/bonus/settings', {
        method: 'PATCH',
        token: ownerToken,
        body: {
          combinationWeights: {
            goalAchievementPct: 50,
            individualImprovementPct: 50,
            businessResultsPct: 50,
          },
        },
      });
      assert.equal(badSettings.status, 400);

      const goodSettings = await apiJson<{ requireHrReview: boolean }>(
        srv.baseUrl,
        '/api/bonus/settings',
        {
          method: 'PATCH',
          token: ownerToken,
          body: {
            defaultStrategy: 'goal_achievement',
            requireManagerReview: true,
            requireHrReview: true,
            hrReviewerUserIds: [hrReviewer.userId],
            requireFinalOwnerApproval: true,
            significantChangeThresholdPct: 15,
            maxAchievementCapPct: 150,
            requireQualitativeReviewer: true,
            allowFocusSessionsAsCriterion: true,
          },
        }
      );
      assert.equal(goodSettings.status, 200);
      assert.equal(goodSettings.data.requireHrReview, true);

      // 6. Budgets: Create previous month (2026-10) & current month (2026-11) with rollover, quarterly/annual limits, and separate pools
      const prevBudgetRes = await apiJson(srv.baseUrl, '/api/bonus/budgets', {
        method: 'POST',
        token: ownerToken,
        body: {
          periodMonth: '2026-10',
          monthlyLimit: 10000,
          quarterlyLimit: 30000,
          annualLimit: 100000,
          pools: { cash: 6000, giftCards: 2000, physicalRewards: 2000, focusCoins: 10000 },
          employeeMinReward: 100,
          employeeMaxReward: 5000,
          employeeMaxFocusCoins: 3000,
          rolloverPolicy: 'carry_unused_capped',
          rolloverCapAmount: 2000,
        },
      });
      assert.equal(prevBudgetRes.status, 201);

      // Oversized pools exceeding monthlyLimit should be rejected
      const badPoolRes = await apiJson(srv.baseUrl, '/api/bonus/budgets', {
        method: 'POST',
        token: ownerToken,
        body: {
          periodMonth: '2026-11',
          monthlyLimit: 5000,
          pools: { cash: 4000, giftCards: 2000, physicalRewards: 0, focusCoins: 5000 },
        },
      });
      assert.equal(badPoolRes.status, 400);

      const currBudgetRes = await apiJson<{
        budget: { id: string; rolledOverFromPrevious: number; currency: string };
        effectiveMonthlyMonetaryCap: number;
      }>(srv.baseUrl, '/api/bonus/budgets', {
        method: 'POST',
        token: ownerToken,
        body: {
          periodMonth: '2026-11',
          monthlyLimit: 10000,
          quarterlyLimit: 30000,
          annualLimit: 100000,
          pools: { cash: 6000, giftCards: 2000, physicalRewards: 2000, focusCoins: 12000 },
          employeeMinReward: 100,
          employeeMaxReward: 4000,
          employeeMaxFocusCoins: 2500,
          rolloverPolicy: 'carry_unused_capped',
          rolloverCapAmount: 2000,
        },
      });
      assert.equal(currBudgetRes.status, 201);
      assert.equal(currBudgetRes.data.budget.currency, 'EUR');
      assert.equal(currBudgetRes.data.budget.rolledOverFromPrevious, 2000);
      assert.equal(currBudgetRes.data.effectiveMonthlyMonetaryCap, 12000);
      const budgetId = currBudgetRes.data.budget.id;

      // Department sub-budget allocation: reject overspend above cash pool, accept valid split
      const overAllocRes = await apiJson(
        srv.baseUrl,
        `/api/bonus/budgets/${budgetId}/allocations`,
        {
          method: 'POST',
          token: ownerToken,
          body: {
            structureId: salesDept.id,
            cashAllocated: 99999,
            giftCardsAllocated: 0,
            physicalRewardsAllocated: 0,
            focusCoinsAllocated: 1000,
          },
        }
      );
      assert.equal(overAllocRes.status, 409);

      const salesAllocRes = await apiJson(
        srv.baseUrl,
        `/api/bonus/budgets/${budgetId}/allocations`,
        {
          method: 'POST',
          token: ownerToken,
          body: {
            structureId: salesDept.id,
            cashAllocated: 3500,
            giftCardsAllocated: 1000,
            physicalRewardsAllocated: 1000,
            focusCoinsAllocated: 5000,
          },
        }
      );
      assert.equal(salesAllocRes.status, 201);

      const engAllocRes = await apiJson(
        srv.baseUrl,
        `/api/bonus/budgets/${budgetId}/allocations`,
        {
          method: 'POST',
          token: ownerToken,
          body: {
            structureId: engDept.id,
            cashAllocated: 2500,
            giftCardsAllocated: 1000,
            physicalRewardsAllocated: 1000,
            focusCoinsAllocated: 5000,
          },
        }
      );
      assert.equal(engAllocRes.status, 201);

      // 7. Create Goals:
      // 7a. Qualitative goal without assessment method MUST fail
      const badQualGoal = await apiJson(srv.baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Code Review Leadership',
          category: 'work_quality',
          mode: 'qualitative',
          scope: 'individual',
          assignedUserId: empSales.userId,
          measurementType: 'score',
          targetValue: 5,
          measurementPeriod: '2026-11',
          deadline: '2026-11-30',
          weight: 40,
          dataSource: 'qualitative_review',
        },
      });
      assert.equal(badQualGoal.status, 400);

      // 7b. Quantitative Sales Goal for Alice (weight 60, target 100k) + confidential managerNotes
      const quantGoalRes = await apiJson<PerformanceGoalRecord>(srv.baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Q4 Net New ARR',
          description: 'Close verified enterprise deals',
          category: 'sales_revenue',
          mode: 'quantitative',
          scope: 'individual',
          assignedUserId: empSales.userId,
          measurementType: 'currency',
          unitLabel: 'EUR',
          targetValue: 100000,
          measurementPeriod: '2026-11',
          deadline: '2026-11-30',
          weight: 60,
          dataSource: 'manual',
          managerNotes: 'TOP_SECRET_MANAGER_CALIBRATION_NOTE',
        },
      });
      assert.equal(quantGoalRes.status, 201);
      const quantGoal = quantGoalRes.data;

      // 7c. Qualitative Goal for Alice (weight 40, reviewer = hrReviewer)
      const qualGoalRes = await apiJson<PerformanceGoalRecord>(srv.baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Client Executive Quality',
          category: 'customer_satisfaction',
          mode: 'qualitative',
          scope: 'individual',
          assignedUserId: empSales.userId,
          measurementType: 'score',
          unitLabel: '/5',
          targetValue: 5,
          measurementPeriod: '2026-11',
          deadline: '2026-11-30',
          weight: 40,
          dataSource: 'qualitative_review',
          qualitativeAssessmentMethod: 'Structured 5-point client rubric reviewed by HR',
          qualitativeReviewerId: hrReviewer.userId,
        },
      });
      assert.equal(qualGoalRes.status, 201);
      const qualGoal = qualGoalRes.data;

      // 7d. Excused-leave goal for Alice (must be excluded without zero penalty)
      const excusedGoalRes = await apiJson<PerformanceGoalRecord>(srv.baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Trade Show Attendance',
          category: 'project_completion',
          mode: 'quantitative',
          scope: 'individual',
          assignedUserId: empSales.userId,
          measurementType: 'count',
          targetValue: 2,
          measurementPeriod: '2026-11',
          deadline: '2026-11-30',
          weight: 20,
          dataSource: 'manual',
        },
      });
      assert.equal(excusedGoalRes.status, 201);

      // Update excused goal: missing changeReason must fail (400)
      const badRevRes = await apiJson(
        srv.baseUrl,
        `/api/bonus/goals/${excusedGoalRes.data.id}`,
        {
          method: 'PATCH',
          token: ownerToken,
          body: { status: 'excused_leave' },
        }
      );
      assert.equal(badRevRes.status, 400);

      const goodRevRes = await apiJson<{
        goal: PerformanceGoalRecord;
        revision: { version: number; reason: string };
      }>(srv.baseUrl, `/api/bonus/goals/${excusedGoalRes.data.id}`, {
        method: 'PATCH',
        token: ownerToken,
        body: {
          status: 'excused_leave',
          excusedReason: 'Approved medical leave during trade show week',
          changeReason: 'HR approved medical leave exclusion',
        },
      });
      assert.equal(goodRevRes.status, 200);
      assert.equal(goodRevRes.data.goal.version, 2);
      assert.equal(goodRevRes.data.goal.status, 'excused_leave');

      // 7e. Team-scoped manager trying to create goal for Engineering (outside Sales) MUST be blocked (403)
      const outOfScopeGoalRes = await apiJson(srv.baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: salesManager.token,
        body: {
          name: 'Unauthorized Eng Goal',
          category: 'productivity_output',
          mode: 'quantitative',
          scope: 'individual',
          assignedUserId: empEng.userId,
          measurementType: 'count',
          targetValue: 10,
          measurementPeriod: '2026-11',
          deadline: '2026-11-30',
          weight: 50,
          dataSource: 'manual',
        },
      });
      assert.equal(outOfScopeGoalRes.status, 403);

      // 7f. Quantitative Goal for Eli (Engineering)
      const engGoalRes = await apiJson<PerformanceGoalRecord>(srv.baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Platform Uptime Reliability',
          category: 'reliability_deadlines',
          mode: 'quantitative',
          scope: 'individual',
          assignedUserId: empEng.userId,
          measurementType: 'percentage',
          unitLabel: '%',
          targetValue: 100,
          measurementPeriod: '2026-11',
          deadline: '2026-11-30',
          weight: 100,
          dataSource: 'manual',
        },
      });
      assert.equal(engGoalRes.status, 201);

      // 8. Record & Verify Measurements
      // Alice Quant: 120,000 / 100,000 = 120% (capped at 150%)
      const mQuantRes = await apiJson<GoalMeasurementRecord>(
        srv.baseUrl,
        `/api/bonus/goals/${quantGoal.id}/measurements`,
        {
          method: 'POST',
          token: salesManager.token,
          body: {
            employeeUserId: empSales.userId,
            measuredValue: 120000,
            evidenceSummary: 'CRM closed-won ledger verified report #44',
          },
        }
      );
      assert.equal(mQuantRes.status, 201);
      assert.equal(mQuantRes.data.verificationStatus, 'pending');

      const vQuantRes = await apiJson<GoalMeasurementRecord>(
        srv.baseUrl,
        `/api/bonus/measurements/${mQuantRes.data.id}/verify`,
        {
          method: 'POST',
          token: salesManager.token,
          body: { decision: 'verified', verificationNote: 'Matches finance export' },
        }
      );
      assert.equal(vQuantRes.status, 200);
      assert.equal(vQuantRes.data.verificationStatus, 'verified');

      // Alice Qual: 4.5 / 5 = 90%. Must require designated reviewer (salesManager should be rejected 403!)
      const mQualRes = await apiJson<GoalMeasurementRecord>(
        srv.baseUrl,
        `/api/bonus/goals/${qualGoal.id}/measurements`,
        {
          method: 'POST',
          token: salesManager.token,
          body: {
            employeeUserId: empSales.userId,
            measuredValue: 4.5,
            evidenceSummary: 'Q4 client feedback interviews',
            rubricAssessment: '4.5/5 across responsiveness, accuracy, escalation quality',
          },
        }
      );
      assert.equal(mQualRes.status, 201);
      assert.equal(mQualRes.data.verificationStatus, 'pending'); // never auto-verified

      const wrongReviewerRes = await apiJson(
        srv.baseUrl,
        `/api/bonus/measurements/${mQualRes.data.id}/verify`,
        {
          method: 'POST',
          token: salesManager.token,
          body: { decision: 'verified' },
        }
      );
      assert.equal(wrongReviewerRes.status, 403);

      const rightReviewerRes = await apiJson<GoalMeasurementRecord>(
        srv.baseUrl,
        `/api/bonus/measurements/${mQualRes.data.id}/verify`,
        {
          method: 'POST',
          token: hrReviewer.token,
          body: { decision: 'verified', verificationNote: 'Rubric validated by HR' },
        }
      );
      assert.equal(rightReviewerRes.status, 200);

      // Eli Eng measurement: 100 / 100 = 100%
      const mEngRes = await apiJson<GoalMeasurementRecord>(
        srv.baseUrl,
        `/api/bonus/goals/${engGoalRes.data.id}/measurements`,
        {
          method: 'POST',
          token: ownerToken,
          body: {
            employeeUserId: empEng.userId,
            measuredValue: 100,
            evidenceSummary: 'Monthly uptime SLA report 99.99%',
          },
        }
      );
      assert.equal(mEngRes.status, 201);
      const vEngRes = await apiJson(
        srv.baseUrl,
        `/api/bonus/measurements/${mEngRes.data.id}/verify`,
        {
          method: 'POST',
          token: ownerToken,
          body: { decision: 'verified' },
        }
      );
      assert.equal(vEngRes.status, 200);

      // Verify transparent weighted score for Alice:
      // (120 * 60 + 90 * 40) / (60 + 40) = (7200 + 3600) / 100 = 108% (excused goal excluded without zero penalty!)
      const dashRes = await apiJson<BonusDashboardPayload>(
        srv.baseUrl,
        '/api/bonus/dashboard?periodMonth=2026-11',
        { token: ownerToken }
      );
      assert.equal(dashRes.status, 200);
      const alicePerf = dashRes.data.employeePerformance.find((e) => e.userId === empSales.userId);
      assert.ok(alicePerf);
      assert.equal(alicePerf.weightedCompletionPct, 108);
      assert.equal(alicePerf.excusedGoalsCount, 1);

      // 9. Generate Cash Recommendations (advisory only — starts in manager_review)
      const genCashRes = await apiJson<{
        recommendations: BonusRecommendationRecord[];
      }>(srv.baseUrl, '/api/bonus/recommendations/generate', {
        method: 'POST',
        token: ownerToken,
        body: {
          periodMonth: '2026-11',
          strategy: 'goal_achievement',
          defaultRewardType: 'cash',
        },
      });
      assert.equal(genCashRes.status, 201);
      const aliceCashRec = genCashRes.data.recommendations.find(
        (r) => r.employeeUserId === empSales.userId
      );
      const eliCashRec = genCashRes.data.recommendations.find(
        (r) => r.employeeUserId === empEng.userId
      );
      assert.ok(aliceCashRec && eliCashRec);
      assert.equal(aliceCashRec.status, 'manager_review');
      assert.equal(aliceCashRec.currentStage, 'manager');
      assert.ok(aliceCashRec.recommendedAmount > 0);
      assert.ok(aliceCashRec.fairnessChecks.length > 0);

      // 10. Multi-Stage Approvals & Security Checks:
      // 10a. Sales Manager CANNOT review Eli (Engineering) -> 403
      const crossTeamReview = await apiJson(
        srv.baseUrl,
        `/api/bonus/recommendations/${eliCashRec.id}/review`,
        {
          method: 'POST',
          token: salesManager.token,
          body: { action: 'approve', comment: 'Trying out of scope' },
        }
      );
      assert.equal(crossTeamReview.status, 403);

      // 10b. Significant modification (>15%) without comment MUST fail (400)
      const noRationaleMod = await apiJson(
        srv.baseUrl,
        `/api/bonus/recommendations/${aliceCashRec.id}/review`,
        {
          method: 'POST',
          token: salesManager.token,
          body: {
            action: 'modify_amount',
            modifiedAmount: Math.round(aliceCashRec.proposedAmount * 1.4),
          },
        }
      );
      assert.equal(noRationaleMod.status, 400);

      // 10c. Manager approves Alice with confidential internal notes -> moves to HR review
      const mgrApproveRes = await apiJson<{ recommendation: BonusRecommendationRecord }>(
        srv.baseUrl,
        `/api/bonus/recommendations/${aliceCashRec.id}/review`,
        {
          method: 'POST',
          token: salesManager.token,
          body: {
            action: 'approve',
            comment: 'Strong Q4 execution',
            internalManagerNotes: 'CONFIDENTIAL_CALIBRATION_PEER_NOTE',
            idempotencyKey: 'mgr-approve-alice-1',
          },
        }
      );
      assert.equal(mgrApproveRes.status, 200);
      assert.equal(mgrApproveRes.data.recommendation.status, 'hr_review');
      assert.equal(mgrApproveRes.data.recommendation.currentStage, 'hr');

      // Idempotent duplicate manager approval returns the exact same step without advancing stage
      const dupMgrApprove = await apiJson<{
        recommendation: BonusRecommendationRecord;
        approvalStep: { id: string };
      }>(
        srv.baseUrl,
        `/api/bonus/recommendations/${aliceCashRec.id}/review`,
        {
          method: 'POST',
          token: salesManager.token,
          body: {
            action: 'approve',
            idempotencyKey: 'mgr-approve-alice-1',
          },
        }
      );
      assert.equal(dupMgrApprove.status, 200);
      assert.equal(dupMgrApprove.data.recommendation.currentStage, 'hr');
      assert.equal(
        dupMgrApprove.data.approvalStep.id,
        (mgrApproveRes.data as unknown as { approvalStep: { id: string } }).approvalStep.id
      );

      // 10d. HR reviews Alice -> moves to Final Approval
      const hrApproveRes = await apiJson<{ recommendation: BonusRecommendationRecord }>(
        srv.baseUrl,
        `/api/bonus/recommendations/${aliceCashRec.id}/review`,
        {
          method: 'POST',
          token: hrReviewer.token,
          body: { action: 'approve', comment: 'HR fairness verified' },
        }
      );
      assert.equal(hrApproveRes.status, 200);
      assert.equal(hrApproveRes.data.recommendation.currentStage, 'final');

      // 10e. Manager CANNOT perform final financial approval -> 403
      const mgrFinalTry = await apiJson(
        srv.baseUrl,
        `/api/bonus/recommendations/${aliceCashRec.id}/review`,
        {
          method: 'POST',
          token: salesManager.token,
          body: { action: 'approve', comment: 'Manager attempting final approval' },
        }
      );
      assert.equal(mgrFinalTry.status, 403);

      // 10f. Owner performs Final Approval -> approved
      const ownerFinalRes = await apiJson<{ recommendation: BonusRecommendationRecord }>(
        srv.baseUrl,
        `/api/bonus/recommendations/${aliceCashRec.id}/review`,
        {
          method: 'POST',
          token: ownerToken,
          body: { action: 'approve', comment: 'Owner final approval granted' },
        }
      );
      assert.equal(ownerFinalRes.status, 200);
      assert.equal(ownerFinalRes.data.recommendation.status, 'approved');

      // 11. Idempotent Distribution (Cash) + CSV Formula Injection Protection + Paid Status
      const distCashRes = await apiJson<BonusDistributionRecord>(
        srv.baseUrl,
        `/api/bonus/recommendations/${aliceCashRec.id}/distribute`,
        {
          method: 'POST',
          token: ownerToken,
          body: { idempotencyKey: 'dist-cash-alice-1' },
        }
      );
      assert.equal(distCashRes.status, 201);
      assert.equal(distCashRes.data.payoutStatus, 'issued');

      // Duplicate distribution MUST fail (409)
      const dupDistRes = await apiJson(
        srv.baseUrl,
        `/api/bonus/recommendations/${aliceCashRec.id}/distribute`,
        {
          method: 'POST',
          token: ownerToken,
          body: { idempotencyKey: 'dist-cash-alice-2' },
        }
      );
      assert.equal(dupDistRes.status, 409);

      // Payroll CSV export neutralizes leading '=' formula injection in Alice's displayName
      const payrollCsvRes = await apiJson(srv.baseUrl, '/api/bonus/payroll/export', {
        method: 'POST',
        token: ownerToken,
        body: { periodMonth: '2026-11', format: 'csv', markExported: true },
      });
      assert.equal(payrollCsvRes.status, 200);
      assert.ok(payrollCsvRes.text.includes("'=CMD("), 'CSV must neutralize leading = formula');

      // Mark Paid with wire reference
      const markPaidRes = await apiJson<BonusDistributionRecord>(
        srv.baseUrl,
        `/api/bonus/distributions/${distCashRes.data.id}/status`,
        {
          method: 'PATCH',
          token: ownerToken,
          body: { payoutStatus: 'paid', paymentReference: 'SEPA-2026-11-9001' },
        }
      );
      assert.equal(markPaidRes.status, 200);
      assert.equal(markPaidRes.data.payoutStatus, 'paid');
      assert.equal(markPaidRes.data.paymentReference, 'SEPA-2026-11-9001');

      // 12. FocusCoins Bonus Distribution (separate from cash -> credits existing ledger with source='bonus_award')
      const genCoinsRes = await apiJson<{ recommendations: BonusRecommendationRecord[] }>(
        srv.baseUrl,
        '/api/bonus/recommendations/generate',
        {
          method: 'POST',
          token: ownerToken,
          body: {
            periodMonth: '2026-11',
            strategy: 'goal_achievement',
            defaultRewardType: 'focus_coins',
            structureId: salesDept.id,
          },
        }
      );
      assert.equal(genCoinsRes.status, 201);
      const aliceCoinsRec = genCoinsRes.data.recommendations[0];
      assert.ok(aliceCoinsRec && aliceCoinsRec.proposedCoins > 0);
      // Owner approves through stages
      await apiJson(srv.baseUrl, `/api/bonus/recommendations/${aliceCoinsRec.id}/review`, {
        method: 'POST',
        token: ownerToken,
        body: { action: 'approve' },
      });
      await apiJson(srv.baseUrl, `/api/bonus/recommendations/${aliceCoinsRec.id}/review`, {
        method: 'POST',
        token: hrReviewer.token,
        body: { action: 'approve' },
      });
      await apiJson(srv.baseUrl, `/api/bonus/recommendations/${aliceCoinsRec.id}/review`, {
        method: 'POST',
        token: ownerToken,
        body: { action: 'approve' },
      });
      const distCoinsRes = await apiJson<BonusDistributionRecord>(
        srv.baseUrl,
        `/api/bonus/recommendations/${aliceCoinsRec.id}/distribute`,
        {
          method: 'POST',
          token: ownerToken,
          body: { idempotencyKey: 'dist-coins-alice' },
        }
      );
      assert.equal(distCoinsRes.status, 201);
      assert.equal(distCoinsRes.data.payoutStatus, 'credited');
      assert.ok(distCoinsRes.data.ledgerEntryId);

      // Confirm Alice's workspace balance and ledger reflect the FocusCoins bonus_award
      const aliceWs = await apiJson<{
        currentUser: { coinsBalance: number };
        myLedger: Array<{ id: string; source: string; delta: number }>;
      }>(srv.baseUrl, '/api/workspace', { token: empSales.token });
      assert.equal(aliceWs.status, 200);
      assert.equal(
        aliceWs.data.currentUser.coinsBalance,
        empSales.initialCoins + distCoinsRes.data.focusCoinsAmount
      );
      assert.ok(
        aliceWs.data.myLedger.some(
          (l) => l.id === distCoinsRes.data.ledgerEntryId && l.source === 'bonus_award'
        )
      );

      // 13. Catalog Gift Card Bonus Distribution -> reuses existing storeItems & redemptions with stock decrement
      const storeItemRes = await apiJson<{
        storeItems: Array<{ id: string; title: string; stock: number }>;
      }>(srv.baseUrl, '/api/admin/store/items', {
        method: 'POST',
        token: ownerToken,
        body: {
          title: 'Premium Dining Gift Card',
          description: 'Fine dining corporate voucher',
          category: 'Gift Cards',
          coinCost: 500,
          stock: 10,
          recordedCostUsd: 250,
          benefitType: 'employer_funded',
          employerApproved: true,
        },
      });
      assert.equal(storeItemRes.status, 201);
      const giftItem = storeItemRes.data.storeItems.find(
        (i) => i.title === 'Premium Dining Gift Card'
      );
      assert.ok(giftItem);

      const genGiftRes = await apiJson<{ recommendations: BonusRecommendationRecord[] }>(
        srv.baseUrl,
        '/api/bonus/recommendations/generate',
        {
          method: 'POST',
          token: ownerToken,
          body: {
            periodMonth: '2026-11',
            strategy: 'goal_achievement',
            defaultRewardType: 'gift_card',
            rewardStoreItemId: giftItem.id,
            structureId: engDept.id,
          },
        }
      );
      assert.equal(genGiftRes.status, 201);
      const eliGiftRec = genGiftRes.data.recommendations[0];
      await apiJson(srv.baseUrl, `/api/bonus/recommendations/${eliGiftRec.id}/review`, {
        method: 'POST',
        token: ownerToken,
        body: { action: 'approve' },
      });
      await apiJson(srv.baseUrl, `/api/bonus/recommendations/${eliGiftRec.id}/review`, {
        method: 'POST',
        token: hrReviewer.token,
        body: { action: 'approve' },
      });
      await apiJson(srv.baseUrl, `/api/bonus/recommendations/${eliGiftRec.id}/review`, {
        method: 'POST',
        token: ownerToken,
        body: { action: 'approve' },
      });
      const distGiftRes = await apiJson<BonusDistributionRecord>(
        srv.baseUrl,
        `/api/bonus/recommendations/${eliGiftRec.id}/distribute`,
        {
          method: 'POST',
          token: ownerToken,
          body: {
            idempotencyKey: 'dist-gift-eli',
            redemptionConditions: 'Valid at partner restaurants within 12 months',
          },
        }
      );
      assert.equal(distGiftRes.status, 201);
      assert.ok(distGiftRes.data.redemptionId);
      assert.ok(distGiftRes.data.redemptionCode?.startsWith('BNS-'));

      // Check stock decremented from 10 -> 9
      const ownerWs = await apiJson<{
        storeItems: Array<{ id: string; stock: number }>;
      }>(srv.baseUrl, '/api/workspace', { token: ownerToken });
      const updatedGift = ownerWs.data.storeItems.find((i) => i.id === giftItem.id);
      assert.equal(updatedGift?.stock, 9);

      // 14. Employee Data Isolation Checks
      // Employee blocked from all Bonus Management admin endpoints
      const empDashTry = await apiJson(srv.baseUrl, '/api/bonus/dashboard', {
        token: empSales.token,
      });
      assert.equal(empDashTry.status, 403);

      const empBudgetTry = await apiJson(srv.baseUrl, '/api/bonus/budgets', {
        method: 'POST',
        token: empSales.token,
        body: { periodMonth: '2026-11', monthlyLimit: 1, pools: { cash: 1, giftCards: 0, physicalRewards: 0, focusCoins: 0 } },
      });
      assert.equal(empBudgetTry.status, 403);

      // Employee /api/bonus/my-summary returns ONLY own goals & approved rewards and strips confidential notes
      const mySummaryRes = await apiJson<EmployeeBonusSummaryPayload>(
        srv.baseUrl,
        '/api/bonus/my-summary?periodMonth=2026-11',
        { token: empSales.token }
      );
      assert.equal(mySummaryRes.status, 200);
      assert.equal(mySummaryRes.data.approvedRewards.length, 2); // Cash + FocusCoins
      assert.ok(!mySummaryRes.text.includes('TOP_SECRET_MANAGER_CALIBRATION_NOTE'));
      assert.ok(!mySummaryRes.text.includes('CONFIDENTIAL_CALIBRATION_PEER_NOTE'));
      assert.ok(!mySummaryRes.text.includes('Eli Engineer'));
      assert.ok(!mySummaryRes.text.includes('Premium Dining Gift Card'));

      // 15. Multi-Tenant Isolation: Org B cannot see or touch Org A's bonus entities
      const orgBDash = await apiJson<BonusDashboardPayload>(
        srv.baseUrl,
        '/api/bonus/dashboard?periodMonth=2026-11',
        { token: orgBToken }
      );
      assert.equal(orgBDash.status, 200);
      assert.equal(orgBDash.data.goals.length, 0);
      assert.equal(orgBDash.data.distributions.length, 0);
      assert.equal(orgBDash.data.currency, 'USD');

      const crossTenantGoalPatch = await apiJson(
        srv.baseUrl,
        `/api/bonus/goals/${quantGoal.id}`,
        {
          method: 'PATCH',
          token: orgBToken,
          body: { targetValue: 1, changeReason: 'Cross tenant attack' },
        }
      );
      assert.equal(crossTenantGoalPatch.status, 404);

      const crossTenantDist = await apiJson(
        srv.baseUrl,
        `/api/bonus/distributions/${distCashRes.data.id}/status`,
        {
          method: 'PATCH',
          token: orgBToken,
          body: { payoutStatus: 'paid' },
        }
      );
      assert.equal(crossTenantDist.status, 404);

      // 16. Reports, Forecast, Export, and Hash-Chained Audit Trail
      const reportsRes = await apiJson<BonusReportsPayload>(
        srv.baseUrl,
        '/api/bonus/reports?startMonth=2026-10&endMonth=2026-11',
        { token: ownerToken }
      );
      assert.equal(reportsRes.status, 200);
      assert.equal(reportsRes.data.historicalAllocations.length, 3);
      assert.ok(reportsRes.data.budgetForecast.projectedAnnualSpend > 0);

      const reportCsvRes = await apiJson(
        srv.baseUrl,
        '/api/bonus/reports/export?format=csv&startMonth=2026-10&endMonth=2026-11',
        { token: ownerToken }
      );
      assert.equal(reportCsvRes.status, 200);
      assert.ok(reportCsvRes.text.includes('"Period","Employee","Department"'));

      const finalDashRes = await apiJson<BonusDashboardPayload>(
        srv.baseUrl,
        '/api/bonus/dashboard?periodMonth=2026-11',
        { token: ownerToken }
      );
      assert.equal(finalDashRes.status, 200);
      assert.ok(finalDashRes.data.auditEvents.length >= 10);
      // Verify monotonic hash chain linking
      const asc = [...finalDashRes.data.auditEvents].sort((a, b) => a.sequence - b.sequence);
      for (let i = 1; i < asc.length; i++) {
        assert.equal(asc[i].prevHash, asc[i - 1].entryHash);
      }
    } finally {
      await srv.close();
    }
  });

  it('verifies missing measurement exclusion (no zero penalty), verified Focus Sessions criterion sync, configured_combination strategy, and approval return/verification/rejection actions', async () => {
    const dbPath = createTempDbPath('focus-sync-and-workflows');
    const srv = await startTestServer(dbPath);
    try {
      const rootRes = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          displayName: 'Platform Root',
          email: 'root2@focusrewards.test',
          password: 'RootPassword#2026!',
          organizationName: 'FOCUS Platform HQ 2',
        },
      });
      assert.equal(rootRes.status, 201);

      const orgRes = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'Apex Focus Org',
          ownerName: 'Omer Owner',
          email: 'omer@apex.test',
          password: 'OwnerPassword#2026!',
          currency: 'USD',
          planTier: 'growth',
          billingCycle: 'monthly',
          seatLimit: 50,
          paymentConfirmed: true,
        },
      });
      assert.equal(orgRes.status, 201);
      const ownerToken = orgRes.data.token;

      const invRes = await apiJson<{ invitation: { userId: string; token: string } }>(
        srv.baseUrl,
        '/api/admin/users',
        {
          method: 'POST',
          token: ownerToken,
          body: { displayName: 'Noa Member', email: 'noa@apex.test', role: 'work:employee' },
        }
      );
      assert.equal(invRes.status, 201);
      const accRes = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/invitations/accept', {
        method: 'POST',
        body: { token: invRes.data.invitation.token, password: 'MemberPassword#2026!' },
      });
      assert.equal(accRes.status, 200);
      const empId = invRes.data.invitation.userId;

      const period = new Date().toISOString().slice(0, 7);

      // Enable focus sessions criterion
      const setRes = await apiJson(srv.baseUrl, '/api/bonus/settings', {
        method: 'PATCH',
        token: ownerToken,
        body: {
          defaultStrategy: 'configured_combination',
          combinationWeights: {
            goalAchievementPct: 60,
            individualImprovementPct: 20,
            businessResultsPct: 20,
          },
          allowFocusSessionsAsCriterion: true,
        },
      });
      assert.equal(setRes.status, 200);

      // Create budget
      const budRes = await apiJson(srv.baseUrl, '/api/bonus/budgets', {
        method: 'POST',
        token: ownerToken,
        body: {
          periodMonth: period,
          monthlyLimit: 5000,
          pools: { cash: 5000, giftCards: 0, physicalRewards: 0, focusCoins: 5000 },
          employeeMinReward: 50,
          employeeMaxReward: 2500,
        },
      });
      assert.equal(budRes.status, 201);

      // Goal 1: Completed manual goal (80 / 100 = 80%)
      const g1 = await apiJson<PerformanceGoalRecord>(srv.baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Sprint Delivery',
          category: 'project_completion',
          mode: 'quantitative',
          scope: 'individual',
          assignedUserId: empId,
          measurementType: 'percentage',
          targetValue: 100,
          measurementPeriod: period,
          deadline: `${period}-28`,
          weight: 50,
          dataSource: 'manual',
        },
      });
      assert.equal(g1.status, 201);

      // Goal 2: Unmeasured goal (must NOT be penalized as 0%)
      const g2 = await apiJson<PerformanceGoalRecord>(srv.baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Quarterly Audit Quality',
          category: 'work_quality',
          mode: 'quantitative',
          scope: 'individual',
          assignedUserId: empId,
          measurementType: 'score',
          targetValue: 10,
          measurementPeriod: period,
          deadline: `${period}-28`,
          weight: 30,
          dataSource: 'manual',
        },
      });
      assert.equal(g2.status, 201);

      // Goal 3: Focus Sessions criterion goal
      const g3 = await apiJson<PerformanceGoalRecord>(srv.baseUrl, '/api/bonus/goals', {
        method: 'POST',
        token: ownerToken,
        body: {
          name: 'Deep Focus Sessions Criterion',
          category: 'verified_focus_sessions',
          mode: 'quantitative',
          scope: 'individual',
          assignedUserId: empId,
          measurementType: 'focus_minutes',
          targetValue: 120,
          measurementPeriod: period,
          deadline: `${period}-28`,
          weight: 20,
          dataSource: 'focus_sessions',
        },
      });
      assert.equal(g3.status, 201);

      // Sync focus sessions measurement (0 real minutes since no sessions run -> pending verification)
      const syncFocusRes = await apiJson<GoalMeasurementRecord>(
        srv.baseUrl,
        `/api/bonus/goals/${g3.data.id}/measurements`,
        {
          method: 'POST',
          token: ownerToken,
          body: { employeeUserId: empId, syncFromFocusSessions: true },
        }
      );
      assert.equal(syncFocusRes.status, 201);
      assert.equal(syncFocusRes.data.dataSource, 'focus_sessions');
      assert.equal(syncFocusRes.data.measuredValue, 0);

      // Measure & verify only Goal 1 (80%)
      const m1 = await apiJson<GoalMeasurementRecord>(
        srv.baseUrl,
        `/api/bonus/goals/${g1.data.id}/measurements`,
        {
          method: 'POST',
          token: ownerToken,
          body: {
            employeeUserId: empId,
            measuredValue: 80,
            evidenceSummary: 'Sprint board verified completion',
          },
        }
      );
      assert.equal(m1.status, 201);
      const v1 = await apiJson(srv.baseUrl, `/api/bonus/measurements/${m1.data.id}/verify`, {
        method: 'POST',
        token: ownerToken,
        body: { decision: 'verified' },
      });
      assert.equal(v1.status, 200);

      // Weighted score must be 80% (NOT diluted to 40% by unmeasured g2 or pending g3!)
      const dash = await apiJson<BonusDashboardPayload>(
        srv.baseUrl,
        `/api/bonus/dashboard?periodMonth=${period}`,
        { token: ownerToken }
      );
      assert.equal(dash.status, 200);
      const noaPerf = dash.data.employeePerformance.find((e) => e.userId === empId);
      assert.ok(noaPerf);
      assert.equal(noaPerf.weightedCompletionPct, 80);
      assert.equal(noaPerf.missingMeasurementCount, 1);
      assert.equal(noaPerf.pendingVerificationCount, 1);

      // Generate configured_combination recommendation and test request_verification, return_for_revision, reject
      const gen = await apiJson<{ recommendations: BonusRecommendationRecord[] }>(
        srv.baseUrl,
        '/api/bonus/recommendations/generate',
        {
          method: 'POST',
          token: ownerToken,
          body: {
            periodMonth: period,
            strategy: 'configured_combination',
            defaultRewardType: 'cash',
          },
        }
      );
      assert.equal(gen.status, 201);
      const rec = gen.data.recommendations[0];
      assert.ok(rec);

      const reqVerif = await apiJson<{ recommendation: BonusRecommendationRecord }>(
        srv.baseUrl,
        `/api/bonus/recommendations/${rec.id}/review`,
        {
          method: 'POST',
          token: ownerToken,
          body: { action: 'request_verification', comment: 'Please verify audit goal first' },
        }
      );
      assert.equal(reqVerif.status, 200);
      assert.equal(reqVerif.data.recommendation.status, 'verification_requested');

      const retRev = await apiJson<{ recommendation: BonusRecommendationRecord }>(
        srv.baseUrl,
        `/api/bonus/recommendations/${rec.id}/review`,
        {
          method: 'POST',
          token: ownerToken,
          body: { action: 'return_for_revision', comment: 'Adjust amount before final review' },
        }
      );
      assert.equal(retRev.status, 200);
      assert.equal(retRev.data.recommendation.status, 'returned_for_revision');

      const rej = await apiJson<{ recommendation: BonusRecommendationRecord }>(
        srv.baseUrl,
        `/api/bonus/recommendations/${rec.id}/review`,
        {
          method: 'POST',
          token: ownerToken,
          body: { action: 'reject', comment: 'Deferred to next quarter' },
        }
      );
      assert.equal(rej.status, 200);
      assert.equal(rej.data.recommendation.status, 'rejected');
    } finally {
      await srv.close();
    }
  });
});
