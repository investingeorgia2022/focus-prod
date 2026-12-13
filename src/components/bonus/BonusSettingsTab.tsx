import { useEffect, useState } from 'react';
import { Save, Shield } from 'lucide-react';
import type { BonusAllocationStrategy, BonusDashboardPayload } from '../../server/types';
import type { SanitizedUser } from '../../server/focusBackend';
import type { BonusCopyDictionary } from '../../i18n/bonusCopy';
import { bonusApi } from '../../services/bonusApiClient';

interface BonusSettingsTabProps {
  dashboard: BonusDashboardPayload;
  employees: SanitizedUser[];
  copy: BonusCopyDictionary;
  canManageSettings: boolean;
  canUseEnterpriseWorkflows: boolean;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const inputCls =
  'w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#C5A028] dark:border-white/[0.12] dark:bg-[#0D0D0D] dark:text-white dark:focus:border-[#F5C518]';

const STRATEGIES: BonusAllocationStrategy[] = [
  'goal_achievement',
  'individual_improvement',
  'business_results',
  'configured_combination',
];

export function BonusSettingsTab({
  dashboard,
  employees,
  copy,
  canManageSettings,
  canUseEnterpriseWorkflows,
  onRefresh,
  onError,
  onNotice,
}: BonusSettingsTabProps) {
  const { settings } = dashboard;

  const [defaultStrategy, setDefaultStrategy] = useState<BonusAllocationStrategy>(
    settings.defaultStrategy
  );
  const [weightGoal, setWeightGoal] = useState(settings.combinationWeights.goalAchievementPct);
  const [weightImprovement, setWeightImprovement] = useState(
    settings.combinationWeights.individualImprovementPct
  );
  const [weightBusiness, setWeightBusiness] = useState(
    settings.combinationWeights.businessResultsPct
  );
  const [requireManagerReview, setRequireManagerReview] = useState(settings.requireManagerReview);
  const [requireHrReview, setRequireHrReview] = useState(settings.requireHrReview);
  const [hrReviewerUserIds, setHrReviewerUserIds] = useState<string[]>(settings.hrReviewerUserIds);
  const [significantChangeThresholdPct, setSignificantChangeThresholdPct] = useState(
    settings.significantChangeThresholdPct
  );
  const [maxAchievementCapPct, setMaxAchievementCapPct] = useState(settings.maxAchievementCapPct);
  const [requireQualitativeReviewer, setRequireQualitativeReviewer] = useState(
    settings.requireQualitativeReviewer
  );
  const [allowFocusSessionsAsCriterion, setAllowFocusSessionsAsCriterion] = useState(
    settings.allowFocusSessionsAsCriterion
  );
  const [retentionDays, setRetentionDays] = useState(settings.retentionDays);

  const [payrollConfigured, setPayrollConfigured] = useState(
    settings.payrollIntegration.configured
  );
  const [payrollProviderName, setPayrollProviderName] = useState(
    settings.payrollIntegration.providerName ?? ''
  );
  const [payrollWebhookConfigured, setPayrollWebhookConfigured] = useState(
    settings.payrollIntegration.webhookEndpointConfigured
  );
  const [payrollDefaultFormat, setPayrollDefaultFormat] = useState<'csv' | 'json'>(
    settings.payrollIntegration.exportFormatDefault
  );
  const [payrollNotes, setPayrollNotes] = useState(settings.payrollIntegration.notes ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDefaultStrategy(settings.defaultStrategy);
    setWeightGoal(settings.combinationWeights.goalAchievementPct);
    setWeightImprovement(settings.combinationWeights.individualImprovementPct);
    setWeightBusiness(settings.combinationWeights.businessResultsPct);
    setRequireManagerReview(settings.requireManagerReview);
    setRequireHrReview(settings.requireHrReview);
    setHrReviewerUserIds(settings.hrReviewerUserIds);
    setSignificantChangeThresholdPct(settings.significantChangeThresholdPct);
    setMaxAchievementCapPct(settings.maxAchievementCapPct);
    setRequireQualitativeReviewer(settings.requireQualitativeReviewer);
    setAllowFocusSessionsAsCriterion(settings.allowFocusSessionsAsCriterion);
    setRetentionDays(settings.retentionDays);
    setPayrollConfigured(settings.payrollIntegration.configured);
    setPayrollProviderName(settings.payrollIntegration.providerName ?? '');
    setPayrollWebhookConfigured(settings.payrollIntegration.webhookEndpointConfigured);
    setPayrollDefaultFormat(settings.payrollIntegration.exportFormatDefault);
    setPayrollNotes(settings.payrollIntegration.notes ?? '');
  }, [settings]);

