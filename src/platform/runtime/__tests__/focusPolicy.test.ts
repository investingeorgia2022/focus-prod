/**
 * @fileoverview Dedicated unit tests for Phase 3 Component 1 (`focusSessionPolicy.ts`):
 * - Planned duration defaults (25 min / 1500s) and max cap (180 min / 10800s)
 * - Unlimited Pause/Resume server-authoritative elapsed seconds calculation
 * - Rejection of client-clock manipulation, out-of-order events, and invalid transitions
 * - Strict anti-surveillance metadata validation & cross-domain event checks
 *
 * Run via: `npx tsx src/platform/runtime/__tests__/focusPolicy.test.ts`
 */

import { ACCESS_DOMAINS } from '../../access/domains';
import {
  FocusEventDoc,
  FocusSessionDoc,
} from '../../database/schemas/focusAndRewards';
import {
  FOCUS_SESSION_LIMITS,
  RuntimeServiceError,
  buildSessionCompletionOrAbandonTransition,
  buildSessionPauseOrResumeTransition,
  computeServerElapsedFocusedSeconds,
  resolvePlannedDurationSeconds,
  validateNonSurveillanceEventMetadata,
} from '../index';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (expected: ${String(expected)}, actual: ${String(actual)})`
    );
  }
}

function expectRuntimeError(
  fn: () => void,
  expectedCode: string,
  message: string
): void {
  try {
    fn();
  } catch (err) {
    if (err instanceof RuntimeServiceError && err.code === expectedCode) {
      return;
    }
    throw new Error(
      `${message} (expected RuntimeServiceError(${expectedCode}), got ${String(err)})`
    );
  }
  throw new Error(`${message} (did not throw)`);
}

function runTest(name: string, fn: () => void): void {
  try {
    fn();
    results.push({ name, passed: true });
    console.log(`PASS: ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, error: message });
    console.error(`FAIL: ${name} -> ${message}`);
  }
}

function makeSchoolSession(overrides?: Partial<FocusSessionDoc>): FocusSessionDoc {
  return {
    id: 'sess-1',
    organizationId: 'school-1',
    organizationType: 'school',
    domain: ACCESS_DOMAINS.SCHOOL,
    createdBy: 'u-student-1',
    userId: 'u-student-1',
    status: 'active',
    targetDurationSeconds: 1500,
    elapsedFocusedSeconds: 0,
    startedAt: '2026-11-24T10:00:00Z',
    createdAt: '2026-11-24T10:00:00Z',
    updatedAt: '2026-11-24T10:00:00Z',
    schemaVersion: 1,
    ...(overrides as object),
  } as FocusSessionDoc;
}

function makeSchoolEvent(
  id: string,
  eventType: FocusEventDoc['eventType'],
  occurredAt: string
): FocusEventDoc {
  return {
    id,
    organizationId: 'school-1',
    organizationType: 'school',
    domain: ACCESS_DOMAINS.SCHOOL,
    createdBy: 'u-student-1',
    sessionId: 'sess-1',
    userId: 'u-student-1',
    eventType,
    occurredAt,
    createdAt: occurredAt,
    updatedAt: occurredAt,
    schemaVersion: 1,
  };
}

// 1. Duration policy: 25 min default, 180 min max, strict integer bounds
runTest('enforces 25-minute default duration and 180-minute maximum planned duration', () => {
  assertEqual(
    resolvePlannedDurationSeconds(undefined),
    1500,
    'Default duration is 25 minutes (1500s)'
  );
  assertEqual(
    FOCUS_SESSION_LIMITS.DEFAULT_DURATION_SECONDS,
    1500,
    'Default constant equals 1500s'
  );
  assertEqual(
    resolvePlannedDurationSeconds(10800),
    10800,
    'Maximum 180 minutes (10800s) accepted'
  );
  assertEqual(
    resolvePlannedDurationSeconds(60),
    60,
    'Valid intermediate integer seconds accepted'
  );

  expectRuntimeError(
    () => resolvePlannedDurationSeconds(0),
    'VALIDATION_FAILED',
    'Zero duration rejected'
  );
  expectRuntimeError(
    () => resolvePlannedDurationSeconds(-300),
    'VALIDATION_FAILED',
    'Negative duration rejected'
  );
  expectRuntimeError(
    () => resolvePlannedDurationSeconds(10801),
    'VALIDATION_FAILED',
    'Duration > 180 minutes rejected'
  );
  expectRuntimeError(
    () => resolvePlannedDurationSeconds(1500.5),
    'VALIDATION_FAILED',
    'Fractional duration rejected'
  );
  expectRuntimeError(
    () => resolvePlannedDurationSeconds(Number.NaN),
    'VALIDATION_FAILED',
    'NaN duration rejected'
  );
});

