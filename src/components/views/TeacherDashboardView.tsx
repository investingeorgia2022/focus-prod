import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  Lock,
  MinusCircle,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  formatLocaleDate,
  localizeChallenge,
  localizeLedgerReason,
  localizeOrganization,
  localizeRedemption,
  localizeStatus,
  localizeStructureName,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import type { TeacherRosterMember } from '../../services/focusApiClient';
import { EmployeeDirectoryAndPermissions } from '../admin/EmployeeDirectoryAndPermissions';
import { OrgAccessCodesPanel } from '../admin/OrgAccessCodesPanel';
import { AdvancedAnalyticsCenter } from '../analytics/AdvancedAnalyticsCenter';

export function TeacherDashboardView({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const {
    workspace,
    busy,
    error,
    notice,
    hasGranularPermission,
    adjustMemberPoints,
    createStructure,
    createChallenge,
    approveTask,
    resolveRedemption,
  } = useFocusApp();

  const [pointModal, setPointModal] = useState<{
    member: TeacherRosterMember;
    mode: 'award' | 'deduct';
  } | null>(null);
  const [pointAmount, setPointAmount] = useState('25');
  const [pointReason, setPointReason] = useState('');

  const [newClassName, setNewClassName] = useState('');
  const [challengeTitle, setChallengeTitle] = useState('');
  const [challengeDesc, setChallengeDesc] = useState('');
  const [challengeTarget, setChallengeTarget] = useState('45');
  const [challengeReward, setChallengeReward] = useState('30');
  const [challengeCadence, setChallengeCadence] = useState<'daily' | 'weekly' | 'special'>('daily');

  useEffect(() => {
    if (!pointModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPointModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pointModal]);

  const userRole = workspace?.currentUser.role ?? 'work:manager';
  const isScopedPortalRole =
    userRole === 'work:manager' ||
    userRole === 'work:branch_admin';
  const isFullAdmin =
    userRole === 'work:admin' ||
    userRole === 'work:owner' ||
    userRole === 'platform:platform_admin';
  const delegation = workspace?.currentUser.customPermissions?.delegation;
  const canManageTeamCodes =
    isFullAdmin ||
    hasGranularPermission('users:invite') ||
    Boolean(delegation?.canGenerateEmployeeCodes);
  const canManageTeamDirectory =
    isFullAdmin ||
    hasGranularPermission('users:assign_roles') ||
    Boolean(delegation?.canPromoteToManager) ||
    Boolean(delegation?.canAssignPermissions);

  const roster = workspace?.teacherRoster ?? [];
  const allStructures = workspace?.structures ?? [];
  const authorizedIds = workspace?.authorizedStructureIds ?? [];
  const structures =
    isScopedPortalRole && authorizedIds.length > 0
      ? allStructures.filter((s) => authorizedIds.includes(s.id))
      : allStructures;
  const challenges = workspace?.challenges ?? [];
  const orgRedemptions = workspace?.orgRedemptions ?? [];
  const orgLedger = workspace?.orgLedger ?? [];
  const pendingApprovalTasks = (workspace?.tasks ?? []).filter(
    (item) => item.status === 'pending_approval'
  );
  const assistanceMembers = workspace?.advancedAnalytics?.memberAssistance ?? [];

  const orgLocalized = workspace?.organization
    ? localizeOrganization(workspace.organization, locale)
    : null;

  const handlePointsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pointModal) return;
    const ok = await adjustMemberPoints({
      targetUserId: pointModal.member.id,
      mode: pointModal.mode,
      amount: Number(pointAmount),
      reason: pointReason,
    });
    if (ok) {
      setPointModal(null);
      setPointReason('');
    }
  };

  const handleCreateClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await createStructure({
      name: newClassName,
      structureType: 'team',
    });
    if (ok) setNewClassName('');
  };

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await createChallenge({
      title: challengeTitle,
      description: challengeDesc,
      cadence: challengeCadence,
      targetMinutesOrCount: Number(challengeTarget),
      unit: 'minutes',
      coinReward: Number(challengeReward),
    });
    if (ok) {
      setChallengeTitle('');
      setChallengeDesc('');
    }
  };

  return (
    <div className={embedded ? 'space-y-5' : 'mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8'}>
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
            {orgLocalized?.name} · {ext.roles[userRole]}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF] sm:text-3xl">
            {ext.teacher.heading}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-[#A3A3A3]">
            {ext.teacher.subheading}
          </p>
        </div>
      </div>

      {/* D-3.08 Strict Privacy & Classroom/Team/Branch Scoping Guardrails */}
      <div className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="luxury-card-gold flex items-start gap-3 rounded-2xl p-4 text-xs leading-relaxed text-slate-900 dark:text-[#FFE26A]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
          <p>{ext.teacher.privacyBanner}</p>
        </div>
        <div className="luxury-card flex items-start gap-3 rounded-2xl p-4 text-xs leading-relaxed text-slate-700 dark:text-[#A3A3A3]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
          <div>
            <p>{ext.teacher.classroomScopeNotice}</p>
            {structures.length > 0 && (
              <p className="mt-1 font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                {ext.teacher.scopeBannerPrefix}{' '}
                {structures.map((s) => localizeStructureName(s, locale)).join(', ')}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Rich Scoped Analytics Center */}
      <section className="luxury-card mt-5 rounded-2xl p-5">
        <AdvancedAnalyticsCenter
          scopedOnly={!isFullAdmin}
          initialData={workspace?.advancedAnalytics ?? null}
        />
      </section>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-[#F5C518]/35 bg-[#D4AF37]/10 px-4 py-3 text-xs font-semibold text-[#8B6D1B] dark:border-[#F5C518]/30 dark:bg-[#171307]/85 dark:text-[#FFE26A]">
          {notice}
        </div>
      )}

      {/* Student Roster & Award/Deduct Points */}
      <section className="luxury-card mt-5 rounded-2xl p-5">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
            {ext.teacher.rosterTitle}
          </h2>
        </div>

        {roster.length === 0 ? (
          <div className="mt-4 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-8 text-center dark:border-white/[0.08] dark:bg-[#0A0A0A]">
            <Users className="mx-auto h-8 w-8 text-slate-400 dark:text-[#A3A3A3]" aria-hidden="true" />
            <p className="mt-2 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
              {ext.teacher.emptyRoster}
            </p>
          </div>
        ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-start text-sm">
            <thead>
              <tr className="border-b border-[#E2DED5] text-xs text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                <th className="py-3 text-start font-semibold">{ext.teacher.colMember}</th>
                <th className="py-3 text-start font-semibold">{ext.teacher.colCohort}</th>
                <th className="py-3 text-start font-semibold">{ext.teacher.colStreakLevel}</th>
                <th className="py-3 text-start font-semibold">{ext.teacher.colBalance}</th>
                <th className="py-3 text-end font-semibold">{ext.teacher.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
              {roster.map((student) => {
                const structUnit = structures.find((s) => s.id === student.structureId);
                const structName = structUnit
                  ? localizeStructureName(structUnit, locale)
                  : ext.teacher.generalCohort;
                return (
                  <tr key={student.id}>
                    <td className="py-3.5">
                      <p className="font-semibold text-slate-950 dark:text-[#FFFFFF]">
                        {student.displayName}
                      </p>
                      <p dir="ltr" className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                        {student.email}
                      </p>
                    </td>
                    <td className="py-3.5 text-xs text-slate-600 dark:text-[#A3A3A3]">
                      {structName}
                    </td>
                    <td className="py-3.5 font-mono text-xs tabular-nums text-slate-700 dark:text-[#A3A3A3]">
                      {student.streakDays}
                      {ext.dashboard.dayShort} · {ext.dashboard.levelPrefix} {student.level}
                    </td>
                    <td className="py-3.5">
                      <span className="inline-flex items-center gap-1 font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                        <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                        {student.coinsBalance}
                      </span>
                    </td>
                    <td className="py-3.5">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPointAmount('25');
                            setPointReason('');
                            setPointModal({ member: student, mode: 'award' });
                          }}
                          className="btn-gold-luxury inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs"
                        >
                          <PlusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="whitespace-nowrap">{ext.teacher.awardPointsCta}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPointAmount('10');
                            setPointReason('');
                            setPointModal({ member: student, mode: 'deduct' });
                          }}
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="whitespace-nowrap">{ext.teacher.deductPointsCta}</span>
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
      </section>

      {canManageTeamCodes && (
        <div className="mt-5">
          <OrgAccessCodesPanel scopedTeamOnly={!isFullAdmin} />
        </div>
      )}

      {canManageTeamDirectory && (
        <div className="mt-5">
          <EmployeeDirectoryAndPermissions scopedTeamOnly={!isFullAdmin} />
        </div>
      )}

      {/* Classrooms + Challenge Builder */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="luxury-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.teacher.classroomsTitle}
            </h2>
          </div>

          <form onSubmit={handleCreateClassroom} className="mt-4 flex gap-2">
            <input
              type="text"
              required
              minLength={2}
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              placeholder={ext.teacher.newClassroomPlaceholder}
              className="min-h-[42px] flex-1 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3.5 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
            />
            <button
              type="submit"
              disabled={busy}
              className="btn-gold-luxury min-h-[42px] shrink-0 whitespace-nowrap rounded-xl px-4 text-xs disabled:opacity-60"
            >
              {ext.teacher.createClassroomBtn}
            </button>
          </form>

          <div className="mt-4 space-y-2.5">
            {structures.length === 0 ? (
              <p className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-4 text-center text-xs text-slate-500 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]">
                {ext.teacher.emptyClassrooms}
              </p>
            ) : (
              structures.map((unit) => (
                <div
                  key={unit.id}
                  className="flex items-center justify-between rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3.5 dark:border-white/[0.08] dark:bg-[#0A0A0A]"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
                      {localizeStructureName(unit, locale)}
                    </p>
                    <p className="text-xs tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                      {unit.participantCount} {ext.teacher.participantsLabel} ·{' '}
                      {unit.weeklyAggregateMinutes}
                      {ext.dashboard.minuteShort} {ext.teacher.weeklyCohortSuffix}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    {unit.goalParticipationRate}% {ext.teacher.goalSuffix}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="luxury-card rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.teacher.newChallengeTitle}
            </h2>
          </div>

          <form onSubmit={handleCreateChallenge} className="mt-4 space-y-3">
            <input
              type="text"
              required
              minLength={3}
              value={challengeTitle}
              onChange={(e) => setChallengeTitle(e.target.value)}
              placeholder={ext.teacher.challengeTitleLabel}
              className="min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3.5 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
            />
            <input
              type="text"
              value={challengeDesc}
              onChange={(e) => setChallengeDesc(e.target.value)}
              placeholder={ext.teacher.challengeDescLabel}
              className="min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3.5 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={challengeCadence}
                onChange={(e) =>
                  setChallengeCadence(e.target.value as 'daily' | 'weekly' | 'special')
                }
                className="min-h-[42px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-xs font-semibold text-slate-900 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              >
                <option value="daily">{ext.teacher.cadenceDaily}</option>
                <option value="weekly">{ext.teacher.cadenceWeekly}</option>
                <option value="special">{ext.teacher.cadenceSpecial}</option>
              </select>
              <input
                type="number"
                min={5}
                value={challengeTarget}
                onChange={(e) => setChallengeTarget(e.target.value)}
                title={ext.teacher.challengeTargetLabel}
                className="min-h-[42px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-center font-mono text-sm tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
              />
              <input
                type="number"
                min={5}
                max={500}
                value={challengeReward}
                onChange={(e) => setChallengeReward(e.target.value)}
                title={ext.teacher.challengeRewardLabel}
                className="min-h-[42px] rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-center font-mono text-sm tabular-nums text-[#8B6D1B] outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFE26A]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="btn-gold-luxury min-h-[42px] w-full rounded-xl px-4 text-xs disabled:opacity-60"
            >
              {ext.teacher.publishChallengeBtn}
            </button>
          </form>

          <div className="mt-4 space-y-2">
            {challenges.length === 0 ? (
              <p className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-4 text-center text-xs text-slate-500 dark:border-white/[0.08] dark:bg-[#0A0A0A] dark:text-[#A3A3A3]">
                {ext.teacher.emptyChallenges}
              </p>
            ) : (
              challenges.slice(0, 3).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-[#E2DED5] px-3 py-2 text-xs dark:border-white/[0.08] dark:bg-[#0A0A0A]"
                >
                  <span className="font-semibold text-slate-900 dark:text-[#FFFFFF]">
                    {localizeChallenge(c, locale).title}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    +{c.coinReward} {ext.store.coinsUnit}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Pending Task Approvals & Members Needing Assistance */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="luxury-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.teacher.pendingTaskApprovalsHeading}
            </h2>
          </div>

          {pendingApprovalTasks.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.teacher.emptyTaskApprovals}
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
              {pendingApprovalTasks.map((task) => (
                <li
                  key={task.id}
                  className="flex flex-col justify-between gap-2.5 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950 dark:text-[#FFFFFF]">
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                      {task.assignedToUserName || task.createdByName} · +{task.coinReward}{' '}
                      {ext.store.coinsUnit} · {task.linkedFocusMinutes}
                      {ext.dashboard.minuteShort}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void approveTask(task.id, 'approve')}
                      className="btn-gold-luxury min-h-[34px] rounded-lg px-3 text-xs"
                    >
                      {ext.tasksGoals.approveBtn}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void approveTask(task.id, 'reject')}
                      className="min-h-[34px] rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      {ext.tasksGoals.returnBtn}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="luxury-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                {ext.teacher.assistanceHeading}
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                {ext.teacher.assistanceSubheading}
              </p>
            </div>
          </div>

          {assistanceMembers.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.teacher.emptyAssistance}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[400px] text-start text-xs">
                <thead>
                  <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                    <th className="py-2 text-start font-semibold">{ext.teacher.colMember}</th>
                    <th className="py-2 text-start font-semibold">{ext.teacher.colOverdueTasks}</th>
                    <th className="py-2 text-end font-semibold">{ext.teacher.colRecentMinutes}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                  {assistanceMembers.map((m) => (
                    <tr key={m.userId}>
                      <td className="py-2.5">
                        <p className="font-semibold text-slate-950 dark:text-[#FFFFFF]">
                          {m.displayName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                          {ext.roles[m.role] ?? m.role}
                        </p>
                      </td>
                      <td className="py-2.5 font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
                        {m.overdueTasksCount}
                      </td>
                      <td className="py-2.5 text-end font-mono font-semibold tabular-nums text-slate-700 dark:text-[#A3A3A3]">
                        {m.recentFocusMinutes} {ext.dashboard.minuteShort}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Pending Employee Redemptions Queue + Points Activity */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="luxury-card rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
              {ext.teacher.redemptionsQueueTitle}
            </h2>
          </div>
          {orgRedemptions.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.teacher.emptyRedemptions}
            </p>
          ) : (
          <ul className="mt-4 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
            {orgRedemptions.map((ord) => {
              const localOrd = localizeRedemption(ord, locale);
              return (
                <li
                  key={ord.id}
                  className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-950 dark:text-[#FFFFFF]">
                      {localOrd.rewardTitle}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                      {ord.userName} ·{' '}
                      <span dir="ltr" className="font-mono">
                        {ord.redemptionCode}
                      </span>{' '}
                      · {localizeStatus(ord.status, locale)}
                    </p>
                  </div>
                  {ord.status === 'requested' || ord.status === 'approved' || ord.status === 'ready' ? (
                    <div className="flex flex-wrap gap-1.5">
                      {ord.status === 'requested' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void resolveRedemption(ord.id, 'approved')}
                          className="btn-gold-luxury min-h-[34px] rounded-lg px-2.5 text-xs"
                        >
                          {ext.teacher.approveBtn}
                        </button>
                      )}
                      {(ord.status === 'requested' || ord.status === 'approved') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void resolveRedemption(ord.id, 'ready')}
                          className="min-h-[34px] rounded-lg border border-[#A88932]/40 bg-[#D4AF37]/10 px-2.5 text-xs font-semibold text-[#8B6D1B] dark:border-[#F5C518]/35 dark:bg-[#F5C518]/12 dark:text-[#FFE26A]"
                        >
                          {ext.teacher.readyBtn}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void resolveRedemption(ord.id, 'fulfilled')}
                        className="btn-gold-luxury min-h-[34px] rounded-lg px-2.5 text-xs"
                      >
                        {ext.teacher.fulfillBtn}
                      </button>
                      {ord.status === 'requested' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void resolveRedemption(ord.id, 'rejected')}
                          className="min-h-[34px] rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          {ext.teacher.rejectBtn}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void resolveRedemption(ord.id, 'cancelled')}
                          className="min-h-[34px] rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          {ext.teacher.cancelRedemptionBtn}
                        </button>
                      )}
                    </div>
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                  )}
                </li>
              );
            })}
          </ul>
          )}
        </section>

        <section className="luxury-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
            {ext.teacher.activityLogTitle}
          </h2>
          {orgLedger.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500 dark:text-[#A3A3A3]">
              {ext.teacher.emptyActivity}
            </p>
          ) : (
          <ul className="mt-4 divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
            {orgLedger.slice(0, 7).map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-[#FFFFFF]">
                    {entry.userName} · {localizeLedgerReason(entry, locale)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                    {ext.teacher.handledByLabel}: {entry.actorName} ·{' '}
                    {formatLocaleDate(entry.createdAt, locale)}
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

      {/* Award / Deduct Points Modal */}
      <AnimatePresence>
        {pointModal && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPointModal(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/85 p-4 backdrop-blur-md"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onSubmit={handlePointsSubmit}
              className="luxury-card-gold w-full max-w-md rounded-2xl p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
                    {pointModal.mode === 'award'
                      ? ext.teacher.modalAwardTitle
                      : ext.teacher.modalDeductTitle}
                  </h3>
                  <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">
                    {pointModal.member.displayName} ({ext.teacher.balanceInlinePrefix}{' '}
                    {pointModal.member.coinsBalance})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPointModal(null)}
                  aria-label={ext.auth.closeAria}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-[#F7F6F2] dark:text-[#A3A3A3] dark:hover:bg-white/[0.08]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.teacher.amountLabel}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={1000}
                    value={pointAmount}
                    onChange={(e) => setPointAmount(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3.5 font-mono text-sm font-bold tabular-nums text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.teacher.reasonLabel}
                  </label>
                  <textarea
                    rows={3}
                    required={pointModal.mode === 'deduct'}
                    minLength={pointModal.mode === 'deduct' ? 3 : 0}
                    value={pointReason}
                    onChange={(e) => setPointReason(e.target.value)}
                    placeholder={
                      pointModal.mode === 'award'
                        ? ext.teacher.reasonPlaceholderAward
                        : ext.teacher.reasonPlaceholderDeduct
                    }
                    className="mt-1.5 w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3 text-sm text-slate-950 outline-none focus:border-[#F5C518] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                  {pointModal.mode === 'deduct' && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {ext.teacher.reasonRequiredHint}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPointModal(null)}
                  className="min-h-[42px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.12] dark:text-[#FFFFFF] dark:hover:bg-white/[0.06]"
                >
                  {ext.teacher.cancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={`min-h-[42px] rounded-xl px-5 text-xs font-semibold ${
                    pointModal.mode === 'award'
                      ? 'btn-gold-luxury'
                      : 'bg-rose-600 text-white hover:bg-rose-500'
                  }`}
                >
                  {ext.teacher.submitPointsBtn}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
