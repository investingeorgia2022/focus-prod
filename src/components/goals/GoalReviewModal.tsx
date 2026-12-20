import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CompetitiveGoalAssignmentView,
  CompetitiveGoalReviewDecision,
  ReviewCompetitiveGoalInput,
} from '../../server/competitiveGoalTypes';
import type { CompetitiveGoalsCopy } from '../../i18n/competitiveGoalsCopy';
import {
  formatDurationDHM,
  formatUtcTimestamp,
  getSafeEvidenceUrl,
  previewManagerReviewCoins,
} from './goalFormatters';

interface GoalReviewModalProps {
  assignment: CompetitiveGoalAssignmentView | null;
  onClose: () => void;
  onReview: (assignmentId: string, payload: ReviewCompetitiveGoalInput) => Promise<void>;
  copy: CompetitiveGoalsCopy;
}

export function GoalReviewModal({
  assignment,
  onClose,
  onReview,
  copy,
}: GoalReviewModalProps) {
  const [qualityScore, setQualityScore] = useState<string>('85');
  const [reviewerNotes, setReviewerNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const numericQuality = Number(qualityScore);
  const preview = useMemo(() => {
    if (!assignment || !Number.isFinite(numericQuality)) return null;
    return previewManagerReviewCoins({ assignment, qualityScore: numericQuality });
  }, [assignment, numericQuality]);

  if (!assignment) return null;

  const latestSubmission = assignment.submissions[assignment.submissions.length - 1];
  const safeEvidence = getSafeEvidenceUrl(latestSubmission?.evidenceUrl);

  const executeDecision = async (decision: CompetitiveGoalReviewDecision) => {
    setError(null);
    if (decision === 'approved') {
      if (
        qualityScore.trim() === '' ||
        !Number.isFinite(numericQuality) ||
        numericQuality < 0 ||
        numericQuality > 100
      ) {
        setError(copy.labels.qualityRequiredError);
        return;
      }
    } else if (!reviewerNotes.trim()) {
      setError(copy.labels.notesRequiredError);
      return;
    }

    setSubmitting(true);
    try {
      await onReview(assignment.id, {
        decision,
        qualityScore: decision === 'approved' ? Math.round(numericQuality) : undefined,
        reviewerNotes: reviewerNotes.trim(),
      });
      setReviewerNotes('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-goal-modal-title"
    >
      <div className="luxury-card flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#F5C518]/30 bg-white dark:bg-[#0B0B0B]">
        <div className="flex items-center justify-between border-b border-[#E2DED5] px-6 py-4 dark:border-white/[0.08]">
          <div>
            <h2
              id="review-goal-modal-title"
              className="font-display text-lg font-bold text-slate-950 dark:text-white"
            >
              {copy.labels.reviewModalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {assignment.goal.title} · {assignment.userName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.actions.cancel}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#A3A3A3] dark:hover:bg-white/[0.08]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Server-Verified Timestamps & Duration */}
          <div className="rounded-xl border border-[#E2DED5] bg-[#FAF9F6] p-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <Clock className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                {copy.labels.serverVerifiedUtc}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                  assignment.isLate
                    ? 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                    : 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                }`}
              >
                {assignment.isLate ? copy.labels.late : copy.labels.onTime}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.assignedAt}
                </p>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatUtcTimestamp(assignment.assignedAt)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.startedAt}
                </p>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatUtcTimestamp(assignment.startedAt)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.submittedAt}
                </p>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatUtcTimestamp(assignment.submittedAt)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.activeWorking}
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                  {formatDurationDHM(assignment.activeWorkingSeconds, copy.labels)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.totalElapsed}
                </p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                  {formatDurationDHM(assignment.totalElapsedSeconds, copy.labels)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.pausedTime}
                </p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-700 dark:text-[#D4D4D4]">
                  {formatDurationDHM(assignment.totalPausedSeconds, copy.labels)}
                </p>
              </div>
            </div>
          </div>

          {/* Latest Submission */}
          {latestSubmission && (
            <div className="rounded-xl border border-[#E2DED5] p-4 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <History className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                  {copy.labels.attemptNumber} #{latestSubmission.attemptNumber}
                </span>
                {safeEvidence && (
                  <a
                    href={safeEvidence}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {copy.actions.openEvidence}
                  </a>
                )}
              </div>
              <p className="mt-2 text-sm text-slate-700 dark:text-[#D4D4D4]">
                {latestSubmission.note || '—'}
              </p>

              {assignment.submissions.length > 1 && (
                <div className="mt-3 border-t border-[#E2DED5] pt-3 dark:border-white/[0.08]">
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                    {copy.labels.attemptHistory} ({assignment.submissions.length})
                  </p>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
                    {assignment.submissions.map((sub) => (
                      <li key={sub.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          #{sub.attemptNumber} · {formatUtcTimestamp(sub.submittedAt)}
                        </span>
                        <span>
                          {sub.reviewDecision ? `${sub.reviewDecision}` : copy.statuses.pending_review}
                          {sub.reviewerNotes ? ` — ${sub.reviewerNotes}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Quality Score & Feedback */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {copy.fields.qualityScore}
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={qualityScore}
                  onChange={(e) => setQualityScore(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3.5 py-2.5 font-mono text-base font-bold tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-[#FFE26A]"
                />
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {copy.fields.reviewerNotes}
                <textarea
                  rows={2}
                  value={reviewerNotes}
                  onChange={(e) => setReviewerNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                />
              </label>
            </div>
          </div>

          {/* Live Calculation Preview */}
          {preview && (
            <div className="rounded-xl border border-[#F5C518]/35 bg-[#D4AF37]/[0.06] p-4 dark:bg-[#D4AF37]/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  {copy.labels.previewTitle}
                </span>
                <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                  {copy.labels.finalScore}: {preview.finalScore}/100
                </span>
              </div>

              {!preview.speedEligible && (
                <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                  {copy.labels.speedBonusWithheld} (≥ {assignment.goal.scoring.minQualityForSpeedBonus})
                </p>
              )}

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                <div className="rounded-lg bg-white/70 p-2 dark:bg-black/40">
                  <p className="text-[10px] text-slate-500 dark:text-[#A3A3A3]">{copy.labels.base}</p>
                  <p className="font-mono font-bold tabular-nums text-slate-950 dark:text-white">
                    +{preview.baseCoins}
                  </p>
                </div>
                <div className="rounded-lg bg-white/70 p-2 dark:bg-black/40">
                  <p className="text-[10px] text-slate-500 dark:text-[#A3A3A3]">{copy.labels.qualityBonus}</p>
                  <p className="font-mono font-bold tabular-nums text-slate-950 dark:text-white">
                    +{preview.qualityBonus}
                  </p>
                </div>
                <div className="rounded-lg bg-white/70 p-2 dark:bg-black/40">
                  <p className="text-[10px] text-slate-500 dark:text-[#A3A3A3]">{copy.labels.speedBonus}</p>
                  <p className="font-mono font-bold tabular-nums text-slate-950 dark:text-white">
                    +{preview.speedBonus}
                  </p>
                </div>
                <div className="rounded-lg bg-white/70 p-2 dark:bg-black/40">
                  <p className="text-[10px] text-slate-500 dark:text-[#A3A3A3]">{copy.labels.deadlineBonus}</p>
                  <p className="font-mono font-bold tabular-nums text-slate-950 dark:text-white">
                    +{preview.deadlineBonus}
                  </p>
                </div>
                <div className="rounded-lg bg-[#D4AF37]/20 p-2">
                  <p className="text-[10px] font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                    {copy.labels.totalCoins}
                  </p>
                  <p className="font-mono text-sm font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    +{preview.totalBeforeRank}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Review Action Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
            <button
              type="button"
              disabled={submitting}
              onClick={() => executeDecision('rejected')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              <span>{copy.actions.reject}</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => executeDecision('corrections_requested')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-50 px-4 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-950/80"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{copy.actions.requestCorrections}</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => executeDecision('approved')}
              className="btn-gold-luxury inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-5 text-xs disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{copy.actions.approve}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
