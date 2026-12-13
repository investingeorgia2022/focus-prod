import { useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Edit3,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Target,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BonusDashboardPayload,
  BonusGoalCategory,
  BonusGoalDataSource,
  BonusGoalMeasurementType,
  BonusGoalMode,
  BonusGoalScope,
  BonusGoalStatus,
  EmployeePerformanceSummary,
  PerformanceGoalRecord,
  StructureUnitRecord,
} from '../../server/types';
import type { SanitizedUser } from '../../server/focusBackend';
import type { BonusCopyDictionary } from '../../i18n/bonusCopy';
import type { Locale } from '../../i18n/locales';
import { bonusApi } from '../../services/bonusApiClient';

interface BonusGoalsTabProps {
  dashboard: BonusDashboardPayload;
  employees: SanitizedUser[];
  structures: StructureUnitRecord[];
  copy: BonusCopyDictionary;
  locale: Locale;
  canManageGoals: boolean;
  canVerifyGoals: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const inputCls =
  'w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#C5A028] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white dark:focus:border-[#F5C518]';

const GOAL_CATEGORIES: BonusGoalCategory[] = [
  'sales_revenue',
  'productivity_output',
  'work_quality',
  'customer_satisfaction',
  'project_completion',
  'reliability_deadlines',
  'verified_focus_sessions',
  'personal_improvement',
  'custom',
];

const MEASUREMENT_TYPES: BonusGoalMeasurementType[] = [
  'percentage',
  'currency',
  'count',
  'score',
  'focus_minutes',
  'milestone',
  'custom',
];

const DATA_SOURCES: BonusGoalDataSource[] = [
  'manual',
  'focus_sessions',
  'qualitative_review',
  'external_verified',
];

export function BonusGoalsTab({
  dashboard,
  employees,
  structures,
  copy,
  locale,
  canManageGoals,
  canVerifyGoals,
  onRefresh,
  onError,
  onNotice,
}: BonusGoalsTabProps) {
  const { goals, measurements, goalRevisions, employeePerformance, periodMonth, settings } =
    dashboard;

  const eligibleEmployees = employees.filter((u) => u.status !== 'suspended');
  const reviewerCandidates = employees.filter((u) =>
    ['work:owner', 'work:admin', 'work:branch_admin', 'work:manager'].includes(u.role)
  );

  // Create Goal Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<BonusGoalCategory>('productivity_output');
  const [mode, setMode] = useState<BonusGoalMode>('quantitative');
  const [scope, setScope] = useState<BonusGoalScope>('individual');
  const [assignedUserId, setAssignedUserId] = useState(eligibleEmployees[0]?.id ?? '');
  const [assignedStructureId, setAssignedStructureId] = useState(structures[0]?.id ?? '');
  const [measurementType, setMeasurementType] = useState<BonusGoalMeasurementType>('percentage');
  const [unitLabel, setUnitLabel] = useState('');
  const [targetValue, setTargetValue] = useState(100);
  const [weight, setWeight] = useState(30);
  const [deadline, setDeadline] = useState(`${periodMonth}-28`);
  const [dataSource, setDataSource] = useState<BonusGoalDataSource>('manual');
  const [qualitativeMethod, setQualitativeMethod] = useState('');
  const [qualitativeReviewerId, setQualitativeReviewerId] = useState(
    reviewerCandidates[0]?.id ?? ''
  );
  const [managerNotes, setManagerNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // Edit Goal Modal state
  const [editingGoal, setEditingGoal] = useState<PerformanceGoalRecord | null>(null);
  const [editTarget, setEditTarget] = useState(0);
  const [editWeight, setEditWeight] = useState(0);
  const [editStatus, setEditStatus] = useState<BonusGoalStatus>('active');
  const [editExcusedReason, setEditExcusedReason] = useState('');
  const [editChangeReason, setEditChangeReason] = useState('');

  // Log Measurement Modal state
  const [measuringGoal, setMeasuringGoal] = useState<PerformanceGoalRecord | null>(null);
  const [measureEmployeeId, setMeasureEmployeeId] = useState('');
  const [measuredValue, setMeasuredValue] = useState(0);
  const [evidenceSummary, setEvidenceSummary] = useState('');
  const [rubricAssessment, setRubricAssessment] = useState('');

  // Breakdown drawer & Revision drawer
  const [inspectedPerformance, setInspectedPerformance] =
    useState<EmployeePerformanceSummary | null>(null);
  const [revisionsGoalId, setRevisionsGoalId] = useState<string | null>(null);

  const pendingMeasurements = measurements.filter(
    (m) => m.verificationStatus === 'pending' || m.verificationStatus === 'needs_revision'
  );

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await bonusApi.createGoal({
        name: name.trim(),
        description: description.trim(),
        category,
        mode,
        scope,
        assignedUserId: scope === 'individual' ? assignedUserId || undefined : undefined,
        assignedStructureId:
          scope === 'team' || scope === 'department' ? assignedStructureId || undefined : undefined,
        measurementType,
        unitLabel: unitLabel.trim() || undefined,
        targetValue: Number(targetValue),
        measurementPeriod: periodMonth,
        deadline,
        weight: Number(weight),
        dataSource,
        qualitativeAssessmentMethod:
          mode === 'qualitative' ? qualitativeMethod.trim() : undefined,
        qualitativeReviewerId:
          mode === 'qualitative' ? qualitativeReviewerId || undefined : undefined,
        managerNotes: managerNotes.trim() || undefined,
      });
      setCreateOpen(false);
      setName('');
      setDescription('');
      setUnitLabel('');
      setQualitativeMethod('');
      setManagerNotes('');
      await onRefresh();
      onNotice(copy.goals.createGoalBtn);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create goal.');
    } finally {
      setBusy(false);
    }
  };

