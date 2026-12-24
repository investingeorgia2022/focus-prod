import { useEffect, useRef, useState } from 'react';
import { Bell, Building2, Check, Coins, LogIn, Menu, Moon, Sun, X } from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useTheme } from '../../context/ThemeContext';
import { useAutoHideHeader } from '../../hooks/useAutoHideHeader';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import { BONUS_COPY } from '../../i18n/bonusCopy';
import { COMPETITIVE_GOALS_COPY } from '../../i18n/competitiveGoalsCopy';
import { THREE_MODULES_COPY } from '../../i18n/threeModulesCopy';
import { PUBLIC_LANDING_COPY } from '../../i18n/landingCopy';
import { useI18n } from '../../i18n/I18nContext';
import { localizeNotification } from '../../i18n/entityLocalizer';
import { LanguageSwitcher } from '../../platform/components/LanguageSwitcher';
import { getSafeLogoUrl } from '../../shared/safeImageUrl';
import type { PlatformSection } from '../../types/navigation';
import { PWAInstallButton } from '../pwa/PWAControls';

interface TopNavProps {
  activeSection: PlatformSection;
  onNavigate: (section: PlatformSection) => void;
}

function FocusBrandMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="h-8 w-8 shrink-0 drop-shadow-[0_0_10px_rgba(245,197,24,0.35)]"
    >
      <defs>
        <linearGradient id="navLogoBg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1F1B10" />
          <stop offset="100%" stopColor="#090909" />
        </linearGradient>
        <linearGradient id="navLogoGold" x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF2B0" />
          <stop offset="50%" stopColor="#F5C518" />
          <stop offset="100%" stopColor="#B88714" />
        </linearGradient>
      </defs>
      <rect
        width="32"
        height="32"
        rx="9"
        fill="url(#navLogoBg)"
        stroke="url(#navLogoGold)"
        strokeOpacity="0.65"
        strokeWidth="1.2"
      />
      <path d="M7.5 9.5H11.9L16 20.4L20.1 9.5H24.5L17.6 24.5H14.4L7.5 9.5Z" fill="url(#navLogoGold)" />
      <path d="M16 7.5L17.6 9.8L16 12.1L14.4 9.8L16 7.5Z" fill="#FFE26A" />
    </svg>
  );
}

