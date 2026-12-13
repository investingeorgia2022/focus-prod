import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Globe2,
  Lock,
  MailPlus,
  Plus,
  Server,
  Settings,
  Shield,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import type { InvitationDetails } from '../../services/focusApiClient';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import { BONUS_COPY } from '../../i18n/bonusCopy';
import { ENTERPRISE_COPY } from '../../i18n/enterpriseCopy';
import {
  formatLocaleDateTime,
  localizeAuditLog,
  localizeOrganization,
  localizeRedemption,
  localizeStatus,
  localizeStructureName,
  localizeStructureType,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import {
  ALL_BUSINESS_ADMIN_PERMISSIONS,
  DEFAULT_BUSINESS_ADMIN_PERMISSIONS,
  type AdminPermissionKey,
  type AppRole,
  type ApprovalWorkflowConfigRecord,
  type AuditLogRecord,
  type DepartmentBudgetAllocationRecord,
  type EnterpriseSlaConfigRecord,
  type InterruptionPolicyMode,
  type StructureUnitRecord,
  type SubscriptionBillingCycle,
  type SubscriptionPlanTier,
  type SupportedCurrency,
} from '../../server/types';
import { getSafeLogoUrl } from '../../shared/safeImageUrl';
import type { AdminTab, PlatformSection } from '../../types/navigation';
import { EmployeeDirectoryAndPermissions } from '../admin/EmployeeDirectoryAndPermissions';
import { OrgAccessCodesPanel } from '../admin/OrgAccessCodesPanel';
import { StoreManagementCenter } from '../admin/StoreManagementCenter';
import { AdvancedAnalyticsCenter } from '../analytics/AdvancedAnalyticsCenter';

function mapRequestedTab(req: string | null): AdminTab {
  if (req === 'users' || req === 'employees') return 'users';
  if (req === 'teams') return 'teams';
  if (req === 'rewards') return 'rewards';
  if (req === 'redemptions') return 'redemptions';
  if (req === 'settings' || req === 'subscription') return 'settings';
  if (req === 'audit') return 'audit';
  return 'analytics';
}

export function AdminControlCenterView({
  embedded = false,
  onNavigate,
}: {
  embedded?: boolean;
  onNavigate?: (section: PlatformSection) => void;
}) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const ent = ENTERPRISE_COPY[locale];
  const isHe = locale === 'he';
  const isKa = locale === 'ka';

  const {
    workspace,
    subscriptionSummary,
    orgInvitations,
    hasAdminPermission,
    hasGranularPermission,
    hasEntitlement,
    effectivePlanCatalog,
    busy,
    error,
    notice,
    effectiveCurrency,
    setCurrencyOverride,
    formatMoney,
    requestedAdminTab,
    setRequestedAdminTab,
    adminCreateUser,
    adminReinviteUser,
    revokeOrgInvitation,
    adminUpdateUser,
    createStructure,
    updateStructure,
    deleteStructure,
    resolveRedemption,
    adminUpdateOrganization,
    updateBusinessSubscription,
    renewBusinessSubscriptionSelfService,
    purchaseAdditionalSeats,
    cancelScheduledPlanChange,
    fetchAdminAuditLogs,
    fetchEnterpriseGovernance,
    upsertEnterpriseSla,
    upsertDepartmentBudget,
    upsertApprovalWorkflow,
    downloadReportExport,
  } = useFocusApp();

  const [latestInvitation, setLatestInvitation] = useState<InvitationDetails | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);

  const [upgradeTier, setUpgradeTier] = useState<SubscriptionPlanTier>('growth');
  const [upgradeCycle, setUpgradeCycle] = useState<SubscriptionBillingCycle>('monthly');
  const [upgradeSeats, setUpgradeSeats] = useState('100');
  const [upgradeMethod, setUpgradeMethod] = useState<'card' | 'wire_transfer' | 'invoice_net30'>(
    'card'
  );

  // Paid seat expansion & Enterprise governance state
  const [extraSeatsQty, setExtraSeatsQty] = useState('25');
  const [extraSeatsReason, setExtraSeatsReason] = useState('');
  const [extraSeatsPaidConfirmed, setExtraSeatsPaidConfirmed] = useState(true);
  const [slaConfig, setSlaConfig] = useState<EnterpriseSlaConfigRecord | null>(null);
  const [slaResponseHours, setSlaResponseHours] = useState('4');
  const [slaUptimePct, setSlaUptimePct] = useState('99.9');
  const [slaChannel, setSlaChannel] = useState('Dedicated Slack & TAM');
  const [slaEmail, setSlaEmail] = useState('');
  const [deptBudgets, setDeptBudgets] = useState<DepartmentBudgetAllocationRecord[]>([]);
  const [deptBudgetStructureId, setDeptBudgetStructureId] = useState('');
  const [deptBudgetCoins, setDeptBudgetCoins] = useState('5000');
  const [deptBudgetCashUsd, setDeptBudgetCashUsd] = useState('1000');
  const [deptBudgetThresholdPct, setDeptBudgetThresholdPct] = useState('80');
  const [approvalWorkflow, setApprovalWorkflow] = useState<ApprovalWorkflowConfigRecord | null>(null);
  const [wfEnabled, setWfEnabled] = useState(true);
  const [wfAutoApproveBelow, setWfAutoApproveBelow] = useState('150');
  const [wfRequireManager, setWfRequireManager] = useState(true);
  const [wfRequireOwnerAbove, setWfRequireOwnerAbove] = useState('1000');
  const [liveAuditLogs, setLiveAuditLogs] = useState<AuditLogRecord[] | null>(null);

  const [tab, setTab] = useState<AdminTab>(() => mapRequestedTab(requestedAdminTab));

  useEffect(() => {
    if (requestedAdminTab) {
      setTab(mapRequestedTab(requestedAdminTab));
      setRequestedAdminTab(null);
    }
  }, [requestedAdminTab, setRequestedAdminTab]);

  // Create user state
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<AppRole>('work:employee');
  const [newUserStructureId, setNewUserStructureId] = useState('');
  const [newUserAdminPerms, setNewUserAdminPerms] = useState<AdminPermissionKey[]>([
    ...DEFAULT_BUSINESS_ADMIN_PERMISSIONS,
  ]);
  const [expandedPermUserId, setExpandedPermUserId] = useState<string | null>(null);

  // Teams & Departments state
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamType, setNewTeamType] = useState<StructureUnitRecord['structureType']>('team');
  const [newTeamLeadId, setNewTeamLeadId] = useState('');

  // Org settings state
  const org = workspace?.organization;
  const [orgName, setOrgName] = useState(org?.name ?? '');
  const [orgCurrency, setOrgCurrency] = useState<SupportedCurrency>(org?.currency ?? 'USD');
  const [orgTimezone, setOrgTimezone] = useState(org?.timezone ?? 'UTC');
  const [orgLogoUrl, setOrgLogoUrl] = useState(org?.logoUrl ?? '');
  const [orgSubdomain, setOrgSubdomain] = useState(org?.customSubdomain ?? '');
  const [workScheduleEnforced, setWorkScheduleEnforced] = useState(
    org?.workSchedule?.enforceSchedule ?? false
  );
  const [workStartTime, setWorkStartTime] = useState(org?.workSchedule?.startTime ?? '09:00');
  const [workEndTime, setWorkEndTime] = useState(org?.workSchedule?.endTime ?? '18:00');
  const [workDays, setWorkDays] = useState<number[]>(
    org?.workSchedule?.workDays ?? [1, 2, 3, 4, 5]
  );
  const [pointsPerMin, setPointsPerMin] = useState(
    String(org?.pointsConfig.pointsPerMinute ?? 1)
  );
  const [dailyBonus, setDailyBonus] = useState(
    String(org?.pointsConfig.dailyGoalBonus ?? 25)
  );
  const [welcomeBonus, setWelcomeBonus] = useState(
    String(org?.pointsConfig.welcomeBonus ?? 50)
  );
  const [requireDeductReason, setRequireDeductReason] = useState(
    org?.pointsConfig.requireReasonOnDeduct ?? true
  );
  const [allowSelfReg, setAllowSelfReg] = useState(
    org?.securityConfig.allowSelfRegistration ?? true
  );

  // Interruption policy state
  const [policyMode, setPolicyMode] = useState<InterruptionPolicyMode>(
    org?.interruptionPolicy?.mode ?? 'pause_and_register'
  );
  const [gracePeriodSeconds, setGracePeriodSeconds] = useState(
    String(org?.interruptionPolicy?.gracePeriodSeconds ?? 3)
  );
  const [maxInterruptionsPerSession, setMaxInterruptionsPerSession] = useState(
    String(org?.interruptionPolicy?.maxInterruptionsPerSession ?? 5)
  );
  const [autoCloseOnExceeded, setAutoCloseOnExceeded] = useState(
    org?.interruptionPolicy?.autoCloseOnExceeded ?? false
  );
  const [streaksEnabled, setStreaksEnabled] = useState(
    org?.featuresConfig?.streaksEnabled ?? true
  );
  const [requireTaskApproval, setRequireTaskApproval] = useState(
    org?.featuresConfig?.requireTaskApproval ?? true
  );
  const [allowGroupTasks, setAllowGroupTasks] = useState(
    org?.featuresConfig?.allowGroupTasks ?? true
  );

  useEffect(() => {
    if (!org) return;
    setOrgName(org.name);
    setOrgCurrency(org.currency);
    setOrgTimezone(org.timezone);
    setOrgLogoUrl(org.logoUrl ?? '');
    setOrgSubdomain(org.customSubdomain ?? '');
    setWorkScheduleEnforced(org.workSchedule?.enforceSchedule ?? false);
    setWorkStartTime(org.workSchedule?.startTime ?? '09:00');
    setWorkEndTime(org.workSchedule?.endTime ?? '18:00');
    setWorkDays(org.workSchedule?.workDays ?? [1, 2, 3, 4, 5]);
    setPointsPerMin(String(org.pointsConfig.pointsPerMinute));
    setDailyBonus(String(org.pointsConfig.dailyGoalBonus));
    setWelcomeBonus(String(org.pointsConfig.welcomeBonus));
    setRequireDeductReason(org.pointsConfig.requireReasonOnDeduct);
    setAllowSelfReg(org.securityConfig.allowSelfRegistration);
    if (org.interruptionPolicy) {
      setPolicyMode(org.interruptionPolicy.mode);
      setGracePeriodSeconds(String(org.interruptionPolicy.gracePeriodSeconds));
      setMaxInterruptionsPerSession(String(org.interruptionPolicy.maxInterruptionsPerSession));
      setAutoCloseOnExceeded(org.interruptionPolicy.autoCloseOnExceeded);
    }
    setStreaksEnabled(org.featuresConfig?.streaksEnabled ?? true);
    setRequireTaskApproval(org.featuresConfig?.requireTaskApproval ?? true);
    setAllowGroupTasks(org.featuresConfig?.allowGroupTasks ?? true);
  }, [org]);

  const role = workspace?.currentUser.role ?? 'work:employee';
  const delegation = workspace?.currentUser.customPermissions?.delegation;
  const isOwnerOrPlatform = role === 'work:owner' || role === 'platform:platform_admin';
  const isScopedManager = role === 'work:manager' || role === 'work:branch_admin';
  const isFullOrgAdminRole =
    role === 'work:admin' ||
    role === 'work:owner' ||
    role === 'platform:platform_admin';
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
    Boolean(delegation?.canGenerateEmployeeCodes) ||
    Boolean(delegation?.canPromoteToManager) ||
    Boolean(delegation?.canAssignPermissions);
  const hasAdminAccess = isFullOrgAdminRole || isScopedManager || hasDelegatedAdminPermissions;

  const canUnlimitedTeams = hasEntitlement('unlimited_teams_departments');
  const canMultiBranch = hasEntitlement('multi_branch_hierarchy');
  const canExportCsvJson = hasEntitlement('csv_json_exports');
  const canEnterpriseAuditLogs = hasEntitlement('enterprise_audit_logs');
  const canSeatExpansion = hasEntitlement('enterprise_seat_expansion');
  const canEnterpriseSla = hasEntitlement('enterprise_sla_config');
  const canDeptBudgets = hasEntitlement('enterprise_department_budgets');
  const canApprovalWorkflows = hasEntitlement('enterprise_approval_workflows');
  const hasAnyEnterpriseGovernance = canEnterpriseSla || canDeptBudgets || canApprovalWorkflows;

  useEffect(() => {
    if (!workspace || !org) return;
    if (tab === 'settings' && hasAnyEnterpriseGovernance && isFullOrgAdminRole) {
      void fetchEnterpriseGovernance().then((gov) => {
        if (!gov) return;
        if (gov.slaConfig) {
          setSlaConfig(gov.slaConfig);
          setSlaResponseHours(String(gov.slaConfig.responseTargetHours));
          setSlaUptimePct(String(gov.slaConfig.uptimeCommitmentPct));
          setSlaChannel(gov.slaConfig.dedicatedSupportChannel);
          setSlaEmail(gov.slaConfig.escalationEmail);
        }
        setDeptBudgets(gov.departmentBudgets);
        if (!deptBudgetStructureId && workspace.structures.length > 0) {
          setDeptBudgetStructureId(workspace.structures[0].id);
        }
        if (gov.approvalWorkflow) {
          setApprovalWorkflow(gov.approvalWorkflow);
          setWfEnabled(gov.approvalWorkflow.enabled);
          setWfAutoApproveBelow(String(gov.approvalWorkflow.autoApproveBelowCoins ?? 150));
          setWfRequireManager(gov.approvalWorkflow.requireManagerApproval !== false);
          setWfRequireOwnerAbove(String(gov.approvalWorkflow.requireOwnerApprovalAboveCoins ?? 1000));
        }
      });
    }
  }, [tab, hasAnyEnterpriseGovernance, isFullOrgAdminRole, workspace?.organization.id]);

  useEffect(() => {
    if (!workspace || !org) return;
    if (tab === 'audit' && canEnterpriseAuditLogs) {
      void fetchAdminAuditLogs({ limit: 50 }).then((res) => {
        if (res) setLiveAuditLogs(res.auditLogs);
      });
    }
  }, [tab, canEnterpriseAuditLogs, workspace?.organization.id]);

  if (!workspace || !org) return null;

  if (!hasAdminAccess) {
    return (
      <div className={embedded ? 'py-6' : 'mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8'}>
        <div className="luxury-card-gold rounded-2xl p-7 text-center">
          <Lock className="mx-auto h-9 w-9 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
          <h1 className="font-display mt-3 text-xl font-bold text-slate-950 dark:text-[#FFFFFF]">
            {ext.admin.permissionDeniedTitle}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {ext.admin.permissionDeniedBody}
          </p>
        </div>
      </div>
    );
  }

  const orgLocalized = localizeOrganization(org, locale);
  const businessRoles: AppRole[] = [
    'work:employee',
    'work:customer',
    'work:manager',
    'work:branch_admin',
    'work:owner',
    'work:admin',
  ];

  const managerCandidates = workspace.adminUsers.filter(
    (u) =>
      u.role === 'work:manager' ||
      u.role === 'work:branch_admin' ||
      u.role === 'work:admin' ||
      u.role === 'work:owner'
  );

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminCreateUser({
      displayName: newUserName,
      email: newUserEmail,
      role: newUserRole,
      structureId: newUserStructureId || undefined,
      adminPermissions:
        newUserRole === 'work:admin' && isOwnerOrPlatform ? newUserAdminPerms : undefined,
    });
    if (res.ok) {
      setNewUserName('');
      setNewUserEmail('');
      setNewUserStructureId('');
      setNewUserAdminPerms([...DEFAULT_BUSINESS_ADMIN_PERMISSIONS]);
      if (res.invitation) {
        setLatestInvitation(res.invitation);
        setInviteCopied(false);
      }
    }
  };

  const handleToggleNewUserPerm = (perm: AdminPermissionKey) => {
    setNewUserAdminPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleToggleExistingAdminPerm = async (
    targetUserId: string,
    currentPerms: readonly AdminPermissionKey[] | undefined,
    perm: AdminPermissionKey
  ) => {
    const base = Array.isArray(currentPerms)
      ? currentPerms
      : [...DEFAULT_BUSINESS_ADMIN_PERMISSIONS];
    const next = base.includes(perm) ? base.filter((p) => p !== perm) : [...base, perm];
    await adminUpdateUser(targetUserId, { adminPermissions: next });
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    const ok = await createStructure({
      name: newTeamName.trim(),
      structureType: newTeamType,
      leadUserId: newTeamLeadId || undefined,
    });
    if (ok) {
      setNewTeamName('');
      setNewTeamLeadId('');
    }
  };

  const handleToggleWorkDay = (dayIdx: number) => {
    setWorkDays((prev) =>
      prev.includes(dayIdx)
        ? prev.filter((d) => d !== dayIdx)
        : [...prev, dayIdx].sort((a, b) => a - b)
    );
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await adminUpdateOrganization({
      name: orgName,
      logoUrl: orgLogoUrl.trim() ? orgLogoUrl.trim() : null,
      customSubdomain: orgSubdomain.trim() ? orgSubdomain.trim() : null,
      ageGroupTier: 'university_adult',
      currency: orgCurrency,
      timezone: orgTimezone,
      pointsConfig: {
        pointsPerMinute: Number(pointsPerMin),
        dailyGoalBonus: Number(dailyBonus),
        welcomeBonus: Number(welcomeBonus),
        requireReasonOnDeduct: requireDeductReason,
      },
      workSchedule: {
        enforceSchedule: workScheduleEnforced,
        startTime: workStartTime,
        endTime: workEndTime,
        workDays,
      },
      securityConfig: {
        allowSelfRegistration: allowSelfReg,
      },
      featuresConfig: {
        streaksEnabled,
        requireTaskApproval,
        allowGroupTasks,
      },
      interruptionPolicy: {
        mode: policyMode,
        gracePeriodSeconds: Number(gracePeriodSeconds),
        maxInterruptionsPerSession: Number(maxInterruptionsPerSession),
        autoCloseOnExceeded,
      },
    });
    if (ok) {
      setCurrencyOverride(orgCurrency);
    }
  };

  const teamsCopy = {
    tabLabel: isHe ? 'צוותים ומחלקות' : isKa ? 'გუნდები' : 'Teams & Structure',
    createHeading: isHe ? 'הקמת צוות או מחלקה חדשה' : isKa ? 'ახალი გუნდის შექმნა' : 'Create Department or Team',
    namePlaceholder: isHe ? 'לדוגמה: הנדסת מוצר / צוות מחקר' : isKa ? 'მაგ: პროდუქტის ინჟინერია' : 'e.g. Product Engineering',
    typeTeam: isHe ? 'צוות עבודה' : isKa ? 'გუნდი' : 'Team',
    typeDepartment: isHe ? 'מחלקה' : isKa ? 'დეპარტამენტი' : 'Department',
    typeBranch: isHe ? 'סניף / משרד' : isKa ? 'ფილიალი' : 'Branch Office',
    leadLabel: isHe ? 'מנהל מוביל' : isKa ? 'ხელმძღვანელი' : 'Team Lead',
    noLead: isHe ? 'ללא שיוך מנהל' : isKa ? 'მენეჯერის გარეშე' : 'Unassigned',
    createBtn: isHe ? 'יצירת יחידה' : isKa ? 'შექმნა' : 'Add Team',
    activeLabel: isHe ? 'פעיל' : isKa ? 'აქტიური' : 'Active',
    inactiveLabel: isHe ? 'מושהה' : isKa ? 'გაჩერებული' : 'Inactive',
    emptyTeams: isHe ? 'טרם הוגדרו צוותים בארגון.' : isKa ? 'გუნდები ჯერ არ არის შექმნილი.' : 'No teams or departments configured yet.',
  };

  const weekdayLabels = isHe
    ? ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']
    : isKa
    ? ['კვ', 'ორ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ']
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const allTabItems: ReadonlyArray<{ id: AdminTab; label: string; icon: typeof Users }> = [
    { id: 'analytics', label: ext.admin.tabAnalytics, icon: BarChart3 },
    { id: 'users', label: ext.admin.tabUsers, icon: Users },
    { id: 'teams', label: teamsCopy.tabLabel, icon: Building2 },
    { id: 'rewards', label: ext.admin.tabStore, icon: ShoppingBag },
    { id: 'redemptions', label: ext.admin.tabRedemptions, icon: CheckCircle2 },
    { id: 'settings', label: ext.admin.tabSettings, icon: Settings },
    { id: 'audit', label: ext.admin.tabAudit, icon: Shield },
  ];

  const canAccessUsersTab =
    hasAdminPermission('manage_users') ||
    hasGranularPermission('users:invite') ||
    hasGranularPermission('users:assign_roles') ||
    Boolean(delegation?.canGenerateEmployeeCodes) ||
    Boolean(delegation?.canPromoteToManager) ||
    Boolean(delegation?.canAssignPermissions);

  const tabItems = allTabItems.filter((tItem) => {
    if (tItem.id === 'analytics') return hasAdminPermission('view_analytics');
    if (tItem.id === 'users') return canAccessUsersTab;
    if (tItem.id === 'teams') return isScopedManager || hasAdminPermission('manage_teams');
    if (tItem.id === 'rewards') return hasAdminPermission('manage_rewards');
    if (tItem.id === 'redemptions') return isScopedManager || hasAdminPermission('manage_redemptions');
    if (tItem.id === 'settings') return hasAdminPermission('manage_settings');
    if (tItem.id === 'audit') return hasAdminPermission('view_audit');
    return true;
  });

  const activeTab: AdminTab = tabItems.some((item) => item.id === tab)
    ? tab
    : tabItems[0]?.id ?? 'analytics';
  const occupiedSeatCount = workspace.adminUsers.filter((u) => u.status !== 'suspended').length;
  const safeOrgLogoPreview = getSafeLogoUrl(orgLogoUrl);

  return (
    <div className={embedded ? 'space-y-5' : 'mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8'}>
      <div className="flex flex-col justify-between gap-4 border-b border-[#E2DED5] pb-5 dark:border-white/[0.08] lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
            {orgLocalized.name} · {orgLocalized.subscriptionPlan} · {ext.roles[role]}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF] sm:text-3xl">
            {ext.admin.heading}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-[#A3A3A3]">
            {ext.admin.subheading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onNavigate &&
            (role === 'work:owner' ||
              role === 'work:admin' ||
              role === 'work:branch_admin' ||
              role === 'work:manager' ||
              hasGranularPermission('bonus:view')) && (
              <button
                type="button"
                onClick={() => onNavigate('bonus')}
                className="btn-gold-luxury inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold"
              >
                <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{BONUS_COPY[locale].navLabel}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
              </button>
            )}
          <div className="luxury-card-gold rounded-xl px-4 py-2.5 text-xs">
            <p className="font-semibold text-slate-500 dark:text-[#E8D59A]">
              {ext.admin.billingHeading}
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
              {formatMoney(org.monthlyPriceEstimate)} {ext.admin.perMonthShort} ·{' '}
              {occupiedSeatCount}/{org.seatLimit} {ext.admin.seatsSuffix}
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="mt-5 flex flex-wrap gap-1.5 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
        {tabItems.map((tItem) => {
          const Icon = tItem.icon;
          const active = activeTab === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTab(tItem.id)}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                active
                  ? 'btn-gold-luxury'
                  : 'luxury-card text-slate-700 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:border-[#F5C518]/30 dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{tItem.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-[#F5C518]/35 bg-[#D4AF37]/10 px-4 py-2.5 text-xs font-semibold text-[#8B6D1B] dark:border-[#F5C518]/30 dark:bg-[#171307]/85 dark:text-[#FFE26A]">
          {notice}
        </div>
      )}

      {/* TAB 0: Organization Analytics & Reports */}
      {activeTab === 'analytics' && (
        <div className="mt-5 space-y-5">
          <AdvancedAnalyticsCenter
            scopedOnly={isScopedManager}
            initialData={workspace.advancedAnalytics}
          />
        </div>
      )}

      {/* TAB 1: Employees, Access Codes, Promotions & Granular Permissions */}
      {activeTab === 'users' && (
        <div className="mt-5 space-y-6">
          {(hasAdminPermission('manage_users') ||
            hasGranularPermission('users:invite') ||
            Boolean(delegation?.canGenerateEmployeeCodes)) && (
            <OrgAccessCodesPanel
              scopedTeamOnly={
                isScopedManager || Boolean(workspace.currentUser.customPermissions?.teamScopedOnly)
              }
            />
          )}

          {(hasAdminPermission('manage_users') ||
            hasGranularPermission('users:assign_roles') ||
            Boolean(delegation?.canPromoteToManager) ||
            Boolean(delegation?.canAssignPermissions)) && (
            <EmployeeDirectoryAndPermissions
              scopedTeamOnly={
                isScopedManager || Boolean(workspace.currentUser.customPermissions?.teamScopedOnly)
              }
            />
          )}

          {(isFullOrgAdminRole || hasGranularPermission('users:create')) && (
          <form
            onSubmit={handleCreateUser}
            className="luxury-card rounded-2xl p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {ext.admin.addUserTitle}
              </h2>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {ent.governance.occupiedSeatsLabel}: {occupiedSeatCount}/{org.seatLimit}{' '}
                {ext.admin.seatsSuffix}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="text"
                required
                minLength={2}
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder={ext.admin.fullNamePlaceholder}
                className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              />
              <input
                type="email"
                required
                dir="ltr"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                placeholder={ext.admin.emailPlaceholder}
                className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              />
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as AppRole)}
                className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              >
                {businessRoles.map((r) => (
                  <option key={r} value={r}>
                    {ext.roles[r] ?? r}
                  </option>
                ))}
              </select>
              <select
                aria-label={ent.orgAdmin.departmentTeamLabel}
                value={newUserStructureId}
                onChange={(e) => setNewUserStructureId(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              >
                <option value="">{ent.orgAdmin.noTeamOption}</option>
                {workspace.structures.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {localizeStructureName(unit, locale)}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="btn-gold-luxury inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{ext.admin.createUserBtn}</span>
              </button>
            </div>

            {newUserRole === 'work:admin' && isOwnerOrPlatform && (
              <div className="mt-4 rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-4 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
                <p className="text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                  {ent.orgAdmin.adminPermissionsHeading}
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {ALL_BUSINESS_ADMIN_PERMISSIONS.map((perm) => (
                    <label
                      key={perm}
                      className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#A3A3A3]"
                    >
                      <input
                        type="checkbox"
                        checked={newUserAdminPerms.includes(perm)}
                        onChange={() => handleToggleNewUserPerm(perm)}
                        className="h-4 w-4 accent-[#F5C518]"
                      />
                      <span>{ent.orgAdmin.permissionLabels[perm]}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </form>
          )}

          {latestInvitation && (
            <div className="luxury-card-gold flex flex-col justify-between gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 text-xs">
                <p className="font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {isHe ? (
                    <>
                      הזמנה חד-פעמית נוצרה עבור{' '}
                      <span dir="ltr">{latestInvitation.email}</span>
                    </>
                  ) : isKa ? (
                    <>
                      ერთჯერადი მოწვევა გაიცა:{' '}
                      <span dir="ltr">{latestInvitation.email}</span>
                    </>
                  ) : (
                    <>
                      One-time invitation issued for{' '}
                      <span dir="ltr">{latestInvitation.email}</span>
                    </>
                  )}
                </p>
                <p
                  dir="ltr"
                  className="mt-1 truncate font-mono text-[11px] text-[#8B6D1B] dark:text-[#FFE26A]"
                >
                  {`${typeof window !== 'undefined' ? window.location.origin : ''}/?invite=${latestInvitation.token}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}/?invite=${latestInvitation.token}`;
                    void navigator.clipboard?.writeText(url);
                    setInviteCopied(true);
                  }}
                  className="btn-gold-luxury inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {inviteCopied ? ent.orgAdmin.copiedNotice : ent.orgAdmin.copyLinkBtn}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setLatestInvitation(null)}
                  aria-label={ext.auth.closeAria}
                  className="rounded p-1.5 text-slate-500 hover:bg-[#F5C518]/20 dark:text-[#A3A3A3]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {(isFullOrgAdminRole || hasGranularPermission('users:edit') || hasGranularPermission('users:suspend')) && (
          <div className="luxury-card overflow-x-auto rounded-2xl p-5">
            <table className="w-full min-w-[760px] text-start text-sm">
              <thead>
                <tr className="border-b border-[#E2DED5] text-xs text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                  <th className="py-2.5 text-start">{ext.admin.colUser}</th>
                  <th className="py-2.5 text-start">{ext.admin.colRole}</th>
                  <th className="py-2.5 text-start">{ent.orgAdmin.departmentTeamLabel}</th>
                  <th className="py-2.5 text-start">{ext.admin.colCoins}</th>
                  <th className="py-2.5 text-start">{ext.admin.colStatus}</th>
                  <th className="py-2.5 text-end">{ext.admin.colControls}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {workspace.adminUsers.map((u) => {
                  const isPermExpanded = expandedPermUserId === u.id;
                  const effectiveAdminPerms = Array.isArray(u.adminPermissions)
                    ? u.adminPermissions
                    : [...DEFAULT_BUSINESS_ADMIN_PERMISSIONS];
                  return (
                    <React.Fragment key={u.id}>
                      <tr>
                        <td className="py-2.5">
                          <p className="font-semibold text-slate-950 dark:text-[#FFFFFF]">
                            {u.displayName}
                          </p>
                          <p dir="ltr" className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                            {u.email}
                          </p>
                        </td>
                        <td className="py-2.5">
                          <select
                            value={u.role}
                            disabled={u.role === 'platform:platform_admin' || busy}
                            onChange={(e) =>
                              void adminUpdateUser(u.id, { role: e.target.value as AppRole })
                            }
                            className="rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                          >
                            {u.role === 'platform:platform_admin' ? (
                              <option value="platform:platform_admin">{ext.roles[u.role]}</option>
                            ) : (
                              businessRoles.map((r) => (
                                <option key={r} value={r}>
                                  {ext.roles[r]}
                                </option>
                              ))
                            )}
                          </select>
                        </td>
                        <td className="py-2.5">
                          <select
                            aria-label={ent.orgAdmin.departmentTeamLabel}
                            value={u.structureId ?? ''}
                            disabled={busy}
                            onChange={(e) =>
                              void adminUpdateUser(u.id, {
                                structureId: e.target.value || null,
                              })
                            }
                            className="rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                          >
                            <option value="">{ent.orgAdmin.noTeamOption}</option>
                            {workspace.structures.map((unit) => (
                              <option key={unit.id} value={unit.id}>
                                {localizeStructureName(unit, locale)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                          {u.coinsBalance}
                        </td>
                        <td className="py-2.5 text-xs font-semibold">
                          <span
                            className={
                              u.status === 'active'
                                ? 'text-[#8B6D1B] dark:text-[#FFE26A]'
                                : u.status === 'invited'
                                ? 'text-[#A88932] dark:text-[#E8D59A]'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            {localizeStatus(u.status, locale)}
                          </span>
                        </td>
                        <td className="py-2.5 text-end">
                          <div className="inline-flex items-center gap-2">
                            {u.role === 'work:admin' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedPermUserId(isPermExpanded ? null : u.id)
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-[#A88932]/40 bg-[#D4AF37]/10 px-2.5 py-1 text-xs font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/20 dark:border-[#F5C518]/35 dark:text-[#FFE26A]"
                              >
                                <Shield className="h-3 w-3" aria-hidden="true" />
                                <span>{effectiveAdminPerms.length}/{ALL_BUSINESS_ADMIN_PERMISSIONS.length}</span>
                              </button>
                            )}
                            {u.status === 'invited' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  const inv = await adminReinviteUser(u.id);
                                  if (inv) {
                                    setLatestInvitation(inv);
                                    setInviteCopied(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#A88932]/40 bg-[#D4AF37]/10 px-2.5 py-1 text-xs font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/20 dark:border-[#F5C518]/35 dark:text-[#FFE26A]"
                              >
                                <MailPlus className="h-3 w-3" aria-hidden="true" />
                                <span>{ent.orgAdmin.reinviteBtn}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy || u.id === workspace.currentUser.id}
                              onClick={() =>
                                void adminUpdateUser(u.id, {
                                  status: u.status === 'suspended' ? 'active' : 'suspended',
                                })
                              }
                              className="rounded-lg border border-[#E2DED5] px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] disabled:opacity-40 dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                            >
                              {u.status === 'suspended' ? ext.admin.activateBtn : ext.admin.suspendBtn}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {u.role === 'work:admin' && isPermExpanded && (
                        <tr>
                          <td colSpan={6} className="bg-[#F7F6F2]/70 px-4 py-3 dark:bg-[#0B0B0B]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                                {ent.orgAdmin.adminPermissionsHeading} — {u.displayName}
                              </p>
                              {!isOwnerOrPlatform && (
                                <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                                  {ent.orgAdmin.ownerOnlyPermNote}
                                </span>
                              )}
                            </div>
                            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                              {ALL_BUSINESS_ADMIN_PERMISSIONS.map((perm) => (
                                <label
                                  key={perm}
                                  className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#A3A3A3]"
                                >
                                  <input
                                    type="checkbox"
                                    disabled={busy || !isOwnerOrPlatform}
                                    checked={effectiveAdminPerms.includes(perm)}
                                    onChange={() =>
                                      void handleToggleExistingAdminPerm(
                                        u.id,
                                        u.adminPermissions,
                                        perm
                                      )
                                    }
                                    className="h-4 w-4 accent-[#F5C518]"
                                  />
                                  <span>{ent.orgAdmin.permissionLabels[perm]}</span>
                                </label>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}

          {/* Organization Invitations & Access Links */}
          <section className="luxury-card rounded-2xl p-5">
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ent.orgAdmin.invitationsHeading}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ent.orgAdmin.invitationsSubtitle}
            </p>
            {orgInvitations.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500 dark:text-[#A3A3A3]">
                {ent.orgAdmin.noInvitations}
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {orgInvitations.map((inv) => {
                  const statusLabel =
                    inv.status === 'pending'
                      ? ent.orgAdmin.statusPending
                      : inv.status === 'accepted'
                      ? ent.orgAdmin.statusAccepted
                      : inv.status === 'revoked'
                      ? ent.orgAdmin.statusRevoked
                      : ent.orgAdmin.statusExpired;
                  return (
                    <li
                      key={inv.id}
                      className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                            {inv.displayName}
                          </p>
                          <span className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                            {ext.roles[inv.role] ?? inv.role}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                              inv.status === 'pending'
                                ? 'bg-[#D4AF37]/15 text-[#8B6D1B] dark:text-[#FFE26A]'
                                : inv.status === 'accepted'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p dir="ltr" className="mt-0.5 font-mono text-xs text-slate-500 dark:text-[#A3A3A3]">
                          {inv.email} · {formatLocaleDateTime(inv.expiresAt, locale)}
                        </p>
                      </div>

                      {inv.status === 'pending' && (
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              const nextInv = await adminReinviteUser(inv.userId);
                              if (nextInv) {
                                setLatestInvitation(nextInv);
                                setInviteCopied(false);
                              }
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#A88932]/40 bg-[#D4AF37]/10 px-3 text-xs font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/20 dark:border-[#F5C518]/35 dark:text-[#FFE26A]"
                          >
                            <MailPlus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{ent.orgAdmin.reinviteBtn}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void revokeOrgInvitation(inv.id)}
                            className="min-h-[34px] rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                          >
                            {ent.orgAdmin.revokeInviteBtn}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Teams & Department Structure */}
      {activeTab === 'teams' && (
        <div className="mt-5 space-y-5">
          {(() => {
            const teamLimitReached = !canUnlimitedTeams && workspace.structures.length >= 5;
            return (
              <form
                onSubmit={handleCreateTeam}
                className="luxury-card rounded-2xl p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {teamsCopy.createHeading}
                  </h2>
                  {!canUnlimitedTeams && (
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {workspace.structures.length} / 5 {teamsCopy.typeTeam}
                    </span>
                  )}
                </div>
                {(!canUnlimitedTeams || !canMultiBranch) && (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                    {!canUnlimitedTeams
                      ? isHe
                        ? 'חבילת Starter תומכת בעד 5 צוותים. מחלקות וצוותים ללא הגבלה זמינים החל מחבילת Growth.'
                        : isKa
                        ? 'Starter გეგმა იტევს მაქსიმუმ 5 გუნდს. შეუზღუდავი გუნდები და დეპარტამენტები ხელმისაწვდომია Growth-დან.'
                        : 'Starter supports up to 5 teams. Upgrade to Growth for unlimited teams & departments, or Enterprise for multi-branch hierarchy.'
                      : isHe
                      ? 'ניהול סניפים מרובים זמין בחבילת Enterprise.'
                      : isKa
                      ? 'მრავალფილიალიანი იერარქია ხელმისაწვდომია Enterprise გეგმაში.'
                      : 'Multi-branch hierarchy is available on the Enterprise plan.'}
                  </p>
                )}
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <input
                    type="text"
                    required
                    minLength={2}
                    disabled={teamLimitReached}
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    placeholder={teamsCopy.namePlaceholder}
                    className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                  <select
                    value={newTeamType}
                    disabled={teamLimitReached}
                    onChange={(e) =>
                      setNewTeamType(e.target.value as StructureUnitRecord['structureType'])
                    }
                    className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="team">{teamsCopy.typeTeam}</option>
                    <option value="department" disabled={!canUnlimitedTeams}>
                      {teamsCopy.typeDepartment} {!canUnlimitedTeams ? '(Growth+)' : ''}
                    </option>
                    <option value="branch" disabled={!canMultiBranch}>
                      {teamsCopy.typeBranch} {!canMultiBranch ? '(Enterprise)' : ''}
                    </option>
                  </select>
                  <select
                    value={newTeamLeadId}
                    disabled={teamLimitReached}
                    onChange={(e) => setNewTeamLeadId(e.target.value)}
                    className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="">{teamsCopy.noLead}</option>
                    {managerCandidates.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={busy || teamLimitReached}
                    className="btn-gold-luxury inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{teamsCopy.createBtn}</span>
                  </button>
                </div>
              </form>
            );
          })()}

          <div className="luxury-card rounded-2xl p-5">
            {workspace.structures.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-[#A3A3A3]">
                {teamsCopy.emptyTeams}
              </p>
            ) : (
              <div className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {workspace.structures.map((unit) => (
                  <div
                    key={unit.id}
                    className="flex flex-col justify-between gap-4 py-4 lg:flex-row lg:items-center"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                        {localizeStructureType(unit.structureType, locale)} ·{' '}
                        {unit.active ? teamsCopy.activeLabel : teamsCopy.inactiveLabel}
                      </p>
                      <h3 className="font-display mt-0.5 text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                        {localizeStructureName(unit, locale)}
                      </h3>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                        {unit.participantCount} {ext.teacher.participantsLabel} ·{' '}
                        {unit.weeklyAggregateMinutes}
                        {ext.dashboard.minuteShort} · {unit.goalParticipationRate}% {ext.teacher.goalSuffix}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={teamsCopy.leadLabel}
                        value={unit.leadUserId ?? ''}
                        disabled={busy || !isFullOrgAdminRole}
                        onChange={(e) =>
                          void updateStructure(unit.id, {
                            leadUserId: e.target.value || null,
                          })
                        }
                        className="min-h-[36px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                      >
                        <option value="">{teamsCopy.noLead}</option>
                        {managerCandidates.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName}
                          </option>
                        ))}
                      </select>

                      {isFullOrgAdminRole && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void updateStructure(unit.id, { active: !unit.active })}
                            className="min-h-[36px] rounded-lg border border-[#E2DED5] px-3 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                          >
                            {unit.active ? ext.admin.suspendBtn : ext.admin.activateBtn}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deleteStructure(unit.id)}
                            aria-label={ext.tasksGoals.deleteBtn}
                            className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[#E2DED5] px-2.5 text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-white/[0.12] dark:text-[#A3A3A3]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Corporate Rewards Catalog */}
      {activeTab === 'rewards' && <StoreManagementCenter />}

      {/* TAB 4: Redemptions Approval Queue */}
      {activeTab === 'redemptions' && (
        <div className="luxury-card mt-5 rounded-2xl p-5">
          {workspace.orgRedemptions.length === 0 ? (
            <div className="py-8 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-slate-300 dark:text-[#A3A3A3]/40" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.admin.emptyRedemptions}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
              {workspace.orgRedemptions.map((ord) => {
                const localOrd = localizeRedemption(ord, locale);
                return (
                  <li
                    key={ord.id}
                    className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                        {localOrd.rewardTitle}
                      </p>
                      <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                        {ord.userName} ·{' '}
                        <span dir="ltr" className="font-mono">
                          {ord.redemptionCode}
                        </span>{' '}
                        · -{ord.coinCost} {ext.store.coinsUnit} ·{' '}
                        {localizeStatus(ord.status, locale)}
                      </p>
                    </div>
                    {(ord.status === 'requested' || ord.status === 'approved' || ord.status === 'ready') && (
                      <div className="flex flex-wrap gap-2">
                        {ord.status === 'requested' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void resolveRedemption(ord.id, 'approved')}
                            className="btn-gold-luxury min-h-[36px] rounded-xl px-3 text-xs"
                          >
                            {ext.teacher.approveBtn}
                          </button>
                        )}
                        {(ord.status === 'requested' || ord.status === 'approved') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void resolveRedemption(ord.id, 'ready')}
                            className="min-h-[36px] rounded-xl border border-[#A88932]/40 bg-[#D4AF37]/10 px-3 text-xs font-semibold text-[#8B6D1B] dark:border-[#F5C518]/35 dark:bg-[#F5C518]/12 dark:text-[#FFE26A]"
                          >
                            {ext.teacher.readyBtn}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void resolveRedemption(ord.id, 'fulfilled')}
                          className="btn-gold-luxury min-h-[36px] rounded-xl px-3 text-xs"
                        >
                          {ext.teacher.fulfillBtn}
                        </button>
                        {ord.status === 'requested' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void resolveRedemption(ord.id, 'rejected')}
                            className="min-h-[36px] rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                          >
                            {ext.teacher.rejectBtn}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void resolveRedemption(ord.id, 'cancelled')}
                            className="min-h-[36px] rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                          >
                            {ext.teacher.cancelRedemptionBtn}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* TAB 5: Organization Settings, Policy, Currency & Subscription */}
      {activeTab === 'settings' && (
        <div className="mt-5 space-y-5">
          {isFullOrgAdminRole && hasAdminPermission('manage_settings') && (
            <form
              onSubmit={handleSaveOrg}
              className="luxury-card rounded-2xl p-5 sm:p-6"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.orgNameLabel}
                  </label>
                  <input
                    type="text"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.currencyLabel}
                  </label>
                  <select
                    value={orgCurrency}
                    onChange={(e) => setOrgCurrency(e.target.value as SupportedCurrency)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="USD">{ext.profile.currencies.USD}</option>
                    <option value="ILS">{ext.profile.currencies.ILS}</option>
                    <option value="EUR">{ext.profile.currencies.EUR}</option>
                    <option value="GBP">{ext.profile.currencies.GBP}</option>
                    <option value="GEL">{ext.profile.currencies.GEL}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.timezoneLabel}
                  </label>
                  <select
                    value={orgTimezone}
                    onChange={(e) => setOrgTimezone(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="Asia/Jerusalem">{ext.admin.tzJerusalem}</option>
                    <option value="America/New_York">{ext.admin.tzNewYork}</option>
                    <option value="Europe/London">{ext.admin.tzLondon}</option>
                    <option value="Asia/Tbilisi">{ext.admin.tzTbilisi}</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>
              </div>

              {/* Workspace Branding & Custom Subdomain */}
              <div className="mt-5 border-t border-[#E2DED5] pt-5 dark:border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <Globe2 className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                  <h2 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {ent.orgAdmin.brandingHeading}
                  </h2>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {ent.orgAdmin.logoUrlLabel}
                    </label>
                    <div className="mt-1 flex items-center gap-3">
                      <input
                        type="text"
                        dir="ltr"
                        value={orgLogoUrl}
                        onChange={(e) => setOrgLogoUrl(e.target.value)}
                        placeholder={ent.orgAdmin.logoUrlPlaceholder}
                        className="min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                      />
                      {safeOrgLogoPreview && (
                        <img
                          src={safeOrgLogoPreview}
                          alt={orgName}
                          className="h-10 w-10 shrink-0 rounded-xl border border-[#F5C518]/40 object-cover bg-[#0A0A0A]"
                        />
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {ent.orgAdmin.subdomainLabel}
                    </label>
                    <div className="mt-1 flex items-center rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 focus-within:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A]">
                      <input
                        type="text"
                        dir="ltr"
                        value={orgSubdomain}
                        onChange={(e) => setOrgSubdomain(e.target.value)}
                        placeholder={ent.orgAdmin.subdomainPlaceholder}
                        className="min-h-[40px] w-full bg-transparent font-mono text-xs text-slate-950 outline-none dark:text-[#FFFFFF]"
                      />
                      <span dir="ltr" className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {ent.orgAdmin.subdomainPreviewSuffix}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.pointsPerMinLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={pointsPerMin}
                    onChange={(e) => setPointsPerMin(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.dailyBonusLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={dailyBonus}
                    onChange={(e) => setDailyBonus(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                    {ext.admin.welcomeBonusLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={welcomeBonus}
                    onChange={(e) => setWelcomeBonus(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
              </div>

              {/* Corporate Work Schedule Hours */}
              <div className="mt-5 border-t border-[#E2DED5] pt-5 dark:border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                  <h2 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {ent.orgAdmin.workScheduleHeading}
                  </h2>
                </div>
                <label className="mt-3 flex items-center gap-2.5 text-sm text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={workScheduleEnforced}
                    onChange={(e) => setWorkScheduleEnforced(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{ent.orgAdmin.enforceWorkScheduleLabel}</span>
                </label>

                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {ent.orgAdmin.workStartLabel}
                    </label>
                    <input
                      type="time"
                      dir="ltr"
                      value={workStartTime}
                      onChange={(e) => setWorkStartTime(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {ent.orgAdmin.workEndLabel}
                    </label>
                    <input
                      type="time"
                      dir="ltr"
                      value={workEndTime}
                      onChange={(e) => setWorkEndTime(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {ent.orgAdmin.workDaysLabel}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {weekdayLabels.map((dayLabel, idx) => {
                        const selected = workDays.includes(idx);
                        return (
                          <button
                            key={dayLabel}
                            type="button"
                            onClick={() => handleToggleWorkDay(idx)}
                            className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                              selected
                                ? 'border-[#F5C518]/60 bg-[#D4AF37]/20 text-[#8B6D1B] dark:text-[#FFE26A]'
                                : 'border-[#E2DED5] text-slate-600 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#A3A3A3] dark:hover:bg-white/[0.05]'
                            }`}
                          >
                            {dayLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Smart Focus Interruption Policy Configuration */}
              <div className="mt-5 border-t border-[#E2DED5] pt-5 dark:border-white/[0.08]">
                <h2 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {ext.admin.interruptionPolicyHeading}
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {ext.admin.policyModeLabel}
                    </label>
                    <select
                      value={policyMode}
                      onChange={(e) => setPolicyMode(e.target.value as InterruptionPolicyMode)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    >
                      <option value="pause_and_register">{ext.admin.modePauseRegister}</option>
                      <option value="pause_only">{ext.admin.modePauseOnly}</option>
                      <option value="register_only">{ext.admin.modeRegisterOnly}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {ext.admin.gracePeriodLabel}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={gracePeriodSeconds}
                      onChange={(e) => setGracePeriodSeconds(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-[#A3A3A3]">
                      {ext.admin.maxInterruptionsLabel}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={maxInterruptionsPerSession}
                      onChange={(e) => setMaxInterruptionsPerSession(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                  </div>
                </div>
                <label className="mt-3 flex items-center gap-2.5 text-sm text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={autoCloseOnExceeded}
                    onChange={(e) => setAutoCloseOnExceeded(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{ext.admin.autoCloseExceededLabel}</span>
                </label>
              </div>

              <div className="mt-5 space-y-2 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
                <h2 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {ext.admin.featuresHeading}
                </h2>
                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={streaksEnabled}
                    onChange={(e) => setStreaksEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{ext.admin.streaksEnabledLabel}</span>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={requireTaskApproval}
                    onChange={(e) => setRequireTaskApproval(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{ext.admin.requireTaskApprovalLabel}</span>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={allowGroupTasks}
                    onChange={(e) => setAllowGroupTasks(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{ext.admin.allowGroupTasksLabel}</span>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={requireDeductReason}
                    onChange={(e) => setRequireDeductReason(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{ext.admin.requireDeductReasonLabel}</span>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={allowSelfReg}
                    onChange={(e) => setAllowSelfReg(e.target.checked)}
                    className="h-4 w-4 accent-[#F5C518]"
                  />
                  <span>{ext.admin.allowSelfRegLabel}</span>
                </label>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {ext.admin.activeDisplayCurrencyLabel} {effectiveCurrency}
                </span>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-gold-luxury min-h-[42px] rounded-xl px-6 text-xs"
                >
                  {ext.admin.saveSettingsBtn}
                </button>
              </div>
            </form>
          )}

          {/* Organization Subscription & Trial Self-Service Upgrade */}
          <section className="luxury-card-gold rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {ext.subscriptions.tenantCardHeading}
                </h2>
              </div>
              {subscriptionSummary?.isTrial && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5C518]/45 bg-[#D4AF37]/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    {subscriptionSummary.daysRemaining} {ent.trialBanner.daysRemainingSuffix}
                  </span>
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {subscriptionSummary?.isTrial
                ? ent.trialBanner.noAutoChargeNote
                : ext.subscriptions.tenantCardManagedNote}
            </p>
            <div className="mt-4 grid grid-cols-1 divide-y divide-[#E2DED5] border-t border-[#E2DED5] dark:divide-white/[0.08] dark:border-white/[0.08] sm:grid-cols-3 sm:divide-y-0 sm:gap-4 sm:pt-4">
              <div className="py-3 sm:py-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {ext.subscriptions.tenantCardPlanLabel}
                </p>
                <p className="mt-1 text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {workspace.organization.subscriptionPlan}
                </p>
              </div>
              <div className="py-3 sm:py-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {ext.subscriptions.tenantCardStatusLabel}
                </p>
                <p className="mt-1 text-sm font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                  {localizeStatus(workspace.organization.subscriptionStatus, locale)}
                </p>
              </div>
              <div className="py-3 sm:py-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                  {ext.subscriptions.tenantCardSeatsLabel}
                </p>
                <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                  {workspace.adminUsers.length} / {workspace.organization.seatLimit}
                </p>
              </div>
            </div>

            {subscriptionSummary?.scheduledPlanChange && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs">
                <div>
                  <p className="font-bold text-amber-800 dark:text-[#FFE26A]">
                    {isHe
                      ? `שינוי תוכנית מתוזמן: ${subscriptionSummary.scheduledPlanChange.targetPlanTier}`
                      : isKa
                      ? `დაგეგმილი გეგმის ცვლილება: ${subscriptionSummary.scheduledPlanChange.targetPlanTier}`
                      : `Scheduled Plan Downgrade: ${subscriptionSummary.scheduledPlanChange.targetPlanTier} (${subscriptionSummary.scheduledPlanChange.targetSeatLimit} seats)`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-700 dark:text-[#D4D4D4]">
                    {isHe ? 'תאריך כניסה לתוקף:' : isKa ? 'ამოქმედების თარიღი:' : 'Effective on renewal:'}{' '}
                    <span className="font-mono">
                      {formatLocaleDateTime(subscriptionSummary.scheduledPlanChange.effectiveAt, locale)}
                    </span>
                  </p>
                </div>
                {isOwnerOrPlatform && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void cancelScheduledPlanChange()}
                    className="min-h-[34px] rounded-lg border border-amber-600/40 bg-white px-3 text-xs font-semibold text-amber-900 hover:bg-amber-50 dark:bg-[#141414] dark:text-[#FFE26A]"
                  >
                    {isHe
                      ? 'ביטול שינוי מתוזמן'
                      : isKa
                      ? 'დაგეგმილი ცვლილების გაუქმება'
                      : 'Cancel Scheduled Downgrade'}
                  </button>
                )}
              </div>
            )}

            {isOwnerOrPlatform && (
              <>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const tierCap = upgradeTier === 'starter' ? 25 : upgradeTier === 'growth' ? 100 : 10000;
                    const boundedSeats = Math.min(tierCap, Math.max(5, Number(upgradeSeats) || tierCap));
                    const planRank: Record<SubscriptionPlanTier, number> = {
                      starter: 1,
                      growth: 2,
                      enterprise: 3,
                      custom: 3,
                      institutional: 3,
                    };
                    const isMidCycleDowngrade =
                      Boolean(subscriptionSummary) &&
                      !subscriptionSummary?.isTrial &&
                      subscriptionSummary?.status === 'active' &&
                      (planRank[upgradeTier] ?? 2) <
                        (planRank[subscriptionSummary?.planTier ?? 'growth'] ?? 2);
                    if (isMidCycleDowngrade) {
                      await updateBusinessSubscription({
                        planTier: upgradeTier,
                        billingCycle: upgradeCycle,
                        seatLimit: boundedSeats,
                        autoRenew: true,
                      });
                    } else {
                      await renewBusinessSubscriptionSelfService({
                        planTier: upgradeTier,
                        billingCycle: upgradeCycle,
                        seatLimit: boundedSeats,
                        paymentMethod: upgradeMethod,
                        autoRenew: true,
                      });
                    }
                  }}
                  className="mt-5 border-t border-[#E2DED5] pt-5 dark:border-white/[0.08]"
                >
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                    <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {subscriptionSummary?.isTrial
                        ? ent.trialBanner.upgradePlanBtn
                        : isHe
                        ? 'עדכון או חידוש תוכנית החברה'
                        : isKa
                        ? 'კომპანიის გამოწერის განახლება'
                        : 'Upgrade or Renew Company Subscription'}
                    </h3>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <select
                      aria-label={ent.entryPortal.planLabel}
                      value={upgradeTier}
                      onChange={(e) => {
                        const nextTier = e.target.value as SubscriptionPlanTier;
                        setUpgradeTier(nextTier);
                        const matched = effectivePlanCatalog.find((p) => p.tier === nextTier);
                        if (matched) setUpgradeSeats(String(matched.includedSeats));
                      }}
                      className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    >
                      {effectivePlanCatalog.map((p) => (
                        <option key={p.tier} value={p.tier}>
                          {p.name} (${p.monthlyPriceUsd} {ext.admin.perMonthShort})
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={ent.entryPortal.billingCycleLabel}
                      value={upgradeCycle}
                      onChange={(e) => setUpgradeCycle(e.target.value as SubscriptionBillingCycle)}
                      className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    >
                      <option value="monthly">{ent.entryPortal.cycleMonthly}</option>
                      <option value="quarterly">{ent.entryPortal.cycleQuarterly}</option>
                      <option value="annual">{ent.entryPortal.cycleAnnual}</option>
                    </select>
                    <input
                      type="number"
                      min={5}
                      max={upgradeTier === 'starter' ? 25 : upgradeTier === 'growth' ? 100 : 10000}
                      aria-label={ent.entryPortal.seatLimitLabel}
                      value={upgradeSeats}
                      onChange={(e) => setUpgradeSeats(e.target.value)}
                      className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                    <select
                      aria-label={ext.subscriptions.paymentMethodLabel}
                      value={upgradeMethod}
                      onChange={(e) =>
                        setUpgradeMethod(e.target.value as 'card' | 'wire_transfer' | 'invoice_net30')
                      }
                      className="min-h-[40px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    >
                      <option value="card">{ext.subscriptions.methodCard}</option>
                      <option value="wire_transfer">{ext.subscriptions.methodWire}</option>
                      <option value="invoice_net30">{ext.subscriptions.methodInvoice}</option>
                    </select>
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn-gold-luxury min-h-[40px] rounded-xl px-4 text-xs font-bold disabled:opacity-50"
                    >
                      {subscriptionSummary?.isTrial
                        ? ent.trialBanner.upgradePlanBtn
                        : isHe
                        ? 'הפעלת תוכנית'
                        : isKa
                        ? 'გეგმის გააქტიურება'
                        : 'Activate Plan'}
                    </button>
                  </div>
                </form>

                {/* Enterprise Paid Seat Expansion */}
                <div className="mt-5 border-t border-[#E2DED5] pt-5 dark:border-white/[0.08]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {isHe
                        ? 'הרחבת מושבים בתשלום (Enterprise)'
                        : isKa
                        ? 'დამატებითი ადგილების შეძენა (Enterprise)'
                        : 'Enterprise Paid Seat Expansion ($4/seat/mo)'}
                    </h3>
                    {!canSeatExpansion && (
                      <span className="text-[11px] font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                        Enterprise Only
                      </span>
                    )}
                  </div>
                  {canSeatExpansion ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const qty = Math.max(1, Number(extraSeatsQty) || 1);
                        await purchaseAdditionalSeats({
                          additionalSeats: qty,
                          reason: extraSeatsReason.trim() || undefined,
                          paymentConfirmed: extraSeatsPaidConfirmed,
                        });
                        setExtraSeatsReason('');
                      }}
                      className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4"
                    >
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        value={extraSeatsQty}
                        onChange={(e) => setExtraSeatsQty(e.target.value)}
                        aria-label="Additional Seats"
                        className="min-h-[38px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                      />
                      <input
                        type="text"
                        value={extraSeatsReason}
                        onChange={(e) => setExtraSeatsReason(e.target.value)}
                        placeholder={isHe ? 'הערה / מחלקה' : isKa ? 'შენიშვნა' : 'Department / note (optional)'}
                        className="min-h-[38px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                      />
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-[#D4D4D4]">
                        <input
                          type="checkbox"
                          checked={extraSeatsPaidConfirmed}
                          onChange={(e) => setExtraSeatsPaidConfirmed(e.target.checked)}
                          className="h-4 w-4 accent-[#F5C518]"
                        />
                        <span>
                          {isHe
                            ? `אישור תשלום (${formatMoney((Number(extraSeatsQty) || 0) * 4)}/חודש)`
                            : `Confirm +${formatMoney((Number(extraSeatsQty) || 0) * 4)}/mo`}
                        </span>
                      </label>
                      <button
                        type="submit"
                        disabled={busy || !extraSeatsPaidConfirmed}
                        className="btn-gold-luxury min-h-[38px] rounded-xl px-4 text-xs font-bold disabled:opacity-50"
                      >
                        {isHe ? 'רכישת מושבים' : isKa ? 'ადგილების დამატება' : 'Add Paid Seats'}
                      </button>
                    </form>
                  ) : (
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                      {isHe
                        ? 'Starter מוגבל ל-25 מושבים ו-Growth ל-100 מושבים. הרחבת מושבים דינמית זמינה ב-Enterprise בלבד.'
                        : isKa
                        ? 'Starter შეზღუდულია 25, ხოლო Growth 100 ადგილამდე. ადგილების გაფართოება ხელმისაწვდომია Enterprise-ში.'
                        : 'Starter (max 25 seats) and Growth (max 100 seats) have fixed seat ceilings. Upgrade to Enterprise for paid seat expansion.'}
                    </p>
                  )}
                </div>
              </>
            )}
          </section>

          {/* Enterprise Governance Controls (SLA, Department Budgets, Approval Workflows) */}
          {isFullOrgAdminRole && (
            <section className="luxury-card rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {isHe
                      ? 'ממשל ארגוני מתקדם (Enterprise Governance)'
                      : isKa
                      ? 'Enterprise მმართველობა და SLA'
                      : 'Enterprise Governance (SLA, Department Budgets & Approvals)'}
                  </h2>
                </div>
                {!hasAnyEnterpriseGovernance && (
                  <span className="rounded-lg border border-[#F5C518]/40 bg-[#F5C518]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                    Enterprise Plan
                  </span>
                )}
              </div>

              {!hasAnyEnterpriseGovernance ? (
                <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {isHe
                    ? 'הגדרות SLA ייעודיות, תקציבי מחלקות ותהליכי אישור תגמולים זמינים למנויי Enterprise בלבד.'
                    : isKa
                    ? 'SLA კონფიგურაცია, დეპარტამენტის ბიუჯეტები და დამტკიცების ციკლები ხელმისაწვდომია Enterprise გეგმაში.'
                    : 'Custom Enterprise SLA commitments, department coin/cash sub-budgets, and multi-stage reward approval workflows require an active Enterprise subscription.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                  {/* Enterprise SLA Form */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await upsertEnterpriseSla({
                        responseTargetHours: Number(slaResponseHours) || 4,
                        uptimeCommitmentPct: Number(slaUptimePct) || 99.9,
                        dedicatedSupportChannel: slaChannel.trim() || 'Dedicated Support',
                        escalationEmail: slaEmail.trim() || workspace.currentUser.email,
                      });
                      if (res) setSlaConfig(res.slaConfig);
                    }}
                    className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-4 space-y-3 dark:border-white/[0.08] dark:bg-[#0A0A0A]"
                  >
                    <h3 className="font-display text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                      Enterprise SLA {slaConfig ? '✓' : ''}
                    </h3>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">Response (hrs)</span>
                        <input
                          type="number"
                          min={1}
                          max={72}
                          disabled={!canEnterpriseSla}
                          value={slaResponseHours}
                          onChange={(e) => setSlaResponseHours(e.target.value)}
                          className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 font-mono text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">Uptime %</span>
                        <input
                          type="number"
                          step="0.05"
                          min={95}
                          max={100}
                          disabled={!canEnterpriseSla}
                          value={slaUptimePct}
                          onChange={(e) => setSlaUptimePct(e.target.value)}
                          className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 font-mono text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                        />
                      </label>
                    </div>
                    <input
                      type="text"
                      disabled={!canEnterpriseSla}
                      value={slaChannel}
                      onChange={(e) => setSlaChannel(e.target.value)}
                      placeholder="Support channel"
                      className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                    />
                    <input
                      type="email"
                      dir="ltr"
                      disabled={!canEnterpriseSla}
                      value={slaEmail}
                      onChange={(e) => setSlaEmail(e.target.value)}
                      placeholder="escalation@company.com"
                      className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={busy || !canEnterpriseSla}
                      className="btn-gold-luxury min-h-[34px] w-full rounded-lg text-xs disabled:opacity-50"
                    >
                      Save SLA
                    </button>
                  </form>

                  {/* Department Budget Allocation Form */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!deptBudgetStructureId) return;
                      const res = await upsertDepartmentBudget({
                        structureId: deptBudgetStructureId,
                        monthlyCoinBudget: Number(deptBudgetCoins) || 0,
                        monthlyCashBudgetUsd: Number(deptBudgetCashUsd) || 0,
                        alertThresholdPct: Number(deptBudgetThresholdPct) || 80,
                      });
                      if (res) setDeptBudgets(res.departmentBudgets);
                    }}
                    className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-4 space-y-3 dark:border-white/[0.08] dark:bg-[#0A0A0A]"
                  >
                    <h3 className="font-display text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                      Department Budgets ({deptBudgets.length})
                    </h3>
                    <select
                      disabled={!canDeptBudgets}
                      value={deptBudgetStructureId}
                      onChange={(e) => setDeptBudgetStructureId(e.target.value)}
                      className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                    >
                      <option value="">Select unit...</option>
                      {workspace.structures.map((unit) => (
                        <option key={unit.id} value={unit.id}>
                          {localizeStructureName(unit, locale)}
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">Monthly Coins</span>
                        <input
                          type="number"
                          min={0}
                          disabled={!canDeptBudgets}
                          value={deptBudgetCoins}
                          onChange={(e) => setDeptBudgetCoins(e.target.value)}
                          className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 font-mono text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">Cash USD</span>
                        <input
                          type="number"
                          min={0}
                          disabled={!canDeptBudgets}
                          value={deptBudgetCashUsd}
                          onChange={(e) => setDeptBudgetCashUsd(e.target.value)}
                          className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 font-mono text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                        />
                      </label>
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      disabled={!canDeptBudgets}
                      value={deptBudgetThresholdPct}
                      onChange={(e) => setDeptBudgetThresholdPct(e.target.value)}
                      placeholder="Alert %"
                      className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 font-mono text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={busy || !canDeptBudgets || !deptBudgetStructureId}
                      className="btn-gold-luxury min-h-[34px] w-full rounded-lg text-xs disabled:opacity-50"
                    >
                      Save Dept Budget
                    </button>
                  </form>

                  {/* Reward Approval Workflow Form */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const res = await upsertApprovalWorkflow({
                        enabled: wfEnabled,
                        autoApproveBelowCoins: Number(wfAutoApproveBelow) || 0,
                        requireManagerApproval: wfRequireManager,
                        requireOwnerApprovalAboveCoins: Number(wfRequireOwnerAbove) || 1000,
                      });
                      if (res) setApprovalWorkflow(res.approvalWorkflow);
                    }}
                    className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-4 space-y-3 dark:border-white/[0.08] dark:bg-[#0A0A0A]"
                  >
                    <h3 className="font-display text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                      Approval Workflow {approvalWorkflow ? '✓' : ''}
                    </h3>
                    <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#D4D4D4]">
                      <input
                        type="checkbox"
                        disabled={!canApprovalWorkflows}
                        checked={wfEnabled}
                        onChange={(e) => setWfEnabled(e.target.checked)}
                        className="h-4 w-4 accent-[#F5C518]"
                      />
                      <span>Enable Multi-Stage Approval</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#D4D4D4]">
                      <input
                        type="checkbox"
                        disabled={!canApprovalWorkflows}
                        checked={wfRequireManager}
                        onChange={(e) => setWfRequireManager(e.target.checked)}
                        className="h-4 w-4 accent-[#F5C518]"
                      />
                      <span>Require Manager Sign-Off</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">Auto &lt; Coins</span>
                        <input
                          type="number"
                          min={0}
                          disabled={!canApprovalWorkflows}
                          value={wfAutoApproveBelow}
                          onChange={(e) => setWfAutoApproveBelow(e.target.value)}
                          className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 font-mono text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">Owner &gt; Coins</span>
                        <input
                          type="number"
                          min={0}
                          disabled={!canApprovalWorkflows}
                          value={wfRequireOwnerAbove}
                          onChange={(e) => setWfRequireOwnerAbove(e.target.value)}
                          className="min-h-[34px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 font-mono text-xs dark:border-white/[0.1] dark:bg-[#141414] dark:text-white"
                        />
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={busy || !canApprovalWorkflows}
                      className="btn-gold-luxury min-h-[34px] w-full rounded-lg text-xs disabled:opacity-50"
                    >
                      Save Workflow
                    </button>
                  </form>
                </div>
              )}
            </section>
          )}

          {/* Commercial Readiness Inventory */}
          <section className="luxury-card rounded-2xl p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                {ext.admin.commercialReadinessHeading}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.admin.commercialReadinessSub}
            </p>
            <div className="mt-4 grid grid-cols-1 divide-y divide-[#E2DED5] border-t border-[#E2DED5] dark:divide-white/[0.08] dark:border-white/[0.08] md:grid-cols-2 lg:grid-cols-3 lg:divide-y-0 lg:gap-4 lg:pt-4">
              {(
                [
                  {
                    title: ext.admin.readinessItems.database,
                    note: ext.admin.readinessItems.databaseNote,
                    status: ext.admin.readinessStatusActiveLocal,
                    tone: 'local',
                  },
                  {
                    title: ext.admin.readinessItems.auth,
                    note: ext.admin.readinessItems.authNote,
                    status: ext.admin.readinessStatusActiveLocal,
                    tone: 'local',
                  },
                  {
                    title: ext.admin.readinessItems.email,
                    note: ext.admin.readinessItems.emailNote,
                    status: ext.admin.readinessStatusNotConfigured,
                    tone: 'pending',
                  },
                  {
                    title: ext.admin.readinessItems.push,
                    note: ext.admin.readinessItems.pushNote,
                    status: ext.admin.readinessStatusBrowserOnly,
                    tone: 'browser',
                  },
                  {
                    title: ext.admin.readinessItems.billing,
                    note: ext.admin.readinessItems.billingNote,
                    status: ext.admin.readinessStatusNotConfigured,
                    tone: 'pending',
                  },
                  {
                    title: ext.admin.readinessItems.backups,
                    note: ext.admin.readinessItems.backupsNote,
                    status: ext.admin.readinessStatusActiveLocal,
                    tone: 'local',
                  },
                ] as const
              ).map((item) => (
                <div key={item.title} className="py-3 lg:border-b lg:border-[#E2DED5] lg:pb-4 lg:dark:border-white/[0.08]">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-slate-950 dark:text-[#FFFFFF]">{item.title}</p>
                    <span
                      className={`shrink-0 text-[11px] font-bold ${
                        item.tone === 'local'
                          ? 'text-[#8B6D1B] dark:text-[#FFE26A]'
                          : item.tone === 'browser'
                          ? 'text-[#A88932] dark:text-[#E8D59A]'
                          : 'text-slate-500 dark:text-[#A3A3A3]'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                    {item.note}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: Audit Logs & Data Export */}
      {activeTab === 'audit' && (
        <div className="luxury-card mt-5 space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.admin.auditHeading}
            </h2>
            <div className="flex flex-wrap gap-2">
              {canEnterpriseAuditLogs && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const res = await fetchAdminAuditLogs({ limit: 50 });
                    if (res) setLiveAuditLogs(res.auditLogs);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#E2DED5] px-3 text-xs font-semibold text-slate-800 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
                >
                  <span>{isHe ? 'רענון' : isKa ? 'განახლება' : 'Refresh'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={!canExportCsvJson || busy}
                onClick={() => void downloadReportExport('csv')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#E2DED5] px-3 text-xs font-semibold text-slate-800 hover:bg-[#F7F6F2] disabled:opacity-45 dark:border-white/[0.12] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06] dark:hover:text-[#FFFFFF]"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{ext.admin.exportCsv}</span>
              </button>
              <button
                type="button"
                disabled={!canExportCsvJson || busy}
                onClick={() => void downloadReportExport('json')}
                className="btn-gold-luxury inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-xs disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{ext.admin.exportJson}</span>
              </button>
            </div>
          </div>

          {!canExportCsvJson && (
            <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
              {isHe
                ? 'ייצוא CSV ו-JSON זמין החל מחבילת Growth.'
                : isKa
                ? 'CSV და JSON ექსპორტი ხელმისაწვდომია Growth გეგმიდან.'
                : 'CSV and JSON report exports are available starting on the Growth plan.'}
            </p>
          )}

          {!canEnterpriseAuditLogs ? (
            <div className="rounded-xl border border-[#F5C518]/30 bg-[#F5C518]/5 py-8 text-center px-4">
              <Lock className="mx-auto h-7 w-7 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <p className="mt-2 text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                {isHe
                  ? 'יומני ביקורת (Audit Logs) שמורים למנויי Enterprise'
                  : isKa
                  ? 'აუდიტის ჟურნალი ხელმისაწვდომია Enterprise გეგმაში'
                  : 'Organization Audit Logs require the Enterprise plan'}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
                {isHe
                  ? 'שדרג ל-Enterprise כדי לצפות בהיסטוריית ביקורת אבטחה ופעולות ארגוניות.'
                  : isKa
                  ? 'განაახლეთ Enterprise-ზე უსაფრთხოების და ადმინისტრაციული მოქმედებების სრული ჟურნალისთვის.'
                  : 'Upgrade to Enterprise to access full security and administrative audit logs.'}
              </p>
            </div>
          ) : (liveAuditLogs ?? workspace.auditLogs).length === 0 ? (
            <div className="py-8 text-center">
              <Shield className="mx-auto h-8 w-8 text-slate-300 dark:text-[#A3A3A3]/40" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-medium text-slate-500 dark:text-[#A3A3A3]">
                {ext.admin.emptyAudit}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
              {(liveAuditLogs ?? workspace.auditLogs).map((log) => {
                const localAudit = localizeAuditLog(log, locale);
                return (
                  <li
                    key={log.id}
                    className="flex flex-col justify-between gap-1 py-2.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                        {localAudit.action} · {ext.roles[log.actorRole] ?? log.actorRole}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-800 dark:text-[#FFFFFF]">
                        {localAudit.summary}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                      {formatLocaleDateTime(log.createdAt, locale)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