  const openEditGoal = (g: PerformanceGoalRecord) => {
    setEditingGoal(g);
    setEditTarget(g.targetValue);
    setEditWeight(g.weight);
    setEditStatus(g.status);
    setEditExcusedReason(g.excusedReason ?? '');
    setEditChangeReason('');
  };

  const handleSaveEditGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGoal) return;
    setBusy(true);
    try {
      await bonusApi.updateGoal(editingGoal.id, {
        targetValue: Number(editTarget),
        weight: Number(editWeight),
        status: editStatus,
        excusedReason: editExcusedReason.trim() || undefined,
        changeReason: editChangeReason.trim(),
      });
      setEditingGoal(null);
      await onRefresh();
      onNotice(copy.goals.editGoalBtn);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update goal.');
    } finally {
      setBusy(false);
    }
  };

  const openMeasureModal = (g: PerformanceGoalRecord) => {
    setMeasuringGoal(g);
    setMeasureEmployeeId(g.assignedUserId ?? eligibleEmployees[0]?.id ?? '');
    setMeasuredValue(g.currentValue || 0);
    setEvidenceSummary('');
    setRubricAssessment('');
  };

  const handleRecordMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!measuringGoal) return;
    setBusy(true);
    try {
      await bonusApi.recordMeasurement(measuringGoal.id, {
        employeeUserId:
          measuringGoal.scope === 'individual'
            ? measuringGoal.assignedUserId
            : measureEmployeeId || undefined,
        measuredValue: Number(measuredValue),
        evidenceSummary: evidenceSummary.trim(),
        rubricAssessment:
          measuringGoal.mode === 'qualitative' ? rubricAssessment.trim() : undefined,
      });
      setMeasuringGoal(null);
      await onRefresh();
      onNotice(copy.goals.recordMeasurementBtn);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to record measurement.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncFocus = async (g: PerformanceGoalRecord) => {
    setBusy(true);
    try {
      await bonusApi.recordMeasurement(g.id, {
        employeeUserId: g.assignedUserId,
        syncFromFocusSessions: true,
      });
      await onRefresh();
      onNotice(copy.goals.syncFocusBtn);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to sync verified focus sessions.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (
    measurementId: string,
    decision: 'verified' | 'rejected' | 'needs_revision'
  ) => {
    setBusy(true);
    try {
      await bonusApi.verifyMeasurement(measurementId, { decision });
      await onRefresh();
      onNotice(copy.enums.verificationStatuses[decision === 'verified' ? 'verified' : decision]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Verification action failed.');
    } finally {
      setBusy(false);
    }
  };

  const goalRevisionsList = revisionsGoalId
    ? goalRevisions.filter((r) => r.goalId === revisionsGoalId)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
            {copy.goals.heading}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">{copy.goals.subtitle}</p>
        </div>
        {canManageGoals && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="btn-gold-luxury inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
          >
            <Plus className="h-4 w-4" />
            {copy.goals.createGoalBtn}
          </button>
        )}
      </div>

      {/* Goals Table */}
      <section className="luxury-card rounded-2xl p-5">
        {goals.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E2DED5] bg-[#F7F6F2] px-4 py-10 text-center dark:border-white/10 dark:bg-[#0B0B0B]">
            <Target className="h-6 w-6 text-[#B8901F] dark:text-[#F5C518]" />
            <p className="mt-2 text-sm font-medium text-slate-700 dark:text-[#CFCFCF]">
              {copy.goals.noGoalsEmpty}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-start text-xs">
              <thead>
                <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                  <th className="py-2.5 pe-3 text-start font-semibold">{copy.goals.goalName}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{copy.goals.scope}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{copy.goals.mode}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{copy.goals.targetValue}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{copy.goals.weight}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{copy.recommendations.statusCol}</th>
                  <th className="py-2.5 ps-3 text-end font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DED5]/60 dark:divide-white/[0.06]">
                {goals.map((g) => (
                  <tr key={g.id} className="align-top text-slate-800 dark:text-[#E5E5E5]">
                    <td className="py-3 pe-3">
                      <p className="font-semibold text-slate-950 dark:text-white">{g.name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {copy.enums.categories[g.category]} · {copy.enums.dataSources[g.dataSource]}
                      </p>
                      {g.mode === 'qualitative' && g.qualitativeReviewerName && (
                        <p className="mt-0.5 text-[11px] text-[#8B6D1B] dark:text-[#FFE26A]">
                          {copy.goals.qualitativeReviewer}: {g.qualitativeReviewerName}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium">{copy.enums.scopes[g.scope]}</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {g.assignedUserName ?? g.assignedStructureName ?? copy.allDepartments}
                      </p>
                    </td>
                    <td className="py-3 px-3">{copy.enums.modes[g.mode]}</td>
                    <td className="py-3 px-3 text-end font-mono tabular-nums">
                      <span className="font-semibold text-slate-950 dark:text-white">
                        {g.currentValue.toLocaleString()}
                      </span>{' '}
                      / {g.targetValue.toLocaleString()} {g.unitLabel ?? ''}
                    </td>
                    <td className="py-3 px-3 text-end font-mono font-semibold tabular-nums">
                      {g.weight}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {copy.enums.goalStatuses[g.status]}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                        {copy.enums.verificationStatuses[g.verificationStatus]} · v{g.version}
                      </p>
                    </td>
                    <td className="py-3 ps-3 text-end">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canManageGoals && (
                          <>
                            <button
                              type="button"
                              onClick={() => openMeasureModal(g)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E2DED5] px-2 py-1 text-[11px] font-semibold text-slate-800 hover:border-[#C5A028] dark:border-white/15 dark:text-[#E5E5E5] dark:hover:border-[#F5C518]/60"
                            >
                              <ClipboardList className="h-3 w-3" />
                              {copy.goals.recordMeasurementBtn}
                            </button>
                            {g.dataSource === 'focus_sessions' && settings.allowFocusSessionsAsCriterion && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSyncFocus(g)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#C5A028]/50 bg-[#F5C518]/10 px-2 py-1 text-[11px] font-semibold text-[#8B6D1B] hover:bg-[#F5C518]/20 dark:text-[#FFE26A]"
                              >
                                <RefreshCw className="h-3 w-3" />
                                {copy.goals.syncFocusBtn}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditGoal(g)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E2DED5] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#C5A028] dark:border-white/15 dark:text-[#CFCFCF]"
                            >
                              <Edit3 className="h-3 w-3" />
                              {copy.goals.editGoalBtn}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setRevisionsGoalId(g.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E2DED5] px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-[#C5A028] dark:border-white/15 dark:text-[#A3A3A3]"
                          title={copy.goals.revisionHistoryTitle}
                        >
                          <History className="h-3 w-3" />
                          v{g.version}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Pending Verification Queue */}
      <section className="luxury-card rounded-2xl p-5">
        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
          {copy.goals.pendingVerificationsQueue} ({pendingMeasurements.length})
        </h3>
        {pendingMeasurements.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {copy.goals.noMeasurementsPending}
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {pendingMeasurements.map((m) => {
              const goal = goals.find((g) => g.id === m.goalId);
              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-4 dark:border-white/[0.08] dark:bg-[#0D0D0D] md:flex-row md:items-center"
                >
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-slate-950 dark:text-white">
                      {goal?.name ?? m.goalId} ·{' '}
                      <span className="font-mono text-[#8B6D1B] dark:text-[#FFE26A]">
                        {m.measuredValue.toLocaleString()} {m.unitLabel ?? ''}
                      </span>
                    </p>
                    <p className="text-slate-600 dark:text-[#CFCFCF]">{m.evidenceSummary}</p>
                    {m.rubricAssessment && (
                      <p className="text-[11px] italic text-slate-500 dark:text-[#A3A3A3]">
                        {m.rubricAssessment}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      {copy.enums.dataSources[m.dataSource]} · {m.submittedByName} ·{' '}
                      {new Date(m.submittedAt).toLocaleString(
                        locale === 'he' ? 'he-IL' : locale === 'ka' ? 'ka-GE' : 'en-US'
                      )}
                    </p>
                  </div>
                  {canVerifyGoals && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerify(m.id, 'verified')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {copy.goals.verifyBtn}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerify(m.id, 'needs_revision')}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/25 dark:text-amber-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {copy.goals.requestRevisionBtn}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerify(m.id, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-500/25 dark:text-red-300"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        {copy.goals.rejectBtn}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Transparent Employee Performance Table */}
      <section className="luxury-card rounded-2xl p-5">
        <div className="mb-4">
          <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
            {copy.goals.performanceBreakdownTitle}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
            {copy.goals.performanceBreakdownSubtitle}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-start text-xs">
            <thead>
              <tr className="border-b border-[#E2DED5] text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                <th className="py-2.5 pe-3 text-start font-semibold">
                  {copy.recommendations.employeeCol}
                </th>
                <th className="py-2.5 px-3 text-end font-semibold">{copy.goals.weightedScore}</th>
                <th className="py-2.5 px-3 text-end font-semibold">{copy.goals.dataCoverage}</th>
                <th className="py-2.5 px-3 text-end font-semibold">{copy.goals.verifiedGoals}</th>
                <th className="py-2.5 px-3 text-end font-semibold">
                  {copy.goals.missingOrPending}
                </th>
                <th className="py-2.5 px-3 text-end font-semibold">{copy.goals.excusedCount}</th>
                <th className="py-2.5 ps-3 text-end font-semibold">
                  {copy.goals.viewBreakdownBtn}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DED5]/60 dark:divide-white/[0.06]">
              {employeePerformance.map((emp) => (
                <tr key={emp.userId} className="text-slate-800 dark:text-[#E5E5E5]">
                  <td className="py-3 pe-3">
                    <p className="font-semibold text-slate-950 dark:text-white">
                      {emp.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                      {emp.structureName ?? copy.allDepartments}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-end font-mono font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                    {emp.weightedCompletionPct !== null ? `${emp.weightedCompletionPct}%` : '—'}
                  </td>
                  <td className="py-3 px-3 text-end font-mono tabular-nums">
                    {emp.dataCoveragePct}%
                  </td>
                  <td className="py-3 px-3 text-end font-mono tabular-nums">
                    {emp.verifiedGoalsCount} / {emp.totalGoalsAssigned}
                  </td>
                  <td className="py-3 px-3 text-end font-mono tabular-nums">
                    {emp.pendingVerificationCount + emp.missingMeasurementCount}
                  </td>
                  <td className="py-3 px-3 text-end font-mono tabular-nums">
                    {emp.excusedGoalsCount}
                  </td>
                  <td className="py-3 ps-3 text-end">
                    <button
                      type="button"
                      onClick={() => setInspectedPerformance(emp)}
                      className="rounded-lg border border-[#E2DED5] px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-[#C5A028] dark:border-white/15 dark:text-[#E5E5E5] dark:hover:border-[#F5C518]/60"
                    >
                      {copy.goals.viewBreakdownBtn}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create Goal Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateGoal}
            className="luxury-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                {copy.goals.createGoalBtn} ({periodMonth})
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-black/5 dark:text-[#A3A3A3] dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF] sm:col-span-2">
                <span>{copy.goals.goalName} *</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputCls}
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF] sm:col-span-2">
                <span>{copy.goals.description}</span>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={inputCls}
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.category}</span>
                <select
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value as BonusGoalCategory;
                    setCategory(nextCat);
                    if (nextCat === 'verified_focus_sessions') {
                      setDataSource('focus_sessions');
                      setMeasurementType('focus_minutes');
                    }
                  }}
                  className={inputCls}
                >
                  {GOAL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {copy.enums.categories[c]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.mode}</span>
                <select
                  value={mode}
                  onChange={(e) => {
                    const nextMode = e.target.value as BonusGoalMode;
                    setMode(nextMode);
                    if (nextMode === 'qualitative') {
                      setDataSource('qualitative_review');
                      setMeasurementType('score');
                    }
                  }}
                  className={inputCls}
                >
                  <option value="quantitative">{copy.enums.modes.quantitative}</option>
                  <option value="qualitative">{copy.enums.modes.qualitative}</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.scope}</span>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as BonusGoalScope)}
                  className={inputCls}
                >
                  {(['individual', 'team', 'department', 'organization'] as BonusGoalScope[]).map(
                    (s) => (
                      <option key={s} value={s}>
                        {copy.enums.scopes[s]}
                      </option>
                    )
                  )}
                </select>
              </label>

              {scope === 'individual' && (
                <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                  <span>{copy.goals.assigneeEmployee}</span>
                  <select
                    value={assignedUserId}
                    onChange={(e) => setAssignedUserId(e.target.value)}
                    className={inputCls}
                  >
                    {eligibleEmployees.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName} ({u.email})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {(scope === 'team' || scope === 'department') && (
                <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                  <span>{copy.goals.assigneeStructure}</span>
                  <select
                    value={assignedStructureId}
                    onChange={(e) => setAssignedStructureId(e.target.value)}
                    className={inputCls}
                  >
                    {structures.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.measurementType}</span>
                <select
                  value={measurementType}
                  onChange={(e) => setMeasurementType(e.target.value as BonusGoalMeasurementType)}
                  className={inputCls}
                >
                  {MEASUREMENT_TYPES.map((mt) => (
                    <option key={mt} value={mt}>
                      {copy.enums.measurementTypes[mt]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.dataSource}</span>
                <select
                  value={dataSource}
                  onChange={(e) => setDataSource(e.target.value as BonusGoalDataSource)}
                  className={inputCls}
                >
                  {DATA_SOURCES.map((ds) => (
                    <option key={ds} value={ds}>
                      {copy.enums.dataSources[ds]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.targetValue} *</span>
                <input
                  type="number"
                  required
                  min={0.01}
                  step="any"
                  value={targetValue}
                  onChange={(e) => setTargetValue(Number(e.target.value))}
                  className={inputCls}
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.weight} *</span>
                <input
                  type="number"
                  required
                  min={1}
                  max={100}
                  value={weight}
                  onChange={(e) => setWeight(Number(e.target.value))}
                  className={inputCls}
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.unitLabel}</span>
                <input
                  value={unitLabel}
                  onChange={(e) => setUnitLabel(e.target.value)}
                  placeholder="%, USD, pts, min"
                  className={inputCls}
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.deadline}</span>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className={inputCls}
                />
              </label>

              {mode === 'qualitative' && (
                <>
                  <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF] sm:col-span-2">
                    <span>{copy.goals.qualitativeMethod} *</span>
                    <input
                      required
                      value={qualitativeMethod}
                      onChange={(e) => setQualitativeMethod(e.target.value)}
                      className={inputCls}
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF] sm:col-span-2">
                    <span>{copy.goals.qualitativeReviewer} *</span>
                    <select
                      required
                      value={qualitativeReviewerId}
                      onChange={(e) => setQualitativeReviewerId(e.target.value)}
                      className={inputCls}
                    >
                      {reviewerCandidates.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.displayName} ({u.role})
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF] sm:col-span-2">
                <span>{copy.goals.managerNotes}</span>
                <textarea
                  rows={2}
                  value={managerNotes}
                  onChange={(e) => setManagerNotes(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-[#E2DED5] px-4 py-2 text-xs font-semibold text-slate-700 dark:border-white/15 dark:text-[#CFCFCF]"
              >
                {copy.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-gold-luxury rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                {busy ? copy.saving : copy.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Goal Modal */}
      {editingGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveEditGoal}
            className="luxury-card w-full max-w-lg rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                {copy.goals.editGoalBtn}: {editingGoal.name}
              </h3>
              <button type="button" onClick={() => setEditingGoal(null)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.targetValue}</span>
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  value={editTarget}
                  onChange={(e) => setEditTarget(Number(e.target.value))}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.weight}</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editWeight}
                  onChange={(e) => setEditWeight(Number(e.target.value))}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF] sm:col-span-2">
                <span>{copy.recommendations.statusCol}</span>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as BonusGoalStatus)}
                  className={inputCls}
                >
                  {(
                    [
                      'draft',
                      'active',
                      'completed',
                      'excused_leave',
                      'not_applicable',
                      'archived',
                    ] as BonusGoalStatus[]
                  ).map((st) => (
                    <option key={st} value={st}>
                      {copy.enums.goalStatuses[st]}
                    </option>
                  ))}
                </select>
              </label>

              {(editStatus === 'excused_leave' || editStatus === 'not_applicable') && (
                <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF] sm:col-span-2">
                  <span>{copy.goals.excusedReasonLabel}</span>
                  <input
                    value={editExcusedReason}
                    onChange={(e) => setEditExcusedReason(e.target.value)}
                    className={inputCls}
                  />
                </label>
              )}

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF] sm:col-span-2">
                <span>{copy.goals.changeReasonLabel} *</span>
                <input
                  required
                  value={editChangeReason}
                  onChange={(e) => setEditChangeReason(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingGoal(null)}
                className="rounded-xl border border-[#E2DED5] px-4 py-2 text-xs font-semibold"
              >
                {copy.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-gold-luxury rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                {busy ? copy.saving : copy.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Measurement Modal */}
      {measuringGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleRecordMeasurement}
            className="luxury-card w-full max-w-lg rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                {copy.goals.recordMeasurementBtn}: {measuringGoal.name}
              </h3>
              <button type="button" onClick={() => setMeasuringGoal(null)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>

            {measuringGoal.scope !== 'individual' && (
              <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.assigneeEmployee}</span>
                <select
                  value={measureEmployeeId}
                  onChange={(e) => setMeasureEmployeeId(e.target.value)}
                  className={inputCls}
                >
                  <option value="">{copy.allDepartments}</option>
                  {eligibleEmployees.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>
                {copy.goals.measuredValueLabel} ({copy.goals.targetValue}:{' '}
                {measuringGoal.targetValue} {measuringGoal.unitLabel ?? ''})
              </span>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={measuredValue}
                onChange={(e) => setMeasuredValue(Number(e.target.value))}
                className={inputCls}
              />
            </label>

            <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.goals.evidenceSummaryLabel} *</span>
              <textarea
                required
                rows={2}
                value={evidenceSummary}
                onChange={(e) => setEvidenceSummary(e.target.value)}
                className={inputCls}
              />
            </label>

            {measuringGoal.mode === 'qualitative' && (
              <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.goals.rubricAssessmentLabel}</span>
                <textarea
                  rows={2}
                  value={rubricAssessment}
                  onChange={(e) => setRubricAssessment(e.target.value)}
                  className={inputCls}
                />
              </label>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMeasuringGoal(null)}
                className="rounded-xl border border-[#E2DED5] px-4 py-2 text-xs font-semibold"
              >
                {copy.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-gold-luxury rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                {busy ? copy.saving : copy.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Performance Calculation Breakdown Modal */}
      {inspectedPerformance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="luxury-card max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <div>
                <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  {inspectedPerformance.displayName} — {copy.goals.viewBreakdownBtn}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {copy.goals.weightedScore}:{' '}
                  <span className="font-mono font-bold text-[#8B6D1B] dark:text-[#FFE26A]">
                    {inspectedPerformance.weightedCompletionPct !== null
                      ? `${inspectedPerformance.weightedCompletionPct}%`
                      : '—'}
                  </span>{' '}
                  · {copy.goals.dataCoverage}: {inspectedPerformance.dataCoveragePct}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedPerformance(null)}
                className="p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3 text-xs dark:border-white/[0.08] dark:bg-[#0D0D0D]">
              <p className="font-semibold text-slate-700 dark:text-[#CFCFCF]">
                {copy.goals.formulaLabel}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-900 dark:text-[#FFE26A]">
                {inspectedPerformance.formulaSummary}
              </p>
            </div>

            {inspectedPerformance.fairnessNotes.length > 0 && (
              <div className="space-y-1 text-xs text-slate-600 dark:text-[#CFCFCF]">
                {inspectedPerformance.fairnessNotes.map((n, i) => (
                  <p key={i}>• {n}</p>
                ))}
              </div>
            )}

            <div className="space-y-2.5">
              {inspectedPerformance.goalsBreakdown.map((item) => (
                <div
                  key={item.goalId}
                  className="rounded-xl border border-[#E2DED5] p-3.5 text-xs dark:border-white/[0.08]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-950 dark:text-white">
                      {item.goalName}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                      {item.includedInScore && item.cappedCompletionPct !== null
                        ? `${item.cappedCompletionPct}% (w=${item.weight})`
                        : copy.enums.goalStatuses[item.status]}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                    {item.explanation}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectedPerformance(null)}
                className="btn-gold-luxury rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {copy.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Goal Revision History Modal */}
      {revisionsGoalId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="luxury-card max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#E2DED5] pb-3 dark:border-white/[0.08]">
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                {copy.goals.revisionHistoryTitle}
              </h3>
              <button type="button" onClick={() => setRevisionsGoalId(null)} className="p-1">
                <X className="h-4 w-4" />
              </button>
            </div>

            {goalRevisionsList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                {copy.dashboard.noAuditYet}
              </p>
            ) : (
              <div className="space-y-3">
                {goalRevisionsList.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-3.5 text-xs dark:border-white/[0.08] dark:bg-[#0D0D0D]"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-slate-950 dark:text-white">
                      <span>v{rev.version} · {rev.changedByName}</span>
                      <span className="font-mono text-[11px] font-normal text-slate-500 dark:text-[#A3A3A3]">
                        {new Date(rev.createdAt).toLocaleString(
                          locale === 'he' ? 'he-IL' : locale === 'ka' ? 'ka-GE' : 'en-US'
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-[#CFCFCF]">{rev.reason}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setRevisionsGoalId(null)}
                className="btn-gold-luxury rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {copy.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
