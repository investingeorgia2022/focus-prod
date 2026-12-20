import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createFocusApp } from '../../../server.ts';
import { CompetitiveGoalBackendService } from '../competitiveGoalBackend.ts';
import type { CompetitiveGoalsDashboardPayload } from '../competitiveGoalTypes.ts';
import { createJsonFileDatabase } from '../persistentStore.ts';
import { createInitialFocusDatabase } from '../seedData.ts';
import type { FocusDatabaseSchema } from '../types.ts';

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
  options: { method?: string; token?: string; body?: unknown } = {}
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

function addUserAndTeamFixture(db: FocusDatabaseSchema) {
  const orgId = 'org-test-goals-a';
  const otherOrgId = 'org-test-goals-b';
  const nowIso = '2026-12-01T08:00:00.000Z';

  db.organizations.push(
    {
      id: orgId,
      name: 'Nova Ops A',
      domain: 'work',
      ageGroupTier: 'university_adult',
      tagline: 'Test Corp',
      countryCode: 'US',
      currency: 'USD',
      timezone: 'UTC',
      brandAccent: '#D4AF37',
      subscriptionPlan: 'Enterprise',
      subscriptionStatus: 'active',
      monthlyPriceEstimate: 299,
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
      createdAt: nowIso,
    },
    {
      id: otherOrgId,
      name: 'Other Corp B',
      domain: 'work',
      ageGroupTier: 'university_adult',
      tagline: 'Other Corp',
      countryCode: 'US',
      currency: 'USD',
      timezone: 'UTC',
      brandAccent: '#D4AF37',
      subscriptionPlan: 'Enterprise',
      subscriptionStatus: 'active',
      monthlyPriceEstimate: 299,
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
      createdAt: nowIso,
    }
  );

  db.structures.push(
    {
      id: 'team-alpha',
      organizationId: orgId,
      domain: 'work',
      name: 'Alpha Squad',
      structureType: 'team',
      leadUserId: 'usr-mgr-alpha',
      active: true,
      participantCount: 4,
      weeklyAggregateMinutes: 0,
      goalParticipationRate: 0,
      healthyBreakRate: 0,
      createdAt: nowIso,
    },
    {
      id: 'team-beta',
      organizationId: orgId,
      domain: 'work',
      name: 'Beta Squad',
      structureType: 'team',
      leadUserId: 'usr-mgr-beta',
      active: true,
      participantCount: 2,
      weeklyAggregateMinutes: 0,
      goalParticipationRate: 0,
      healthyBreakRate: 0,
      createdAt: nowIso,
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
    passwordHash: 'scrypt:fakehash',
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
    createdAt: nowIso,
  });

  db.users.push(
    mkUser('usr-root-owner', orgId, 'platform:platform_admin', 'Root Owner', 'root-g@test.local'),
    mkUser('usr-owner-a', orgId, 'work:owner', 'Alice Owner', 'owner-a@test.local'),
    mkUser('usr-mgr-alpha', orgId, 'work:manager', 'Mark Alpha Mgr', 'mgr-alpha@test.local', 'team-alpha'),
    mkUser('usr-mgr-beta', orgId, 'work:manager', 'Ben Beta Mgr', 'mgr-beta@test.local', 'team-beta'),
    mkUser('usr-emp-1', orgId, 'work:employee', 'Eva One', 'emp1@test.local', 'team-alpha'),
    mkUser('usr-emp-2', orgId, 'work:employee', 'Eli Two', 'emp2@test.local', 'team-alpha'),
    mkUser('usr-emp-3', orgId, 'work:employee', 'Eitan Three', 'emp3@test.local', 'team-alpha'),
    mkUser('usr-emp-beta', orgId, 'work:employee', 'Maya Beta', 'empb@test.local', 'team-beta'),
    mkUser('usr-owner-b', otherOrgId, 'work:owner', 'Other Owner', 'owner-b@test.local')
  );
}

