import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Coins,
  Flag,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { COMPETITIVE_GOALS_COPY } from '../../i18n/competitiveGoalsCopy';
import { useI18n } from '../../i18n/I18nContext';
import { competitiveGoalsApi } from '../../services/competitiveGoalsApiClient';
import type {
  CompetitiveGoalAssignmentView,
  CompetitiveGoalsDashboardPayload,
  CreateCompetitiveGoalInput,
  ReviewCompetitiveGoalInput,
} from '../../server/competitiveGoalTypes';
import { GoalCreateModal } from './GoalCreateModal';
import { GoalReviewModal } from './GoalReviewModal';
import {
  computeLiveAssignmentSeconds,
  estimateMaxPotentialCoins,
  formatDurationDHM,
  formatUtcTimestamp,
  getSafeEvidenceUrl,
  getStatusBadgeClasses,
} from './goalFormatters';

type GoalsTab = 'my_goals' | 'manager_dashboard' | 'review_queue' | 'rankings' | 'coin_history';

export function CompetitiveGoalsView({ embedded = false }: { embedded?: boolean }) {
  const { locale } = useI18n();
  const copy = COMPETITIVE_GOALS_COPY[locale];
  const { workspace } = useFocusApp();

  const isPlatformOwner = workspace?.currentUser.role === 'platform:platform_admin';

  const [dashboard, setDashboard] = useState<CompetitiveGoalsDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<GoalsTab>('my_goals');
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [createOpen, setCreateOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<CompetitiveGoalAssignmentView | null>(null);
  const [submitTarget, setSubmitTarget] = useState<CompetitiveGoalAssignmentView | null>(null);
  const [submitNote, setSubmitNote] = useState('');
  const [submitEvidence, setSubmitEvidence] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [pauseTarget, setPauseTarget] = useState<CompetitiveGoalAssignmentView | null>(null);
  const [pauseReason, setPauseReason] = useState('');

  const [deleteGoalTarget, setDeleteGoalTarget] = useState<{ id: string; title: string } | null>(null);

  const loadDashboard = useCallback(async () => {
    if (isPlatformOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await competitiveGoalsApi.getDashboard();
      setDashboard(data);
      const parsedServer = Date.parse(data.serverNowUtc);
      if (!Number.isNaN(parsedServer)) {
        setServerOffsetMs(parsedServer - Date.now());
      }
      if (data.isManager && data.reviewQueue.length > 0 && activeTab === 'my_goals' && data.myAssignments.length === 0) {
        setActiveTab('review_queue');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load goals.');
    } finally {
      setLoading(false);
    }
  }, [isPlatformOwner, activeTab]);

  useEffect(() => {
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlatformOwner]);

  // Tick every 15s for live Days/Hours/Minutes updates on active timers
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 5000);
  };

  const handleCreateGoal = async (payload: CreateCompetitiveGoalInput) => {
    await competitiveGoalsApi.createGoal(payload);
    flashNotice(copy.actions.save);
    await loadDashboard();
    setActiveTab('manager_dashboard');
  };

  const handleStartGoal = async (assignmentId: string) => {
    setBusyId(assignmentId);
    setError(null);
    try {
      await competitiveGoalsApi.startGoal(assignmentId);
      setNowMs(Date.now());
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start goal.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPause = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pauseTarget) return;
    setBusyId(pauseTarget.id);
    setError(null);
    try {
      await competitiveGoalsApi.pauseGoal(pauseTarget.id, pauseReason.trim() || undefined);
      setPauseTarget(null);
      setPauseReason('');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to pause goal.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResumeGoal = async (assignmentId: string) => {
    setBusyId(assignmentId);
    setError(null);
    try {
      await competitiveGoalsApi.resumeGoal(assignmentId);
      setNowMs(Date.now());
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resume goal.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTarget) return;
    setSubmitError(null);

    const trimmedUrl = submitEvidence.trim();
    if (trimmedUrl && !getSafeEvidenceUrl(trimmedUrl)) {
      setSubmitError(copy.labels.unsafeUrlError);
      return;
    }

    setBusyId(submitTarget.id);
    try {
      await competitiveGoalsApi.submitGoal(submitTarget.id, {
        note: submitNote.trim() || undefined,
        evidenceUrl: trimmedUrl || undefined,
      });
      setSubmitTarget(null);
      setSubmitNote('');
      setSubmitEvidence('');
      flashNotice(copy.labels.pendingReviewBanner);
      await loadDashboard();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReview = async (assignmentId: string, payload: ReviewCompetitiveGoalInput) => {
    await competitiveGoalsApi.reviewGoal(assignmentId, payload);
    if (payload.decision === 'approved') {
      flashNotice(copy.labels.approvedBanner);
    }
    await loadDashboard();
  };

  const handleConfirmDeleteGoal = async () => {
    if (!deleteGoalTarget) return;
    setBusyId(deleteGoalTarget.id);
    setError(null);
    try {
      await competitiveGoalsApi.deleteGoal(deleteGoalTarget.id);
      setDeleteGoalTarget(null);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete goal.');
    } finally {
      setBusyId(null);
    }
  };

  const isManager = Boolean(dashboard?.isManager);
  const summary = dashboard?.summary;

  const tabs = useMemo(() => {
    const items: Array<{ id: GoalsTab; label: string; count?: number }> = [
      { id: 'my_goals', label: copy.tabs.myGoals, count: dashboard?.myAssignments.length ?? 0 },
    ];
    if (isManager) {
      items.push({
        id: 'manager_dashboard',
        label: copy.tabs.managerDashboard,
        count: dashboard?.managedAssignments.length ?? 0,
      });
      items.push({
        id: 'review_queue',
        label: copy.tabs.reviewQueue,
        count: dashboard?.reviewQueue.length ?? 0,
      });
    }
    items.push({
      id: 'rankings',
      label: copy.tabs.rankings,
      count: dashboard?.rankings.length ?? 0,
    });
    items.push({
      id: 'coin_history',
      label: copy.tabs.coinHistory,
      count: dashboard?.coinHistory.length ?? 0,
    });
    return items;
  }, [copy.tabs, dashboard, isManager]);

  if (isPlatformOwner) {
    return (
      <div className={embedded ? '' : 'mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8'}>
        <div className="luxury-card rounded-2xl border border-[#F5C518]/30 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#8B6D1B] dark:text-[#FFE26A]">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display mt-4 text-xl font-bold text-slate-950 dark:text-white">
            {copy.privacyWallTitle}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600 dark:text-[#A3A3A3]">
            {copy.privacyWallBody}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={embedded ? 'space-y-6' : 'mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8'}>
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DED5] pb-5 dark:border-white/[0.08] sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
              {copy.pageTitle}
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#A3A3A3]">{copy.pageSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E2DED5] px-3.5 text-xs font-semibold text-slate-800 hover:border-[#F5C518]/50 dark:border-white/[0.12] dark:text-white dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{copy.refreshBtn}</span>
          </button>
          {isManager && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="btn-gold-luxury inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{copy.createGoalBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Notices / Errors */}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="luxury-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {copy.kpis.activeGoals}
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              {summary.totalGoals}
            </p>
          </div>
          <div className="luxury-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {copy.kpis.pendingReview}
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
              {summary.pendingReviewCount}
            </p>
          </div>
          <div className="luxury-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {copy.kpis.avgCompletionTime}
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
              {formatDurationDHM(summary.averageActiveSeconds, copy.labels)}
            </p>
          </div>
          <div className="luxury-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {copy.kpis.avgQualityScore}
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              {summary.averageQualityScore}
              <span className="text-xs font-normal text-slate-500 dark:text-[#A3A3A3]">/100</span>
            </p>
          </div>
          <div className="luxury-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {copy.kpis.onTimeRate}
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums">
              <span className="text-emerald-600 dark:text-emerald-400">{summary.onTimeCount}</span>
              <span className="mx-1 text-slate-400">/</span>
              <span className="text-rose-600 dark:text-rose-400">{summary.lateCount}</span>
            </p>
          </div>
          <div className="luxury-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {copy.kpis.coinsIssued}
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
              {summary.totalCoinsIssued.toLocaleString()}
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label={copy.pageTitle}
        className="flex flex-wrap gap-1.5 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'btn-gold-luxury'
                  : 'luxury-card text-slate-700 hover:border-[#F5C518]/40 dark:text-white'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-[#050505]/80' : 'text-slate-500 dark:text-[#A3A3A3]'
                  }`}
                >
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading && !dashboard ? (
        <div className="luxury-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
          {copy.loading}
        </div>
      ) : (
        <>
          {/* MY GOALS */}
          {activeTab === 'my_goals' && (
            <div className="space-y-4">
              {(!dashboard || dashboard.myAssignments.length === 0) ? (
                <div className="luxury-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.noMyGoals}
                </div>
              ) : (
                dashboard.myAssignments.map((a) => {
                  const live = computeLiveAssignmentSeconds(a, nowMs, serverOffsetMs);
                  const maxPotential = estimateMaxPotentialCoins(a.goal.scoring, a.goal.distributionMode);
                  const canStart = a.status === 'assigned';
                  const canPause = a.status === 'in_progress' && a.goal.allowPause;
                  const canResume = a.status === 'paused';
                  const canSubmit =
                    a.status === 'in_progress' ||
                    a.status === 'paused' ||
                    a.status === 'corrections_requested';

                  return (
                    <article
                      key={a.id}
                      className="luxury-card rounded-2xl border border-[#E2DED5] p-5 dark:border-white/[0.08]"
                    >
                      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${getStatusBadgeClasses(
                                a.status
                              )}`}
                            >
                              {copy.statuses[a.status]}
                            </span>
                            <span className="rounded-md border border-[#E2DED5] px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-white/[0.1] dark:text-[#A3A3A3]">
                              {copy.modes[a.goal.distributionMode]}
                            </span>
                            {a.goal.comparisonGroupKey && (
                              <span className="rounded-md border border-[#F5C518]/30 bg-[#D4AF37]/10 px-2 py-0.5 font-mono text-[11px] text-[#8B6D1B] dark:text-[#FFE26A]">
                                #{a.goal.comparisonGroupKey}
                              </span>
                            )}
                          </div>

                          <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                            {a.goal.title}
                          </h3>
                          {a.goal.description && (
                            <p className="text-sm text-slate-600 dark:text-[#A3A3A3]">
                              {a.goal.description}
                            </p>
                          )}

                          <div className="grid gap-2 pt-1 text-xs sm:grid-cols-2">
                            {a.goal.requirements && (
                              <div className="rounded-lg bg-[#FAF9F6] p-2.5 dark:bg-white/[0.03]">
                                <span className="font-semibold text-slate-700 dark:text-[#D4D4D4]">
                                  {copy.fields.requirements}:{' '}
                                </span>
                                <span className="text-slate-600 dark:text-[#A3A3A3]">
                                  {a.goal.requirements}
                                </span>
                              </div>
                            )}
                            {a.goal.qualityStandards && (
                              <div className="rounded-lg bg-[#FAF9F6] p-2.5 dark:bg-white/[0.03]">
                                <span className="font-semibold text-slate-700 dark:text-[#D4D4D4]">
                                  {copy.fields.qualityStandards}:{' '}
                                </span>
                                <span className="text-slate-600 dark:text-[#A3A3A3]">
                                  {a.goal.qualityStandards}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Status Banners */}
                          {a.status === 'pending_review' && (
                            <p className="rounded-lg border border-[#F5C518]/35 bg-[#D4AF37]/10 px-3 py-2 text-xs font-medium text-[#8B6D1B] dark:text-[#FFE26A]">
                              {copy.labels.pendingReviewBanner}
                            </p>
                          )}
                          {a.status === 'corrections_requested' && (
                            <p className="rounded-lg border border-orange-500/40 bg-orange-50 px-3 py-2 text-xs font-medium text-orange-800 dark:bg-orange-950/50 dark:text-orange-200">
                              {copy.labels.resubmitBanner}
                              {a.reviewerNotes ? ` — ${a.reviewerNotes}` : ''}
                            </p>
                          )}
                          {a.status === 'rejected' && (
                            <p className="rounded-lg border border-rose-500/40 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                              {copy.labels.rejectedBanner}
                              {a.reviewerNotes ? ` — ${a.reviewerNotes}` : ''}
                            </p>
                          )}
                          {a.status === 'approved' && (
                            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-500/40 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>
                                {copy.labels.approvedBanner} (+{a.coinsAwarded} FocusCoins ·{' '}
                                {copy.fields.qualityScore}: {a.qualityScore ?? 0}/100
                                {a.rankPosition ? ` · #${a.rankPosition}` : ''})
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Timer & Reward Side Panel */}
                        <div className="w-full shrink-0 space-y-3 rounded-xl border border-[#E2DED5] bg-[#FAF9F6] p-4 dark:border-white/[0.08] dark:bg-white/[0.02] lg:w-72">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-500 dark:text-[#A3A3A3]">
                              {copy.labels.potentialReward}
                            </span>
                            <span className="font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                              ≤ {maxPotential.toLocaleString()} FocusCoins
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-500 dark:text-[#A3A3A3]">
                              {copy.labels.deadlineAt}
                            </span>
                            <span className="font-mono tabular-nums text-slate-800 dark:text-white">
                              {formatUtcTimestamp(a.goal.deadlineAt)}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 border-t border-[#E2DED5] pt-2.5 text-xs dark:border-white/[0.08]">
                            <div>
                              <p className="text-[10px] text-slate-500 dark:text-[#A3A3A3]">
                                {copy.labels.activeWorking}
                              </p>
                              <p className="font-mono text-sm font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                                {a.startedAt
                                  ? formatDurationDHM(live.activeSeconds, copy.labels)
                                  : copy.labels.notStarted}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-slate-500 dark:text-[#A3A3A3]">
                                {copy.labels.totalElapsed}
                              </p>
                              <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                                {a.startedAt
                                  ? formatDurationDHM(live.elapsedSeconds, copy.labels)
                                  : '—'}
                              </p>
                            </div>
                          </div>

                          {!a.startedAt && (
                            <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                              {copy.labels.timerStartsOnClick}
                            </p>
                          )}

                          {/* Controls */}
                          <div className="flex flex-col gap-2 pt-1">
                            {canStart && (
                              <button
                                type="button"
                                disabled={busyId === a.id}
                                onClick={() => void handleStartGoal(a.id)}
                                className="btn-gold-luxury inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-4 text-xs"
                              >
                                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{copy.actions.startGoal}</span>
                              </button>
                            )}
                            {canPause && (
                              <button
                                type="button"
                                disabled={busyId === a.id}
                                onClick={() => {
                                  setPauseTarget(a);
                                  setPauseReason('');
                                }}
                                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-50 px-4 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200"
                              >
                                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{copy.actions.pauseGoal}</span>
                              </button>
                            )}
                            {canResume && (
                              <button
                                type="button"
                                disabled={busyId === a.id}
                                onClick={() => void handleResumeGoal(a.id)}
                                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-sky-500/45 bg-sky-50 px-4 text-xs font-semibold text-sky-800 hover:bg-sky-100 dark:bg-sky-950/40 dark:text-sky-200"
                              >
                                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{copy.actions.resumeGoal}</span>
                              </button>
                            )}
                            {canSubmit && (
                              <button
                                type="button"
                                disabled={busyId === a.id}
                                onClick={() => {
                                  setSubmitTarget(a);
                                  setSubmitNote('');
                                  setSubmitEvidence('');
                                  setSubmitError(null);
                                }}
                                className="btn-gold-luxury inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold"
                              >
                                <Flag className="h-4 w-4" aria-hidden="true" />
                                <span>
                                  {a.status === 'corrections_requested'
                                    ? copy.actions.resubmitGoalBtn
                                    : copy.actions.completeGoalBtn}
                                </span>
                              </button>
                            )}
                          </div>

                          <p className="text-[10px] leading-snug text-slate-500 dark:text-[#A3A3A3]">
                            {copy.labels.noCoinsBeforeApproval}
                          </p>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* MANAGER DASHBOARD */}
          {activeTab === 'manager_dashboard' && isManager && (
            <div className="space-y-5">
              {/* Goals list with delete action */}
              {dashboard && dashboard.goals.length > 0 && (
                <div className="luxury-card overflow-hidden rounded-2xl">
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-b border-[#E2DED5] bg-[#FAF9F6] text-[11px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#A3A3A3]">
                        <tr>
                          <th className="px-4 py-3 text-start">{copy.labels.goalColumn}</th>
                          <th className="px-4 py-3 text-start">{copy.fields.distributionMode}</th>
                          <th className="px-4 py-3 text-start">{copy.labels.deadlineAt}</th>
                          <th className="px-4 py-3 text-end">{copy.labels.durationColumn}</th>
                          <th className="px-4 py-3 text-end">{copy.kpis.pendingReview}</th>
                          <th className="px-4 py-3 text-end">{copy.actions.deleteGoal}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                        {dashboard.goals.map((g) => (
                          <tr key={g.id} className="hover:bg-black/[0.015] dark:hover:bg-white/[0.02]">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-950 dark:text-white">{g.title}</p>
                              <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                                {g.scoring.qualityWeightPct}% / {g.scoring.speedWeightPct}% /{' '}
                                {g.scoring.deadlineWeightPct}%
                                {g.comparisonGroupKey ? ` · #${g.comparisonGroupKey}` : ''}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-slate-700 dark:text-[#D4D4D4]">
                              {copy.modes[g.distributionMode]}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-[#D4D4D4]">
                              {formatUtcTimestamp(g.deadlineAt)}
                            </td>
                            <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-700 dark:text-[#D4D4D4]">
                              {formatDurationDHM(g.averageActiveSeconds, copy.labels)}
                            </td>
                            <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                              {g.pendingReviewCount} / {g.assignmentCount}
                            </td>
                            <td className="px-4 py-3 text-end">
                              <button
                                type="button"
                                onClick={() => setDeleteGoalTarget({ id: g.id, title: g.title })}
                                className="inline-flex items-center rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                                aria-label={copy.actions.deleteGoal}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* All Managed Assignments */}
              {(!dashboard || dashboard.managedAssignments.length === 0) ? (
                <div className="luxury-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.noManagedGoals}
                </div>
              ) : (
                <div className="luxury-card overflow-hidden rounded-2xl">
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-b border-[#E2DED5] bg-[#FAF9F6] text-[11px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#A3A3A3]">
                        <tr>
                          <th className="px-4 py-3 text-start">{copy.labels.employeeColumn}</th>
                          <th className="px-4 py-3 text-start">{copy.labels.goalColumn}</th>
                          <th className="px-4 py-3 text-start">{copy.labels.statusColumn}</th>
                          <th className="px-4 py-3 text-end">{copy.labels.durationColumn}</th>
                          <th className="px-4 py-3 text-end">{copy.labels.qualityColumn}</th>
                          <th className="px-4 py-3 text-end">{copy.labels.coinsColumn}</th>
                          <th className="px-4 py-3 text-end">{copy.actions.reviewBtn}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                        {dashboard.managedAssignments.map((a) => {
                          const live = computeLiveAssignmentSeconds(a, nowMs, serverOffsetMs);
                          return (
                            <tr key={a.id} className="hover:bg-black/[0.015] dark:hover:bg-white/[0.02]">
                              <td className="px-4 py-3 font-semibold text-slate-950 dark:text-white">
                                {a.userName}
                                {a.structureName && (
                                  <span className="block text-[11px] font-normal text-slate-500 dark:text-[#A3A3A3]">
                                    {a.structureName}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-slate-800 dark:text-[#D4D4D4]">
                                {a.goal.title}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold ${getStatusBadgeClasses(
                                    a.status
                                  )}`}
                                >
                                  {copy.statuses[a.status]}
                                </span>
                                {a.isLate !== undefined && (
                                  <span
                                    className={`ms-1.5 text-[10px] font-semibold ${
                                      a.isLate
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-emerald-600 dark:text-emerald-400'
                                    }`}
                                  >
                                    {a.isLate ? copy.labels.late : copy.labels.onTime}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-700 dark:text-[#D4D4D4]">
                                {a.startedAt ? (
                                  <>
                                    <span className="font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                                      {formatDurationDHM(live.activeSeconds, copy.labels)}
                                    </span>
                                    <span className="text-slate-400"> / </span>
                                    <span>{formatDurationDHM(live.elapsedSeconds, copy.labels)}</span>
                                  </>
                                ) : (
                                  copy.labels.notStarted
                                )}
                              </td>
                              <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                                {a.qualityScore !== undefined ? `${a.qualityScore}/100` : '—'}
                              </td>
                              <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                                {a.coinsAwarded > 0 ? `+${a.coinsAwarded}` : '0'}
                              </td>
                              <td className="px-4 py-3 text-end">
                                {a.status === 'pending_review' && (
                                  <button
                                    type="button"
                                    onClick={() => setReviewTarget(a)}
                                    className="btn-gold-luxury rounded-lg px-3 py-1.5 text-[11px]"
                                  >
                                    {copy.actions.reviewBtn}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PENDING REVIEW QUEUE */}
          {activeTab === 'review_queue' && isManager && (
            <div className="space-y-4">
              {(!dashboard || dashboard.reviewQueue.length === 0) ? (
                <div className="luxury-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.noPendingReviews}
                </div>
              ) : (
                dashboard.reviewQueue.map((a) => (
                  <div
                    key={a.id}
                    className="luxury-card flex flex-col justify-between gap-4 rounded-2xl border border-[#F5C518]/35 p-5 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <p className="font-display text-base font-bold text-slate-950 dark:text-white">
                        {a.goal.title}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-[#A3A3A3]">
                        {a.userName} · {copy.labels.submittedAt}:{' '}
                        <span className="font-mono tabular-nums">
                          {formatUtcTimestamp(a.submittedAt)}
                        </span>{' '}
                        · {copy.labels.activeWorking}:{' '}
                        <span className="font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                          {formatDurationDHM(a.activeWorkingSeconds, copy.labels)}
                        </span>
                      </p>
                      {a.submissionNote && (
                        <p className="text-xs text-slate-700 dark:text-[#D4D4D4]">
                          “{a.submissionNote}”
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewTarget(a)}
                      className="btn-gold-luxury shrink-0 rounded-xl px-5 py-2.5 text-xs"
                    >
                      {copy.actions.reviewBtn}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* RANKINGS */}
          {activeTab === 'rankings' && (
            <div className="space-y-5">
              <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                {copy.labels.rankingScopeNote}
              </p>
              {(!dashboard || dashboard.rankings.length === 0) ? (
                <div className="luxury-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.noRankings}
                </div>
              ) : (
                dashboard.rankings.map((group) => (
                  <section key={group.groupKey} className="luxury-card overflow-hidden rounded-2xl">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DED5] px-5 py-3.5 dark:border-white/[0.08]">
                      <div className="flex items-center gap-2">
                        <Award className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                          {group.label}
                        </h3>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {copy.modes[group.distributionMode]} · #{group.groupKey}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs">
                        <thead className="border-b border-[#E2DED5] bg-[#FAF9F6] text-[11px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#A3A3A3]">
                          <tr>
                            <th className="px-4 py-2.5 text-start">{copy.labels.rank}</th>
                            <th className="px-4 py-2.5 text-start">{copy.labels.employeeColumn}</th>
                            <th className="px-4 py-2.5 text-end">{copy.labels.finalScore}</th>
                            <th className="px-4 py-2.5 text-end">{copy.labels.qualityColumn}</th>
                            <th className="px-4 py-2.5 text-end">{copy.labels.activeWorking}</th>
                            <th className="px-4 py-2.5 text-end">{copy.labels.coinsColumn}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                          {group.entries.map((entry) => (
                            <tr key={entry.assignmentId}>
                              <td className="px-4 py-3 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                                #{entry.rank}
                              </td>
                              <td className="px-4 py-3 font-semibold text-slate-950 dark:text-white">
                                {entry.userName}
                                {entry.structureName && (
                                  <span className="ms-1.5 text-[11px] font-normal text-slate-500 dark:text-[#A3A3A3]">
                                    ({entry.structureName})
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-slate-950 dark:text-white">
                                {entry.finalPerformanceScore}
                              </td>
                              <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-700 dark:text-[#D4D4D4]">
                                {entry.qualityScore}/100
                              </td>
                              <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-700 dark:text-[#D4D4D4]">
                                {formatDurationDHM(entry.activeWorkingSeconds, copy.labels)}
                              </td>
                              <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                                +{entry.coinsAwarded}
                                {entry.rankingBonusAwarded > 0 && (
                                  <span className="ms-1 text-[10px] text-emerald-600 dark:text-emerald-400">
                                    (+{entry.rankingBonusAwarded})
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ))
              )}
            </div>
          )}

          {/* COIN HISTORY */}
          {activeTab === 'coin_history' && (
            <div className="luxury-card overflow-hidden rounded-2xl">
              {(!dashboard || dashboard.coinHistory.length === 0) ? (
                <p className="p-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
                  {copy.labels.noCoinHistory}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-[#E2DED5] bg-[#FAF9F6] text-[11px] font-semibold text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#A3A3A3]">
                      <tr>
                        <th className="px-4 py-3 text-start">{copy.labels.goalColumn}</th>
                        <th className="px-4 py-3 text-start">{copy.labels.employeeColumn}</th>
                        <th className="px-4 py-3 text-start">{copy.labels.reasonColumn}</th>
                        <th className="px-4 py-3 text-start">{copy.labels.approvingManager}</th>
                        <th className="px-4 py-3 text-start">{copy.labels.dateColumn}</th>
                        <th className="px-4 py-3 text-end">{copy.labels.coinsColumn}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                      {dashboard.coinHistory.map((tx) => (
                        <tr key={tx.id}>
                          <td className="px-4 py-3 font-semibold text-slate-950 dark:text-white">
                            {tx.goalTitle ?? '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-700 dark:text-[#D4D4D4]">
                            {tx.userName}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-[#A3A3A3]">
                            {tx.reason}
                          </td>
                          <td className="px-4 py-3 text-slate-700 dark:text-[#D4D4D4]">
                            {tx.actorName}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-[#A3A3A3]">
                            {formatUtcTimestamp(tx.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                            <Coins className="me-1 inline h-3.5 w-3.5" aria-hidden="true" />+
                            {tx.amount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* CREATE GOAL MODAL */}
      <GoalCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateGoal}
        copy={copy}
        employees={dashboard?.assignableEmployees ?? []}
        teams={dashboard?.assignableTeams ?? []}
      />

      {/* REVIEW MODAL */}
      <GoalReviewModal
        assignment={reviewTarget}
        onClose={() => setReviewTarget(null)}
        onReview={handleReview}
        copy={copy}
      />

      {/* SUBMIT COMPLETION MODAL */}
      {submitTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="luxury-card w-full max-w-lg rounded-2xl border border-[#F5C518]/30 bg-white p-6 dark:bg-[#0B0B0B]">
            <div className="flex items-center justify-between border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {copy.labels.submitModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setSubmitTarget(null)}
                aria-label={copy.actions.cancel}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmSubmit} className="mt-4 space-y-4">
              <p className="text-xs text-slate-600 dark:text-[#A3A3A3]">
                {copy.labels.submitModalHint}
              </p>
              <p className="rounded-lg bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-slate-900 dark:bg-white/[0.04] dark:text-white">
                <Clock className="me-1.5 inline h-3.5 w-3.5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                {submitTarget.goal.title}
              </p>
              {submitError && (
                <p className="rounded-lg border border-rose-500/40 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                  {submitError}
                </p>
              )}
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {copy.fields.submissionNote}
                <textarea
                  rows={3}
                  value={submitNote}
                  onChange={(e) => setSubmitNote(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {copy.fields.evidenceUrl}
                <input
                  type="url"
                  value={submitEvidence}
                  onChange={(e) => setSubmitEvidence(e.target.value)}
                  placeholder="https://"
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubmitTarget(null)}
                  className="rounded-xl border border-[#E2DED5] px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/[0.12] dark:text-[#D4D4D4]"
                >
                  {copy.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busyId === submitTarget.id}
                  className="btn-gold-luxury rounded-xl px-5 py-2 text-xs"
                >
                  {copy.actions.confirmSubmit}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {pauseTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="luxury-card w-full max-w-md rounded-2xl border border-[#F5C518]/30 bg-white p-6 dark:bg-[#0B0B0B]">
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              {copy.labels.pauseModalTitle}
            </h2>
            <form onSubmit={handleConfirmPause} className="mt-4 space-y-4">
              <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {copy.fields.pauseReason}
                <input
                  type="text"
                  value={pauseReason}
                  onChange={(e) => setPauseReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPauseTarget(null)}
                  className="rounded-xl border border-[#E2DED5] px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/[0.12] dark:text-[#D4D4D4]"
                >
                  {copy.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busyId === pauseTarget.id}
                  className="btn-gold-luxury rounded-xl px-5 py-2 text-xs"
                >
                  {copy.actions.pauseGoal}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteGoalTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="luxury-card w-full max-w-md rounded-2xl border border-rose-500/35 bg-white p-6 dark:bg-[#0B0B0B]">
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              {copy.actions.deleteGoal}
            </h2>
            <p className="mt-2 text-xs text-slate-600 dark:text-[#A3A3A3]">
              {copy.labels.confirmDelete}
            </p>
            <p className="mt-2 text-xs font-semibold text-slate-900 dark:text-white">
              {deleteGoalTarget.title}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteGoalTarget(null)}
                className="rounded-xl border border-[#E2DED5] px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/[0.12] dark:text-[#D4D4D4]"
              >
                {copy.actions.cancel}
              </button>
              <button
                type="button"
                disabled={busyId === deleteGoalTarget.id}
                onClick={() => void handleConfirmDeleteGoal()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                {copy.actions.deleteGoal}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
