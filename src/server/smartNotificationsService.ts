import crypto from 'node:crypto';
import { getEmailServiceStatus, type EmailDeliveryResult } from './emailService.ts';
import { ApiHttpError } from './focusBackend.ts';
import { ensureCompetitiveGoalCollections } from './competitiveGoalBackend.ts';
import type { PersistentStateStore } from './persistentStore.ts';
import type {
  FocusDatabaseSchema,
  NotificationPreferenceRecord,
  SendManagerNoticeInput,
  SmartNotificationCategory,
  SmartNotificationEventType,
  SmartNotificationRecord,
  SmartNotificationSeverity,
  SmartNotificationsPayload,
  UpdateNotificationPreferencesInput,
  UserAccountRecord,
} from './types.ts';

export const SMART_NOTIFICATION_CATALOG: ReadonlyArray<{
  eventType: SmartNotificationEventType;
  category: SmartNotificationCategory;
  essential: boolean;
}> = [
  { eventType: 'employee_goal_assigned', category: 'employee', essential: true },
  { eventType: 'employee_goal_deadline_approaching', category: 'employee', essential: false },
  { eventType: 'employee_goal_overdue', category: 'employee', essential: true },
  { eventType: 'employee_goal_approved', category: 'employee', essential: true },
  { eventType: 'employee_goal_returned', category: 'employee', essential: true },
  { eventType: 'employee_coins_awarded', category: 'employee', essential: false },
  { eventType: 'employee_manager_notice', category: 'employee', essential: true },
  { eventType: 'manager_goal_submitted', category: 'manager', essential: true },
  { eventType: 'manager_goal_deadline_approaching', category: 'manager', essential: false },
  { eventType: 'manager_goal_overdue', category: 'manager', essential: true },
  { eventType: 'manager_approval_required', category: 'manager', essential: true },
  { eventType: 'manager_team_performance_change', category: 'manager', essential: false },
  { eventType: 'manager_operational_issue', category: 'manager', essential: true },
  { eventType: 'owner_performance_change', category: 'owner', essential: false },
  { eventType: 'owner_team_falling_behind', category: 'owner', essential: true },
  { eventType: 'owner_monthly_target_risk', category: 'owner', essential: true },
  { eventType: 'owner_roi_report_available', category: 'owner', essential: false },
];

const ESSENTIAL_SET = new Set<SmartNotificationEventType>(
  SMART_NOTIFICATION_CATALOG.filter((c) => c.essential).map((c) => c.eventType)
);

const MANAGER_ROLES = new Set([
  'work:owner',
  'work:admin',
  'work:branch_admin',
  'work:manager',
  'school:admin',
  'school:branch_admin',
  'school:teacher',
]);

const OWNER_ROLES = new Set(['work:owner', 'work:admin', 'school:admin']);

const TIME_HHMM_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function ensureSmartNotificationCollections(db: FocusDatabaseSchema): void {
  ensureCompetitiveGoalCollections(db);
  if (!Array.isArray(db.smartNotifications)) db.smartNotifications = [];
  if (!Array.isArray(db.notificationPreferences)) db.notificationPreferences = [];
  if (!Array.isArray(db.performanceTargets)) db.performanceTargets = [];
}

function isWithinQuietHours(nowMs: number, start: string | null, end: string | null): boolean {
  if (!start || !end || !TIME_HHMM_RE.test(start) || !TIME_HHMM_RE.test(end)) return false;
  const d = new Date(nowMs);
  const curMin = d.getUTCHours() * 60 + d.getUTCMinutes();
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const sMin = sh * 60 + sm;
  const eMin = eh * 60 + em;
  if (sMin === eMin) return false;
  if (sMin < eMin) return curMin >= sMin && curMin < eMin;
  return curMin >= sMin || curMin < eMin; // overnight window
}

export class SmartNotificationsService {
  private readonly store: PersistentStateStore<FocusDatabaseSchema>;
  private readonly clock: () => number;
  private readonly emailSender?: (params: {
    to: string;
    subject: string;
    text: string;
  }) => Promise<EmailDeliveryResult>;