  const weightTotal = Number(weightGoal) + Number(weightImprovement) + Number(weightBusiness);
  const hrCandidates = employees.filter((u) =>
    ['work:owner', 'work:admin', 'work:branch_admin', 'work:manager'].includes(u.role)
  );

  const toggleHrReviewer = (uid: string) => {
    setHrReviewerUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) return;
    if (weightTotal !== 100) {
      onError('Combination weights must total 100%.');
      return;
    }
    setSaving(true);
    try {
      await bonusApi.updateSettings({
        defaultStrategy,
        combinationWeights: {
          goalAchievementPct: Number(weightGoal),
          individualImprovementPct: Number(weightImprovement),
          businessResultsPct: Number(weightBusiness),
        },
        requireManagerReview,
        requireHrReview,
        hrReviewerUserIds,
        requireFinalOwnerApproval: true,
        significantChangeThresholdPct: Number(significantChangeThresholdPct),
        maxAchievementCapPct: Number(maxAchievementCapPct),
        requireQualitativeReviewer,
        allowFocusSessionsAsCriterion,
        retentionDays: Number(retentionDays),
        payrollIntegration: {
          configured: payrollConfigured,
          providerName: payrollProviderName.trim() || undefined,
          webhookEndpointConfigured: payrollWebhookConfigured,
          exportFormatDefault: payrollDefaultFormat,
          notes: payrollNotes.trim() || undefined,
        },
      });
      await onRefresh();
      onNotice(copy.settings.savedToast);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save bonus settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
            {copy.settings.heading}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">
            {copy.settings.subtitle}
          </p>
        </div>
        {canManageSettings && (
          <button
            type="submit"
            disabled={saving}
            className="btn-gold-luxury inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? copy.saving : copy.settings.saveSettingsBtn}
          </button>
        )}
      </div>

      <fieldset disabled={!canManageSettings} className="space-y-6 disabled:opacity-75">
        {/* Strategy & Weights */}
        <section className="luxury-card space-y-4 rounded-2xl p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.settings.defaultStrategy}</span>
              <select
                value={defaultStrategy}
                onChange={(e) => setDefaultStrategy(e.target.value as BonusAllocationStrategy)}
                className={inputCls}
              >
                {STRATEGIES.map((s) => (
                  <option key={s} value={s}>
                    {copy.enums.strategies[s]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.settings.maxAchievementCap}</span>
              <input
                type="number"
                min={100}
                max={300}
                value={maxAchievementCapPct}
                onChange={(e) => setMaxAchievementCapPct(Number(e.target.value))}
                className={inputCls}
              />
            </label>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              {copy.settings.combinationWeightsTitle}{' '}
              <span
                className={`font-mono ${
                  weightTotal === 100
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                ({weightTotal}%)
              </span>
            </p>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="space-y-1 text-xs text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.settings.weightGoal}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={weightGoal}
                  onChange={(e) => setWeightGoal(Number(e.target.value))}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1 text-xs text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.settings.weightImprovement}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={weightImprovement}
                  onChange={(e) => setWeightImprovement(Number(e.target.value))}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1 text-xs text-slate-700 dark:text-[#CFCFCF]">
                <span>{copy.settings.weightBusiness}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={weightBusiness}
                  onChange={(e) => setWeightBusiness(Number(e.target.value))}
                  className={inputCls}
                />
              </label>
            </div>
          </div>
        </section>

        {/* Approval Workflow & Governance */}
        <section className="luxury-card space-y-4 rounded-2xl p-5">
          <h3 className="font-display flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-white">
            <Shield className="h-4 w-4 text-[#B8901F] dark:text-[#F5C518]" />
            {copy.settings.approvalWorkflowTitle}
          </h3>

          <div className="space-y-2.5 text-xs text-slate-800 dark:text-[#E5E5E5]">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={requireManagerReview}
                onChange={(e) => setRequireManagerReview(e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              <span>{copy.settings.requireManagerReview}</span>
            </label>

            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                disabled={!canUseEnterpriseWorkflows}
                checked={canUseEnterpriseWorkflows && requireHrReview}
                onChange={(e) => setRequireHrReview(e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              <span>
                {copy.settings.requireHrReview}{' '}
                {!canUseEnterpriseWorkflows ? '(Enterprise)' : ''}
              </span>
            </label>

            <label className="flex items-center gap-2.5 opacity-80">
              <input type="checkbox" checked readOnly className="h-4 w-4 accent-[#D4AF37]" />
              <span>{copy.settings.requireFinalOwner}</span>
            </label>

            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={requireQualitativeReviewer}
                onChange={(e) => setRequireQualitativeReviewer(e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              <span>{copy.settings.requireQualReviewer}</span>
            </label>

            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={allowFocusSessionsAsCriterion}
                onChange={(e) => setAllowFocusSessionsAsCriterion(e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              <span>{copy.settings.allowFocusCriterion}</span>
            </label>
          </div>

          {requireHrReview && hrCandidates.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
                {copy.settings.hrReviewersLabel}
              </p>
              <div className="flex flex-wrap gap-2">
                {hrCandidates.map((u) => {
                  const selected = hrReviewerUserIds.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleHrReviewer(u.id)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        selected
                          ? 'border-[#C5A028] bg-[#F5C518]/15 text-slate-950 dark:text-[#FFE26A]'
                          : 'border-[#E2DED5] bg-[#F7F6F2] text-slate-600 dark:border-white/10 dark:bg-[#0D0D0D] dark:text-[#A3A3A3]'
                      }`}
                    >
                      {u.displayName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.settings.significantChangePct}</span>
              <input
                type="number"
                min={0}
                max={100}
                value={significantChangeThresholdPct}
                onChange={(e) => setSignificantChangeThresholdPct(Number(e.target.value))}
                className={inputCls}
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.settings.retentionDays}</span>
              <input
                type="number"
                min={30}
                max={3650}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                className={inputCls}
              />
            </label>
          </div>
        </section>

        {/* External Payroll Integration */}
        <section className="luxury-card space-y-4 rounded-2xl p-5">
          <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
            {copy.settings.payrollIntegrationTitle}
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.settings.payrollProviderName}</span>
              <input
                value={payrollProviderName}
                onChange={(e) => setPayrollProviderName(e.target.value)}
                className={inputCls}
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
              <span>{copy.settings.payrollDefaultFormat}</span>
              <select
                value={payrollDefaultFormat}
                onChange={(e) => setPayrollDefaultFormat(e.target.value as 'csv' | 'json')}
                className={inputCls}
              >
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
              </select>
            </label>
          </div>

          <div className="space-y-2 text-xs text-slate-800 dark:text-[#E5E5E5]">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={payrollConfigured}
                onChange={(e) => setPayrollConfigured(e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              <span>{copy.settings.payrollConfiguredToggle}</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={payrollWebhookConfigured}
                onChange={(e) => setPayrollWebhookConfigured(e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              <span>{copy.settings.payrollWebhookToggle}</span>
            </label>
          </div>

          <label className="block space-y-1 text-xs font-medium text-slate-700 dark:text-[#CFCFCF]">
            <span>{copy.settings.payrollNotes}</span>
            <textarea
              rows={2}
              value={payrollNotes}
              onChange={(e) => setPayrollNotes(e.target.value)}
              className={inputCls}
            />
          </label>
        </section>
      </fieldset>
    </form>
  );
}