// 2. Unlimited Pause/Resume server-authoritative elapsed time calculation
runTest('computes server-authoritative elapsed focus seconds across unlimited pause/resume cycles', () => {
  let session = makeSchoolSession();
  const events: FocusEventDoc[] = [
    makeSchoolEvent('evt-0', 'session_started', '2026-11-24T10:00:00Z'),
  ];

  // Segment 1: 10:00:00 -> 10:05:00 (+300s) -> Pause 1
  const p1 = buildSessionPauseOrResumeTransition({
    existingSession: session,
    existingEvents: events,
    action: 'pause',
    eventId: 'evt-1',
    nowIso: '2026-11-24T10:05:00Z',
  });
  session = p1.nextSession;
  events.push(p1.event);
  assertEqual(session.status, 'paused', 'Session transitioned to paused (cycle 1)');
  assertEqual(session.elapsedFocusedSeconds, 300, '300s accumulated after pause 1');

  // Wait 10 minutes paused (10:05:00 -> 10:15:00) -> Resume 1 (must NOT count paused time)
  const r1 = buildSessionPauseOrResumeTransition({
    existingSession: session,
    existingEvents: events,
    action: 'resume',
    eventId: 'evt-2',
    nowIso: '2026-11-24T10:15:00Z',
  });
  session = r1.nextSession;
  events.push(r1.event);
  assertEqual(session.status, 'active', 'Session resumed (cycle 1)');
  assertEqual(session.elapsedFocusedSeconds, 300, 'Paused duration excluded on resume 1');

  // Segment 2: 10:15:00 -> 10:18:30 (+210s => total 510s) -> Pause 2
  const p2 = buildSessionPauseOrResumeTransition({
    existingSession: session,
    existingEvents: events,
    action: 'pause',
    eventId: 'evt-3',
    nowIso: '2026-11-24T10:18:30Z',
  });
  session = p2.nextSession;
  events.push(p2.event);
  assertEqual(session.elapsedFocusedSeconds, 510, '510s accumulated after pause 2');

  // Cycle 3..5 pause/resume cycles (verifying no artificial cap on pause/resume count)
  let currentSecOffset = 0;
  let ts = Date.parse('2026-11-24T10:20:00Z');
  for (let i = 0; i < 4; i += 1) {
    const resumeIso = new Date(ts).toISOString();
    const res = buildSessionPauseOrResumeTransition({
      existingSession: session,
      existingEvents: events,
      action: 'resume',
      eventId: `evt-r-${i}`,
      nowIso: resumeIso,
    });
    session = res.nextSession;
    events.push(res.event);

    ts += 30_000;
    currentSecOffset += 30;
    const pauseIso = new Date(ts).toISOString();
    const pau = buildSessionPauseOrResumeTransition({
      existingSession: session,
      existingEvents: events,
      action: 'pause',
      eventId: `evt-p-${i}`,
      nowIso: pauseIso,
    });
    session = pau.nextSession;
    events.push(pau.event);
    ts += 60_000;
  }

  assertEqual(
    session.elapsedFocusedSeconds,
    510 + currentSecOffset,
    'Multiple unlimited pause/resume segments summed accurately'
  );

  // Manual abandonment from paused state preserves focused seconds and stamps validatedAt
  const abandoned = buildSessionCompletionOrAbandonTransition({
    existingSession: session,
    existingEvents: events,
    terminalStatus: 'cancelled',
    eventId: 'evt-cancel',
    nowIso: '2026-11-24T10:35:00Z',
  });
  assertEqual(abandoned.finalizedSession.status, 'cancelled', 'Manual abandonment transitions to cancelled');
  assertEqual(
    abandoned.finalizedSession.elapsedFocusedSeconds,
    630,
    'Abandonment preserves accumulated focused seconds only'
  );
  assertEqual(
    abandoned.finalizedSession.validatedAt,
    '2026-11-24T10:35:00Z',
    'Server validatedAt stamped atomically'
  );
});

