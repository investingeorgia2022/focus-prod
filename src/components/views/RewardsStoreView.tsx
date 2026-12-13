import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Coins,
  Info,
  Package,
  Search,
  Settings2,
  ShoppingBag,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  formatLocaleDate,
  localizeBenefitType,
  localizeCategory,
  localizeLedgerReason,
  localizeOrganization,
  localizeProviderType,
  localizeRedemption,
  localizeRewardItem,
  localizeRewardTitle,
  localizeStatus,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import type { BenefitFundingType, RewardStoreItemRecord } from '../../server/types';
import type { PlatformSection } from '../../types/navigation';
import { AnimatedNumber } from '../focus-ui/AnimatedNumber';

type CollectionFilter =
  | 'all'
  | 'exclusive'
  | 'org'
  | 'preview'
  | 'featured'
  | 'popular'
  | 'new'
  | 'limited';

function RewardProductImage({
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
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#F7F6F2] text-[#8B6D1B] dark:bg-[#0A0A0A] dark:text-[#FFE26A]">
        <Package className="h-9 w-9 opacity-80" aria-hidden="true" />
        <span className="mt-2 px-3 text-center text-xs font-semibold">{category}</span>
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

export function RewardsStoreView({
  onNavigate,
  onOpenStoreManager,
  embedded = false,
}: {
  onNavigate: (section: PlatformSection) => void;
  onOpenStoreManager?: () => void;
  embedded?: boolean;
}) {
  const { t, locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const {
    workspace,
    busy,
    error,
    redeemReward,
    setRequestedAdminTab,
    latestRedemptionReceipt,
    dismissRedemptionReceipt,
  } = useFocusApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [collectionFilter, setCollectionFilter] = useState<CollectionFilter>('all');
  const [fundingFilter, setFundingFilter] = useState<'all' | BenefitFundingType>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedItem, setSelectedItem] = useState<RewardStoreItemRecord | null>(null);
  const [redeemKey, setRedeemKey] = useState<string>('');

  useEffect(() => {
    if (!selectedItem && !latestRedemptionReceipt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedItem) {
        setSelectedItem(null);
      } else if (latestRedemptionReceipt) {
        dismissRedemptionReceipt();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItem, latestRedemptionReceipt, dismissRedemptionReceipt]);

  const user = workspace?.currentUser;
  const isAdmin =
    user?.role === 'work:manager' ||
    user?.role === 'work:branch_admin' ||
    user?.role === 'work:admin' ||
    user?.role === 'work:owner' ||
    user?.role === 'platform:platform_admin';

  const openConfirmModal = (item: RewardStoreItemRecord) => {
    setSelectedItem(item);
    setRedeemKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `rdm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    );
  };

  const myRedemptionCountByReward = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of workspace?.myRedemptions ?? []) {
      if (r.status !== 'rejected' && r.status !== 'cancelled') {
        counts[r.rewardId] = (counts[r.rewardId] ?? 0) + 1;
      }
    }
    return counts;
  }, [workspace?.myRedemptions]);

  const activeItems = useMemo(() => {
    const nowMs = Date.now();
    return (workspace?.storeItems ?? []).filter((item) => {
      if (item.archived) return false;
      if (!item.active || item.stock <= 0) return false;
      if (item.expiresAt) {
        const raw = item.expiresAt.trim();
        const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59.999Z` : raw;
        const parsed = Date.parse(iso);
        if (Number.isFinite(parsed) && nowMs > parsed) return false;
      }
      if (!isAdmin && user) {
        if (item.targetAudience === 'customers' && user.role !== 'work:customer') return false;
        if (item.targetAudience === 'employees' && user.role !== 'work:employee') return false;
        if (item.allowedStructureIds && item.allowedStructureIds.length > 0) {
          if (!user.structureId || !item.allowedStructureIds.includes(user.structureId)) {
            return false;
          }
        }
        if (item.allowedUserIds && item.allowedUserIds.length > 0) {
          if (!item.allowedUserIds.includes(user.id)) {
            return false;
          }
        }
      }
      return true;
    });
  }, [isAdmin, user, workspace?.storeItems]);

  const isFutureScheduled = (item: RewardStoreItemRecord): boolean => {
    if (!item.availableFrom) return false;
    const raw = item.availableFrom.trim();
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw;
    const parsed = Date.parse(iso);
    return Number.isFinite(parsed) && Date.now() < parsed;
  };

  const isOwnerApprovalPending = (item: RewardStoreItemRecord): boolean => {
    const requires = Boolean(
      item.requiresApproval ||
        item.benefitType === 'employer_funded' ||
        item.category === 'Financial Incentives' ||
        item.category === 'Time & Flexibility'
    );
    return requires && item.employerApproved !== true;
  };

  const categories = useMemo(() => {
    const orgCatOrder = (workspace?.rewardCategories ?? [])
      .filter((c) => c.active)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => c.name);
    const activeSet = new Set(activeItems.map((i) => i.category));
    const ordered = orgCatOrder.filter((name) => activeSet.has(name));
    const remaining = Array.from(activeSet).filter((name) => !ordered.includes(name));
    return ['ALL', ...ordered, ...remaining];
  }, [activeItems, workspace?.rewardCategories]);

  const enrichedItems = useMemo(
    () =>
      activeItems.map((raw) => ({
        raw,
        localized: localizeRewardItem(raw, locale),
        provider: localizeProviderType(raw.providerType, raw.fulfillmentType, locale),
        funding: localizeBenefitType(raw.benefitType, locale),
      })),
    [activeItems, locale]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedItems.filter(({ raw, localized, provider }) => {
      if (selectedCategory !== 'ALL' && raw.category !== selectedCategory) return false;
      if (fundingFilter !== 'all') {
        const effectiveType: BenefitFundingType = raw.benefitType ?? 'non_monetary_privilege';
        if (effectiveType !== fundingFilter) return false;
      }
      if (collectionFilter === 'exclusive' && !raw.exclusive) return false;
      if (collectionFilter === 'org' && provider.isPreview) return false;
      if (collectionFilter === 'preview' && !provider.isPreview) return false;
      if (collectionFilter === 'featured' && !raw.featured) return false;
      if (collectionFilter === 'popular' && !raw.popular) return false;
      if (collectionFilter === 'new' && !raw.isNew) return false;
      if (collectionFilter === 'limited' && !raw.limitedTimeLabel) return false;
      if (q) {
        const haystacks = [
          raw.title,
          raw.description,
          raw.category,
          localized.title,
          localized.description,
          localized.category,
          localized.redemptionTerms ?? '',
        ];
        if (!haystacks.some((val) => val.toLowerCase().includes(q))) {
          return false;
        }
      }
      return true;
    });
  }, [collectionFilter, enrichedItems, fundingFilter, searchQuery, selectedCategory]);

  const recommendedItems = useMemo(() => {
    const balance = user?.coinsBalance ?? 0;
    return [...enrichedItems]
      .filter((entry) => entry.raw.stock > 0)
      .sort((a, b) => {
        const aAffordable = a.raw.coinCost <= balance ? 0 : 1;
        const bAffordable = b.raw.coinCost <= balance ? 0 : 1;
        if (aAffordable !== bAffordable) return aAffordable - bAffordable;
        return a.raw.coinCost - b.raw.coinCost;
      })
      .slice(0, 3);
  }, [enrichedItems, user?.coinsBalance]);

  const featuredEntry =
    enrichedItems.find((entry) => entry.raw.featured) ?? enrichedItems[0] ?? null;
  const myRedemptions = workspace?.myRedemptions ?? [];

  const handleConfirmRedeem = async () => {
    if (!selectedItem || busy) return;
    const res = await redeemReward(selectedItem.id, redeemKey || undefined);
    if (res) {
      setSelectedItem(null);
      setRedeemKey('');
    }
  };

  const collectionTabs: ReadonlyArray<{ id: CollectionFilter; label: string }> = [
    { id: 'all', label: ext.store.filterAll },
    { id: 'exclusive', label: ext.store.filterExclusive },
    { id: 'org', label: ext.store.filterOrg },
    { id: 'preview', label: ext.store.filterPreview },
    { id: 'featured', label: ext.store.filterFeatured },
    { id: 'popular', label: ext.store.filterPopular },
    { id: 'new', label: ext.store.filterNew },
    { id: 'limited', label: ext.store.filterLimited },
  ];

  const balance = user?.coinsBalance ?? 0;
  const orgLocalized = workspace?.organization
    ? localizeOrganization(workspace.organization, locale)
    : null;
  const selectedLocalized = selectedItem ? localizeRewardItem(selectedItem, locale) : null;
  const selectedProvider = selectedItem
    ? localizeProviderType(selectedItem.providerType, selectedItem.fulfillmentType, locale)
    : null;

  const providerToneClass = (tone: 'org' | 'partner' | 'demo') => {
    if (tone === 'org') return 'text-[#8B6D1B] dark:text-[#D4AF37]';
    if (tone === 'partner') return 'text-[#8B6D1B] dark:text-[#E8D59A]';
    return 'text-slate-500 dark:text-[#A3A3A3]';
  };

  return (
    <div className={embedded ? 'space-y-6' : 'mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8'}>
      {/* Header & Compact Wallet Strip */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
            {orgLocalized?.name} · {ext.roles[user?.role ?? 'work:employee']}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF] sm:text-3xl">
            {ext.store.heading}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-[#A3A3A3]">
            {ext.store.subheading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setRequestedAdminTab('rewards');
                if (onOpenStoreManager) {
                  onOpenStoreManager();
                } else {
                  onNavigate('admin');
                }
              }}
              className="luxury-card inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-[#8B6D1B] transition-colors hover:border-[#F5C518]/60 dark:text-[#FFE26A]"
            >
              <Settings2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{ext.store.manageCatalogCta}</span>
            </button>
          )}

          <div className="luxury-gold-glass flex items-center justify-between gap-5 overflow-hidden rounded-2xl px-4 py-3">
            <div>
              <p className="text-[11px] font-bold text-[#090909]/75">
                {t.ui.rewardsCenter.balanceLabel}
              </p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <Coins className="h-4 w-4 text-[#090909]" aria-hidden="true" />
                <AnimatedNumber
                  value={balance}
                  className="font-mono text-xl font-extrabold tabular-nums text-[#050505]"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('focus')}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#090909] px-3.5 py-2 text-xs font-semibold text-[#FFE26A] transition-colors hover:bg-[#171717]"
            >
              <span className="whitespace-nowrap">{ext.store.earnMoreLink}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Featured Spotlight Banner */}
      {featuredEntry && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="luxury-card-gold mt-6 overflow-hidden rounded-2xl"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="relative aspect-[4/3] overflow-hidden bg-[#F7F6F2] dark:bg-[#0A0A0A] lg:aspect-auto lg:h-64 lg:col-span-5">
              <RewardProductImage
                src={featuredEntry.localized.imageUrl}
                alt={featuredEntry.localized.title}
                category={featuredEntry.localized.category}
              />
            </div>
            <div className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-7">
              <div>
                <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                  {ext.store.filterFeatured} · {featuredEntry.localized.category} ·{' '}
                  <span className={providerToneClass(featuredEntry.provider.tone)}>
                    {featuredEntry.provider.badge}
                  </span>
                  {featuredEntry.raw.exclusive ? ` · ${ext.store.exclusiveLabel}` : ''}
                </p>
                <h2 className="font-display mt-1.5 text-xl font-bold text-slate-950 dark:text-[#FFFFFF] sm:text-2xl">
                  {featuredEntry.localized.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                  {featuredEntry.localized.description}
                </p>
                {featuredEntry.localized.redemptionTerms && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
                    {ext.store.termsLabel}: {featuredEntry.localized.redemptionTerms}
                  </p>
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
                <div>
                  <span className="font-mono text-2xl font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    {featuredEntry.raw.coinCost}
                  </span>
                  <span className="ms-1.5 text-xs font-semibold text-slate-500 dark:text-[#A3A3A3]">
                    {ext.store.coinsUnit} · {featuredEntry.raw.stock} {ext.store.inStockSuffix}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openConfirmModal(featuredEntry.raw)}
                  className="btn-gold-luxury inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl px-5 py-2 text-xs"
                >
                  <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{ext.store.redeemNow}</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* Search + Collection & Category Controls */}
      <div className="mt-6 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search
              className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-[#A3A3A3]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={ext.store.searchPlaceholder}
              className="min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-white ps-10 pe-4 text-sm text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
            />
          </div>

          <div className="luxury-card flex flex-wrap gap-1 rounded-xl p-1">
            {collectionTabs.map((tab) => {
              const active = collectionFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCollectionFilter(tab.id)}
                  className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'btn-gold-luxury'
                      : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'btn-gold-luxury'
                    : 'luxury-card text-slate-700 hover:border-[#F5C518]/40 dark:text-[#A3A3A3]'
                }`}
              >
                {cat === 'ALL' ? ext.store.categoryAll : localizeCategory(cat, locale)}
              </button>
            );
          })}
        </div>

        {/* Funding Type Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: ext.store.filterAll },
                {
                  id: 'employer_funded',
                  label: localizeBenefitType('employer_funded', locale),
                },
                {
                  id: 'third_party_voucher',
                  label: localizeBenefitType('third_party_voucher', locale),
                },
                {
                  id: 'non_monetary_privilege',
                  label: localizeBenefitType('non_monetary_privilege', locale),
                },
              ] as const
            ).map((opt) => {
              const active = fundingFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFundingFilter(opt.id)}
                  className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border border-[#F5C518]/60 bg-[#D4AF37]/15 text-[#8B6D1B] dark:text-[#FFE26A]'
                      : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <span>{ext.store.catalogScopeNote}</span>
          </div>
        </div>
      </div>

      {/* Store Grid */}
      {filteredItems.length === 0 ? (
        <div className="luxury-card mt-6 rounded-2xl p-10 text-center">
          <ShoppingBag className="mx-auto h-9 w-9 text-slate-300 dark:text-[#525252]" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-slate-600 dark:text-[#A3A3A3]">
            {ext.store.emptyCatalog}
          </p>
          {(searchQuery.trim() !== '' ||
            collectionFilter !== 'all' ||
            fundingFilter !== 'all' ||
            selectedCategory !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCollectionFilter('all');
                setFundingFilter('all');
                setSelectedCategory('ALL');
              }}
              className="mt-4 inline-flex min-h-[38px] items-center justify-center rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-4 text-xs font-semibold text-slate-700 hover:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
            >
              {ext.store.clearFiltersBtn}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map(({ raw, localized, provider, funding }) => {
            const affordable = balance >= raw.coinCost;
            const inStock = raw.stock > 0;
            const scheduledFuture = isFutureScheduled(raw);
            const ownerApprovalPending = isOwnerApprovalPending(raw);
            const usedCount = myRedemptionCountByReward[raw.id] ?? 0;
            const limitReached =
              typeof raw.perUserLimit === 'number' &&
              raw.perUserLimit > 0 &&
              usedCount >= raw.perUserLimit;
            const canRedeemCard = inStock && !scheduledFuture && !limitReached && !ownerApprovalPending;
            return (
              <motion.article
                key={raw.id}
                layout
                whileHover={{ y: -2 }}
                transition={{ duration: 0.16 }}
                className="luxury-card group flex flex-col overflow-hidden rounded-2xl transition-colors hover:border-[#F5C518]/50"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-[#F7F6F2] dark:bg-[#0A0A0A]">
                  <RewardProductImage
                    src={localized.imageUrl}
                    alt={localized.title}
                    category={localized.category}
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                  <div>
                    <p className="text-[11px] font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                      {localized.category}
                      <span aria-hidden="true"> · </span>
                      <span className={providerToneClass(provider.tone)}>{funding}</span>
                      {raw.exclusive && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-[#8B6D1B] dark:text-[#F2DFA0]">
                            {ext.store.exclusiveLabel}
                          </span>
                        </>
                      )}
                      {typeof raw.perUserLimit === 'number' && raw.perUserLimit > 0 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-slate-500 dark:text-[#A3A3A3]">
                            {ext.store.perUserLimitBadge.replace('{n}', String(raw.perUserLimit))} (
                            {usedCount}/{raw.perUserLimit})
                          </span>
                        </>
                      )}
                    </p>
                    <h3 className="font-display mt-1 text-base font-bold leading-snug text-slate-950 dark:text-[#FFFFFF]">
                      {localized.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                      {localized.description}
                    </p>
                    {localized.redemptionTerms && (
                      <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-slate-500 dark:text-[#9A9A9A]">
                        <span className="font-semibold text-slate-700 dark:text-[#D4D4D4]">
                          {ext.store.termsLabel}:
                        </span>{' '}
                        {localized.redemptionTerms}
                      </p>
                    )}
                    {ownerApprovalPending && (
                      <p className="mt-1.5 text-[11px] font-semibold text-amber-700 dark:text-[#F5C518]">
                        {locale === 'he'
                          ? 'ממתין לאישור בעל העסק לפני שניתן יהיה לממש הטבה זו.'
                          : locale === 'ka'
                          ? 'ელოდება ბიზნესის მფლობელის დამტკიცებას მოთხოვნამდე.'
                          : 'Awaiting Business Owner approval before claims open.'}
                      </p>
                    )}
                    {scheduledFuture && raw.availableFrom && (
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-[#8B6D1B] dark:text-[#F2DFA0]">
                        <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>
                          {ext.store.scheduledForPrefix}{' '}
                          {formatLocaleDate(raw.availableFrom, locale)}
                        </span>
                      </p>
                    )}
                    {raw.expiresAt && (
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>
                          {ext.store.expiresLabel}: {formatLocaleDate(raw.expiresAt, locale)}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="mt-4 border-t border-[#E2DED5] pt-3.5 dark:border-white/[0.08]">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-lg font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                          {raw.coinCost}
                        </span>
                        <span className="ms-1 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
                          {ext.store.coinsUnit}
                        </span>
                      </div>
                      <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                        {inStock ? `${raw.stock} ${ext.store.inStockSuffix}` : ext.store.outOfStock}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={!canRedeemCard}
                      onClick={() => openConfirmModal(raw)}
                      className={`mt-2.5 min-h-[40px] w-full rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                        !canRedeemCard
                          ? 'cursor-not-allowed bg-slate-100 text-slate-400 dark:bg-[#0A0A0A] dark:text-[#525252]'
                          : affordable
                          ? 'btn-gold-luxury'
                          : 'border border-[#E2DED5] bg-[#F7F6F2] text-slate-700 hover:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]'
                      }`}
                    >
                      {!inStock
                        ? ext.store.outOfStock
                        : ownerApprovalPending
                        ? locale === 'he'
                          ? 'ממתין לאישור בעל העסק'
                          : locale === 'ka'
                          ? 'ელოდება მფლობელის დამტკიცებას'
                          : 'Awaiting Owner Approval'
                        : scheduledFuture && raw.availableFrom
                        ? `${ext.store.scheduledForPrefix} ${formatLocaleDate(raw.availableFrom, locale)}`
                        : limitReached
                        ? ext.store.limitReachedBtn
                        : affordable
                        ? ext.store.redeemNow
                        : `${ext.store.needMoreCoins} ${raw.coinCost - balance} · ${ext.store.viewDetails}`}
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Personalized Recommendations */}
      {recommendedItems.length > 0 && (
        <section className="mt-9">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.store.recommendedHeading}
            </h2>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {recommendedItems.map(({ raw, localized }) => (
              <button
                key={`rec-${raw.id}`}
                type="button"
                onClick={() => openConfirmModal(raw)}
                className="luxury-card flex items-center gap-3.5 rounded-2xl p-3 text-start transition-colors hover:border-[#F5C518]/50"
              >
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#F7F6F2] dark:bg-[#0A0A0A]">
                  <RewardProductImage
                    src={localized.imageUrl}
                    alt={localized.title}
                    category={localized.category}
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {localized.title}
                  </p>
                  <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    {raw.coinCost} {ext.store.coinsUnit}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Purchase History & Coins Activity */}
      <div className="mt-9 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="luxury-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.store.purchaseHistoryHeading}
            </h2>
          </div>
          {myRedemptions.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.store.emptyPurchases}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
              {myRedemptions.map((ord) => {
                const localOrd = localizeRedemption(ord, locale);
                return (
                  <li key={ord.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="h-11 w-14 shrink-0 overflow-hidden rounded-lg border border-[#E2DED5] bg-[#F7F6F2] dark:border-white/[0.08] dark:bg-[#0A0A0A]">
                        <RewardProductImage
                          src={localOrd.rewardImageUrl}
                          alt={localOrd.rewardTitle}
                          category={localizeCategory(ord.category ?? 'Gift Cards', locale)}
                        />
                      </div>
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
                    </div>
                    <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-[#A3A3A3]">
                      -{ord.coinCost}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="luxury-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
              {t.ui.rewardsCenter.historyHeading}
            </h2>
          </div>
          {(workspace?.myLedger ?? []).length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {t.ui.rewardsCenter.historyEmpty}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
              {(workspace?.myLedger ?? []).slice(0, 7).map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-[#FFFFFF]">
                      {localizeLedgerReason(entry, locale)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                      {entry.actorName} · {formatLocaleDate(entry.createdAt, locale)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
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
      </div>

      {/* Reward Detail & Confirmation Modal */}
      <AnimatePresence>
        {selectedItem && selectedLocalized && selectedProvider && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedItem(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.16 }}
              className="luxury-card w-full max-w-lg overflow-hidden rounded-2xl"
            >
              <div className="relative h-48 bg-[#F7F6F2] dark:bg-[#0A0A0A]">
                <RewardProductImage
                  src={selectedLocalized.imageUrl}
                  alt={selectedLocalized.title}
                  category={selectedLocalized.category}
                />
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  aria-label={ext.auth.closeAria}
                  className="absolute end-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-[#050505]/80 text-white hover:bg-[#050505]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="p-5 sm:p-6">
                <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                  {selectedLocalized.category} ·{' '}
                  <span className={providerToneClass(selectedProvider.tone)}>
                    {selectedProvider.badge}
                  </span>
                  {selectedItem.exclusive ? ` · ${ext.store.exclusiveLabel}` : ''}
                </p>
                <h3 className="font-display mt-1 text-xl font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {selectedLocalized.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                  {selectedLocalized.description}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#E2DED5] pt-3.5 text-xs dark:border-white/[0.08]">
                  <div>
                    <p className="text-slate-500 dark:text-[#A3A3A3]">{ext.store.availabilityLabel}</p>
                    <p className="mt-0.5 font-mono font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                      {selectedItem.stock} {ext.store.inStockSuffix}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-[#A3A3A3]">{ext.store.expiresLabel}</p>
                    <p className="mt-0.5 font-semibold text-slate-950 dark:text-[#FFFFFF]">
                      {selectedItem.expiresAt
                        ? formatLocaleDate(selectedItem.expiresAt, locale)
                        : ext.store.noExpirationLabel}
                    </p>
                  </div>
                </div>

                {selectedLocalized.redemptionTerms && (
                  <div className="mt-3 border-t border-[#E2DED5] pt-3 text-xs dark:border-white/[0.08]">
                    <p className="font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                      {ext.store.termsLabel}
                    </p>
                    <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                      {selectedLocalized.redemptionTerms}
                    </p>
                  </div>
                )}

                <div className="mt-3 border-t border-[#E2DED5] pt-3.5 dark:border-white/[0.08]">
                  <p className="text-xs font-semibold text-slate-800 dark:text-[#FFFFFF]">
                    {ext.store.confirmRedeemTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                    {selectedProvider.detail}
                  </p>
                  <div className="mt-2.5 flex items-center justify-between font-mono text-sm font-bold tabular-nums">
                    <span className="text-[#8B6D1B] dark:text-[#FFE26A]">
                      -{selectedItem.coinCost} {ext.store.coinsUnit}
                    </span>
                    <span className="text-slate-600 dark:text-[#A3A3A3]">
                      {ext.store.balanceAfterLabel} {Math.max(0, balance - selectedItem.coinCost)}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedItem(null)}
                    className="min-h-[42px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#FFFFFF] dark:hover:bg-white/[0.06]"
                  >
                    {t.ui.authModal.cancelLabel}
                  </button>
                  {(() => {
                    const usedSelected = myRedemptionCountByReward[selectedItem.id] ?? 0;
                    const limitHit =
                      typeof selectedItem.perUserLimit === 'number' &&
                      selectedItem.perUserLimit > 0 &&
                      usedSelected >= selectedItem.perUserLimit;
                    const futureItem = isFutureScheduled(selectedItem);
                    const approvalPending = isOwnerApprovalPending(selectedItem);
                    return (
                      <button
                        type="button"
                        disabled={
                          busy ||
                          balance < selectedItem.coinCost ||
                          selectedItem.stock <= 0 ||
                          limitHit ||
                          futureItem ||
                          approvalPending
                        }
                        onClick={() => void handleConfirmRedeem()}
                        className="btn-gold-luxury min-h-[42px] rounded-xl px-5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {approvalPending
                          ? locale === 'he'
                            ? 'ממתין לאישור בעל העסק'
                            : locale === 'ka'
                            ? 'ელოდება მფლობელის დამტკიცებას'
                            : 'Awaiting Owner Approval'
                          : futureItem && selectedItem.availableFrom
                          ? `${ext.store.scheduledForPrefix} ${formatLocaleDate(selectedItem.availableFrom, locale)}`
                          : limitHit
                          ? ext.store.limitReachedBtn
                          : balance >= selectedItem.coinCost
                          ? ext.store.confirmButton
                          : `${ext.store.needMoreCoins} ${selectedItem.coinCost - balance}`}
                      </button>
                    );
                  })()}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Redemption Voucher Receipt Modal */}
      <AnimatePresence>
        {latestRedemptionReceipt && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) dismissRedemptionReceipt();
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.16 }}
              className="luxury-card-gold w-full max-w-md rounded-2xl p-6 text-center"
            >
              <div className="orb-gold-luxury mx-auto flex h-12 w-12 items-center justify-center rounded-2xl">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </div>
              <h3 className="font-display mt-3.5 text-xl font-bold text-slate-950 dark:text-[#FFFFFF]">
                {ext.store.receiptTitle}
              </h3>
              <p className="mt-1 text-sm font-medium text-slate-600 dark:text-[#A3A3A3]">
                {localizeRewardTitle(
                  latestRedemptionReceipt.rewardId,
                  latestRedemptionReceipt.rewardTitle,
                  locale
                )}
              </p>

              <div className="mt-4 border-y border-dashed border-[#E2DED5] py-4 dark:border-white/[0.14]">
                <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                  {ext.store.receiptCodeLabel}
                </p>
                <p
                  dir="ltr"
                  className="mt-1 font-mono text-2xl font-extrabold tracking-widest text-slate-950 dark:text-[#FFFFFF]"
                >
                  {latestRedemptionReceipt.redemptionCode}
                </p>
              </div>

              <p className="mt-3.5 text-xs leading-relaxed text-slate-500 dark:text-[#A3A3A3]">
                {ext.store.receiptStatusNote}
              </p>

              <button
                type="button"
                onClick={dismissRedemptionReceipt}
                className="btn-gold-luxury mt-5 min-h-[42px] w-full rounded-xl px-5 text-sm"
              >
                {ext.pwa.gotIt}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
