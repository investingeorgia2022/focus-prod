import type {
  CompetitiveGoalAssignmentView,
  CompetitiveGoalScoringConfig,
} from '../../server/competitiveGoalTypes';
import type { CompetitiveGoalsCopy } from '../../i18n/competitiveGoalsCopy';

/**
 * Formats seconds into explicit Days / Hours / Minutes strings for both employee and manager views.
 */
export function formatDurationDHM(
  totalSeconds: number,
  labels: Pick<CompetitiveGoalsCopy['labels'], 'daysShort' | 'hoursShort' | 'minutesShort'>
): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);

  if (days > 0) {
    return `${days}${labels.daysShort} ${hours}${labels.hoursShort} ${minutes}${labels.minutesShort}`;
  }
  if (hours > 0) {
    return `${hours}${labels.hoursShort} ${minutes}${labels.minutesShort}`;
  }
  return `${minutes}${labels.minutesShort}`;
}

export function formatUtcTimestamp(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min} UTC`;
}

export function getSafeEvidenceUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function computeLiveAssignmentSeconds(
  assignment: CompetitiveGoalAssignmentView,
  clientNowMs: number,
  serverOffsetMs: number
): { elapsedSeconds: number; activeSeconds: number; pausedSeconds: number } {
  const serverNow = clientNowMs + serverOffsetMs;
  if (!assignment.startedAt) {
    return {
      elapsedSeconds: assignment.liveElapsedSeconds,
      activeSeconds: assignment.liveActiveSeconds,
      pausedSeconds: assignment.totalPausedSeconds,
    };
  }

  const startedMs = Date.parse(assignment.startedAt);
  if (Number.isNaN(startedMs)) {
    return {
      elapsedSeconds: assignment.liveElapsedSeconds,
      activeSeconds: assignment.liveActiveSeconds,
      pausedSeconds: assignment.totalPausedSeconds,
    };
  }

  if (
    assignment.status === 'pending_review' ||
    assignment.status === 'approved' ||
    assignment.status === 'rejected'
  ) {
    return {
      elapsedSeconds: assignment.totalElapsedSeconds,
      activeSeconds: assignment.activeWorkingSeconds,
      pausedSeconds: assignment.totalPausedSeconds,
    };
  }

  let pausedSeconds = assignment.totalPausedSeconds;
  if (assignment.status === 'paused' && assignment.pausedAt) {
    const pausedMs = Date.parse(assignment.pausedAt);
    if (!Number.isNaN(pausedMs) && serverNow > pausedMs) {
      pausedSeconds += Math.floor((serverNow - pausedMs) / 1000);
    }
  }

  const elapsedSeconds = Math.max(0, Math.floor((serverNow - startedMs) / 1000));
  const activeSeconds = Math.max(0, elapsedSeconds - pausedSeconds);
  return { elapsedSeconds, activeSeconds, pausedSeconds };
}

export function estimateMaxPotentialCoins(
  scoring: CompetitiveGoalScoringConfig,
  distributionMode: 'individual' | 'competitive' | 'hybrid'
): number {
  const rankMax = Math.max(
    scoring.rank1BonusCoins,
    scoring.rank2BonusCoins,
    scoring.rank3BonusCoins
  );
  if (distributionMode === 'competitive') {
    return scoring.baseCoins + scoring.maxQualityBonusCoins + rankMax;
  }
  if (distributionMode === 'hybrid') {
    return (
      scoring.baseCoins +
      scoring.maxQualityBonusCoins +
      scoring.maxSpeedBonusCoins +
      scoring.deadlineBonusCoins +
      rankMax
    );
  }
  return (
    scoring.baseCoins +
    scoring.maxQualityBonusCoins +
    scoring.maxSpeedBonusCoins +
    scoring.deadlineBonusCoins
  );
}

/**
 * Mirrors server-side preview formula strictly for UI display while reviewing.
 * Authoritative values are always computed and persisted by the backend.
 */
export function previewManagerReviewCoins(params: {
  assignment: CompetitiveGoalAssignmentView;
  qualityScore: number;
}) {
  const { assignment } = params;
  const { scoring, distributionMode, deadlineAt } = assignment.goal;
  const quality = Math.max(0, Math.min(100, Math.round(params.qualityScore)));
  const submittedMs = assignment.submittedAt ? Date.parse(assignment.submittedAt) : Date.now();
  const deadlineMs = Date.parse(deadlineAt);
  const isLate = !Number.isNaN(deadlineMs) && submittedMs > deadlineMs;
  const deadlineScore = isLate ? 0 : 100;
  const speedEligible = quality >= scoring.minQualityForSpeedBonus;

  const assignedMs = Date.parse(assignment.startedAt ?? assignment.assignedAt);
  const windowSec =
    scoring.expectedDurationSeconds && scoring.expectedDurationSeconds > 0
      ? scoring.expectedDurationSeconds
      : !Number.isNaN(deadlineMs) && !Number.isNaN(assignedMs) && deadlineMs > assignedMs
      ? Math.max(60, Math.floor((deadlineMs - assignedMs) / 1000))
      : 3600;

  const activeSec = Math.max(0, assignment.activeWorkingSeconds);
  let speedScore = 0;
  if (activeSec <= windowSec * 0.5) speedScore = 100;
  else if (activeSec >= windowSec * 1.5) speedScore = 0;
  else {
    const ratio = (activeSec - windowSec * 0.5) / windowSec;
    speedScore = Math.max(0, Math.min(100, Math.round((1 - ratio) * 100)));
  }

  const finalScore = Number(
    (
      quality * (scoring.qualityWeightPct / 100) +
      speedScore * (scoring.speedWeightPct / 100) +
      deadlineScore * (scoring.deadlineWeightPct / 100)
    ).toFixed(2)
  );

  const baseCoins = distributionMode === 'competitive' ? 0 : Math.max(0, Math.round(scoring.baseCoins));
  const qualityBonus = Math.round(scoring.maxQualityBonusCoins * (quality / 100));
  const speedBonus = speedEligible
    ? Math.round(scoring.maxSpeedBonusCoins * (speedScore / 100))
    : 0;
  const deadlineBonus = !isLate ? Math.max(0, Math.round(scoring.deadlineBonusCoins)) : 0;

  return {
    qualityScore: quality,
    speedScore,
    deadlineScore,
    finalScore,
    isLate,
    speedEligible,
    baseCoins,
    qualityBonus,
    speedBonus,
    deadlineBonus,
    totalBeforeRank: baseCoins + qualityBonus + speedBonus + deadlineBonus,
  };
}

export function getStatusBadgeClasses(status: CompetitiveGoalAssignmentView['status']): string {
  switch (status) {
    case 'approved':
      return 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'pending_review':
      return 'border-[#F5C518]/50 bg-[#F5C518]/15 text-[#8B6D1B] dark:border-[#F5C518]/45 dark:bg-[#D4AF37]/15 dark:text-[#FFE26A]';
    case 'in_progress':
      return 'border-sky-500/40 bg-sky-50 text-sky-700 dark:border-sky-500/35 dark:bg-sky-950/50 dark:text-sky-300';
    case 'paused':
      return 'border-amber-500/40 bg-amber-50 text-amber-700 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-300';
    case 'corrections_requested':
      return 'border-orange-500/40 bg-orange-50 text-orange-700 dark:border-orange-500/35 dark:bg-orange-950/50 dark:text-orange-300';
    case 'rejected':
      return 'border-rose-500/40 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-300';
    default:
      return 'border-[#E2DED5] bg-[#F7F6F2] text-slate-700 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-[#A3A3A3]';
  }
}
