/**
 * @fileoverview Phase 3 pure Focus Session domain policy, server-authoritative
 * elapsed-time calculator, and non-surveillance metadata guard.
 *
 * Enforces approved FOCUS-PHASE-3-FINAL invariants without inventing [OPEN]
 * Rewards Engine formulas or privacy policies:
 * - Default planned duration: 25 minutes (1500 seconds)
 * - Maximum planned duration: 180 minutes (10800 seconds)
 * - Unlimited pause/resume intervals with server-authoritative elapsed seconds
 * - Manual abandonment only (`cancelled`), no automatic timeout/deletion/TTL
 * - Strict anti-surveillance metadata validation on FocusEvents
 * - Full reuse of Phase 0–2 persisted-document and transition validators
 */

import { ACCESS_DOMAINS } from '../access/domains';
import {
  FocusEventDoc,
  FocusEventType,
  FocusSessionDoc,
  FocusSessionStatus,
  SchoolFocusEventDoc,
  SchoolFocusSessionDoc,
  WorkFocusEventDoc,
  WorkFocusSessionDoc,
} from '../database/schemas/focusAndRewards';
import { IsoTimestampString } from '../database/types';
import {
  validateFocusEventDoc,
  validateFocusSessionDoc,
  validateFocusSessionFinalization,
  validateFocusSessionMutation,
} from '../database/validation';
import { isValidIsoTimestamp } from '../organizations/validation';
import { RuntimeServiceError } from './ports';

export const FOCUS_SESSION_LIMITS = {
  DEFAULT_DURATION_SECONDS: 25 * 60, // 1500s (25 minutes)
  MAX_DURATION_SECONDS: 180 * 60, // 10800s (180 minutes)
  MAX_EVENT_METADATA_KEYS: 8,
  MAX_EVENT_METADATA_STRING_LENGTH: 128,
} as const;

/**
 * Strict allowlist of non-surveillance metadata keys permitted on `FocusEventDoc`.
 */
export const ALLOWED_FOCUS_EVENT_METADATA_KEYS: ReadonlySet<string> = new Set([
  'reasonCode',
  'breakType',
  'structureId',
  'clientSequence',
]);

/**
 * Explicit defense-in-depth blocklist for invasive employee/student surveillance keys.
 */
const SURVEILLANCE_KEY_PATTERN =
  /(keystroke|keylog|keypress|webcam|camera|screenshot|screen_?capture|window_?title|active_?window|app_?usage|browser_?history|visited_?url|\burl\b|tab_?title|mouse|cursor|idle_?mouse|gps|latitude|longitude|location|audio|microphone|video|message_?body|chat_?content|clipboard)/i;

const EVENT_METADATA_KEY_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * Resolves and validates a requested planned duration against approved Phase 3 bounds:
 * - Defaults to 25 minutes (1500 seconds) when omitted
 * - Rejects non-integers, <= 0, and > 180 minutes (10800 seconds)
 */
export function resolvePlannedDurationSeconds(
  requestedDurationSeconds?: number
): number {
  if (requestedDurationSeconds === undefined) {
    return FOCUS_SESSION_LIMITS.DEFAULT_DURATION_SECONDS;
  }

  if (
    typeof requestedDurationSeconds !== 'number' ||
    !Number.isFinite(requestedDurationSeconds) ||
    !Number.isInteger(requestedDurationSeconds)
  ) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      'Planned targetDurationSeconds must be a finite integer number of seconds.'
    );
  }

  if (requestedDurationSeconds <= 0) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      'Planned targetDurationSeconds must be greater than 0 seconds.'
    );
  }

  if (requestedDurationSeconds > FOCUS_SESSION_LIMITS.MAX_DURATION_SECONDS) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `Planned targetDurationSeconds (${requestedDurationSeconds}s) exceeds maximum allowed ${FOCUS_SESSION_LIMITS.MAX_DURATION_SECONDS}s (180 minutes).`
    );
  }

  return requestedDurationSeconds;
}

