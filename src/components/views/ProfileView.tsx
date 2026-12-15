import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bell,
  Building2,
  CheckCircle2,
  Coins,
  Copy,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  Moon,
  QrCode,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Sun,
  UserCheck,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useTheme } from '../../context/ThemeContext';
import { usePushPermission } from '../../hooks/usePWA';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  formatLocaleDateTime,
  localizeOrganization,
  localizeStatus,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import { LanguageSwitcher } from '../../platform/components/LanguageSwitcher';
import type { SupportedCurrency } from '../../server/types';
import type { PlatformSection } from '../../types/navigation';
import { PWAInstallButton } from '../pwa/PWAControls';

export function ProfileView({
  onNavigate,
}: {
  onNavigate: (section: PlatformSection) => void;
}) {
  const { t, locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const { isDark, setTheme } = useTheme();
  const { permission, requestPermission } = usePushPermission();
  const {
    workspace,
    publicBootstrap,
    busy,
    error,
    notice,
    effectiveCurrency,
    setCurrencyOverride,
    updatePreferences,
    openAuthModal,
    signOut,
    signOutAllDevices,
    beginMfaSetup,
    confirmMfaSetup,
    disableMfa,
    requestEmailVerification,
    verifyEmailToken,
  } = useFocusApp();

  const user = workspace?.currentUser;
  const org = workspace?.organization;

  const [dailyInput, setDailyInput] = useState(
    String(user?.preferences.dailyGoalMinutes ?? 60)
  );
  const [weeklyInput, setWeeklyInput] = useState(
    String(user?.preferences.weeklyGoalMinutes ?? 300)
  );
  const [savedFlag, setSavedFlag] = useState(false);

  // Account Security state: MFA (TOTP + local QR) & Email Verification
  const [mfaSetupData, setMfaSetupData] = useState<{
    secret: string;
    otpauthUri: string;
    issuer: string;
    qrDataUrl: string;
  } | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = useState('');
  const [mfaBackupCodes, setMfaBackupCodes] = useState<string[] | null>(null);
  const [mfaDisableOpen, setMfaDisableOpen] = useState(false);
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [copiedSecurityItem, setCopiedSecurityItem] = useState<'secret' | 'backup' | null>(null);

  const [emailVerifyFeedback, setEmailVerifyFeedback] = useState<string | null>(null);
  const [emailVerifyToken, setEmailVerifyToken] = useState('');
  const [securityLocalNotice, setSecurityLocalNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setDailyInput(String(user.preferences.dailyGoalMinutes));
    setWeeklyInput(String(user.preferences.weeklyGoalMinutes));
  }, [user]);

  if (!user || !org) return null;

  const localizedOrg = localizeOrganization(org, locale);

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await updatePreferences({
      dailyGoalMinutes: Number(dailyInput),
      weeklyGoalMinutes: Number(weeklyInput),
    });
    if (ok) {
      setSavedFlag(true);
      window.setTimeout(() => setSavedFlag(false), 3000);
    }
  };

  const handleStartMfaSetup = async () => {
    setSecurityLocalNotice(null);
    setMfaBackupCodes(null);
    const setup = await beginMfaSetup();
    if (!setup) return;
    // Generate QR strictly locally in browser so the TOTP secret never leaves this device
    const qrDataUrl = await QRCode.toDataURL(setup.otpauthUri, {
      width: 220,
      margin: 2,
      color: { dark: '#0A0A0A', light: '#FFFFFF' },
    });
    setMfaSetupData({ ...setup, qrDataUrl });
    setMfaConfirmCode('');
  };

  const handleConfirmMfaSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await confirmMfaSetup(mfaConfirmCode.trim());
    if (!res) return;
    setMfaBackupCodes(res.backupCodes);
    setMfaSetupData(null);
    setMfaConfirmCode('');
    setSecurityLocalNotice(
      locale === 'he'
        ? 'אימות דו-שלבי הופעל בהצלחה. יש לשמור את 8 קודי הגיבוי במקום בטוח.'
        : locale === 'ka'
        ? 'ორფაქტორიანი დაცვა გააქტიურდა. შეინახეთ 8 სარეზერვო კოდი უსაფრთხო ადგილას.'
        : 'Two-factor authentication is now enabled. Store your 8 single-use backup codes safely.'
    );
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await disableMfa(mfaDisablePassword, mfaDisableCode.trim());
    if (!ok) return;
    setMfaDisableOpen(false);
    setMfaDisablePassword('');
    setMfaDisableCode('');
    setMfaBackupCodes(null);
    setSecurityLocalNotice(
      locale === 'he'
        ? 'אימות דו-שלבי הושבת עבור חשבון זה.'
        : locale === 'ka'
        ? 'ორფაქტორიანი დაცვა გამორთულია.'
        : 'Two-factor authentication has been disabled for your account.'
    );
  };

  const handleRequestEmailVerification = async () => {
    setEmailVerifyFeedback(null);
    const res = await requestEmailVerification();
    if (!res) return;
    if (res.emailDelivery.delivered) {
      setEmailVerifyFeedback(
        locale === 'he'
          ? 'דוא״ל אימות נשלח לכתובתך. יש להזין את קוד האימות למטה.'
          : locale === 'ka'
          ? 'დადასტურების წერილი გაიგზავნა. შეიყვანეთ კოდი ქვემოთ.'
          : 'Verification email sent. Check your inbox and paste the verification code below.'
      );
    } else if (res.emailDelivery.status === 'not_configured') {
      setEmailVerifyFeedback(
        locale === 'he'
          ? 'בקשת האימות נרשמה, אך ספק דוא״ל יוצא עדיין לא הוגדר בשרת.'
          : locale === 'ka'
          ? 'მოთხოვნა შეიქმნა, თუმცა ელფოსტის პროვაიდერი სერვერზე ჯერ არ არის კონფიგურირებული.'
          : 'Verification token generated, but outbound email delivery is not configured on this server yet.'
      );
    } else {
      setEmailVerifyFeedback(
        locale === 'he'
          ? 'שליחת הודעת האימות נכשלה. יש לנסות שוב מאוחר יותר.'
          : locale === 'ka'
          ? 'დადასტურების წერილის გაგზავნა ვერ მოხერხდა. სცადეთ მოგვიანებით.'
          : 'Could not deliver the verification email right now. Please try again later.'
      );
    }
  };

  const handleSubmitEmailVerifyToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await verifyEmailToken(emailVerifyToken.trim());
    if (!res) return;
    setEmailVerifyToken('');
    setEmailVerifyFeedback(
      locale === 'he'
        ? 'כתובת הדוא״ל שלך אומתה בהצלחה.'
        : locale === 'ka'
        ? 'თქვენი ელფოსტა წარმატებით დადასტურდა.'
        : 'Your email address has been verified.'
    );
  };

  const copyText = (text: string, which: 'secret' | 'backup') => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedSecurityItem(which);
      window.setTimeout(() => setCopiedSecurityItem(null), 2500);
    });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DED5] pb-5 dark:border-white/[0.08] sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
            {t.ui.profilePage.heading}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {t.ui.profilePage.subheading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {publicBootstrap?.demoAuthEnabled && (
            <button
              type="button"
              onClick={() => openAuthModal('roles')}
              className="luxury-card inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-4 text-xs font-semibold text-slate-800 hover:border-[#F5C518]/50 dark:text-[#FFFFFF]"
            >
              <UserCheck className="h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <span className="whitespace-nowrap">{t.ui.profilePage.switchPersonaButton}</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void signOutAllDevices()}
            className="luxury-card inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-4 text-xs font-semibold text-slate-800 hover:border-[#F5C518]/50 disabled:opacity-60 dark:text-[#FFE26A]"
          >
            <ShieldOff className="h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
            <span className="whitespace-nowrap">
              {locale === 'he'
                ? 'התנתקות מכל המכשירים'
                : locale === 'ka'
                ? 'ყველა მოწყობილობიდან გასვლა'
                : 'Sign Out All Devices'}
            </span>
          </button>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">{ext.nav.signOut}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-[#F5C518]/35 bg-[#F5C518]/10 px-4 py-3 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
          {notice}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Account & Focus Goals */}
        <div className="space-y-6 lg:col-span-7">
          <section className="luxury-card-gold rounded-2xl p-6">
            <div className="flex items-center gap-3.5 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
              <div
                aria-hidden="true"
                className="orb-gold-luxury flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold"
              >
                {user.displayName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0] ?? '')
                  .join('')
                  .toUpperCase()}
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {t.ui.profilePage.detailsTitle}
                </h2>
                <p dir="ltr" className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {user.email}
                </p>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <div className="border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
                <dt className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {t.ui.profilePage.displayNameLabel}
                </dt>
                <dd className="mt-1 font-semibold text-slate-950 dark:text-[#FFFFFF]">
                  {user.displayName}
                </dd>
              </div>
              <div className="border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
                <dt className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {t.ui.profilePage.orgLabel}
                </dt>
                <dd className="mt-1 flex items-center gap-1.5 font-semibold text-slate-950 dark:text-[#FFFFFF]">
                  <Building2 className="h-3.5 w-3.5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                  <span>{localizedOrg.name}</span>
                </dd>
              </div>
              <div className="border-b border-[#E2DED5] pb-3 sm:border-b-0 sm:pb-0 dark:border-white/[0.08]">
                <dt className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {t.ui.profilePage.roleLabel}
                </dt>
                <dd className="mt-1 font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                  {ext.roles[user.role] ?? user.role}
                </dd>
              </div>
              {user.identificationCode ? (
                <div>
                  <dt className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                    {locale === 'he'
                      ? 'קוד זיהוי בעלים'
                      : locale === 'ka'
                      ? 'მფლობელის საიდენტიფიკაციო კოდი'
                      : 'Owner Identification Code'}
                  </dt>
                  <dd dir="ltr" className="mt-1 font-mono font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                    {user.identificationCode}
                  </dd>
                </div>
              ) : (
                <div>
                  <dt className="text-xs text-slate-500 dark:text-[#A3A3A3]">FocusCoins</dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    <Coins className="h-4 w-4" aria-hidden="true" />
                    {user.coinsBalance.toLocaleString()}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <form
            onSubmit={handleSaveGoals}
            className="luxury-card rounded-2xl p-6"
          >
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
              {t.ui.profilePage.goalsTitle}
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {t.ui.profilePage.dailyGoalInput}
                </label>
                <input
                  type="number"
                  min={10}
                  max={360}
                  value={dailyInput}
                  onChange={(e) => setDailyInput(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm font-bold tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {t.ui.profilePage.weeklyGoalInput}
                </label>
                <input
                  type="number"
                  min={30}
                  max={2000}
                  value={weeklyInput}
                  onChange={(e) => setWeeklyInput(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm font-bold tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              {savedFlag ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t.ui.profilePage.goalsSavedMessage}</span>
                </span>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={busy}
                className="btn-gold-luxury min-h-[42px] rounded-xl px-5 text-xs disabled:opacity-60"
              >
                {t.ui.profilePage.saveGoalsCta}
              </button>
            </div>
          </form>

          {/* Account Security: Two-Factor Authentication (TOTP MFA) & Email Verification */}
          <section className="luxury-card rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {locale === 'he'
                    ? 'אבטחת חשבון ואימות דו-שלבי'
                    : locale === 'ka'
                    ? 'ანგარიშის უსაფრთხოება და 2FA'
                    : 'Account Security & Two-Factor Auth'}
                </h2>
              </div>
              <span
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  user.mfaEnabled
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-[#F5C518]/15 text-[#8B6D1B] dark:text-[#FFE26A]'
                }`}
              >
                {user.mfaEnabled
                  ? locale === 'he'
                    ? '2FA פעיל'
                    : locale === 'ka'
                    ? '2FA ჩართულია'
                    : '2FA Active'
                  : locale === 'he'
                  ? '2FA לא פעיל'
                  : locale === 'ka'
                  ? '2FA გამორთულია'
                  : '2FA Off'}
              </span>
            </div>

            {securityLocalNotice && (
              <div className="rounded-xl border border-[#F5C518]/35 bg-[#F5C518]/10 px-3.5 py-2.5 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                {securityLocalNotice}
              </div>
            )}

            {/* Email Verification Block */}
            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-4 dark:border-white/[0.08] dark:bg-[#0A0A0A]/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MailCheck className="h-4 w-4 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {locale === 'he'
                        ? 'אימות כתובת דוא״ל'
                        : locale === 'ka'
                        ? 'ელფოსტის ვერიფიკაცია'
                        : 'Email Verification'}
                    </p>
                    <p dir="ltr" className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      {user.email}
                    </p>
                  </div>
                </div>
                {user.emailVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {locale === 'he' ? 'מאומת' : locale === 'ka' ? 'დადასტურებულია' : 'Verified'}
                    </span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRequestEmailVerification()}
                    className="btn-gold-luxury min-h-[36px] rounded-xl px-3.5 text-xs disabled:opacity-60"
                  >
                    {locale === 'he'
                      ? 'שליחת קוד אימות'
                      : locale === 'ka'
                      ? 'კოდის გაგზავნა'
                      : 'Send Verification Email'}
                  </button>
                )}
              </div>

              {emailVerifyFeedback && (
                <p className="mt-2.5 text-xs font-medium text-[#8B6D1B] dark:text-[#FFE26A]">
                  {emailVerifyFeedback}
                </p>
              )}

              {!user.emailVerified && (
                <form onSubmit={handleSubmitEmailVerifyToken} className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    dir="ltr"
                    value={emailVerifyToken}
                    onChange={(e) => setEmailVerifyToken(e.target.value)}
                    placeholder={
                      locale === 'he'
                        ? 'הדבקת קוד אימות מהדוא״ל'
                        : locale === 'ka'
                        ? 'ჩასვით დადასტურების კოდი'
                        : 'Paste verification code from email'
                    }
                    className="min-h-[38px] flex-1 rounded-xl border border-[#E2DED5] bg-white px-3 font-mono text-xs text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#111111] dark:text-[#FFFFFF]"
                  />
                  <button
                    type="submit"
                    disabled={busy || emailVerifyToken.trim().length < 12}
                    className="min-h-[38px] rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-4 text-xs font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/20 disabled:opacity-50 dark:text-[#FFE26A]"
                  >
                    {locale === 'he' ? 'אימות' : locale === 'ka' ? 'დადასტურება' : 'Verify'}
                  </button>
                </form>
              )}
            </div>

            {/* TOTP MFA Block */}
            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-4 dark:border-white/[0.08] dark:bg-[#0A0A0A]/60 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {locale === 'he'
                        ? 'אפליקציית אימות (TOTP 2FA)'
                        : locale === 'ka'
                        ? 'აუთენტიფიკატორის აპი (TOTP 2FA)'
                        : 'Authenticator App (TOTP 2FA)'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      {locale === 'he'
                        ? 'הגנה על החשבון באמצעות Google Authenticator, 1Password או Authy.'
                        : locale === 'ka'
                        ? 'დაიცავით ანგარიში Google Authenticator, 1Password ან Authy-ით.'
                        : 'Protect your sign-in with Google Authenticator, 1Password, or Authy.'}
                    </p>
                  </div>
                </div>

                {!user.mfaEnabled && !mfaSetupData && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStartMfaSetup()}
                    className="btn-gold-luxury min-h-[38px] rounded-xl px-4 text-xs disabled:opacity-60"
                  >
                    {locale === 'he'
                      ? 'הפעלת 2FA'
                      : locale === 'ka'
                      ? '2FA-ს ჩართვა'
                      : 'Enable 2FA'}
                  </button>
                )}

                {user.mfaEnabled && (
                  <button
                    type="button"
                    onClick={() => setMfaDisableOpen((v) => !v)}
                    className="min-h-[36px] rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    {mfaDisableOpen
                      ? locale === 'he'
                        ? 'ביטול'
                        : locale === 'ka'
                        ? 'გაუქმება'
                        : 'Cancel'
                      : locale === 'he'
                      ? 'השבתת 2FA'
                      : locale === 'ka'
                      ? '2FA-ს გამორთვა'
                      : 'Disable 2FA'}
                  </button>
                )}
              </div>

              {/* Active MFA QR Setup Wizard */}
              {mfaSetupData && (
                <div className="luxury-card-gold space-y-4 rounded-xl p-4">
                  <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                    <div className="shrink-0 rounded-xl bg-white p-2.5 shadow-sm">
                      <img
                        src={mfaSetupData.qrDataUrl}
                        alt={
                          locale === 'he'
                            ? 'קוד QR לאפליקציית האימות'
                            : locale === 'ka'
                            ? 'აუთენტიფიკატორის QR კოდი'
                            : 'Authenticator QR Code'
                        }
                        className="h-40 w-40"
                      />
                    </div>
                    <div className="flex-1 space-y-3 text-xs">
                      <p className="font-semibold text-slate-950 dark:text-[#FFFFFF]">
                        {locale === 'he'
                          ? '1. יש לסרוק את קוד ה-QR באפליקציית האימות או להזין את המפתח ידנית:'
                          : locale === 'ka'
                          ? '1. დაასკანირეთ QR კოდი აუთენტიფიკატორში ან შეიყვანეთ გასაღები ხელით:'
                          : '1. Scan this QR code in your authenticator app or enter the manual key:'}
                      </p>
                      <div className="flex items-center gap-2">
                        <code
                          dir="ltr"
                          className="flex-1 break-all rounded-lg border border-[#D4AF37]/30 bg-white/80 px-2.5 py-2 font-mono text-[11px] font-bold text-slate-900 dark:bg-[#0A0A0A] dark:text-[#FFE26A]"
                        >
                          {mfaSetupData.secret}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(mfaSetupData.secret, 'secret')}
                          className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#D4AF37]/40 px-2.5 text-[11px] font-semibold text-[#8B6D1B] dark:text-[#FFE26A]"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {copiedSecurityItem === 'secret'
                              ? locale === 'he'
                                ? 'הועתק'
                                : locale === 'ka'
                                ? 'დაკოპირდა'
                                : 'Copied'
                              : locale === 'he'
                              ? 'העתקה'
                              : locale === 'ka'
                              ? 'კოპირება'
                              : 'Copy'}
                          </span>
                        </button>
                      </div>

                      <form onSubmit={handleConfirmMfaSetup} className="space-y-2.5 pt-1">
                        <label className="block font-semibold text-slate-800 dark:text-[#E8D59A]">
                          {locale === 'he'
                            ? '2. יש להזין קוד בן 6 ספרות לאישור:'
                            : locale === 'ka'
                            ? '2. შეიყვანეთ 6-ნიშნა კოდი დასადასტურებლად:'
                            : '2. Enter the 6-digit verification code to confirm:'}
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            dir="ltr"
                            required
                            inputMode="numeric"
                            pattern="[0-9]{6}"
                            maxLength={6}
                            value={mfaConfirmCode}
                            onChange={(e) => setMfaConfirmCode(e.target.value.replace(/\D/g, ''))}
                            placeholder="123456"
                            className="min-h-[40px] w-36 rounded-xl border border-[#D4AF37]/45 bg-white px-3 font-mono text-sm tracking-widest text-slate-950 outline-none focus:border-[#D4AF37] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                          />
                          <button
                            type="submit"
                            disabled={busy || mfaConfirmCode.length !== 6}
                            className="btn-gold-luxury min-h-[40px] rounded-xl px-4 text-xs disabled:opacity-60"
                          >
                            {locale === 'he'
                              ? 'אימות והפעלה'
                              : locale === 'ka'
                              ? 'დადასტურება და ჩართვა'
                              : 'Verify & Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setMfaSetupData(null)}
                            className="min-h-[40px] rounded-xl border border-[#E2DED5] px-3 text-xs font-semibold text-slate-600 dark:border-white/[0.1] dark:text-[#A3A3A3]"
                          >
                            {locale === 'he' ? 'ביטול' : locale === 'ka' ? 'გაუქმება' : 'Cancel'}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                </div>
              )}

              {/* One-Time Backup Recovery Codes (shown once immediately after enrollment) */}
              {mfaBackupCodes && mfaBackupCodes.length > 0 && (
                <div className="luxury-card-gold space-y-3 rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-950 dark:text-[#FFE26A]">
                      <KeyRound className="h-4 w-4 text-[#8B6D1B] dark:text-[#F5C518]" aria-hidden="true" />
                      <span>
                        {locale === 'he'
                          ? 'קודי גיבוי חד-פעמיים (יש לשמור כעת — לא יוצגו שוב)'
                          : locale === 'ka'
                          ? 'ერთჯერადი სარეზერვო კოდები (შეინახეთ ახლავე)'
                          : 'Single-Use Backup Recovery Codes (Save Now — Shown Once)'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(mfaBackupCodes.join('\n'), 'backup')}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#D4AF37]/45 px-2.5 text-[11px] font-semibold text-[#8B6D1B] dark:text-[#FFE26A]"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {copiedSecurityItem === 'backup'
                          ? locale === 'he'
                            ? 'הועתקו!'
                            : locale === 'ka'
                            ? 'დაკოპირდა!'
                            : 'Copied!'
                          : locale === 'he'
                          ? 'העתקת הכול'
                          : locale === 'ka'
                          ? 'ყველას კოპირება'
                          : 'Copy All'}
                      </span>
                    </button>
                  </div>
                  <div dir="ltr" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {mfaBackupCodes.map((code) => (
                      <div
                        key={code}
                        className="rounded-lg border border-[#D4AF37]/30 bg-white/80 px-2.5 py-1.5 text-center font-mono text-xs font-bold text-slate-900 dark:bg-[#0A0A0A] dark:text-[#FFE26A]"
                      >
                        {code}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Disable MFA Verification Form */}
              {user.mfaEnabled && mfaDisableOpen && (
                <form
                  onSubmit={handleDisableMfa}
                  className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900/50 dark:bg-rose-950/25"
                >
                  <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                    {locale === 'he'
                      ? 'להשבתת 2FA, יש להזין את הסיסמה הנוכחית וקוד מאפליקציית האימות או קוד גיבוי.'
                      : locale === 'ka'
                      ? '2FA-ს გამოსართავად შეიყვანეთ მიმდინარე პაროლი და 2FA/სარეზერვო კოდი.'
                      : 'Enter your current password and a valid authenticator or backup code to disable 2FA.'}
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <input
                      type="password"
                      required
                      autoComplete="current-password"
                      value={mfaDisablePassword}
                      onChange={(e) => setMfaDisablePassword(e.target.value)}
                      placeholder={ext.auth.passwordLabel}
                      className="min-h-[40px] rounded-xl border border-rose-200 bg-white px-3 text-xs text-slate-950 outline-none focus:border-rose-400 dark:border-rose-900/60 dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      required
                      value={mfaDisableCode}
                      onChange={(e) => setMfaDisableCode(e.target.value)}
                      placeholder={
                        locale === 'he'
                          ? 'קוד 6 ספרות או קוד גיבוי'
                          : locale === 'ka'
                          ? '6-ნიშნა ან სარეზერვო კოდი'
                          : '6-digit or backup code'
                      }
                      className="min-h-[40px] rounded-xl border border-rose-200 bg-white px-3 font-mono text-xs text-slate-950 outline-none focus:border-rose-400 dark:border-rose-900/60 dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy || !mfaDisablePassword || !mfaDisableCode.trim()}
                      className="min-h-[38px] rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      {locale === 'he'
                        ? 'אישור השבתת 2FA'
                        : locale === 'ka'
                        ? '2FA-ს გამორთვის დადასტურება'
                        : 'Confirm Disable 2FA'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </section>

          {/* Self-only Session History */}
          <section className="luxury-card rounded-2xl p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {t.ui.profilePage.historyTitle}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
              >
                {locale === 'he' ? 'צפייה בכל הפעילות' : locale === 'ka' ? 'სრული აქტივობა' : 'View all activity'}
              </button>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
              <Lock className="h-3.5 w-3.5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <span>{t.ui.profilePage.historyPrivacyNote}</span>
            </p>
            {workspace.mySessions.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {t.ui.profilePage.historyEmpty}
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {workspace.mySessions.slice(0, 6).map((s) => (
                  <li key={s.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-semibold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                        {Math.floor(s.elapsedFocusedSeconds / 60)}
                        {ext.profile.minuteShort} · {localizeStatus(s.status, locale)}
                      </p>
                      <p className="font-mono text-slate-500 dark:text-[#A3A3A3]">
                        {formatLocaleDateTime(s.startedAt, locale)}
                      </p>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      +{s.coinsAwarded} {ext.profile.coinsUnit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Appearance, Internationalization, Currency, Notifications & PWA */}
        <div className="space-y-6 lg:col-span-5">
          <section className="luxury-card rounded-2xl p-6">
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.profile.appearanceHeading}
            </h2>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-xs font-semibold ${
                  !isDark
                    ? 'btn-gold-luxury'
                    : 'border border-[#E2DED5] text-slate-700 dark:border-white/[0.1] dark:text-[#A3A3A3]'
                }`}
              >
                <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{ext.nav.lightMode}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-xs font-semibold ${
                  isDark
                    ? 'btn-gold-luxury'
                    : 'border border-[#E2DED5] text-slate-700 dark:border-white/[0.1] dark:text-[#A3A3A3]'
                }`}
              >
                <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{ext.nav.darkMode}</span>
              </button>
            </div>

            <div className="mt-5">
              <LanguageSwitcher variant="expanded" />
            </div>

            <div className="mt-5">
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
                <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {ext.profile.displayCurrencyLabel} ({org.timezone})
                </span>
              </label>
              <select
                value={effectiveCurrency}
                onChange={(e) => setCurrencyOverride(e.target.value as SupportedCurrency)}
                className="min-h-[44px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              >
                <option value="USD">{ext.profile.currencies.USD}</option>
                <option value="ILS">{ext.profile.currencies.ILS}</option>
                <option value="EUR">{ext.profile.currencies.EUR}</option>
                <option value="GBP">{ext.profile.currencies.GBP}</option>
                <option value="GEL">{ext.profile.currencies.GEL}</option>
              </select>
            </div>
          </section>

          <section className="luxury-card rounded-2xl p-6">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {t.ui.profilePage.notificationsTitle}
              </h2>
            </div>

            <div className="mt-4 divide-y divide-[#E2DED5] border-t border-[#E2DED5] text-xs dark:divide-white/[0.08] dark:border-white/[0.08]">
              {(
                [
                  { key: 'gentleBreakReminder', label: t.ui.profilePage.breakReminderToggle },
                  { key: 'dailyGoalCelebration', label: t.ui.profilePage.celebrationToggle },
                  { key: 'weeklyDigestSummary', label: t.ui.profilePage.weeklyDigestToggle },
                  { key: 'calmVisualDefault', label: t.ui.profilePage.calmDefaultToggle },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center justify-between gap-3 py-3"
                >
                  <span className="font-medium text-slate-800 dark:text-[#FFFFFF]">
                    {item.label}
                  </span>
                  <input
                    type="checkbox"
                    checked={user.preferences[item.key]}
                    onChange={(e) =>
                      void updatePreferences({ [item.key]: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                </label>
              ))}
            </div>

            <div className="mt-4 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => void requestPermission()}
                className="min-h-[42px] w-full rounded-xl border border-[#F5C518]/35 bg-[#F5C518]/10 px-4 text-xs font-semibold text-[#8B6D1B] hover:bg-[#F5C518]/15 dark:text-[#FFE26A]"
              >
                {permission === 'granted'
                  ? ext.pwa.notificationsEnabled
                  : permission === 'denied'
                  ? ext.pwa.notificationsBlocked
                  : ext.pwa.notificationsEnable}
              </button>
            </div>
          </section>

          <section className="luxury-card rounded-2xl p-6">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {ext.pwa.nativeRoadmapTitle}
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
              {ext.pwa.nativeRoadmapBody}
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => onNavigate('rewards')}
                className="min-h-[44px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#FFFFFF] dark:hover:bg-white/[0.06]"
              >
                {ext.nav.store}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
