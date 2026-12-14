import { useId, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  Coins,
  Lock,
  Play,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Target,
  Timer,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  localizeBenefitType,
  localizeChallenge,
  localizeChallengeCadence,
  localizeChallengeUnit,
  localizeOrganization,
  localizeRedemption,
  localizeRewardItem,
  localizeStatus,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import { getSafeLogoUrl } from '../../shared/safeImageUrl';
import type { PlatformSection } from '../../types/navigation';
import { AnimatedNumber } from '../focus-ui/AnimatedNumber';
import { FocusCoinMark } from '../focus-ui/FocusCoinBadge';
import { EmployeeBonusPanel } from '../bonus/EmployeeBonusPanel';

function GoalRing({
  percent,
  label,
  valueText,
}: {
  percent: number;
  label: string;
  valueText: string;
}) {
  const gradId = useId();
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (Math.min(100, Math.max(0, percent)) / 100) * circumference;

  return (
    <div className="flex items-center gap-4">
      <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
        <svg
          className="h-24 w-24 -rotate-90 drop-shadow-[0_0_10px_rgba(245,197,24,0.28)]"
          viewBox="0 0 96 96"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF2B0" />
              <stop offset="55%" stopColor="#F5C518" />
              <stop offset="100%" stopColor="#B88714" />
            </linearGradient>
          </defs>
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke="currentColor"
            strokeWidth="8"
            fill="none"
            className="text-[#E2DED5] dark:text-white/[0.08]"
          />
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke={`url(#${gradId})`}
            strokeWidth="8"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-700"
          />
        </svg>
        <span className="absolute font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-[#FFE26A]">
          {Math.round(percent)}%
        </span>
      </div>
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">{label}</p>
        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
          {valueText}
        </p>
      </div>
    </div>
  );
}

export function HomeDashboardView({
  onNavigate,
  embedded = false,
}: {
  onNavigate: (section: PlatformSection) => void;
  embedded?: boolean;
}) {
  const { t, locale } = useI18n();
  const isHe = locale === 'he';
  const ext = APP_EXTENDED_COPY[locale];
  const { workspace, weeklyTrend } = useFocusApp();
  const [logoError, setLogoError] = useState(false);
  const [showAllCoinHistory, setShowAllCoinHistory] = useState(false);

  const user = workspace?.currentUser;
  const org = workspace?.organization;
  const safeLogo = getSafeLogoUrl(org?.logoUrl);

  const motivation = useMemo(() => {
    const msgs = t.ui.homeDashboard.motivationalMessages;
    const idx = ((user?.todayFocusedMinutes ?? 0) + (user?.streakDays ?? 0)) % msgs.length;
    return msgs[idx];
  }, [t.ui.homeDashboard.motivationalMessages, user?.streakDays, user?.todayFocusedMinutes]);

  if (!user || !org) {
    return (
      <div className={embedded ? 'py-6' : 'mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8'}>
        <div className="h-48 animate-pulse rounded-2xl bg-[#E2DED5] dark:bg-[#141414]" />
      </div>
    );
  }

  const localizedOrg = localizeOrganization(org, locale);
  const pa = workspace.personalAnalytics;
  const dailyPercent = Math.min(
    100,
    pa?.dailyGoalCompletionPct ??
      (user.todayFocusedMinutes / Math.max(1, user.preferences.dailyGoalMinutes)) * 100
  );
  const weeklyPercent = Math.min(
    100,
    pa?.weeklyGoalCompletionPct ??
      (user.weeklyFocusedMinutes / Math.max(1, user.preferences.weeklyGoalMinutes)) * 100
  );
  const xpIntoLevel = user.xpPoints % 300;
  const maxChartMin = Math.max(
    user.preferences.dailyGoalMinutes,
    ...weeklyTrend.map((pt) => pt.focusedMinutes)
  );

  const baselineMinutes = pa?.verifiedMinutesPreviousWeekBaseline ?? 0;
  const thisWeekMinutes = pa?.verifiedMinutesThisWeek ?? user.weeklyFocusedMinutes;
  const maxBaselineBar = Math.max(1, baselineMinutes, thisWeekMinutes);
  const personalCoinHistory = useMemo(
    () =>
      workspace.myLedger
        .filter((entry) => entry.userId === user.id)
        .slice()
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [workspace.myLedger, user.id]
  );
  const deltaPct = pa?.selfComparisonDeltaPct ?? 0;
  const streaksEnabled = org.featuresConfig?.streaksEnabled !== false;
  const openTasksCount = pa?.tasksPendingCount ?? 0;
  const doneTasksCount = pa?.tasksCompletedCount ?? 0;

  const availableCorporateBenefits = useMemo(() => {
    const nowMs = Date.now();
    const isAdminUser =
      user.role === 'work:manager' ||
      user.role === 'work:branch_admin' ||
      user.role === 'work:admin' ||
      user.role === 'work:owner';
    return (workspace?.storeItems ?? [])
      .filter((item) => {
        if (item.archived || !item.active || item.stock <= 0) return false;
        if (item.expiresAt) {
          const parsed = Date.parse(
            /^\d{4}-\d{2}-\d{2}$/.test(item.expiresAt.trim())
              ? `${item.expiresAt.trim()}T23:59:59.999Z`
              : item.expiresAt.trim()
          );
          if (Number.isFinite(parsed) && nowMs > parsed) return false;
        }
        if (!isAdminUser) {
          if (item.targetAudience === 'customers' && user.role !== 'work:customer') return false;
          if (item.targetAudience === 'employees' && user.role !== 'work:employee') return false;
          if (item.allowedStructureIds && item.allowedStructureIds.length > 0) {
            if (!user.structureId || !item.allowedStructureIds.includes(user.structureId)) {
              return false;
            }
          }
          if (item.allowedUserIds && item.allowedUserIds.length > 0) {
            if (!item.allowedUserIds.includes(user.id)) return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const aFeat = a.featured ? 0 : 1;
        const bFeat = b.featured ? 0 : 1;
        if (aFeat !== bFeat) return aFeat - bFeat;
        return a.coinCost - b.coinCost;
      })
      .slice(0, 4);
  }, [user.id, user.role, user.structureId, workspace?.storeItems]);

  const quickActions = [
    {
      id: 'focus' as PlatformSection,
      label: workspace.activeSession
        ? t.ui.homeDashboard.resumeFocusCta
        : isHe
        ? 'התחלת מיקוד'
        : locale === 'ka'
        ? 'ფოკუსის დაწყება'
        : 'Start Focus',
      icon: Play,
    },
    {
      id: 'activity' as PlatformSection,
      label: isHe ? 'משימות' : locale === 'ka' ? 'დავალებები' : 'Tasks',
      icon: CheckSquare,
    },
    {
      id: 'rewards' as PlatformSection,
      label: isHe ? 'הטבות ותמריצים' : locale === 'ka' ? 'ბენეფიტები' : 'Benefits',
      icon: ShoppingBag,
    },
    {
      id: 'profile' as PlatformSection,
      label: t.ui.topNav.profile,
      icon: Target,
    },
  ];

  return (
    <div className={embedded ? 'space-y-5' : 'mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8'}>
      {/* Reference-Inspired Executive Hero: Frosted Champagne-Gold Balance Card + Luminous Action Orbs */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      >
        {/* Signature Frosted Champagne-Gold Recognition Balance Card */}
        <div className="luxury-gold-glass overflow-hidden rounded-3xl p-6 sm:p-7 lg:col-span-5">
          <svg
            aria-hidden="true"
            viewBox="0 0 360 220"
            className="pointer-events-none absolute -end-10 -bottom-10 h-56 w-56 opacity-35"
          >
            <circle cx="220" cy="140" r="95" fill="none" stroke="#FFFDF4" strokeWidth="1.4" />
            <circle cx="220" cy="140" r="135" fill="none" stroke="#FFFDF4" strokeWidth="1.1" />
            <circle cx="220" cy="140" r="175" fill="none" stroke="#FFFDF4" strokeWidth="0.9" />
          </svg>

          <div className="relative flex h-full flex-col justify-between gap-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {safeLogo && !logoError && (
                  <img
                    src={safeLogo}
                    alt={localizedOrg.name}
                    onError={() => setLogoError(true)}
                    className="h-9 w-9 shrink-0 rounded-xl border border-[#090909]/25 object-cover bg-[#090909]/10"
                  />
                )}
                <div>
                  <p className="text-xs font-bold tracking-wide text-[#090909]/75">
                    {localizedOrg.name} · {ext.roles[user.role] ?? user.role}
                  </p>
                  <p className="font-display mt-1 text-lg font-extrabold text-[#090909]">
                    {user.displayName}
                  </p>
                </div>
              </div>
              <FocusCoinMark className="h-8 w-8 shrink-0" />
            </div>

            <div>
              <p className="text-xs font-semibold text-[#090909]/75">
                {t.ui.homeDashboard.coinBalanceTitle}
              </p>
              <p className="mt-1 font-mono text-4xl font-extrabold tracking-tight tabular-nums text-[#050505] sm:text-5xl">
                <AnimatedNumber value={user.coinsBalance} />
              </p>
              <p className="mt-1.5 font-mono text-xs font-semibold tabular-nums text-[#090909]/80">
                {ext.dashboard.lifetimeLabel}: {user.lifetimeCoinsEarned.toLocaleString()} ·{' '}
                {ext.dashboard.levelPrefix} {user.level}
              </p>
              <p className="mt-1 text-[11px] font-medium leading-snug text-[#090909]/70">
                {t.ui.homeDashboard.coinDemoNote}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#090909]/15 pt-3.5 text-xs font-bold text-[#090909]">
              <span className="font-mono tabular-nums">
                {t.ui.homeDashboard.todayFocusTitle}: {user.todayFocusedMinutes}{' '}
                {t.ui.homeDashboard.minutesUnit}
              </span>
              {streaksEnabled && (
                <span className="font-mono tabular-nums">
                  {user.streakDays} {t.ui.homeDashboard.streakDaysUnit}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Dark Charcoal Launchpad with 4 Luminous Circular Gold Orbs */}
        <div className="luxury-card flex flex-col justify-between rounded-3xl p-6 sm:p-7 lg:col-span-7">
          <div>
            <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
              {t.ui.homeDashboard.subtitleWork}
            </p>
            <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance] dark:text-[#FFFFFF] sm:text-3xl">
              {t.ui.homeDashboard.welcomePrefix} {user.displayName}
            </h1>
            <p className="mt-2 text-xs font-medium text-[#8B6D1B] dark:text-[#E8D59A]">
              {motivation}
            </p>
          </div>

          {/* 4 Circular Gold Quick Action Orbs matching Reference Screen 2 */}
          <div className="my-6 grid grid-cols-4 gap-3">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => onNavigate(act.id)}
                  className="group flex flex-col items-center gap-2 text-center"
                >
                  <span className="orb-gold-luxury flex h-12 w-12 items-center justify-center rounded-full sm:h-13 sm:w-13">
                    <Icon className="h-5 w-5 text-[#050505]" aria-hidden="true" />
                  </span>
                  <span className="max-w-full truncate text-xs font-semibold text-slate-800 transition-colors group-hover:text-[#8B6D1B] dark:text-[#E5E5E5] dark:group-hover:text-[#FFE26A]">
                    {act.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => onNavigate('focus')}
              className="btn-gold-luxury inline-flex min-h-[46px] shrink-0 items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              <Timer className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">
                {workspace.activeSession
                  ? t.ui.homeDashboard.resumeFocusCta
                  : t.ui.homeDashboard.startFocusCta}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('rewards')}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#FFFFFF] dark:hover:border-[#F5C518]/50"
            >
              <ShoppingBag className="h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
              <span className="whitespace-nowrap">{ext.dashboard.viewStoreCta}</span>
            </button>
          </div>
        </div>
      </motion.section>

      {/* Primary KPI Strip */}
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="luxury-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {t.ui.homeDashboard.coinBalanceTitle}
            </p>
            <Coins className="h-5 w-5 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
            <AnimatedNumber value={user.coinsBalance} />
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {ext.dashboard.lifetimeLabel}:{' '}
            <span className="font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
              {user.lifetimeCoinsEarned}
            </span>
          </p>
        </div>

        <div className="luxury-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {streaksEnabled ? t.ui.homeDashboard.streakTitle : t.ui.homeDashboard.todayFocusTitle}
            </p>
            <Activity className="h-5 w-5 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
          </div>
          {streaksEnabled ? (
            <>
              <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {user.streakDays}{' '}
                <span className="font-sans text-sm font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {t.ui.homeDashboard.streakDaysUnit}
                </span>
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {t.ui.homeDashboard.todayFocusTitle}: {user.todayFocusedMinutes}{' '}
                {t.ui.homeDashboard.minutesUnit}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {user.todayFocusedMinutes}{' '}
                <span className="font-sans text-sm font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {t.ui.homeDashboard.minutesUnit}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.streakDisabledNote}
              </p>
            </>
          )}
        </div>

        <div className="luxury-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {ext.personalAnalytics.consistencyScoreLabel}
            </p>
            <ShieldCheck className="h-5 w-5 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
            {pa?.consistencyScorePct ?? Math.round(weeklyPercent)}%
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#F7F6F2] dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#B88714] via-[#F5C518] to-[#FFE26A] transition-all duration-500"
              style={{
                width: `${Math.min(100, pa?.consistencyScorePct ?? Math.round(weeklyPercent))}%`,
              }}
            />
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {isHe
                ? 'משימות עבודה וביצוע'
                : locale === 'ka'
                ? 'სამუშაო დავალებები და შესრულება'
                : 'Work Tasks & Execution'}
            </p>
            <CheckSquare className="h-5 w-5 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
            {doneTasksCount}{' '}
            <span className="text-sm font-semibold text-slate-500 dark:text-[#A3A3A3]">
              / {doneTasksCount + openTasksCount}
            </span>
          </p>
          <button
            type="button"
            onClick={() => onNavigate('activity')}
            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
          >
            <span>
              {openTasksCount > 0
                ? isHe
                  ? `${openTasksCount} משימות פתוחות`
                  : locale === 'ka'
                  ? `${openTasksCount} ღია დავალება`
                  : `${openTasksCount} open tasks`
                : isHe
                ? 'פתיחת יומן הפעילות'
                : locale === 'ka'
                ? 'აქტივობის ჟურნალი'
                : 'Open Activity Log'}
            </span>
            <ArrowRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Goal Progress Rings & 7-Day Focus Volume */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="luxury-card rounded-2xl p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {t.ui.profilePage.goalsTitle}
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-[#FFE26A]">
              {ext.dashboard.levelPrefix} {user.level} · {Math.round((xpIntoLevel / 300) * 100)}%
            </span>
          </div>

          <div className="mt-4 space-y-4">
            <GoalRing
              percent={dailyPercent}
              label={t.ui.homeDashboard.dailyGoalLabel}
              valueText={`${user.todayFocusedMinutes} / ${user.preferences.dailyGoalMinutes} ${t.ui.homeDashboard.minutesUnit}`}
            />
            <GoalRing
              percent={weeklyPercent}
              label={t.ui.homeDashboard.weeklyGoalLabel}
              valueText={`${user.weeklyFocusedMinutes} / ${user.preferences.weeklyGoalMinutes} ${t.ui.homeDashboard.minutesUnit}`}
            />
          </div>

          {dailyPercent >= 100 && (
            <div className="mt-5 flex items-center gap-2 border-t border-[#E2DED5] pt-3.5 text-xs font-semibold text-[#8B6D1B] dark:border-white/[0.08] dark:text-[#FFE26A]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.ui.homeDashboard.goalCompleteNotice}</span>
            </div>
          )}
        </div>

        <div className="luxury-card rounded-2xl p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {t.ui.homeDashboard.weeklyProgressTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {t.ui.homeDashboard.weeklyProgressSubtitle}
              </p>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-[#FFE26A]">
              {ext.dashboard.goalShortPrefix} {user.preferences.dailyGoalMinutes}
              {ext.dashboard.minuteShort}/{ext.dashboard.dayShort}
            </span>
          </div>

          <div className="mt-6 grid h-48 grid-cols-7 items-end gap-2.5 sm:gap-4">
            {weeklyTrend.map((pt) => {
              const heightPct = Math.max(8, Math.round((pt.focusedMinutes / maxChartMin) * 100));
              const metGoal = pt.focusedMinutes >= pt.goalMinutes;
              return (
                <div key={pt.dayIndex} className="flex h-full flex-col items-center justify-end gap-2">
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-[#CFCFCF]">
                    {pt.focusedMinutes}
                    {ext.dashboard.minuteShort}
                  </span>
                  <div className="flex h-32 w-full items-end rounded-xl bg-[#F7F6F2] p-1 dark:bg-[#0A0A0A]">
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: `${heightPct}%` }}
                      transition={{ duration: 0.45 }}
                      className={`w-full rounded-lg ${
                        metGoal
                          ? 'bg-gradient-to-t from-[#B88714] via-[#F5C518] to-[#FFE26A] shadow-[0_0_14px_rgba(245,197,24,0.38)]'
                          : 'bg-slate-300 dark:bg-gradient-to-t dark:from-[#262626] dark:to-[#4A4330]'
                      }`}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                    {t.ui.homeDashboard.shortDays[pt.dayIndex]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Featured Corporate Benefits & Available Incentives */}
      {availableCorporateBenefits.length > 0 && (
        <section className="mt-5 luxury-card rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                {isHe
                  ? 'מרכז הטבות ותמריצים ארגוני'
                  : locale === 'ka'
                  ? 'თანამშრომელთა ბენეფიტების ცენტრი'
                  : 'Employee Benefits Center'}
              </p>
              <h2 className="font-display mt-0.5 text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                {isHe
                  ? 'הטבות ותמריצים זמינים למימוש'
                  : locale === 'ka'
                  ? 'ხელმისაწვდომი კორპორაციული ბენეფიტები და წახალისებები'
                  : 'Featured Corporate Benefits & Incentives'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('rewards')}
              className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
            >
              <span>{ext.dashboard.viewStoreCta}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {availableCorporateBenefits.map((item) => {
              const localItem = localizeRewardItem(item, locale);
              const fundingInfo = localizeBenefitType(item.benefitType, locale);
              const canAfford = user.coinsBalance >= item.coinCost;
              const ownerApprovalPending =
                (item.requiresApproval ||
                  item.benefitType === 'employer_funded' ||
                  item.category === 'Financial Incentives' ||
                  item.category === 'Time & Flexibility') &&
                item.employerApproved !== true;

              return (
                <article
                  key={`home-benefit-${item.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[#E2DED5] bg-[#F7F6F2]/60 transition-colors hover:border-[#F5C518]/50 dark:border-white/[0.08] dark:bg-[#0A0A0A]"
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-[#0F0F0F]">
                    {localItem.imageUrl ? (
                      <img
                        src={localItem.imageUrl}
                        alt={localItem.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#FFE26A]">
                        <ShoppingBag className="h-6 w-6 opacity-70" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-3.5">
                    <div>
                      <p className="truncate text-[11px] font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                        {localItem.category}
                        <span aria-hidden="true"> · </span>
                        <span className="font-medium text-slate-500 dark:text-[#A3A3A3]">
                          {fundingInfo}
                        </span>
                      </p>
                      <h3 className="mt-1 line-clamp-1 text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                        {localItem.title}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                        {localItem.description}
                      </p>
                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {item.stock === null
                          ? isHe
                            ? 'זמינות שוטפת'
                            : locale === 'ka'
                            ? 'მიმდინარე ხელმისაწვდომობა'
                            : 'Ongoing availability'
                          : item.stock === 0
                          ? ext.store.outOfStock
                          : `${item.stock} ${ext.store.inStockSuffix}`}
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E2DED5] pt-2.5 dark:border-white/[0.08]">
                      <span className="font-mono text-sm font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        {item.coinCost.toLocaleString()}{' '}
                        <span className="font-sans text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                          {ext.store.coinsUnit}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('rewards')}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          ownerApprovalPending
                            ? 'bg-slate-200/80 text-slate-600 dark:bg-white/[0.06] dark:text-[#A3A3A3]'
                            : canAfford
                            ? 'btn-gold-luxury'
                            : 'border border-[#E2DED5] text-slate-700 hover:border-[#F5C518] dark:border-white/[0.12] dark:text-[#E5E5E5]'
                        }`}
                      >
                        {ownerApprovalPending
                          ? isHe
                            ? 'בהמתנה לאישור'
                            : locale === 'ka'
                            ? 'მოლოდინშია'
                            : 'Pending Approval'
                          : ext.store.redeemNow}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Private Self-Comparison + Active Challenges + Recent Redemptions */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="luxury-card rounded-2xl p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {ext.personalAnalytics.heading}
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.subheading}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
            >
              <span>{ext.tasksGoals.tabTasks}</span>
              <ArrowRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 divide-y divide-[#E2DED5] border-t border-[#E2DED5] dark:divide-white/[0.08] dark:border-white/[0.08] sm:grid-cols-4 sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse">
            <div className="py-3 sm:pe-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.verifiedFocusTimeLabel}
              </p>
              <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {thisWeekMinutes}
                {ext.dashboard.minuteShort}
              </p>
            </div>
            <div className="py-3 sm:px-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.avgSessionLabel}
              </p>
              <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {pa?.avgSessionMinutes ?? 0}
                {ext.dashboard.minuteShort}
              </p>
            </div>
            <div className="py-3 sm:px-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.interruptionsLabel}
              </p>
              <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {pa?.interruptionsThisWeek ?? 0}
              </p>
            </div>
            <div className="py-3 sm:ps-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.awayTimeLabel}
              </p>
              <p dir="ltr" className="mt-1 font-mono text-lg font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {pa?.totalAwaySecondsThisWeek ?? 0}s
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 divide-y divide-[#E2DED5] border-t border-[#E2DED5] dark:divide-white/[0.08] dark:border-white/[0.08] sm:grid-cols-3 sm:divide-x rtl:sm:divide-x-reverse">
            <div className="py-3 sm:pe-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.tasksCompletedLabel}
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#8B6D1B] dark:text-[#F5C518]">
                {pa?.tasksCompletedCount ?? 0}
              </p>
            </div>
            <div className="py-3 sm:px-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.tasksPendingLabel}
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {pa?.tasksPendingCount ?? 0}
              </p>
            </div>
            <div className="py-3 sm:px-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.tasksOverdueLabel}
              </p>
              <p className={`mt-1 font-mono text-base font-bold tabular-nums ${(pa?.tasksOverdueCount ?? 0) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-950 dark:text-[#FFFFFF]'}`}>
                {pa?.tasksOverdueCount ?? 0}
              </p>
            </div>
            <div className="py-3 sm:pe-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.goalsAchievedLabel}
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                {pa?.goalsAchievedCount ?? 0} / {pa?.goalsTotalCount ?? 0}
              </p>
            </div>
            <div className="py-3 sm:px-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.coinsEarnedWeekLabel}
              </p>
              <p dir="ltr" className="mt-1 font-mono text-base font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                +{pa?.coinsEarnedThisWeek ?? 0}
              </p>
            </div>
            <div className="py-3 sm:ps-3">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.coinsSpentWeekLabel}
              </p>
              <p dir="ltr" className="mt-1 font-mono text-base font-bold tabular-nums text-[#8B6D1B] dark:text-[#F5C518]">
                -{pa?.coinsSpentThisWeek ?? 0}
              </p>
            </div>
          </div>

          <div className="mt-3 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900 dark:text-[#FFFFFF]">
                {ext.personalAnalytics.selfComparisonTitle}
              </h3>
              <span
                className={`font-mono text-xs font-bold tabular-nums ${
                  deltaPct >= 0
                    ? 'text-[#8B6D1B] dark:text-[#FFE26A]'
                    : 'text-slate-600 dark:text-[#A3A3A3]'
                }`}
              >
                {deltaPct >= 0
                  ? ext.personalAnalytics.deltaAhead.replace('{pct}', String(deltaPct))
                  : ext.personalAnalytics.deltaBelow.replace('{pct}', String(deltaPct))}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
              {ext.personalAnalytics.selfComparisonSub}
            </p>

            <div className="mt-3 space-y-2.5">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                  <span>{ext.personalAnalytics.thisWeekLabel}</span>
                  <span className="font-mono tabular-nums">
                    {thisWeekMinutes} {t.ui.homeDashboard.minutesUnit}
                  </span>
                </div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#F7F6F2] dark:bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#B88714] via-[#F5C518] to-[#FFE26A] transition-all duration-500"
                    style={{ width: `${Math.round((thisWeekMinutes / maxBaselineBar) * 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
                  <span>{ext.personalAnalytics.priorBaselineLabel}</span>
                  <span className="font-mono tabular-nums">
                    {baselineMinutes} {t.ui.homeDashboard.minutesUnit}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#F7F6F2] dark:bg-white/[0.06]">
                  <div
                    className="h-full rounded-full bg-slate-400 transition-all duration-500 dark:bg-[#525252]"
                    style={{ width: `${Math.round((baselineMinutes / maxBaselineBar) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 border-t border-[#E2DED5] pt-3.5 text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#A3A3A3]">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
            <span>{t.ui.homeDashboard.privacyReminder}</span>
          </div>
        </section>

        {/* Active Challenges + Recent Redemptions */}
        <div className="space-y-5 lg:col-span-6">
          <section className="luxury-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {ext.dashboard.activeChallengesTitle}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('rewards')}
                className="text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
              >
                {ext.dashboard.viewStoreCta}
              </button>
            </div>
            {workspace.challenges.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {ext.dashboard.emptyChallenges}
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {workspace.challenges.map((chg) => {
                  const localChg = localizeChallenge(chg, locale);
                  const curr =
                    chg.unit === 'minutes'
                      ? Math.min(
                          chg.targetMinutesOrCount,
                          chg.cadence === 'daily' ? user.todayFocusedMinutes : user.weeklyFocusedMinutes
                        )
                      : Math.min(chg.targetMinutesOrCount, user.streakDays);
                  const pct = Math.round((curr / Math.max(1, chg.targetMinutesOrCount)) * 100);
                  return (
                    <div key={chg.id} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                            {localizeChallengeCadence(chg.cadence, locale)} · +{chg.coinReward}{' '}
                            {ext.store.coinsUnit}
                          </p>
                          <h3 className="mt-0.5 text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                            {localChg.title}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-[#A3A3A3]">
                            {localChg.description}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-[#FFE26A]">
                          {curr}/{chg.targetMinutesOrCount} {localizeChallengeUnit(chg.unit, locale)}
                        </span>
                      </div>
                      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[#F7F6F2] dark:bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#B88714] via-[#F5C518] to-[#FFE26A] transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="luxury-card rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {ext.personalAnalytics.recentRedemptionsTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('rewards')}
                className="text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
              >
                {ext.dashboard.viewStoreCta}
              </button>
            </div>
            {workspace.myRedemptions.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {ext.personalAnalytics.noRedemptionsYet}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {workspace.myRedemptions.slice(0, 3).map((order) => {
                  const localOrder = localizeRedemption(order, locale);
                  return (
                    <li key={order.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="aspect-[4/3] w-14 shrink-0 overflow-hidden rounded-lg border border-[#E2DED5] bg-[#0A0A0A] dark:border-white/[0.08]">
                          {localOrder.rewardImageUrl ? (
                            <img
                              src={localOrder.rewardImageUrl}
                              alt={localOrder.rewardTitle}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#8B6D1B] dark:text-[#FFE26A]">
                              <ShoppingBag className="h-4 w-4 opacity-70" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-950 dark:text-[#FFFFFF]">
                            {localOrder.rewardTitle}
                          </p>
                          <p dir="ltr" className="font-mono text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                            {order.redemptionCode}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-medium text-[#8B6D1B] dark:text-[#FFE26A]">
                        {localizeStatus(order.status, locale)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Personal FocusCoins Transaction History */}
      <section className="luxury-card mt-6 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              {isHe ? 'היסטוריית נקודות' : locale === 'ka' ? 'ქულების ისტორია' : 'Points history'}
            </h2>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
            {isHe ? 'כל תנועות הנקודות בחשבון שלך' : locale === 'ka' ? 'ქულების ყველა ოპერაცია თქვენს ანგარიშზე' : 'All points transactions on your account'}
          </span>
        </div>
        {personalCoinHistory.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[#E2DED5] p-4 text-xs text-slate-500 dark:border-white/10 dark:text-[#A3A3A3]">
            {isHe ? 'עדיין אין תנועות נקודות להצגה.' : locale === 'ka' ? 'ქულების ოპერაციები ჯერ არ არის.' : 'No points transactions yet.'}
          </p>
        ) : (
          <>
            <div className="mt-2 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
              {personalCoinHistory
                .slice(0, showAllCoinHistory ? personalCoinHistory.length : 8)
                .map((entry) => {
                const sourceLabel =
                  entry.source === 'welcome_bonus'
                    ? (isHe ? 'מענק הצטרפות' : locale === 'ka' ? 'მისასალმებელი ბონუსი' : 'Welcome bonus')
                    : entry.source === 'focus_session'
                    ? (isHe ? 'השלמת סשן מיקוד' : locale === 'ka' ? 'ფოკუს-სესია' : 'Focus session')
                    : entry.source === 'task_completion'
                    ? (isHe ? 'השלמת משימה' : locale === 'ka' ? 'დავალების შესრულება' : 'Task completed')
                    : entry.source === 'challenge_bonus'
                    ? (isHe ? 'בונוס אתגר' : locale === 'ka' ? 'გამოწვევის ბონუსი' : 'Challenge bonus')
                    : entry.source === 'reward_redemption'
                    ? (isHe ? 'מימוש הטבה' : locale === 'ka' ? 'ჯილდოს გამოყენება' : 'Reward redemption')
                    : entry.source === 'redemption_refund'
                    ? (isHe ? 'החזר נקודות' : locale === 'ka' ? 'ქულების დაბრუნება' : 'Points refund')
                    : entry.source === 'bonus_award'
                    ? (isHe ? 'בונוס שאושר' : locale === 'ka' ? 'დამტკიცებული ბონუსი' : 'Approved bonus')
                    : entry.source === 'teacher_award'
                    ? (isHe ? 'הענקת נקודות' : locale === 'ka' ? 'ქულების მინიჭება' : 'Points awarded')
                    : entry.source === 'teacher_deduct'
                    ? (isHe ? 'הפחתת נקודות' : locale === 'ka' ? 'ქულების ჩამოჭრა' : 'Points deducted')
                    : entry.source === 'customer_visit'
                    ? (isHe ? 'ביקור לקוח' : locale === 'ka' ? 'მომხმარებლის ვიზიტი' : 'Customer visit')
                    : (isHe ? 'תנועת נקודות' : locale === 'ka' ? 'ქულების ოპერაცია' : 'Points transaction');
                const isCredit = entry.entryType === 'credit';
                return (
                  <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-950 dark:text-white">{sourceLabel}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {entry.reason || sourceLabel}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400 dark:text-[#777]">
                        {new Date(entry.createdAt).toLocaleString(locale === 'he' ? 'he-IL' : locale === 'ka' ? 'ka-GE' : 'en-US')}
                        {entry.actorName ? ` · ${isHe ? 'על ידי' : locale === 'ka' ? 'ავტორი' : 'by'} ${entry.actorName}` : ''}
                      </p>
                    </div>
                    <span className={`shrink-0 font-mono text-sm font-bold tabular-nums ${isCredit ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {isCredit ? '+' : '−'}{entry.amount.toLocaleString()} FC
                    </span>
                  </div>
                );
              })}
            </div>
            {personalCoinHistory.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllCoinHistory((current) => !current)}
                className="mt-3 min-h-[38px] rounded-xl border border-[#D4AF37]/40 px-4 text-xs font-semibold text-[#8B6D1B] transition-colors hover:bg-[#D4AF37]/10 dark:text-[#FFE26A]"
              >
                {showAllCoinHistory
                  ? (isHe ? 'הצג פחות' : locale === 'ka' ? 'ნაკლების ჩვენება' : 'Show less')
                  : (isHe ? 'הצג את כל ההיסטוריה' : locale === 'ka' ? 'სრული ისტორიის ნახვა' : 'View full history')}
              </button>
            )}
          </>
        )}
      </section>

      {/* Private Performance Goals & Approved Bonuses */}
      <div className="mt-6">
        <EmployeeBonusPanel compact />
      </div>
    </div>
  );
}