export function TopNav({ activeSection, onNavigate }: TopNavProps) {
  const { t, locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const { isDark, toggleTheme } = useTheme();
  const {
    workspace,
    publicBootstrap,
    openAuthModal,
    markNotificationRead,
    hasAdminPermission,
    hasGranularPermission,
  } = useFocusApp();
  const demoAuthEnabled = Boolean(publicBootstrap?.demoAuthEnabled);
  const setupRequired = Boolean(publicBootstrap?.setupRequired);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const orgLogoUrl = getSafeLogoUrl(workspace?.organization?.logoUrl);
  const isHeaderVisible = useAutoHideHeader({
    lockedVisible: mobileMenuOpen || notifOpen,
    resetKey: activeSection,
  });

  useEffect(() => {
    setLogoError(false);
  }, [orgLogoUrl]);

  useEffect(() => {
    if (!notifOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [notifOpen]);

  const role = workspace?.currentUser.role ?? 'work:employee';
  const notifications = workspace?.notifications ?? [];
  const unreadCount = notifications.filter((n) => !n.read).length;

  const hasDelegatedAdminPermissions =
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

  const isWorkLeader =
    role === 'work:manager' ||
    role === 'work:branch_admin' ||
    role === 'work:admin' ||
    role === 'work:owner' ||
    (role === 'work:employee' && hasDelegatedAdminPermissions);
  const isPlatformOwner = role === 'platform:platform_admin';
  const canAccessBonusManagement =
    !isPlatformOwner &&
    (role === 'work:owner' ||
      role === 'work:admin' ||
      role === 'work:branch_admin' ||
      role === 'work:manager' ||
      hasGranularPermission('bonus:view'));
  const bonusNavLabel = BONUS_COPY[locale].navLabel;

  const landingCopy = PUBLIC_LANDING_COPY[locale];

  const handleSelectSection = (section: PlatformSection) => {
    onNavigate(section);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  };

  const handlePublicAnchor = (anchorId: string) => {
    setMobileMenuOpen(false);
    setNotifOpen(false);
    if (activeSection !== 'overview') {
      onNavigate('overview');
      window.setTimeout(() => {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
      return;
    }
    document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
  };

  const activityLabel = locale === 'he' ? 'פעילות' : locale === 'ka' ? 'აქტივობა' : 'Activity';
  const adminPortalLabel =
    locale === 'he' ? 'פורטל ניהול' : locale === 'ka' ? 'ადმინ პორტალი' : 'Admin Portal';

  const goalsNavLabel = COMPETITIVE_GOALS_COPY[locale].navLabel;
  const threeCopy = THREE_MODULES_COPY[locale].nav;
  const canAccessExecutiveAnalytics =
    !isPlatformOwner &&
    (role === 'work:owner' ||
      role === 'work:admin' ||
      role === 'work:branch_admin' ||
      role === 'work:manager' ||
      role === 'school:admin' ||
      role === 'school:branch_admin');
  const employeeNavItems: { id: PlatformSection; label: string }[] = [
    { id: 'home', label: t.ui.topNav.home },
    { id: 'focus', label: t.ui.topNav.focus },
    { id: 'goals', label: goalsNavLabel },
    { id: 'rewards', label: t.ui.topNav.rewards },
    { id: 'activity', label: activityLabel },
    ...(canAccessBonusManagement ? [{ id: 'bonus' as PlatformSection, label: bonusNavLabel }] : []),
    ...(canAccessExecutiveAnalytics
      ? [
          { id: 'roi' as PlatformSection, label: threeCopy.roi },
          { id: 'forecast' as PlatformSection, label: threeCopy.forecast },
        ]
      : []),
    { id: 'notifications', label: threeCopy.notifications },
    { id: 'profile', label: t.ui.topNav.profile },
  ];

  const platformOwnerNavItems: { id: PlatformSection; label: string }[] = [
    { id: 'super-admin', label: ext.nav.superAdmin },
    { id: 'subscriptions', label: ext.nav.subscriptions },
    { id: 'profile', label: t.ui.topNav.profile },
  ];

  const primaryNavItems = isPlatformOwner ? platformOwnerNavItems : employeeNavItems;

  const isNavItemActive = (id: PlatformSection) => {
    if (id === 'activity') {
      return activeSection === 'activity' || activeSection === 'tasks';
    }
    return activeSection === id;
  };

  const mobileDrawerItems: { id: PlatformSection; label: string }[] = !workspace
    ? [
        { id: 'overview', label: t.nav.overview },
        { id: 'pricing', label: landingCopy.nav.pricing },
      ]
    : isPlatformOwner
    ? [
        ...platformOwnerNavItems,
        { id: 'overview', label: t.nav.overview },
        { id: 'pricing', label: t.ui.topNav.pricing },
      ]
    : [
        ...employeeNavItems,
        ...(isWorkLeader ? [{ id: 'admin' as PlatformSection, label: adminPortalLabel }] : []),
        { id: 'overview', label: t.nav.overview },
        { id: 'pricing', label: t.ui.topNav.pricing },
      ];

  return (
    <header
      className={`sticky top-0 z-40 border-b border-[#E2DED5] bg-white/[0.97] backdrop-blur-xl transition-transform duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform motion-reduce:transition-none dark:border-white/[0.08] dark:bg-[#050505]/[0.96] ${
        isHeaderVisible ? 'translate-y-0' : '-translate-y-full pointer-events-none'
      }`}
    >
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-5 lg:px-6 xl:gap-4">
        <button
          type="button"
          onClick={() => handleSelectSection(isPlatformOwner ? 'super-admin' : 'overview')}
          aria-label="VANTA"
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap"
        >
          <FocusBrandMark />
          <span className="font-display text-base font-bold tracking-[0.14em] text-slate-950 dark:text-[#FFFFFF] xl:text-lg">
            VAN<span className="dark:gold-text-metallic text-[#8B6D1B]">TA</span>
          </span>
          {orgLogoUrl && !logoError && (
            <>
              <span aria-hidden="true" className="hidden h-4 w-px bg-[#E2DED5] dark:bg-white/15 sm:inline-block" />
              <img
                src={orgLogoUrl}
                alt={workspace?.organization?.name ?? ''}
                onError={() => setLogoError(true)}
                className="hidden h-6 w-6 shrink-0 rounded-md border border-[#F5C518]/35 object-cover bg-[#0A0A0A] sm:inline-block"
              />
            </>
          )}
        </button>

        <nav aria-label={ext.nav.primaryNavAria} className="hidden h-14 min-w-0 items-center gap-2 lg:flex xl:gap-3.5">
          {!workspace ? (
            <>
              <button
                type="button"
                onClick={() => handlePublicAnchor('the-problem')}
                className="relative inline-flex h-14 shrink-0 items-center whitespace-nowrap px-0.5 text-xs font-medium text-slate-600 transition-colors duration-150 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] xl:text-sm"
              >
                {landingCopy.nav.problem}
              </button>
              <button
                type="button"
                onClick={() => handlePublicAnchor('how-it-works')}
                className="relative inline-flex h-14 shrink-0 items-center whitespace-nowrap px-0.5 text-xs font-medium text-slate-600 transition-colors duration-150 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] xl:text-sm"
              >
                {landingCopy.nav.howItWorks}
              </button>
              <button
                type="button"
                onClick={() => handlePublicAnchor('focus-gallery')}
                className="relative inline-flex h-14 shrink-0 items-center whitespace-nowrap px-0.5 text-xs font-medium text-slate-600 transition-colors duration-150 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] xl:text-sm"
              >
                {landingCopy.nav.gallery}
              </button>
              <button
                type="button"
                onClick={() => handlePublicAnchor('faq')}
                className="relative inline-flex h-14 shrink-0 items-center whitespace-nowrap px-0.5 text-xs font-medium text-slate-600 transition-colors duration-150 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF] xl:text-sm"
              >
                {landingCopy.nav.faq}
              </button>
              <button
                type="button"
                onClick={() => handleSelectSection('pricing')}
                className={`relative inline-flex h-14 shrink-0 items-center whitespace-nowrap px-0.5 text-sm font-medium transition-colors duration-150 ${
                  activeSection === 'pricing'
                    ? 'font-semibold text-[#8B6D1B] dark:text-[#FFE26A]'
                    : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {landingCopy.nav.pricing}
                {activeSection === 'pricing' && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-[#FFE26A] via-[#F5C518] to-[#D4AF37]"
                  />
                )}
              </button>
            </>
          ) : (
            primaryNavItems.map((item) => {
              const isActive = isNavItemActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  className={`relative inline-flex h-14 shrink-0 items-center whitespace-nowrap px-0.5 text-xs font-medium transition-colors duration-150 xl:text-[13px] 2xl:text-sm ${
                    isActive
                      ? 'font-semibold text-[#8B6D1B] dark:text-[#FFE26A]'
                      : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-[#FFE26A] via-[#F5C518] to-[#D4AF37] shadow-[0_0_12px_rgba(245,197,24,0.75)]"
                    />
                  )}
                </button>
              );
            })
          )}
        </nav>

        <div className="relative flex shrink-0 items-center gap-1.5 xl:gap-2">
          {workspace && !isPlatformOwner && (
            <button
              type="button"
              onClick={() => handleSelectSection('rewards')}
              className={`luxury-card-gold hidden items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-900 transition-all hover:border-[#F5C518]/60 dark:text-[#FFE26A] ${
                canAccessBonusManagement ? '2xl:inline-flex' : 'xl:inline-flex'
              }`}
            >
              <Coins className="h-3.5 w-3.5 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
              <span className="font-mono tabular-nums">
                {workspace.currentUser.coinsBalance.toLocaleString()}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? ext.nav.lightMode : ext.nav.darkMode}
            title={isDark ? ext.nav.lightMode : ext.nav.darkMode}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2DED5] bg-white text-slate-700 transition-colors hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#FFFFFF] dark:hover:border-[#F5C518]/40 dark:hover:bg-[#1E1E1E]"
          >
            {isDark ? <Sun className="h-4 w-4 text-[#FFE26A]" /> : <Moon className="h-4 w-4" />}
          </button>

          {workspace && (
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-expanded={notifOpen}
              aria-label={ext.nav.notifications}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2DED5] bg-white text-slate-700 transition-colors hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#FFFFFF] dark:hover:border-[#F5C518]/40 dark:hover:bg-[#1E1E1E]"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="orb-gold-luxury absolute -end-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="luxury-card absolute end-0 top-12 z-40 w-80 rounded-2xl p-4 shadow-2xl">
                <div className="flex items-center justify-between border-b border-[#E2DED5] pb-2.5 dark:border-white/[0.08]">
                  <span className="text-xs font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {ext.nav.notifications}
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead('all')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
                    >
                      <Check className="h-3 w-3" />
                      <span>{ext.nav.markAllRead}</span>
                    </button>
                  )}
                </div>
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500 dark:text-[#A3A3A3]">
                      {ext.nav.noNotifications}
                    </p>
                  ) : (
                    notifications.slice(0, 6).map((ntf) => {
                      const localized = localizeNotification(ntf, locale);
                      return (
                        <button
                          key={ntf.id}
                          type="button"
                          onClick={() => void markNotificationRead(ntf.id)}
                          className={`block w-full rounded-xl border p-2.5 text-start transition-colors ${
                            ntf.read
                              ? 'border-[#E2DED5] bg-[#F7F6F2]/70 opacity-75 dark:border-white/[0.06] dark:bg-[#0B0B0B]/80'
                              : 'border-[#A88932]/50 bg-[#F5C518]/10 dark:border-[#F5C518]/35 dark:bg-[#1E190C]'
                          }`}
                        >
                          <p className="text-xs font-semibold text-slate-950 dark:text-[#FFFFFF]">
                            {localized.title}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-[#A3A3A3]">
                            {localized.message}
                          </p>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
          )}

          <LanguageSwitcher variant="compact" />

          {workspace && (isWorkLeader || isPlatformOwner) && (
            <button
              type="button"
              onClick={() =>
                handleSelectSection(isPlatformOwner ? 'subscriptions' : 'admin')
              }
              title={isPlatformOwner ? ext.nav.subscriptions : adminPortalLabel}
              aria-label={isPlatformOwner ? ext.nav.subscriptions : adminPortalLabel}
              className="hidden h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#A88932]/50 bg-[#F5C518]/12 px-2.5 text-xs font-semibold text-[#8B6D1B] transition-colors hover:bg-[#F5C518]/20 dark:border-[#F5C518]/35 dark:bg-gradient-to-r dark:from-[#261E0C] dark:to-[#151515] dark:text-[#FFE26A] dark:hover:border-[#F5C518]/65 md:inline-flex"
            >
              <Building2 className="h-3.5 w-3.5 shrink-0 text-[#F5C518]" aria-hidden="true" />
              <span className="hidden max-w-[115px] truncate min-[1380px]:inline">
                {isPlatformOwner ? ext.nav.subscriptions : adminPortalLabel}
              </span>
            </button>
          )}

          {!workspace && (
            <button
              type="button"
              onClick={() => openAuthModal(demoAuthEnabled ? 'roles' : 'signin')}
              className="hidden min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E2DED5] bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#F5C518] dark:border-white/[0.12] dark:bg-[#141414] dark:text-[#FFFFFF] sm:inline-flex"
            >
              <LogIn className="h-3.5 w-3.5 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <span>{landingCopy.nav.login}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (workspace) handleSelectSection('profile');
              else if (setupRequired) openAuthModal('setup');
              else if (demoAuthEnabled) openAuthModal('roles');
              else openAuthModal(publicBootstrap?.trialEnabled !== false ? 'trial' : 'owner');
            }}
            className="btn-gold-luxury hidden min-h-[36px] max-w-[140px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs sm:inline-flex min-[1380px]:max-w-[165px] min-[1380px]:px-3"
          >
            {workspace && <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span className="truncate">
              {workspace
                ? ext.roles[workspace.currentUser.role] ?? workspace.currentUser.displayName
                : setupRequired
                ? ext.auth.setupTab
                : landingCopy.nav.createBusiness}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? t.nav.closeMenu : t.nav.openMenu}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2DED5] text-slate-700 transition-colors hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#FFFFFF] dark:hover:bg-[#1E1E1E] lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="max-h-[calc(100vh-3.5rem)] overflow-y-auto border-t border-[#E2DED5] bg-white px-4 py-4 dark:border-white/[0.08] dark:bg-[#080808] lg:hidden">
          <nav aria-label={ext.nav.mobileNavAria} className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {!workspace && (
              <>
                <button
                  type="button"
                  onClick={() => handlePublicAnchor('the-problem')}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-start text-sm font-medium text-slate-700 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-[#141414] dark:hover:text-[#FFFFFF]"
                >
                  <span>{landingCopy.nav.problem}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePublicAnchor('how-it-works')}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-start text-sm font-medium text-slate-700 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-[#141414] dark:hover:text-[#FFFFFF]"
                >
                  <span>{landingCopy.nav.howItWorks}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePublicAnchor('focus-gallery')}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-start text-sm font-medium text-slate-700 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-[#141414] dark:hover:text-[#FFFFFF]"
                >
                  <span>{landingCopy.nav.gallery}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePublicAnchor('faq')}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-start text-sm font-medium text-slate-700 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-[#141414] dark:hover:text-[#FFFFFF]"
                >
                  <span>{landingCopy.nav.faq}</span>
                </button>
              </>
            )}
            {mobileDrawerItems.map((item) => {
              const isActive = isNavItemActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-start text-sm font-medium transition-colors ${
                    isActive
                      ? 'border border-[#F5C518]/35 bg-[#F5C518]/12 font-semibold text-[#8B6D1B] dark:bg-gradient-to-r dark:from-[#261E0D] dark:to-[#141414] dark:text-[#FFE26A]'
                      : 'text-slate-700 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-[#141414] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-6 rounded-full bg-gradient-to-r from-[#FFE26A] to-[#F5C518] shadow-[0_0_8px_rgba(245,197,24,0.65)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (demoAuthEnabled) openAuthModal('roles');
                else if (workspace) handleSelectSection('profile');
                else openAuthModal(setupRequired ? 'setup' : 'signin');
              }}
              className="btn-gold-luxury min-h-[44px] flex-1 rounded-xl px-4 py-2 text-xs"
            >
              {demoAuthEnabled
                ? ext.auth.rolesTab
                : workspace
                ? t.ui.topNav.profile
                : setupRequired
                ? ext.auth.setupTab
                : t.ui.topNav.signIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                openAuthModal(publicBootstrap?.trialEnabled !== false ? 'trial' : 'owner');
              }}
              className="min-h-[44px] flex-1 rounded-xl border border-[#E2DED5] bg-white px-4 py-2 text-xs font-semibold text-slate-900 dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#FFFFFF]"
            >
              {t.ui.topNav.register}
            </button>
            <PWAInstallButton compact />
          </div>

          <div className="mt-4 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
            <LanguageSwitcher variant="expanded" />
          </div>
        </div>
      )}
    </header>
  );
}
