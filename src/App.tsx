import { ArrowRight, KeyRound, Lock, LogIn, ShieldCheck, Sparkles } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useEffect } from 'react';
import { AuthPortalModal } from './components/focus-ui/AuthPortalModal';
import { AppSplashOverlay } from './components/pwa/PWAControls';
import { PWAUpdateManager } from './components/pwa/PWAUpdateManager';
import { ActivityView } from './components/views/ActivityView';
import { AdminControlCenterView } from './components/views/AdminControlCenterView';
import { BonusManagementView } from './components/views/BonusManagementView';
import { BusinessRoiView } from './components/analytics/BusinessRoiView';
import { PerformanceForecastView } from './components/analytics/PerformanceForecastView';
import { SmartNotificationsView } from './components/notifications/SmartNotificationsView';
import { CompetitiveGoalsView } from './components/goals/CompetitiveGoalsView';
import { CustomerLoyaltyView } from './components/views/CustomerLoyaltyView';
import { FocusSessionView } from './components/views/FocusSessionView';
import { HomeDashboardView } from './components/views/HomeDashboardView';
import { LandingOverview } from './components/views/LandingOverview';
import { PricingView } from './components/views/PricingView';
import { ProfileView } from './components/views/ProfileView';
import { RewardsStoreView } from './components/views/RewardsStoreView';
import { SubscriptionManagementView } from './components/views/SubscriptionManagementView';
import { SuperAdminView } from './components/views/SuperAdminView';
import { TeacherDashboardView } from './components/views/TeacherDashboardView';
import { type AuthModalTab, FocusAppProvider, useFocusApp } from './context/FocusAppContext';
import { ThemeProvider } from './context/ThemeContext';
import { APP_EXTENDED_COPY } from './i18n/appCopy';
import { ENTERPRISE_COPY } from './i18n/enterpriseCopy';
import { localizeApiError } from './i18n/entityLocalizer';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { WorkModule } from './modules/work/WorkModule';
import { PlatformShell } from './platform/components/PlatformShell';
import { getActivePlatformSection } from './platform/routing/routes';
import { useBrowserRouter } from './platform/routing/useBrowserRouter';

function NotFoundView({
  pathname,
  onReturnOverview,
}: {
  pathname: string;
  onReturnOverview: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="luxury-card rounded-2xl p-6 sm:p-8">
        <p className="font-mono text-xs text-slate-500 dark:text-[#A3A3A3]">{pathname}</p>
        <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
          {t.common.pageNotFoundTitle}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
          {t.common.pageNotFoundDescription}
        </p>
        <button
          type="button"
          onClick={onReturnOverview}
          className="btn-gold-luxury mt-6 inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm"
        >
          {t.common.returnToOverview}
        </button>
      </div>
    </div>
  );
}

function OrgAccessBlockedGate({
  blocked,
  onSignOut,
}: {
  blocked: { readonly code: string; readonly message: string };
  onSignOut: () => void;
}) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="luxury-card rounded-2xl !border-rose-400/50 p-8 text-center dark:!border-rose-900/60">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display mt-4 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
          {ext.subscriptions.blockedScreenTitle}
        </h1>
        <p className="mt-2 text-sm font-semibold text-rose-700 dark:text-rose-400">
          {localizeApiError(blocked.message, locale)}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
          {ext.subscriptions.blockedScreenSubtitle}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#A3A3A3]">
          {ext.subscriptions.blockedScreenHelp}
        </p>
        <button
          type="button"
          onClick={onSignOut}
          className="btn-gold-luxury mt-6 inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm"
        >
          {ext.subscriptions.blockedSignOutBtn}
        </button>
      </div>
    </div>
  );
}