describe('Competitive Goals, Performance-Based FocusCoins & Completion-Time Tracking', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origSecret = process.env.AUTH_SESSION_SECRET;
  const origDevPreview = process.env.ENABLE_DEV_PREVIEW_AUTH;
  const tempFiles: string[] = [];

  const createTempDbPath = (name: string) => {
    const p = path.join(
      os.tmpdir(),
      `focus-comp-goals-${name}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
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

  it('tracks deterministic UTC timers, pause/resume intervals, quality gating, configurable weights, 3 distribution modes, duplicate reward guard, resubmission history, and persistence across restart', async () => {
    const dbPath = createTempDbPath('service-suite');
    const db = createJsonFileDatabase<FocusDatabaseSchema>(dbPath, createInitialFocusDatabase);
    await db.update((draft) => {
      addUserAndTeamFixture(draft);
    });

    // Deterministic server clock starting 2026-12-01T09:00:00Z
    let fakeNowMs = Date.parse('2026-12-01T09:00:00.000Z');
    const svc = new CompetitiveGoalBackendService(db, { clock: () => fakeNowMs });
    const deadlineAt = '2026-12-05T09:00:00.000Z';

    // 1. Reject invalid weights != 100%
    await assert.rejects(
      () =>
        svc.createGoal('usr-owner-a', {
          title: 'Bad Weights Goal',
          assignmentScope: 'individual',
          assigneeUserIds: ['usr-emp-1'],
          deadlineAt,
          distributionMode: 'individual',
          qualityWeightPct: 60,
          speedWeightPct: 30,
          deadlineWeightPct: 20,
        }),
      (err: unknown) => (err as { code?: string }).code === 'WEIGHTS_MUST_SUM_100'
    );

    // 2. Create hybrid team goal with default 50/30/20 weights & comparison group
    const createdHybrid = await svc.createGoal('usr-owner-a', {
      title: 'Q4 Security Audit',
      description: 'Complete security verification checklist',
      requirements: 'All 12 modules audited',
      qualityStandards: 'Zero missed critical items',
      completionCriteria: 'Signed PDF report link',
      comparisonGroupKey: 'q4-audit-group',
      assignmentScope: 'team',
      structureId: 'team-alpha',
      deadlineAt,
      distributionMode: 'hybrid',
      baseCoins: 100,
      maxQualityBonusCoins: 100,
      maxSpeedBonusCoins: 60,
      deadlineBonusCoins: 40,
      rank1BonusCoins: 150,
      rank2BonusCoins: 90,
      rank3BonusCoins: 50,
      minQualityForSpeedBonus: 70,
      expectedDurationMinutes: 60 * 24, // 24 hours target
      allowPause: true,
    });
    // Team Alpha has 4 members: emp1, emp2, emp3, plus usr-mgr-alpha
    assert.equal(createdHybrid.assignments.length, 4);
    const a1 = createdHybrid.assignments.find((x) => x.userId === 'usr-emp-1')!;
    const a2 = createdHybrid.assignments.find((x) => x.userId === 'usr-emp-2')!;
    const a3 = createdHybrid.assignments.find((x) => x.userId === 'usr-emp-3')!;

    // 3. Verify timer does NOT start on assignment
    assert.equal(a1.status, 'assigned');
    assert.equal(a1.startedAt, undefined);
    assert.equal(a1.totalElapsedSeconds, 0);

    // 4. Advance 2 hours before employee clicks Start Goal — elapsed MUST stay 0
    fakeNowMs += 2 * 3600 * 1000;
    const beforeStartDash = svc.getDashboard('usr-emp-1');
    const a1BeforeStart = beforeStartDash.myAssignments.find((x) => x.id === a1.id)!;
    assert.equal(a1BeforeStart.liveElapsedSeconds, 0);
    assert.equal(a1BeforeStart.liveActiveSeconds, 0);

    // 5. Emp1 starts goal, works 1 day 2 hours, pauses 3 hours, resumes, works 1 hour, submits
    const started1 = await svc.startGoal('usr-emp-1', a1.id);
    assert.equal(started1.status, 'in_progress');
    assert.equal(started1.startedAt, '2026-12-01T11:00:00.000Z');

    // Work 26 hours (1d 2h)
    fakeNowMs += (26 * 3600) * 1000;
    const paused1 = await svc.pauseGoal('usr-emp-1', a1.id, 'Waiting for staging access');
    assert.equal(paused1.status, 'paused');

    // Paused for 3 hours
    fakeNowMs += (3 * 3600) * 1000;
    const resumed1 = await svc.resumeGoal('usr-emp-1', a1.id);
    assert.equal(resumed1.status, 'in_progress');
    assert.equal(resumed1.pausePeriods.length, 1);
    assert.equal(resumed1.totalPausedSeconds, 3 * 3600);

    // Work 1 more hour -> Total elapsed = 30h, Paused = 3h, Active = 27h
    fakeNowMs += 3600 * 1000;
    const submitted1 = await svc.submitGoalCompletion('usr-emp-1', a1.id, {
      note: 'Initial audit draft completed',
      evidenceUrl: 'https://example.com/audit-v1',
    });
    assert.equal(submitted1.status, 'pending_review');
    assert.equal(submitted1.totalElapsedSeconds, 30 * 3600);
    assert.equal(submitted1.totalPausedSeconds, 3 * 3600);
    assert.equal(submitted1.activeWorkingSeconds, 27 * 3600);
    assert.equal(submitted1.isLate, false);
    assert.equal(submitted1.coinsAwarded, 0); // ZERO automatic coins before approval!
    assert.equal(submitted1.submissionCount, 1);

    // Manager got notified
    const mgrNotif = db
      .read()
      .notifications.find((n) => n.userId === 'usr-mgr-alpha' && n.message.includes('Q4 Security Audit'));
    assert.ok(mgrNotif, 'Authorized manager should be notified on completion submission');

    // 6. Request corrections -> employee resubmits -> history preserved
    const corr1 = (
      await svc.reviewGoalSubmission('usr-mgr-alpha', a1.id, {
        decision: 'corrections_requested',
        reviewerNotes: 'Please add API rate-limit findings.',
      })
    ).assignment;
    assert.equal(corr1.status, 'corrections_requested');
    assert.equal(corr1.coinsAwarded, 0);

    fakeNowMs += 1800 * 1000; // +30 min
    const resub1 = await svc.submitGoalCompletion('usr-emp-1', a1.id, {
      note: 'Added rate-limit findings and remediation steps',
      evidenceUrl: 'https://example.com/audit-v2',
    });
    assert.equal(resub1.status, 'pending_review');
    assert.equal(resub1.submissionCount, 2);
    assert.equal(resub1.submissions.length, 2);

    // 7. Emp1 approved with high quality (95) -> earns base + quality + speed + deadline + rank1
    // Approval requires quality score 0..100
    await assert.rejects(
      () =>
        svc.reviewGoalSubmission('usr-mgr-alpha', a1.id, {
          decision: 'approved',
        }),
      (err: unknown) => (err as { code?: string }).code === 'QUALITY_SCORE_REQUIRED'
    );

    const approved1Res = await svc.reviewGoalSubmission('usr-mgr-alpha', a1.id, {
      decision: 'approved',
      qualityScore: 95,
      reviewerNotes: 'Thorough and accurate security audit.',
    });
    const approved1 = approved1Res.assignment;
    assert.ok(approved1Res.rewardAward);
    assert.ok(approved1Res.ledgerEntry);
    assert.equal(approved1.status, 'approved');
    assert.equal(approved1.rewardIssued, true);
    assert.equal(approved1.qualityScore, 95);
    assert.equal(approved1.speedBonusEligible, true);
    assert.ok(approved1.speedBonusAwarded > 0);
    assert.equal(approved1.deadlineBonusAwarded, 40);
    assert.equal(approved1.rankPosition, 1);
    assert.equal(approved1.rankingBonusAwarded, 150);

    const emp1BalanceAfterFirst = db.read().users.find((u) => u.id === 'usr-emp-1')!.coinsBalance;
    assert.equal(emp1BalanceAfterFirst, approved1.coinsAwarded);

    // 8. Duplicate reward prevention (double-approve MUST fail with 409)
    await assert.rejects(
      () =>
        svc.reviewGoalSubmission('usr-mgr-alpha', a1.id, {
          decision: 'approved',
          qualityScore: 100,
        }),
      (err: unknown) => (err as { code?: string }).code === 'REWARD_ALREADY_ISSUED'
    );
    assert.equal(
      db.read().users.find((u) => u.id === 'usr-emp-1')!.coinsBalance,
      emp1BalanceAfterFirst
    );

    // 9. Emp2 finishes VERY FAST (2h) but LOW QUALITY (50 < minQuality 70)
    // Speed alone MUST NOT earn speed bonus or ranking bonus!
    await svc.startGoal('usr-emp-2', a2.id);
    fakeNowMs += 2 * 3600 * 1000;
    await svc.submitGoalCompletion('usr-emp-2', a2.id, { note: 'Rushed submission' });
    const approved2 = (
      await svc.reviewGoalSubmission('usr-mgr-alpha', a2.id, {
        decision: 'approved',
        qualityScore: 50,
        reviewerNotes: 'Incomplete checks, rushed output.',
      })
    ).assignment;
    assert.equal(approved2.speedBonusEligible, false);
    assert.equal(approved2.speedBonusAwarded, 0);
    assert.equal(approved2.rankingBonusAwarded, 0);

    // 10. Rejection requires explanation
    await svc.startGoal('usr-emp-3', a3.id);
    fakeNowMs += 5 * 3600 * 1000;
    await svc.submitGoalCompletion('usr-emp-3', a3.id, { note: 'Wrong document' });
    await assert.rejects(
      () =>
        svc.reviewGoalSubmission('usr-mgr-alpha', a3.id, {
          decision: 'rejected',
          reviewerNotes: '',
        }),
      (err: unknown) => (err as { code?: string }).code === 'REVIEW_EXPLANATION_REQUIRED'
    );
    const rejected3 = (
      await svc.reviewGoalSubmission('usr-mgr-alpha', a3.id, {
        decision: 'rejected',
        reviewerNotes: 'Submitted wrong template.',
      })
    ).assignment;
    assert.equal(rejected3.status, 'rejected');
    assert.equal(rejected3.coinsAwarded, 0);

    // 11. Test Competitive mode & unrelated group isolation + custom weights 60/25/15
    const competitiveGoal = await svc.createGoal('usr-owner-a', {
      title: 'Unrelated Design Sprint',
      comparisonGroupKey: 'design-sprint-unrelated',
      assignmentScope: 'individual',
      assigneeUserIds: ['usr-emp-beta'],
      deadlineAt: '2026-12-10T09:00:00.000Z',
      distributionMode: 'competitive',
      qualityWeightPct: 60,
      speedWeightPct: 25,
      deadlineWeightPct: 15,
      baseCoins: 50,
      maxQualityBonusCoins: 50,
      maxSpeedBonusCoins: 80,
      deadlineBonusCoins: 40,
      rank1BonusCoins: 200,
    });
    const betaA = competitiveGoal.assignments[0];
    await svc.startGoal('usr-emp-beta', betaA.id);
    fakeNowMs += 3600 * 1000;
    await svc.submitGoalCompletion('usr-emp-beta', betaA.id, { note: 'Done' });
    const betaApproved = (
      await svc.reviewGoalSubmission('usr-mgr-beta', betaA.id, {
        decision: 'approved',
        qualityScore: 90,
        reviewerNotes: 'Great work',
      })
    ).assignment;
    // Competitive mode omits fixed baseCoins and centers rewards on ranking + quality
    assert.equal(betaApproved.baseCoinsAwarded, 0);
    assert.equal(betaApproved.rankingBonusAwarded, 200);

    // Verify rankings keep unrelated comparisonGroupKeys strictly separate
    const ownerDash = svc.getDashboard('usr-owner-a');
    assert.equal(ownerDash.rankings.length, 2);
    const auditGroup = ownerDash.rankings.find((r) => r.groupKey === 'q4-audit-group')!;
    const designGroup = ownerDash.rankings.find((r) => r.groupKey === 'design-sprint-unrelated')!;
    assert.ok(auditGroup.entries.every((e) => e.comparisonGroupKey === 'q4-audit-group'));
    assert.equal(designGroup.entries.length, 1);
    assert.equal(designGroup.entries[0].userId, 'usr-emp-beta');

    // 12. Verify FocusCoins transaction history metadata
    const emp1History = svc.getDashboard('usr-emp-1').coinHistory;
    assert.ok(emp1History.length >= 1);
    assert.equal(emp1History[0].goalId, createdHybrid.goal.id);
    assert.equal(emp1History[0].goalTitle, 'Q4 Security Audit');
    assert.equal(emp1History[0].goalAssignmentId, a1.id);
    assert.equal(emp1History[0].userId, 'usr-emp-1');
    assert.equal(emp1History[0].actorId, 'usr-mgr-alpha');
    assert.equal(emp1History[0].actorName, 'Mark Alpha Mgr');
    assert.ok(emp1History[0].amount > 0);
    assert.ok(emp1History[0].createdAt);

    // 13. Authorization & Isolation checks
    // Employee cannot see peer assignments or create goals
    const emp1Dash = svc.getDashboard('usr-emp-1');
    assert.equal(emp1Dash.isManager, false);
    assert.equal(emp1Dash.managedAssignments.length, 0);
    assert.ok(emp1Dash.myAssignments.every((x) => x.userId === 'usr-emp-1'));

    await assert.rejects(
      () =>
        svc.createGoal('usr-emp-1', {
          title: 'Unauthorized Goal',
          assignmentScope: 'individual',
          assigneeUserIds: ['usr-emp-2'],
          deadlineAt,
          distributionMode: 'individual',
        }),
      (err: unknown) => (err as { status?: number }).status === 403
    );

    // Cross-org manager blocked
    assert.throws(
      () => svc.getDashboard('usr-root-owner'),
      (err: unknown) =>
        (err as { status?: number; code?: string }).status === 403 &&
        (err as { code?: string }).code === 'PLATFORM_PRIVACY_BOUNDARY_DENIED'
    );

    // Beta manager cannot review Alpha assignment
    await assert.rejects(
      () =>
        svc.reviewGoalSubmission('usr-mgr-beta', a1.id, {
          decision: 'rejected',
          reviewerNotes: 'Not my team assignment',
        }),
      (err: unknown) => (err as { status?: number }).status === 403
    );

    // Non-owner manager cannot self-approve own goal
    const selfGoal = await svc.createGoal('usr-owner-a', {
      title: 'Manager Own Goal',
      assignmentScope: 'individual',
      assigneeUserIds: ['usr-mgr-alpha'],
      deadlineAt,
      distributionMode: 'individual',
    });
    const selfA = selfGoal.assignments[0];
    await svc.startGoal('usr-mgr-alpha', selfA.id);
    await svc.submitGoalCompletion('usr-mgr-alpha', selfA.id, { note: 'Self done' });
    await assert.rejects(
      () => svc.reviewGoalSubmission('usr-mgr-alpha', selfA.id, { decision: 'approved', qualityScore: 100 }),
      (err: unknown) => (err as { code?: string }).code === 'SELF_APPROVAL_FORBIDDEN'
    );

    // Cross-org owner cannot review Org A assignment
    await assert.rejects(
      () => svc.reviewGoalSubmission('usr-owner-b', selfA.id, { decision: 'approved', qualityScore: 100 }),
      (err: unknown) => (err as { status?: number }).status === 403
    );

    // 14. Persistence across fresh store / server restart
    const reloadedDb = createJsonFileDatabase<FocusDatabaseSchema>(
      dbPath,
      createInitialFocusDatabase
    );
    const reloadedSvc = new CompetitiveGoalBackendService(reloadedDb, { clock: () => fakeNowMs });
    const reloadedDash = reloadedSvc.getDashboard('usr-owner-a');
    assert.equal(reloadedDash.goals.length, 3);
    const persistedA1 = reloadedDash.managedAssignments.find((x) => x.id === a1.id)!;
    assert.equal(persistedA1.status, 'approved');
    assert.equal(persistedA1.coinsAwarded, approved1.coinsAwarded);
    assert.equal(persistedA1.pausePeriods.length, 1);
    assert.equal(persistedA1.submissions.length, 2);
  });

  it('enforces HTTP auth, privacy wall, and blocks forged client timestamps/scores via Express routes', async () => {
    const dbPath = createTempDbPath('http-routes');
    const srv = await startTestServer(dbPath);
    try {
      // Unauthenticated request denied
      const unauthRes = await apiJson(srv.baseUrl, '/api/competitive-goals');
      assert.equal(unauthRes.status, 401);

      // Bootstrap Platform Owner
      const rootRes = await apiJson<{ token: string }>(srv.baseUrl, '/api/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          displayName: 'Platform Root',
          email: 'root@focusgoals.test',
          password: 'RootPassword#2026!',
          organizationName: 'FOCUS Platform HQ',
        },
      });
      assert.equal(rootRes.status, 201);

      // ROOT PLATFORM OWNER blocked by privacy wall on GET and POST
      const wallGet = await apiJson<{ error: string }>(srv.baseUrl, '/api/competitive-goals', {
        token: rootRes.data.token,
      });
      assert.equal(wallGet.status, 403);
      assert.equal(wallGet.data.error, 'PLATFORM_PRIVACY_BOUNDARY_DENIED');

      const wallPost = await apiJson<{ error: string }>(srv.baseUrl, '/api/competitive-goals', {
        method: 'POST',
        token: rootRes.data.token,
        body: { title: 'Blocked', assignmentScope: 'individual', deadlineAt: '2027-01-01T00:00:00Z', distributionMode: 'individual' },
      });
      assert.equal(wallPost.status, 403);

      // Register Org A and invite an employee
      const orgARes = await apiJson<{
        token: string;
        workspace: { organization: { id: string }; currentUser: { id: string } };
      }>(srv.baseUrl, '/api/auth/register-business', {
        method: 'POST',
        body: {
          businessName: 'Apex Goals Ltd',
          ownerName: 'Owner One',
          email: 'owner@apexgoals.test',
          password: 'OwnerPassword#2026!',
          currency: 'USD',
          planTier: 'enterprise',
          billingCycle: 'monthly',
          seatLimit: 50,
          paymentConfirmed: true,
        },
      });
      assert.equal(orgARes.status, 201);
      const ownerToken = orgARes.data.token;

      // Create goal via HTTP
      const createRes = await apiJson<{ goal: { id: string }; assignments: Array<{ id: string }> }>(
        srv.baseUrl,
        '/api/competitive-goals',
        {
          method: 'POST',
          token: ownerToken,
          body: {
            title: 'HTTP End-to-End Goal',
            assignmentScope: 'individual',
            assigneeUserIds: [orgARes.data.workspace.currentUser.id],
            deadlineAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
            distributionMode: 'individual',
            baseCoins: 80,
            maxQualityBonusCoins: 40,
            maxSpeedBonusCoins: 20,
            deadlineBonusCoins: 10,
          },
        }
      );
      assert.equal(createRes.status, 201);
      const assignmentId = createRes.data.assignments[0].id;

      // Start goal via HTTP
      const startRes = await apiJson<{ status: string; startedAt: string }>(
        srv.baseUrl,
        `/api/competitive-goals/assignments/${assignmentId}/start`,
        { method: 'POST', token: ownerToken }
      );
      assert.equal(startRes.status, 200);
      assert.equal(startRes.data.status, 'in_progress');
      assert.ok(startRes.data.startedAt);

      // Submit goal with forged client timestamp & coins — server MUST ignore them
      const forgedTime = '2020-01-01T00:00:00.000Z';
      const submitRes = await apiJson<{
        status: string;
        submittedAt: string;
        coinsAwarded: number;
        qualityScore?: number;
      }>(srv.baseUrl, `/api/competitive-goals/assignments/${assignmentId}/submit`, {
        method: 'POST',
        token: ownerToken,
        body: {
          note: 'Completed deliverable',
          submittedAt: forgedTime,
          coinsAwarded: 999999,
          qualityScore: 100,
        },
      });
      assert.equal(submitRes.status, 200);
      assert.equal(submitRes.data.status, 'pending_review');
      assert.notEqual(submitRes.data.submittedAt, forgedTime);
      assert.equal(submitRes.data.coinsAwarded, 0);
      assert.equal(submitRes.data.qualityScore, undefined);

      // Dashboard GET works and exposes serverNowUtc
      const dashRes = await apiJson<CompetitiveGoalsDashboardPayload>(
        srv.baseUrl,
        '/api/competitive-goals',
        { token: ownerToken }
      );
      assert.equal(dashRes.status, 200);
      assert.ok(dashRes.data.serverNowUtc);
      assert.equal(dashRes.data.reviewQueue.length, 1);

      // Delete goal via HTTP
      const delRes = await apiJson<{ deleted: boolean }>(
        srv.baseUrl,
        `/api/competitive-goals/${createRes.data.goal.id}`,
        { method: 'DELETE', token: ownerToken }
      );
      assert.equal(delRes.status, 200);
      assert.equal(delRes.data.deleted, true);
    } finally {
      await srv.close();
    }
  });

  it('includes normalized PostgreSQL DDL, RLS enforcement, Platform Owner wall, and anti-duplicate constraints in Migration 017', () => {
    const sqlPath = path.resolve(
      process.cwd(),
      'migrations',
      '017_competitive_goals_performance_rewards.sql'
    );
    const sql = fs.readFileSync(sqlPath, 'utf8');

    for (const table of [
      'competitive_goals',
      'competitive_goal_assignments',
      'competitive_goal_pause_periods',
      'competitive_goal_submissions',
      'competitive_goal_reward_awards',
    ]) {
      assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}`));
      assert.match(sql, new RegExp(`'${table}'`));
    }
    assert.match(sql, /ALTER TABLE public\.%I ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /ALTER TABLE public\.%I FORCE ROW LEVEL SECURITY/);

    assert.match(sql, /NOT public\.app_is_platform_owner\(\)/);
    assert.match(sql, /organization_id = public\.app_current_org_id\(\)/);
    assert.match(sql, /chk_competitive_goals_weights_sum/);
    assert.match(sql, /UNIQUE \(organization_id, assignment_id, award_kind\)/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS goal_id/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS goal_title/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS goal_assignment_id/);
  });
});
