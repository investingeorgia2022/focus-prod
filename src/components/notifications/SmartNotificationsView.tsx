import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Lock,
  Mail,
  RefreshCw,
  Send,
  Settings2,
  Smartphone,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useI18n } from '../../i18n/I18nContext';
import { THREE_MODULES_COPY } from '../../i18n/threeModulesCopy';
import { smartNotificationsApi } from '../../services/threeModulesApiClient';
import type {
  SmartNotificationEventType,
  SmartNotificationsPayload,
} from '../../server/threeModulesTypes';
import { formatUtcTimestamp } from '../goals/goalFormatters';

type NotifTab = 'inbox' | 'preferences' | 'send';

function severityBadge(severity: 'info' | 'success' | 'warning' | 'critical'): string {
  switch (severity) {
    case 'critical':
      return 'border-rose-500/40 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300';
    case 'warning':
      return 'border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200';
    case 'success':
      return 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300';
    default:
      return 'border-[#F5C518]/40 bg-[#D4AF37]/10 text-[#8B6D1B] dark:text-[#FFE26A]';
  }
}

export function SmartNotificationsView() {
  const { locale } = useI18n();
  const c = THREE_MODULES_COPY[locale];
  const { workspace } = useFocusApp();
  const isPlatformOwner = workspace?.currentUser.role === 'platform:platform_admin';

  const [tab, setTab] = useState<NotifTab>('inbox');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [data, setData] = useState<SmartNotificationsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Preferences state
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [quietStart, setQuietStart] = useState('');
  const [quietEnd, setQuietEnd] = useState('');
  const [disabledTypes, setDisabledTypes] = useState<SmartNotificationEventType[]>([]);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(
    () =>
      typeof window !== 'undefined' && 'Notification' in window
        ? window.Notification.permission
        : 'unsupported'
  );

  // Send notice form
  const [sendTeamId, setSendTeamId] = useState('');
  const [sendTitle, setSendTitle] = useState('');
  const [sendMessage, setSendMessage] = useState('');
  const [sendSeverity, setSendSeverity] = useState<'info' | 'warning' | 'critical'>('info');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (isPlatformOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await smartNotificationsApi.list();
      setData(res);
      setInAppEnabled(res.preferences.inAppEnabled);
      setEmailEnabled(res.preferences.emailEnabled);
      setPushEnabled(res.preferences.pushEnabled);
      setQuietStart(res.preferences.quietHoursStart ?? '');
      setQuietEnd(res.preferences.quietHoursEnd ?? '');
      setDisabledTypes(res.preferences.disabledEventTypes);
      if (!sendTeamId && res.sendableTeams[0]?.id) {
        setSendTeamId(res.sendableTeams[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [isPlatformOwner, sendTeamId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      await smartNotificationsApi.sync();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync notifications.');
    } finally {
      setSyncing(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      await smartNotificationsApi.markRead(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark as read.');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await smartNotificationsApi.markAllRead();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark all read.');
    }
  };

  const handleEnableBrowserPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      return;
    }
    const res = await window.Notification.requestPermission();
    setPushPermission(res);
    if (res === 'granted') {
      setPushEnabled(true);
    }
  };

  const toggleDisabledEvent = (ev: SmartNotificationEventType) => {
    setDisabledTypes((prev) =>
      prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]
    );
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await smartNotificationsApi.updatePreferences({
        inAppEnabled,
        emailEnabled,
        pushEnabled,
        quietHoursStart: quietStart.trim() ? quietStart.trim() : null,
        quietHoursEnd: quietEnd.trim() ? quietEnd.trim() : null,
        disabledEventTypes: disabledTypes,
      });
      setNotice(c.common.save);
      window.setTimeout(() => setNotice(null), 4000);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences.');
    }
  };

  const handleSendNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      await smartNotificationsApi.sendNotice({
        title: sendTitle.trim(),
        message: sendMessage.trim(),
        severity: sendSeverity,
        structureId: sendTeamId || undefined,
      });
      setSendTitle('');
      setSendMessage('');
      setNotice(c.notifications.sendForm.sentNotice);
      window.setTimeout(() => setNotice(null), 4000);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send notification.');
    } finally {
      setSending(false);
    }
  };

  if (isPlatformOwner) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="luxury-card rounded-2xl border border-[#F5C518]/30 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#8B6D1B] dark:text-[#FFE26A]">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display mt-4 text-xl font-bold text-slate-950 dark:text-white">
            {c.common.privacyWallTitle}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600 dark:text-[#A3A3A3]">
            {c.common.privacyWallBody}
          </p>
        </div>
      </div>
    );
  }

  const items = (data?.notifications ?? []).filter((n) => (filter === 'unread' ? !n.isRead : true));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DED5] pb-5 dark:border-white/[0.08] sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
              {c.notifications.title}
            </h1>
            {data && data.unreadCount > 0 && (
              <span className="rounded-md bg-[#D4AF37]/20 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {data.unreadCount} {c.notifications.unreadLabel}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {c.notifications.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSync()}
            className="btn-gold-luxury inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{c.notifications.syncBtn}</span>
          </button>
          {data && data.unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E2DED5] px-3.5 text-xs font-semibold text-slate-800 hover:border-[#F5C518]/50 dark:border-white/[0.12] dark:text-white"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>{c.notifications.markAllReadBtn}</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => setTab('inbox')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold ${
            tab === 'inbox' ? 'btn-gold-luxury' : 'luxury-card text-slate-700 dark:text-white'
          }`}
        >
          <Bell className="h-3.5 w-3.5" />
          <span>{c.notifications.tabs.inbox}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('preferences')}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold ${
            tab === 'preferences'
              ? 'btn-gold-luxury'
              : 'luxury-card text-slate-700 dark:text-white'
          }`}
        >
          <Settings2 className="h-3.5 w-3.5" />
          <span>{c.notifications.tabs.preferences}</span>
        </button>
        {data?.canSendTeamNotice && (
          <button
            type="button"
            onClick={() => setTab('send')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold ${
              tab === 'send' ? 'btn-gold-luxury' : 'luxury-card text-slate-700 dark:text-white'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            <span>{c.notifications.tabs.send}</span>
          </button>
        )}
      </div>

      {/* INBOX */}
      {tab === 'inbox' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                filter === 'all'
                  ? 'bg-[#D4AF37]/20 text-[#8B6D1B] dark:text-[#FFE26A]'
                  : 'text-slate-600 dark:text-[#A3A3A3]'
              }`}
            >
              {c.notifications.filterAll} ({data?.notifications.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                filter === 'unread'
                  ? 'bg-[#D4AF37]/20 text-[#8B6D1B] dark:text-[#FFE26A]'
                  : 'text-slate-600 dark:text-[#A3A3A3]'
              }`}
            >
              {c.notifications.filterUnread} ({data?.unreadCount ?? 0})
            </button>
          </div>

          {loading && !data ? (
            <div className="luxury-card rounded-2xl p-10 text-center text-sm text-slate-500">
              {c.common.loading}
            </div>
          ) : items.length === 0 ? (
            <div className="luxury-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
              {c.notifications.empty}
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((n) => (
                <article
                  key={n.id}
                  className={`luxury-card flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center ${
                    n.isRead
                      ? 'border-[#E2DED5] opacity-80 dark:border-white/[0.06]'
                      : 'border-[#F5C518]/45 dark:border-[#F5C518]/35'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold ${severityBadge(
                          n.severity
                        )}`}
                      >
                        {c.notifications.categories[n.category]}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                        {n.essential
                          ? c.notifications.essentialBadge
                          : c.notifications.optionalBadge}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                        {formatUtcTimestamp(n.createdAt)}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">{n.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-[#D4D4D4]">{n.message}</p>
                    {n.senderName && (
                      <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        — {n.senderName}
                      </p>
                    )}
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.id)}
                      className="shrink-0 rounded-xl border border-[#F5C518]/40 px-3 py-1.5 text-xs font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/10 dark:text-[#FFE26A]"
                    >
                      {c.notifications.markReadBtn}
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PREFERENCES */}
      {tab === 'preferences' && data && (
        <form onSubmit={handleSavePrefs} className="space-y-5">
          <div className="luxury-card space-y-4 rounded-2xl p-6">
            <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {c.notifications.channelsTitle}
            </h2>
            <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-800 dark:text-white">
              <input
                type="checkbox"
                checked={inAppEnabled}
                onChange={(e) => setInAppEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              <Bell className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" />
              <span>{c.notifications.inAppLabel}</span>
            </label>
            <div className="space-y-1">
              <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-800 dark:text-white">
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
                <Mail className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" />
                <span>{c.notifications.emailLabel}</span>
              </label>
              {!data.emailProviderConfigured && (
                <p className="ps-7 text-[11px] text-amber-700 dark:text-amber-300">
                  {c.notifications.emailUnconfiguredNote}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-800 dark:text-white">
                <input
                  type="checkbox"
                  checked={pushEnabled}
                  onChange={(e) => setPushEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
                <Smartphone className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" />
                <span>{c.notifications.pushLabel}</span>
              </label>
              {pushPermission === 'granted' ? (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {c.notifications.pushGrantedLabel}
                </span>
              ) : pushPermission === 'denied' ? (
                <span className="text-xs text-rose-600 dark:text-rose-400">
                  {c.notifications.pushDeniedLabel}
                </span>
              ) : pushPermission === 'unsupported' ? (
                <span className="text-xs text-slate-500">
                  {c.notifications.pushUnsupportedLabel}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleEnableBrowserPush()}
                  className="rounded-lg border border-[#F5C518]/45 px-3 py-1.5 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]"
                >
                  {c.notifications.pushSupportedBtn}
                </button>
              )}
            </div>
          </div>

          <div className="luxury-card space-y-3 rounded-2xl p-6">
            <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {c.notifications.quietHoursTitle}
            </h2>
            <div className="grid max-w-sm grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {c.notifications.quietStart}
                <input
                  type="time"
                  value={quietStart}
                  onChange={(e) => setQuietStart(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 font-mono text-sm dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                {c.notifications.quietEnd}
                <input
                  type="time"
                  value={quietEnd}
                  onChange={(e) => setQuietEnd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 font-mono text-sm dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
                />
              </label>
            </div>
          </div>

          <div className="luxury-card space-y-3 rounded-2xl p-6">
            <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
              {c.notifications.eventPrefsTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
              {c.notifications.eventPrefsHint}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {data.availableEventTypes.map((ev) => {
                const enabled = ev.essential || !disabledTypes.includes(ev.eventType);
                return (
                  <label
                    key={ev.eventType}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-xs ${
                      ev.essential
                        ? 'border-[#E2DED5] bg-[#FAF9F6] opacity-80 dark:border-white/[0.08] dark:bg-white/[0.02]'
                        : 'cursor-pointer border-[#E2DED5] dark:border-white/[0.1]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={enabled}
                        disabled={ev.essential}
                        onChange={() => toggleDisabledEvent(ev.eventType)}
                        className="h-4 w-4 accent-[#D4AF37]"
                      />
                      <span className="font-medium text-slate-900 dark:text-white">
                        {c.notifications.eventLabels[ev.eventType]}
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                      {ev.essential
                        ? c.notifications.essentialBadge
                        : c.notifications.optionalBadge}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <button type="submit" className="btn-gold-luxury rounded-xl px-6 py-2.5 text-xs">
            {c.common.save}
          </button>
        </form>
      )}

      {/* SEND MANAGER NOTICE */}
      {tab === 'send' && data?.canSendTeamNotice && (
        <form onSubmit={handleSendNotice} className="luxury-card max-w-2xl space-y-4 rounded-2xl p-6">
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
            {c.notifications.sendForm.title}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
              {c.notifications.sendForm.targetTeam}
              <select
                required
                value={sendTeamId}
                onChange={(e) => setSendTeamId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 text-sm dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
              >
                {data.sendableTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
              {c.notifications.sendForm.severity}
              <select
                value={sendSeverity}
                onChange={(e) => setSendSeverity(e.target.value as 'info' | 'warning' | 'critical')}
                className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 text-sm dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
              >
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
            {c.notifications.sendForm.subject}
            <input
              type="text"
              required
              value={sendTitle}
              onChange={(e) => setSendTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 text-sm dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
            {c.notifications.sendForm.message}
            <textarea
              required
              rows={3}
              value={sendMessage}
              onChange={(e) => setSendMessage(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3 py-2 text-sm dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white"
            />
          </label>
          <button
            type="submit"
            disabled={sending}
            className="btn-gold-luxury inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{c.notifications.sendForm.sendBtn}</span>
          </button>
        </form>
      )}
    </div>
  );
}
