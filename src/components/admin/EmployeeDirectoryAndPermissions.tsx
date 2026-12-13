import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Lock,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import { ENTERPRISE_COPY, type PermissionTemplateId } from '../../i18n/enterpriseCopy';
import { localizeStatus, localizeStructureName } from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import {
  GRANULAR_PERMISSION_DEFS,
  PERMISSION_TEMPLATES,
  ROLE_DEFAULT_GRANULAR_PERMISSIONS,
  type AppRole,
  type GranularPermissionCategory,
  type GranularPermissionKey,
  type ManagerDelegationFlags,
  type UserCustomPermissions,
} from '../../server/types';

interface DirectoryMemberRow {
  id: string;
  displayName: string;
  email: string;
  role: AppRole;
  structureId?: string;
  status: 'active' | 'invited' | 'suspended';
  customPermissions?: UserCustomPermissions;
  effectivePermissions: GranularPermissionKey[];
  inheritedPermissions: GranularPermissionKey[];
}

const CATEGORIES: readonly GranularPermissionCategory[] = [
  'user_management',
  'focus_management',
  'rewards_management',
  'bonus_management',
  'analytics',
  'organization_management',
];

const DELEGATION_FLAGS: ReadonlyArray<keyof ManagerDelegationFlags> = [
  'canInviteEmployees',
  'canGenerateEmployeeCodes',
  'canPromoteToManager',
  'canAssignPermissions',
];

