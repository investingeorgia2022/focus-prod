import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  Check,
  CheckSquare,
  Copy,
  Eye,
  EyeOff,
  History,
  ImagePlus,
  Layers,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  formatLocaleDate,
  formatLocaleDateTime,
  localizeAuditLog,
  localizeBenefitType,
  localizeCategory,
  localizeProviderType,
  localizeRedemption,
  localizeRewardItem,
  localizeStatus,
  localizeStructureName,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import {
  DEFAULT_ENTERPRISE_BENEFIT_CATEGORIES,
  OWNER_APPROVAL_REQUIRED_CATEGORIES,
  type BenefitFundingType,
  type RewardProviderType,
  type RewardStoreItemRecord,
} from '../../server/types';
import { CORPORATE_REWARD_IMAGES } from '../../shared/rewardMedia';

export const STORE_CATEGORY_KEYS = [
  'Financial Incentives',
  'Food & Dining',
  'Time & Flexibility',
  'Wellness & Lifestyle',
  'Technology & Equipment',
  'Professional Development',
  'Premium Experiences',
  'Recognition & Team Benefits',
  'Products',
  'Services',
  'Discounts',
  'Vouchers',
  'Audio & Earbuds',
  'Technology',
  'Food & Restaurants',
  'Cafe & Dining',
  'Wellness',
  'Gift Cards',
  'Workspace',
] as const;

const PRESET_GALLERY_IMAGES = [
  { id: 'gift_cards', src: CORPORATE_REWARD_IMAGES.giftCards, cat: 'Recognition & Team Benefits' },
  { id: 'financial', src: CORPORATE_REWARD_IMAGES.financialIncentives, cat: 'Financial Incentives' },
  { id: 'tech_audio', src: CORPORATE_REWARD_IMAGES.technologyAudioWatch, cat: 'Technology & Equipment' },
  { id: 'tech_workspace', src: CORPORATE_REWARD_IMAGES.technologyTabletWorkspace, cat: 'Technology & Equipment' },
  { id: 'dining', src: CORPORATE_REWARD_IMAGES.fineDining, cat: 'Food & Dining' },
  { id: 'travel_exp', src: CORPORATE_REWARD_IMAGES.travelExperiences, cat: 'Premium Experiences' },
  { id: 'wellness', src: CORPORATE_REWARD_IMAGES.wellnessSpaFitness, cat: 'Wellness & Lifestyle' },
  { id: 'prof_dev', src: CORPORATE_REWARD_IMAGES.professionalDevelopment, cat: 'Professional Development' },
  { id: 'time_flex', src: CORPORATE_REWARD_IMAGES.timeFlexibility, cat: 'Time & Flexibility' },
] as const;

const QUICK_PRICE_PRESETS = [100, 500, 1500, 5000] as const;

type ModalMode =
  | { type: 'create' }
  | { type: 'edit'; item: RewardStoreItemRecord }
  | { type: 'replace'; item: RewardStoreItemRecord };

async function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxW = 720;
        const maxH = 540;
        let { width, height } = img;
        if (width > maxW || height > maxH) {
          const ratio = Math.min(maxW / width, maxH / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.84);
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function RewardThumb({ src, alt, category }: { src: string; alt: string; category: string }) {
  const [failed, setFailed] = useState(false);
  if (failed || !src) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#D4AF37]/15 to-[#E2DED5]/60 text-[#8B6D1B] dark:from-[#202020] dark:to-[#171717] dark:text-[#D4AF37]">
        <Package className="h-6 w-6 opacity-80" aria-hidden="true" />
        <span className="mt-1 px-1 text-center text-[10px] font-semibold line-clamp-1">
          {category}
        </span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  );
}