// 3. Invalid transitions, clock manipulation, and finalized immutability
runTest('rejects invalid state transitions, clock rollback, and post-finalization edits', () => {
  const active = makeSchoolSession();
  const events = [makeSchoolEvent('evt-0', 'session_started', '2026-11-24T10:00:00Z')];

  // Cannot resume an already active session
  expectRuntimeError(
    () =>
      buildSessionPauseOrResumeTransition({
        existingSession: active,
        existingEvents: events,
        action: 'resume',
        eventId: 'evt-bad-res',
        nowIso: '2026-11-24T10:01:00Z',
      }),
    'CONFLICT',
    'Cannot resume an already active session'
  );

  // Clock rollback earlier than startedAt rejected
  expectRuntimeError(
    () =>
      computeServerElapsedFocusedSeconds(active, events, '2026-11-24T09:59:59Z'),
    'VALIDATION_FAILED',
    'Clock before startedAt rejected'
  );

  // Cross-tenant event injected into session timeline rejected
  const crossDomainEvent: FocusEventDoc = {
    ...events[0],
    organizationId: 'work-1',
    organizationType: 'company',
    domain: ACCESS_DOMAINS.WORK,
  };
  expectRuntimeError(
    () =>
      computeServerElapsedFocusedSeconds(
        active,
        [crossDomainEvent],
        '2026-11-24T10:05:00Z'
      ),
    'CROSS_DOMAIN_DENIED',
    'Cross-domain event rejected from elapsed calculation'
  );

  // Completed session cannot be paused or re-finalized
  const completed = buildSessionCompletionOrAbandonTransition({
    existingSession: active,
    existingEvents: events,
    terminalStatus: 'completed',
    eventId: 'evt-done',
    nowIso: '2026-11-24T10:25:00Z',
  });
  expectRuntimeError(
    () =>
      buildSessionPauseOrResumeTransition({
        existingSession: completed.finalizedSession,
        existingEvents: [...events, completed.event],
        action: 'pause',
        eventId: 'evt-after',
        nowIso: '2026-11-24T10:26:00Z',
      }),
    'CONFLICT',
    'Validated completed session cannot be paused'
  );
  expectRuntimeError(
    () =>
      buildSessionCompletionOrAbandonTransition({
        existingSession: completed.finalizedSession,
        existingEvents: [...events, completed.event],
        terminalStatus: 'cancelled',
        eventId: 'evt-after-2',
        nowIso: '2026-11-24T10:26:00Z',
      }),
    'CONFLICT',
    'Validated session cannot be manually abandoned afterward'
  );
});

// 4. Anti-surveillance metadata guard
runTest('rejects surveillance or unrecognized metadata keys on FocusEvents while permitting safe lifecycle tags', () => {
  const safe = validateNonSurveillanceEventMetadata({
    reasonCode: 'user_break',
    breakType: 'hydration',
    clientSequence: 2,
  });
  assert(
    safe?.reasonCode === 'user_break' && safe?.clientSequence === 2,
    'Safe lifecycle metadata passes'
  );

  for (const badKey of [
    'keystrokes',
    'webcamFrame',
    'screenshotUrl',
    'activeWindowTitle',
    'browserHistory',
    'url',
    'gpsLocation',
    'clipboard',
    'arbitraryUnknownField',
  ]) {
    expectRuntimeError(
      () => validateNonSurveillanceEventMetadata({ [badKey]: 'captured' }),
      'VALIDATION_FAILED',
      `Surveillance/disallowed metadata key "${badKey}" must be rejected`
    );
  }
});

const failed = results.filter((r) => !r.passed);
console.log(
  `\nCompleted ${results.length} Phase 3 Component 1 tests: ${results.length - failed.length} passed, ${failed.length} failed.`
);
if (failed.length > 0) {
  throw new Error(
    `Phase 3 Component 1 tests failed (${failed.length}): ${failed
      .map((f) => f.name)
      .join(', ')}`
  );
}