export function isSessionActiveOrPaused(status: FocusSessionStatus): boolean {
  return status === 'active' || status === 'paused';
}

export function isSessionTerminal(status: FocusSessionStatus): boolean {
  return status === 'completed' || status === 'cancelled';
}

/**
 * Validates optional `FocusEventDoc.metadata`, failing closed against
 * surveillance fields, oversized payloads, or unsupported value types.
 */
export function validateNonSurveillanceEventMetadata(
  metadata: unknown
): Readonly<Record<string, string | number | boolean>> | undefined {
  if (metadata === undefined) {
    return undefined;
  }

  if (
    metadata === null ||
    typeof metadata !== 'object' ||
    Array.isArray(metadata)
  ) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      'FocusEvent metadata must be a plain key-value object when provided.'
    );
  }

  const entries = Object.entries(metadata as Record<string, unknown>);
  if (entries.length > FOCUS_SESSION_LIMITS.MAX_EVENT_METADATA_KEYS) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `FocusEvent metadata cannot exceed ${FOCUS_SESSION_LIMITS.MAX_EVENT_METADATA_KEYS} keys.`
    );
  }

  const sanitized: Record<string, string | number | boolean> = {};
  for (const [key, value] of entries) {
    if (!EVENT_METADATA_KEY_PATTERN.test(key)) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Invalid FocusEvent metadata key "${key}".`
      );
    }

    if (SURVEILLANCE_KEY_PATTERN.test(key)) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Surveillance metadata key "${key}" is strictly prohibited.`
      );
    }

    if (!ALLOWED_FOCUS_EVENT_METADATA_KEYS.has(key)) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Unsupported FocusEvent metadata key "${key}". Only non-surveillance lifecycle keys are allowed.`
      );
    }

    if (typeof value === 'string') {
      if (value.length > FOCUS_SESSION_LIMITS.MAX_EVENT_METADATA_STRING_LENGTH) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `FocusEvent metadata string value for "${key}" exceeds ${FOCUS_SESSION_LIMITS.MAX_EVENT_METADATA_STRING_LENGTH} characters.`
        );
      }
      sanitized[key] = value;
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `FocusEvent metadata numeric value for "${key}" must be finite.`
        );
      }
      sanitized[key] = value;
    } else if (typeof value === 'boolean') {
      sanitized[key] = value;
    } else {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `FocusEvent metadata value for "${key}" must be a string, finite number, or boolean.`
      );
    }
  }

  return Object.keys(sanitized).length > 0 ? sanitized : undefined;
}

const TRANSITION_EVENT_PRIORITY: Readonly<Record<FocusEventType, number>> = {
  session_started: 0,
  session_resumed: 1,
  break_taken: 2,
  session_paused: 3,
  session_completed: 4,
  session_cancelled: 4,
};

/**
 * Computes server-authoritative `elapsedFocusedSeconds` purely from persisted
 * `FocusSessionDoc.startedAt`, immutable lifecycle `FocusEventDoc[]`, and the
 * authoritative server timestamp `atIso`.
 *
 * Client-submitted timers or elapsed seconds are never accepted.
 */
export function computeServerElapsedFocusedSeconds(
  session: FocusSessionDoc,
  events: readonly FocusEventDoc[],
  atIso: IsoTimestampString
): number {
  const sessionCheck = validateFocusSessionDoc(session);
  if (!sessionCheck.valid) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `Invalid FocusSessionDoc: ${sessionCheck.errors[0]}`
    );
  }

  if (!isValidIsoTimestamp(atIso)) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      'Server calculation timestamp must be a valid ISO 8601 string.'
    );
  }

  const atMs = Date.parse(atIso);
  const startedAtMs = Date.parse(session.startedAt);
  if (atMs < startedAtMs) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `Server timestamp "${atIso}" cannot predate session startedAt "${session.startedAt}".`
    );
  }

  const orderedEvents = [...events]
    .map((event) => {
      if (
        event.organizationId !== session.organizationId ||
        event.organizationType !== session.organizationType ||
        event.domain !== session.domain ||
        event.sessionId !== session.id ||
        event.userId !== session.userId
      ) {
        throw new RuntimeServiceError(
          'CROSS_DOMAIN_DENIED',
          `FocusEvent "${event.id}" does not match parent session "${session.id}" ownership.`
        );
      }
      if (!isValidIsoTimestamp(event.occurredAt)) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `FocusEvent "${event.id}" has invalid occurredAt timestamp.`
        );
      }
      const eventMs = Date.parse(event.occurredAt);
      if (eventMs < startedAtMs) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `FocusEvent "${event.id}" occurred before session startedAt.`
        );
      }
      if (eventMs > atMs) {
        throw new RuntimeServiceError(
          'VALIDATION_FAILED',
          `FocusEvent "${event.id}" occurred in the future relative to server clock "${atIso}".`
        );
      }
      return { event, eventMs };
    })
    .sort((a, b) => {
      if (a.eventMs !== b.eventMs) return a.eventMs - b.eventMs;
      return (
        TRANSITION_EVENT_PRIORITY[a.event.eventType] -
        TRANSITION_EVENT_PRIORITY[b.event.eventType]
      );
    });

  if (orderedEvents.length === 0) {
    if (session.elapsedFocusedSeconds > 0 && session.status === 'active') {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Session "${session.id}" has prior elapsed seconds without lifecycle event history.`
      );
    }
    if (session.status === 'paused' || isSessionTerminal(session.status)) {
      return session.elapsedFocusedSeconds;
    }
    if (session.status === 'scheduled') {
      return 0;
    }
    return Math.max(
      session.elapsedFocusedSeconds,
      Math.floor((atMs - startedAtMs) / 1000)
    );
  }

  let totalActiveMs = 0;
  let activeSegmentStartMs: number | null = null;
  let hasStarted = false;
  let isTerminal = false;

  for (const { event, eventMs } of orderedEvents) {
    if (isTerminal) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Unexpected FocusEvent "${event.eventType}" after terminal session event.`
      );
    }

    switch (event.eventType) {
      case 'session_started':
        if (hasStarted) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Duplicate session_started event found on session "${session.id}".`
          );
        }
        hasStarted = true;
        activeSegmentStartMs = eventMs;
        break;

      case 'session_paused':
        if (activeSegmentStartMs === null) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Invalid session_paused event on session "${session.id}" while not active.`
          );
        }
        totalActiveMs += Math.max(0, eventMs - activeSegmentStartMs);
        activeSegmentStartMs = null;
        break;

      case 'session_resumed':
        if (!hasStarted) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Cannot process session_resumed before session_started on session "${session.id}".`
          );
        }
        if (activeSegmentStartMs !== null) {
          throw new RuntimeServiceError(
            'VALIDATION_FAILED',
            `Invalid session_resumed event on session "${session.id}" while already active.`
          );
        }
        activeSegmentStartMs = eventMs;
        break;

      case 'break_taken':
        // Informational non-surveillance lifecycle marker; does not mutate active timer.
        break;

      case 'session_completed':
      case 'session_cancelled':
        if (activeSegmentStartMs !== null) {
          totalActiveMs += Math.max(0, eventMs - activeSegmentStartMs);
          activeSegmentStartMs = null;
        }
        isTerminal = true;
        break;
    }
  }

  if (session.status === 'paused' && activeSegmentStartMs !== null) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `Paused session "${session.id}" has unclosed active focus interval in event history.`
    );
  }

  if (session.status === 'active' && !isTerminal) {
    if (activeSegmentStartMs === null) {
      throw new RuntimeServiceError(
        'VALIDATION_FAILED',
        `Active session "${session.id}" has no open focus interval in event history.`
      );
    }
    totalActiveMs += Math.max(0, atMs - activeSegmentStartMs);
  }

  const computedSeconds = Math.floor(totalActiveMs / 1000);
  const maxWallClockSeconds = Math.floor((atMs - startedAtMs) / 1000);
  if (session.elapsedFocusedSeconds > maxWallClockSeconds + 1) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `Persisted elapsedFocusedSeconds (${session.elapsedFocusedSeconds}s) exceeds server wall-clock elapsed duration (${maxWallClockSeconds}s).`
    );
  }

  return Math.max(session.elapsedFocusedSeconds, computedSeconds);
}

