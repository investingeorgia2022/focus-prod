import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Play,
  Plus,
  RotateCcw,
  Target,
  Trash2,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { APP_EXTENDED_COPY } from '../../i18n/appCopy';
import {
  formatLocaleDate,
  localizeStatus,
  localizeStructureName,
} from '../../i18n/entityLocalizer';
import { useI18n } from '../../i18n/I18nContext';
import type { GoalRecord, TaskPriority, TaskScope } from '../../server/types';
import type { PlatformSection } from '../../types/navigation';

type TaskFilter = 'all' | 'mine' | 'group' | 'overdue' | 'pending_approval' | 'completed';

const STAFF_ROLES = new Set([
  'work:manager',
  'work:branch_admin',
  'work:owner',
  'work:admin',
  'platform:platform_admin',
]);

export function TasksGoalsView({
  onNavigate,
  embedded = false,
}: {
  onNavigate: (section: PlatformSection) => void;
  embedded?: boolean;
}) {
  const { locale } = useI18n();
  const ext = APP_EXTENDED_COPY[locale];
  const {
    workspace,
    busy,
    createTask,
    updateTask,
    approveTask,
    deleteTask,
    createGoal,
    updateGoal,
    deleteGoal,
    setPreselectedTaskForFocus,
  } = useFocusApp();

  const currentUser = workspace?.currentUser;
  const org = workspace?.organization;
  const tasks = workspace?.tasks ?? [];
  const goals = workspace?.goals ?? [];
  const structures = workspace?.structures ?? [];
  const roster =
    workspace?.adminUsers && workspace.adminUsers.length > 0
      ? workspace.adminUsers
      : workspace?.teacherRoster ?? [];

  const isStaff = Boolean(currentUser && STAFF_ROLES.has(currentUser.role));
  const groupTasksAllowed = org?.featuresConfig?.allowGroupTasks !== false;
  const defaultRequireApproval = Boolean(org?.featuresConfig?.requireTaskApproval);

  const [activeTab, setActiveTab] = useState<'tasks' | 'goals'>('tasks');
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('all');

  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskScope, setTaskScope] = useState<TaskScope>('individual');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskDueAt, setTaskDueAt] = useState('');
  const [taskGoalId, setTaskGoalId] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskStructureId, setTaskStructureId] = useState('');
  const [taskCoinReward, setTaskCoinReward] = useState('25');
  const [taskRequiresApproval, setTaskRequiresApproval] = useState(defaultRequireApproval);

  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalDesc, setGoalDesc] = useState('');
  const [goalScope, setGoalScope] = useState<GoalRecord['scope']>('personal');
  const [goalStructureId, setGoalStructureId] = useState('');
  const [goalTarget, setGoalTarget] = useState('120');
  const [goalUnit, setGoalUnit] = useState<GoalRecord['unit']>('minutes');
  const [goalDueAt, setGoalDueAt] = useState('');

  const nowMs = Date.now();

  const isOverdue = (dueAt?: string, status?: string) =>
    Boolean(dueAt && status !== 'completed' && status !== 'cancelled' && Date.parse(dueAt) < nowMs);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (taskFilter === 'mine') {
        return t.assignedToUserId === currentUser?.id || t.createdById === currentUser?.id;
      }
      if (taskFilter === 'group') return t.scope === 'group';
      if (taskFilter === 'overdue') return isOverdue(t.dueAt, t.status);
      if (taskFilter === 'pending_approval') return t.status === 'pending_approval';
      if (taskFilter === 'completed') return t.status === 'completed';
      return true;
    });
  }, [tasks, taskFilter, currentUser?.id]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const ok = await createTask({
      title: taskTitle.trim(),
      description: taskDescription.trim(),
      scope: groupTasksAllowed ? taskScope : 'individual',
      priority: taskPriority,
      dueAt: taskDueAt || undefined,
      goalId: taskGoalId || undefined,
      assignedToUserId: isStaff && taskAssigneeId ? taskAssigneeId : undefined,
      structureId: taskScope === 'group' && taskStructureId ? taskStructureId : undefined,
      requiresApproval: isStaff ? taskRequiresApproval : defaultRequireApproval,
      coinReward: isStaff ? Math.max(0, Number(taskCoinReward) || 0) : undefined,
    });
    if (ok) {
      setTaskTitle('');
      setTaskDescription('');
      setTaskDueAt('');
      setTaskFormOpen(false);
    }
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    const ok = await createGoal({
      title: goalTitle.trim(),
      description: goalDesc.trim(),
      scope: isStaff ? goalScope : 'personal',
      structureId: goalScope === 'group' && goalStructureId ? goalStructureId : undefined,
      targetValue: Math.max(1, Number(goalTarget) || 1),
      unit: goalUnit,
      dueAt: goalDueAt || undefined,
    });
    if (ok) {
      setGoalTitle('');
      setGoalDesc('');
      setGoalDueAt('');
      setGoalFormOpen(false);
    }
  };

  const priorityLabel = (p: TaskPriority) => {
    if (p === 'low') return ext.tasksGoals.priorityLow;
    if (p === 'high') return ext.tasksGoals.priorityHigh;
    if (p === 'urgent') return ext.tasksGoals.priorityUrgent;
    return ext.tasksGoals.priorityMedium;
  };

  const priorityTextClass = (p: TaskPriority) => {
    if (p === 'urgent') return 'text-rose-700 dark:text-rose-400';
    if (p === 'high') return 'text-[#8B6D1B] dark:text-[#D4AF37]';
    return 'text-slate-600 dark:text-[#A3A3A3]';
  };

  const goalUnitLabel = (u: GoalRecord['unit']) => {
    if (u === 'tasks') return ext.tasksGoals.unitTasks;
    if (u === 'sessions') return ext.tasksGoals.unitSessions;
    return ext.tasksGoals.unitMinutes;
  };

  const taskFiltersList: Array<{ id: TaskFilter; label: string }> = [
    { id: 'all', label: ext.tasksGoals.filterAll },
    { id: 'mine', label: ext.tasksGoals.filterMine },
    { id: 'group', label: ext.tasksGoals.filterGroup },
    { id: 'overdue', label: ext.tasksGoals.filterOverdue },
    { id: 'pending_approval', label: ext.tasksGoals.filterPendingApproval },
    { id: 'completed', label: ext.tasksGoals.filterCompleted },
  ];

  return (
    <div className={embedded ? 'space-y-5' : 'mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8'}>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        {!embedded ? (
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF] sm:text-3xl">
              {ext.tasksGoals.heading}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-[#A3A3A3]">
              {ext.tasksGoals.subheading}
            </p>
          </div>
        ) : (
          <div />
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="luxury-card inline-flex rounded-xl p-1">
            <button
              type="button"
              onClick={() => setActiveTab('tasks')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'tasks'
                  ? 'btn-gold-luxury'
                  : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ext.tasksGoals.tabTasks}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('goals')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'goals'
                  ? 'btn-gold-luxury'
                  : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
              }`}
            >
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ext.tasksGoals.tabGoals}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              activeTab === 'tasks'
                ? setTaskFormOpen((v) => !v)
                : setGoalFormOpen((v) => !v)
            }
            className="btn-gold-luxury inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {activeTab === 'tasks' ? ext.tasksGoals.newTaskBtn : ext.tasksGoals.newGoalBtn}
            </span>
          </button>
        </div>
      </div>

      {activeTab === 'tasks' && (
        <div className="mt-6 space-y-5">
          {!groupTasksAllowed && (
            <div className="luxury-card rounded-xl px-4 py-2.5 text-xs text-slate-600 dark:text-[#A3A3A3]">
              {ext.tasksGoals.groupTasksDisabledNote}
            </div>
          )}

          {taskFormOpen && (
            <form
              onSubmit={handleCreateTask}
              className="luxury-card space-y-4 rounded-2xl p-5"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.taskTitleLabel}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder={ext.tasksGoals.taskTitlePlaceholder}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.priorityLabel}
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="low">{ext.tasksGoals.priorityLow}</option>
                    <option value="medium">{ext.tasksGoals.priorityMedium}</option>
                    <option value="high">{ext.tasksGoals.priorityHigh}</option>
                    <option value="urgent">{ext.tasksGoals.priorityUrgent}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                  {ext.tasksGoals.taskDescLabel}
                </label>
                <input
                  type="text"
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                  placeholder={ext.tasksGoals.taskDescPlaceholder}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.scopeLabel}
                  </label>
                  <select
                    value={taskScope}
                    disabled={!groupTasksAllowed}
                    onChange={(e) => setTaskScope(e.target.value as TaskScope)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="individual">{ext.tasksGoals.scopeIndividual}</option>
                    {groupTasksAllowed && (
                      <option value="group">{ext.tasksGoals.scopeGroup}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.dueAtLabel}
                  </label>
                  <input
                    type="date"
                    value={taskDueAt}
                    onChange={(e) => setTaskDueAt(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.linkGoalLabel}
                  </label>
                  <select
                    value={taskGoalId}
                    onChange={(e) => setTaskGoalId(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="">{ext.tasksGoals.noGoalOption}</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isStaff && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                      {ext.tasksGoals.assigneeLabel}
                    </label>
                    <select
                      value={taskAssigneeId}
                      onChange={(e) => setTaskAssigneeId(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    >
                      <option value="">{currentUser?.displayName}</option>
                      {roster.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.displayName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                      {ext.tasksGoals.structureLabel}
                    </label>
                    <select
                      value={taskStructureId}
                      onChange={(e) => setTaskStructureId(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    >
                      <option value="">{ext.teacher.generalCohort}</option>
                      {structures.map((u) => (
                        <option key={u.id} value={u.id}>
                          {localizeStructureName(u, locale)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                      {ext.tasksGoals.coinRewardLabel}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={taskCoinReward}
                      onChange={(e) => setTaskCoinReward(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                    />
                  </div>
                </div>
              )}

              {isStaff && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#A3A3A3]">
                  <input
                    type="checkbox"
                    checked={taskRequiresApproval}
                    onChange={(e) => setTaskRequiresApproval(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#D4AF37]"
                  />
                  <span>{ext.tasksGoals.requireApprovalToggle}</span>
                </label>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTaskFormOpen(false)}
                  className="min-h-[40px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#FFFFFF] dark:hover:bg-white/[0.06]"
                >
                  {ext.teacher.cancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-gold-luxury min-h-[40px] rounded-xl px-5 text-xs disabled:opacity-60"
                >
                  {ext.tasksGoals.createTaskSubmit}
                </button>
              </div>
            </form>
          )}

          {/* Filter Strip */}
          <div className="luxury-card flex flex-wrap items-center gap-1.5 rounded-xl p-1">
            {taskFiltersList.map((f) => {
              const active = taskFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTaskFilter(f.id)}
                  className={`min-h-[34px] whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'btn-gold-luxury'
                      : 'text-slate-600 hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:text-[#FFFFFF]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Tasks List */}
          {filteredTasks.length === 0 ? (
            <div className="luxury-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-[#A3A3A3]">
                {ext.tasksGoals.emptyTasks}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTasks.map((task) => {
                const overdue = isOverdue(task.dueAt, task.status);
                const linkedUnit = task.structureId
                  ? structures.find((u) => u.id === task.structureId)
                  : undefined;
                const canDelete = isStaff || task.createdById === currentUser?.id;
                const canMutateProgress =
                  isStaff ||
                  task.assignedToUserId === currentUser?.id ||
                  task.createdById === currentUser?.id ||
                  task.scope === 'group';

                return (
                  <article
                    key={task.id}
                    className={`luxury-card rounded-2xl p-5 ${
                      overdue ? '!border-rose-400/60 dark:!border-rose-700/70' : ''
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-[#A3A3A3]">
                          <span className="font-semibold text-slate-800 dark:text-[#FFFFFF]">
                            {localizeStatus(task.status, locale)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${priorityTextClass(task.priority)}`}>
                            {priorityLabel(task.priority)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {task.scope === 'group'
                              ? ext.tasksGoals.scopeGroup
                              : ext.tasksGoals.scopeIndividual}
                          </span>
                          {linkedUnit && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{localizeStructureName(linkedUnit, locale)}</span>
                            </>
                          )}
                          {task.assignedToUserName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{task.assignedToUserName}</span>
                            </>
                          )}
                          {task.dueAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  overdue ? 'font-semibold text-rose-700 dark:text-rose-400' : ''
                                }
                              >
                                {formatLocaleDate(task.dueAt, locale)}
                                {overdue ? ` (${ext.tasksGoals.overdueBadge})` : ''}
                              </span>
                            </>
                          )}
                        </div>

                        <h2 className="font-display mt-1.5 text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                          {task.title}
                        </h2>
                        {task.description && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
                            {task.description}
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
                          <div className="flex min-w-[180px] flex-1 items-center gap-2.5">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#F7F6F2] dark:bg-white/[0.08]">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  task.status === 'completed'
                                    ? 'bg-gradient-to-r from-[#F5C518] to-[#FFE26A]'
                                    : overdue
                                    ? 'bg-rose-600'
                                    : 'bg-gradient-to-r from-[#C49014] to-[#F5C518]'
                                }`}
                                style={{ width: `${Math.min(100, task.progressPct)}%` }}
                              />
                            </div>
                            <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-[#FFFFFF]">
                              {task.progressPct}%
                            </span>
                          </div>

                          <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-[#A3A3A3]">
                            {ext.tasksGoals.linkedMinutesLabel}: {task.linkedFocusMinutes}
                            {ext.dashboard.minuteShort}
                          </span>
                          {task.coinReward > 0 && (
                            <span className="font-mono text-xs font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                              +{task.coinReward} {ext.focus.coinsLabel}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {task.status !== 'completed' && task.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPreselectedTaskForFocus({
                                taskId: task.id,
                                goalId: task.goalId,
                              });
                              onNavigate('focus');
                            }}
                            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#F5C518]/35 bg-[#F5C518]/10 px-3 py-1.5 text-xs font-semibold text-[#8B6D1B] hover:bg-[#F5C518]/15 dark:text-[#FFE26A]"
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{ext.tasksGoals.focusOnTaskBtn}</span>
                          </button>
                        )}

                        {canMutateProgress &&
                          task.status !== 'completed' &&
                          task.status !== 'pending_approval' &&
                          task.status !== 'cancelled' && (
                            <>
                              {[25, 50, 75].map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void updateTask(task.id, {
                                      progressPct: pct,
                                      status: 'in_progress',
                                    })
                                  }
                                  className="min-h-[36px] rounded-lg border border-[#E2DED5] px-2.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06]"
                                >
                                  {pct}%
                                </button>
                              ))}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void updateTask(task.id, {
                                    status: task.requiresApproval ? 'pending_approval' : 'completed',
                                    progressPct: 100,
                                  })
                                }
                                className="btn-gold-luxury inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs disabled:opacity-60"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  {task.requiresApproval && !isStaff
                                    ? ext.tasksGoals.submitCompleteBtn
                                    : ext.tasksGoals.markDoneBtn}
                                </span>
                              </button>
                            </>
                          )}

                        {isStaff && task.status === 'pending_approval' && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void approveTask(task.id, 'approve')}
                              className="btn-gold-luxury inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{ext.tasksGoals.approveBtn}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void approveTask(task.id, 'reject')}
                              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{ext.tasksGoals.returnBtn}</span>
                            </button>
                          </>
                        )}

                        {canDelete && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deleteTask(task.id)}
                            aria-label={ext.tasksGoals.deleteBtn}
                            className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-[#E2DED5] px-2.5 text-slate-500 hover:border-rose-300 hover:text-rose-700 dark:border-white/[0.1] dark:text-[#A3A3A3] dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'goals' && (
        <div className="mt-6 space-y-5">
          {goalFormOpen && (
            <form
              onSubmit={handleCreateGoal}
              className="luxury-card space-y-4 rounded-2xl p-5"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.goalTitleLabel}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder={ext.tasksGoals.goalTitlePlaceholder}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.taskDescLabel}
                  </label>
                  <input
                    type="text"
                    value={goalDesc}
                    onChange={(e) => setGoalDesc(e.target.value)}
                    placeholder={ext.tasksGoals.taskDescPlaceholder}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.scopeLabel}
                  </label>
                  <select
                    value={goalScope}
                    disabled={!isStaff}
                    onChange={(e) => setGoalScope(e.target.value as GoalRecord['scope'])}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="personal">{ext.tasksGoals.goalScopePersonal}</option>
                    {isStaff && (
                      <>
                        <option value="group">{ext.tasksGoals.goalScopeGroup}</option>
                        <option value="organization">{ext.tasksGoals.goalScopeOrg}</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.goalTargetLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.goalUnitLabel}
                  </label>
                  <select
                    value={goalUnit}
                    onChange={(e) => setGoalUnit(e.target.value as GoalRecord['unit'])}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="minutes">{ext.tasksGoals.unitMinutes}</option>
                    <option value="tasks">{ext.tasksGoals.unitTasks}</option>
                    <option value="sessions">{ext.tasksGoals.unitSessions}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.dueAtLabel}
                  </label>
                  <input
                    type="date"
                    value={goalDueAt}
                    onChange={(e) => setGoalDueAt(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 font-mono text-xs text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  />
                </div>
              </div>

              {isStaff && goalScope === 'group' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#FFFFFF]">
                    {ext.tasksGoals.structureLabel}
                  </label>
                  <select
                    value={goalStructureId}
                    onChange={(e) => setGoalStructureId(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E2DED5] bg-[#F7F6F2] px-3 text-sm text-slate-950 outline-none focus:border-[#D4AF37] dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]"
                  >
                    <option value="">{ext.teacher.generalCohort}</option>
                    {structures.map((u) => (
                      <option key={u.id} value={u.id}>
                        {localizeStructureName(u, locale)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setGoalFormOpen(false)}
                  className="min-h-[40px] rounded-xl border border-[#E2DED5] px-4 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#FFFFFF] dark:hover:bg-white/[0.06]"
                >
                  {ext.teacher.cancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-gold-luxury min-h-[40px] rounded-xl px-5 text-xs disabled:opacity-60"
                >
                  {ext.tasksGoals.createGoalSubmit}
                </button>
              </div>
            </form>
          )}

          {goals.length === 0 ? (
            <div className="luxury-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-[#A3A3A3]">
                {ext.tasksGoals.emptyGoals}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {goals.map((goal) => {
                const pct =
                  goal.targetValue > 0
                    ? Math.min(100, Math.round((goal.currentValue / goal.targetValue) * 100))
                    : 0;
                const scopeLabel =
                  goal.scope === 'group'
                    ? ext.tasksGoals.goalScopeGroup
                    : goal.scope === 'organization'
                    ? ext.tasksGoals.goalScopeOrg
                    : ext.tasksGoals.goalScopePersonal;
                const canModify =
                  isStaff ||
                  goal.ownerUserId === currentUser?.id ||
                  goal.createdById === currentUser?.id;

                return (
                  <article
                    key={goal.id}
                    className="luxury-card flex flex-col justify-between rounded-2xl p-5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#A3A3A3]">
                        <span className="font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                          {scopeLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{localizeStatus(goal.status, locale)}</span>
                        {goal.dueAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatLocaleDate(goal.dueAt, locale)}</span>
                          </>
                        )}
                      </div>
                      <h2 className="font-display mt-1.5 text-base font-bold text-slate-950 dark:text-[#FFFFFF]">
                        {goal.title}
                      </h2>
                      {goal.description && (
                        <p className="mt-1 text-xs text-slate-600 dark:text-[#A3A3A3]">
                          {goal.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 space-y-3">
                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500 dark:text-[#A3A3A3]">
                            {goalUnitLabel(goal.unit)}
                          </span>
                          <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-[#FFFFFF]">
                            {goal.currentValue} / {goal.targetValue} ({pct}%)
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#F7F6F2] dark:bg-white/[0.08]">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              goal.status === 'completed'
                                ? 'bg-gradient-to-r from-[#F5C518] to-[#FFE26A]'
                                : 'bg-gradient-to-r from-[#C49014] to-[#F5C518]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {canModify && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2DED5] pt-3 dark:border-white/[0.08]">
                          <div className="flex items-center gap-2">
                            {goal.status !== 'completed' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void updateGoal(goal.id, {
                                    currentValue: goal.targetValue,
                                    status: 'completed',
                                  })
                                }
                                className="btn-gold-luxury inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-xs"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{ext.tasksGoals.markDoneBtn}</span>
                              </button>
                            )}
                            {goal.status !== 'archived' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void updateGoal(goal.id, { status: 'archived' })}
                                className="min-h-[36px] rounded-xl border border-[#E2DED5] px-3 text-xs font-semibold text-slate-700 hover:bg-[#F7F6F2] dark:border-white/[0.1] dark:text-[#A3A3A3] dark:hover:bg-white/[0.06]"
                              >
                                {ext.admin.storeMgr.archiveBtn}
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deleteGoal(goal.id)}
                            aria-label={ext.tasksGoals.deleteBtn}
                            className="inline-flex min-h-[36px] items-center justify-center rounded-xl border border-[#E2DED5] px-2.5 text-slate-500 hover:border-rose-300 hover:text-rose-700 dark:border-white/[0.1] dark:text-[#A3A3A3] dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