  constructor(
    store: PersistentStateStore<FocusDatabaseSchema>,
    options?: {
      clock?: () => number;
      emailSender?: (params: {
        to: string;
        subject: string;
        text: string;
      }) => Promise<EmailDeliveryResult>;
    }
  ) {
    this.store = store;
    this.clock = options?.clock ?? (() => Date.now());
    this.emailSender = options?.emailSender;
  }

  private requireTenantActor(db: FocusDatabaseSchema, actorId: string): UserAccountRecord {
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor || actor.status === 'suspended') {
      throw new ApiHttpError(401, 'UNAUTHORIZED', 'Active authenticated account required.');
    }
    if (actor.role === 'platform:platform_admin') {
      throw new ApiHttpError(
        403,
        'PLATFORM_PRIVACY_BOUNDARY_DENIED',
        'Root Platform Owner is separated from customer operational notifications.'
      );
    }
    return actor;
  }

  private getOrDefaultPreferences(
    db: FocusDatabaseSchema,
    user: UserAccountRecord
  ): NotificationPreferenceRecord {
    const existing = (db.notificationPreferences ?? []).find((p) => p.userId === user.id);
    if (existing) return existing;
    return {
      userId: user.id,
      organizationId: user.organizationId,
      inAppEnabled: true,
      emailEnabled: false,
      pushEnabled: false,
      quietHoursStart: null,
      quietHoursEnd: null,
      disabledEventTypes: [],
      updatedAt: new Date(this.clock()).toISOString(),
    };
  }

  private getManagedStructureIds(db: FocusDatabaseSchema, actor: UserAccountRecord): Set<string> | null {
    if (OWNER_ROLES.has(actor.role)) return null;
    const ids = new Set<string>();
    if (actor.structureId) ids.add(actor.structureId);
    for (const s of db.structures) {
      if (s.organizationId === actor.organizationId && s.leadUserId === actor.id) {
        ids.add(s.id);
      }
    }
    return ids;
  }

  private enqueueDeduped(
    db: FocusDatabaseSchema,
    recipient: UserAccountRecord,
    params: {
      eventType: SmartNotificationEventType;
      category: SmartNotificationCategory;
      severity: SmartNotificationSeverity;
      title: string;
      message: string;
      dedupKey: string;
      actionRoute?: string;
      entityType?: string;
      entityId?: string;
      senderId?: string;
      senderName?: string;
    },
    nowMs: number
  ): SmartNotificationRecord | null {
    ensureSmartNotificationCollections(db);
    // Strict tenant check
    const alreadyExists = db.smartNotifications!.some(
      (n) =>
        n.organizationId === recipient.organizationId &&
        n.userId === recipient.id &&
        n.dedupKey === params.dedupKey
    );
    if (alreadyExists) return null;

    const prefs = this.getOrDefaultPreferences(db, recipient);
    const essential = ESSENTIAL_SET.has(params.eventType);
    if (!essential && prefs.disabledEventTypes.includes(params.eventType)) {
      return null; // User opted out of this non-essential alert
    }

    const quiet = !essential && isWithinQuietHours(nowMs, prefs.quietHoursStart, prefs.quietHoursEnd);
    const emailConfigured = Boolean(this.emailSender) || getEmailServiceStatus().configured;

    const channelEmailStatus: SmartNotificationRecord['channelEmailStatus'] = !prefs.emailEnabled
      ? 'disabled'
      : quiet
      ? 'suppressed_quiet_hours'
      : emailConfigured
      ? 'pending'
      : 'skipped_unconfigured';

    const channelPushStatus: SmartNotificationRecord['channelPushStatus'] = !prefs.pushEnabled
      ? 'disabled'
      : quiet
      ? 'suppressed_quiet_hours'
      : 'ready_client';

    const record: SmartNotificationRecord = {
      id: `sntf-${crypto.randomUUID()}`,
      organizationId: recipient.organizationId,
      userId: recipient.id,
      recipientRole: recipient.role,
      eventType: params.eventType,
      category: params.category,
      severity: params.severity,
      title: params.title,
      message: params.message,
      actionRoute: params.actionRoute,
      entityType: params.entityType,
      entityId: params.entityId,
      essential,
      dedupKey: params.dedupKey,
      channelInApp: essential || prefs.inAppEnabled,
      channelEmailStatus,
      channelPushStatus,
      senderId: params.senderId,
      senderName: params.senderName,
      isRead: false,
      createdAt: new Date(nowMs).toISOString(),
    };

    db.smartNotifications!.unshift(record);
    return record;
  }

  private async dispatchPendingEmails(created: SmartNotificationRecord[]): Promise<void> {
    if (!this.emailSender) return;
    const pending = created.filter((n) => n.channelEmailStatus === 'pending');
    if (pending.length === 0) return;

    const dbSnapshot = this.store.read();
    for (const notif of pending) {
      const user = dbSnapshot.users.find((u) => u.id === notif.userId);
      if (!user?.email) continue;
      let nextStatus: SmartNotificationRecord['channelEmailStatus'] = 'failed';
      try {
        const res = await this.emailSender({
          to: user.email,
          subject: notif.title,
          text: notif.message,
        });
        nextStatus = res.delivered ? 'sent' : 'skipped_unconfigured';
      } catch {
        nextStatus = 'failed';
      }
      await this.store.update((draft) => {
        const target = (draft.smartNotifications ?? []).find((x) => x.id === notif.id);
        if (target) target.channelEmailStatus = nextStatus;
      });
    }
  }

  /**
   * Scans real DB state (goals, assignments, deadlines, pending reviews, team deltas, targets)
   * and generates role-scoped, deduplicated Smart Notifications for the requesting actor.
   */
  async syncForActor(actorId: string): Promise<{ generatedCount: number }> {
    const nowMs = this.clock();
    const todayKey = new Date(nowMs).toISOString().slice(0, 10);
    const monthKey = todayKey.slice(0, 7);
    const approchingWindowMs = 24 * 3600 * 1000;

    const created: SmartNotificationRecord[] = [];

    await this.store.update((db) => {
      ensureSmartNotificationCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const orgId = actor.organizationId;

      const goalsById = new Map(
        (db.competitiveGoals ?? [])
          .filter((g) => g.organizationId === orgId)
          .map((g) => [g.id, g])
      );

      const orgAssignments = (db.competitiveGoalAssignments ?? []).filter(
        (a) => a.organizationId === orgId
      );

      // ---- 1. Employee personal notifications (strictly own assignments only!) ----
      const myAssignments = orgAssignments.filter((a) => a.userId === actor.id);
      for (const a of myAssignments) {
        const goal = goalsById.get(a.goalId);
        if (!goal) continue;
        const deadlineMs = Date.parse(goal.deadlineAt);

        const push = (
          n: Parameters<SmartNotificationsService['enqueueDeduped']>[2]
        ) => {
          const rec = this.enqueueDeduped(db, actor, n, nowMs);
          if (rec) created.push(rec);
        };

        if (a.status === 'assigned') {
          push({
            eventType: 'employee_goal_assigned',
            category: 'employee',
            severity: 'info',
            title: `New goal assigned: ${goal.title}`,
            message: `Deadline: ${goal.deadlineAt.slice(0, 10)} UTC. Click Start Goal when you begin.`,
            dedupKey: `emp_assigned:${a.id}`,
            actionRoute: '/goals',
            entityType: 'goal_assignment',
            entityId: a.id,
          });
        }

        if (
          (a.status === 'assigned' ||
            a.status === 'in_progress' ||
            a.status === 'paused' ||
            a.status === 'corrections_requested') &&
          Number.isFinite(deadlineMs)
        ) {
          const remainingMs = deadlineMs - nowMs;
          if (remainingMs > 0 && remainingMs <= approchingWindowMs) {
            push({
              eventType: 'employee_goal_deadline_approaching',
              category: 'employee',
              severity: 'warning',
              title: `Deadline approaching: ${goal.title}`,
              message: `Less than 24 hours remain before ${goal.deadlineAt.slice(0, 16).replace('T', ' ')} UTC.`,
              dedupKey: `emp_due_soon:${a.id}:${todayKey}`,
              actionRoute: '/goals',
              entityType: 'goal_assignment',
              entityId: a.id,
            });
          } else if (remainingMs < 0) {
            push({
              eventType: 'employee_goal_overdue',
              category: 'employee',
              severity: 'critical',
              title: `Goal overdue: ${goal.title}`,
              message: `The deadline (${goal.deadlineAt.slice(0, 10)} UTC) has passed. Please submit your update.`,
              dedupKey: `emp_overdue:${a.id}:${todayKey}`,
              actionRoute: '/goals',
              entityType: 'goal_assignment',
              entityId: a.id,
            });
          }
        }

        if (a.status === 'approved') {
          push({
            eventType: 'employee_goal_approved',
            category: 'employee',
            severity: 'success',
            title: `Goal approved: ${goal.title}`,
            message: `Your submission was approved with quality score ${a.qualityScore ?? 0}/100.`,
            dedupKey: `emp_approved:${a.id}`,
            actionRoute: '/goals',
            entityType: 'goal_assignment',
            entityId: a.id,
          });
          if (a.coinsAwarded > 0) {
            push({
              eventType: 'employee_coins_awarded',
              category: 'employee',
              severity: 'success',
              title: `+${a.coinsAwarded} FocusCoins awarded`,
              message: `Earned for approved goal "${goal.title}".`,
              dedupKey: `emp_coins:${a.id}:${a.coinsAwarded}`,
              actionRoute: '/goals',
              entityType: 'goal_assignment',
              entityId: a.id,
            });
          }
        }

        if (a.status === 'rejected' || a.status === 'corrections_requested') {
          push({
            eventType: 'employee_goal_returned',
            category: 'employee',
            severity: 'warning',
            title:
              a.status === 'rejected'
                ? `Goal rejected: ${goal.title}`
                : `Corrections requested: ${goal.title}`,
            message: a.reviewerNotes || 'Review manager feedback and update your submission.',
            dedupKey: `emp_returned:${a.id}:${a.status}:${a.submissionCount}`,
            actionRoute: '/goals',
            entityType: 'goal_assignment',
            entityId: a.id,
          });
        }
      }

      // ---- 2. Manager notifications (strictly scoped to managed teams/org!) ----
      if (MANAGER_ROLES.has(actor.role)) {
        const managedStructures = this.getManagedStructureIds(db, actor);
        const scopedAssignments = orgAssignments.filter(
          (a) => !managedStructures || (a.structureId && managedStructures.has(a.structureId))
        );

        const pushMgr = (n: Parameters<SmartNotificationsService['enqueueDeduped']>[2]) => {
          const rec = this.enqueueDeduped(db, actor, n, nowMs);
          if (rec) created.push(rec);
        };

        let overdueCountByTeam = new Map<string, number>();

        for (const a of scopedAssignments) {
          const goal = goalsById.get(a.goalId);
          if (!goal) continue;
          const deadlineMs = Date.parse(goal.deadlineAt);

          if (a.status === 'pending_review') {
            pushMgr({
              eventType: 'manager_goal_submitted',
              category: 'manager',
              severity: 'info',
              title: `Goal submitted for review: ${goal.title}`,
              message: `${a.userName} submitted attempt #${a.submissionCount}.`,
              dedupKey: `mgr_submitted:${a.id}:${a.submissionCount}`,
              actionRoute: '/goals',
              entityType: 'goal_assignment',
              entityId: a.id,
            });
            pushMgr({
              eventType: 'manager_approval_required',
              category: 'manager',
              severity: 'warning',
              title: `Approval required: ${goal.title}`,
              message: `Pending quality review for ${a.userName}.`,
              dedupKey: `mgr_approval_req:${a.id}:${a.submissionCount}`,
              actionRoute: '/goals',
              entityType: 'goal_assignment',
              entityId: a.id,
            });
          }

          if (
            (a.status === 'assigned' ||
              a.status === 'in_progress' ||
              a.status === 'paused' ||
              a.status === 'corrections_requested') &&
            Number.isFinite(deadlineMs)
          ) {
            const remaining = deadlineMs - nowMs;
            if (remaining > 0 && remaining <= approchingWindowMs) {
              pushMgr({
                eventType: 'manager_goal_deadline_approaching',
                category: 'manager',
                severity: 'warning',
                title: `Team deadline approaching: ${goal.title}`,
                message: `${a.userName} has less than 24h left to submit.`,
                dedupKey: `mgr_due_soon:${a.id}:${todayKey}`,
                actionRoute: '/goals',
                entityType: 'goal_assignment',
                entityId: a.id,
              });
            } else if (remaining < 0) {
              const key = a.structureId ?? '__ORG__';
              overdueCountByTeam.set(key, (overdueCountByTeam.get(key) ?? 0) + 1);
              pushMgr({
                eventType: 'manager_goal_overdue',
                category: 'manager',
                severity: 'critical',
                title: `Overdue goal: ${goal.title}`,
                message: `${a.userName}'s assignment passed its deadline (${goal.deadlineAt.slice(0, 10)} UTC).`,
                dedupKey: `mgr_overdue:${a.id}:${todayKey}`,
                actionRoute: '/goals',
                entityType: 'goal_assignment',
                entityId: a.id,
              });
            }
          }
        }

        // Operational issue: team overdue cluster >= 3
        for (const [stId, count] of overdueCountByTeam.entries()) {
          if (count >= 3) {
            const stName =
              stId === '__ORG__'
                ? 'Organization'
                : db.structures.find((s) => s.id === stId)?.name ?? 'Team';
            pushMgr({
              eventType: 'manager_operational_issue',
              category: 'manager',
              severity: 'critical',
              title: `Operational alert: ${count} overdue goals in ${stName}`,
              message: `${stName} has ${count} overdue goal assignments requiring manager follow-up.`,
              dedupKey: `mgr_ops_cluster:${stId}:${todayKey}`,
              actionRoute: '/forecast',
              entityType: 'structure',
              entityId: stId,
            });
          }
        }

        // Significant team performance change vs previous month (>= 15pp shift with >= 2 goals in both)
        const nowD = new Date(nowMs);
        const curStart = Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth(), 1);
        const prevStart = Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() - 1, 1);

        const scopedTeams = db.structures.filter(
          (s) => s.organizationId === orgId && (!managedStructures || managedStructures.has(s.id))
        );
        for (const st of scopedTeams) {
          const teamA = scopedAssignments.filter((a) => a.structureId === st.id);
          const curA = teamA.filter((a) => Date.parse(a.assignedAt) >= curStart);
          const prevA = teamA.filter((a) => {
            const ms = Date.parse(a.assignedAt);
            return ms >= prevStart && ms < curStart;
          });
          if (curA.length >= 2 && prevA.length >= 2) {
            const curRate = (curA.filter((a) => a.status === 'approved').length / curA.length) * 100;
            const prevRate =
              (prevA.filter((a) => a.status === 'approved').length / prevA.length) * 100;
            const delta = Math.round(curRate - prevRate);
            if (Math.abs(delta) >= 15) {
              pushMgr({
                eventType: 'manager_team_performance_change',
                category: 'manager',
                severity: delta < 0 ? 'warning' : 'success',
                title: `Performance shift in ${st.name}: ${delta > 0 ? `+${delta}` : delta}%`,
                message: `Completion rate moved from ${Math.round(prevRate)}% to ${Math.round(curRate)}% this month.`,
                dedupKey: `mgr_team_shift:${st.id}:${monthKey}`,
                actionRoute: '/roi',
                entityType: 'structure',
                entityId: st.id,
              });
            }
          }
        }
      }

      // ---- 3. Business Owner notifications ----
      if (OWNER_ROLES.has(actor.role)) {
        const pushOwner = (n: Parameters<SmartNotificationsService['enqueueDeduped']>[2]) => {
          const rec = this.enqueueDeduped(db, actor, n, nowMs);
          if (rec) created.push(rec);
        };

        const nowD = new Date(nowMs);
        const curStart = Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth(), 1);
        const prevStart = Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() - 1, 1);

        const curOrgA = orgAssignments.filter((a) => Date.parse(a.assignedAt) >= curStart);
        const prevOrgA = orgAssignments.filter((a) => {
          const ms = Date.parse(a.assignedAt);
          return ms >= prevStart && ms < curStart;
        });

        if (curOrgA.length >= 2 && prevOrgA.length >= 2) {
          const curRate =
            (curOrgA.filter((a) => a.status === 'approved').length / curOrgA.length) * 100;
          const prevRate =
            (prevOrgA.filter((a) => a.status === 'approved').length / prevOrgA.length) * 100;
          const delta = Math.round(curRate - prevRate);
          if (Math.abs(delta) >= 15) {
            pushOwner({
              eventType: 'owner_performance_change',
              category: 'owner',
              severity: delta < 0 ? 'warning' : 'success',
              title: `Organization completion rate ${delta > 0 ? 'improved' : 'dropped'} ${Math.abs(delta)}%`,
              message: `Moved from ${Math.round(prevRate)}% last month to ${Math.round(curRate)}% this month.`,
              dedupKey: `owner_perf_shift:${monthKey}`,
              actionRoute: '/roi',
            });
          }
        }

        // Team falling behind
        for (const st of db.structures.filter((s) => s.organizationId === orgId)) {
          const tA = orgAssignments.filter((a) => a.structureId === st.id);
          const overdue = tA.filter((a) => {
            const g = goalsById.get(a.goalId);
            if (!g) return false;
            return (
              a.status !== 'approved' &&
              a.status !== 'rejected' &&
              Date.parse(g.deadlineAt) < nowMs
            );
          });
          if (tA.length >= 2 && overdue.length / tA.length >= 0.4) {
            pushOwner({
              eventType: 'owner_team_falling_behind',
              category: 'owner',
              severity: 'warning',
              title: `Team falling behind: ${st.name}`,
              message: `${overdue.length} of ${tA.length} goals in ${st.name} are overdue.`,
              dedupKey: `owner_team_behind:${st.id}:${todayKey}`,
              actionRoute: '/forecast',
              entityType: 'structure',
              entityId: st.id,
            });
          }
        }

        // Approaching / missing monthly target
        const target = (db.performanceTargets ?? []).find(
          (t) =>
            t.organizationId === orgId &&
            !t.structureId &&
            t.periodType === 'monthly' &&
            t.periodKey === monthKey
        );
        if (target && curOrgA.length > 0) {
          const curRate =
            (curOrgA.filter((a) => a.status === 'approved').length / curOrgA.length) * 100;
          if (curRate < target.targetCompletionRatePct * 0.75) {
            pushOwner({
              eventType: 'owner_monthly_target_risk',
              category: 'owner',
              severity: 'warning',
              title: `Monthly target at risk (${monthKey})`,
              message: `Current completion rate is ${Math.round(curRate)}% vs target ${target.targetCompletionRatePct}%.`,
              dedupKey: `owner_target_risk:${monthKey}:${todayKey}`,
              actionRoute: '/forecast',
            });
          }
        }

        // ROI report available
        const approvedCount = orgAssignments.filter((a) => a.status === 'approved').length;
        if (approvedCount >= 1) {
          pushOwner({
            eventType: 'owner_roi_report_available',
            category: 'owner',
            severity: 'info',
            title: `Business ROI report ready (${monthKey})`,
            message: `${approvedCount} approved goals are available for Business ROI analysis and export.`,
            dedupKey: `owner_roi_ready:${monthKey}`,
            actionRoute: '/roi',
          });
        }
      }
    });

    await this.dispatchPendingEmails(created);
    return { generatedCount: created.length };
  }

  getNotifications(actorId: string): SmartNotificationsPayload {
    const db = this.store.read();
    ensureSmartNotificationCollections(db);
    const actor = this.requireTenantActor(db, actorId);
    const isManager = MANAGER_ROLES.has(actor.role);
    const isOwner = OWNER_ROLES.has(actor.role);
    const managedStructures = this.getManagedStructureIds(db, actor);

    const mine = db
      .smartNotifications!.filter(
        (n) =>
          n.organizationId === actor.organizationId &&
          n.userId === actor.id &&
          n.channelInApp
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 150);

    const availableEventTypes = SMART_NOTIFICATION_CATALOG.filter((c) => {
      if (c.category === 'employee') return true;
      if (c.category === 'manager') return isManager;
      if (c.category === 'owner') return isOwner;
      return true;
    });

    const sendableTeams = isManager
      ? db.structures
          .filter(
            (s) =>
              s.organizationId === actor.organizationId &&
              (!managedStructures || managedStructures.has(s.id))
          )
          .map((s) => ({ id: s.id, name: s.name }))
      : [];

    const sendableEmployees = isManager
      ? db.users
          .filter(
            (u) =>
              u.organizationId === actor.organizationId &&
              u.status === 'active' &&
              u.role !== 'platform:platform_admin' &&
              (!managedStructures || (u.structureId && managedStructures.has(u.structureId)))
          )
          .map((u) => ({ id: u.id, displayName: u.displayName, structureId: u.structureId }))
      : [];

    return {
      userRole: actor.role,
      canSendTeamNotice: isManager,
      canViewOwnerAlerts: isOwner,
      emailProviderConfigured: Boolean(this.emailSender) || getEmailServiceStatus().configured,
      unreadCount: mine.filter((n) => !n.isRead).length,
      notifications: mine,
      preferences: this.getOrDefaultPreferences(db, actor),
      availableEventTypes,
      sendableTeams,
      sendableEmployees,
    };
  }

  async markRead(actorId: string, notificationId: string): Promise<SmartNotificationRecord> {
    return this.store.update((db) => {
      ensureSmartNotificationCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const notif = db.smartNotifications!.find(
        (n) =>
          n.id === notificationId &&
          n.organizationId === actor.organizationId &&
          n.userId === actor.id
      );
      if (!notif) {
        throw new ApiHttpError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
      }
      notif.isRead = true;
      notif.readAt = new Date(this.clock()).toISOString();
      return notif;
    });
  }

  async markAllRead(actorId: string): Promise<{ updatedCount: number }> {
    return this.store.update((db) => {
      ensureSmartNotificationCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const nowIso = new Date(this.clock()).toISOString();
      let updatedCount = 0;
      for (const n of db.smartNotifications!) {
        if (n.organizationId === actor.organizationId && n.userId === actor.id && !n.isRead) {
          n.isRead = true;
          n.readAt = nowIso;
          updatedCount += 1;
        }
      }
      return { updatedCount };
    });
  }

  async updatePreferences(
    actorId: string,
    input: UpdateNotificationPreferencesInput
  ): Promise<NotificationPreferenceRecord> {
    return this.store.update((db) => {
      ensureSmartNotificationCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      const cur = this.getOrDefaultPreferences(db, actor);

      const qStart =
        input.quietHoursStart === null
          ? null
          : typeof input.quietHoursStart === 'string' && TIME_HHMM_RE.test(input.quietHoursStart)
          ? input.quietHoursStart
          : cur.quietHoursStart;
      const qEnd =
        input.quietHoursEnd === null
          ? null
          : typeof input.quietHoursEnd === 'string' && TIME_HHMM_RE.test(input.quietHoursEnd)
          ? input.quietHoursEnd
          : cur.quietHoursEnd;

      // Never allow disabling essential alerts
      const validSet = new Set(SMART_NOTIFICATION_CATALOG.map((c) => c.eventType));
      const nextDisabled = Array.isArray(input.disabledEventTypes)
        ? [...new Set(input.disabledEventTypes)].filter(
            (ev) => validSet.has(ev) && !ESSENTIAL_SET.has(ev)
          )
        : cur.disabledEventTypes;

      const updated: NotificationPreferenceRecord = {
        userId: actor.id,
        organizationId: actor.organizationId,
        inAppEnabled: typeof input.inAppEnabled === 'boolean' ? input.inAppEnabled : cur.inAppEnabled,
        emailEnabled: typeof input.emailEnabled === 'boolean' ? input.emailEnabled : cur.emailEnabled,
        pushEnabled: typeof input.pushEnabled === 'boolean' ? input.pushEnabled : cur.pushEnabled,
        quietHoursStart: qStart,
        quietHoursEnd: qEnd,
        disabledEventTypes: nextDisabled,
        updatedAt: new Date(this.clock()).toISOString(),
      };

      const idx = db.notificationPreferences!.findIndex((p) => p.userId === actor.id);
      if (idx >= 0) db.notificationPreferences![idx] = updated;
      else db.notificationPreferences!.push(updated);

      return updated;
    });
  }

  async sendManagerNotice(
    actorId: string,
    input: SendManagerNoticeInput
  ): Promise<{ sentCount: number }> {
    const title = String(input.title ?? '').trim();
    const message = String(input.message ?? '').trim();
    if (title.length < 2 || message.length < 3) {
      throw new ApiHttpError(
        400,
        'INVALID_NOTICE',
        'Both a title and message are required to send a notification.'
      );
    }

    const nowMs = this.clock();
    const created: SmartNotificationRecord[] = [];
    const batchId = crypto.randomUUID().slice(0, 12);

    await this.store.update((db) => {
      ensureSmartNotificationCollections(db);
      const actor = this.requireTenantActor(db, actorId);
      if (!MANAGER_ROLES.has(actor.role)) {
        throw new ApiHttpError(
          403,
          'NOTICE_FORBIDDEN',
          'Only authorized managers and Business Owners can send team notifications.'
        );
      }

      const managedStructures = this.getManagedStructureIds(db, actor);
      let recipients: UserAccountRecord[] = [];

      if (input.structureId) {
        if (managedStructures && !managedStructures.has(input.structureId)) {
          throw new ApiHttpError(403, 'CROSS_TEAM_DENIED', 'You can only notify teams you manage.');
        }
        recipients = db.users.filter(
          (u) =>
            u.organizationId === actor.organizationId &&
            u.status === 'active' &&
            u.role !== 'platform:platform_admin' &&
            u.structureId === input.structureId
        );
      } else if (Array.isArray(input.recipientUserIds) && input.recipientUserIds.length > 0) {
        const allow = new Set(input.recipientUserIds);
        recipients = db.users.filter((u) => {
          if (!allow.has(u.id)) return false;
          if (u.organizationId !== actor.organizationId) return false;
          if (u.status !== 'active' || u.role === 'platform:platform_admin') return false;
          if (managedStructures && (!u.structureId || !managedStructures.has(u.structureId))) {
            return false;
          }
          return true;
        });
      } else {
        throw new ApiHttpError(
          400,
          'RECIPIENTS_REQUIRED',
          'Select a team or at least one employee recipient.'
        );
      }

      const severity: SmartNotificationSeverity =
        input.severity === 'critical' || input.severity === 'warning' ? input.severity : 'info';

      for (const r of recipients) {
        const rec = this.enqueueDeduped(
          db,
          r,
          {
            eventType: 'employee_manager_notice',
            category: 'employee',
            severity,
            title: title.slice(0, 140),
            message: message.slice(0, 1000),
            dedupKey: `mgr_notice:${batchId}:${r.id}`,
            actionRoute: '/goals',
            senderId: actor.id,
            senderName: actor.displayName,
          },
          nowMs
        );
        if (rec) created.push(rec);
      }

      db.auditLogs.push({
        id: `aud-sntf-${crypto.randomUUID()}`,
        organizationId: actor.organizationId,
        domain: actor.domain === 'school' ? 'school' : 'work',
        actorId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'SMART_NOTIFICATION_DISPATCHED',
        resourceType: 'smart_notification',
        targetId: batchId,
        summary: `Sent manager notice "${title.slice(0, 80)}" to ${created.length} recipient(s)`,
        createdAt: new Date(nowMs).toISOString(),
      });
    });

    await this.dispatchPendingEmails(created);
    return { sentCount: created.length };
  }
}