/**
 * Constructs and validates an updated `FocusSessionDoc` and matching `FocusEventDoc`
 * for `pause` or `resume`, enforcing Phase 3 state rules and Phase 0–2 validators.
 */
export function buildSessionPauseOrResumeTransition(params: {
  readonly existingSession: FocusSessionDoc;
  readonly existingEvents: readonly FocusEventDoc[];
  readonly action: 'pause' | 'resume';
  readonly eventId: string;
  readonly nowIso: IsoTimestampString;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}): {
  readonly nextSession: FocusSessionDoc;
  readonly event: FocusEventDoc;
} {
  const { existingSession, existingEvents, action, eventId, nowIso } = params;
  const sanitizedMetadata = validateNonSurveillanceEventMetadata(params.metadata);

  if (
    existingSession.validatedAt !== undefined ||
    isSessionTerminal(existingSession.status)
  ) {
    throw new RuntimeServiceError(
      'CONFLICT',
      `Cannot ${action} focus session "${existingSession.id}" because it is already "${existingSession.status}".`
    );
  }

  if (action === 'pause' && existingSession.status !== 'active') {
    throw new RuntimeServiceError(
      'CONFLICT',
      `Only an "active" focus session can be paused (current status: "${existingSession.status}").`
    );
  }

  if (action === 'resume' && existingSession.status !== 'paused') {
    throw new RuntimeServiceError(
      'CONFLICT',
      `Only a "paused" focus session can be resumed (current status: "${existingSession.status}").`
    );
  }

  const elapsedFocusedSeconds = computeServerElapsedFocusedSeconds(
    existingSession,
    existingEvents,
    nowIso
  );

  const nextStatus: FocusSessionStatus = action === 'pause' ? 'paused' : 'active';
  const mutationCheck = validateFocusSessionMutation(existingSession, {
    status: nextStatus,
    elapsedFocusedSeconds,
    updatedAt: nowIso,
  });
  if (!mutationCheck.valid) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `FocusSession transition "${action}" failed validation: ${mutationCheck.errors[0]}`
    );
  }

  const nextSession: FocusSessionDoc = {
    ...existingSession,
    status: nextStatus,
    elapsedFocusedSeconds,
    updatedAt: nowIso,
  };

  const eventType: FocusEventType =
    action === 'pause' ? 'session_paused' : 'session_resumed';

  const event = buildScopedFocusEventDoc({
    eventId,
    session: existingSession,
    eventType,
    occurredAt: nowIso,
    metadata: sanitizedMetadata,
  });

  // Re-validate event strictly against the pre-transition active/paused session.
  const eventCheck = validateFocusEventDoc(event, existingSession);
  if (!eventCheck.valid) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `FocusEvent "${event.id}" failed validation: ${eventCheck.errors[0]}`
    );
  }

  return { nextSession, event };
}

