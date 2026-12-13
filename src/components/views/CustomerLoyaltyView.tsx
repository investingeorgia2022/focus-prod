import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  Coins,
  Crown,
  Package,
  ShoppingBag,
  Sparkles,
  Tag,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  formatLocaleDate,
  localizeLoyaltyTier,
  localizeOrganization,
  localizeRedemption,
  localizeRewardItem,
  localizeStatus,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import type { PlatformSection } from '../../types/navigation';
import { AnimatedNumber } from '../focus-ui/AnimatedNumber';

function LoyaltyOfferImage({
  src,
  alt,
  category,
}: {
  src: string;
  alt: string;
  category: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#D4AF37]/15 via-[#A88932]/10 to-[#E2DED5]/50 text-[#8B6D1B] dark:from-[#1A1609] dark:via-[#111111] dark:to-[#0A0A0A] dark:text-[#FFE26A]">
        <Package className="h-7 w-7 opacity-80" aria-hidden="true" />
        <span className="mt-1.5 px-2 text-center text-[11px] font-semibold">{category}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
    />
  );
}

export function CustomerLoyaltyView({
  onNavigate,
  embedded = false,
}: {
  onNavigate: (section: PlatformSection) => void;
  embedded?: boolean;
}) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const { workspace, busy, notice, customerLoyaltyCheckin } = useFocusApp();

  if (!workspace) return null;

  const user = workspace.currentUser;
  const org = workspace.organization;
  const orgLocalized = localizeOrganization(org, locale);
  const tier = user.loyaltyTier ?? 'Gold';
  const nextThreshold = tier === 'Silver' ? 500 : tier === 'Gold' ? 1200 : 2000;
  const tierPct = Math.min(100, Math.round((user.lifetimeCoinsEarned / nextThreshold) * 100));

  const workItems = workspace.storeItems.filter((i) => i.active);
  const myRedemptions = workspace.myRedemptions ?? [];

  const tierList = [
    {
      name: `${localizeLoyaltyTier('Silver', locale)} (0+)`,
      perk: ext.loyalty.silverPerks,
    },
    {
      name: `${localizeLoyaltyTier('Gold', locale)} (500+)`,
      perk: ext.loyalty.goldPerks,
    },
    {
      name: `${localizeLoyaltyTier('Platinum', locale)} (1200+)`,
      perk: ext.loyalty.platinumPerks,
    },
  ];

  return (
    <div className={embedded ? 'space-y-6' : 'mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8'}>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
            FOCUS Rewards · {orgLocalized.name}
          </p>
          <h1 className="font-display mt-1.5 text-3xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
            {ext.loyalty.heading}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-[#A3A3A3]">
            {ext.loyalty.subheading}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('rewards')}
          className="btn-gold-luxury inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-5 py-2.5 text-xs"
        >
          <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{ext.nav.store}</span>
        </button>
      </div>

      {notice && (
        <div className="mt-5 rounded-xl border border-[#F5C518]/35 bg-[#F5C518]/10 px-4 py-3 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
          {notice}
        </div>
      )}

      {/* Digital Loyalty Membership Card */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="luxury-gold-glass relative overflow-hidden rounded-2xl p-7 lg:col-span-7"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -end-16 -top-16 h-56 w-56 rounded-full border border-[#090909]/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-20 -end-6 h-48 w-48 rounded-full border border-[#090909]/10"
          />

          <div className="relative flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-[#090909]/75">
                {ext.loyalty.cardLabel} · {ext.loyalty.clubBrandTitle}
              </p>
              <h2 className="font-display mt-1 text-2xl font-bold text-[#050505]">{user.displayName}</h2>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#090909] px-3 py-1.5 text-xs font-bold text-[#FFE26A]">
              <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{localizeLoyaltyTier(tier, locale)}</span>
            </span>
          </div>

          <div className="relative mt-8 flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-xs font-semibold text-[#090909]/75">{ext.loyalty.tierLabel}</p>
              <div className="mt-1 flex items-center gap-2">
                <Coins className="h-6 w-6 text-[#050505]" aria-hidden="true" />
                <AnimatedNumber
                  value={user.coinsBalance}
                  className="text-4xl font-extrabold tabular-nums text-[#050505]"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void customerLoyaltyCheckin()}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl bg-[#090909] px-5 py-2.5 text-xs font-bold text-[#FFE26A] shadow-sm transition-colors hover:bg-[#171717] disabled:opacity-60"
            >
              <Coffee className="h-4 w-4 shrink-0 text-[#FFE26A]" aria-hidden="true" />
              <span className="whitespace-nowrap">{ext.loyalty.checkinBtn}</span>
            </button>
          </div>

          <div className="relative mt-6">
            <div className="flex items-center justify-between text-xs font-semibold tabular-nums text-[#090909]/75">
              <span>
                {ext.loyalty.lifetimePrefix} {user.lifetimeCoinsEarned} {ext.store.coinsUnit}
              </span>
              <span>
                {ext.loyalty.targetPrefix} {nextThreshold}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#090909]/15">
              <div
                className="h-full rounded-full bg-[#090909] transition-all duration-500"
                style={{ width: `${tierPct}%` }}
              />
            </div>
            <p className="mt-2 text-xs font-medium text-[#090909]/75">{ext.loyalty.nextTierHint}</p>
          </div>
        </motion.div>

        {/* Tier Perks & Benefits */}
        <div className="luxury-card rounded-2xl p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.loyalty.tierBenefitsTitle}
            </h2>
          </div>
          <ul className="mt-4 space-y-3 text-sm">
            {tierList.map((item) => (
              <li
                key={item.name}
                className="flex items-start gap-2.5 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3 dark:border-white/[0.08] dark:bg-[#0A0A0A]"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold text-slate-950 dark:text-[#FFFFFF]">{item.name}</p>
                  <p className="text-xs text-slate-600 dark:text-[#A3A3A3]">{item.perk}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Exclusive Business Offers */}
      <section className="mt-10">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-slate-950 dark:text-[#FFFFFF]">
            {ext.loyalty.offersHeading}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('rewards')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
          >
            <span>{ext.loyalty.openFullStore}</span>
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
        {workItems.length === 0 ? (
          <div className="luxury-card mt-4 rounded-2xl p-8 text-center">
            <ShoppingBag className="mx-auto h-8 w-8 text-slate-400 dark:text-[#A3A3A3]" aria-hidden="true" />
            <p className="mt-2.5 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
              {ext.loyalty.emptyOffers}
            </p>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {workItems.slice(0, 4).map((item) => {
              const localItem = localizeRewardItem(item, locale);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate('rewards')}
                  className="luxury-card group flex flex-col overflow-hidden rounded-2xl text-start transition-colors hover:border-[#F5C518]/50"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#F7F6F2] dark:bg-[#0A0A0A]">
                    <LoyaltyOfferImage
                      src={localItem.imageUrl}
                      alt={localItem.title}
                      category={localItem.category}
                    />
                  </div>
                  <div className="p-4">
                    <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                      {localItem.category}
                    </p>
                    <h3 className="mt-1 text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {localItem.title}
                    </h3>
                    <p className="mt-2 font-mono text-sm font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {item.coinCost} {ext.store.coinsUnit}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Customer Redemption History & Vouchers */}
      <section className="luxury-card mt-10 rounded-2xl p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.loyalty.myRedemptionsHeading}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rewards')}
            className="text-xs font-semibold text-[#8B6D1B] hover:underline dark:text-[#FFE26A]"
          >
            {ext.loyalty.openFullStore}
          </button>
        </div>

        {myRedemptions.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {ext.loyalty.myRedemptionsEmpty}
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
            {myRedemptions.map((ord) => {
              const localOrd = localizeRedemption(ord, locale);
              return (
                <li key={ord.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950 dark:text-[#FFFFFF]">
                      {localOrd.rewardTitle}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                      <span dir="ltr" className="font-mono">
                        {ord.redemptionCode}
                      </span>{' '}
                      · {localizeStatus(ord.status, locale)} ·{' '}
                      {formatLocaleDate(ord.requestedAt, locale)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    -{ord.coinCost} {ext.store.coinsUnit}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
