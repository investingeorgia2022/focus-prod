import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Coffee,
  Coins,
  EyeOff,
  History,
  ListChecks,
  Lock,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  formatLocaleDateTime,
  formatLocaleTime,
  localizeStatus,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import type { FocusInterruptionReason, FocusSessionMode } from '../../server/types';
import type { PlatformSection } from '../../types/navigation';

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function pendingStorageKey(sessionId: string): string {
  return `focus_pending_interruption_${sessionId}`;
}

interface PendingInterruptionRecord {
  sessionId: string;
  leftAtMs: number;
  reason: FocusInterruptionReason;
}

function readPendingInterruption(sessionId: string): PendingInterruptionRecord | null {
  try {
    const raw = window.localStorage.getItem(pendingStorageKey(sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingInterruptionRecord>;
    if (typeof parsed.leftAtMs === 'number' && Number.isFinite(parsed.leftAtMs)) {
      return {
        sessionId,
        leftAtMs: parsed.leftAtMs,
        reason: parsed.reason ?? 'visibility_hidden',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writePendingInterruption(rec: PendingInterruptionRecord): void {
  try {
    window.localStorage.setItem(pendingStorageKey(rec.sessionId), JSON.stringify(rec));
  } catch {
    // Ignore storage quota errors in private mode
  }
}

function clearPendingInterruption(sessionId: string): void {
  try {
    window.localStorage.removeItem(pendingStorageKey(sessionId));
  } catch {
    // Ignore storage access errors
  }
}

export function FocusSessionView({
  onNavigate,
}: {
  onNavigate: (section: PlatformSection) => void;
}) {
  const { t, locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const {
    workspace,
    busy,
    error,
    sessionCelebration,
    latestInterruptionAlert,
    preselectedTaskForFocus,
    setPreselectedTaskForFocus,
    dismissSessionCelebration,
    dismissInterruptionAlert,
    startFocus,
    pauseFocus,
    resumeFocus,
    recordFocusInterruption,
    reconcileFocusInterruptionReturn,
    logFocusBreak,
    completeFocus,
    abandonFocus,
  } = useFocusApp();

  const activeSession = workspace?.activeSession ?? null;
  const activeSessionEvents = workspace?.activeSessionEvents ?? [];
  const rate = workspace?.organization.pointsConfig.pointsPerMinute ?? 1;
  const orgPolicy = workspace?.organization.interruptionPolicy;

  const [sessionMode, setSessionMode] = useState<FocusSessionMode>('focus');
  const [plannedSeconds, setPlannedSeconds] = useState(1500);
  const [focusSecondsBackup, setFocusSecondsBackup] = useState(1500);
  const [customMinutes, setCustomMinutes] = useState('25');
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    () => preselectedTaskForFocus?.taskId ?? ''
  );
  const [calmMode, setCalmMode] = useState(
    workspace?.currentUser.preferences.calmVisualDefault ?? false
  );
  const [tickNow, setTickNow] = useState(() => Date.now());
  const [platformModalOpen, setPlatformModalOpen] = useState(false);

  const lastTickMsRef = useRef<number>(Date.now());
  const leavingRecordedRef = useRef<string | null>(null);
  const reconcilingRef = useRef(false);

  useEffect(() => {
    if (preselectedTaskForFocus?.taskId && !activeSession) {
      setSessionMode('focus');
      setSelectedTaskId(preselectedTaskForFocus.taskId);
    }
  }, [preselectedTaskForFocus, activeSession]);

  useEffect(() => {
    if (!platformModalOpen && !latestInterruptionAlert && !sessionCelebration) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (platformModalOpen) {
        setPlatformModalOpen(false);
      } else if (latestInterruptionAlert) {
        dismissInterruptionAlert();
      } else if (sessionCelebration) {
        dismissSessionCelebration();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    platformModalOpen,
    latestInterruptionAlert,
    sessionCelebration,
    dismissInterruptionAlert,
    dismissSessionCelebration,
  ]);

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') return;
    lastTickMsRef.current = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const gapMs = now - lastTickMsRef.current;
      if (gapMs > 4500 && !reconcilingRef.current) {
        reconcilingRef.current = true;
        const leftAt = lastTickMsRef.current;
        void reconcileFocusInterruptionReturn(activeSession.id, {
          reason: 'visibility_hidden',
          clientLeftAtMs: leftAt,
          clientReturnedAtMs: now,
        }).finally(() => {
          clearPendingInterruption(activeSession.id);
          leavingRecordedRef.current = null;
          reconcilingRef.current = false;
        });
      }
      lastTickMsRef.current = now;
      setTickNow(now);
    }, 250);
    return () => window.clearInterval(timer);
  }, [activeSession, reconcileFocusInterruptionReturn]);

  useEffect(() => {
    if (!activeSession) return;
    const pending = readPendingInterruption(activeSession.id);
    const openInterruption = (activeSession.interruptions ?? []).find((item) => !item.returnedAt);
    if (
      (openInterruption || pending) &&
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      !reconcilingRef.current
    ) {
      reconcilingRef.current = true;
      void reconcileFocusInterruptionReturn(activeSession.id, {
        reason: pending?.reason ?? openInterruption?.reason ?? 'visibility_hidden',
        clientLeftAtMs: pending?.leftAtMs,
        clientReturnedAtMs: Date.now(),
      }).finally(() => {
        clearPendingInterruption(activeSession.id);
        leavingRecordedRef.current = null;
        reconcilingRef.current = false;
      });
    }
  }, [activeSession, reconcileFocusInterruptionReturn]);

  useEffect(() => {
    if (!activeSession) return;
    const sessionId = activeSession.id;
    const isSessionRunning = activeSession.status === 'active';
    const hasOpenInterruption = (activeSession.interruptions ?? []).some((item) => !item.returnedAt);

    const triggerLeave = (reason: FocusInterruptionReason) => {
      if (!isSessionRunning) return;
      if (leavingRecordedRef.current === sessionId) return;
      leavingRecordedRef.current = sessionId;
      const now = Date.now();
      writePendingInterruption({ sessionId, leftAtMs: now, reason });
      void recordFocusInterruption(sessionId, { reason, clientLeftAtMs: now }, true);
    };

    const triggerReturn = (fallbackReason: FocusInterruptionReason) => {
      const pending = readPendingInterruption(sessionId);
      const hasPending = Boolean(
        pending || leavingRecordedRef.current === sessionId || hasOpenInterruption
      );
      if (!hasPending || reconcilingRef.current) return;
      reconcilingRef.current = true;
      void reconcileFocusInterruptionReturn(sessionId, {
        reason: pending?.reason ?? fallbackReason,
        clientLeftAtMs: pending?.leftAtMs,
        clientReturnedAtMs: Date.now(),
      }).finally(() => {
        clearPendingInterruption(sessionId);
        leavingRecordedRef.current = null;
        reconcilingRef.current = false;
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerLeave('visibility_hidden');
      } else if (document.visibilityState === 'visible') {
        triggerReturn('visibility_hidden');
      }
    };

    const onPageHide = () => {
      triggerLeave('page_hidden');
    };

    const onOffline = () => {
      triggerLeave('offline_disconnect');
    };

    const onOnline = () => {
      if (document.visibilityState === 'visible') {
        triggerReturn('offline_disconnect');
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [activeSession, recordFocusInterruption, reconcileFocusInterruptionReturn]);

  const liveElapsedSeconds = (() => {
    if (!activeSession) return 0;
    if (activeSession.status !== 'active' || !activeSession.lastResumedAt) {
      return activeSession.elapsedFocusedSeconds;
    }
    const delta = Math.max(
      0,
      Math.floor((tickNow - Date.parse(activeSession.lastResumedAt)) / 1000)
    );
    return Math.min(
      activeSession.targetDurationSeconds,
      activeSession.elapsedFocusedSeconds + delta
    );
  })();

  const targetSeconds = activeSession ? activeSession.targetDurationSeconds : plannedSeconds;
  const remainingSeconds = Math.max(0, targetSeconds - liveElapsedSeconds);
  const progressRatio = activeSession
    ? Math.min(1, liveElapsedSeconds / Math.max(1, targetSeconds))
    : 0;

  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - progressRatio * circumference;

  const presets = [
    { seconds: 60, label: ext.focus.preset1m },
    { seconds: 900, label: ext.focus.preset15m },
    { seconds: 1500, label: ext.focus.preset25m },
    { seconds: 2700, label: ext.focus.preset45m },
  ];

  const policyModeLabel = (() => {
    if (!orgPolicy) return ext.focus.policyPauseRegisterDesc;
    if (orgPolicy.mode === 'pause_only') return ext.focus.policyPauseOnlyDesc;
    if (orgPolicy.mode === 'register_only') return ext.focus.policyRegisterOnlyDesc;
    return ext.focus.policyPauseRegisterDesc;
  })();

  const interruptionOutcomeText = (() => {
    if (!latestInterruptionAlert) return '';
    switch (latestInterruptionAlert.policyOutcome) {
      case 'within_grace':
        return ext.focus.interruptionGraceNotice;
      case 'auto_resumed':
        return ext.focus.interruptionAutoResumed;
      case 'auto_closed':
        return ext.focus.interruptionAutoClosed;
      default:
        return ext.focus.interruptionDetectedPause;
    }
  })();

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF] sm:text-3xl">
            {t.ui.focusScreen.heading}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {t.ui.focusScreen.subheading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPlatformModalOpen(true)}
            className="luxury-card inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#F5C518]/50 dark:text-[#FFFFFF]"
          >
            <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <span className="whitespace-nowrap">{ext.focus.platformGuardBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => setCalmMode((prev) => !prev)}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              calmMode
                ? 'btn-gold-luxury'
                : 'luxury-card text-slate-700 hover:border-[#F5C518]/50 dark:text-[#FFFFFF]'
            }`}
          >
            <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">
              {calmMode ? t.ui.focusScreen.calmModeOn : t.ui.focusScreen.calmModeOff}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Circular Focus Timer */}
        <section
          className={`luxury-card-gold rounded-2xl p-5 sm:p-7 ${
            calmMode ? 'lg:col-span-12 mx-auto w-full max-w-2xl' : 'lg:col-span-7'
          }`}
        >
          <div className="flex flex-col items-center text-center">
            {(() => {
              const displayMode: FocusSessionMode = activeSession?.sessionMode ?? sessionMode;
              const effectiveRate = displayMode === 'focus' ? rate : 0;
              return (
                <>
                  {!activeSession && (
                    <div className="mb-3 inline-flex flex-wrap justify-center gap-1 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-1 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
                      {(
                        [
                          { id: 'focus', label: ext.focus.modeFocusLabel },
                          { id: 'short_break', label: ext.focus.modeShortBreakLabel },
                          { id: 'long_break', label: ext.focus.modeLongBreakLabel },
                        ] as const
                      ).map((m) => {
                        const activeTab = sessionMode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSessionMode(m.id);
                              if (m.id === 'short_break') {
                                setPlannedSeconds(300);
                                setCustomMinutes('5');
                              } else if (m.id === 'long_break') {
                                setPlannedSeconds(900);
                                setCustomMinutes('15');
                              } else {
                                setPlannedSeconds(focusSecondsBackup);
                                setCustomMinutes(String(Math.round(focusSecondsBackup / 60)));
                              }
                            }}
                            className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                              activeTab
                                ? 'btn-gold-luxury'
                                : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <p className="text-xs font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    {t.ui.focusScreen.statusLabels[activeSession?.status ?? 'idle']} ·{' '}
                    {displayMode === 'short_break'
                      ? ext.focus.modeShortBreakLabel
                      : displayMode === 'long_break'
                      ? ext.focus.modeLongBreakLabel
                      : ext.focus.modeFocusLabel}{' '}
                    · {effectiveRate}{' '}
                    {effectiveRate === 1 ? ext.focus.coinPerMinLabel : ext.focus.coinPerMinPluralLabel}
                  </p>
                </>
              );
            })()}

            <div className="relative mt-4 flex h-60 w-60 items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-4 rounded-full bg-[radial-gradient(circle,rgba(245,197,24,0.16)_0%,rgba(245,197,24,0.03)_55%,transparent_72%)]"
              />
              <svg className="relative h-56 w-56 -rotate-90" viewBox="0 0 240 240" aria-hidden="true">
                <defs>
                  <linearGradient id="focus-timer-gold-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FFF2B0" />
                    <stop offset="52%" stopColor="#F5C518" />
                    <stop offset="100%" stopColor="#C49014" />
                  </linearGradient>
                  <linearGradient id="focus-timer-break-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#F2DFA0" />
                    <stop offset="100%" stopColor="#A88932" />
                  </linearGradient>
                </defs>
                <circle
                  cx="120"
                  cy="120"
                  r={radius}
                  stroke="currentColor"
                  strokeWidth="11"
                  fill="none"
                  className="text-[#E2DED5] dark:text-white/[0.08]"
                />
                <circle
                  cx="120"
                  cy="120"
                  r={radius}
                  stroke={
                    (activeSession?.sessionMode ?? sessionMode) === 'focus'
                      ? 'url(#focus-timer-gold-grad)'
                      : 'url(#focus-timer-break-grad)'
                  }
                  strokeWidth="11"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  style={{ filter: 'drop-shadow(0 0 10px rgba(245, 197, 24, 0.42))' }}
                  className="transition-all duration-300"
                />
              </svg>
              <div className="absolute flex flex-col items-center">
                <span className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
                  {activeSession ? t.ui.focusScreen.remainingLabel : t.ui.focusScreen.plannedLabel}
                </span>
                <span
                  dir="ltr"
                  className="mt-1 font-mono text-4xl font-extrabold tracking-tight tabular-nums text-slate-950 dark:text-[#FFFFFF] sm:text-5xl"
                >
                  {formatClock(activeSession ? remainingSeconds : plannedSeconds)}
                </span>
                {activeSession && (
                  <span className="mt-1 text-xs text-[#8B6D1B] dark:text-[#FFE26A]">
                    {t.ui.focusScreen.elapsedLabel}:{' '}
                    <span dir="ltr" className="font-mono tabular-nums">
                      {formatClock(liveElapsedSeconds)}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {(activeSession?.sessionMode ?? sessionMode) !== 'focus' && (
              <p className="mt-3 text-xs font-medium text-[#8B6D1B] dark:text-[#E8D59A]">
                {ext.focus.breakZeroCoinsNote}
              </p>
            )}

            {!activeSession && (
              <div className="mt-5 w-full max-w-md space-y-3">
                {sessionMode === 'focus' && (
                  <div className="flex flex-wrap justify-center gap-2">
                    {presets.map((p) => {
                      const selected = plannedSeconds === p.seconds;
                      return (
                        <button
                          key={p.seconds}
                          type="button"
                          onClick={() => {
                            setPlannedSeconds(p.seconds);
                            setFocusSecondsBackup(p.seconds);
                            setCustomMinutes(String(Math.round(p.seconds / 60)));
                          }}
                          className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                            selected
                              ? 'btn-gold-luxury'
                              : 'border border-[#E2DED5] bg-[#F7F6F2] text-slate-700 hover:border-[#F5C518]/50 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-center gap-2">
                  <label className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
                    {t.ui.focusScreen.customMinutesLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={customMinutes}
                    onChange={(e) => {
                      setCustomMinutes(e.target.value);
                      const mins = Number(e.target.value);
                      if (Number.isFinite(mins) && mins >= 1 && mins <= 240) {
                        const secs = Math.round(mins * 60);
                        setPlannedSeconds(secs);
                        if (sessionMode === 'focus') setFocusSecondsBackup(secs);
                      }
                    }}
                    className="min-h-[38px] w-20 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-center font-mono text-sm font-bold tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>

                {sessionMode === 'focus' && (workspace?.tasks ?? []).length > 0 && (
                  <div className="pt-1 text-start">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      <ListChecks className="h-3.5 w-3.5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                      <span>{ext.focus.linkTaskLabel}</span>
                    </label>
                    <select
                      value={selectedTaskId}
                      onChange={(e) => setSelectedTaskId(e.target.value)}
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    >
                      <option value="">{ext.focus.linkTaskNoneOption}</option>
                      {(workspace?.tasks ?? [])
                        .filter((task) => task.status !== 'completed' && task.status !== 'cancelled')
                        .map((task) => (
                          <option key={task.id} value={task.id}>
                            {task.title} ({task.progressPct}%)
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              {!activeSession ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const linkedTask =
                      sessionMode === 'focus' && selectedTaskId
                        ? (workspace?.tasks ?? []).find((item) => item.id === selectedTaskId)
                        : undefined;
                    const resolvedGoalId =
                      sessionMode === 'focus'
                        ? linkedTask?.goalId ?? preselectedTaskForFocus?.goalId
                        : undefined;

                    const ok = await startFocus(
                      plannedSeconds,
                      undefined,
                      sessionMode,
                      sessionMode === 'focus' && selectedTaskId ? selectedTaskId : undefined,
                      resolvedGoalId
                    );
                    if (ok) setPreselectedTaskForFocus(null);
                  }}
                  className="btn-gold-luxury inline-flex min-h-[46px] shrink-0 items-center gap-2 rounded-xl px-7 py-2.5 text-sm"
                >
                  {sessionMode === 'focus' ? (
                    <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span className="whitespace-nowrap">{t.ui.focusScreen.startButton}</span>
                </button>
              ) : (
                <>
                  {activeSession.status === 'active' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void pauseFocus()}
                      className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-4 text-sm font-semibold text-slate-800 hover:border-[#F5C518]/50 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    >
                      <Pause className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="whitespace-nowrap">{t.ui.focusScreen.pauseButton}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void resumeFocus()}
                      className="btn-gold-luxury inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-5 text-sm"
                    >
                      <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="whitespace-nowrap">{t.ui.focusScreen.resumeButton}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void logFocusBreak()}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3.5 text-xs font-semibold text-[#8B6D1B] hover:border-[#F5C518]/50 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFE26A]"
                  >
                    <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{t.ui.focusScreen.breakButton}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void completeFocus()}
                    className="btn-gold-luxury inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-sm"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{t.ui.focusScreen.completeButton}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void abandonFocus()}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    <Square className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{t.ui.focusScreen.abandonButton}</span>
                  </button>
                </>
              )}
            </div>

            <div className="mt-6 w-full border-t border-[#E2DED5] pt-4 text-start dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-[#FFFFFF]">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                  <span>
                    {ext.focus.policyActiveLabel}: {policyModeLabel}
                  </span>
                </span>
                {activeSession && (
                  <span className="font-semibold text-slate-700 dark:text-[#A3A3A3]">
                    {ext.focus.interruptionsCountLabel}:{' '}
                    <span dir="ltr" className="font-mono tabular-nums">
                      {activeSession.interruptionCount ?? 0}
                      {orgPolicy && orgPolicy.maxInterruptionsPerSession > 0
                        ? `/${orgPolicy.maxInterruptionsPerSession}`
                        : ''}
                    </span>{' '}
                    · {ext.focus.excludedUnverifiedLabel}:{' '}
                    <span className="font-mono tabular-nums">
                      <span dir="ltr">{activeSession.unverifiedSecondsExcluded ?? 0}</span>{' '}
                      {ext.focus.secondShort}
                    </span>
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-[#A3A3A3]">
                {ext.focus.noUnverifiedCoinsNote}
              </p>
            </div>

            <p className="mt-2.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {t.ui.focusScreen.earlyCompleteHint}
            </p>
          </div>
        </section>

        {/* Session Events & Privacy Guard */}
        {!calmMode && (
          <aside className="space-y-4 lg:col-span-5">
            <div className="luxury-card rounded-2xl p-5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.ui.focusScreen.lockNotice}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                {t.ui.focusScreen.nonSurveillanceNote}
              </p>
            </div>

            <div className="luxury-card rounded-2xl p-5">
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {t.ui.focusScreen.eventTimelineTitle}
              </h2>
              {activeSessionEvents.length === 0 ? (
                <p className="mt-2.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {t.ui.focusScreen.eventEmptyText}
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                  {activeSessionEvents.map((ev) => {
                    const isInterrupt =
                      ev.eventType === 'session_interrupted' ||
                      ev.eventType === 'session_interruption_recovered';
                    return (
                      <li key={ev.id} className="flex items-center justify-between py-2 text-xs">
                        <span
                          className={`font-semibold ${
                            isInterrupt
                              ? 'text-[#8B6D1B] dark:text-[#FFE26A]'
                              : 'text-slate-900 dark:text-[#FFFFFF]'
                          }`}
                        >
                          {t.ui.focusScreen.eventTypeLabels[ev.eventType]}
                        </span>
                        <span
                          dir="ltr"
                          className="font-mono tabular-nums text-slate-500 dark:text-[#A3A3A3]"
                        >
                          {formatLocaleTime(ev.occurredAt, locale)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="luxury-card rounded-2xl p-5">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {ext.focus.monthlyStatsHeading}
                </h2>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-4 border-t border-[#E2DED5] pt-3 dark:border-white/[0.08]">
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                    {ext.focus.sessionsThisMonthLabel}
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                    {workspace?.personalAnalytics.completedSessionsThisMonth ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                    {ext.focus.minutesThisMonthLabel}
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    {workspace?.personalAnalytics.verifiedMinutesThisMonth ?? 0}{' '}
                    {ext.focus.minuteShort}
                  </p>
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Recent Sessions History */}
      {!calmMode && (
        <section className="luxury-card mt-6 rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.focus.recentSessionsHeading}
            </h2>
          </div>

          {(workspace?.mySessions ?? []).length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.focus.emptySessionsHistory}
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[540px] text-start text-xs">
                <thead>
                  <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                    <th className="py-2.5 text-start font-semibold">{ext.focus.colSessionDate}</th>
                    <th className="py-2.5 text-start font-semibold">{ext.focus.colSessionType}</th>
                    <th className="py-2.5 text-start font-semibold">{ext.focus.colSessionDuration}</th>
                    <th className="py-2.5 text-start font-semibold">{ext.focus.colSessionStatus}</th>
                    <th className="py-2.5 text-end font-semibold">{ext.focus.colSessionCoins}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                  {(workspace?.mySessions ?? []).slice(0, 8).map((sess) => (
                    <tr key={sess.id}>
                      <td className="py-2.5 font-mono tabular-nums text-slate-600 dark:text-[#A3A3A3]">
                        {formatLocaleDateTime(sess.startedAt, locale)}
                      </td>
                      <td className="py-2.5 font-semibold text-slate-900 dark:text-[#FFFFFF]">
                        {sess.sessionMode === 'short_break'
                          ? ext.focus.modeShortBreakLabel
                          : sess.sessionMode === 'long_break'
                          ? ext.focus.modeLongBreakLabel
                          : ext.focus.modeFocusLabel}
                      </td>
                      <td className="py-2.5 font-mono tabular-nums text-slate-700 dark:text-[#FFFFFF]">
                        {Math.round(sess.elapsedFocusedSeconds / 60)} {ext.focus.minuteShort}
                      </td>
                      <td className="py-2.5 text-slate-600 dark:text-[#A3A3A3]">
                        {localizeStatus(sess.status, locale)}
                      </td>
                      <td className="py-2.5 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        <span dir="ltr">+{sess.coinsAwarded}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Interruption Return Notification Modal */}
      <AnimatePresence>
        {latestInterruptionAlert && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) dismissInterruptionAlert();
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.18 }}
              className="luxury-card-gold w-full max-w-md rounded-2xl p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="orb-gold-luxury flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {ext.focus.interruptionAlertTitle}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                      {policyModeLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissInterruptionAlert}
                  aria-label={ext.auth.closeAria}
                  className="rounded-lg p-1 text-slate-500 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-white/[0.08]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-[#A3A3A3]">
                {interruptionOutcomeText}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#E2DED5] pt-3.5 text-xs dark:border-white/[0.08]">
                <div>
                  <p className="text-slate-500 dark:text-[#A3A3A3]">{ext.focus.occurredAtLabel}</p>
                  <p dir="ltr" className="mt-0.5 font-mono font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                    {formatLocaleTime(latestInterruptionAlert.interruption.occurredAt, locale)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-[#A3A3A3]">{ext.focus.awayDurationLabel}</p>
                  <p className="mt-0.5 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    <span dir="ltr">{latestInterruptionAlert.interruption.durationSeconds}</span>{' '}
                    {ext.focus.secondShort}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                {activeSession && activeSession.status === 'paused' ? (
                  <>
                    <button
                      type="button"
                      onClick={dismissInterruptionAlert}
                      className="min-h-[42px] flex-1 rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#FFFFFF] dark:hover:bg-white/[0.06]"
                    >
                      {ext.focus.dismissBtn}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void resumeFocus()}
                      className="btn-gold-luxury min-h-[42px] flex-1 rounded-xl px-4 text-xs"
                    >
                      {ext.focus.resumeFocusBtn}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={dismissInterruptionAlert}
                    className="btn-gold-luxury min-h-[42px] w-full rounded-xl px-4 text-xs"
                  >
                    {ext.focus.dismissBtn}
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Platform Detection Capabilities Modal */}
      <AnimatePresence>
        {platformModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPlatformModalOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.18 }}
              className="luxury-card w-full max-w-lg rounded-2xl p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {ext.focus.platformGuardTitle}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
                    {ext.focus.platformGuardSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPlatformModalOpen(false)}
                  aria-label={ext.auth.closeAria}
                  className="rounded-lg p-1 text-slate-500 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-white/[0.08]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 divide-y divide-[#E2DED5] border-t border-[#E2DED5] text-xs dark:divide-white/[0.08] dark:border-white/[0.08]">
                <div className="py-3">
                  <p className="font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                    {ext.focus.webPwaCapLabel}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                    {ext.focus.webPwaCapDesc}
                  </p>
                </div>
                <div className="py-3">
                  <p className="font-bold text-slate-900 dark:text-[#FFFFFF]">
                    {ext.focus.androidCapLabel}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                    {ext.focus.androidCapDesc}
                  </p>
                </div>
                <div className="py-3">
                  <p className="font-bold text-slate-900 dark:text-[#FFFFFF]">
                    {ext.focus.iosCapLabel}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                    {ext.focus.iosCapDesc}
                  </p>
                </div>
                <p className="py-3 leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                  {ext.focus.verifiedLimitationNote}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setPlatformModalOpen(false)}
                className="btn-gold-luxury mt-4 min-h-[42px] w-full rounded-xl px-4 text-xs"
              >
                {ext.pwa.gotIt}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Completion Celebration Modal */}
      <AnimatePresence>
        {sessionCelebration && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) dismissSessionCelebration();
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.18 }}
              className="luxury-card-gold w-full max-w-md rounded-2xl p-6 text-center"
            >
              <div
                className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
                  sessionCelebration.isAbandoned
                    ? 'bg-[#F7F6F2] text-slate-700 dark:bg-white/[0.08] dark:text-[#A3A3A3]'
                    : 'orb-gold-luxury'
                }`}
              >
                {sessionCelebration.isAbandoned ? (
                  <Square className="h-6 w-6" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-7 w-7" aria-hidden="true" />
                )}
              </div>

              <h2 className="font-display mt-3.5 text-xl font-bold text-slate-950 dark:text-[#FFFFFF]">
                {sessionCelebration.isAbandoned
                  ? t.ui.focusScreen.abandonedModalTitle
                  : t.ui.focusScreen.completionModalTitle}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                {sessionCelebration.isAbandoned
                  ? t.ui.focusScreen.abandonedSummaryText
                  : t.ui.focusScreen.completionSummaryText}
              </p>

              {!sessionCelebration.isAbandoned && (
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-[#A3A3A3]">
                      {ext.focus.coinsLabel}
                    </p>
                    <p className="mt-1 flex items-center justify-center gap-1 font-mono text-xl font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      <Coins className="h-4 w-4" aria-hidden="true" />
                      <span dir="ltr">+{sessionCelebration.earnedCoins}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-[#A3A3A3]">
                      {ext.focus.validatedTimeLabel}
                    </p>
                    <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                      {sessionCelebration.validatedMinutes} {ext.focus.minuteShort}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={dismissSessionCelebration}
                  className="min-h-[42px] flex-1 rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#FFFFFF] dark:hover:bg-white/[0.06]"
                >
                  {t.ui.focusScreen.backToFocusAction}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissSessionCelebration();
                    onNavigate('rewards');
                  }}
                  className="btn-gold-luxury min-h-[42px] flex-1 rounded-xl px-4 text-xs"
                >
                  {t.ui.focusScreen.goRewardsAction}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