/**
 * Constructs and validates a terminal transition + server finalization (`completed`
 * or manually abandoned `cancelled`) along with its matching terminal `FocusEventDoc`.
 */
export function buildSessionCompletionOrAbandonTransition(params: {
  readonly existingSession: FocusSessionDoc;
  readonly existingEvents: readonly FocusEventDoc[];
  readonly terminalStatus: 'completed' | 'cancelled';
  readonly eventId: string;
  readonly nowIso: IsoTimestampString;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}): {
  readonly finalizedSession: FocusSessionDoc;
  readonly event: FocusEventDoc;
} {
  const { existingSession, existingEvents, terminalStatus, eventId, nowIso } =
    params;
  const sanitizedMetadata = validateNonSurveillanceEventMetadata(params.metadata);

  if (existingSession.validatedAt !== undefined) {
    throw new RuntimeServiceError(
      'CONFLICT',
      `Focus session "${existingSession.id}" is already validated and immutable.`
    );
  }

  if (!isSessionActiveOrPaused(existingSession.status)) {
    throw new RuntimeServiceError(
      'CONFLICT',
      `Focus session "${existingSession.id}" in status "${existingSession.status}" cannot transition to "${terminalStatus}".`
    );
  }

  const elapsedFocusedSeconds = computeServerElapsedFocusedSeconds(
    existingSession,
    existingEvents,
    nowIso
  );

  const eventType: FocusEventType =
    terminalStatus === 'completed' ? 'session_completed' : 'session_cancelled';

  const event = buildScopedFocusEventDoc({
    eventId,
    session: existingSession,
    eventType,
    occurredAt: nowIso,
    metadata: sanitizedMetadata,
  });

  // Event MUST be validated while parent session is still non-terminal/unvalidated.
  const eventCheck = validateFocusEventDoc(event, existingSession);
  if (!eventCheck.valid) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `Terminal FocusEvent "${event.id}" failed validation: ${eventCheck.errors[0]}`
    );
  }

  const finalizationCheck = validateFocusSessionFinalization(existingSession, {
    status: terminalStatus,
    endedAt: nowIso,
    validatedAt: nowIso,
    updatedAt: nowIso,
    elapsedFocusedSeconds,
  });
  if (!finalizationCheck.valid) {
    throw new RuntimeServiceError(
      'VALIDATION_FAILED',
      `FocusSession finalization failed validation: ${finalizationCheck.errors[0]}`
    );
  }

  const finalizedSession: FocusSessionDoc = {
    ...existingSession,
    status: terminalStatus,
    elapsedFocusedSeconds,
    endedAt: nowIso,
    validatedAt: nowIso,
    updatedAt: nowIso,
  };

  return { finalizedSession, event };
}

