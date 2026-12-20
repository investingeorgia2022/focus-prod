import { useState } from 'react';
import {
  ArrowRight,
  Award,
  ClipboardList,
  Coins,
  Lock,
  Receipt,
  ShoppingBag,
  Timer,
  Trophy,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import { BONUS_COPY } from '../../i18n/bonusCopy';
import { COMPETITIVE_GOALS_COPY } from '../../i18n/competitiveGoalsCopy';
import {
  formatLocaleDateTime,
  localizeLedgerReason,
  localizeRedemption,
  localizeStatus,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import type { PlatformSection } from '../../types/navigation';
import { EmployeeBonusPanel } from '../bonus/EmployeeBonusPanel';
import { CompetitiveGoalsView } from '../goals/CompetitiveGoalsView';
import { TasksGoalsView } from './TasksGoalsView';

type ActivityTab = 'tasks' | 'goals' | 'bonuses' | 'sessions' | 'ledger' | 'redemptions';

export function ActivityView({
  onNavigate,
}: {
  onNavigate: (section: PlatformSection) => void;
}) {
  const { t, locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const { workspace } = useFocusApp();
  const [activeTab, setActiveTab] = useState<ActivityTab>('tasks');

  const isHe = locale === 'he';
  const isKa = locale === 'ka';

  const copy = {
    heading: isHe ? 'פעילות אישית וביצועים' : isKa ? 'პირადი აქტივობა და შესრულება' : 'Personal Activity & Execution',
    subheading: isHe
      ? 'משימות עבודה, יעדי מיקוד, היסטוריית מפגשי מיקוד פרטית, תנועות FocusCoins ומימוש הטבות.'
      : isKa
      ? 'სამუშაო დავალებები, ფოკუს მიზნები, პირადი სესიების ისტორია, FocusCoins ჟურნალი და გაცვლები.'
      : 'Work tasks, focus goals, private session history, FocusCoin ledger, and corporate reward redemptions.',
    tabTasks: isHe ? 'משימות ויעדים' : isKa ? 'დავალებები და მიზნები' : 'Tasks & Goals',
    tabSessions: isHe ? 'מפגשי מיקוד' : isKa ? 'ფოკუს სესიები' : 'Focus Sessions',
    tabLedger: isHe ? 'תנועות FocusCoins' : isKa ? 'FocusCoins ჟურნალი' : 'FocusCoin Ledger',
    tabRedemptions: isHe ? 'מימושים והטבות' : isKa ? 'გაცვლების ისტორია' : 'Redemptions',
    sessionsTitle: isHe ? 'מפגשי המיקוד הפרטיים שלך' : isKa ? 'თქვენი პირადი ფოკუს სესიები' : 'Your Private Focus Sessions',
    startFocusCta: isHe ? 'התחלת מפגש מיקוד' : isKa ? 'სესიის დაწყება' : 'Start Focus Session',
    modeFocus: isHe ? 'מיקוד עמוק' : isKa ? 'ღრმა ფოკუსი' : 'Deep Focus',
    modeShortBreak: isHe ? 'הפסקה קצרה' : isKa ? 'მოკლე შესვენება' : 'Short Break',
    modeLongBreak: isHe ? 'הפסקה ארוכה' : isKa ? 'გრძელი შესვენება' : 'Long Break',
    ledgerTitle: isHe ? 'היסטוריית צבירה ומימוש' : isKa ? 'ქულების მოძრაობის ისტორია' : 'FocusCoin Transaction Ledger',
    ledgerEmpty: isHe
      ? 'עדיין לא נרשמו תנועות FocusCoins. יש להשלים מפגש מיקוד או משימה כדי לצבור מטבעות.'
      : isKa
      ? 'FocusCoins ტრანზაქციები ჯერ არ არის.'
      : 'No FocusCoin transactions yet. Complete a focus session or work task to earn coins.',
    redemptionsTitle: isHe ? 'שוברים והטבות שמומשו' : isKa ? 'მიღებული კორპორატიული ჯილდოები' : 'Redeemed Corporate Perks',
    redemptionsEmpty: isHe
      ? 'עדיין לא מימשת הטבות מקטלוג הארגון.'
      : isKa
      ? 'ჯილდოები ჯერ არ გაცვლილა.'
      : 'No perks redeemed yet. Visit the corporate perks catalog to redeem FocusCoins.',
    browseStoreCta: isHe ? 'לקטלוג ההטבות' : isKa ? 'ჯილდოების კატალოგი' : 'Browse Corporate Perks',
  };

  const mySessions = workspace?.mySessions ?? [];
  const myLedger = workspace?.myLedger ?? [];
  const myRedemptions = workspace?.myRedemptions ?? [];

  const tabs: ReadonlyArray<{ id: ActivityTab; label: string; icon: typeof ClipboardList; count?: number }> = [
    {
      id: 'tasks',
      label: copy.tabTasks,
      icon: ClipboardList,
      count: (workspace?.tasks.length ?? 0) + (workspace?.goals.length ?? 0),
    },
    {
      id: 'goals',
      label: COMPETITIVE_GOALS_COPY[locale].navLabel,
      icon: Trophy,
    },
    {
      id: 'bonuses',
      label: BONUS_COPY[locale].employeePortal.myApprovedRewards,
      icon: Award,
    },
    { id: 'sessions', label: copy.tabSessions, icon: Timer, count: mySessions.length },
    { id: 'ledger', label: copy.tabLedger, icon: Coins, count: myLedger.length },
    { id: 'redemptions', label: copy.tabRedemptions, icon: ShoppingBag, count: myRedemptions.length },
  ];

  const sessionModeLabel = (mode: string) => {
    if (mode === 'short_break') return copy.modeShortBreak;
    if (mode === 'long_break') return copy.modeLongBreak;
    return copy.modeFocus;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DED5] pb-5 dark:border-white/[0.08] sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF] sm:text-3xl">
            {copy.heading}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#A3A3A3]">{copy.subheading}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('focus')}
            className="btn-gold-luxury inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs"
          >
            <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.startFocusCta}</span>
          </button>
        </div>
      </div>

      {/* Unified 4-Tab Bar */}
      <div
        role="tablist"
        aria-label={copy.heading}
        className="mt-5 flex flex-wrap gap-1.5 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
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
                  : 'luxury-card text-slate-700 hover:border-[#F5C518]/40 dark:text-[#FFFFFF]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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

      <div className="mt-6">
        {activeTab === 'tasks' && <TasksGoalsView onNavigate={onNavigate} embedded />}
        {activeTab === 'goals' && <CompetitiveGoalsView embedded />}
        {activeTab === 'bonuses' && <EmployeeBonusPanel />}

        {activeTab === 'sessions' && (
          <section className="luxury-card rounded-2xl p-6">
            <div className="flex flex-col justify-between gap-3 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08] sm:flex-row sm:items-center">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {copy.sessionsTitle}
                </h2>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                  <Lock className="h-3.5 w-3.5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                  <span>{t.ui.profilePage.historyPrivacyNote}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('focus')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2DED5] px-3.5 text-xs font-semibold text-slate-800 hover:border-[#F5C518]/50 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#FFFFFF] dark:hover:bg-white/[0.05]"
              >
                <span>{copy.startFocusCta}</span>
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>

            {mySessions.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
                {t.ui.profilePage.historyEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {mySessions.map((session) => (
                  <li
                    key={session.id}
                    className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-950 dark:text-[#FFFFFF]">
                        <span className="font-mono tabular-nums">
                          {Math.floor(session.elapsedFocusedSeconds / 60)}
                          {ext.dashboard.minuteShort}
                        </span>{' '}
                        · {sessionModeLabel(session.sessionMode ?? 'focus')} ·{' '}
                        {localizeStatus(session.status, locale)}
                      </p>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                        {formatLocaleDateTime(session.startedAt, locale)}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="font-mono font-semibold tabular-nums text-slate-600 dark:text-[#A3A3A3]">
                        +{Math.floor(session.elapsedFocusedSeconds / 60) * 10} XP
                      </span>
                      <span className="font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        +{session.coinsAwarded} {ext.focus.coinsLabel}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {activeTab === 'ledger' && (
          <section className="luxury-card rounded-2xl p-6">
            <div className="flex items-center justify-between border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                {copy.ledgerTitle}
              </h2>
              <span className="font-mono text-sm font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {workspace?.currentUser.coinsBalance.toLocaleString() ?? 0} {ext.focus.coinsLabel}
              </span>
            </div>

            {myLedger.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
                {copy.ledgerEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {myLedger.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-4 py-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-950 dark:text-[#FFFFFF]">
                        {localizeLedgerReason(entry, locale)}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                        {entry.actorName} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatLocaleDateTime(entry.createdAt, locale)}
                        </span>
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-sm font-bold tabular-nums ${
                        entry.entryType === 'credit'
                          ? 'text-[#8B6D1B] dark:text-[#FFE26A]'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {entry.entryType === 'credit' ? '+' : '-'}
                      {entry.amount}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {activeTab === 'redemptions' && (
          <section className="luxury-card rounded-2xl p-6">
            <div className="flex flex-col justify-between gap-3 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08] sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {copy.redemptionsTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('rewards')}
                className="btn-gold-luxury inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs"
              >
                <span>{copy.browseStoreCta}</span>
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>

            {myRedemptions.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
                {copy.redemptionsEmpty}
              </p>
            ) : (
              <ul className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {myRedemptions.map((ord) => {
                  const local = localizeRedemption(ord, locale);
                  return (
                    <li
                      key={ord.id}
                      className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-950 dark:text-[#FFFFFF]">
                          {local.rewardTitle}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                          <span dir="ltr" className="font-mono font-semibold text-slate-700 dark:text-[#FFFFFF]">
                            {ord.redemptionCode}
                          </span>{' '}
                          · {localizeStatus(ord.status, locale)} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatLocaleDateTime(ord.requestedAt, locale)}
                          </span>
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        -{ord.coinCost} {ext.focus.coinsLabel}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
