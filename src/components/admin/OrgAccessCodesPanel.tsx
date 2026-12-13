import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Shield,
  Users,
  XCircle,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import { ENTERPRISE_COPY, type PermissionTemplateId } from '../../i18n/enterpriseCopy';
import {
  formatLocaleDateTime,
  localizeStatus,
  localizeStructureName,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import {
  PERMISSION_TEMPLATES,
  type GranularPermissionKey,
  type OrgAccessCodeSummary,
} from '../../server/types';

interface OrgAccessCodesPanelProps {
  scopedTeamOnly?: boolean;
}

export function OrgAccessCodesPanel({ scopedTeamOnly = false }: OrgAccessCodesPanelProps) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const ent = ENTERPRISE_COPY[locale];
  const copy = ent.orgAccessCodes;

  const {
    workspace,
    orgAccessCodes,
    hasAdminPermission,
    hasGranularPermission,
    createOrgAccessCode,
    revokeOrgAccessCode,
    regenerateOrgAccessCode,
    busy,
  } = useFocusApp();

  const currentUser = workspace?.currentUser;
  const role = currentUser?.role ?? 'work:employee';
  const isOwnerOrPlatform = role === 'work:owner' || role === 'platform:platform_admin';
  const isOrgAdmin =
    isOwnerOrPlatform ||
    (role === 'work:admin' && !currentUser?.customPermissions?.teamScopedOnly);
  const canCreateManagerCodes =
    !scopedTeamOnly &&
    (isOwnerOrPlatform ||
      (isOrgAdmin && (hasAdminPermission('manage_users') || hasGranularPermission('users:invite'))));
  const delegatedGen = Boolean(currentUser?.customPermissions?.delegation?.canGenerateEmployeeCodes);
  const canCreateEmployeeCodes =
    canCreateManagerCodes ||
    hasGranularPermission('users:invite') ||
    delegatedGen;

  const allStructures = workspace?.structures ?? [];
  const authorizedIds = workspace?.authorizedStructureIds ?? [];
  const availableStructures = useMemo(() => {
    if (scopedTeamOnly && !isOrgAdmin && authorizedIds.length > 0) {
      return allStructures.filter((s) => authorizedIds.includes(s.id));
    }
    return allStructures;
  }, [allStructures, authorizedIds, isOrgAdmin, scopedTeamOnly]);

  // Manager code form state
  const [mgrLabel, setMgrLabel] = useState('');
  const [mgrStructureId, setMgrStructureId] = useState('');
  const [mgrTemplateId, setMgrTemplateId] = useState<string>('');
  const [mgrMaxUses, setMgrMaxUses] = useState('5');
  const [mgrExpiresDays, setMgrExpiresDays] = useState('30');

  // Employee code form state
  const [empLabel, setEmpLabel] = useState('');
  const [empStructureId, setEmpStructureId] = useState(() =>
    scopedTeamOnly && availableStructures[0] ? availableStructures[0].id : ''
  );
  const [empTemplateId, setEmpTemplateId] = useState<string>('');
  const [empMaxUses, setEmpMaxUses] = useState('25');
  const [empExpiresDays, setEmpExpiresDays] = useState('30');

  const [latestIssued, setLatestIssued] = useState<{
    code: string;
    accessCode: OrgAccessCodeSummary;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!workspace || (!canCreateManagerCodes && !canCreateEmployeeCodes && orgAccessCodes.length === 0)) {
    return null;
  }

  const managerCodes = orgAccessCodes.filter((c) => c.codeType === 'manager');
  const employeeCodes = orgAccessCodes.filter((c) => c.codeType === 'employee');

  const copyText = (text: string, marker: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedId(marker);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === marker ? null : prev));
    }, 2000);
  };

  const buildJoinLink = (plainCode: string) =>
    `${typeof window !== 'undefined' ? window.location.origin : ''}/?accessCode=${encodeURIComponent(
      plainCode
    )}`;

  const handleGenerate = async (e: React.FormEvent, codeType: 'manager' | 'employee') => {
    e.preventDefault();
    const isMgr = codeType === 'manager';
    const label = (isMgr ? mgrLabel : empLabel).trim();
    const structureId = isMgr ? mgrStructureId : empStructureId;
    const templateId = isMgr ? mgrTemplateId : empTemplateId;
    const maxUses = Math.max(1, Number(isMgr ? mgrMaxUses : empMaxUses) || 10);
    const expiresInDays = Math.max(1, Number(isMgr ? mgrExpiresDays : empExpiresDays) || 30);

    const template = PERMISSION_TEMPLATES.find((t) => t.id === templateId);
    const presetPermissions: GranularPermissionKey[] | undefined = template
      ? [...template.permissions]
      : undefined;

    const res = await createOrgAccessCode({
      codeType,
      label: label || undefined,
      structureId: structureId || undefined,
      permissionTemplateId: templateId || undefined,
      presetPermissions,
      maxUses,
      expiresInDays,
    });
    if (res) {
      setLatestIssued(res);
      if (isMgr) setMgrLabel('');
      else setEmpLabel('');
    }
  };

  const handleRegenerate = async (codeId: string) => {
    const res = await regenerateOrgAccessCode(codeId);
    if (res) {
      setLatestIssued(res);
    }
  };

  const renderCodeCard = (item: OrgAccessCodeSummary) => {
    const plainOrPreview = item.code || item.codePreview;
    const hasPlain = Boolean(item.code);
    const isActive = item.status === 'active';
    return (
      <div
        key={item.id}
        className={`rounded-xl border p-4 transition-colors ${
          isActive
            ? 'border-[#E2DED5] bg-[#F7F6F2]/80 dark:border-white/[0.08] dark:bg-[#0B0B0B]'
            : 'border-rose-200/70 bg-rose-50/40 opacity-80 dark:border-rose-900/40 dark:bg-rose-950/20'
        }`}
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                className="rounded-lg border border-[#A88932]/45 bg-[#D4AF37]/15 px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider text-[#8B6D1B] dark:border-[#F5C518]/40 dark:text-[#FFE26A]"
              >
                {plainOrPreview}
              </span>
              <span className="text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                {item.label}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  item.status === 'active'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : item.status === 'revoked'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {localizeStatus(item.status, locale)}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
              <span className="font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                {ext.roles[item.assignedRole] ?? item.assignedRole}
              </span>
              {item.structureName && (
                <span>· {item.structureName}</span>
              )}
              <span className="font-mono tabular-nums">
                · {copy.usageLabel}: {item.usedCount}/{item.maxUses}
              </span>
              <span className="font-mono">
                · {formatLocaleDateTime(item.expiresAt, locale)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {hasPlain && isActive && (
              <>
                <button
                  type="button"
                  onClick={() => copyText(item.code!, `code:${item.id}`)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#A88932]/40 bg-[#D4AF37]/10 px-2.5 text-[11px] font-semibold text-[#8B6D1B] hover:bg-[#D4AF37]/20 dark:border-[#F5C518]/35 dark:text-[#FFE26A]"
                >
                  {copiedId === `code:${item.id}` ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {copiedId === `code:${item.id}` ? ent.orgAdmin.copiedNotice : copy.copyCodeBtn}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => copyText(buildJoinLink(item.code!), `link:${item.id}`)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E2DED5] bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-[#F5C518]/50 dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#FFFFFF]"
                >
                  <Link2 className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {copiedId === `link:${item.id}`
                      ? ent.orgAdmin.copiedNotice
                      : copy.copyJoinLinkBtn}
                  </span>
                </button>
              </>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRegenerate(item.id)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E2DED5] bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-[#F5C518]/50 disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#141414] dark:text-[#FFFFFF]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>{copy.regenerateBtn}</span>
            </button>
            {isActive && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void revokeOrgAccessCode(item.id)}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <XCircle className="h-3 w-3" aria-hidden="true" />
                <span>{copy.revokeBtn}</span>
              </button>
            )}
          </div>
        </div>

        {item.joinedUsers.length > 0 && (
          <div className="mt-3 border-t border-[#E2DED5] pt-2.5 dark:border-white/[0.06]">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
              {copy.joinedMembersLabel} ({item.joinedUsers.length}):
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {item.joinedUsers.map((ju) => (
                <span
                  key={ju.userId}
                  className="rounded-md border border-[#E2DED5] bg-white px-2 py-0.5 text-[11px] text-slate-700 dark:border-white/[0.08] dark:bg-[#141414] dark:text-[#FFFFFF]"
                >
                  {ju.displayName}{' '}
                  <span dir="ltr" className="font-mono text-[10px] text-slate-500 dark:text-[#A3A3A3]">
                    ({ju.email})
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="luxury-card rounded-2xl p-5 sm:p-6">
      <div className="flex items-start gap-3 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
        <div className="orb-gold-luxury flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
          <KeyRound className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
            {copy.sectionTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-[#A3A3A3]">
            {copy.sectionSubtitle}
          </p>
        </div>
      </div>

      {latestIssued && (
        <div className="luxury-card-gold mt-4 flex flex-col justify-between gap-3 rounded-xl p-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
              {copy.newlyIssuedLabel}
            </p>
            <p dir="ltr" className="mt-1 font-mono text-base font-extrabold tracking-wider text-slate-950 dark:text-[#FFFFFF]">
              {latestIssued.code}
            </p>
            <p dir="ltr" className="mt-0.5 truncate font-mono text-[11px] text-slate-600 dark:text-[#A3A3A3]">
              {buildJoinLink(latestIssued.code)}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText(latestIssued.code, 'latest-code')}
              className="btn-gold-luxury inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copiedId === 'latest-code' ? ent.orgAdmin.copiedNotice : copy.copyCodeBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => copyText(buildJoinLink(latestIssued.code), 'latest-link')}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A88932]/45 bg-white px-3 text-xs font-semibold text-slate-900 dark:border-[#F5C518]/35 dark:bg-[#141414] dark:text-[#FFFFFF]"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {copiedId === 'latest-link' ? ent.orgAdmin.copiedNotice : copy.copyJoinLinkBtn}
              </span>
            </button>
          </div>
        </div>
      )}

      <div className={`mt-5 grid grid-cols-1 gap-6 ${canCreateManagerCodes ? 'lg:grid-cols-2' : ''}`}>
        {/* Manager Invitation Codes (Owner & Admin only) */}
        {canCreateManagerCodes && (
          <div className="space-y-4 rounded-xl border border-[#E2DED5] bg-white/60 p-4 dark:border-white/[0.08] dark:bg-[#111111]">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {copy.managerSectionTitle}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                  {copy.managerSectionSubtitle}
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleGenerate(e, 'manager')} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={mgrLabel}
                onChange={(e) => setMgrLabel(e.target.value)}
                placeholder={copy.labelPlaceholder}
                className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              />
              <select
                aria-label={copy.teamLabel}
                value={mgrStructureId}
                onChange={(e) => setMgrStructureId(e.target.value)}
                className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              >
                <option value="">{copy.anyTeamOption}</option>
                {availableStructures.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {localizeStructureName(unit, locale)}
                  </option>
                ))}
              </select>
              <select
                aria-label={copy.templateLabel}
                value={mgrTemplateId}
                onChange={(e) => setMgrTemplateId(e.target.value)}
                className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              >
                <option value="">{copy.customTemplateOption}</option>
                {PERMISSION_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {ent.permissionsMatrix.templateLabels[tpl.id as PermissionTemplateId] ?? tpl.id}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={mgrMaxUses}
                  onChange={(e) => setMgrMaxUses(e.target.value)}
                  aria-label={copy.maxUsesLabel}
                  title={copy.maxUsesLabel}
                  className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 text-center font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={mgrExpiresDays}
                  onChange={(e) => setMgrExpiresDays(e.target.value)}
                  aria-label={copy.expiresInDaysLabel}
                  title={copy.expiresInDaysLabel}
                  className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 text-center font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="btn-gold-luxury inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-4 text-xs sm:col-span-2 disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{copy.createManagerCodeBtn}</span>
              </button>
            </form>

            <div className="space-y-2.5">
              {managerCodes.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {copy.noCodes}
                </p>
              ) : (
                managerCodes.map(renderCodeCard)
              )}
            </div>
          </div>
        )}

        {/* Employee Invitation Codes */}
        {canCreateEmployeeCodes && (
          <div className="space-y-4 rounded-xl border border-[#E2DED5] bg-white/60 p-4 dark:border-white/[0.08] dark:bg-[#111111]">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                  {copy.employeeSectionTitle}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                  {scopedTeamOnly && !isOrgAdmin
                    ? copy.delegatedEmployeeNotice
                    : copy.employeeSectionSubtitle}
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleGenerate(e, 'employee')} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={empLabel}
                onChange={(e) => setEmpLabel(e.target.value)}
                placeholder={copy.labelPlaceholder}
                className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              />
              <select
                aria-label={copy.teamLabel}
                value={empStructureId}
                onChange={(e) => setEmpStructureId(e.target.value)}
                className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              >
                {!(scopedTeamOnly && !isOrgAdmin && availableStructures.length > 0) && (
                  <option value="">{copy.anyTeamOption}</option>
                )}
                {availableStructures.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {localizeStructureName(unit, locale)}
                  </option>
                ))}
              </select>
              <select
                aria-label={copy.templateLabel}
                value={empTemplateId}
                onChange={(e) => setEmpTemplateId(e.target.value)}
                className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 text-xs font-semibold text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              >
                <option value="">{copy.customTemplateOption}</option>
                {PERMISSION_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {ent.permissionsMatrix.templateLabels[tpl.id as PermissionTemplateId] ?? tpl.id}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={empMaxUses}
                  onChange={(e) => setEmpMaxUses(e.target.value)}
                  aria-label={copy.maxUsesLabel}
                  title={copy.maxUsesLabel}
                  className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 text-center font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={empExpiresDays}
                  onChange={(e) => setEmpExpiresDays(e.target.value)}
                  aria-label={copy.expiresInDaysLabel}
                  title={copy.expiresInDaysLabel}
                  className="min-h-[38px] rounded-lg border border-[#E2DED5] bg-[#F7F6F2] px-2.5 text-center font-mono text-xs tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="btn-gold-luxury inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-4 text-xs sm:col-span-2 disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{copy.createEmployeeCodeBtn}</span>
              </button>
            </form>

            <div className="space-y-2.5">
              {employeeCodes.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {copy.noCodes}
                </p>
              ) : (
                employeeCodes.map(renderCodeCard)
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
