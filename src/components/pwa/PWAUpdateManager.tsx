import { RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useI18n } from '../../i18n/I18nContext';

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const APPLIED_BUILD_STORAGE_KEY = 'vanta_applied_build_id';
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : 'dev';

interface RemoteVersionInfo {
  readonly version?: string;
  readonly buildId?: string;
  readonly builtAt?: string;
}

const COPY = {
  en: {
    title: 'New VANTA version ready',
    subtitle: 'Your work is safe. Refresh when ready to activate the latest update.',
    updateNow: 'Update Now',
    later: 'Later',
    closeAria: 'Dismiss update notice',
  },
  he: {
    title: 'גרסה חדשה של VANTA מוכנה',
    subtitle: 'העבודה שלך שמורה. רענן כשנוח לך כדי להפעיל את העדכון האחרון.',
    updateNow: 'עדכן עכשיו',
    later: 'אחר כך',
    closeAria: 'סגירת הודעת עדכון',
  },
  ka: {
    title: 'VANTA-ს ახალი ვერსია მზადაა',
    subtitle: 'თქვენი მონაცემები უსაფრთხოდაა. განაახლეთ, როცა მზად იქნებით.',
    updateNow: 'განახლება ახლავე',
    later: 'მოგვიანებით',
    closeAria: 'შეტყობინების დახურვა',
  },
} as const;

function hasUnsavedDomActivity(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.querySelector('[data-unsaved="true"]')) return true;
  const activeEl = document.activeElement;
  if (
    activeEl &&
    (activeEl.tagName === 'INPUT' ||
      activeEl.tagName === 'TEXTAREA' ||
      activeEl.tagName === 'SELECT' ||
      (activeEl as HTMLElement).isContentEditable)
  ) {
    return true;
  }
  return false;
}

function getLastAppliedBuildId(): string | null {
  try {
    return window.sessionStorage.getItem(APPLIED_BUILD_STORAGE_KEY);
  } catch {
    return null;
  }
}

function markAppliedBuildId(buildId: string): void {
  try {
    window.sessionStorage.setItem(APPLIED_BUILD_STORAGE_KEY, buildId);
  } catch {
    // Ignore storage access errors in restricted modes
  }
}

/**
 * Automatically detects, downloads, and safely activates new VANTA PWA releases
 * deployed to Render without requiring reinstallation or manual refresh.
 *
 * - Idle users (no active focus session, no edited/focused form fields) update automatically.
 * - Active users never lose unsaved input: activation is deferred and a sleek banner offers
 *   "Update Now" / "Later" until they finish or click to update.
 */
