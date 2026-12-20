import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';
import { BusinessForecastService } from '../businessForecastService.ts';
import { BusinessRoiService } from '../businessRoiService.ts';
import { createJsonFileDatabase } from '../persistentStore.ts';
import { createInitialFocusDatabase } from '../seedData.ts';
import { SmartNotificationsService } from '../smartNotificationsService.ts';
import type {
  BusinessPerformanceForecastPayload,
  BusinessRoiDashboardPayload,
  CompetitiveGoalAssignmentRecord,
  CompetitiveGoalRecord,
  FocusDatabaseSchema,
  SmartNotificationsPayload,
} from '../types.ts';

const TEST_STRONG_SECRET = 'r7Q#mK9pL2vX5nZ8wB4tY1cF6jH3dG0sA8eU2qW';

interface RunningTestServer {
  baseUrl: string;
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
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

async function apiReq<T = Record<string, unknown>>(
  baseUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T; rawText: string; rawBytes: Uint8Array; contentType: string }> {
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
  const rawBytes = new Uint8Array(await res.arrayBuffer());
  const rawText = new TextDecoder('utf-8').decode(rawBytes);
  let data = {} as T;
  try {
    data = JSON.parse(rawText) as T;
  } catch {
    data = {} as T;
  }
  return {
    status: res.status,
    data,
    rawText,
    rawBytes,
    contentType: res.headers.get('content-type') ?? '',
  };
}

function makeGoal(
  overrides: Partial<CompetitiveGoalRecord> & Pick<CompetitiveGoalRecord, 'id' | 'organizationId' | 'title' | 'deadlineAt' | 'createdAt'>
): CompetitiveGoalRecord {
  return {
    domain: 'work',
    description: 'Goal description',
    requirements: 'Clear requirements',
    qualityStandards: 'High accuracy',
    completionCriteria: 'Verified deliverable',
    assignmentScope: 'team',
    distributionMode: 'individual',
    scoring: {
      qualityWeightPct: 50,
      speedWeightPct: 30,
      deadlineWeightPct: 20,
      baseCoins: 100,
      maxQualityBonusCoins: 50,
      maxSpeedBonusCoins: 30,
      deadlineBonusCoins: 20,
      rank1BonusCoins: 0,
      rank2BonusCoins: 0,
      rank3BonusCoins: 0,
      minQualityForSpeedBonus: 70,
    },
    allowPause: true,
    status: 'active',
    createdById: 'usr-owner-a',
    createdByName: 'Alice Owner',
    updatedAt: overrides.createdAt,
    ...overrides,
  };
}

function makeAssignment(
  overrides: Partial<CompetitiveGoalAssignmentRecord> &
    Pick<
      CompetitiveGoalAssignmentRecord,
      'id' | 'goalId' | 'organizationId' | 'userId' | 'userName' | 'assignedAt' | 'status'
    >
): CompetitiveGoalAssignmentRecord {
  return {
    totalElapsedSeconds: 0,
    totalPausedSeconds: 0,
    activeWorkingSeconds: 0,
    isLate: false,
    submissionCount: 0,
    baseCoinsAwarded: 0,
    qualityBonusAwarded: 0,
    speedBonusEligible: false,
    speedBonusAwarded: 0,
    deadlineBonusAwarded: 0,
    rankingBonusAwarded: 0,
    coinsAwarded: 0,
    rewardIssued: false,
    createdAt: overrides.assignedAt,
    updatedAt: overrides.assignedAt,
    ...overrides,
  } as CompetitiveGoalAssignmentRecord;
}

function seedThreeModulesFixture(db: FocusDatabaseSchema) {
  const orgId = 'org-tm-a';
  const otherOrgId = 'org-tm-b';
  const createdAt = '2026-09-01T08:00:00.000Z';

  db.organizations.push(
    {
      id: orgId,
      name: 'Apex Analytics Co',
      domain: 'work',
      ageGroupTier: 'university_adult',
      tagline: 'Measured Growth',
      countryCode: 'US',
      currency: 'USD',
      timezone: 'UTC',
      brandAccent: '#D4AF37',
      subscriptionPlan: 'Enterprise',
      subscriptionStatus: 'active',
      monthlyPriceEstimate: 250,
      seatLimit: 50,
      pointsConfig: {
        pointsPerMinute: 1,
        dailyGoalBonus: 20,
        welcomeBonus: 0,
        requireReasonOnDeduct: true,
      },
      securityConfig: {
        allowSelfRegistration: false,
        sessionLockEnforced: true,
        strictPrivacyD308: true,
      },
      interruptionPolicy: {
        mode: 'pause_and_register',
        gracePeriodSeconds: 30,
        maxInterruptionsPerSession: 3,
        autoCloseOnExceeded: false,
      },
      createdAt,
    },
    {
      id: otherOrgId,
      name: 'Rival Corp B',
      domain: 'work',
      ageGroupTier: 'university_adult',
      tagline: 'Other Org',
      countryCode: 'US',
      currency: 'USD',
      timezone: 'UTC',
      brandAccent: '#D4AF37',
      subscriptionPlan: 'Starter',
      subscriptionStatus: 'active',
      monthlyPriceEstimate: 99,
      seatLimit: 10,
      pointsConfig: {
        pointsPerMinute: 1,
        dailyGoalBonus: 10,
        welcomeBonus: 0,
        requireReasonOnDeduct: true,
      },
      securityConfig: {
        allowSelfRegistration: false,
        sessionLockEnforced: true,
        strictPrivacyD308: true,
      },
      interruptionPolicy: {
        mode: 'pause_and_register',
        gracePeriodSeconds: 30,
        maxInterruptionsPerSession: 3,
        autoCloseOnExceeded: false,
      },
      createdAt,
    }
  );

  db.structures.push(
    {
      id: 'st-alpha',
      organizationId: orgId,
      domain: 'work',
      name: '=SUM(1+1) Alpha Ops',
      structureType: 'team',
      leadUserId: 'usr-mgr-a',
      active: true,
      participantCount: 3,
      weeklyAggregateMinutes: 0,
      goalParticipationRate: 0,
      healthyBreakRate: 0,
      createdAt,
    },
    {
      id: 'st-beta',
      organizationId: orgId,
      domain: 'work',
      name: 'Beta Delivery',
      structureType: 'team',
      leadUserId: 'usr-mgr-b',
      active: true,
      participantCount: 2,
      weeklyAggregateMinutes: 0,
      goalParticipationRate: 0,
      healthyBreakRate: 0,
      createdAt,
    }
  );

  const mkUser = (
    id: string,
    org: string,
    role: FocusDatabaseSchema['users'][number]['role'],
    displayName: string,
    email: string,
    structureId?: string
  ): FocusDatabaseSchema['users'][number] => ({
    id,
    organizationId: org,
    domain: 'work',
    role,
    displayName,
    email,
    passwordHash: 'scrypt:fake',
    emailVerified: true,
    status: 'active',
    coinsBalance: 0,
    lifetimeCoinsEarned: 0,
    streakDays: 0,
    todayFocusedMinutes: 0,
    weeklyFocusedMinutes: 0,
    monthlyFocusedMinutes: 0,
    xpPoints: 0,
    level: 1,
    structureId,
    preferences: {
      dailyGoalMinutes: 60,
      weeklyGoalMinutes: 300,
      gentleBreakReminder: true,
      dailyGoalCelebration: true,
      weeklyDigestSummary: false,
      calmVisualDefault: false,
    },
    createdAt,
  });

  db.users.push(
    mkUser('usr-root', orgId, 'platform:platform_admin', 'Root Owner', 'root-tm@test.local'),
    mkUser('usr-owner-a', orgId, 'work:owner', 'Alice Owner', 'owner-a@test.local'),
    mkUser('usr-mgr-a', orgId, 'work:manager', 'Mark Alpha', 'mgr-a@test.local', 'st-alpha'),
    mkUser('usr-mgr-b', orgId, 'work:manager', 'Ben Beta', 'mgr-b@test.local', 'st-beta'),
    mkUser('usr-emp-a1', orgId, 'work:employee', 'Eva Alpha', 'emp-a1@test.local', 'st-alpha'),
    mkUser('usr-emp-a2', orgId, 'work:employee', 'Eli Alpha', 'emp-a2@test.local', 'st-alpha'),
    mkUser('usr-emp-b1', orgId, 'work:employee', 'Maya Beta', 'emp-b1@test.local', 'st-beta'),
    mkUser('usr-owner-b', otherOrgId, 'work:owner', 'Other Owner', 'owner-b@test.local')
  );
}

describe('Business ROI Dashboard, Smart Notifications & Performance Forecast', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const tempFiles: string[] = [];

  const createTempDbPath = (name: string) => {
    const p = path.join(
      os.tmpdir(),
      `focus-three-modules-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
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

  it('Business ROI Dashboard: computes measured metrics, period comparisons, honest insufficient-data guard, exact ROI formula, team scoping, auth walls, and formula-safe CSV/Excel exports', async () => {
    const dbPath = createTempDbPath('roi-svc');
    const db = createJsonFileDatabase<FocusDatabaseSchema>(dbPath, createInitialFocusDatabase);
    const nowMs = Date.parse('2026-12-15T12:00:00.000Z');

    await db.update((draft) => {
      seedThreeModulesFixture(draft);
      draft.competitiveGoals = [
        makeGoal({
          id: 'g-oct',
          organizationId: 'org-tm-a',
          title: 'Oct Sprint',
          createdAt: '2026-10-05T08:00:00.000Z',
          deadlineAt: '2026-10-20T08:00:00.000Z',
        }),
        makeGoal({
          id: 'g-nov',
          organizationId: 'org-tm-a',
          title: 'Nov Sprint',
          createdAt: '2026-11-05T08:00:00.000Z',
          deadlineAt: '2026-11-20T08:00:00.000Z',
        }),
        makeGoal({
          id: 'g-dec',
          organizationId: 'org-tm-a',
          title: 'Dec Sprint',
          createdAt: '2026-12-02T08:00:00.000Z',
          deadlineAt: '2026-12-25T08:00:00.000Z',
        }),
      ];

      draft.competitiveGoalAssignments = [
        // November (previous month): 2 assigned, 1 approved (avg 10h = 36000s)
        makeAssignment({
          id: 'a-nov-1',
          goalId: 'g-nov',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a1',
          userName: 'Eva Alpha',
          structureId: 'st-alpha',
          structureName: '=SUM(1+1) Alpha Ops',
          status: 'approved',
          assignedAt: '2026-11-05T09:00:00.000Z',
          completedAt: '2026-11-12T10:00:00.000Z',
          activeWorkingSeconds: 36000,
          qualityScore: 85,
          coinsAwarded: 120,
          rewardIssued: true,
        }),
        makeAssignment({
          id: 'a-nov-2',
          goalId: 'g-nov',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-b1',
          userName: 'Maya Beta',
          structureId: 'st-beta',
          structureName: 'Beta Delivery',
          status: 'in_progress',
          assignedAt: '2026-11-06T09:00:00.000Z',
        }),
        // December (current month): 2 assigned, 2 approved (avg 5h = 18000s -> 50% time improvement!)
        makeAssignment({
          id: 'a-dec-1',
          goalId: 'g-dec',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a1',
          userName: 'Eva Alpha',
          structureId: 'st-alpha',
          structureName: '=SUM(1+1) Alpha Ops',
          status: 'approved',
          assignedAt: '2026-12-02T09:00:00.000Z',
          completedAt: '2026-12-08T12:00:00.000Z',
          activeWorkingSeconds: 14400, // 4h
          qualityScore: 92,
          coinsAwarded: 150,
          rewardIssued: true,
        }),
        makeAssignment({
          id: 'a-dec-2',
          goalId: 'g-dec',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-b1',
          userName: 'Maya Beta',
          structureId: 'st-beta',
          structureName: 'Beta Delivery',
          status: 'approved',
          assignedAt: '2026-12-03T09:00:00.000Z',
          completedAt: '2026-12-10T12:00:00.000Z',
          activeWorkingSeconds: 21600, // 6h
          qualityScore: 88,
          coinsAwarded: 130,
          rewardIssued: true,
        }),
      ];

      // Ledger FocusCoins credits in Dec
      draft.ledger.push(
        {
          id: 'ldg-dec-1',
          organizationId: 'org-tm-a',
          domain: 'work',
          userId: 'usr-emp-a1',
          userName: 'Eva Alpha',
          entryType: 'credit',
          source: 'goal_performance',
          amount: 150,
          reason: 'Dec goal approved',
          actorId: 'usr-mgr-a',
          actorName: 'Mark Alpha',
          createdAt: '2026-12-08T12:00:00.000Z',
        },
        {
          id: 'ldg-dec-2',
          organizationId: 'org-tm-a',
          domain: 'work',
          userId: 'usr-emp-b1',
          userName: 'Maya Beta',
          entryType: 'credit',
          source: 'goal_performance',
          amount: 130,
          reason: 'Dec goal approved',
          actorId: 'usr-mgr-b',
          actorName: 'Ben Beta',
          createdAt: '2026-12-10T12:00:00.000Z',
        }
      );

      // Measured bonus distribution ($200) + redemption ($50) in Dec
      draft.bonusDistributions = draft.bonusDistributions ?? [];
      draft.bonusDistributions.push({
        id: 'bdist-1',
        organizationId: 'org-tm-a',
        recommendationId: 'rec-1',
        cycleId: 'cyc-1',
        budgetId: 'bud-1',
        periodMonth: '2026-12',
        employeeUserId: 'usr-emp-a1',
        employeeName: 'Eva Alpha',
        structureId: 'st-alpha',
        structureName: '=SUM(1+1) Alpha Ops',
        rewardType: 'cash',
        monetaryAmount: 200,
        focusCoinsAmount: 0,
        currency: 'USD',
        payoutStatus: 'paid',
        idempotencyKey: 'idem-bdist-1',
        issuedById: 'usr-owner-a',
        issuedByName: 'Alice Owner',
        issuedAt: '2026-12-09T10:00:00.000Z',
        paidAt: '2026-12-09T10:00:00.000Z',
        updatedAt: '2026-12-09T10:00:00.000Z',
      });
      draft.redemptions.push({
        id: 'rdm-1',
        organizationId: 'org-tm-a',
        domain: 'work',
        rewardId: 'rew-1',
        rewardTitle: 'Gift Card',
        rewardImageUrl: 'https://example.com/card.png',
        userId: 'usr-emp-b1',
        userName: 'Maya Beta',
        structureId: 'st-beta',
        coinCost: 100,
        recordedCostUsd: 50,
        redemptionCode: 'CODE-1',
        status: 'fulfilled',
        requestedAt: '2026-12-11T10:00:00.000Z',
      });

      // Paid subscription payment in Dec ($300)
      draft.subscriptionPayments = draft.subscriptionPayments ?? [];
      draft.subscriptionPayments.push({
        id: 'spay-1',
        subscriptionId: 'sub-1',
        organizationId: 'org-tm-a',
        amountUsd: 300,
        currency: 'USD',
        status: 'paid',
        billingPeriodStart: '2026-12-01T00:00:00.000Z',
        billingPeriodEnd: '2027-01-01T00:00:00.000Z',
        dueDate: '2026-12-01T00:00:00.000Z',
        paidAt: '2026-12-01T01:00:00.000Z',
        method: 'card',
        invoiceNumber: 'INV-2026-12',
        recordedById: 'usr-owner-a',
        recordedByName: 'Alice Owner',
        createdAt: '2026-12-01T01:00:00.000Z',
      });
    });

    const roi = new BusinessRoiService(db, { clock: () => nowMs });

    // 1. Before financial assumptions are configured -> NEVER fabricate ROI!
    const rawDash = roi.getDashboard('usr-owner-a', 'monthly');
    assert.equal(rawDash.current.goalsAssigned, 2);
    assert.equal(rawDash.current.goalsCompletedApproved, 2);
    assert.equal(rawDash.current.goalCompletionRatePct, 100);
    assert.equal(rawDash.current.averageCompletionSeconds, 18000); // (14400 + 21600) / 2
    assert.equal(rawDash.previous.goalCompletionRatePct, 50);
    assert.equal(rawDash.comparison.completionRateDeltaPct, 50);
    assert.equal(rawDash.comparison.completionTimeImprovementPct, 50); // 36000 -> 18000 = 50% faster
    assert.equal(rawDash.current.totalFocusCoinsAwarded, 280);
    assert.equal(rawDash.current.approvedRewardsMonetaryValue, 250); // $200 bonus + $50 redemption
    assert.equal(rawDash.current.approvedRewardsSource, 'measured');
    assert.equal(rawDash.current.subscriptionCost, 300);
    assert.equal(rawDash.current.subscriptionCostSource, 'measured_payments');
    assert.equal(rawDash.current.insufficientData, true);
    assert.equal(rawDash.current.estimatedRoiPct, null);
    assert.ok(rawDash.current.missingRequirements.includes('missing_financial_assumptions'));

    // 2. Configure assumptions via owner:
    //    goal value = $500 * 2 goals = $1000
    //    hourly value = $100/h, time saved = ((36000 - 18000) * 2) / 3600 = 10h -> $1000
    //    Total estimated benefit = $2000
    //    Operational cost = $50/mo -> Total cost = $300 + $250 + $50 = $600
    //    ROI = ((2000 - 600) / 600) * 100 = 233.3%
    await roi.updateAssumptions('usr-owner-a', {
      currency: 'USD',
      estimatedValuePerCompletedGoal: 500,
      hourlyLaborValue: 100,
      monthlyOperationalCost: 50,
      notes: 'Conservative finance estimate',
    });

    const configured = roi.getDashboard('usr-owner-a', 'monthly');
    assert.equal(configured.current.insufficientData, false);
    assert.equal(configured.current.estimatedGoalValue, 1000);
    assert.equal(configured.current.estimatedTimeSavedHours, 10);
    assert.equal(configured.current.estimatedTimeSavedValue, 1000);
    assert.equal(configured.current.estimatedBusinessValue, 2000);
    assert.equal(configured.current.totalFocusCosts, 600);
    assert.equal(configured.current.estimatedRoiPct, 233.3);
    assert.equal(configured.series.length, 6);

    // Quarterly & yearly windows work cleanly
    const qDash = roi.getDashboard('usr-owner-a', 'quarterly');
    assert.equal(qDash.current.periodKey, '2026-Q4');
    assert.equal(qDash.current.goalsAssigned, 4);
    assert.equal(qDash.current.goalsCompletedApproved, 3);
    const yDash = roi.getDashboard('usr-owner-a', 'yearly');
    assert.equal(yDash.current.periodKey, '2026');
    assert.equal(yDash.current.goalsAssigned, 4);

    // 3. Team-scoped manager sees ONLY Alpha Ops, NO org-wide ROI, and cannot edit assumptions
    const mgrDash = roi.getDashboard('usr-mgr-a', 'monthly');
    assert.equal(mgrDash.isTeamScoped, true);
    assert.equal(mgrDash.canEditAssumptions, false);
    assert.equal(mgrDash.teams.length, 1);
    assert.equal(mgrDash.teams[0].structureId, 'st-alpha');
    assert.equal(mgrDash.current.totalFocusCoinsAwarded, 150);
    assert.equal(mgrDash.current.estimatedRoiPct, null);
    assert.ok(mgrDash.current.missingRequirements.includes('team_scoped_view_no_org_roi'));

    await assert.rejects(
      () => roi.updateAssumptions('usr-mgr-a', { estimatedValuePerCompletedGoal: 999 }),
      (err: unknown) => (err as { status?: number; code?: string }).status === 403 && (err as { code?: string }).code === 'ROI_ASSUMPTIONS_FORBIDDEN'
    );

    // 4. Employee & Root Platform Owner blocked (403)
    assert.throws(
      () => roi.getDashboard('usr-emp-a1', 'monthly'),
      (err: unknown) => (err as { status?: number }).status === 403
    );
    assert.throws(
      () => roi.getDashboard('usr-root', 'monthly'),
      (err: unknown) => (err as { code?: string }).code === 'PLATFORM_PRIVACY_BOUNDARY_DENIED'
    );

    // 5. Formula-safe CSV & Excel SpreadsheetML exports
    const csvExport = await roi.exportReport('usr-owner-a', 'monthly', 'csv');
    assert.ok(csvExport.content.startsWith('\uFEFF'));
    assert.match(csvExport.contentType, /text\/csv/);
    assert.match(csvExport.content, /Estimated ROI \(%\)/);
    assert.match(csvExport.content, /233\.3/);

    const excelExport = await roi.exportReport('usr-owner-a', 'monthly', 'excel');
    assert.match(excelExport.contentType, /application\/vnd\.ms-excel/);
    assert.match(excelExport.content, /ss:Name="ROI Summary"/);
    assert.match(excelExport.content, /ss:Name="Team Performance"/);
    assert.match(excelExport.content, /ss:Name="Assumptions"/);
    // Formula injection neutralized in team name '=SUM(1+1) Alpha Ops'
    assert.match(excelExport.content, /&apos;=SUM\(1\+1\) Alpha Ops/);
    assert.doesNotMatch(excelExport.content, />=SUM\(1\+1\)/);
  });

  it('Smart Notifications: enforces role scoping, deduplication, essential-event protection, quiet hours, email delivery states, read tracking, and manager team notice boundaries', async () => {
    const dbPath = createTempDbPath('notif-svc');
    const db = createJsonFileDatabase<FocusDatabaseSchema>(dbPath, createInitialFocusDatabase);
    // 23:30 UTC so overnight quiet hours 22:00-06:00 apply
    const nowMs = Date.parse('2026-12-15T23:30:00.000Z');

    await db.update((draft) => {
      seedThreeModulesFixture(draft);
      draft.competitiveGoals = [
        makeGoal({
          id: 'g-due-soon',
          organizationId: 'org-tm-a',
          title: 'Due Tomorrow Goal',
          createdAt: '2026-12-01T08:00:00.000Z',
          deadlineAt: '2026-12-16T10:00:00.000Z', // ~10.5h left
        }),
        makeGoal({
          id: 'g-overdue',
          organizationId: 'org-tm-a',
          title: 'Overdue Audit',
          createdAt: '2026-12-01T08:00:00.000Z',
          deadlineAt: '2026-12-10T10:00:00.000Z',
        }),
        makeGoal({
          id: 'g-prev',
          organizationId: 'org-tm-a',
          title: 'Nov Goal',
          createdAt: '2026-11-01T08:00:00.000Z',
          deadlineAt: '2026-11-20T10:00:00.000Z',
        }),
      ];

      draft.competitiveGoalAssignments = [
        // Alpha team: 3 overdue goals (triggers manager_operational_issue cluster!) + 1 due soon + 1 pending review + 1 approved
        makeAssignment({
          id: 'n-emp1-due',
          goalId: 'g-due-soon',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a1',
          userName: 'Eva Alpha',
          structureId: 'st-alpha',
          structureName: 'Alpha Ops',
          status: 'assigned',
          assignedAt: '2026-12-01T09:00:00.000Z',
        }),
        makeAssignment({
          id: 'n-emp1-ov',
          goalId: 'g-overdue',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a1',
          userName: 'Eva Alpha',
          structureId: 'st-alpha',
          structureName: 'Alpha Ops',
          status: 'in_progress',
          assignedAt: '2026-12-02T09:00:00.000Z',
        }),
        makeAssignment({
          id: 'n-emp2-ov1',
          goalId: 'g-overdue',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a2',
          userName: 'Eli Alpha',
          structureId: 'st-alpha',
          structureName: 'Alpha Ops',
          status: 'in_progress',
          assignedAt: '2026-12-02T09:00:00.000Z',
        }),
        makeAssignment({
          id: 'n-emp2-ov2',
          goalId: 'g-overdue',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a2',
          userName: 'Eli Alpha',
          structureId: 'st-alpha',
          structureName: 'Alpha Ops',
          status: 'paused',
          assignedAt: '2026-12-03T09:00:00.000Z',
        }),
        makeAssignment({
          id: 'n-emp1-rev',
          goalId: 'g-overdue',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a1',
          userName: 'Eva Alpha',
          structureId: 'st-alpha',
          structureName: 'Alpha Ops',
          status: 'pending_review',
          submissionCount: 1,
          assignedAt: '2026-12-03T09:00:00.000Z',
        }),
        makeAssignment({
          id: 'n-emp1-ok',
          goalId: 'g-due-soon',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a1',
          userName: 'Eva Alpha',
          structureId: 'st-alpha',
          structureName: 'Alpha Ops',
          status: 'approved',
          qualityScore: 90,
          coinsAwarded: 120,
          assignedAt: '2026-12-04T09:00:00.000Z',
        }),
        // Beta team (must NOT leak to Alpha manager!)
        makeAssignment({
          id: 'n-beta-rev',
          goalId: 'g-overdue',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-b1',
          userName: 'Maya Beta',
          structureId: 'st-beta',
          structureName: 'Beta Delivery',
          status: 'pending_review',
          submissionCount: 1,
          assignedAt: '2026-12-03T09:00:00.000Z',
        }),
        // Previous month records for >=15pp org performance shift
        makeAssignment({
          id: 'n-prev-1',
          goalId: 'g-prev',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a1',
          userName: 'Eva Alpha',
          structureId: 'st-alpha',
          status: 'approved',
          assignedAt: '2026-11-02T09:00:00.000Z',
        }),
        makeAssignment({
          id: 'n-prev-2',
          goalId: 'g-prev',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-a2',
          userName: 'Eli Alpha',
          structureId: 'st-alpha',
          status: 'approved',
          assignedAt: '2026-11-03T09:00:00.000Z',
        }),
      ];

      draft.performanceTargets = [
        {
          id: 'pt-dec',
          organizationId: 'org-tm-a',
          periodType: 'monthly',
          periodKey: '2026-12',
          targetCompletionRatePct: 80,
          targetCompletedGoals: 5,
          updatedById: 'usr-owner-a',
          updatedByName: 'Alice Owner',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ];
    });

    const sentEmails: Array<{ to: string; subject: string }> = [];
    const notifSvc = new SmartNotificationsService(db, {
      clock: () => nowMs,
      emailSender: async (params) => {
        sentEmails.push({ to: params.to, subject: params.subject });
        return { delivered: true, status: 'sent', provider: 'resend' };
      },
    });

    // 1. Configure emp-a1 preferences: enable email & push, quiet hours 22:00-06:00, try to disable ESSENTIAL event
    const savedPrefs = await notifSvc.updatePreferences('usr-emp-a1', {
      inAppEnabled: true,
      emailEnabled: true,
      pushEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '06:00',
      disabledEventTypes: ['employee_goal_overdue', 'employee_coins_awarded'], // overdue is essential!
    });
    assert.ok(!savedPrefs.disabledEventTypes.includes('employee_goal_overdue'));
    assert.ok(savedPrefs.disabledEventTypes.includes('employee_coins_awarded'));

    // 2. Sync employee notifications: strictly own events, essential kept, non-essential quiet-hours suppressed
    const empSync1 = await notifSvc.syncForActor('usr-emp-a1');
    assert.ok(empSync1.generatedCount >= 4);
    const empInbox = notifSvc.getNotifications('usr-emp-a1');
    assert.ok(empInbox.notifications.some((n) => n.eventType === 'employee_goal_assigned'));
    assert.ok(empInbox.notifications.some((n) => n.eventType === 'employee_goal_overdue'));
    assert.ok(empInbox.notifications.some((n) => n.eventType === 'employee_goal_approved'));
    // Opted-out non-essential coins alert skipped
    assert.ok(!empInbox.notifications.some((n) => n.eventType === 'employee_coins_awarded'));
    // Non-essential deadline approaching suppressed during quiet hours
    const dueSoon = empInbox.notifications.find((n) => n.eventType === 'employee_goal_deadline_approaching');
    assert.ok(dueSoon);
    assert.equal(dueSoon.channelEmailStatus, 'suppressed_quiet_hours');
    assert.equal(dueSoon.channelPushStatus, 'suppressed_quiet_hours');
    // Essential overdue email actually sent!
    const overdueAlert = empInbox.notifications.find((n) => n.eventType === 'employee_goal_overdue');
    assert.equal(overdueAlert?.channelEmailStatus, 'sent');
    assert.ok(sentEmails.some((e) => e.to === 'emp-a1@test.local'));
    // Employee MUST NOT receive peer/manager/owner alerts
    assert.ok(empInbox.notifications.every((n) => n.category === 'employee'));

    // 3. Deduplication: second sync generates 0 duplicates!
    const empSync2 = await notifSvc.syncForActor('usr-emp-a1');
    assert.equal(empSync2.generatedCount, 0);

    // 4. Manager scoping: Alpha manager gets cluster + Alpha review alerts, NOT Beta review!
    await notifSvc.syncForActor('usr-mgr-a');
    const mgrInbox = notifSvc.getNotifications('usr-mgr-a');
    assert.ok(mgrInbox.notifications.some((n) => n.eventType === 'manager_operational_issue'));
    assert.ok(mgrInbox.notifications.some((n) => n.eventType === 'manager_approval_required' && n.entityId === 'n-emp1-rev'));
    assert.ok(!mgrInbox.notifications.some((n) => n.entityId === 'n-beta-rev'));

    // 5. Business Owner alerts: perf shift, team falling behind, monthly target risk, ROI ready
    await notifSvc.syncForActor('usr-owner-a');
    const ownerInbox = notifSvc.getNotifications('usr-owner-a');
    assert.ok(ownerInbox.notifications.some((n) => n.eventType === 'owner_performance_change'));
    assert.ok(ownerInbox.notifications.some((n) => n.eventType === 'owner_team_falling_behind'));
    assert.ok(ownerInbox.notifications.some((n) => n.eventType === 'owner_monthly_target_risk'));
    assert.ok(ownerInbox.notifications.some((n) => n.eventType === 'owner_roi_report_available'));

    // 6. Read / markAllRead & cross-user 404 isolation
    const firstEmpNotif = empInbox.notifications[0];
    await assert.rejects(
      () => notifSvc.markRead('usr-emp-a2', firstEmpNotif.id),
      (err: unknown) => (err as { status?: number; code?: string }).status === 404 && (err as { code?: string }).code === 'NOTIFICATION_NOT_FOUND'
    );
    await notifSvc.markRead('usr-emp-a1', firstEmpNotif.id);
    assert.equal(
      notifSvc.getNotifications('usr-emp-a1').notifications.find((n) => n.id === firstEmpNotif.id)?.isRead,
      true
    );
    const bulk = await notifSvc.markAllRead('usr-emp-a1');
    assert.ok(bulk.updatedCount >= 1);
    assert.equal(notifSvc.getNotifications('usr-emp-a1').unreadCount, 0);

    // 7. Manager notice sender: blocks cross-team, employee, and Root Platform Owner
    const sentNotice = await notifSvc.sendManagerNotice('usr-mgr-a', {
      structureId: 'st-alpha',
      title: 'Team Sync Reminder',
      message: 'Please update your active goal blockers before 10:00 UTC.',
      severity: 'info',
    });
    assert.equal(sentNotice.sentCount, 3); // mgr-a, emp-a1, emp-a2

    await assert.rejects(
      () =>
        notifSvc.sendManagerNotice('usr-mgr-a', {
          structureId: 'st-beta',
          title: 'Cross Team',
          message: 'Should fail',
        }),
      (err: unknown) => (err as { code?: string }).code === 'CROSS_TEAM_DENIED'
    );
    await assert.rejects(
      () =>
        notifSvc.sendManagerNotice('usr-emp-a1', {
          structureId: 'st-alpha',
          title: 'Unauthorized',
          message: 'Should fail',
        }),
      (err: unknown) => (err as { status?: number }).status === 403
    );
    assert.throws(
      () => notifSvc.getNotifications('usr-root'),
      (err: unknown) => (err as { code?: string }).code === 'PLATFORM_PRIVACY_BOUNDARY_DENIED'
    );

    // 8. Without configured emailSender (unconfigured state), email status records skipped_unconfigured
    await db.update((draft) => {
      draft.competitiveGoalAssignments!.push(
        makeAssignment({
          id: 'n-beta-assigned',
          goalId: 'g-due-soon',
          organizationId: 'org-tm-a',
          userId: 'usr-emp-b1',
          userName: 'Maya Beta',
          structureId: 'st-beta',
          structureName: 'Beta Delivery',
          status: 'assigned',
          assignedAt: '2026-12-05T09:00:00.000Z',
        })
      );
    });
    const unconfSvc = new SmartNotificationsService(db, { clock: () => Date.parse('2026-12-15T12:00:00.000Z') });
    await unconfSvc.updatePreferences('usr-emp-b1', { emailEnabled: true, pushEnabled: false });
    await unconfSvc.syncForActor('usr-emp-b1');
    const bInbox = unconfSvc.getNotifications('usr-emp-b1');
    assert.ok(bInbox.notifications.length >= 1);
    assert.equal(bInbox.notifications[0].channelEmailStatus, 'skipped_unconfigured');
  });

  it('Business Performance Forecast: reports insufficient data honestly, calculates monthly/quarterly projections, delayed goals, team risk, trends, target status, and enforces scoping', async () => {
    const dbPath = createTempDbPath('forecast-svc');
    const db = createJsonFileDatabase<FocusDatabaseSchema>(dbPath, createInitialFocusDatabase);
    const nowMs = Date.parse('2026-12-15T12:00:00.000Z');

    await db.update((draft) => {
      seedThreeModulesFixture(draft);
    });

    const forecastSvc = new BusinessForecastService(db, { clock: () => nowMs });

    // 1. Empty org -> honest insufficient_data state + non-guarantee disclaimer
    const empty = forecastSvc.getForecast('usr-owner-a', 'monthly');
    assert.equal(empty.insufficientData, true);
    assert.equal(empty.status, 'insufficient_data');
    assert.equal(empty.confidence, 'insufficient');
    assert.equal(empty.forecast.expectedCompletionRatePct, null);
    assert.match(empty.disclaimer, /not guaranteed/i);

    // 2. Seed historical (Oct/Nov) + current (Dec) records
    await db.update((draft) => {
      draft.competitiveGoals = [
        makeGoal({
          id: 'fg-oct',
          organizationId: 'org-tm-a',
          title: 'Oct Batch',
          createdAt: '2026-10-01T00:00:00.000Z',
          deadlineAt: '2026-10-25T00:00:00.000Z',
        }),
        makeGoal({
          id: 'fg-nov',
          organizationId: 'org-tm-a',
          title: 'Nov Batch',
          createdAt: '2026-11-01T00:00:00.000Z',
          deadlineAt: '2026-11-25T00:00:00.000Z',
        }),
        makeGoal({
          id: 'fg-dec-late',
          organizationId: 'org-tm-a',
          title: 'Dec Delayed Deliverable',
          createdAt: '2026-12-01T00:00:00.000Z',
          deadlineAt: '2026-12-10T00:00:00.000Z',
        }),
        makeGoal({
          id: 'fg-dec-ok',
          organizationId: 'org-tm-a',
          title: 'Dec On-Track Deliverable',
          createdAt: '2026-12-01T00:00:00.000Z',
          deadlineAt: '2026-12-30T00:00:00.000Z',
        }),
      ];

      draft.competitiveGoalAssignments = [
        // 6 historical assignments (4 approved -> 66.7% baseline)
        makeAssignment({ id: 'fh-1', goalId: 'fg-oct', organizationId: 'org-tm-a', userId: 'usr-emp-a1', userName: 'Eva Alpha', structureId: 'st-alpha', structureName: 'Alpha', status: 'approved', assignedAt: '2026-10-02T09:00:00.000Z', activeWorkingSeconds: 7200 }),
        makeAssignment({ id: 'fh-2', goalId: 'fg-oct', organizationId: 'org-tm-a', userId: 'usr-emp-a2', userName: 'Eli Alpha', structureId: 'st-alpha', structureName: 'Alpha', status: 'approved', assignedAt: '2026-10-03T09:00:00.000Z', activeWorkingSeconds: 7200 }),
        makeAssignment({ id: 'fh-3', goalId: 'fg-oct', organizationId: 'org-tm-a', userId: 'usr-emp-b1', userName: 'Maya Beta', structureId: 'st-beta', structureName: 'Beta', status: 'rejected', assignedAt: '2026-10-04T09:00:00.000Z' }),
        makeAssignment({ id: 'fh-4', goalId: 'fg-nov', organizationId: 'org-tm-a', userId: 'usr-emp-a1', userName: 'Eva Alpha', structureId: 'st-alpha', structureName: 'Alpha', status: 'approved', assignedAt: '2026-11-02T09:00:00.000Z', activeWorkingSeconds: 7200 }),
        makeAssignment({ id: 'fh-5', goalId: 'fg-nov', organizationId: 'org-tm-a', userId: 'usr-emp-b1', userName: 'Maya Beta', structureId: 'st-beta', structureName: 'Beta', status: 'approved', assignedAt: '2026-11-03T09:00:00.000Z', activeWorkingSeconds: 10800 }),
        makeAssignment({ id: 'fh-6', goalId: 'fg-nov', organizationId: 'org-tm-a', userId: 'usr-emp-a2', userName: 'Eli Alpha', structureId: 'st-alpha', structureName: 'Alpha', status: 'rejected', assignedAt: '2026-11-04T09:00:00.000Z' }),
        // Current Dec assignments
        makeAssignment({ id: 'fc-1', goalId: 'fg-dec-ok', organizationId: 'org-tm-a', userId: 'usr-emp-a1', userName: 'Eva Alpha', structureId: 'st-alpha', structureName: 'Alpha', status: 'approved', assignedAt: '2026-12-02T09:00:00.000Z', activeWorkingSeconds: 5400 }),
        makeAssignment({ id: 'fc-2', goalId: 'fg-dec-ok', organizationId: 'org-tm-a', userId: 'usr-emp-a2', userName: 'Eli Alpha', structureId: 'st-alpha', structureName: 'Alpha', status: 'approved', assignedAt: '2026-12-03T09:00:00.000Z', activeWorkingSeconds: 5400 }),
        makeAssignment({ id: 'fc-3', goalId: 'fg-dec-late', organizationId: 'org-tm-a', userId: 'usr-emp-b1', userName: 'Maya Beta', structureId: 'st-beta', structureName: 'Beta Delivery', status: 'in_progress', assignedAt: '2026-12-02T09:00:00.000Z' }),
        makeAssignment({ id: 'fc-4', goalId: 'fg-dec-late', organizationId: 'org-tm-a', userId: 'usr-emp-b1', userName: 'Maya Beta', structureId: 'st-beta', structureName: 'Beta Delivery', status: 'paused', assignedAt: '2026-12-03T09:00:00.000Z' }),
      ];
    });

    // Configure monthly target
    await forecastSvc.upsertTarget('usr-owner-a', {
      periodType: 'monthly',
      periodKey: '2026-12',
      targetCompletionRatePct: 80,
      targetCompletedGoals: 4,
    });

    const monthly = forecastSvc.getForecast('usr-owner-a', 'monthly');
    assert.equal(monthly.insufficientData, false);
    assert.equal(monthly.confidence, 'medium'); // 6 historical assignments
    assert.equal(monthly.forecast.historicalSampleSize, 6);
    assert.equal(monthly.forecast.historicalBaselineRatePct, 66.7);
    assert.ok(monthly.forecast.expectedCompletionRatePct !== null);
    assert.ok(monthly.forecast.expectedCompletedGoals !== null);
    assert.equal(monthly.forecast.targetProgressPct, 50); // 2 of 4 target goals
    assert.equal(monthly.goalsLikelyDelayed.length, 2);
    assert.equal(monthly.goalsLikelyDelayed[0].isAlreadyOverdue, true);
    assert.ok(monthly.teamsAtRisk.find((t) => t.structureId === 'st-beta')?.overdueCount === 2);
    assert.equal(monthly.historicalComparison.length, 4);
    assert.ok(monthly.factors.includes('historical_baseline_applied'));
    assert.ok(monthly.factors.includes('overdue_goals_reducing_projection'));
    assert.ok(monthly.factors.includes('completion_speed_improving'));
    // Eli went from 0% (0/1) in Nov to 100% (1/1) in Dec -> improving!
    assert.equal(monthly.employeeTrends.find((e) => e.userId === 'usr-emp-a2')?.trendDirection, 'improving');
    // Maya went from 100% (1/1) in Nov to 0% (0/2) in Dec -> declining!
    assert.equal(monthly.employeeTrends.find((e) => e.userId === 'usr-emp-b1')?.trendDirection, 'declining');

    // Manager is team-scoped and cannot edit targets
    const mgrForecast = forecastSvc.getForecast('usr-mgr-a', 'monthly');
    assert.equal(mgrForecast.isTeamScoped, true);
    assert.equal(mgrForecast.canEditTargets, false);
    assert.equal(mgrForecast.teamsAtRisk.length, 1);
    assert.equal(mgrForecast.teamsAtRisk[0].structureId, 'st-alpha');

    await assert.rejects(
      () =>
        forecastSvc.upsertTarget('usr-mgr-a', {
          periodType: 'monthly',
          periodKey: '2026-12',
          targetCompletionRatePct: 90,
          targetCompletedGoals: 10,
        }),
      (err: unknown) => (err as { code?: string }).code === 'TARGET_EDIT_FORBIDDEN'
    );

    // Employee & Root Platform Owner blocked
    assert.throws(
      () => forecastSvc.getForecast('usr-emp-a1', 'monthly'),
      (err: unknown) => (err as { status?: number }).status === 403
    );
    assert.throws(
      () => forecastSvc.getForecast('usr-root', 'monthly'),
      (err: unknown) => (err as { code?: string }).code === 'PLATFORM_PRIVACY_BOUNDARY_DENIED'
    );
  });

  it('Express HTTP routes enforce auth, privacy wall, and serve all 3 modules end-to-end', async () => {
    const dbPath = createTempDbPath('http-three-modules');
    const srv = await startTestServer(dbPath);
    try {
      // Unauthenticated 401 across all 3 endpoints
      assert.equal((await apiReq(srv.baseUrl, '/api/roi')).status, 401);
      assert.equal((await apiReq(srv.baseUrl, '/api/smart-notifications')).status, 401);
      assert.equal((await apiReq(srv.baseUrl, '/api/forecast')).status, 401);

      // Bootstrap Platform Owner -> blocked by privacy wall (403)
      const rootRes = await apiReq<{ token: string }>(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          displayName: 'Platform Root',
          email: 'root3m@focus.test',
          password: 'RootPassword#2026!',
          organizationName: 'FOCUS Platform HQ',
        },
      });
      assert.equal(rootRes.status, 201);
      assert.equal((await apiReq(srv.baseUrl, '/api/roi', { token: rootRes.data.token })).status, 403);
      assert.equal((await apiReq(srv.baseUrl, '/api/smart-notifications', { token: rootRes.data.token })).status, 403);
      assert.equal((await apiReq(srv.baseUrl, '/api/forecast', { token: rootRes.data.token })).status, 403);

      // Register Business Owner
      const orgRes = await apiReq<{ token: string }>(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'MetricLab Ltd',
          ownerName: 'Dana Owner',
          email: 'owner@metriclab.test',
          password: 'OwnerPassword#2026!',
          currency: 'USD',
          planTier: 'enterprise',
          billingCycle: 'monthly',
          seatLimit: 25,
          paymentConfirmed: true,
        },
      });
      assert.equal(orgRes.status, 201);
      const token = orgRes.data.token;

      // ROI GET + PUT assumptions + CSV & Excel export
      const roiGet = await apiReq<BusinessRoiDashboardPayload>(srv.baseUrl, '/api/roi?period=monthly', { token });
      assert.equal(roiGet.status, 200);
      assert.equal(roiGet.data.current.insufficientData, true);

      const roiPut = await apiReq(srv.baseUrl, '/api/roi/assumptions', {
        method: 'PUT',
        token,
        body: { estimatedValuePerCompletedGoal: 400, hourlyLaborValue: 80, monthlyOperationalCost: 100 },
      });
      assert.equal(roiPut.status, 200);

      const csvRes = await apiReq(srv.baseUrl, '/api/roi/export?period=monthly&format=csv', { token });
      assert.equal(csvRes.status, 200);
      assert.match(csvRes.contentType, /text\/csv/);
      assert.equal(csvRes.rawBytes[0], 0xef);
      assert.equal(csvRes.rawBytes[1], 0xbb);
      assert.equal(csvRes.rawBytes[2], 0xbf);

      const xlsRes = await apiReq(srv.baseUrl, '/api/roi/export?period=monthly&format=excel', { token });
      assert.equal(xlsRes.status, 200);
      assert.match(xlsRes.contentType, /application\/vnd\.ms-excel/);
      assert.match(xlsRes.rawText, /<Workbook/);

      // Smart Notifications GET + sync + preferences + read-all
      const nSync = await apiReq<{ generatedCount: number }>(srv.baseUrl, '/api/smart-notifications/sync', {
        method: 'POST',
        token,
      });
      assert.equal(nSync.status, 200);

      const nGet = await apiReq<SmartNotificationsPayload>(srv.baseUrl, '/api/smart-notifications', { token });
      assert.equal(nGet.status, 200);
      assert.equal(nGet.data.canSendTeamNotice, true);
      assert.equal(nGet.data.canViewOwnerAlerts, true);

      const nPrefs = await apiReq(srv.baseUrl, '/api/smart-notifications/preferences', {
        method: 'PUT',
        token,
        body: { emailEnabled: true, pushEnabled: false, quietHoursStart: '23:00', quietHoursEnd: '07:00' },
      });
      assert.equal(nPrefs.status, 200);

      const nReadAll = await apiReq(srv.baseUrl, '/api/smart-notifications/read-all', {
        method: 'POST',
        token,
      });
      assert.equal(nReadAll.status, 200);

      // Forecast GET + PUT target
      const fGet = await apiReq<BusinessPerformanceForecastPayload>(srv.baseUrl, '/api/forecast?periodType=quarterly', { token });
      assert.equal(fGet.status, 200);
      assert.equal(fGet.data.periodType, 'quarterly');
      assert.equal(fGet.data.canEditTargets, true);

      const fTarget = await apiReq(srv.baseUrl, '/api/forecast/targets', {
        method: 'PUT',
        token,
        body: { periodType: 'quarterly', targetCompletionRatePct: 85, targetCompletedGoals: 12 },
      });
      assert.equal(fTarget.status, 200);
    } finally {
      await srv.close();
    }
  });

  it('includes normalized PostgreSQL DDL, RLS enforcement, Platform Owner privacy wall, dedup indexes, and audit catalog entries in Migration 018', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'migrations',
      '018_roi_smart_notifications_forecast.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    for (const table of [
      'business_roi_assumptions',
      'notification_preferences',
      'smart_notifications',
      'performance_targets',
    ]) {
      assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}`));
      assert.match(sql, new RegExp(`'${table}'`));
    }
    assert.match(sql, /ALTER TABLE public\.%I ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /ALTER TABLE public\.%I FORCE ROW LEVEL SECURITY/);
    assert.match(sql, /NOT public\.app_is_platform_owner\(\)/);
    assert.match(sql, /organization_id = public\.app_current_org_id\(\)/);
    assert.match(sql, /uq_smart_notifications_dedup/);
    assert.match(sql, /uq_perf_targets_scope/);
    assert.match(sql, /VALUES \(18, '018_roi_smart_notifications_forecast'\)/);
  });
});
