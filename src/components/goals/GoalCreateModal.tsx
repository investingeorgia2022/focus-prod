import { useMemo, useState } from 'react';
import { X, AlertTriangle, CheckCircle2, Users, Trophy } from 'lucide-react';
import type {
  CompetitiveGoalAssignmentScope,
  CompetitiveGoalDistributionMode,
  CompetitiveGoalsDashboardPayload,
  CreateCompetitiveGoalInput,
} from '../../server/competitiveGoalTypes';
import type { CompetitiveGoalsCopy } from '../../i18n/competitiveGoalsCopy';

interface GoalCreateModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateCompetitiveGoalInput) => Promise<void>;
  copy: CompetitiveGoalsCopy;
  employees: CompetitiveGoalsDashboardPayload['assignableEmployees'];
  teams: CompetitiveGoalsDashboardPayload['assignableTeams'];
}

function defaultDeadlineLocal(): string {
  const d = new Date(Date.now() + 72 * 3600 * 1000);
  d.setMinutes(0, 0, 0);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function GoalCreateModal({
  open,
  onClose,
  onSubmit,
  copy,
  employees,
  teams,
}: GoalCreateModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [requirements, setRequirements] = useState('');
  const [qualityStandards, setQualityStandards] = useState('');
  const [completionCriteria, setCompletionCriteria] = useState('');
  const [comparisonGroupKey, setComparisonGroupKey] = useState('');
  const [deadlineLocal, setDeadlineLocal] = useState(defaultDeadlineLocal);
  const [assignmentScope, setAssignmentScope] =
    useState<CompetitiveGoalAssignmentScope>('individual');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectedStructureId, setSelectedStructureId] = useState<string>(teams[0]?.id ?? '');
  const [distributionMode, setDistributionMode] =
    useState<CompetitiveGoalDistributionMode>('hybrid');

  const [qualityWeightPct, setQualityWeightPct] = useState(50);
  const [speedWeightPct, setSpeedWeightPct] = useState(30);
  const [deadlineWeightPct, setDeadlineWeightPct] = useState(20);

  const [baseCoins, setBaseCoins] = useState(100);
  const [maxQualityBonusCoins, setMaxQualityBonusCoins] = useState(120);
  const [maxSpeedBonusCoins, setMaxSpeedBonusCoins] = useState(60);
  const [deadlineBonusCoins, setDeadlineBonusCoins] = useState(40);
  const [rank1BonusCoins, setRank1BonusCoins] = useState(150);
  const [rank2BonusCoins, setRank2BonusCoins] = useState(90);
  const [rank3BonusCoins, setRank3BonusCoins] = useState(50);
  const [minQualityForSpeedBonus, setMinQualityForSpeedBonus] = useState(70);
  const [expectedDurationMinutes, setExpectedDurationMinutes] = useState(240);
  const [allowPause, setAllowPause] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const weightsSum = useMemo(
    () =>
      Number(qualityWeightPct || 0) +
      Number(speedWeightPct || 0) +
      Number(deadlineWeightPct || 0),
    [qualityWeightPct, speedWeightPct, deadlineWeightPct]
  );

  if (!open) return null;

  const toggleEmployee = (userId: string) => {
    if (assignmentScope === 'individual') {
      setSelectedUserIds([userId]);
      return;
    }
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleScopeChange = (next: CompetitiveGoalAssignmentScope) => {
    setAssignmentScope(next);
    if (next === 'individual' && selectedUserIds.length > 1) {
      setSelectedUserIds([selectedUserIds[0]]);
    }
    if (next === 'team' && !selectedStructureId && teams[0]?.id) {
      setSelectedStructureId(teams[0].id);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError(copy.labels.requiredTitleError);
      return;
    }

    const parsedDeadline = new Date(deadlineLocal);
    if (Number.isNaN(parsedDeadline.getTime())) {
      setError(copy.labels.requiredDeadlineError);
      return;
    }

    if (weightsSum !== 100) {
      setError(copy.fields.weightsSumError);
      return;
    }

    if (assignmentScope === 'team') {
      if (!selectedStructureId) {
        setError(copy.labels.noTeamError);
        return;
      }
    } else if (selectedUserIds.length === 0) {
      setError(copy.labels.noEmployeesError);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        requirements: requirements.trim(),
        qualityStandards: qualityStandards.trim(),
        completionCriteria: completionCriteria.trim(),
        comparisonGroupKey: comparisonGroupKey.trim() || undefined,
        assignmentScope,
        assigneeUserIds: assignmentScope === 'team' ? undefined : selectedUserIds,
        structureId: assignmentScope === 'team' ? selectedStructureId : undefined,
        deadlineAt: parsedDeadline.toISOString(),
        distributionMode,
        qualityWeightPct: Number(qualityWeightPct),
        speedWeightPct: Number(speedWeightPct),
        deadlineWeightPct: Number(deadlineWeightPct),
        baseCoins: Math.max(0, Number(baseCoins) || 0),
        maxQualityBonusCoins: Math.max(0, Number(maxQualityBonusCoins) || 0),
        maxSpeedBonusCoins: Math.max(0, Number(maxSpeedBonusCoins) || 0),
        deadlineBonusCoins: Math.max(0, Number(deadlineBonusCoins) || 0),
        rank1BonusCoins: Math.max(0, Number(rank1BonusCoins) || 0),
        rank2BonusCoins: Math.max(0, Number(rank2BonusCoins) || 0),
        rank3BonusCoins: Math.max(0, Number(rank3BonusCoins) || 0),
        minQualityForSpeedBonus: Math.max(0, Math.min(100, Number(minQualityForSpeedBonus) || 0)),
        expectedDurationMinutes:
          expectedDurationMinutes > 0 ? Number(expectedDurationMinutes) : undefined,
        allowPause,
      });
      setTitle('');
      setDescription('');
      setRequirements('');
      setQualityStandards('');
      setCompletionCriteria('');
      setComparisonGroupKey('');
      setSelectedUserIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create goal.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'mt-1 w-full rounded-xl border border-[#E2DED5] bg-white px-3.5 py-2.5 text-sm text-slate-950 outline-none transition-colors focus:border-[#F5C518] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white dark:focus:border-[#F5C518]';
  const labelCls = 'block text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-goal-modal-title"
    >
      <div className="luxury-card flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#F5C518]/30 bg-white dark:bg-[#0B0B0B]">
        <div className="flex items-center justify-between border-b border-[#E2DED5] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
            <h2
              id="create-goal-modal-title"
              className="font-display text-lg font-bold text-slate-950 dark:text-white"
            >
              {copy.labels.createModalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.actions.cancel}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#A3A3A3] dark:hover:bg-white/[0.08]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Core details */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelCls}>
                {copy.fields.title} *
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>
                {copy.fields.description}
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>
            <div>
              <label className={labelCls}>
                {copy.fields.requirements}
                <textarea
                  rows={2}
                  value={requirements}
                  onChange={(e) => setRequirements(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>
            <div>
              <label className={labelCls}>
                {copy.fields.qualityStandards}
                <textarea
                  rows={2}
                  value={qualityStandards}
                  onChange={(e) => setQualityStandards(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>
            <div>
              <label className={labelCls}>
                {copy.fields.completionCriteria}
                <input
                  type="text"
                  value={completionCriteria}
                  onChange={(e) => setCompletionCriteria(e.target.value)}
                  className={inputCls}
                />
              </label>
            </div>
            <div>
              <label className={labelCls}>
                {copy.fields.deadline} *
                <input
                  type="datetime-local"
                  required
                  value={deadlineLocal}
                  onChange={(e) => setDeadlineLocal(e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
            </div>
            <div>
              <label className={labelCls}>
                {copy.fields.comparisonGroupKey}
                <input
                  type="text"
                  value={comparisonGroupKey}
                  onChange={(e) => setComparisonGroupKey(e.target.value)}
                  placeholder="e.g. q4-sales-audit"
                  className={inputCls}
                />
              </label>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-[#A3A3A3]">
                {copy.fields.comparisonGroupHint}
              </p>
            </div>
            <div>
              <label className={labelCls}>
                {copy.fields.expectedDurationMin}
                <input
                  type="number"
                  min={15}
                  max={43200}
                  value={expectedDurationMinutes}
                  onChange={(e) => setExpectedDurationMinutes(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
            </div>
          </div>

          {/* Assignment Scope */}
          <div className="rounded-xl border border-[#E2DED5] bg-[#FAF9F6] p-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
            <div className="mb-3 flex items-center gap-2">
              <Users className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                {copy.fields.assignmentScope}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'individual', label: copy.fields.scopeIndividual },
                  { id: 'multi_employee', label: copy.fields.scopeMulti },
                  { id: 'team', label: copy.fields.scopeTeam },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleScopeChange(opt.id)}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    assignmentScope === opt.id
                      ? 'btn-gold-luxury'
                      : 'border border-[#E2DED5] bg-white text-slate-700 hover:border-[#F5C518]/50 dark:border-white/[0.1] dark:bg-[#111] dark:text-[#D4D4D4]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {assignmentScope === 'team' ? (
              <div className="mt-3">
                <label className={labelCls}>
                  {copy.fields.selectTeam}
                  <select
                    value={selectedStructureId}
                    onChange={(e) => setSelectedStructureId(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">—</option>
                    {teams.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name} ({tm.memberCount})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : (
              <div className="mt-3">
                <span className={labelCls}>
                  {copy.fields.selectEmployees} ({selectedUserIds.length})
                </span>
                <div className="mt-2 grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {employees.map((emp) => {
                    const checked = selectedUserIds.includes(emp.id);
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => toggleEmployee(emp.id)}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-start text-xs transition-colors ${
                          checked
                            ? 'border-[#F5C518] bg-[#F5C518]/15 font-semibold text-slate-950 dark:text-[#FFE26A]'
                            : 'border-[#E2DED5] bg-white text-slate-700 hover:border-[#F5C518]/40 dark:border-white/[0.08] dark:bg-[#111] dark:text-[#D4D4D4]'
                        }`}
                      >
                        <span className="truncate">{emp.displayName}</span>
                        {emp.structureName && (
                          <span className="ms-2 shrink-0 text-[10px] text-slate-500 dark:text-[#A3A3A3]">
                            {emp.structureName}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Distribution Mode & Weights */}
          <div className="rounded-xl border border-[#E2DED5] bg-[#FAF9F6] p-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelCls}>
                  {copy.fields.distributionMode}
                  <select
                    value={distributionMode}
                    onChange={(e) =>
                      setDistributionMode(e.target.value as CompetitiveGoalDistributionMode)
                    }
                    className={inputCls}
                  >
                    <option value="individual">{copy.modes.individual}</option>
                    <option value="competitive">{copy.modes.competitive}</option>
                    <option value="hybrid">{copy.modes.hybrid}</option>
                  </select>
                </label>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-[#D4D4D4]">
                  <input
                    type="checkbox"
                    checked={allowPause}
                    onChange={(e) => setAllowPause(e.target.checked)}
                    className="h-4 w-4 accent-[#D4AF37]"
                  />
                  <span>{copy.fields.allowPause}</span>
                </label>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                {copy.fields.weightsTitle}
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono text-xs font-bold tabular-nums ${
                  weightsSum === 100
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {weightsSum === 100 ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copy.fields.weightsSumLabel}: {weightsSum}%
              </span>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-3">
              <label className={labelCls}>
                {copy.fields.qualityWeight}
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={qualityWeightPct}
                  onChange={(e) => setQualityWeightPct(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                {copy.fields.speedWeight}
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={speedWeightPct}
                  onChange={(e) => setSpeedWeightPct(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                {copy.fields.deadlineWeight}
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={deadlineWeightPct}
                  onChange={(e) => setDeadlineWeightPct(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
            </div>
          </div>

          {/* Rewards */}
          <div className="rounded-xl border border-[#E2DED5] bg-[#FAF9F6] p-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
            <h3 className="mb-3 text-xs font-bold text-slate-900 dark:text-white">
              {copy.fields.rewardsTitle}
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className={labelCls}>
                {copy.fields.baseCoins}
                <input
                  type="number"
                  min={0}
                  value={baseCoins}
                  onChange={(e) => setBaseCoins(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                {copy.fields.maxQualityBonus}
                <input
                  type="number"
                  min={0}
                  value={maxQualityBonusCoins}
                  onChange={(e) => setMaxQualityBonusCoins(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                {copy.fields.maxSpeedBonus}
                <input
                  type="number"
                  min={0}
                  value={maxSpeedBonusCoins}
                  onChange={(e) => setMaxSpeedBonusCoins(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                {copy.fields.deadlineBonus}
                <input
                  type="number"
                  min={0}
                  value={deadlineBonusCoins}
                  onChange={(e) => setDeadlineBonusCoins(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                {copy.fields.rank1Bonus}
                <input
                  type="number"
                  min={0}
                  value={rank1BonusCoins}
                  onChange={(e) => setRank1BonusCoins(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                {copy.fields.rank2Bonus}
                <input
                  type="number"
                  min={0}
                  value={rank2BonusCoins}
                  onChange={(e) => setRank2BonusCoins(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                {copy.fields.rank3Bonus}
                <input
                  type="number"
                  min={0}
                  value={rank3BonusCoins}
                  onChange={(e) => setRank3BonusCoins(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
              <label className={labelCls}>
                {copy.fields.minQualityForSpeed}
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={minQualityForSpeedBonus}
                  onChange={(e) => setMinQualityForSpeedBonus(Number(e.target.value))}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2DED5] pt-4 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E2DED5] px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/[0.12] dark:text-[#D4D4D4] dark:hover:bg-white/[0.05]"
            >
              {copy.actions.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || weightsSum !== 100}
              className="btn-gold-luxury rounded-xl px-5 py-2.5 text-xs disabled:opacity-50"
            >
              {submitting ? '…' : copy.actions.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
