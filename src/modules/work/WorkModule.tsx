import { useState } from 'react';
import { Building2, HeartHandshake, LineChart, Lock, Play, Sparkles } from 'lucide-react';
import { AdminControlCenterView } from '../../components/views/AdminControlCenterView';
import { CustomerLoyaltyView } from '../../components/views/CustomerLoyaltyView';
import { HomeDashboardView } from '../../components/views/HomeDashboardView';
import { RewardsStoreView } from '../../components/views/RewardsStoreView';
import { TeacherDashboardView } from '../../components/views/TeacherDashboardView';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  localizeChallenge,
  localizeChallengeCadence,
  localizeChallengeUnit,
  localizeOrganization,
  localizeStructureName,
  localizeStructureType,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import type { AppRole } from '../../server/types';
import { DashboardPageHeader, DashboardSectionLayout } from '../../shared/ui';
import type { PlatformSection, WorkShellSection } from '../../types/navigation';
import { getWorkNavItems } from './navigation';

interface WorkModuleProps {
  onNavigatePlatform: (section: PlatformSection) => void;
  activePage?: WorkShellSection;
  onSelectPage?: (page: WorkShellSection) => void;
}

const WORK_ROLES: readonly { role: AppRole }[] = [
  { role: 'work:employee' },
  { role: 'work:manager' },
  { role: 'work:branch_admin' },
  { role: 'work:owner' },
  { role: 'work:customer' },
  { role: 'work:admin' },
];