export function PWAUpdateManager() {
  const { locale, dir } = useI18n();
  const { workspace, loading } = useFocusApp();
  const copy = COPY[locale];

  const [pendingBuildId, setPendingBuildId] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [formDirty, setFormDirty] = useState(false);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const reloadingRef = useRef(false);
  const checkingRef = useRef(false);
  const formDirtyRef = useRef(false);
  const activeSessionRef = useRef(false);

  const activeSessionStatus = workspace?.activeSession?.status;
  const hasActiveSession =
    activeSessionStatus === 'active' || activeSessionStatus === 'paused';

  useEffect(() => {
    formDirtyRef.current = formDirty;
  }, [formDirty]);

  useEffect(() => {
    activeSessionRef.current = hasActiveSession;
  }, [hasActiveSession]);

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: import.meta.env.PROD,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        registrationRef.current = registration;
      }
    },
    onRegisterError() {
      // Non-fatal: app continues normally if SW registration is blocked
    },
  });

  // Track edits to forms so an automatic update never wipes unsaved user typing.
  useEffect(() => {
    const onInput = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      ) {
        setFormDirty(true);
      }
    };
    const onSubmitOrReset = () => {
      setFormDirty(false);
    };
    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onInput, true);
    document.addEventListener('submit', onSubmitOrReset, true);
    document.addEventListener('reset', onSubmitOrReset, true);
    return () => {
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('change', onInput, true);
      document.removeEventListener('submit', onSubmitOrReset, true);
      document.removeEventListener('reset', onSubmitOrReset, true);
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    if (reloadingRef.current) return;
    reloadingRef.current = true;
    const targetId = pendingBuildId || `sw-${Date.now()}`;
    markAppliedBuildId(targetId);

    try {
      if (needRefresh) {
        await updateServiceWorker(true);
        // Fallback if the waiting worker activates without triggering a page reload
        window.setTimeout(() => {
          window.location.reload();
        }, 1200);
        return;
      }

      const reg = registrationRef.current;
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        window.setTimeout(() => {
          window.location.reload();
        }, 1200);
        return;
      }

      if (reg) {
        await reg.update().catch(() => {});
      }
      window.location.reload();
    } catch {
      window.location.reload();
    }
  }, [needRefresh, pendingBuildId, updateServiceWorker]);

  const checkForNewVersion = useCallback(async () => {
    if (!import.meta.env.PROD || checkingRef.current || reloadingRef.current) {
      return;
    }
    checkingRef.current = true;
    try {
      // 1. Trigger browser service worker update check (downloads new SW in background)
      if (registrationRef.current) {
        await registrationRef.current.update().catch(() => {});
      }

      // 2. Compare live Render build ID against compiled bundle build ID
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as RemoteVersionInfo;
      if (
        typeof data.buildId === 'string' &&
        data.buildId.length > 0 &&
        data.buildId !== CURRENT_BUILD_ID &&
        getLastAppliedBuildId() !== data.buildId
      ) {
        setPendingBuildId(data.buildId);
      }
    } catch {
      // Offline or transient network issue — retry on next interval / online event
    } finally {
      checkingRef.current = false;
    }
  }, []);

  // Poll on launch, periodically, on focus/visibility return, and when reconnecting
  useEffect(() => {
    if (!import.meta.env.PROD) return;

    void checkForNewVersion();

    const intervalId = window.setInterval(() => {
      void checkForNewVersion();
    }, UPDATE_CHECK_INTERVAL_MS);

    const onFocusOrOnline = () => {
      void checkForNewVersion();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForNewVersion();
      }
    };

    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Reload once if a new service worker takes control while idle
    let hadController = Boolean(navigator.serviceWorker?.controller);
    const onControllerChange = () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (
        !reloadingRef.current &&
        !activeSessionRef.current &&
        !formDirtyRef.current &&
        !hasUnsavedDomActivity()
      ) {
        reloadingRef.current = true;
        window.location.reload();
      }
    };
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
    };
  }, [checkForNewVersion]);

  const hasUpdateAvailable = Boolean(needRefresh || pendingBuildId);
  const canAutoActivate =
    import.meta.env.PROD &&
    hasUpdateAvailable &&
    !loading &&
    !hasActiveSession &&
    !formDirty &&
    !hasUnsavedDomActivity() &&
    !bannerDismissed;

  // Automatically activate when user is idle so installed Windows PWAs update silently.
  useEffect(() => {
    if (!canAutoActivate) return;
    const targetId = pendingBuildId || `sw-${CURRENT_BUILD_ID}`;
    if (getLastAppliedBuildId() === targetId) return;

    const timer = window.setTimeout(() => {
      if (!hasActiveSession && !hasUnsavedDomActivity()) {
        void applyUpdate();
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [applyUpdate, canAutoActivate, hasActiveSession, pendingBuildId]);

  if (!hasUpdateAvailable || bannerDismissed || canAutoActivate) {
    return null;
  }

  return (
    <div
      dir={dir}
      role="status"
      aria-live="polite"
      className="fixed bottom-4 end-4 z-[60] w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-[#F5C518]/40 bg-[#0D0D0D]/95 p-4 text-[#FFFFFF] shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F5C518]/15 text-[#F5C518]">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#FFFFFF]">{copy.title}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-[#A3A3A3]">{copy.subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setBannerDismissed(true)}
          aria-label={copy.closeAria}
          className="rounded-lg p-1 text-[#A3A3A3] transition-colors hover:bg-white/10 hover:text-[#FFFFFF]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setBannerDismissed(true)}
          className="min-h-[36px] rounded-xl border border-white/15 px-3 py-1.5 text-xs font-semibold text-[#D4D4D4] transition-colors hover:bg-white/10"
        >
          {copy.later}
        </button>
        <button
          type="button"
          onClick={() => void applyUpdate()}
          className="btn-gold-luxury inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{copy.updateNow}</span>
        </button>
      </div>
    </div>
  );
}
