import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  FileText,
  History,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import type { InvitationDetails } from '../../services/focusApiClient';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import { ENTERPRISE_COPY } from '../../i18n/enterpriseCopy';
import {
  formatLocaleDate,
  formatLocaleDateTime,
  localizeOrganization,
  localizeStatus,
  localizeSubscriptionHistoryAction,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import type {
  EnrichedSubscriptionItem,
  SubscriptionBillingCycle,
  SubscriptionDashboardBundle,
  SubscriptionPlanTier,
  SubscriptionStatus,
} from '../../server/types';
import {
  AreaLineChart,
  ChartCard,
  DonutBreakdownChart,
  GroupedBarChart,
} from '../analytics/InteractiveCharts';

type StatusFilter =
  | 'all'
  | 'active'
  | 'suspended'
  | 'expired'
  | 'cancelled'
  | 'pending_payment'
  | 'ending_soon';

type InspectorTab = 'controls' | 'payments' | 'contracts' | 'history';

type CriticalActionKind =
  | 'suspend'
  | 'block_access'
  | 'cancel'
  | 'end_contract'
  | 'mark_unpaid'
  | 'reactivate'
  | 'activate'
  | 'unblock_access';

function statusToneClasses(status: SubscriptionStatus, blocked: boolean): string {
  if (status === 'suspended' || status === 'cancelled' || blocked) {
    return 'text-rose-700 dark:text-rose-400';
  }
  if (status === 'expired') {
    return 'text-rose-700 dark:text-rose-400';
  }
  if (status === 'pending_payment' || status === 'grace_period') {
    return 'text-[#A88932] dark:text-[#FFE26A]';
  }
  return 'text-[#8B6D1B] dark:text-[#FFE26A]';
}

function addMonthsIsoDate(baseDateStr: string, cycle: SubscriptionBillingCycle): string {
  const base = new Date(baseDateStr || Date.now());
  const d = Number.isFinite(base.getTime()) ? base : new Date();
  const days = cycle === 'annual' ? 365 : cycle === 'quarterly' ? 90 : 30;
  return new Date(d.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

export function SubscriptionManagementView() {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const ent = ENTERPRISE_COPY[locale];
  const subCopy = ext.subscriptions;

  const {
    workspace,
    busy,
    formatMoney,
    effectivePlanCatalog,
    fetchSubscriptionDashboard,
    createBusinessSubscription,
    runSubscriptionExpirationChecks,
    performSubscriptionAction,
    renewBusinessSubscription,
    deleteBusinessSubscription,
  } = useFocusApp();

  const isOwner = workspace?.currentUser.role === 'platform:platform_admin';

  const [bundle, setBundle] = useState<SubscriptionDashboardBundle | null>(null);
  const [loadingSub, setLoadingSub] = useState(false);
  const [localBanner, setLocalBanner] = useState<string | null>(null);
  const [createdInvitation, setCreatedInvitation] = useState<InvitationDetails | null>(null);

  const [period, setPeriod] = useState<'monthly' | 'quarterly' | 'yearly'>('monthly');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Inspector Modal
  const [inspectedOrgId, setInspectedOrgId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('controls');

  // Plan Edit Form (inside Inspector)
  const [editPlanName, setEditPlanName] = useState('');
  const [editPlanTier, setEditPlanTier] = useState<SubscriptionPlanTier>('enterprise');
  const [editCycle, setEditCycle] = useState<SubscriptionBillingCycle>('monthly');
  const [editMonthlyPrice, setEditMonthlyPrice] = useState('899');
  const [editSeatLimit, setEditSeatLimit] = useState('350');

  // Lifecycle Settings Form (inside Inspector)
  const [ruleBlockUnpaid, setRuleBlockUnpaid] = useState(true);
  const [ruleManualRenewal, setRuleManualRenewal] = useState(false);
  const [ruleNotifications, setRuleNotifications] = useState(true);
  const [ruleGraceDays, setRuleGraceDays] = useState('7');

  // Schedule Cancel / Grace / Extend Inputs
  const [scheduleCancelDate, setScheduleCancelDate] = useState(() =>
    new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)
  );
  const [graceInputDays, setGraceInputDays] = useState('14');
  const [extendInputDays, setExtendInputDays] = useState('30');

  // Create Subscription Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [cOrgName, setCOrgName] = useState('');
  const cDomain = 'work' as const;
  const [cAdminName, setCAdminName] = useState('');
  const [cAdminEmail, setCAdminEmail] = useState('');
  const [cAdminPassword, setCAdminPassword] = useState('');
  const [cPhone, setCPhone] = useState('+1-555-0190');
  const [cPlanName, setCPlanName] = useState('FOCUS Rewards Enterprise');
  const [cPlanTier, setCPlanTier] = useState<SubscriptionPlanTier>('enterprise');
  const [cCycle, setCCycle] = useState<SubscriptionBillingCycle>('annual');
  const [cMonthlyPrice, setCMonthlyPrice] = useState('899');
  const [cSeatLimit, setCSeatLimit] = useState('350');
  const [cStartDate, setCStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cEndDate, setCEndDate] = useState(() =>
    addMonthsIsoDate(new Date().toISOString().slice(0, 10), 'annual')
  );
  const [cInitialStatus, setCInitialStatus] = useState<SubscriptionStatus>('active');
  const [cPaymentStatus, setCPaymentStatus] = useState<'paid' | 'pending' | 'overdue'>('paid');
  const [cBlockUnpaid, setCBlockUnpaid] = useState(true);
  const [cAutoRenew, setCAutoRenew] = useState(true);
  const [cNotes, setCNotes] = useState('');

  // Renew Subscription Modal
  const [renewTarget, setRenewTarget] = useState<EnrichedSubscriptionItem | null>(null);
  const [rStartDate, setRStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rEndDate, setREndDate] = useState(() =>
    addMonthsIsoDate(new Date().toISOString().slice(0, 10), 'annual')
  );
  const [rPlanName, setRPlanName] = useState('');
  const [rPlanTier, setRPlanTier] = useState<SubscriptionPlanTier>('enterprise');
  const [rCycle, setRCycle] = useState<SubscriptionBillingCycle>('annual');
  const [rMonthlyPrice, setRMonthlyPrice] = useState('899');
  const [rSeatLimit, setRSeatLimit] = useState('350');
  const [rPaymentConfirmed, setRPaymentConfirmed] = useState(true);
  const [rPaymentMethod, setRPaymentMethod] = useState<
    'card' | 'wire_transfer' | 'invoice_net30' | 'manual_entry'
  >('card');
  const [rAutoRenew, setRAutoRenew] = useState(true);
  const [rManualRenewal, setRManualRenewal] = useState(false);
  const [rGraceDays, setRGraceDays] = useState('7');
  const [rTerms, setRTerms] = useState('');
  const [rReason, setRReason] = useState('');

  // Action Confirmation Modal
  const [confirmState, setConfirmState] = useState<{
    orgId: string;
    orgName: string;
    action: CriticalActionKind;
    requiresReason: boolean;
    label: string;
  } | null>(null);
  const [confirmReason, setConfirmReason] = useState('');
  const [confirmStepUpPassword, setConfirmStepUpPassword] = useState('');

  // Permanent Delete Modal
  const [deleteTarget, setDeleteTarget] = useState<{ orgId: string; orgName: string } | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteStepUpPassword, setDeleteStepUpPassword] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!isOwner) return;
    setLoadingSub(true);
    const data = await fetchSubscriptionDashboard({
      status: statusFilter,
      search: searchQuery.trim() || undefined,
      period,
    });
    if (data) setBundle(data);
    setLoadingSub(false);
  }, [fetchSubscriptionDashboard, isOwner, period, searchQuery, statusFilter]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const inspectedItem =
    bundle?.items.find((i) => i.subscription.organizationId === inspectedOrgId) ?? null;

  useEffect(() => {
    if (!inspectedItem) return;
    const s = inspectedItem.subscription;
    setEditPlanName(s.planName);
    setEditPlanTier(s.planTier);
    setEditCycle(s.billingCycle);
    setEditMonthlyPrice(String(s.monthlyPriceUsd));
    setEditSeatLimit(String(s.seatLimit));
    setRuleBlockUnpaid(s.blockWhenUnpaid);
    setRuleManualRenewal(s.manualRenewalRequired);
    setRuleNotifications(s.expirationNotificationsEnabled);
    setRuleGraceDays(String(s.gracePeriodDays));
  }, [inspectedItem?.subscription.organizationId, inspectedItem?.subscription.updatedAt]);

  if (!workspace || !isOwner) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="luxury-card rounded-2xl p-8 text-center">
          <Shield className="mx-auto h-10 w-10 text-[#8B6D1B] dark:text-[#FFE26A]" />
          <h1 className="font-display mt-3 text-xl font-bold text-slate-950 dark:text-[#FFFFFF]">
            {subCopy.permissionTitle}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {subCopy.permissionBody}
          </p>
        </div>
      </div>
    );
  }

  const openRenewModal = (item: EnrichedSubscriptionItem) => {
    const s = item.subscription;
    const today = new Date().toISOString().slice(0, 10);
    setRenewTarget(item);
    setRStartDate(today);
    setRCycle(s.billingCycle);
    setREndDate(addMonthsIsoDate(today, s.billingCycle));
    setRPlanName(s.planName);
    setRPlanTier(s.planTier);
    setRMonthlyPrice(String(s.monthlyPriceUsd));
    setRSeatLimit(String(s.seatLimit));
    setRPaymentConfirmed(true);
    setRPaymentMethod('card');
    setRAutoRenew(s.autoRenew);
    setRManualRenewal(s.manualRenewalRequired);
    setRGraceDays(String(s.gracePeriodDays));
    setRTerms('');
    setRReason('');
  };

  const handleRunExpirationCheck = async () => {
    setLocalBanner(null);
    const updated = await runSubscriptionExpirationChecks();
    if (updated) {
      setBundle(updated);
      setLocalBanner(subCopy.checkCompletedNotice);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createBusinessSubscription({
      organizationName: cOrgName,
      domain: cDomain,
      adminName: cAdminName,
      adminEmail: cAdminEmail,
      adminPassword: cAdminPassword.trim() || undefined,
      contactPhone: cPhone,
      planName: cPlanName,
      planTier: cPlanTier,
      billingCycle: cCycle,
      monthlyPriceUsd: Number(cMonthlyPrice) || 0,
      seatLimit: Number(cSeatLimit) || 50,
      startDate: cStartDate,
      endDate: cEndDate,
      status: cInitialStatus,
      paymentStatus: cPaymentStatus,
      blockWhenUnpaid: cBlockUnpaid,
      autoRenew: cAutoRenew,
      notes: cNotes,
    });
    if (res) {
      setBundle(res.dashboard);
      setCreatedInvitation(res.invitation ?? null);
      setCreateOpen(false);
      setCOrgName('');
      setCAdminName('');
      setCAdminEmail('');
      setCAdminPassword('');
      setCNotes('');
    }
  };

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    const updated = await renewBusinessSubscription(renewTarget.subscription.organizationId, {
      startDate: rStartDate,
      endDate: rEndDate,
      planName: rPlanName,
      planTier: rPlanTier,
      billingCycle: rCycle,
      monthlyPriceUsd: Number(rMonthlyPrice) || 0,
      seatLimit: Number(rSeatLimit) || 50,
      paymentConfirmed: rPaymentConfirmed,
      paymentMethod: rPaymentMethod,
      autoRenew: rAutoRenew,
      manualRenewalRequired: rManualRenewal,
      gracePeriodDays: Number(rGraceDays) || 7,
      termsSummary: rTerms || undefined,
      reason: rReason || undefined,
    });
    if (updated) {
      setBundle(updated);
      setRenewTarget(null);
    }
  };

  const handleConfirmCritical = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmState) return;
    const updated = await performSubscriptionAction(confirmState.orgId, {
      action: confirmState.action,
      reason: confirmReason.trim() || undefined,
      stepUpPassword: confirmStepUpPassword.trim() || undefined,
    });
    if (updated) {
      setBundle(updated);
      setConfirmState(null);
      setConfirmReason('');
      setConfirmStepUpPassword('');
    }
  };

  const handleDeletePermanent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    const updated = await deleteBusinessSubscription(
      deleteTarget.orgId,
      deleteConfirmName,
      deleteReason,
      deleteStepUpPassword.trim() || undefined
    );
    if (updated) {
      setBundle(updated);
      setDeleteTarget(null);
      setInspectedOrgId(null);
      setDeleteConfirmName('');
      setDeleteReason('');
      setDeleteStepUpPassword('');
    }
  };

  const kpis = bundle?.analytics.kpis;
  const charts = bundle?.analytics.charts;

  const filterTabs: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: subCopy.filterAll },
    { id: 'active', label: subCopy.filterActive },
    { id: 'suspended', label: subCopy.filterSuspended },
    { id: 'expired', label: subCopy.filterExpired },
    { id: 'cancelled', label: subCopy.filterCancelled },
    { id: 'pending_payment', label: subCopy.filterPendingPayment },
    { id: 'ending_soon', label: subCopy.filterEndingSoon },
  ];

  const kpiCards = kpis
    ? [
        { label: subCopy.kpiActiveBusinesses, value: String(kpis.activeBusinesses), tone: 'emerald' },
        { label: subCopy.kpiSuspended, value: String(kpis.suspendedSubscriptions), tone: 'rose' },
        { label: subCopy.kpiExpired, value: String(kpis.expiredSubscriptions), tone: 'rose' },
        { label: subCopy.kpiEndingSoon, value: String(kpis.endingSoonCount), tone: 'amber' },
        { label: subCopy.kpiNewSubs, value: String(kpis.newSubscriptionsInPeriod), tone: 'slate' },
        { label: subCopy.kpiRenewalRate, value: `${kpis.renewalRatePct}%`, tone: 'emerald' },
        { label: subCopy.kpiCancellationRate, value: `${kpis.cancellationRatePct}%`, tone: 'slate' },
        { label: subCopy.kpiMrr, value: formatMoney(kpis.mrrUsd), tone: 'emerald' },
        { label: subCopy.kpiArr, value: formatMoney(kpis.arrUsd), tone: 'emerald' },
        { label: subCopy.kpiMonthlyRevenue, value: formatMoney(kpis.monthlyRevenueUsd), tone: 'slate' },
        { label: subCopy.kpiAnnualRevenue, value: formatMoney(kpis.annualRevenueUsd), tone: 'slate' },
        {
          label: subCopy.kpiOutstandingPayments,
          value: formatMoney(kpis.outstandingPaymentsUsd),
          tone: kpis.outstandingPaymentsUsd > 0 ? 'amber' : 'slate',
        },
      ]
    : [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DED5] pb-6 dark:border-white/[0.08] lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
            {subCopy.ownerTagline}
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
            {subCopy.heading}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-[#A3A3A3]">
            {subCopy.subheading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Period Filter */}
          <div className="luxury-card inline-flex rounded-xl p-1">
            {(
              [
                ['monthly', subCopy.periodMonthly],
                ['quarterly', subCopy.periodQuarterly],
                ['yearly', subCopy.periodYearly],
              ] as const
            ).map(([pId, pLabel]) => (
              <button
                key={pId}
                type="button"
                onClick={() => setPeriod(pId)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                  period === pId
                    ? 'btn-gold-luxury'
                    : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {pLabel}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={busy || loadingSub}
            onClick={() => void handleRunExpirationCheck()}
            className="luxury-card inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-slate-800 hover:bg-[#F7F6F2] dark:text-[#FFFFFF] dark:hover:bg-white/[0.06]"
          >
            <CalendarClock className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" />
            <span>{subCopy.checkExpirationsBtn}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => setCreateOpen(true)}
            className="btn-gold-luxury inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            <span>{subCopy.createBtn}</span>
          </button>
        </div>
      </div>

      {localBanner && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#F5C518]/35 bg-[#D4AF37]/10 px-4 py-3 text-xs font-medium text-[#8B6D1B] dark:border-[#F5C518]/30 dark:bg-[#171307]/85 dark:text-[#FFE26A]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{localBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setLocalBanner(null)}
            className="rounded p-1 hover:bg-[#F5C518]/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {createdInvitation && (
        <div className="luxury-card-gold mt-4 flex flex-col justify-between gap-3 rounded-xl p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 text-xs">
            <p className="font-bold text-slate-950 dark:text-[#FFFFFF]">
              {locale === 'he' ? (
                <>
                  קישור הזמנה חד-פעמי עבור <span dir="ltr">{createdInvitation.email}</span>
                </>
              ) : locale === 'ka' ? (
                <>
                  ერთჯერადი ადმინის მოწვევა შეიქმნა: <span dir="ltr">{createdInvitation.email}</span>
                </>
              ) : (
                <>
                  One-time admin invitation created for <span dir="ltr">{createdInvitation.email}</span>
                </>
              )}
            </p>
            <p dir="ltr" className="mt-1 truncate font-mono text-[11px] text-[#8B6D1B] dark:text-[#FFE26A]">
              {`${typeof window !== 'undefined' ? window.location.origin : ''}/?invite=${createdInvitation.token}`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/?invite=${createdInvitation.token}`;
                void navigator.clipboard?.writeText(url);
                setLocalBanner(
                  locale === 'he'
                    ? 'קישור ההזמנה הועתק ללוח.'
                    : locale === 'ka'
                    ? 'მოწვევის ბმული დაკოპირდა.'
                    : 'Invitation link copied to clipboard.'
                );
              }}
              className="btn-gold-luxury inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>
                {locale === 'he'
                  ? 'העתקת קישור'
                  : locale === 'ka'
                  ? 'ბმულის კოპირება'
                  : 'Copy Invite Link'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCreatedInvitation(null)}
              className="rounded p-1.5 text-slate-500 hover:bg-[#F5C518]/20 dark:text-[#A3A3A3]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Owner Analytics KPI Grid */}
      {kpiCards.length > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {kpiCards.map((card) => (
            <div
              key={card.label}
              className="luxury-card rounded-2xl p-4"
            >
              <p className="truncate text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                {card.label}
              </p>
              <p
                className={`mt-1.5 font-mono text-xl font-extrabold tabular-nums ${
                  card.tone === 'emerald'
                    ? 'text-[#8B6D1B] dark:text-[#FFE26A]'
                    : card.tone === 'rose'
                    ? 'text-rose-700 dark:text-rose-400'
                    : card.tone === 'amber'
                    ? 'text-[#A88932] dark:text-[#FFE26A]'
                    : 'text-slate-950 dark:text-[#FFFFFF]'
                }`}
              >
                {card.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* SaaS Subscription Analytics Charts */}
      {charts && (
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
          <ChartCard
            title={subCopy.chartCustomerGrowth}
            emptyLabel={subCopy.chartEmpty}
            isEmpty={charts.customerGrowthOverTime.length === 0}
          >
            <GroupedBarChart
              data={charts.customerGrowthOverTime.map((pt) => ({
                label: pt.label,
                primary: pt.activeBusinesses,
                secondary: pt.newSubscriptions,
              }))}
              primaryLabel={subCopy.chartActiveBusinesses}
              secondaryLabel={subCopy.chartNewSubs}
              primaryColor="#F5C518"
              secondaryColor="#C9A227"
            />
          </ChartCard>

          <ChartCard
            title={subCopy.chartRevenueOverTime}
            emptyLabel={subCopy.chartEmpty}
            isEmpty={charts.revenueOverTime.length === 0}
          >
            <AreaLineChart
              data={charts.revenueOverTime.map((pt) => ({
                label: pt.label,
                primary: pt.collectedRevenueUsd,
                secondary: pt.mrrUsd,
              }))}
              primaryLabel={subCopy.chartCollectedRevenue}
              secondaryLabel={subCopy.chartMrr}
              unit="$"
              strokeColor="#F5C518"
              secondaryColor="#FFE26A"
            />
          </ChartCard>

          <ChartCard
            title={subCopy.chartStatusBreakdown}
            emptyLabel={subCopy.chartEmpty}
            isEmpty={charts.statusBreakdown.length === 0}
          >
            <DonutBreakdownChart
              segments={charts.statusBreakdown.map((seg) => ({
                label: localizeStatus(seg.status, locale),
                value: seg.count,
                color:
                  seg.status === 'active' || seg.status === 'trialing'
                    ? '#F5C518'
                    : seg.status === 'suspended' || seg.status === 'cancelled' || seg.status === 'expired'
                    ? '#DC2626'
                    : '#C9A227',
              }))}
            />
          </ChartCard>
        </div>
      )}

      {/* Filter Bar & Search */}
      <div className="luxury-card mt-8 flex flex-col justify-between gap-4 rounded-2xl p-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap gap-1.5">
          {filterTabs.map((ft) => (
            <button
              key={ft.id}
              type="button"
              onClick={() => setStatusFilter(ft.id)}
              className={`min-h-[34px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                statusFilter === ft.id
                  ? 'btn-gold-luxury'
                  : 'border border-[#E2DED5] bg-[#F7F6F2] text-slate-700 hover:bg-[#E2DED5]/50 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]'
              }`}
            >
              {ft.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-[#A3A3A3]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={subCopy.searchPlaceholder}
            className="min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] pe-3 ps-9 text-xs text-slate-950 focus:border-[#F5C518] focus:outline-none dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
          />
        </div>
      </div>

      {/* Subscriptions Management Table */}
      <div className="luxury-card mt-5 overflow-hidden rounded-2xl">
        {!bundle || bundle.items.length === 0 ? (
          <div className="p-12 text-center">
            <BarChart3 className="mx-auto h-9 w-9 text-slate-300 dark:text-[#A3A3A3]/40" />
            <p className="mt-2.5 text-sm font-medium text-slate-600 dark:text-[#A3A3A3]">
              {subCopy.emptyList}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-[#E2DED5] bg-[#F7F6F2] text-slate-500 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]">
                  <th className="px-4 py-3 text-start font-semibold">{subCopy.colBusiness}</th>
                  <th className="px-4 py-3 text-start font-semibold">{subCopy.colAdmin}</th>
                  <th className="px-4 py-3 text-start font-semibold">{subCopy.colPlan}</th>
                  <th className="px-4 py-3 text-start font-semibold">{subCopy.colPrice}</th>
                  <th className="px-4 py-3 text-start font-semibold">{subCopy.colUsers}</th>
                  <th className="px-4 py-3 text-start font-semibold">{subCopy.colDates}</th>
                  <th className="px-4 py-3 text-start font-semibold">{subCopy.colStatus}</th>
                  <th className="px-4 py-3 text-end font-semibold">{subCopy.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {bundle.items.map((item) => {
                  const s = item.subscription;
                  const localOrg = localizeOrganization(item.organization, locale);
                  const needsRenewal =
                    s.status === 'suspended' ||
                    s.status === 'expired' ||
                    s.status === 'cancelled' ||
                    s.status === 'grace_period' ||
                    s.status === 'pending_payment' ||
                    item.endingSoon;

                  return (
                    <tr
                      key={s.id}
                      className="transition-colors hover:bg-[#F7F6F2] dark:hover:bg-white/[0.03]"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex items-start gap-2.5">
                          <div className="orb-gold-luxury mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                            <Building2 className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-950 dark:text-[#FFFFFF]">
                              {localOrg.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                              {ext.superAdmin.domainWork}
                              {' · '}
                              {s.currency}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <p className="font-medium text-slate-900 dark:text-[#FFFFFF]">{s.adminName}</p>
                        <p dir="ltr" className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                          {s.contactEmail}
                        </p>
                        <p dir="ltr" className="font-mono text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                          {s.contactPhone}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <p className="font-semibold text-slate-900 dark:text-[#FFFFFF]">{s.planName}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                          {s.billingCycle === 'annual'
                            ? subCopy.cycleAnnual
                            : s.billingCycle === 'quarterly'
                            ? subCopy.cycleQuarterly
                            : subCopy.cycleMonthly}
                          {' · '}
                          {s.autoRenew ? subCopy.autoRenewOn : subCopy.autoRenewOff}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top font-mono tabular-nums">
                        <p className="font-bold text-slate-950 dark:text-[#FFE26A]">
                          {formatMoney(s.monthlyPriceUsd)}
                          {ext.superAdmin.perMonthShort}
                        </p>
                        {s.outstandingBalanceUsd > 0 && (
                          <p className="mt-0.5 text-[11px] font-semibold text-[#A88932] dark:text-[#FFE26A]">
                            {subCopy.unpaidBadge}: {formatMoney(s.outstandingBalanceUsd)}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top font-mono tabular-nums text-slate-800 dark:text-[#FFFFFF]">
                        {item.activeUserCount} / {s.seatLimit}{' '}
                        <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                          ({item.seatUtilizationPct ?? 0}%)
                        </span>
                        <span className="block text-[11px] text-emerald-700 dark:text-emerald-400">
                          {item.onlineEmployeeCount ?? 0} {subCopy.onlineWord} ·{' '}
                          {item.pendingInvitationCount ?? 0} {subCopy.pendingWord}
                        </span>
                        <span className="block text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                          {item.remainingSeats ?? Math.max(0, s.seatLimit - item.activeUserCount)}{' '}
                          {subCopy.remainingWord}
                        </span>
                        {item.overLimit && (
                          <span className="mt-1 inline-block rounded-md border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                            {subCopy.overLimitTag}
                          </span>
                        )}
                        {!item.overLimit && item.approachingLimit && (
                          <span className="mt-1 inline-block rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            {subCopy.approachingTag}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top font-mono tabular-nums">
                        <p className="text-slate-800 dark:text-[#FFFFFF]">
                          {formatLocaleDate(s.startDate, locale)} {locale === 'he' ? '←' : '→'}{' '}
                          {formatLocaleDate(s.endDate, locale)}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] font-medium ${
                            item.daysUntilExpiration < 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : item.endingSoon
                              ? 'text-[#A88932] dark:text-[#FFE26A]'
                              : 'text-slate-500 dark:text-[#A3A3A3]'
                          }`}
                        >
                          {item.daysUntilExpiration < 0
                            ? subCopy.expiredDaysAgo
                            : `${item.daysUntilExpiration} ${subCopy.daysLeftSuffix}`}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <p className={`font-bold ${statusToneClasses(s.status, s.accessBlocked)}`}>
                          {localizeStatus(s.status, locale)}
                        </p>
                        {s.accessBlocked && (
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                            <Lock className="h-3 w-3 shrink-0" />
                            <span>{subCopy.blockedBadge}</span>
                          </p>
                        )}
                        {s.scheduledCancellationDate && (
                          <p className="mt-0.5 text-[11px] text-[#A88932] dark:text-[#FFE26A]">
                            {formatLocaleDate(s.scheduledCancellationDate, locale)}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-end align-top">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setInspectedOrgId(s.organizationId);
                              setInspectorTab('controls');
                            }}
                            className="min-h-[34px] rounded-lg border border-[#E2DED5] bg-white px-3 font-semibold text-slate-800 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#FFFFFF] dark:hover:bg-white/[0.1]"
                          >
                            {subCopy.manageBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => openRenewModal(item)}
                            className={`min-h-[34px] rounded-lg px-3 font-semibold transition-colors ${
                              needsRenewal
                                ? 'btn-gold-luxury'
                                : 'bg-slate-800 text-white hover:bg-slate-900 dark:border dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#FFFFFF] dark:hover:bg-white/[0.1]'
                            }`}
                          >
                            {subCopy.renewBtn}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CREATE NEW SUBSCRIPTION MODAL */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setCreateOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="luxury-card-gold max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {subCopy.createModalTitle}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.createModalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.orgNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={cOrgName}
                  onChange={(e) => setCOrgName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.adminNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={cAdminName}
                  onChange={(e) => setCAdminName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.adminEmailLabel}
                </label>
                <input
                  type="email"
                  dir="ltr"
                  required
                  value={cAdminEmail}
                  onChange={(e) => setCAdminEmail(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.adminPasswordLabel}
                </label>
                <input
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  value={cAdminPassword}
                  onChange={(e) => setCAdminPassword(e.target.value)}
                  placeholder={
                    locale === 'he'
                      ? 'אופציונלי — ניתן להשאיר ריק ליצירת קישור הזמנה'
                      : locale === 'ka'
                      ? 'არასავალდებულო — დატოვეთ ცარიელი მოწვევის ბმულისთვის'
                      : 'Optional — leave blank to issue invite link'
                  }
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.contactPhoneLabel}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {ent.entryPortal.planLabel}
                </label>
                <select
                  value={cPlanTier}
                  onChange={(e) => {
                    const nextTier = e.target.value as SubscriptionPlanTier;
                    setCPlanTier(nextTier);
                    const matched = effectivePlanCatalog.find((p) => p.tier === nextTier);
                    if (matched) {
                      setCPlanName(`FOCUS Rewards ${matched.name}`);
                      setCMonthlyPrice(String(matched.monthlyPriceUsd));
                      setCSeatLimit(String(matched.includedSeats));
                    }
                  }}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                >
                  {effectivePlanCatalog.map((p) => (
                    <option key={p.tier} value={p.tier}>
                      {p.name} (${p.monthlyPriceUsd}/mo · {p.includedSeats} seats)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.planNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={cPlanName}
                  onChange={(e) => setCPlanName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.billingCycleLabel}
                </label>
                <select
                  value={cCycle}
                  onChange={(e) => {
                    const nextC = e.target.value as SubscriptionBillingCycle;
                    setCCycle(nextC);
                    setCEndDate(addMonthsIsoDate(cStartDate, nextC));
                  }}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                >
                  <option value="monthly">{subCopy.cycleMonthly}</option>
                  <option value="quarterly">{subCopy.cycleQuarterly}</option>
                  <option value="annual">{subCopy.cycleAnnual}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.monthlyPriceLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={cMonthlyPrice}
                  onChange={(e) => setCMonthlyPrice(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.seatLimitLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={cSeatLimit}
                  onChange={(e) => setCSeatLimit(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.startDateLabel}
                </label>
                <input
                  type="date"
                  required
                  value={cStartDate}
                  onChange={(e) => setCStartDate(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.endDateLabel}
                </label>
                <input
                  type="date"
                  required
                  value={cEndDate}
                  onChange={(e) => setCEndDate(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.initialStatusLabel}
                </label>
                <select
                  value={cInitialStatus}
                  onChange={(e) => setCInitialStatus(e.target.value as SubscriptionStatus)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                >
                  <option value="active">{localizeStatus('active', locale)}</option>
                  <option value="trialing">{localizeStatus('trialing', locale)}</option>
                  <option value="pending_payment">{localizeStatus('pending_payment', locale)}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.paymentStatusLabel}
                </label>
                <select
                  value={cPaymentStatus}
                  onChange={(e) =>
                    setCPaymentStatus(e.target.value as 'paid' | 'pending' | 'overdue')
                  }
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                >
                  <option value="paid">{localizeStatus('paid', locale)}</option>
                  <option value="pending">{localizeStatus('pending', locale)}</option>
                  <option value="overdue">{localizeStatus('overdue', locale)}</option>
                </select>
              </div>

              <div className="sm:col-span-2 space-y-2">
                <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={cBlockUnpaid}
                    onChange={(e) => setCBlockUnpaid(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{subCopy.blockWhenUnpaidLabel}</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={cAutoRenew}
                    onChange={(e) => setCAutoRenew(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{subCopy.autoRenewOn}</span>
                </label>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.notesLabel}
                </label>
                <input
                  type="text"
                  value={cNotes}
                  onChange={(e) => setCNotes(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div className="sm:col-span-2 mt-2 flex justify-end gap-2.5 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-[42px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                >
                  {subCopy.cancelModalBtn}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-gold-luxury min-h-[42px] rounded-xl px-5 text-xs font-semibold"
                >
                  {subCopy.createSubmitBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BUSINESS SUBSCRIPTION INSPECTOR MODAL */}
      {inspectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setInspectedOrgId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="luxury-card-gold flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl shadow-2xl"
          >
            {/* Inspector Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2DED5] px-6 py-4 dark:border-white/[0.08]">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-bold ${statusToneClasses(
                      inspectedItem.subscription.status,
                      inspectedItem.subscription.accessBlocked
                    )}`}
                  >
                    {localizeStatus(inspectedItem.subscription.status, locale)}
                  </span>
                  <span className="text-slate-400 dark:text-[#A3A3A3]">·</span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-[#FFE26A]">
                    {formatMoney(inspectedItem.subscription.monthlyPriceUsd)}
                    {ext.superAdmin.perMonthShort}
                  </span>
                  <span className="text-slate-400 dark:text-[#A3A3A3]">·</span>
                  <span className="text-slate-600 dark:text-[#A3A3A3]">
                    {inspectedItem.subscription.adminName} (
                    <span dir="ltr">{inspectedItem.subscription.contactEmail}</span>)
                  </span>
                </div>
                <h2 className="font-display mt-1 text-xl font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {localizeOrganization(inspectedItem.organization, locale).name}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openRenewModal(inspectedItem)}
                  className="btn-gold-luxury inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{subCopy.renewBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectedOrgId(null)}
                  className="rounded-xl p-2 text-slate-500 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Inspector Tabs */}
            <div className="flex gap-1 border-b border-[#E2DED5] bg-[#F7F6F2] px-6 py-2 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
              {(
                [
                  ['controls', subCopy.tabControls, Shield],
                  ['payments', subCopy.tabPayments, CreditCard],
                  ['contracts', subCopy.tabContracts, FileText],
                  ['history', subCopy.tabHistory, History],
                ] as const
              ).map(([tId, tLabel, TIcon]) => (
                <button
                  key={tId}
                  type="button"
                  onClick={() => setInspectorTab(tId)}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                    inspectorTab === tId
                      ? 'btn-gold-luxury'
                      : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  <TIcon className="h-3.5 w-3.5" />
                  <span>{tLabel}</span>
                </button>
              ))}
            </div>

            {/* Inspector Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {inspectorTab === 'controls' && (
                <div className="space-y-6">
                  {/* Immediate Controls */}
                  <section className="luxury-card rounded-2xl p-4">
                    <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {subCopy.controlActionsHeading}
                    </h3>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {inspectedItem.subscription.status !== 'active' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setConfirmState({
                              orgId: inspectedItem.subscription.organizationId,
                              orgName: inspectedItem.organization.name,
                              action:
                                inspectedItem.subscription.status === 'suspended'
                                  ? 'reactivate'
                                  : 'activate',
                              requiresReason: false,
                              label:
                                inspectedItem.subscription.status === 'suspended'
                                  ? subCopy.reactivateBtn
                                  : subCopy.activateBtn,
                            })
                          }
                          className="btn-gold-luxury min-h-[36px] rounded-xl px-3.5 text-xs font-semibold"
                        >
                          {inspectedItem.subscription.status === 'suspended'
                            ? subCopy.reactivateBtn
                            : subCopy.activateBtn}
                        </button>
                      )}

                      {inspectedItem.subscription.status !== 'suspended' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setConfirmState({
                              orgId: inspectedItem.subscription.organizationId,
                              orgName: inspectedItem.organization.name,
                              action: 'suspend',
                              requiresReason: true,
                              label: subCopy.suspendBtn,
                            })
                          }
                          className="min-h-[36px] rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          {subCopy.suspendBtn}
                        </button>
                      )}

                      {inspectedItem.subscription.accessBlocked ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setConfirmState({
                              orgId: inspectedItem.subscription.organizationId,
                              orgName: inspectedItem.organization.name,
                              action: 'unblock_access',
                              requiresReason: false,
                              label: subCopy.unblockAccessBtn,
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#A88932]/40 bg-[#D4AF37]/10 px-3.5 text-xs font-semibold text-[#8B6D1B] dark:border-[#F5C518]/35 dark:bg-[#F5C518]/12 dark:text-[#FFE26A]"
                        >
                          <Unlock className="h-3.5 w-3.5" />
                          <span>{subCopy.unblockAccessBtn}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setConfirmState({
                              orgId: inspectedItem.subscription.organizationId,
                              orgName: inspectedItem.organization.name,
                              action: 'block_access',
                              requiresReason: true,
                              label: subCopy.blockAccessBtn,
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>{subCopy.blockAccessBtn}</span>
                        </button>
                      )}

                      {inspectedItem.subscription.status !== 'cancelled' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setConfirmState({
                              orgId: inspectedItem.subscription.organizationId,
                              orgName: inspectedItem.organization.name,
                              action: 'cancel',
                              requiresReason: true,
                              label: subCopy.cancelBtn,
                            })
                          }
                          className="min-h-[36px] rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          {subCopy.cancelBtn}
                        </button>
                      )}

                      {inspectedItem.subscription.status !== 'expired' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setConfirmState({
                              orgId: inspectedItem.subscription.organizationId,
                              orgName: inspectedItem.organization.name,
                              action: 'end_contract',
                              requiresReason: true,
                              label: subCopy.endContractBtn,
                            })
                          }
                          className="min-h-[36px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3.5 text-xs font-semibold text-slate-800 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#FFFFFF] dark:hover:bg-white/[0.1]"
                        >
                          {subCopy.endContractBtn}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const updated = await performSubscriptionAction(
                            inspectedItem.subscription.organizationId,
                            {
                              action: inspectedItem.subscription.autoRenew
                                ? 'disable_auto_renew'
                                : 'enable_auto_renew',
                            }
                          );
                          if (updated) setBundle(updated);
                        }}
                        className="min-h-[36px] rounded-xl border border-[#E2DED5] bg-white px-3.5 text-xs font-semibold text-slate-800 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#FFFFFF] dark:hover:bg-white/[0.1]"
                      >
                        {inspectedItem.subscription.autoRenew
                          ? subCopy.disableAutoRenewBtn
                          : subCopy.enableAutoRenewBtn}
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const updated = await performSubscriptionAction(
                            inspectedItem.subscription.organizationId,
                            { action: 'record_payment' }
                          );
                          if (updated) setBundle(updated);
                        }}
                        className="min-h-[36px] rounded-xl border border-[#A88932]/40 bg-[#D4AF37]/10 px-3.5 text-xs font-semibold text-[#8B6D1B] dark:border-[#F5C518]/35 dark:bg-[#F5C518]/12 dark:text-[#FFE26A]"
                      >
                        {subCopy.recordPaymentBtn}
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setConfirmState({
                            orgId: inspectedItem.subscription.organizationId,
                            orgName: inspectedItem.organization.name,
                            action: 'mark_unpaid',
                            requiresReason: true,
                            label: subCopy.markUnpaidBtn,
                          })
                        }
                        className="min-h-[36px] rounded-xl border border-[#A88932]/40 bg-[#D4AF37]/10 px-3.5 text-xs font-semibold text-[#8B6D1B] dark:border-[#F5C518]/35 dark:bg-[#F5C518]/12 dark:text-[#FFE26A]"
                      >
                        {subCopy.markUnpaidBtn}
                      </button>
                    </div>

                    {/* Schedule Cancellation / Grace Period / Extend Contract inline controls */}
                    <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08] sm:grid-cols-3">
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                            {subCopy.scheduleCancelDateLabel}
                          </label>
                          <input
                            type="date"
                            value={scheduleCancelDate}
                            onChange={(e) => setScheduleCancelDate(e.target.value)}
                            className="mt-1 min-h-[36px] w-full rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 font-mono text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            const updated = await performSubscriptionAction(
                              inspectedItem.subscription.organizationId,
                              {
                                action: 'schedule_cancellation',
                                scheduledCancellationDate: scheduleCancelDate,
                              }
                            );
                            if (updated) setBundle(updated);
                          }}
                          className="min-h-[36px] shrink-0 rounded-lg border border-[#E2DED5] px-3 text-xs font-semibold text-slate-800 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#FFFFFF] dark:hover:bg-white/[0.06]"
                        >
                          {subCopy.scheduleCancelBtn}
                        </button>
                      </div>

                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                            {subCopy.graceDaysInputLabel}
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={90}
                            value={graceInputDays}
                            onChange={(e) => setGraceInputDays(e.target.value)}
                            className="mt-1 min-h-[36px] w-full rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            const updated = await performSubscriptionAction(
                              inspectedItem.subscription.organizationId,
                              {
                                action: 'grant_grace_period',
                                gracePeriodDays: Number(graceInputDays) || 14,
                              }
                            );
                            if (updated) setBundle(updated);
                          }}
                          className="min-h-[36px] shrink-0 rounded-lg border border-[#A88932]/40 bg-[#D4AF37]/10 px-3 text-xs font-semibold text-[#8B6D1B] dark:border-[#F5C518]/35 dark:bg-[#F5C518]/12 dark:text-[#FFE26A]"
                        >
                          {subCopy.grantGraceBtn}
                        </button>
                      </div>

                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                            {subCopy.extendDaysInputLabel}
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={730}
                            value={extendInputDays}
                            onChange={(e) => setExtendInputDays(e.target.value)}
                            className="mt-1 min-h-[36px] w-full rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            const updated = await performSubscriptionAction(
                              inspectedItem.subscription.organizationId,
                              {
                                action: 'extend_contract',
                                extendDays: Number(extendInputDays) || 30,
                              }
                            );
                            if (updated) setBundle(updated);
                          }}
                          className="btn-gold-luxury min-h-[36px] shrink-0 rounded-lg px-3 text-xs font-semibold"
                        >
                          {subCopy.extendContractBtn}
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Update Plan, Pricing & Seats */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const updated = await performSubscriptionAction(
                        inspectedItem.subscription.organizationId,
                        {
                          action: 'change_plan_price',
                          planName: editPlanName,
                          planTier: editPlanTier,
                          billingCycle: editCycle,
                          monthlyPriceUsd: Number(editMonthlyPrice) || 0,
                          seatLimit: Number(editSeatLimit) || 50,
                        }
                      );
                      if (updated) setBundle(updated);
                    }}
                    className="luxury-card rounded-2xl p-4"
                  >
                    <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {subCopy.updatePlanHeading}
                    </h3>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                          {subCopy.planNameLabel}
                        </label>
                        <input
                          type="text"
                          value={editPlanName}
                          onChange={(e) => setEditPlanName(e.target.value)}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                          {subCopy.billingCycleLabel}
                        </label>
                        <select
                          value={editCycle}
                          onChange={(e) => setEditCycle(e.target.value as SubscriptionBillingCycle)}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                        >
                          <option value="monthly">{subCopy.cycleMonthly}</option>
                          <option value="quarterly">{subCopy.cycleQuarterly}</option>
                          <option value="annual">{subCopy.cycleAnnual}</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                          {subCopy.monthlyPriceLabel}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={editMonthlyPrice}
                          onChange={(e) => setEditMonthlyPrice(e.target.value)}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                          {subCopy.seatLimitLabel}
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={editSeatLimit}
                          onChange={(e) => setEditSeatLimit(e.target.value)}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                        />
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="btn-gold-luxury min-h-[36px] rounded-xl px-4 text-xs font-semibold"
                      >
                        {subCopy.savePlanBtn}
                      </button>
                    </div>
                  </form>

                  {/* Billing & Expiration Rules */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const updated = await performSubscriptionAction(
                        inspectedItem.subscription.organizationId,
                        {
                          action: 'update_settings',
                          blockWhenUnpaid: ruleBlockUnpaid,
                          manualRenewalRequired: ruleManualRenewal,
                          expirationNotificationsEnabled: ruleNotifications,
                          gracePeriodDays: Number(ruleGraceDays) || 7,
                        }
                      );
                      if (updated) setBundle(updated);
                    }}
                    className="luxury-card rounded-2xl p-4"
                  >
                    <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {subCopy.lifecycleSettingsHeading}
                    </h3>
                    <div className="mt-3 space-y-2.5 text-xs text-slate-800 dark:text-[#A3A3A3]">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={ruleBlockUnpaid}
                          onChange={(e) => setRuleBlockUnpaid(e.target.checked)}
                          className="h-4 w-4 accent-[#F5C518]"
                        />
                        <span>{subCopy.blockWhenUnpaidLabel}</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={ruleManualRenewal}
                          onChange={(e) => setRuleManualRenewal(e.target.checked)}
                          className="h-4 w-4 accent-[#F5C518]"
                        />
                        <span>{subCopy.manualRenewalLabel}</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={ruleNotifications}
                          onChange={(e) => setRuleNotifications(e.target.checked)}
                          className="h-4 w-4 accent-[#F5C518]"
                        />
                        <span>{subCopy.expirationNoticesLabel}</span>
                      </label>
                      <div className="flex items-center gap-3 pt-1">
                        <span className="font-semibold text-slate-600 dark:text-[#A3A3A3]">
                          {subCopy.gracePeriodDaysLabel}:
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={90}
                          value={ruleGraceDays}
                          onChange={(e) => setRuleGraceDays(e.target.value)}
                          className="min-h-[34px] w-20 rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                        />
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="min-h-[36px] rounded-xl border border-[#E2DED5] bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#FFFFFF] dark:hover:bg-white/[0.1]"
                      >
                        {subCopy.saveSettingsBtn}
                      </button>
                    </div>
                  </form>

                  {/* Data Protection & Permanent Delete */}
                  <section className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div>
                        <h3 className="font-display flex items-center gap-1.5 text-sm font-bold text-rose-800 dark:text-rose-300">
                          <ShieldAlert className="h-4 w-4" />
                          <span>{subCopy.dangerZoneHeading}</span>
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-rose-700/90 dark:text-rose-300/90">
                          {subCopy.dangerZoneNote}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            orgId: inspectedItem.subscription.organizationId,
                            orgName: inspectedItem.organization.name,
                          })
                        }
                        className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{subCopy.permanentDeleteBtn}</span>
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {inspectorTab === 'payments' && (
                <div>
                  {inspectedItem.payments.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-[#A3A3A3]">{subCopy.noPayments}</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-start text-xs">
                        <thead>
                          <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                            <th className="py-2.5 text-start font-semibold">{subCopy.invoiceCol}</th>
                            <th className="py-2.5 text-start font-semibold">{subCopy.amountCol}</th>
                            <th className="py-2.5 text-start font-semibold">{subCopy.colStatus}</th>
                            <th className="py-2.5 text-start font-semibold">{subCopy.methodCol}</th>
                            <th className="py-2.5 text-start font-semibold">{subCopy.paymentDateCol}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                          {inspectedItem.payments.map((pay) => (
                            <tr key={pay.id}>
                              <td className="py-3 font-mono font-semibold text-slate-900 dark:text-[#FFFFFF]">
                                {pay.invoiceNumber}
                                {pay.notes && (
                                  <span className="block font-sans text-[11px] font-normal text-slate-500 dark:text-[#A3A3A3]">
                                    {pay.notes}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 font-mono font-bold tabular-nums text-slate-900 dark:text-[#FFE26A]">
                                {formatMoney(pay.amountUsd)}
                              </td>
                              <td className="py-3 font-semibold text-slate-800 dark:text-[#FFFFFF]">
                                {localizeStatus(pay.status, locale)}
                              </td>
                              <td className="py-3 text-slate-600 dark:text-[#A3A3A3]">
                                {pay.method === 'wire_transfer'
                                  ? subCopy.methodWire
                                  : pay.method === 'invoice_net30'
                                  ? subCopy.methodInvoice
                                  : pay.method === 'manual_entry'
                                  ? subCopy.methodManual
                                  : subCopy.methodCard}
                              </td>
                              <td className="py-3 font-mono tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                                {formatLocaleDateTime(pay.paidAt ?? pay.dueDate, locale)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {inspectorTab === 'contracts' && (
                <div className="space-y-3">
                  {inspectedItem.contracts.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-[#A3A3A3]">{subCopy.noContracts}</p>
                  ) : (
                    inspectedItem.contracts.map((ctr) => (
                      <div
                        key={ctr.id}
                        className="luxury-card rounded-xl p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-slate-950 dark:text-[#FFFFFF]">
                            {subCopy.contractVersionPrefix}
                            {ctr.version} · {ctr.planName}
                          </p>
                          <span className="font-mono text-xs font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                            {formatMoney(ctr.priceMonthlyUsd)}
                            {ext.superAdmin.perMonthShort} · {localizeStatus(ctr.status, locale)}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-xs text-slate-500 dark:text-[#A3A3A3]">
                          {formatLocaleDate(ctr.startDate, locale)} {locale === 'he' ? '←' : '→'}{' '}
                          {formatLocaleDate(ctr.endDate, locale)} · {subCopy.seatsLabel}:{' '}
                          {ctr.seatLimit}
                        </p>
                        <p className="mt-2 text-xs text-slate-700 dark:text-[#A3A3A3]">
                          {ctr.termsSummary}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}

              {inspectorTab === 'history' && (
                <div className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                  {inspectedItem.history.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-[#A3A3A3]">{subCopy.noHistory}</p>
                  ) : (
                    inspectedItem.history.map((entry) => (
                      <div key={entry.id} className="py-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                            {localizeSubscriptionHistoryAction(entry.action, locale)} ·{' '}
                            {entry.actorName} ({ext.roles[entry.actorRole] ?? entry.actorRole})
                          </p>
                          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                            {formatLocaleDateTime(entry.createdAt, locale)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-800 dark:text-[#FFFFFF]">
                          {entry.reason}
                        </p>
                        {(entry.previousValues || entry.newValues) && (
                          <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                            {entry.previousValues && (
                              <span>
                                {subCopy.previousLabel}:{' '}
                                {Object.entries(entry.previousValues)
                                  .map(([k, v]) => `${k}=${String(v)}`)
                                  .join(', ')}
                              </span>
                            )}
                            {entry.newValues && (
                              <span>
                                {subCopy.newLabel}:{' '}
                                {Object.entries(entry.newValues)
                                  .map(([k, v]) => `${k}=${String(v)}`)
                                  .join(', ')}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* RENEW SUBSCRIPTION MODAL */}
      {renewTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setRenewTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="luxury-card-gold max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {subCopy.renewModalTitle}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
                  {localizeOrganization(renewTarget.organization, locale).name} —{' '}
                  {subCopy.renewModalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleRenewSubmit} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.startDateLabel}
                </label>
                <input
                  type="date"
                  required
                  value={rStartDate}
                  onChange={(e) => setRStartDate(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.endDateLabel}
                </label>
                <input
                  type="date"
                  required
                  value={rEndDate}
                  onChange={(e) => setREndDate(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.planNameLabel}
                </label>
                <input
                  type="text"
                  required
                  value={rPlanName}
                  onChange={(e) => setRPlanName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.billingCycleLabel}
                </label>
                <select
                  value={rCycle}
                  onChange={(e) => {
                    const nextC = e.target.value as SubscriptionBillingCycle;
                    setRCycle(nextC);
                    setREndDate(addMonthsIsoDate(rStartDate, nextC));
                  }}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                >
                  <option value="monthly">{subCopy.cycleMonthly}</option>
                  <option value="quarterly">{subCopy.cycleQuarterly}</option>
                  <option value="annual">{subCopy.cycleAnnual}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.monthlyPriceLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={rMonthlyPrice}
                  onChange={(e) => setRMonthlyPrice(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.seatLimitLabel}
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={rSeatLimit}
                  onChange={(e) => setRSeatLimit(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.paymentMethodLabel}
                </label>
                <select
                  value={rPaymentMethod}
                  onChange={(e) =>
                    setRPaymentMethod(
                      e.target.value as 'card' | 'wire_transfer' | 'invoice_net30' | 'manual_entry'
                    )
                  }
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                >
                  <option value="card">{subCopy.methodCard}</option>
                  <option value="wire_transfer">{subCopy.methodWire}</option>
                  <option value="invoice_net30">{subCopy.methodInvoice}</option>
                  <option value="manual_entry">{subCopy.methodManual}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.graceDaysInputLabel}
                </label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={rGraceDays}
                  onChange={(e) => setRGraceDays(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div className="sm:col-span-2 space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                  <input
                    type="checkbox"
                    checked={rPaymentConfirmed}
                    onChange={(e) => setRPaymentConfirmed(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{subCopy.paymentConfirmedLabel}</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={rAutoRenew}
                    onChange={(e) => setRAutoRenew(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{subCopy.autoRenewOn}</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={rManualRenewal}
                    onChange={(e) => setRManualRenewal(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{subCopy.manualRenewalLabel}</span>
                </label>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.termsSummaryLabel}
                </label>
                <input
                  type="text"
                  value={rTerms}
                  onChange={(e) => setRTerms(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.renewalNoteLabel}
                </label>
                <input
                  type="text"
                  value={rReason}
                  onChange={(e) => setRReason(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div className="sm:col-span-2 mt-2 flex justify-end gap-2.5 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setRenewTarget(null)}
                  className="min-h-[42px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                >
                  {subCopy.cancelModalBtn}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-gold-luxury min-h-[42px] rounded-xl px-5 text-xs font-semibold"
                >
                  {subCopy.renewSubmitBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CRITICAL ACTION CONFIRMATION MODAL */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmState(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="luxury-card w-full max-w-md rounded-2xl p-6 shadow-2xl"
          >
            <h3 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
              {confirmState.label}
            </h3>
            <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
              {confirmState.orgName}
            </p>
            <form onSubmit={handleConfirmCritical} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {subCopy.confirmReasonLabel}
                </label>
                <textarea
                  rows={3}
                  required={confirmState.requiresReason}
                  value={confirmReason}
                  onChange={(e) => setConfirmReason(e.target.value)}
                  placeholder={subCopy.confirmReasonPlaceholder}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                  {ent.stepUp.passwordLabel}
                </label>
                <input
                  type="password"
                  value={confirmStepUpPassword}
                  onChange={(e) => setConfirmStepUpPassword(e.target.value)}
                  placeholder={ent.stepUp.inlineHint}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmState(null)}
                  className="min-h-[40px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                >
                  {subCopy.cancelModalBtn}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={`min-h-[40px] rounded-xl px-5 text-xs font-semibold ${
                    confirmState.requiresReason
                      ? 'bg-rose-700 text-white hover:bg-rose-800'
                      : 'btn-gold-luxury'
                  }`}
                >
                  {subCopy.confirmSubmitBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PERMANENTLY DELETE BUSINESS MODAL */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setDeleteTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-rose-300 bg-white p-6 shadow-2xl dark:border-rose-900/70 dark:bg-[#121212]"
          >
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-display text-lg font-bold">{subCopy.deleteModalTitle}</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
              {subCopy.deleteModalWarning}
            </p>
            <form onSubmit={handleDeletePermanent} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#A3A3A3]">
                  {subCopy.deleteTypeNameLabel}{' '}
                  <span className="font-mono text-rose-700 dark:text-rose-400">
                    {deleteTarget.orgName}
                  </span>
                </label>
                <input
                  type="text"
                  required
                  value={deleteConfirmName}
                  onChange={(e) => setDeleteConfirmName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-rose-500 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#A3A3A3]">
                  {subCopy.deleteReasonLabel}
                </label>
                <textarea
                  rows={2}
                  required
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3 text-sm text-slate-950 outline-none focus:border-rose-500 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#A3A3A3]">
                  {ent.stepUp.passwordLabel}
                </label>
                <input
                  type="password"
                  value={deleteStepUpPassword}
                  onChange={(e) => setDeleteStepUpPassword(e.target.value)}
                  placeholder={ent.stepUp.inlineHint}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-rose-500 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-[40px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                >
                  {subCopy.cancelModalBtn}
                </button>
                <button
                  type="submit"
                  disabled={
                    busy ||
                    deleteConfirmName.trim().toLowerCase() !==
                      deleteTarget.orgName.trim().toLowerCase() ||
                    deleteReason.trim().length < 5
                  }
                  className="min-h-[40px] rounded-xl bg-rose-700 px-5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  {subCopy.deleteConfirmBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