export function WorkModule({
  onNavigatePlatform,
  activePage: controlledPage,
  onSelectPage,
}: WorkModuleProps) {
  const { t, locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const { workspace, publicBootstrap, switchRole } = useFocusApp();
  const [internalPage, setInternalPage] = useState<WorkShellSection>('overview');
  const activePage = controlledPage ?? internalPage;

  const currentRole = workspace?.currentUser.role ?? 'work:employee';
  const activeWorkRole: AppRole = currentRole.startsWith('work:')
    ? currentRole
    : 'work:employee';

  const handleSelectPage = (page: WorkShellSection) => {
    if (onSelectPage) {
      onSelectPage(page);
    } else {
      setInternalPage(page);
    }
  };

  const navItems = getWorkNavItems(t);
  const localizedOrg = workspace?.organization
    ? localizeOrganization(workspace.organization, locale)
    : null;

  const renderWorkAggregatePanel = (section: 'teams' | 'wellbeing' | 'insights') => {
    const structures = workspace?.structures ?? [];
    const challenges = workspace?.challenges ?? [];
    const heading =
      section === 'teams'
        ? ext.workModule.teamsHeading
        : section === 'wellbeing'
        ? ext.workModule.wellbeingHeading
        : ext.workModule.insightsHeading;
    const subheading =
      section === 'teams'
        ? ext.workModule.teamsSubheading
        : section === 'wellbeing'
        ? ext.workModule.wellbeingSubheading
        : ext.workModule.insightsSubheading;
    const SectionIcon =
      section === 'teams'
        ? Building2
        : section === 'wellbeing'
        ? HeartHandshake
        : LineChart;

    return (
      <div className="space-y-6">
        <div className="flex items-start gap-3">
          <div className="orb-gold-luxury flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
            <SectionIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-950 dark:text-[#FFFFFF]">
              {heading}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">{subheading}</p>
          </div>
        </div>

        {/* Aggregate Units Grid */}
        {structures.length === 0 ? (
          <div className="luxury-card rounded-2xl p-8 text-center">
            <Building2 className="mx-auto h-8 w-8 text-slate-300 dark:text-[#A3A3A3]" aria-hidden="true" />
            <p className="mt-2.5 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
              {ext.teacher.emptyClassrooms}
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {structures.map((unit) => (
            <div
              key={unit.id}
              className="luxury-card rounded-2xl p-5"
            >
              <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                {localizeStructureType(unit.structureType, locale)}
              </p>
              <h3 className="font-display mt-1.5 text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {localizeStructureName(unit, locale)}
              </h3>
              <p className="mt-2 text-xs tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                {unit.participantCount} {ext.teacher.participantsLabel} ·{' '}
                {unit.weeklyAggregateMinutes}
                {ext.dashboard.minuteShort} {ext.teacher.weeklyCohortSuffix}
              </p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#E2DED5] dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#C49014] via-[#F5C518] to-[#FFE26A] transition-all duration-500"
                  style={{ width: `${Math.min(100, unit.goalParticipationRate)}%` }}
                />
              </div>
              <p className="mt-2 font-mono text-xs font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {unit.goalParticipationRate}% {ext.teacher.goalSuffix}
              </p>
            </div>
          ))}
        </div>
        )}

        {/* Organizational Challenges */}
        <section className="luxury-card rounded-2xl p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {ext.dashboard.activeChallengesTitle}
              </h3>
            </div>
            {activeWorkRole === 'work:customer' && (
              <button
                type="button"
                onClick={() => onNavigatePlatform('loyalty')}
                className="text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
              >
                {ext.nav.loyalty}
              </button>
            )}
          </div>
          {challenges.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.dashboard.emptyChallenges}
            </p>
          ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {challenges.map((chg) => {
              const localChg = localizeChallenge(chg, locale);
              return (
                <div
                  key={chg.id}
                  className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-4 dark:border-white/[0.08] dark:bg-[#0A0A0A]"
                >
                  <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                    {localizeChallengeCadence(chg.cadence, locale)} · +{chg.coinReward}{' '}
                    {ext.store.coinsUnit}
                  </p>
                  <h4 className="mt-1 text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {localChg.title}
                  </h4>
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
                    {localChg.description} ({chg.targetMinutesOrCount}{' '}
                    {localizeChallengeUnit(chg.unit, locale)})
                  </p>
                </div>
              );
            })}
          </div>
          )}
        </section>
      </div>
    );
  };

  const renderActivePage = () => {
    const isScopedWorkStaff =
      activeWorkRole === 'work:manager' || activeWorkRole === 'work:branch_admin';
    switch (activePage) {
      case 'overview':
        return activeWorkRole === 'work:customer' ? (
          <CustomerLoyaltyView onNavigate={onNavigatePlatform} embedded />
        ) : isScopedWorkStaff ? (
          <TeacherDashboardView embedded />
        ) : (
          <HomeDashboardView onNavigate={onNavigatePlatform} embedded />
        );
      case 'teams':
      case 'wellbeing':
      case 'insights':
        return isScopedWorkStaff ? (
          <TeacherDashboardView embedded />
        ) : (
          renderWorkAggregatePanel(activePage)
        );
      case 'rewards':
        return (
          <RewardsStoreView
            onNavigate={onNavigatePlatform}
            onOpenStoreManager={() => handleSelectPage('admin')}
            embedded
          />
        );
      case 'admin':
        return <AdminControlCenterView embedded />;
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <DashboardPageHeader
        productId="work"
        productTitle={t.workShell.productTitle}
        environmentLabel={localizedOrg?.name ?? t.workShell.environmentLabel}
        placeholderNotice={localizedOrg?.tagline ?? ext.workModule.overviewSubtitle}
        backLabel={t.workShell.backToOverview}
        onBackToOverview={() => onNavigatePlatform('overview')}
      />

      {/* Role Switcher & Strict D-3.08 Privacy Notice */}
      <div className="luxury-card-gold mt-5 flex flex-col justify-between gap-4 rounded-2xl p-4 lg:flex-row lg:items-center">
        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700 dark:text-[#A3A3A3]">
          <Lock
            className="mt-0.5 h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold text-slate-950 dark:text-[#FFFFFF]">
              {t.ui.orgExperiences.privacyBoundaryTitle}
            </p>
            <p className="mt-0.5 text-slate-600 dark:text-[#A3A3A3]">
              {activeWorkRole === 'work:employee'
                ? t.ui.orgExperiences.employeeSelfNotice
                : t.ui.orgExperiences.privacyBoundaryBody}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {publicBootstrap?.demoAuthEnabled && (
            <>
              <span className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
                {t.ui.orgExperiences.roleSwitcherLabel}:
              </span>
              <div className="inline-flex rounded-xl border border-[#E2DED5] bg-white p-1 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
                {WORK_ROLES.map((item) => {
                  const selected = activeWorkRole === item.role;
                  return (
                    <button
                      key={item.role}
                      type="button"
                      onClick={() => void switchRole(item.role)}
                      className={`min-h-[36px] whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                        selected
                          ? 'btn-gold-luxury'
                          : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                      }`}
                    >
                      {ext.roles[item.role] ?? item.role}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {activeWorkRole === 'work:employee' && (
            <button
              type="button"
              onClick={() => onNavigatePlatform('focus')}
              className="btn-gold-luxury inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.ui.orgExperiences.launchFocusButton}</span>
            </button>
          )}
        </div>
      </div>

      <DashboardSectionLayout
        productId="work"
        sidebarLabel={t.workShell.sidebarLabel}
        navItems={navItems}
        activeItem={activePage}
        onSelectItem={handleSelectPage}
      >
        {renderActivePage()}
      </DashboardSectionLayout>
    </div>
  );
}