function UnauthenticatedWorkspaceGate({
  setupRequired,
  trialEnabled,
  onOpenAuth,
  onReturnOverview,
}: {
  setupRequired: boolean;
  trialEnabled: boolean;
  onOpenAuth: (tab: AuthModalTab) => void;
  onReturnOverview: () => void;
}) {
  const { locale } = useI18n();
  const ent = ENTERPRISE_COPY[locale];
  const isHe = locale === 'he';
  const isKa = locale === 'ka';
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="luxury-card-gold rounded-2xl p-8 text-center">
        <div className="orb-gold-luxury mx-auto flex h-12 w-12 items-center justify-center rounded-xl">
          <ShieldCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display mt-4 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
          {setupRequired
            ? isHe
              ? 'אתחול ראשוני של VANTA'
              : isKa
              ? 'VANTA პლატფორმის საწყისი ინიციალიზაცია'
              : 'Initialize VANTA Platform'
            : ent.entryPortal.hubTitle}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
          {setupRequired
            ? isHe
              ? 'טרם הוגדר מנהל מערכת. יש ליצור את חשבון הבעלים הראשוני כדי להתחיל לנהל ארגונים וצוותים.'
              : isKa
              ? 'პლატფორმის მფლობელი ჯერ არ არის შექმნილი. დაასრულეთ საწყისი დაყენება სამუშაო სივრცის კონფიგურაციისთვის.'
              : 'No platform owner exists yet. Complete one-time initialization to configure your primary workspace.'
            : ent.entryPortal.hubSubtitle}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {setupRequired ? (
            <button
              type="button"
              onClick={() => onOpenAuth('setup')}
              className="btn-gold-luxury inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>
                {isHe
                  ? 'הגדרת מנהל ראשוני'
                  : isKa
                  ? 'პლატფორმის საწყისი დაყენება'
                  : 'Initial Platform Setup'}
              </span>
            </button>
          ) : (
            <>
              {trialEnabled && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('trial')}
                  className="btn-gold-luxury inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
                >
                  <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{ent.entryPortal.optionTrialTitle}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenAuth('owner')}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-[#F5C518]/45 bg-[#D4AF37]/10 px-4 py-2.5 text-sm font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/20 dark:text-[#FFE26A]"
              >
                <span className="whitespace-nowrap">{ent.entryPortal.optionOwnerTitle}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-[#E2DED5] bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:border-[#F5C518] dark:border-white/[0.12] dark:bg-[#141414] dark:text-[#FFFFFF]"
              >
                <LogIn className="h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                <span className="whitespace-nowrap">
                  {isHe ? 'כניסה לחשבון' : isKa ? 'შესვლა' : 'Sign In'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('code')}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-[#E2DED5] bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:border-[#F5C518] dark:border-white/[0.12] dark:bg-[#141414] dark:text-[#FFFFFF]"
              >
                <KeyRound className="h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                <span className="whitespace-nowrap">{ent.entryPortal.secondaryCodeLink}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onReturnOverview}
            className="inline-flex min-h-[44px] items-center rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-500 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]"
          >
            {isHe ? 'חזרה לעמוד הראשי' : isKa ? 'მთავარი გვერდი' : 'Overview'}
          </button>
        </div>
      </div>
    </div>
  );
}

function TrialStatusBanner({ onUpgrade }: { onUpgrade: () => void }) {
  const { locale } = useI18n();
  const ent = ENTERPRISE_COPY[locale];
  const { subscriptionSummary, workspace, hasAdminPermission } = useFocusApp();

  if (!subscriptionSummary?.isTrial) return null;

  const canUpgrade =
    workspace?.currentUser.role === 'work:owner' ||
    workspace?.currentUser.role === 'work:admin' ||
    hasAdminPermission('manage_settings');

  return (
    <div className="border-b border-[#F5C518]/30 bg-gradient-to-r from-[#1A1508] via-[#101010] to-[#1A1508] px-4 py-2.5 text-xs text-[#FFFFFF] sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
              subscriptionSummary.trialExpired
                ? 'border-rose-500/40 bg-rose-950/50 text-rose-300'
                : 'border-[#F5C518]/50 bg-[#D4AF37]/15 text-[#FFE26A]'
            }`}
          >
            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {subscriptionSummary.trialExpired
                ? ent.trialBanner.expiredBadge
                : ent.trialBanner.activeBadge}
            </span>
          </span>
          <span className="font-mono font-bold tabular-nums text-[#FFE26A]">
            {subscriptionSummary.daysRemaining} {ent.trialBanner.daysRemainingSuffix}
          </span>
          <span className="hidden text-[#A3A3A3] sm:inline">· {ent.trialBanner.noAutoChargeNote}</span>
        </div>

        {canUpgrade && (
          <button
            type="button"
            onClick={onUpgrade}
            className="btn-gold-luxury inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1 text-xs font-bold"
          >
            <span className="whitespace-nowrap">{ent.trialBanner.upgradePlanBtn}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

function RoleBoundaryGate({
  title,
  description,
  ctaLabel,
  onAction,
}: {
  title: string;
  description: string;
  ctaLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="luxury-card-gold rounded-2xl p-7 text-center sm:p-10">
        <div className="orb-gold-luxury mx-auto flex h-14 w-14 items-center justify-center rounded-2xl">
          <Lock className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="font-display mt-5 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
          {title}
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
          {description}
        </p>
        <div className="mt-7 flex justify-center">
          <button
            type="button"
            onClick={onAction}
            className="btn-gold-luxury inline-flex min-h-[44px] items-center gap-2 rounded-xl px-6 py-2.5 text-sm"
          >
            <span>{ctaLabel}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

function FocusApplication() {
  const { locale } = useI18n();
  const { route, navigateTo } = useBrowserRouter();
  const {
    isAuthenticated,
    loading,
    workspace,
    publicBootstrap,
    orgAccessBlocked,
    subscriptionSummary,
    hasAdminPermission,
    hasGranularPermission,
    signOut,
    openAuthModal,
    setRequestedAdminTab,
  } = useFocusApp();
  const activeSection = getActivePlatformSection(route);
  const allowPublicSection =
    route.section === 'overview' || route.section === 'pricing';
  const role = workspace?.currentUser.role;
  const isPlatformOwner = role === 'platform:platform_admin';

  useEffect(() => {
    if (!loading && isAuthenticated && isPlatformOwner && route.section === 'home') {
      navigateTo('super-admin');
    }
  }, [loading, isAuthenticated, isPlatformOwner, route.section, navigateTo]);
  const hasDelegatedAdmin =
    hasAdminPermission('manage_users') ||
    hasAdminPermission('manage_teams') ||
    hasAdminPermission('manage_rewards') ||
    hasAdminPermission('manage_redemptions') ||
    hasAdminPermission('manage_settings') ||
    hasAdminPermission('view_analytics') ||
    hasAdminPermission('view_audit') ||
    hasGranularPermission('users:invite') ||
    hasGranularPermission('users:assign_roles') ||
    Boolean(workspace?.currentUser.customPermissions?.delegation?.canGenerateEmployeeCodes) ||
    Boolean(workspace?.currentUser.customPermissions?.delegation?.canPromoteToManager) ||
    Boolean(workspace?.currentUser.customPermissions?.delegation?.canAssignPermissions);
  const canAccessOrgAdmin =
    !isPlatformOwner &&
    (role === 'work:owner' ||
      role === 'school:admin' ||
      role === 'work:admin' ||
      role === 'work:branch_admin' ||
      role === 'work:manager' ||
      (role === 'work:employee' && hasDelegatedAdmin));

  const canAccessBonusManagement =
    !isPlatformOwner &&
    (role === 'work:owner' ||
      role === 'work:admin' ||
      role === 'work:branch_admin' ||
      role === 'work:manager' ||
      hasGranularPermission('bonus:view'));

  const isCustomerOperationalRoute =
    route.section === 'focus' ||
    route.section === 'activity' ||
    route.section === 'tasks' ||
    route.section === 'goals' ||
    route.section === 'rewards' ||
    route.section === 'teams' ||
    route.section === 'teacher' ||
    route.section === 'loyalty' ||
    route.section === 'admin' ||
    route.section === 'bonus' ||
    route.section === 'roi' ||
    route.section === 'notifications' ||
    route.section === 'forecast' ||
    route.section === 'work';

  const showTrialBanner =
    isAuthenticated &&
    !isPlatformOwner &&
    Boolean(subscriptionSummary?.isTrial) &&
    route.section !== 'overview' &&
    route.section !== 'pricing';

  const renderAuthorizedSection = () => {
    if (route.section === 'overview') {
      return <LandingOverview onSelectProduct={(section) => navigateTo(section)} />;
    }
    if (route.section === 'pricing') {
      return <PricingView />;
    }
    if (route.section === 'not_found') {
      return (
        <NotFoundView
          pathname={route.pathname}
          onReturnOverview={() => navigateTo(isPlatformOwner ? 'super-admin' : 'overview')}
        />
      );
    }

    // Strict Platform Owner Privacy Wall: Platform Owner stays strictly in private platform governance
    if (isPlatformOwner) {
      if (route.section === 'super-admin' || route.section === 'home') {
        return <SuperAdminView onNavigate={(section) => navigateTo(section)} />;
      }
      if (route.section === 'subscriptions') {
        return <SubscriptionManagementView />;
      }
      if (route.section === 'profile') {
        return <ProfileView onNavigate={(section) => navigateTo(section)} />;
      }
      if (isCustomerOperationalRoute) {
        return (
          <RoleBoundaryGate
            title={
              locale === 'he'
                ? 'חומת הפרטיות של בעל הפלטפורמה'
                : locale === 'ka'
                ? 'პლატფორმის მფლობელის კონფიდენციალურობის ზღვარი'
                : 'Platform Privacy Boundary'
            }
            description={
              locale === 'he'
                ? 'גישת בעל הפלטפורמה מוגבלת לניהול מסחרי, מנויים, פיננסים וביקורת בלבד. נתוני עובדים, מיקום GPS, מפגשי מיקוד ואנליטיקה פנימית של לקוחות חסומים ברמת השרת.'
                : locale === 'ka'
                ? 'პლატფორმის მფლობელის წვდომა შემოიფარგლება მხოლოდ კომერციული მართვით, გამოწერებით, ფინანსებითა და აუდიტით. თანამშრომლების შიდა მონაცემები დაბლოკილია.'
                : 'Root Platform Owner access is restricted strictly to commercial organizations, subscriptions, global financials, and platform governance. Customer employee dashboards, focus histories, GPS data, and internal analytics are blocked at the API boundary.'
            }
            ctaLabel={
              locale === 'he'
                ? 'חזרה ללוח בעל הפלטפורמה'
                : locale === 'ka'
                ? 'პლატფორმის კონსოლზე დაბრუნება'
                : 'Return to Platform Owner Console'
            }
            onAction={() => navigateTo('super-admin')}
          />
        );
      }
    }

    // Strict non-Platform Owner guard on platform-level routes
    if (route.section === 'super-admin' || route.section === 'subscriptions') {
      return (
        <RoleBoundaryGate
          title={
            locale === 'he'
              ? 'נדרשת גישת בעל פלטפורמה ראשי'
              : locale === 'ka'
              ? 'საჭიროა პლატფორმის მთავარი მფლობელის წვდომა'
              : 'Root Platform Owner Access Required'
          }
          description={
            locale === 'he'
              ? 'אזור הניהול הגלובלי והפיננסים של הפלטפורמה שמור אך ורק לבעל הפלטפורמה הראשי.'
              : locale === 'ka'
              ? 'გლობალური პლატფორმის მართვა და ფინანსური ანგარიშგება ხელმისაწვდომია მხოლოდ პლატფორმის მთავარი მფლობელისთვის.'
              : 'Global platform governance, subscriptions, and financial reporting are restricted exclusively to the authorized Root Platform Owner.'
          }
          ctaLabel={
            locale === 'he'
              ? 'חזרה לסביבת העבודה שלי'
              : locale === 'ka'
              ? 'ჩემს სამუშაო სივრცეში დაბრუნება'
              : 'Return to My Workspace'
          }
          onAction={() => navigateTo(canAccessOrgAdmin ? 'admin' : 'home')}
        />
      );
    }

    // Strict Employee guard on organization management route
    if (route.section === 'admin' && !canAccessOrgAdmin) {
      return (
        <RoleBoundaryGate
          title={
            locale === 'he'
              ? 'גישה לניהול הארגון חסומה'
              : locale === 'ka'
              ? 'ორგანიზაციის მართვაზე წვდომა შეზღუდულია'
              : 'Organization Management Restricted'
          }
          description={
            locale === 'he'
              ? 'לוח ניהול הארגון זמין לבעל העסק, מנהלי הארגון או עובדים עם הרשאות מואצלות בלבד.'
              : locale === 'ka'
              ? 'მართვის პანელი ხელმისაწვდომია მხოლოდ ბიზნესის მფლობელისთვის, მენეჯერებისთვის ან დელეგირებული უფლებების მქონე წევრებისთვის.'
              : 'The Organization Admin Portal is available only to Business Owners, Business Managers, or members with explicitly delegated permissions.'
          }
          ctaLabel={
            locale === 'he'
              ? 'חזרה ללוח העובד'
              : locale === 'ka'
              ? 'მთავარ პანელზე დაბრუნება'
              : 'Return to Employee Dashboard'
          }
          onAction={() => navigateTo('home')}
        />
      );
    }

    if (route.section === 'bonus' && !canAccessBonusManagement) {
      return (
        <RoleBoundaryGate
          title={
            locale === 'he'
              ? 'גישה לניהול בונוסים מוגבלת'
              : locale === 'ka'
              ? 'ბონუსების მართვაზე წვდომა შეზღუდულია'
              : 'Bonus Management Access Restricted'
          }
          description={
            locale === 'he'
              ? 'מודול ניהול הבונוסים זמין לבעלי עסקים, מנהלי ארגון ומנהלים מורשים בלבד. עובדים יכולים לצפות ביעדים ובתגמולים המאושרים שלהם בלוח הבית ובמסך הפעילות.'
              : locale === 'ka'
              ? 'ბონუსების მართვის მოდული ხელმისაწვდომია მხოლოდ ბიზნესის მფლობელებისთვის, ადმინისტრატორებისა და უფლებამოსილი მენეჯერებისთვის.'
              : 'The Bonus Management module is restricted to authorized Business Owners, Organization Admins, and Managers. Employees can view their personal goals and approved bonuses on the Home Dashboard and Activity page.'
          }
          ctaLabel={
            locale === 'he'
              ? 'חזרה ללוח העובד'
              : locale === 'ka'
              ? 'მთავარ პანელზე დაბრუნება'
              : 'Return to Employee Dashboard'
          }
          onAction={() => navigateTo('home')}
        />
      );
    }

    return (
      <>
        {route.section === 'home' && (
          <HomeDashboardView onNavigate={(section) => navigateTo(section)} />
        )}
        {route.section === 'focus' && (
          <FocusSessionView onNavigate={(section) => navigateTo(section)} />
        )}
        {(route.section === 'activity' || route.section === 'tasks') && (
          <ActivityView onNavigate={(section) => navigateTo(section)} />
        )}
        {route.section === 'goals' && <CompetitiveGoalsView />}
        {route.section === 'rewards' && (
          <RewardsStoreView onNavigate={(section) => navigateTo(section)} />
        )}
        {route.section === 'profile' && (
          <ProfileView onNavigate={(section) => navigateTo(section)} />
        )}
        {(route.section === 'teams' || route.section === 'teacher') && (
          <TeacherDashboardView />
        )}
        {route.section === 'loyalty' && (
          <CustomerLoyaltyView onNavigate={(section) => navigateTo(section)} />
        )}
        {route.section === 'admin' && (
          <AdminControlCenterView onNavigate={(section) => navigateTo(section)} />
        )}
        {route.section === 'bonus' && <BonusManagementView />}
        {route.section === 'roi' && <BusinessRoiView />}
        {route.section === 'notifications' && <SmartNotificationsView />}
        {route.section === 'forecast' && <PerformanceForecastView />}
        {route.section === 'work' && (
          <WorkModule
            activePage={route.page}
            onSelectPage={(page) => navigateTo('work', page)}
            onNavigatePlatform={(section) => navigateTo(section)}
          />
        )}
      </>
    );
  };

  const pageKey = `${
    route.section === 'work' ? `work:${route.page}` : route.section
  }:${isAuthenticated ? 'auth' : 'guest'}`;

  return (
    <>
      <AppSplashOverlay />
      <PWAUpdateManager />
      <PlatformShell
        activeSection={activeSection}
        pageKey={pageKey}
        onNavigate={(section) => navigateTo(section)}
      >
        {showTrialBanner && (
          <TrialStatusBanner
            onUpgrade={() => {
              setRequestedAdminTab('subscription');
              navigateTo('admin');
            }}
          />
        )}
        {orgAccessBlocked && !allowPublicSection ? (
          <OrgAccessBlockedGate
            blocked={orgAccessBlocked}
            onSignOut={() => {
              signOut();
              openAuthModal('signin');
            }}
          />
        ) : !isAuthenticated && !loading && !allowPublicSection && route.section !== 'not_found' ? (
          <UnauthenticatedWorkspaceGate
            setupRequired={Boolean(publicBootstrap?.setupRequired)}
            trialEnabled={publicBootstrap?.trialEnabled !== false}
            onOpenAuth={(tab) => openAuthModal(tab)}
            onReturnOverview={() => navigateTo('overview')}
          />
        ) : (
          renderAuthorizedSection()
        )}
      </PlatformShell>
      <AuthPortalModal onNavigate={(section) => navigateTo(section)} />
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <I18nProvider>
          <FocusAppProvider>
            <FocusApplication />
          </FocusAppProvider>
        </I18nProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