function buildScopedFocusEventDoc(params: {
  readonly eventId: string;
  readonly session: FocusSessionDoc;
  readonly eventType: FocusEventType;
  readonly occurredAt: IsoTimestampString;
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}): FocusEventDoc {
  if (params.session.domain === ACCESS_DOMAINS.SCHOOL) {
    const schoolEvent: SchoolFocusEventDoc = {
      id: params.eventId,
      organizationId: params.session.organizationId,
      organizationType: 'school',
      domain: 'school',
      createdBy: params.session.userId,
      sessionId: params.session.id,
      userId: params.session.userId,
      eventType: params.eventType,
      occurredAt: params.occurredAt,
      ...(params.metadata ? { metadata: params.metadata } : {}),
      createdAt: params.occurredAt,
      updatedAt: params.occurredAt,
      schemaVersion: 1,
    };
    return schoolEvent;
  }

  const workEvent: WorkFocusEventDoc = {
    id: params.eventId,
    organizationId: params.session.organizationId,
    organizationType: 'company',
    domain: 'work',
    createdBy: params.session.userId,
    sessionId: params.session.id,
    userId: params.session.userId,
    eventType: params.eventType,
    occurredAt: params.occurredAt,
    ...(params.metadata ? { metadata: params.metadata } : {}),
    createdAt: params.occurredAt,
    updatedAt: params.occurredAt,
    schemaVersion: 1,
  };
  return workEvent;
}

export type { SchoolFocusSessionDoc, WorkFocusSessionDoc };