export function StoreManagementCenter() {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const mgr = ext.admin.storeMgr;
  const {
    workspace,
    busy,
    hasEntitlement,
    createStoreItem,
    updateStoreItem,
    setBenefitOwnerApproval,
    createRewardCategory,
    updateRewardCategory,
    deleteRewardCategory,
    replaceStoreItem,
    bulkUpdateStoreItems,
    deleteStoreItem,
  } = useFocusApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canCustomizeCatalog = hasEntitlement('customized_rewards_catalog');
  const isBusinessOwner =
    workspace?.currentUser.role === 'work:owner' ||
    workspace?.currentUser.role === 'school:admin';

  // Category Manager state
  const [categoryPanelOpen, setCategoryPanelOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatFunding, setNewCatFunding] =
    useState<BenefitFundingType>('non_monetary_privilege');
  const [newCatApproval, setNewCatApproval] = useState(false);

  // Filters & Selection
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'hidden' | 'out' | 'archived'
  >('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [audienceFilter, setAudienceFilter] = useState<
    'all' | 'employees' | 'customers'
  >('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Unified Create / Edit / Replace Modal state
  const [modalMode, setModalMode] = useState<ModalMode | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState('Food & Dining');
  const [customCategory, setCustomCategory] = useState('');
  const [formCost, setFormCost] = useState('500');
  const [formStock, setFormStock] = useState('15');
  const [formImageUrl, setFormImageUrl] = useState<string>(PRESET_GALLERY_IMAGES[0].src);
  const [formAudience, setFormAudience] =
    useState<RewardStoreItemRecord['targetAudience']>('all');
  const [formStructures, setFormStructures] = useState<string[]>([]);
  const [formAllowedUsers, setFormAllowedUsers] = useState<string[]>([]);
  const [formBenefitType, setFormBenefitType] =
    useState<BenefitFundingType>('non_monetary_privilege');
  const [formRequiresApproval, setFormRequiresApproval] = useState(false);
  const [formRecordedCostUsd, setFormRecordedCostUsd] = useState('');
  const [formProvider, setFormProvider] = useState<RewardProviderType>('organization');
  const [formExclusive, setFormExclusive] = useState(false);
  const [formFeatured, setFormFeatured] = useState(false);
  const [formTerms, setFormTerms] = useState('');
  const [formExpiresAt, setFormExpiresAt] = useState('');
  const [formAvailableFrom, setFormAvailableFrom] = useState('');
  const [formPerUserLimit, setFormPerUserLimit] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (!modalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalMode(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalMode]);

  const orgCategories = useMemo(
    () =>
      [...(workspace?.rewardCategories ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
    [workspace?.rewardCategories]
  );

  const defaultCategoriesForDomain = useMemo(() => {
    const configured = orgCategories.filter((c) => c.active).map((c) => c.name);
    const defaults = DEFAULT_ENTERPRISE_BENEFIT_CATEGORIES.map((c) => c.name);
    const existingCats = (workspace?.storeItems ?? []).map((i) => i.category);
    return Array.from(new Set([...configured, ...defaults, ...existingCats]));
  }, [orgCategories, workspace?.storeItems]);

  const redemptionCountMap = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of workspace?.orgRedemptions ?? []) {
      if (r.status !== 'rejected' && r.status !== 'cancelled') {
        counts[r.rewardId] = (counts[r.rewardId] ?? 0) + 1;
      }
    }
    return counts;
  }, [workspace?.orgRedemptions]);

  const kpiStats = useMemo(() => {
    const items = (workspace?.storeItems ?? []).filter((i) => !i.archived);
    const orgRedemptions = workspace?.orgRedemptions ?? [];
    const total = items.length;
    const active = items.filter((i) => i.active && i.stock > 0).length;
    const inactiveOrEmpty = items.filter((i) => !i.active || i.stock <= 0).length;
    const totalRedeemed = orgRedemptions.filter(
      (r) => r.status !== 'rejected' && r.status !== 'cancelled'
    ).length;
    return { total, active, inactiveOrEmpty, totalRedeemed };
  }, [workspace?.storeItems, workspace?.orgRedemptions]);

  const lowStockItems = useMemo(
    () =>
      (workspace?.storeItems ?? [])
        .filter((i) => !i.archived && i.stock <= 3)
        .sort((a, b) => a.stock - b.stock)
        .slice(0, 5),
    [workspace?.storeItems]
  );

  const popularCatalogItems = useMemo(
    () =>
      (workspace?.storeItems ?? [])
        .filter((i) => !i.archived && (redemptionCountMap[i.id] ?? 0) > 0)
        .sort((a, b) => (redemptionCountMap[b.id] ?? 0) - (redemptionCountMap[a.id] ?? 0))
        .slice(0, 4),
    [redemptionCountMap, workspace?.storeItems]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (workspace?.storeItems ?? []).filter((item) => {
      if (statusFilter === 'archived') {
        if (!item.archived) return false;
      } else {
        if (item.archived) return false;
        if (statusFilter === 'active' && (!item.active || item.stock <= 0)) return false;
        if (statusFilter === 'hidden' && item.active) return false;
        if (statusFilter === 'out' && item.stock > 0) return false;
      }
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (audienceFilter !== 'all' && item.targetAudience !== audienceFilter) return false;
      if (q) {
        const local = localizeRewardItem(item, locale);
        const fields = [
          item.title,
          item.description,
          item.category,
          local.title,
          local.description,
          local.category,
          item.redemptionTerms ?? '',
        ];
        if (!fields.some((f) => f.toLowerCase().includes(q))) return false;
      }
      return true;
    });
  }, [
    audienceFilter,
    categoryFilter,
    locale,
    searchQuery,
    statusFilter,
    workspace?.storeItems,
  ]);

  const storeAuditLogs = useMemo(
    () =>
      (workspace?.auditLogs ?? [])
        .filter((l) => l.action.startsWith('STORE_ITEM_'))
        .slice(0, 8),
    [workspace?.auditLogs]
  );

  const structureNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const st of workspace?.structures ?? []) {
      map.set(st.id, localizeStructureName(st, locale));
    }
    return map;
  }, [locale, workspace?.structures]);

  if (!workspace) return null;

  const openCreateModal = (cloneFrom?: RewardStoreItemRecord) => {
    setUploadError(null);
    if (cloneFrom) {
      const local = localizeRewardItem(cloneFrom, locale);
      setFormTitle(`${local.title} (2)`);
      setFormDesc(local.description);
      setFormCategory(cloneFrom.category);
      setCustomCategory('');
      setFormCost(String(cloneFrom.coinCost));
      setFormStock(String(Math.max(1, cloneFrom.stock)));
      setFormImageUrl(cloneFrom.imageUrl);
      setFormAudience(cloneFrom.targetAudience);
      setFormStructures(cloneFrom.allowedStructureIds ?? []);
      setFormAllowedUsers(cloneFrom.allowedUserIds ?? []);
      setFormBenefitType(cloneFrom.benefitType ?? 'non_monetary_privilege');
      setFormRequiresApproval(Boolean(cloneFrom.requiresApproval));
      setFormRecordedCostUsd(
        typeof cloneFrom.recordedCostUsd === 'number' ? String(cloneFrom.recordedCostUsd) : ''
      );
      setFormProvider(cloneFrom.providerType ?? 'organization');
      setFormExclusive(Boolean(cloneFrom.exclusive));
      setFormFeatured(Boolean(cloneFrom.featured));
      setFormTerms(local.redemptionTerms ?? '');
      setFormExpiresAt(cloneFrom.expiresAt ?? '');
      setFormAvailableFrom(cloneFrom.availableFrom ?? '');
      setFormPerUserLimit(cloneFrom.perUserLimit ? String(cloneFrom.perUserLimit) : '');
    } else {
      const defaultCat = 'Food & Dining';
      setFormTitle('');
      setFormDesc('');
      setFormCategory(defaultCat);
      setCustomCategory('');
      setFormCost('500');
      setFormStock('15');
      setFormImageUrl(
        PRESET_GALLERY_IMAGES.find((p) => p.cat === defaultCat)?.src ?? PRESET_GALLERY_IMAGES[0].src
      );
      setFormAudience('all');
      setFormStructures([]);
      setFormAllowedUsers([]);
      setFormBenefitType('third_party_voucher');
      setFormRequiresApproval(false);
      setFormRecordedCostUsd('');
      setFormProvider('organization');
      setFormExclusive(false);
      setFormFeatured(false);
      setFormTerms('');
      setFormExpiresAt('');
      setFormAvailableFrom('');
      setFormPerUserLimit('');
    }
    setModalMode({ type: 'create' });
  };

  const openEditModal = (item: RewardStoreItemRecord) => {
    const local = localizeRewardItem(item, locale);
    setUploadError(null);
    setFormTitle(local.title);
    setFormDesc(local.description);
    setFormCategory(item.category);
    setCustomCategory('');
    setFormCost(String(item.coinCost));
    setFormStock(String(item.stock));
    setFormImageUrl(item.imageUrl);
    setFormAudience(item.targetAudience);
    setFormStructures(item.allowedStructureIds ?? []);
    setFormAllowedUsers(item.allowedUserIds ?? []);
    setFormBenefitType(item.benefitType ?? 'non_monetary_privilege');
    setFormRequiresApproval(Boolean(item.requiresApproval));
    setFormRecordedCostUsd(
      typeof item.recordedCostUsd === 'number' ? String(item.recordedCostUsd) : ''
    );
    setFormProvider(item.providerType ?? 'organization');
    setFormExclusive(Boolean(item.exclusive));
    setFormFeatured(Boolean(item.featured));
    setFormTerms(local.redemptionTerms ?? '');
    setFormExpiresAt(item.expiresAt ?? '');
    setFormAvailableFrom(item.availableFrom ?? '');
    setFormPerUserLimit(item.perUserLimit ? String(item.perUserLimit) : '');
    setModalMode({ type: 'edit', item });
  };

  const openReplaceModal = (item: RewardStoreItemRecord) => {
    setUploadError(null);
    setFormTitle('');
    setFormDesc('');
    setFormCategory(item.category);
    setCustomCategory('');
    setFormCost(String(item.coinCost));
    setFormStock(String(Math.max(5, item.stock || 10)));
    setFormImageUrl(item.imageUrl);
    setFormAudience(item.targetAudience);
    setFormStructures(item.allowedStructureIds ?? []);
    setFormAllowedUsers(item.allowedUserIds ?? []);
    setFormBenefitType(item.benefitType ?? 'non_monetary_privilege');
    setFormRequiresApproval(Boolean(item.requiresApproval));
    setFormRecordedCostUsd(
      typeof item.recordedCostUsd === 'number' ? String(item.recordedCostUsd) : ''
    );
    setFormProvider(item.providerType ?? 'organization');
    setFormExclusive(Boolean(item.exclusive));
    setFormFeatured(Boolean(item.featured));
    setFormTerms(item.redemptionTerms ?? '');
    setFormExpiresAt('');
    setFormAvailableFrom('');
    setFormPerUserLimit('');
    setModalMode({ type: 'replace', item });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith('image/')) {
      setUploadError(mgr.invalidImageError);
      return;
    }
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setFormImageUrl(compressed);
    } catch {
      setUploadError(mgr.processImageError);
    } finally {
      e.target.value = '';
    }
  };

  const toggleStructureSelection = (id: string) => {
    setFormStructures((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleUserSelection = (id: string) => {
    setFormAllowedUsers((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const ok = await createRewardCategory({
      name: newCatName.trim(),
      description: newCatDesc.trim() || undefined,
      defaultFundingType: newCatFunding,
      requiresOwnerApproval: newCatApproval || newCatFunding === 'employer_funded',
    });
    if (ok) {
      setNewCatName('');
      setNewCatDesc('');
      setNewCatFunding('non_monetary_privilege');
      setNewCatApproval(false);
    }
  };

  const toggleCardSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds(filteredItems.map((i) => i.id));
  };

  const handleBulkAction = async (action: 'activate' | 'deactivate' | 'delete') => {
    if (selectedIds.length === 0) return;
    const ok = await bulkUpdateStoreItems(selectedIds, action);
    if (ok) {
      setSelectedIds([]);
      setConfirmBulkDelete(false);
    }
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalMode) return;
    const resolvedCategory = customCategory.trim() || formCategory;
    const numericCost = Math.max(1, Number(formCost) || 1);
    const numericStock = Math.max(0, Number(formStock) || 0);

    const parsedLimit = formPerUserLimit.trim()
      ? Math.max(1, Math.min(100, Math.round(Number(formPerUserLimit) || 1)))
      : undefined;
    const parsedRecordedCost = formRecordedCostUsd.trim()
      ? Math.max(0, Number(formRecordedCostUsd))
      : null;
    const mandatoryApproval =
      formBenefitType === 'employer_funded' ||
      OWNER_APPROVAL_REQUIRED_CATEGORIES.has(resolvedCategory);
    const effectiveRequiresApproval = formRequiresApproval || mandatoryApproval;

    if (modalMode.type === 'create') {
      const ok = await createStoreItem({
        title: formTitle.trim(),
        description: formDesc.trim(),
        category: resolvedCategory,
        coinCost: numericCost,
        stock: numericStock,
        imageUrl: formImageUrl.trim(),
        targetAudience: formAudience,
        allowedStructureIds: formStructures,
        allowedUserIds: formAllowedUsers,
        benefitType: formBenefitType,
        requiresApproval: effectiveRequiresApproval,
        employerApproved: isBusinessOwner ? true : !effectiveRequiresApproval,
        recordedCostUsd:
          parsedRecordedCost !== null && Number.isFinite(parsedRecordedCost)
            ? parsedRecordedCost
            : null,
        providerType: formProvider,
        fulfillmentType: formProvider === 'organization' ? 'live' : 'preview',
        exclusive: formExclusive,
        featured: formFeatured,
        redemptionTerms: formTerms.trim(),
        expiresAt: formExpiresAt.trim() || undefined,
        availableFrom: formAvailableFrom.trim() || undefined,
        perUserLimit: parsedLimit,
      });
      if (ok) setModalMode(null);
      return;
    }

    if (modalMode.type === 'edit') {
      const ok = await updateStoreItem(modalMode.item.id, {
        title: formTitle.trim(),
        description: formDesc.trim(),
        category: resolvedCategory,
        coinCost: numericCost,
        stock: numericStock,
        imageUrl: formImageUrl.trim(),
        targetAudience: formAudience,
        allowedStructureIds: formStructures,
        allowedUserIds: formAllowedUsers,
        benefitType: formBenefitType,
        requiresApproval: effectiveRequiresApproval,
        recordedCostUsd:
          parsedRecordedCost !== null && Number.isFinite(parsedRecordedCost)
            ? parsedRecordedCost
            : null,
        providerType: formProvider,
        fulfillmentType: formProvider === 'organization' ? 'live' : 'preview',
        exclusive: formExclusive,
        featured: formFeatured,
        redemptionTerms: formTerms.trim(),
        expiresAt: formExpiresAt.trim(),
        availableFrom: formAvailableFrom.trim(),
        perUserLimit: parsedLimit ?? 0,
      });
      if (ok) setModalMode(null);
      return;
    }

    const ok = await replaceStoreItem(modalMode.item.id, {
      title: formTitle.trim(),
      description: formDesc.trim(),
      category: resolvedCategory,
      coinCost: numericCost,
      stock: numericStock,
      imageUrl: formImageUrl.trim(),
      targetAudience: formAudience,
      allowedStructureIds: formStructures,
      providerType: formProvider,
      fulfillmentType: formProvider === 'organization' ? 'live' : 'preview',
      exclusive: formExclusive,
      featured: formFeatured,
      redemptionTerms: formTerms.trim(),
      expiresAt: formExpiresAt.trim() || undefined,
    });
    if (ok) setModalMode(null);
  };

  const audienceLabel = (aud: RewardStoreItemRecord['targetAudience']) => {
    if (aud === 'employees') return mgr.audienceEmployees;
    if (aud === 'customers') return mgr.audienceCustomers;
    return mgr.audienceAll;
  };

  return (
    <div className="mt-5 space-y-5">
      {/* Header & Top Action Bar */}
      <div className="luxury-card flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
            {mgr.centerHeading}
          </h2>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
            {mgr.centerSubheading}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCategoryPanelOpen((v) => !v)}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E2DED5] px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-[#F5C518] dark:border-white/[0.12] dark:text-[#FFFFFF]"
          >
            <Layers className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <span>
              {locale === 'he'
                ? 'ניהול קטגוריות הטבות'
                : locale === 'ka'
                ? 'ბენეფიტების კატეგორიები'
                : 'Benefit Categories'}
              {' '}({orgCategories.length})
            </span>
          </button>
          <button
            type="button"
            disabled={!canCustomizeCatalog}
            onClick={() => openCreateModal()}
            className="btn-gold-luxury inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-xs disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{mgr.openAddBtn}</span>
          </button>
        </div>
      </div>

      {!canCustomizeCatalog && (
        <div className="luxury-card-gold flex items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
          <span>
            {locale === 'he'
              ? 'חבילת Starter כוללת את הקטלוג התקני לצפייה ומימוש בלבד. שדרגו ל-Growth או Enterprise ליצירה, עריכה והתאמה אישית של הטבות וקטגוריות.'
              : locale === 'ka'
              ? 'Starter გეგმა მოიცავს სტანდარტულ კატალოგს. პერსონალური ჯილდოებისა და კატეგორიების შესაქმნელად განაახლეთ Growth ან Enterprise გეგმაზე.'
              : 'Starter includes the standard rewards catalog. Upgrade to FOCUS Growth or Enterprise to create, edit, replace, or customize rewards and benefit categories.'}
          </span>
        </div>
      )}

      {/* Collapsible Corporate Benefit Categories Manager */}
      {categoryPanelOpen && (
        <section className="luxury-card rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                {locale === 'he'
                  ? 'קטגוריות הטבות ותמריצים ארגוניות'
                  : locale === 'ka'
                  ? 'კორპორაციული ბენეფიტების კატეგორიები'
                  : 'Corporate Benefit Categories'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {locale === 'he'
                  ? 'ניתן להתאים את 8 קטגוריות ברירת המחדל או ליצור קטגוריות ייעודיות לארגון.'
                  : locale === 'ka'
                  ? 'მართეთ სტანდარტული 8 კატეგორია ან დაამატეთ თქვენი ორგანიზაციის კატეგორიები.'
                  : 'Configure the 8 enterprise benefit categories or create custom categories for your organization.'}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {orgCategories.map((cat) => {
              const defaultTemplate = DEFAULT_ENTERPRISE_BENEFIT_CATEGORIES.find(
                (t) => t.name === cat.name || t.slug === cat.slug
              );
              const effectiveFunding =
                cat.defaultFundingType ??
                defaultTemplate?.defaultBenefitType ??
                'non_monetary_privilege';
              const effectiveRequiresOwner =
                cat.requiresOwnerApproval ??
                defaultTemplate?.requiresOwnerApprovalByDefault ??
                OWNER_APPROVAL_REQUIRED_CATEGORIES.has(cat.name);
              return (
                <div
                  key={cat.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-3 dark:border-white/[0.08] dark:bg-[#0A0A0A]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-slate-950 dark:text-[#FFFFFF]">
                        {localizeCategory(cat.name, locale)}
                      </p>
                      <span className="shrink-0 text-[10px] font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                        {cat.active ? mgr.statusActive : mgr.statusHidden}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      {localizeBenefitType(effectiveFunding, locale)}
                      {effectiveRequiresOwner
                        ? locale === 'he'
                          ? ' · דורש אישור בעל עסק'
                          : locale === 'ka'
                          ? ' · საჭიროებს მფლობელის დამტკიცებას'
                          : ' · Owner Approval Required'
                        : ''}
                    </p>
                  </div>
                <div className="mt-2.5 flex items-center justify-end gap-1.5 border-t border-[#E2DED5] pt-2 dark:border-white/[0.06]">
                  <button
                    type="button"
                    disabled={busy || !canCustomizeCatalog}
                    onClick={() => void updateRewardCategory(cat.id, { active: !cat.active })}
                    className="rounded-lg border border-[#E2DED5] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#F5C518] disabled:opacity-45 dark:border-white/[0.1] dark:text-[#A3A3A3]"
                  >
                    {cat.active ? ext.admin.hideBtn : ext.admin.showBtn}
                  </button>
                  {!cat.isDefault && canCustomizeCatalog && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void deleteRewardCategory(cat.id)}
                      className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-300"
                    >
                      {ext.admin.deleteBtn}
                    </button>
                  )}
                </div>
                </div>
              );
            })}
          </div>

          {canCustomizeCatalog && (
          <form
            onSubmit={handleCreateCategory}
            className="mt-4 grid grid-cols-1 gap-2.5 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08] sm:grid-cols-12"
          >
            <input
              type="text"
              required
              minLength={2}
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder={
                locale === 'he'
                  ? 'שם קטגוריה חדשה (לדוגמה: מענקי חנייה)'
                  : locale === 'ka'
                  ? 'ახალი კატეგორიის სახელი'
                  : 'New category name (e.g. Commuter & Parking)'
              }
              className="min-h-[38px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF] sm:col-span-4"
            />
            <select
              value={newCatFunding}
              onChange={(e) => setNewCatFunding(e.target.value as BenefitFundingType)}
              className="min-h-[38px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF] sm:col-span-3"
            >
              <option value="employer_funded">
                {localizeBenefitType('employer_funded', locale)}
              </option>
              <option value="third_party_voucher">
                {localizeBenefitType('third_party_voucher', locale)}
              </option>
              <option value="non_monetary_privilege">
                {localizeBenefitType('non_monetary_privilege', locale)}
              </option>
            </select>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#A3A3A3] sm:col-span-3">
              <input
                type="checkbox"
                checked={newCatApproval || newCatFunding === 'employer_funded'}
                disabled={newCatFunding === 'employer_funded'}
                onChange={(e) => setNewCatApproval(e.target.checked)}
                className="h-4 w-4 accent-[#F5C518]"
              />
              <span>
                {locale === 'he'
                  ? 'אישור בעל עסק'
                  : locale === 'ka'
                  ? 'მფლობელის დამტკიცება'
                  : 'Owner approval'}
              </span>
            </label>
            <button
              type="submit"
              disabled={busy || newCatName.trim().length < 2}
              className="btn-gold-luxury min-h-[38px] rounded-xl px-4 text-xs sm:col-span-2 disabled:opacity-50"
            >
              {locale === 'he' ? 'הוספת קטגוריה' : locale === 'ka' ? 'დამატება' : 'Add Category'}
            </button>
          </form>
          )}
        </section>
      )}

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <div className="luxury-card rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
            {mgr.kpiTotalRewards}
          </p>
          <p className="font-mono mt-1.5 text-2xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
            {kpiStats.total}
          </p>
        </div>
        <div className="luxury-card-gold rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-[#E8D59A]">
            {mgr.kpiActiveRewards}
          </p>
          <p className="font-mono mt-1.5 text-2xl font-extrabold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
            {kpiStats.active}
          </p>
        </div>
        <div className="luxury-card rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
            {mgr.kpiDisabledOrEmpty}
          </p>
          <p className="font-mono mt-1.5 text-2xl font-extrabold tabular-nums text-[#A88932] dark:text-[#E8D59A]">
            {kpiStats.inactiveOrEmpty}
          </p>
        </div>
        <div className="luxury-card rounded-2xl p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
            {mgr.kpiTotalRedemptions}
          </p>
          <p className="font-mono mt-1.5 text-2xl font-extrabold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
            {kpiStats.totalRedeemed}
          </p>
        </div>
      </div>

      {/* Stock Alerts & Popular Rewards */}
      {(lowStockItems.length > 0 || popularCatalogItems.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {lowStockItems.length > 0 && (
            <section className="luxury-card-gold rounded-2xl p-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                <h3 className="font-display text-xs font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {mgr.stockAlertsHeading}
                </h3>
              </div>
              <ul className="mt-2.5 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {lowStockItems.map((item) => (
                  <li key={`low-${item.id}`} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                    <span className="truncate font-semibold text-slate-800 dark:text-[#FFFFFF]">
                      {localizeRewardItem(item, locale).title}
                    </span>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {item.stock <= 0 ? ext.store.outOfStock : `${mgr.lowStockBadge} (${item.stock})`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {popularCatalogItems.length > 0 && (
            <section className="luxury-card rounded-2xl p-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                <h3 className="font-display text-xs font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {mgr.popularRewardsHeading}
                </h3>
              </div>
              <ul className="mt-2.5 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {popularCatalogItems.map((item) => (
                  <li key={`pop-${item.id}`} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                    <span className="truncate font-semibold text-slate-800 dark:text-[#FFFFFF]">
                      {localizeRewardItem(item, locale).title}
                    </span>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {redemptionCountMap[item.id] ?? 0} {mgr.redeemedCountLabel}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* Filter & Multi-Select Toolbar */}
      <div className="luxury-card rounded-2xl p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-[#A3A3A3]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={mgr.searchPlaceholder}
              className="min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] ps-9 pe-3 text-xs text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF] lg:col-span-3"
          >
            <option value="ALL">{ext.store.categoryAll}</option>
            {defaultCategoriesForDomain.map((cat) => (
              <option key={cat} value={cat}>
                {localizeCategory(cat, locale)}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as 'all' | 'active' | 'hidden' | 'out' | 'archived'
              )
            }
            className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF] lg:col-span-2"
          >
            <option value="all">{mgr.statusAll}</option>
            <option value="active">{mgr.statusActive}</option>
            <option value="hidden">{mgr.statusHidden}</option>
            <option value="out">{mgr.statusOutOfStock}</option>
            <option value="archived">{mgr.archivedFilterLabel}</option>
          </select>

          <select
            value={audienceFilter}
            onChange={(e) =>
              setAudienceFilter(
                e.target.value as 'all' | 'employees' | 'customers'
              )
            }
            className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF] lg:col-span-3"
          >
            <option value="all">{mgr.audienceAll}</option>
            <option value="employees">{mgr.audienceEmployees}</option>
            <option value="customers">{mgr.audienceCustomers}</option>
          </select>
        </div>

        {/* Selection Bar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DED5] pt-3 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSelectAllFiltered}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E2DED5] px-2.5 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
            >
              <CheckSquare className="h-3.5 w-3.5 text-[#8B6D1B] dark:text-[#FFE26A]" />
              <span>{mgr.selectAllBtn}</span>
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedIds([]);
                  setConfirmBulkDelete(false);
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-slate-500 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06]"
              >
                {mgr.clearSelectionBtn}
              </button>
            )}
          </div>

          {selectedIds.length > 0 && canCustomizeCatalog && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {selectedIds.length} {mgr.selectedCountLabel}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBulkAction('activate')}
                className="btn-gold-luxury min-h-[34px] rounded-lg px-3 text-xs"
              >
                {mgr.bulkActivateBtn}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBulkAction('deactivate')}
                className="min-h-[34px] rounded-lg border border-[#E2DED5] px-3 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06]"
              >
                {mgr.bulkDeactivateBtn}
              </button>
              {confirmBulkDelete ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBulkAction('delete')}
                    className="min-h-[34px] rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    {ext.admin.confirmDeleteItem}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(false)}
                    className="min-h-[34px] rounded-lg border border-[#E2DED5] px-2.5 text-xs font-semibold text-slate-600 dark:border-white/[0.12] dark:text-[#A3A3A3]"
                  >
                    {ext.teacher.cancelBtn}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmBulkDelete(true)}
                  className="min-h-[34px] rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  {mgr.bulkDeleteBtn}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Rewards Cards Grid */}
      {filteredItems.length === 0 ? (
        <div className="luxury-card rounded-2xl p-10 text-center">
          <Package className="mx-auto h-9 w-9 text-slate-300 dark:text-[#A3A3A3]/40" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-slate-600 dark:text-[#A3A3A3]">
            {mgr.noMatchingRewards}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredItems.map((item) => {
            const localItem = localizeRewardItem(item, locale);
            const provider = localizeProviderType(item.providerType, item.fulfillmentType, locale);
            const confirmingDelete = confirmDeleteId === item.id;
            const isSelected = selectedIds.includes(item.id);
            const redeemedCount = redemptionCountMap[item.id] ?? 0;

            return (
              <article
                key={item.id}
                className={`flex flex-col justify-between gap-3 rounded-2xl p-4 transition-all ${
                  isSelected
                    ? 'luxury-card-gold ring-1 ring-[#F5C518]/40'
                    : 'luxury-card'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => toggleCardSelection(item.id)}
                    aria-label={localItem.title}
                    className="mt-1 shrink-0 rounded-md p-0.5 text-slate-400 hover:text-[#8B6D1B] dark:text-[#A3A3A3] dark:hover:text-[#FFE26A]"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4.5 w-4.5 text-[#8B6D1B] dark:text-[#FFE26A]" />
                    ) : (
                      <Square className="h-4.5 w-4.5" />
                    )}
                  </button>

                  <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-[#E2DED5] bg-[#F7F6F2] dark:border-white/[0.08] dark:bg-[#0A0A0A]">
                    <RewardThumb
                      src={localItem.imageUrl}
                      alt={localItem.title}
                      category={localItem.category}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-1 text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                        {localItem.title}
                      </h3>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          item.archived
                            ? 'bg-[#F7F6F2] text-slate-700 dark:bg-white/[0.06] dark:text-[#A3A3A3]'
                            : !item.active
                            ? 'bg-[#F7F6F2] text-slate-600 dark:bg-white/[0.06] dark:text-[#A3A3A3]'
                            : item.stock <= 0
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                            : 'bg-[#D4AF37]/15 text-[#8B6D1B] dark:border dark:border-[#F5C518]/25 dark:bg-[#F5C518]/12 dark:text-[#FFE26A]'
                        }`}
                      >
                        {item.archived
                          ? mgr.archivedBadge
                          : localizeStatus(
                              !item.active ? 'hidden' : item.stock <= 0 ? 'out_of_stock' : 'active',
                              locale
                            )}
                      </span>
                    </div>

                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                      {localItem.description}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      <span className="font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        {item.coinCost} {ext.store.coinsUnit}
                      </span>
                      <span className="tabular-nums">
                        {ext.admin.stockShortLabel}: <strong className="text-slate-900 dark:text-[#FFFFFF]">{item.stock}</strong>
                      </span>
                      <span className="tabular-nums">
                        {redeemedCount} {mgr.redeemedCountLabel}
                      </span>
                      <span>{localItem.category}</span>
                      {typeof item.perUserLimit === 'number' && item.perUserLimit > 0 && (
                        <span>· {ext.store.perUserLimitBadge.replace('{n}', String(item.perUserLimit))}</span>
                      )}
                      {item.exclusive && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                          <Star className="h-3 w-3 fill-[#F5C518] text-[#F5C518]" />
                          {ext.store.exclusiveLabel}
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3" aria-hidden="true" />
                        {audienceLabel(item.targetAudience)}
                      </span>
                      {item.allowedStructureIds && item.allowedStructureIds.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-[#8B6D1B] dark:text-[#FFE26A]">
                          <Layers className="h-3 w-3" aria-hidden="true" />
                          {item.allowedStructureIds
                            .map((sid) => structureNameById.get(sid) ?? sid)
                            .join(', ')}
                        </span>
                      )}
                      <span>· {localizeBenefitType(item.benefitType, locale)}</span>
                      {typeof item.recordedCostUsd === 'number' && item.recordedCostUsd > 0 && (
                        <span className="font-mono font-semibold text-slate-700 dark:text-[#E8D59A]">
                          · ${item.recordedCostUsd.toFixed(2)}
                        </span>
                      )}
                      {item.requiresApproval && (
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            item.employerApproved
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-[#F5C518]'
                          }`}
                        >
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          {item.employerApproved
                            ? locale === 'he'
                              ? 'אושר בידי בעל העסק'
                              : locale === 'ka'
                              ? 'დამტკიცებულია მფლობელის მიერ'
                              : 'Owner Approved'
                            : locale === 'he'
                            ? 'ממתין לאישור בעל העסק'
                            : locale === 'ka'
                            ? 'ელოდება მფლობელის დამტკიცებას'
                            : 'Awaiting Owner Approval'}
                        </span>
                      )}
                      <span>· {provider.badge}</span>
                      {item.availableFrom && (
                        <span>
                          · {ext.store.scheduledForPrefix} {formatLocaleDate(item.availableFrom, locale)}
                        </span>
                      )}
                      {item.expiresAt && (
                        <span>
                          · {ext.store.expiresLabel}: {formatLocaleDate(item.expiresAt, locale)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[#E2DED5] pt-2.5 dark:border-white/[0.08]">
                  {isBusinessOwner && item.requiresApproval && !item.archived && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void setBenefitOwnerApproval(item.id, !item.employerApproved)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        item.employerApproved
                          ? 'border border-amber-300/60 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-[#F5C518]/30 dark:bg-[#F5C518]/10 dark:text-[#FFE26A]'
                          : 'btn-gold-luxury'
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {item.employerApproved
                          ? locale === 'he'
                            ? 'ביטול אישור בעל עסק'
                            : locale === 'ka'
                            ? 'დამტკიცების გაუქმება'
                            : 'Revoke Approval'
                          : locale === 'he'
                          ? 'אישור הטבה כבעל עסק'
                          : locale === 'ka'
                          ? 'დამტკიცება (მფლობელი)'
                          : 'Approve as Owner'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy || !canCustomizeCatalog}
                    onClick={() => void updateStoreItem(item.id, { stock: item.stock + 5 })}
                    className="rounded-lg border border-[#E2DED5] px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] disabled:opacity-45 dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                  >
                    {ext.admin.addFiveStockBtn}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !canCustomizeCatalog}
                    onClick={() => openEditModal(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2DED5] px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] disabled:opacity-45 dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>{ext.admin.editBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || !canCustomizeCatalog}
                    onClick={() => openReplaceModal(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#A88932]/40 bg-[#D4AF37]/10 px-2.5 py-1 text-xs font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/20 disabled:opacity-45 dark:border-[#F5C518]/30 dark:bg-[#F5C518]/10 dark:text-[#FFE26A] dark:hover:bg-[#F5C518]/20"
                  >
                    <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                    <span>{ext.admin.replaceBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || !canCustomizeCatalog}
                    onClick={() => openCreateModal(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2DED5] px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] disabled:opacity-45 dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                    title={ext.admin.duplicateBtn}
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>{ext.admin.duplicateBtn}</span>
                  </button>
                  {!item.archived && (
                    <button
                      type="button"
                      disabled={busy || !canCustomizeCatalog}
                      onClick={() => void updateStoreItem(item.id, { active: !item.active })}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-45 ${
                        item.active
                          ? 'bg-slate-800 text-white hover:bg-slate-700 dark:border dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#FFFFFF] dark:hover:bg-white/[0.1]'
                          : 'btn-gold-luxury'
                      }`}
                    >
                      {item.active ? (
                        <>
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                          <span>{ext.admin.hideBtn}</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          <span>{ext.admin.showBtn}</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy || !canCustomizeCatalog}
                    onClick={() => void updateStoreItem(item.id, { archived: !item.archived })}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2DED5] px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] disabled:opacity-45 dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                  >
                    {item.archived ? (
                      <>
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>{mgr.restoreBtn}</span>
                      </>
                    ) : (
                      <>
                        <Archive className="h-3 w-3" aria-hidden="true" />
                        <span>{mgr.archiveBtn}</span>
                      </>
                    )}
                  </button>
                  {confirmingDelete && canCustomizeCatalog ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          void deleteStoreItem(item.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                      >
                        {ext.admin.confirmDeleteItem}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-[#E2DED5] px-2 py-1 text-xs font-semibold text-slate-600 dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06]"
                      >
                        {ext.teacher.cancelBtn}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || !canCustomizeCatalog}
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-45 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>{ext.admin.deleteBtn}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Catalog Change History & Recent Redemptions Split Panel */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="luxury-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
              {mgr.changeHistoryHeading}
            </h3>
          </div>
          {storeAuditLogs.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">{mgr.noHistoryNote}</p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
              {storeAuditLogs.map((log) => {
                const localLog = localizeAuditLog(log, locale);
                return (
                  <li key={log.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-[#FFFFFF]">
                        {localLog.action}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-[#A3A3A3]">
                        {localLog.summary}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400 dark:text-[#A3A3A3]">
                      {formatLocaleDateTime(log.createdAt, locale)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="luxury-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.admin.tabRedemptions}
            </h3>
          </div>
          {workspace.orgRedemptions.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.store.emptyPurchases}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
              {workspace.orgRedemptions.slice(0, 6).map((ord) => {
                const localOrd = localizeRedemption(ord, locale);
                return (
                  <li key={ord.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="aspect-[4/3] w-14 shrink-0 overflow-hidden rounded-lg border border-[#E2DED5] bg-[#0A0A0A] dark:border-white/[0.08]">
                        {localOrd.rewardImageUrl ? (
                          <img
                            src={localOrd.rewardImageUrl}
                            alt={localOrd.rewardTitle}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#8B6D1B] dark:text-[#FFE26A]">
                            <Tag className="h-4 w-4 opacity-70" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-[#FFFFFF]">
                          {localOrd.rewardTitle}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                          {ord.userName} ·{' '}
                          <span dir="ltr" className="font-mono">
                            {ord.redemptionCode}
                          </span>{' '}
                          · {localizeStatus(ord.status, locale)}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      -{ord.coinCost}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Unified Create / Edit / Replace Reward Modal */}
      {modalMode && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
        >
          <form
            onSubmit={handleSubmitModal}
            className="luxury-card-gold max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E2DED5] pb-3.5 dark:border-white/[0.08]">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {modalMode.type === 'create'
                    ? ext.admin.addRewardTitle
                    : modalMode.type === 'edit'
                    ? `${ext.admin.editBtn}: ${localizeRewardItem(modalMode.item, locale).title}`
                    : mgr.replaceModalTitle}
                </h3>
                {modalMode.type === 'replace' && (
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
                    {mgr.replaceModalHint}{' '}
                    <strong>
                      {mgr.replacingLabel} {localizeRewardItem(modalMode.item, locale).title}
                    </strong>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label={ext.auth.closeAria}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Image Upload + Preview + Presets */}
              <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3.5 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
                <p className="text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                  {mgr.imageSectionLabel}
                </p>
                <div className="mt-2.5 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="h-24 w-32 shrink-0 overflow-hidden rounded-xl border border-[#E2DED5] bg-white dark:border-white/[0.1] dark:bg-[#121212]">
                    <RewardThumb
                      src={formImageUrl}
                      alt={formTitle || ext.admin.rewardTitlePlaceholder}
                      category={customCategory || formCategory}
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={(e) => void handleImageUpload(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="btn-gold-luxury inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{mgr.uploadImageBtn}</span>
                      </button>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        {mgr.presetGalleryLabel}
                      </span>
                    </div>
                    <input
                      type="text"
                      dir={formImageUrl.startsWith('data:') ? undefined : 'ltr'}
                      value={formImageUrl.startsWith('data:') ? '' : formImageUrl}
                      onChange={(e) => setFormImageUrl(e.target.value)}
                      placeholder={
                        formImageUrl.startsWith('data:')
                          ? mgr.uploadedPhotoAttached
                          : mgr.imageUrlPlaceholder
                      }
                      className="min-h-[36px] w-full rounded-lg border border-[#E2DED5] bg-white px-3 font-mono text-xs text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#121212] dark:text-[#FFFFFF]"
                    />
                    {uploadError && (
                      <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {uploadError}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {PRESET_GALLERY_IMAGES.map((preset) => {
                    const selected = formImageUrl === preset.src;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setFormImageUrl(preset.src)}
                        className={`relative h-11 w-14 overflow-hidden rounded-lg border transition-all ${
                          selected
                            ? 'border-[#F5C518] ring-2 ring-[#F5C518]/40'
                            : 'border-[#E2DED5] opacity-80 hover:opacity-100 dark:border-white/[0.1]'
                        }`}
                        title={localizeCategory(preset.cat, locale)}
                      >
                        <img
                          src={preset.src}
                          alt={preset.cat}
                          className="h-full w-full object-cover"
                        />
                        {selected && (
                          <span className="absolute inset-0 flex items-center justify-center bg-[#050505]/65 text-[#FFE26A]">
                            <Check className="h-4 w-4" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title + Description */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.rewardTitlePlaceholder} *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder={ext.admin.rewardTitlePlaceholder}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.rewardDescPlaceholder}
                  </label>
                  <textarea
                    rows={2}
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    placeholder={ext.admin.rewardDescPlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 py-2 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
              </div>

              {/* Category + Custom Category */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.categoryLabel}
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    {defaultCategoriesForDomain.map((catKey) => (
                      <option key={catKey} value={catKey}>
                        {localizeCategory(catKey, locale)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {mgr.customCategoryPlaceholder}
                  </label>
                  <input
                    type="text"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder={mgr.customCategoryPlaceholder}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
              </div>

              {/* Custom Pricing + Quick Presets + Stock + Expiry */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.coinsFieldLabel} ({ext.store.coinsUnit}) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={1000000}
                    value={formCost}
                    onChange={(e) => setFormCost(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm font-bold tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {QUICK_PRICE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setFormCost(String(preset))}
                        className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums transition-colors ${
                          Number(formCost) === preset
                            ? 'btn-gold-luxury'
                            : 'bg-[#F7F6F2] text-slate-600 hover:bg-[#E2DED5] dark:border dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                        }`}
                      >
                        {preset.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.stockFieldLabel} *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.store.expiresLabel}
                  </label>
                  <input
                    type="date"
                    value={formExpiresAt}
                    onChange={(e) => setFormExpiresAt(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-2.5 font-mono text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
              </div>

              {modalMode.type !== 'replace' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {mgr.availableFromLabel}
                    </label>
                    <input
                      type="date"
                      value={formAvailableFrom}
                      onChange={(e) => setFormAvailableFrom(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-2.5 font-mono text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {mgr.perUserLimitLabel}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={formPerUserLimit}
                      onChange={(e) => setFormPerUserLimit(e.target.value)}
                      placeholder="1"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                  </div>
                </div>
              )}

              {/* Funding Type + Optional Recorded Employer Cost (USD) */}
              {modalMode.type !== 'replace' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {locale === 'he'
                        ? 'סוג מימון ההטבה'
                        : locale === 'ka'
                        ? 'დაფინანსების ტიპი'
                        : 'Benefit Funding Classification'}
                    </label>
                    <select
                      value={formBenefitType}
                      onChange={(e) => {
                        const next = e.target.value as BenefitFundingType;
                        setFormBenefitType(next);
                        if (next === 'employer_funded') setFormRequiresApproval(true);
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    >
                      <option value="employer_funded">
                        {localizeBenefitType('employer_funded', locale)}
                      </option>
                      <option value="third_party_voucher">
                        {localizeBenefitType('third_party_voucher', locale)}
                      </option>
                      <option value="non_monetary_privilege">
                        {localizeBenefitType('non_monetary_privilege', locale)}
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {locale === 'he'
                        ? 'עלות מעסיק מתועדת (USD, אופציונלי)'
                        : locale === 'ka'
                        ? 'დამსაქმებლის რეალური ხარჯი (USD, არასავალდებულო)'
                        : 'Recorded Employer Cost (USD, optional)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={formRecordedCostUsd}
                      onChange={(e) => setFormRecordedCostUsd(e.target.value)}
                      placeholder={
                        locale === 'he'
                          ? 'ניתן להשאיר ריק עבור הטבה ללא עלות כספית'
                          : locale === 'ka'
                          ? 'დატოვეთ ცარიელი არაფინანსური ბენეფიტისთვის'
                          : 'Leave blank for non-monetary privilege'
                      }
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                  </div>
                </div>
              )}

              {/* Audience + Provider */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {mgr.audienceLabel}
                  </label>
                  <select
                    value={formAudience}
                    onChange={(e) =>
                      setFormAudience(
                        e.target.value as RewardStoreItemRecord['targetAudience']
                      )
                    }
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="all">{mgr.audienceAll}</option>
                    <option value="employees">{mgr.audienceEmployees}</option>
                    <option value="customers">{mgr.audienceCustomers}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.providerLabel}
                  </label>
                  <select
                    value={formProvider}
                    onChange={(e) => setFormProvider(e.target.value as RewardProviderType)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="organization">{ext.admin.providerOrgOption}</option>
                    <option value="external_partner">{ext.admin.providerPartnerOption}</option>
                    <option value="demo_preview">{ext.admin.providerDemoOption}</option>
                  </select>
                </div>
              </div>

              {/* Team / Department Visibility Scoping */}
              {workspace.structures.length > 0 && (
                <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
                  <p className="text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {mgr.classroomAccessLabel}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {workspace.structures.map((st) => {
                      const checked = formStructures.includes(st.id);
                      return (
                        <label
                          key={st.id}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            checked
                              ? 'border-[#F5C518] bg-[#D4AF37]/10 text-[#8B6D1B] dark:border-[#F5C518]/50 dark:bg-[#F5C518]/15 dark:text-[#FFE26A]'
                              : 'border-[#E2DED5] bg-white text-slate-700 dark:border-white/[0.08] dark:bg-[#121212] dark:text-[#A3A3A3]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStructureSelection(st.id)}
                            className="h-3.5 w-3.5 accent-[#F5C518]"
                          />
                          <span>{localizeStructureName(st, locale)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Employee-Level Eligibility Scoping (Optional) */}
              {modalMode.type !== 'replace' && workspace.adminUsers.length > 0 && (
                <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
                  <p className="text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {locale === 'he'
                      ? 'הגבלת זכאות לעובדים מסוימים (אופציונלי — ריק = פתוח לכולם)'
                      : locale === 'ka'
                      ? 'თანამშრომელთა ინდივიდუალური წვდომა (არასავალდებულო — ცარიელი = ყველასთვის)'
                      : 'Restrict Eligibility to Specific Employees (optional — leave unchecked for all)'}
                  </p>
                  <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {workspace.adminUsers
                      .filter((u) => u.status === 'active')
                      .map((emp) => {
                        const checked = formAllowedUsers.includes(emp.id);
                        return (
                          <label
                            key={emp.id}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                              checked
                                ? 'border-[#F5C518] bg-[#D4AF37]/10 text-[#8B6D1B] dark:border-[#F5C518]/50 dark:bg-[#F5C518]/15 dark:text-[#FFE26A]'
                                : 'border-[#E2DED5] bg-white text-slate-700 dark:border-white/[0.08] dark:bg-[#121212] dark:text-[#A3A3A3]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUserSelection(emp.id)}
                              className="h-3 w-3 accent-[#F5C518]"
                            />
                            <span>{emp.displayName}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Terms + Exclusive + Featured */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {ext.store.termsLabel}
                </label>
                <input
                  type="text"
                  value={formTerms}
                  onChange={(e) => setFormTerms(e.target.value)}
                  placeholder={ext.admin.termsPlaceholder}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={formExclusive}
                    onChange={(e) => setFormExclusive(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{ext.admin.exclusiveToggleLabel}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={formFeatured}
                    onChange={(e) => setFormFeatured(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-[#F5C518]" />
                    {ext.store.filterFeatured}
                  </span>
                </label>
                {modalMode.type !== 'replace' && (
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#A3A3A3]">
                    <input
                      type="checkbox"
                      checked={
                        formRequiresApproval ||
                        formBenefitType === 'employer_funded' ||
                        OWNER_APPROVAL_REQUIRED_CATEGORIES.has(customCategory.trim() || formCategory)
                      }
                      disabled={
                        formBenefitType === 'employer_funded' ||
                        OWNER_APPROVAL_REQUIRED_CATEGORIES.has(customCategory.trim() || formCategory)
                      }
                      onChange={(e) => setFormRequiresApproval(e.target.checked)}
                      className="h-4 w-4 accent-[#F5C518]"
                    />
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#F5C518]" />
                      {locale === 'he'
                        ? 'נדרש אישור בעל עסק לפני מימוש'
                        : locale === 'ka'
                        ? 'საჭიროებს ბიზნესის მფლობელის დამტკიცებას'
                        : 'Require Business Owner approval before claims'}
                    </span>
                  </label>
                )}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2.5 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="min-h-[40px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
              >
                {ext.teacher.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-gold-luxury min-h-[40px] rounded-xl px-5 text-xs font-semibold disabled:opacity-50"
              >
                {modalMode.type === 'create'
                  ? ext.admin.createRewardBtn
                  : modalMode.type === 'edit'
                  ? ext.admin.saveBtn
                  : mgr.confirmReplaceBtn}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
