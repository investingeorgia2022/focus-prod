import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  Home,
  ShoppingBag,
  Timer,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWA';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import { useI18n } from '../../i18n/I18nContext';
import type { PlatformSection } from '../../types/navigation';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];

  return (
    <AnimatePresence>
      {!isOnline && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          className="overflow-hidden border-b border-[#F5C518]/35 bg-[#F5C518]/12 dark:bg-[#1A1508]"
        >
          <div className="mx-auto flex max-w-7xl items-center gap-2.5 px-4 py-2 text-xs text-[#8B6D1B] dark:text-[#FFE26A] sm:px-6 lg:px-8">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">{ext.pwa.offlineTitle}</span>
            <span className="hidden opacity-80 sm:inline">· {ext.pwa.offlineSubtitle}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const { isInstalled, isIOS, canDirectInstall, promptInstall } = usePWAInstall();
  const [iosModalOpen, setIosModalOpen] = useState(false);

  if (isInstalled) {
    if (compact) return null;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8B6D1B] dark:text-[#FFE26A]">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{ext.nav.installedApp}</span>
      </span>
    );
  }

  const handleInstall = async () => {
    const res = await promptInstall();
    if (res === 'ios' || res === 'unavailable') {
      setIosModalOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstall()}
        className={`inline-flex items-center gap-1.5 rounded-xl border font-semibold transition-colors ${
          compact
            ? 'min-h-[38px] border-[#E2DED5] bg-white px-2.5 py-1.5 text-xs text-slate-800 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#FFFFFF] dark:hover:bg-[#1E1E1E]'
            : 'min-h-[44px] border-[#F5C518]/40 bg-[#F5C518]/12 px-4 py-2 text-xs text-[#8B6D1B] hover:bg-[#F5C518]/20 dark:bg-gradient-to-r dark:from-[#261E0C] dark:to-[#151515] dark:text-[#FFE26A]'
        }`}
        title={canDirectInstall || isIOS ? ext.pwa.installCta : ext.nav.installApp}
      >
        <Download className="h-3.5 w-3.5 shrink-0 text-[#F5C518]" aria-hidden="true" />
        <span>{compact ? ext.nav.installApp : ext.pwa.installCta}</span>
      </button>

      {iosModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setIosModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="luxury-card w-full max-w-md rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                {ext.pwa.iosModalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setIosModalOpen(false)}
                aria-label={ext.auth.closeAria}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-[#202020]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-[#A3A3A3]">
              <p>{ext.pwa.iosStep1}</p>
              <p>{ext.pwa.iosStep2}</p>
              <p>{ext.pwa.iosStep3}</p>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setIosModalOpen(false)}
                className="btn-gold-luxury min-h-[42px] rounded-xl px-5 py-2 text-sm"
              >
                {ext.pwa.gotIt}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function AppSplashOverlay() {
  const [visible, setVisible] = useState(() => {
    try {
      return !window.sessionStorage.getItem('focus_splash_seen');
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!visible) return;
    try {
      window.sessionStorage.setItem('focus_splash_seen', '1');
    } catch {
      // Ignore storage access restrictions
    }
    const timer = window.setTimeout(() => setVisible(false), 300);
    return () => window.clearTimeout(timer);
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#050505] text-[#FFFFFF]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(245,197,24,0.16),transparent_45%)]"
          />
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.18 }}
            className="relative flex flex-col items-center gap-3.5"
          >
            <div className="luxury-card-gold flex h-16 w-16 items-center justify-center rounded-2xl">
              <svg viewBox="0 0 32 32" fill="none" className="h-9 w-9">
                <defs>
                  <linearGradient id="splashGold" x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FFF2B0" />
                    <stop offset="55%" stopColor="#F5C518" />
                    <stop offset="100%" stopColor="#C49014" />
                  </linearGradient>
                </defs>
                <path d="M6.5 8.5H11.4L16 20.6L20.6 8.5H25.5L17.9 25H14.1L6.5 8.5Z" fill="url(#splashGold)" />
                <path d="M16 6.2L17.8 8.8L16 11.4L14.2 8.8L16 6.2Z" fill="#FFE26A" />
              </svg>
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="font-display text-2xl font-bold tracking-[0.18em] text-[#FFFFFF]">
                VAN<span className="gold-text-metallic">TA</span>
              </span>
              <span className="text-xs font-medium tracking-[0.08em] text-[#C4C4C4]">
                Reward What Matters.
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function MobileBottomNav({
  activeSection,
  onNavigate,
}: {
  activeSection: PlatformSection;
  onNavigate: (section: PlatformSection) => void;
}) {
  const { t, locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];

  const activityLabel = locale === 'he' ? 'פעילות' : locale === 'ka' ? 'აქტივობა' : 'Activity';

  const mobileRewardsLabel =
    locale === 'he' ? 'הטבות' : locale === 'ka' ? 'ჯილდოები' : 'Benefits';

  const leftTabs: ReadonlyArray<{ id: PlatformSection; label: string; icon: typeof Home }> = [
    { id: 'home', label: t.ui.topNav.home, icon: Home },
    { id: 'rewards', label: mobileRewardsLabel, icon: ShoppingBag },
  ];

  const rightTabs: ReadonlyArray<{ id: PlatformSection; label: string; icon: typeof Home }> = [
    { id: 'activity', label: activityLabel, icon: Activity },
    { id: 'profile', label: t.ui.topNav.profile, icon: User },
  ];

  const focusActive = activeSection === 'focus';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-safe md:hidden">
      <nav
        aria-label={ext.nav.mobileNavAria}
        className="pointer-events-auto relative mx-auto grid h-[60px] max-w-md grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3.5rem_minmax(0,1fr)_minmax(0,1fr)] items-center rounded-[28px] border border-[#A88932]/45 bg-[#100E09]/95 px-2 shadow-[0_18px_38px_-10px_rgba(0,0,0,0.92),0_0_26px_-8px_rgba(245,197,24,0.28)] backdrop-blur-xl"
        style={{
          backgroundImage:
            'radial-gradient(58% 120% at 50% 50%, rgba(245, 206, 86, 0.28) 0%, rgba(18, 16, 11, 0.94) 68%, rgba(12, 11, 9, 0.98) 100%)',
        }}
      >
        {leftTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              title={tab.label}
              className={`flex min-h-[44px] w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[10px] leading-tight font-semibold transition-colors ${
                active
                  ? 'text-[#FFE26A]'
                  : 'text-[#BDBDBD] hover:text-[#FFFFFF]'
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'drop-shadow-[0_0_8px_rgba(245,197,24,0.65)]' : ''}`}
                  aria-hidden="true"
                />
              </span>
              <span className="block w-full truncate text-center text-[10px] leading-[1.15]">
                {tab.label}
              </span>
            </button>
          );
        })}

        {/* Center Illuminated Focus Action Orb */}
        <div className="flex h-full w-full items-center justify-center">
          <button
            type="button"
            onClick={() => onNavigate('focus')}
            aria-label={t.ui.topNav.focus}
            className={`orb-gold-luxury flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition-transform ${
              focusActive ? 'ring-2 ring-[#FFF5C0] ring-offset-2 ring-offset-[#12100A]' : ''
            }`}
          >
            <Timer className="h-5 w-5 shrink-0 text-[#050505]" aria-hidden="true" />
          </button>
        </div>

        {rightTabs.map((tab) => {
          const Icon = tab.icon;
          const active =
            tab.id === 'activity'
              ? activeSection === 'activity' || activeSection === 'tasks'
              : activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              title={tab.label}
              className={`flex min-h-[44px] w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[10px] leading-tight font-semibold transition-colors ${
                active
                  ? 'text-[#FFE26A]'
                  : 'text-[#BDBDBD] hover:text-[#FFFFFF]'
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'drop-shadow-[0_0_8px_rgba(245,197,24,0.65)]' : ''}`}
                  aria-hidden="true"
                />
              </span>
              <span className="block w-full truncate text-center text-[10px] leading-[1.15]">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