export function EmployeeDirectoryAndPermissions({
  scopedTeamOnly = false,
}: {
  scopedTeamOnly?: boolean;
}) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const ent = ENTERPRISE_COPY[locale];
  const copy = ent.permissionsMatrix;

  const {
    workspace,
    publicBootstrap,
    hasGranularPermission,
    updateUserRoleTransition,
    updateUserCustomPermissions,
    busy,
  } = useFocusApp();

  const currentUser = workspace?.currentUser;
  const actorRole = currentUser?.role ?? 'work:employee';
  const isOwnerOrPlatform =
    actorRole === 'work:owner' || actorRole === 'platform:platform_admin';
  const isFullAdmin =
    isOwnerOrPlatform ||
    (actorRole === 'work:admin' && !currentUser?.customPermissions?.teamScopedOnly);
  const actorDelegation = currentUser?.customPermissions?.delegation;

  const canAssignRoles =
    !scopedTeamOnly && isFullAdmin
      ? true
      : hasGranularPermission('users:assign_roles') || Boolean(actorDelegation?.canPromoteToManager);
  const canEditPermissions =
    !scopedTeamOnly && isFullAdmin
      ? true
      : hasGranularPermission('users:assign_roles') || Boolean(actorDelegation?.canAssignPermissions);

  const allowManagerToAdminPromotion =
    workspace?.platformOverview?.platformSettings?.allowManagerToAdminPromotion ??
    true;
  const canPromoteToAdmin = isOwnerOrPlatform && allowManagerToAdminPromotion;

  const structures = workspace?.structures ?? [];
  const authorizedIds = workspace?.authorizedStructureIds ?? [];

  // Combine full adminUsers list when available, or fall back to scoped teacherRoster for delegated Managers
  const directoryMembers = useMemo<DirectoryMemberRow[]>(() => {
    if (!workspace) return [];
    const adminList = workspace.adminUsers ?? [];
    if (adminList.length > 0 && !scopedTeamOnly) {
      return adminList;
    }
    if (adminList.length > 0 && scopedTeamOnly) {
      return authorizedIds.length > 0
        ? adminList.filter((u) => !u.structureId || authorizedIds.includes(u.structureId))
        : adminList;
    }
    return (workspace.teacherRoster ?? []).map((m) => ({
      id: m.id,
      displayName: m.displayName,
      email: m.email,
      role: m.role,
      structureId: m.structureId,
      status: m.status,
      inheritedPermissions: [...(ROLE_DEFAULT_GRANULAR_PERMISSIONS[m.role] ?? [])],
      effectivePermissions: [...(ROLE_DEFAULT_GRANULAR_PERMISSIONS[m.role] ?? [])],
    }));
  }, [workspace, scopedTeamOnly, authorizedIds]);

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  // Role transition confirmation state
  const [pendingTargetRole, setPendingTargetRole] = useState<
    'work:employee' | 'work:manager' | 'work:admin' | 'work:branch_admin' | null
  >(null);
  const [transitionTeamId, setTransitionTeamId] = useState<string>('');
  const [transitionReason, setTransitionReason] = useState('');

  // Granular permission editor drafts
  const [draftGranted, setDraftGranted] = useState<GranularPermissionKey[]>([]);
  const [draftRestricted, setDraftRestricted] = useState<GranularPermissionKey[]>([]);
  const [draftTemplateId, setDraftTemplateId] = useState<string>('');
  const [draftTeamScopedOnly, setDraftTeamScopedOnly] = useState<boolean>(false);
  const [draftDelegation, setDraftDelegation] = useState<ManagerDelegationFlags>({});

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directoryMembers.filter((m) => {
      if (q && !m.displayName.toLowerCase().includes(q) && !m.email.toLowerCase().includes(q)) {
        return false;
      }
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (teamFilter !== 'all' && (m.structureId ?? '') !== teamFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      return true;
    });
  }, [directoryMembers, searchQuery, roleFilter, teamFilter, statusFilter]);

  const selectedMember = useMemo(
    () =>
      directoryMembers.find((m) => m.id === selectedUserId) ??
      filteredMembers[0] ??
      null,
    [directoryMembers, filteredMembers, selectedUserId]
  );

  // Synchronize draft controls whenever selected member updates
  useEffect(() => {
    if (!selectedMember) return;
    setDraftGranted([...(selectedMember.customPermissions?.granted ?? [])]);
    setDraftRestricted([...(selectedMember.customPermissions?.restricted ?? [])]);
    setDraftTemplateId(selectedMember.customPermissions?.templateId ?? '');
    setDraftTeamScopedOnly(Boolean(selectedMember.customPermissions?.teamScopedOnly));
    setDraftDelegation({ ...(selectedMember.customPermissions?.delegation ?? {}) });
    setPendingTargetRole(null);
    setTransitionTeamId(selectedMember.structureId ?? '');
    setTransitionReason('');
  }, [selectedMember?.id, selectedMember?.role, selectedMember?.customPermissions]);

  if (!workspace || directoryMembers.length === 0) {
    return null;
  }

  const isSelectedProtected =
    selectedMember?.role === 'work:owner' ||
    selectedMember?.role === 'platform:platform_admin';
  const isSelectedSelf = Boolean(selectedMember && currentUser && selectedMember.id === currentUser.id);
  const isTargetManager = selectedMember?.role === 'work:manager';

  const inheritedSet = new Set<GranularPermissionKey>(
    selectedMember
      ? selectedMember.inheritedPermissions ??
        ROLE_DEFAULT_GRANULAR_PERMISSIONS[selectedMember.role] ??
        []
      : []
  );

  const isEffectivelyEnabled = (key: GranularPermissionKey): boolean => {
    if (draftRestricted.includes(key)) return false;
    return inheritedSet.has(key) || draftGranted.includes(key);
  };

  const setKeyOverrideMode = (
    key: GranularPermissionKey,
    mode: 'default' | 'granted' | 'restricted'
  ) => {
    setDraftTemplateId('');
    setDraftGranted((prev) => {
      const filtered = prev.filter((k) => k !== key);
      return mode === 'granted' ? [...filtered, key] : filtered;
    });
    setDraftRestricted((prev) => {
      const filtered = prev.filter((k) => k !== key);
      return mode === 'restricted' ? [...filtered, key] : filtered;
    });
  };

  const handleApplyTemplate = (templateId: string) => {
    const tpl = PERMISSION_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl || !selectedMember) return;
    const tplSet = new Set<GranularPermissionKey>(tpl.permissions);
    const nextGranted: GranularPermissionKey[] = [];
    const nextRestricted: GranularPermissionKey[] = [];

    for (const def of GRANULAR_PERMISSION_DEFS) {
      const inherited = inheritedSet.has(def.key);
      const wanted = tplSet.has(def.key);
      if (wanted && !inherited) nextGranted.push(def.key);
      if (!wanted && inherited) nextRestricted.push(def.key);
    }

    setDraftGranted(nextGranted);
    setDraftRestricted(nextRestricted);
    setDraftTemplateId(tpl.id);
    setDraftTeamScopedOnly(tpl.teamScopedDefault);
  };

  const handleResetDefaults = () => {
    setDraftGranted([]);
    setDraftRestricted([]);
    setDraftTemplateId('');
    setDraftTeamScopedOnly(false);
    setDraftDelegation({});
  };

  const handleSavePermissions = async () => {
    if (!selectedMember) return;
    await updateUserCustomPermissions(selectedMember.id, {
      granted: draftGranted,
      restricted: draftRestricted,
      templateId: draftTemplateId || null,
      teamScopedOnly: draftTeamScopedOnly,
      delegation: isTargetManager && isFullAdmin ? draftDelegation : undefined,
    });
  };

  const handleConfirmTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember || !pendingTargetRole) return;
    const ok = await updateUserRoleTransition(selectedMember.id, {
      targetRole: pendingTargetRole,
      structureId: transitionTeamId || null,
      reason: transitionReason.trim() || undefined,
    });
    if (ok) {
      setPendingTargetRole(null);
      setTransitionReason('');
    }
  };

  const availableRoleOptions: AppRole[] = [
    'work:employee',
    'work:manager',
    'work:branch_admin',
    'work:admin',
    'work:owner',
  ];

  // Ensure unused publicBootstrap warning is avoided if referenced later
  void publicBootstrap;

  return (
    <section className="luxury-card rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
        <div className="flex items-start gap-3">
          <div className="orb-gold-luxury flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
            <Users className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
              {copy.directoryHeading}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-[#A3A3A3]">
              {copy.directorySubtitle}
            </p>
          </div>
        </div>
        <span className="font-mono text-xs font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
          {filteredMembers.length} / {directoryMembers.length}
        </span>
      </div>

      {/* Filters Bar */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={copy.searchPlaceholder}
            className="min-h-[38px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] pe-3 ps-9 text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
          />
        </div>
        <select
          aria-label={ext.admin.colRole}
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="min-h-[38px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
        >
          <option value="all">{copy.allRolesFilter}</option>
          {availableRoleOptions.map((r) => (
            <option key={r} value={r}>
              {ext.roles[r] ?? r}
            </option>
          ))}
        </select>
        <select
          aria-label={ent.orgAdmin.departmentTeamLabel}
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
          className="min-h-[38px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
        >
          <option value="all">{copy.allTeamsFilter}</option>
          {structures.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {localizeStructureName(unit, locale)}
            </option>
          ))}
        </select>
        <select
          aria-label={ext.admin.colStatus}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[38px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
        >
          <option value="all">{copy.allStatusFilter}</option>
          <option value="active">{localizeStatus('active', locale)}</option>
          <option value="invited">{localizeStatus('invited', locale)}</option>
          <option value="suspended">{localizeStatus('suspended', locale)}</option>
        </select>
      </div>

      {/* Master-Detail Directory + Permissions Editor */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left List */}
        <div className="space-y-2 lg:col-span-5">
          <div className="max-h-[640px] space-y-2 overflow-y-auto pe-1">
            {filteredMembers.map((member) => {
              const active = selectedMember?.id === member.id;
              const struct = structures.find((s) => s.id === member.structureId);
              const overrideCount =
                (member.customPermissions?.granted?.length ?? 0) +
                (member.customPermissions?.restricted?.length ?? 0);
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setSelectedUserId(member.id)}
                  className={`flex w-full items-start justify-between gap-2.5 rounded-xl border p-3 text-start transition-all ${
                    active
                      ? 'luxury-card-gold ring-1 ring-[#F5C518]/60'
                      : 'border-[#E2DED5] bg-[#F7F6F2]/70 hover:border-[#F5C518]/40 dark:border-white/[0.08] dark:bg-[#0B0B0B]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {member.displayName}
                    </p>
                    <p dir="ltr" className="truncate font-mono text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      {member.email}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                        {ext.roles[member.role] ?? member.role}
                      </span>
                      {struct && (
                        <span className="text-slate-500 dark:text-[#A3A3A3]">
                          · {localizeStructureName(struct, locale)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={`text-[10px] font-bold uppercase ${
                        member.status === 'active'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : member.status === 'invited'
                          ? 'text-[#A88932] dark:text-[#E8D59A]'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {localizeStatus(member.status, locale)}
                    </span>
                    {overrideCount > 0 && (
                      <span className="rounded-md border border-[#A88932]/40 bg-[#D4AF37]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                        ±{overrideCount}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Inspector */}
        <div className="lg:col-span-7">
          {!selectedMember ? (
            <div className="flex h-full min-h-[260px] items-center justify-center rounded-xl border border-dashed border-[#E2DED5] p-6 text-center text-xs text-slate-500 dark:border-white/[0.1] dark:text-[#A3A3A3]">
              {copy.selectMemberPrompt}
            </div>
          ) : (
            <div className="space-y-5 rounded-xl border border-[#E2DED5] bg-white/60 p-4 sm:p-5 dark:border-white/[0.08] dark:bg-[#0C0C0C]">
              {/* Selected Member Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DED5] pb-3.5 dark:border-white/[0.08]">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {selectedMember.displayName}
                  </h3>
                  <p dir="ltr" className="font-mono text-xs text-slate-500 dark:text-[#A3A3A3]">
                    {selectedMember.email}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#A88932]/45 bg-[#D4AF37]/15 px-3 py-1 text-xs font-bold text-[#8B6D1B] dark:border-[#F5C518]/40 dark:text-[#FFE26A]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{ext.roles[selectedMember.role] ?? selectedMember.role}</span>
                </span>
              </div>

              {isSelectedProtected && (
                <div className="flex items-center gap-2 rounded-xl border border-[#F5C518]/35 bg-[#D4AF37]/10 px-3.5 py-2.5 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                  <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{copy.ownerProtectedNote}</span>
                </div>
              )}

              {isSelectedSelf && !isSelectedProtected && (
                <div className="flex items-center gap-2 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#A3A3A3]">
                  <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{copy.selfEditNote}</span>
                </div>
              )}

              {/* Role Promotion / Demotion */}
              {canAssignRoles && !isSelectedProtected && !isSelectedSelf && (
                <div className="space-y-3 rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/70 p-4 dark:border-white/[0.08] dark:bg-[#121212]">
                  <p className="text-xs font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {copy.roleTransitionHeading}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedMember.role !== 'work:manager' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingTargetRole('work:manager')}
                        className="btn-gold-luxury inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{copy.promoteToManagerBtn}</span>
                      </button>
                    )}
                    {isFullAdmin && selectedMember.role !== 'work:branch_admin' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingTargetRole('work:branch_admin')}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A88932]/45 bg-[#D4AF37]/10 px-3 text-xs font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/20 dark:border-[#F5C518]/35 dark:text-[#FFE26A]"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{copy.promoteToBranchAdminBtn}</span>
                      </button>
                    )}
                    {canPromoteToAdmin && selectedMember.role !== 'work:admin' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingTargetRole('work:admin')}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A88932]/45 bg-[#D4AF37]/15 px-3 text-xs font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/25 dark:border-[#F5C518]/40 dark:text-[#FFE26A]"
                      >
                        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{copy.promoteToAdminBtn}</span>
                      </button>
                    )}
                    {selectedMember.role !== 'work:employee' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingTargetRole('work:employee')}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                      >
                        <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{copy.demoteToEmployeeBtn}</span>
                      </button>
                    )}
                  </div>

                  {pendingTargetRole && (
                    <form
                      onSubmit={handleConfirmTransition}
                      className="mt-3 space-y-2.5 border-t border-[#E2DED5] pt-3 dark:border-white/[0.08]"
                    >
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#A3A3A3]">
                            {copy.assignTeamLabel}
                          </label>
                          <select
                            value={transitionTeamId}
                            onChange={(e) => setTransitionTeamId(e.target.value)}
                            className="mt-1 min-h-[36px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                          >
                            <option value="">{ent.orgAdmin.noTeamOption}</option>
                            {structures.map((unit) => (
                              <option key={unit.id} value={unit.id}>
                                {localizeStructureName(unit, locale)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#A3A3A3]">
                            {copy.reasonLabel}
                          </label>
                          <input
                            type="text"
                            value={transitionReason}
                            onChange={(e) => setTransitionReason(e.target.value)}
                            placeholder={copy.reasonPlaceholder}
                            className="mt-1 min-h-[36px] w-full rounded-lg border border-[#E2DED5] bg-white px-2.5 text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPendingTargetRole(null)}
                          className="min-h-[34px] rounded-lg border border-[#E2DED5] px-3 text-xs font-semibold text-slate-600 dark:border-white/[0.1] dark:text-[#A3A3A3]"
                        >
                          {copy.cancelBtn}
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="btn-gold-luxury min-h-[34px] rounded-lg px-4 text-xs"
                        >
                          {copy.confirmTransitionBtn} ({ext.roles[pendingTargetRole]})
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* 5-Category Granular Custom Permissions Matrix */}
              {canEditPermissions && !isSelectedProtected && !isSelectedSelf && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                        {copy.matrixHeading}
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {copy.matrixSubtitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetDefaults}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E2DED5] px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06]"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>{copy.clearCustomBtn}</span>
                    </button>
                  </div>

                  {/* Preset Templates Bar */}
                  <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2]/60 p-3 dark:border-white/[0.08] dark:bg-[#121212]">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copy.templateHeading}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {PERMISSION_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleApplyTemplate(tpl.id)}
                          className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                            draftTemplateId === tpl.id
                              ? 'border-[#F5C518] bg-[#F5C518]/20 text-[#8B6D1B] dark:text-[#FFE26A]'
                              : 'border-[#E2DED5] bg-white text-slate-700 hover:border-[#F5C518]/45 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]'
                          }`}
                        >
                          {copy.templateLabels[tpl.id as PermissionTemplateId] ?? tpl.id}
                        </button>
                      ))}
                    </div>
                    <label className="mt-3 flex items-center gap-2 text-xs text-slate-700 dark:text-[#A3A3A3]">
                      <input
                        type="checkbox"
                        checked={draftTeamScopedOnly}
                        onChange={(e) => setDraftTeamScopedOnly(e.target.checked)}
                        className="h-4 w-4 accent-[#F5C518]"
                      />
                      <span>{copy.teamScopedOnlyLabel}</span>
                    </label>
                  </div>

                  {/* Grouped Categories */}
                  <div className="space-y-3">
                    {CATEGORIES.map((category) => {
                      const defs = GRANULAR_PERMISSION_DEFS.filter(
                        (d) => d.category === category
                      );
                      return (
                        <div
                          key={category}
                          className="rounded-xl border border-[#E2DED5] p-3 dark:border-white/[0.08] dark:bg-[#111111]"
                        >
                          <p className="text-xs font-bold uppercase tracking-wider text-[#8B6D1B] dark:text-[#FFE26A]">
                            {copy.categoryLabels[category]}
                          </p>
                          <div className="mt-2.5 divide-y divide-[#E2DED5] dark:divide-white/[0.06]">
                            {defs.map((def) => {
                              const inherited = inheritedSet.has(def.key);
                              const isGranted = draftGranted.includes(def.key);
                              const isRestricted = draftRestricted.includes(def.key);
                              const effective = isEffectivelyEnabled(def.key);
                              const mode: 'default' | 'granted' | 'restricted' = isRestricted
                                ? 'restricted'
                                : isGranted
                                ? 'granted'
                                : 'default';

                              return (
                                <div
                                  key={def.key}
                                  className="flex flex-col justify-between gap-2 py-2 sm:flex-row sm:items-center"
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${
                                        effective
                                          ? 'bg-[#D4AF37]/20 text-[#8B6D1B] dark:bg-[#F5C518]/20 dark:text-[#FFE26A]'
                                          : 'bg-slate-200/70 text-slate-400 dark:bg-white/[0.06] dark:text-[#A3A3A3]/50'
                                      }`}
                                    >
                                      {effective ? <Check className="h-3 w-3" /> : '–'}
                                    </span>
                                    <span className="text-xs font-medium text-slate-900 dark:text-[#FFFFFF]">
                                      {copy.permissionLabels[def.key]}
                                    </span>
                                  </div>

                                  <div className="inline-flex shrink-0 rounded-lg border border-[#E2DED5] bg-[#F7F6F2] p-0.5 text-[10px] font-semibold dark:border-white/[0.1] dark:bg-[#0A0A0A]">
                                    <button
                                      type="button"
                                      onClick={() => setKeyOverrideMode(def.key, 'default')}
                                      className={`rounded-md px-2 py-1 transition-colors ${
                                        mode === 'default'
                                          ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1E1E1E] dark:text-[#FFFFFF]'
                                          : 'text-slate-500 dark:text-[#A3A3A3]'
                                      }`}
                                    >
                                      {inherited ? copy.stateInherited : copy.stateDenied}
                                    </button>
                                    {!inherited && (
                                      <button
                                        type="button"
                                        onClick={() => setKeyOverrideMode(def.key, 'granted')}
                                        className={`rounded-md px-2 py-1 transition-colors ${
                                          mode === 'granted'
                                            ? 'bg-[#F5C518] text-[#050505]'
                                            : 'text-slate-500 dark:text-[#A3A3A3]'
                                        }`}
                                      >
                                        {copy.stateGranted}
                                      </button>
                                    )}
                                    {inherited && (
                                      <button
                                        type="button"
                                        onClick={() => setKeyOverrideMode(def.key, 'restricted')}
                                        className={`rounded-md px-2 py-1 transition-colors ${
                                          mode === 'restricted'
                                            ? 'bg-rose-600 text-white'
                                            : 'text-slate-500 dark:text-[#A3A3A3]'
                                        }`}
                                      >
                                        {copy.stateRestricted}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Manager Delegation Section */}
                  {isTargetManager && isFullAdmin && (
                    <div className="rounded-xl border border-[#A88932]/40 bg-[#D4AF37]/10 p-4 dark:border-[#F5C518]/30 dark:bg-[#171307]/60">
                      <p className="text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                        {copy.delegationHeading}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-[#A3A3A3]">
                        {copy.delegationSubtitle}
                      </p>
                      <div className="mt-3 space-y-2">
                        {DELEGATION_FLAGS.map((flag) => (
                          <label
                            key={flag}
                            className="flex items-center gap-2 text-xs text-slate-800 dark:text-[#FFFFFF]"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(draftDelegation[flag])}
                              onChange={(e) =>
                                setDraftDelegation((prev) => ({
                                  ...prev,
                                  [flag]: e.target.checked,
                                }))
                              }
                              className="h-4 w-4 accent-[#F5C518]"
                            />
                            <span>{copy.delegationLabels[flag]}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSavePermissions()}
                      className="btn-gold-luxury inline-flex min-h-[40px] items-center gap-2 rounded-xl px-5 text-xs disabled:opacity-60"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copy.savePermissionsBtn}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
