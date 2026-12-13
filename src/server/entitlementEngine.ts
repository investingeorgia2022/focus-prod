import crypto from 'node:crypto';
import type {
  AdditionalSeatPurchaseRecord,
  AppRole,
  EntitlementComplianceStatus,
  EntitlementFeatureKey,
  EntitlementViolationRecord,
  FeatureEntitlementAuditBundle,
  FeatureEntitlementAuditOrgRow,
  FocusDatabaseSchema,
  OfficialPlanCode,
  OfficialPlanMatrixDefinition,
  OrganizationEntitlementSnapshot,
  OrganizationRecord,
  PlatformPlanConfigRecord,
  SubscriptionPlanTier,
  TemporaryEntitlementGrantRecord,
  TenantSubscriptionRecord,
  UserAccountRecord,
} from './types.ts';

export const ALL_ENTITLEMENT_FEATURES: readonly EntitlementFeatureKey[] = [
  'focus_coins_standard',
  'standard_rewards_catalog',
  'basic_weekly_analytics',
  'privacy_d308',
  'localization_en_he_rtl',
  'unlimited_teams_departments',
  'full_analytics_center',
  'csv_json_exports',
  'customized_rewards_catalog',
  'monthly_coin_budgets',
  'multi_branch_hierarchy',
  'enterprise_analytics',
  'enterprise_sla_config',
  'enterprise_department_budgets',
  'enterprise_approval_workflows',
  'enterprise_audit_logs',
  'enterprise_seat_expansion',
] as const;

export const OFFICIAL_PLAN_MATRIX: Record<OfficialPlanCode, OfficialPlanMatrixDefinition> = {
  starter: {
    tier: 'starter',
    name: 'FOCUS Starter',
    monthlyPriceUsd: 199,
    annualPriceUsd: 2149,
    includedSeats: 25,
    maxTeams: 5,
    allowsAdditionalSeats: false,
    perExtraSeatUsd: 0,
    active: true,
    features: [
      'focus_coins_standard',
      'standard_rewards_catalog',
      'basic_weekly_analytics',
      'privacy_d308',
      'localization_en_he_rtl',
    ],
    highlights: [
      'Up to 25 employee seats',
      'Up to 5 teams',
      'Basic weekly analytics summary',
      'Standard rewards catalog & FocusCoins',
      'Strict employee privacy & EN / HE RTL',
    ],
  },
  growth: {
    tier: 'growth',
    name: 'FOCUS Growth',
    monthlyPriceUsd: 449,
    annualPriceUsd: 4849,
    includedSeats: 100,
    maxTeams: null,
    allowsAdditionalSeats: false,
    perExtraSeatUsd: 0,
    active: true,
    features: [
      'focus_coins_standard',
      'standard_rewards_catalog',
      'basic_weekly_analytics',
      'privacy_d308',
      'localization_en_he_rtl',
      'unlimited_teams_departments',
      'full_analytics_center',
      'csv_json_exports',
      'customized_rewards_catalog',
      'monthly_coin_budgets',
    ],
    highlights: [
      'Up to 100 employee seats',
      'Unlimited teams & departments',
      'Full analytics center + CSV & JSON exports',
      'Customized rewards catalog & monthly coin budgets',
      'Strict employee privacy & EN / HE RTL',
    ],
  },
  enterprise: {
    tier: 'enterprise',
    name: 'FOCUS Enterprise',
    monthlyPriceUsd: 899,
    annualPriceUsd: 9709,
    includedSeats: 350,
    maxTeams: null,
    allowsAdditionalSeats: true,
    perExtraSeatUsd: 4,
    active: true,
    features: [
      'focus_coins_standard',
      'standard_rewards_catalog',
      'basic_weekly_analytics',
      'privacy_d308',
      'localization_en_he_rtl',
      'unlimited_teams_departments',
      'full_analytics_center',
      'csv_json_exports',
      'customized_rewards_catalog',
      'monthly_coin_budgets',
      'multi_branch_hierarchy',
      'enterprise_analytics',
      'enterprise_sla_config',
      'enterprise_department_budgets',
      'enterprise_approval_workflows',
      'enterprise_audit_logs',
      'enterprise_seat_expansion',
    ],
    highlights: [
      'Up to 350 included seats + authorized paid expansion',
      'Full multi-branch organizational hierarchy',
      'Enterprise analytics & customized SLA configuration',
      'Departmental budget controls & approval workflows',
      'Audit logs, change history & EN / HE RTL',
    ],
  },
};

export const PLAN_RANK: Record<OfficialPlanCode, number> = {
  starter: 1,
  growth: 2,
  enterprise: 3,
};

export const FEATURE_REQUIRED_PLAN: Record<EntitlementFeatureKey, OfficialPlanCode> = {
  focus_coins_standard: 'starter',
  standard_rewards_catalog: 'starter',
  basic_weekly_analytics: 'starter',
  privacy_d308: 'starter',
  localization_en_he_rtl: 'starter',
  unlimited_teams_departments: 'growth',
  full_analytics_center: 'growth',
  csv_json_exports: 'growth',
  customized_rewards_catalog: 'growth',
  monthly_coin_budgets: 'growth',
  multi_branch_hierarchy: 'enterprise',
  enterprise_analytics: 'enterprise',
  enterprise_sla_config: 'enterprise',
  enterprise_department_budgets: 'enterprise',
  enterprise_approval_workflows: 'enterprise',
  enterprise_audit_logs: 'enterprise',
  enterprise_seat_expansion: 'enterprise',
};

export const FEATURE_LABELS: Record<
  EntitlementFeatureKey,
  { en: string; he: string; ka: string }
> = {
  focus_coins_standard: {
    en: 'Standard FocusCoins',
    he: 'מטבעות פוקוס בסיסיים',
    ka: 'სტანდარტული FocusCoins',
  },
  standard_rewards_catalog: {
    en: 'Standard Rewards Catalog',
    he: 'קטלוג הטבות סטנדרטי',
    ka: 'სტანდარტული ჯილდოების კატალოგი',
  },
  basic_weekly_analytics: {
    en: 'Basic Weekly Analytics Summary',
    he: 'סיכום אנליטי שבועי בסיסי',
    ka: 'საბაზისო ყოველკვირეული ანალიტიკა',
  },
  privacy_d308: {
    en: 'Strict Aggregate-Only Employee Privacy',
    he: 'פרטיות עובדים מלאה (נתונים מצרפיים בלבד)',
    ka: 'თანამშრომელთა სრული კონფიდენციალურობა',
  },
  localization_en_he_rtl: {
    en: 'English & Hebrew RTL Localization',
    he: 'תמיכה מלאה בעברית RTL ואנגלית',
    ka: 'ინგლისური და ებრაული RTL ლოკალიზაცია',
  },
  unlimited_teams_departments: {
    en: 'Unlimited Teams & Departments',
    he: 'צוותים ומחלקות ללא הגבלה',
    ka: 'შეუზღუდავი გუნდები და დეპარტამენტები',
  },
  full_analytics_center: {
    en: 'Full Analytics Center',
    he: 'מרכז אנליטיקה מלא',
    ka: 'სრული ანალიტიკის ცენტრი',
  },
  csv_json_exports: {
    en: 'CSV & JSON Report Exports',
    he: 'ייצוא דוחות CSV ו-JSON',
    ka: 'CSV და JSON ანგარიშების ექსპორტი',
  },
  customized_rewards_catalog: {
    en: 'Customized Rewards Catalog',
    he: 'קטלוג הטבות מותאם אישית',
    ka: 'მორგებული ჯილდოების კატალოგი',
  },
  monthly_coin_budgets: {
    en: 'Monthly FocusCoins Budget Management',
    he: 'ניהול תקציב מטבעות חודשי',
    ka: 'FocusCoins-ის ყოველთვიური ბიუჯეტის მართვა',
  },
  multi_branch_hierarchy: {
    en: 'Multi-Branch Organizational Hierarchy',
    he: 'היררכיה רב-סניפית מלאה',
    ka: 'მრავალფილიალიანი ორგანიზაციული იერარქია',
  },
  enterprise_analytics: {
    en: 'Enterprise Analytics',
    he: 'אנליטיקת Enterprise מתקדמת',
    ka: 'Enterprise ანალიტიკა',
  },
  enterprise_sla_config: {
    en: 'Customized SLA Configuration',
    he: 'הגדרות SLA מותאמות',
    ka: 'მორგებული SLA კონფიგურაცია',
  },
  enterprise_department_budgets: {
    en: 'Departmental Budget Controls & Multi-Department Allocation',
    he: 'בקרת תקציבים מחלקתית והקצאה רב-מחלקתית',
    ka: 'დეპარტამენტების ბიუჯეტის კონტროლი და განაწილება',
  },
  enterprise_approval_workflows: {
    en: 'Reward Approval Queues & Workflows',
    he: 'תורי אישור ותהליכי אישור הטבות',
    ka: 'ჯილდოების დამტკიცების რიგები და პროცესები',
  },
  enterprise_audit_logs: {
    en: 'Audit Logs & Change History',
    he: 'יומני ביקורת והיסטוריית שינויים',
    ka: 'აუდიტის ჟურნალი და ცვლილებების ისტორია',
  },
  enterprise_seat_expansion: {
    en: 'Authorized Paid Seat Expansion (350+)',
    he: 'הרחבת מושבים מאושרת (350+)',
    ka: 'დამატებითი ადგილების შეძენა (350+)',
  },
};

export function normalizeOfficialPlan(tier: string | undefined | null): OfficialPlanCode {
  if (tier === 'starter') return 'starter';
  if (tier === 'growth') return 'growth';
  if (tier === 'enterprise' || tier === 'institutional' || tier === 'custom') return 'enterprise';
  return 'starter';
}

export function isOfficialPlanTier(tier: string | undefined | null): tier is OfficialPlanCode {
  return tier === 'starter' || tier === 'growth' || tier === 'enterprise';
}

export function buildDefaultPlatformPlans(): PlatformPlanConfigRecord[] {
  return (['starter', 'growth', 'enterprise'] as const).map((tier) => {
    const def = OFFICIAL_PLAN_MATRIX[tier];
    return {
      tier: def.tier,
      name: def.name,
      monthlyPriceUsd: def.monthlyPriceUsd,
      annualPriceUsd: def.annualPriceUsd,
      includedSeats: def.includedSeats,
      maxTeams: def.maxTeams,
      allowsAdditionalSeats: def.allowsAdditionalSeats,
      perExtraSeatUsd: def.perExtraSeatUsd,
      features: [...def.features],
      active: def.active,
      highlights: [...def.highlights],
    };
  });
}

export function getEffectivePlanMatrixMap(
  db?: FocusDatabaseSchema
): Record<OfficialPlanCode, OfficialPlanMatrixDefinition> {
  const result: Record<OfficialPlanCode, OfficialPlanMatrixDefinition> = {
    starter: { ...OFFICIAL_PLAN_MATRIX.starter, features: [...OFFICIAL_PLAN_MATRIX.starter.features], highlights: [...OFFICIAL_PLAN_MATRIX.starter.highlights] },
    growth: { ...OFFICIAL_PLAN_MATRIX.growth, features: [...OFFICIAL_PLAN_MATRIX.growth.features], highlights: [...OFFICIAL_PLAN_MATRIX.growth.highlights] },
    enterprise: { ...OFFICIAL_PLAN_MATRIX.enterprise, features: [...OFFICIAL_PLAN_MATRIX.enterprise.features], highlights: [...OFFICIAL_PLAN_MATRIX.enterprise.highlights] },
  };
  if (!db?.platformPlans?.length) return result;
  for (const cfg of db.platformPlans) {
    if (!isOfficialPlanTier(cfg.tier)) continue;
    const base = OFFICIAL_PLAN_MATRIX[cfg.tier];
    result[cfg.tier] = {
      tier: cfg.tier,
      name: cfg.name?.trim() || base.name,
      monthlyPriceUsd: Number.isFinite(cfg.monthlyPriceUsd) && cfg.monthlyPriceUsd >= 0 ? cfg.monthlyPriceUsd : base.monthlyPriceUsd,
      annualPriceUsd: cfg.annualPriceUsd ?? base.annualPriceUsd,
      includedSeats: Number.isFinite(cfg.includedSeats) && cfg.includedSeats >= 1 ? Math.round(cfg.includedSeats) : base.includedSeats,
      maxTeams: cfg.maxTeams !== undefined ? cfg.maxTeams : base.maxTeams,
      allowsAdditionalSeats:
        typeof cfg.allowsAdditionalSeats === 'boolean' ? cfg.allowsAdditionalSeats : base.allowsAdditionalSeats,
      perExtraSeatUsd:
        Number.isFinite(cfg.perExtraSeatUsd) && cfg.perExtraSeatUsd >= 0 ? cfg.perExtraSeatUsd : base.perExtraSeatUsd,
      features:
        Array.isArray(cfg.features) && cfg.features.length > 0
          ? cfg.features.filter((f): f is EntitlementFeatureKey =>
              (ALL_ENTITLEMENT_FEATURES as readonly string[]).includes(f)
            )
          : [...base.features],
      highlights:
        Array.isArray(cfg.highlights) && cfg.highlights.length > 0 ? [...cfg.highlights] : [...base.highlights],
      active: cfg.active !== false,
      updatedAt: cfg.updatedAt,
      updatedById: cfg.updatedById,
    };
  }
  return result;
}

export function getEffectivePlanMatrixList(db?: FocusDatabaseSchema): OfficialPlanMatrixDefinition[] {
  const map = getEffectivePlanMatrixMap(db);
  return [map.starter, map.growth, map.enterprise];
}

export function computeCanonicalPlanPricing(
  planTier: SubscriptionPlanTier,
  seatLimit: number,
  billingCycle: 'monthly' | 'quarterly' | 'annual' = 'monthly',
  db?: FocusDatabaseSchema
): {
  officialPlan: OfficialPlanCode;
  planName: string;
  includedSeats: number;
  maxTeams: number | null;
  allowsAdditionalSeats: boolean;
  perExtraSeatUsd: number;
  seatLimit: number;
  extraSeats: number;
  monthlyPriceUsd: number;
  contractTotalUsd: number;
} {
  const officialPlan = normalizeOfficialPlan(planTier);
  const plan = getEffectivePlanMatrixMap(db)[officialPlan];
  const normalizedSeats = Math.max(1, Math.round(seatLimit || plan.includedSeats));
  const extraSeats = Math.max(0, normalizedSeats - plan.includedSeats);
  const effectiveExtraRate = plan.allowsAdditionalSeats || plan.perExtraSeatUsd > 0 ? plan.perExtraSeatUsd : 0;
  const baseMonthlyWithExtra = plan.monthlyPriceUsd + extraSeats * effectiveExtraRate;

  if (billingCycle === 'annual') {
    const annualBase =
      typeof plan.annualPriceUsd === 'number' && plan.annualPriceUsd > 0
        ? plan.annualPriceUsd
        : Math.round(plan.monthlyPriceUsd * 12 * 0.9);
    const annualExtra = Math.round(extraSeats * effectiveExtraRate * 12 * 0.9);
    const contractTotalUsd = annualBase + annualExtra;
    const monthlyPriceUsd = Math.round(contractTotalUsd / 12);
    return {
      officialPlan,
      planName: plan.name,
      includedSeats: plan.includedSeats,
      maxTeams: plan.maxTeams,
      allowsAdditionalSeats: plan.allowsAdditionalSeats,
      perExtraSeatUsd: effectiveExtraRate,
      seatLimit: normalizedSeats,
      extraSeats,
      monthlyPriceUsd,
      contractTotalUsd,
    };
  }

  if (billingCycle === 'quarterly') {
    return {
      officialPlan,
      planName: plan.name,
      includedSeats: plan.includedSeats,
      maxTeams: plan.maxTeams,
      allowsAdditionalSeats: plan.allowsAdditionalSeats,
      perExtraSeatUsd: effectiveExtraRate,
      seatLimit: normalizedSeats,
      extraSeats,
      monthlyPriceUsd: baseMonthlyWithExtra,
      contractTotalUsd: Math.round(baseMonthlyWithExtra * 3),
    };
  }

  return {
    officialPlan,
    planName: plan.name,
    includedSeats: plan.includedSeats,
    maxTeams: plan.maxTeams,
    allowsAdditionalSeats: plan.allowsAdditionalSeats,
    perExtraSeatUsd: effectiveExtraRate,
    seatLimit: normalizedSeats,
    extraSeats,
    monthlyPriceUsd: baseMonthlyWithExtra,
    contractTotalUsd: baseMonthlyWithExtra,
  };
}

export function ensureEntitlementCollections(db: FocusDatabaseSchema): void {
  if (!Array.isArray(db.temporaryEntitlementGrants)) db.temporaryEntitlementGrants = [];
  if (!Array.isArray(db.additionalSeatPurchases)) db.additionalSeatPurchases = [];
  if (!Array.isArray(db.entitlementViolations)) db.entitlementViolations = [];
  if (!Array.isArray(db.departmentBudgets)) db.departmentBudgets = [];
  if (!Array.isArray(db.enterpriseSlaConfigs)) db.enterpriseSlaConfigs = [];
  if (!Array.isArray(db.approvalWorkflowConfigs)) db.approvalWorkflowConfigs = [];
}

export function countBillableSeatsForOrg(
  db: FocusDatabaseSchema,
  orgId: string,
  nowMs: number = Date.now()
): number {
  const activeUsers = db.users.filter(
    (u) =>
      u.organizationId === orgId &&
      u.role !== 'platform:platform_admin' &&
      u.status === 'active'
  ).length;
  const userById = new Map<string, UserAccountRecord>();
  for (const u of db.users) {
    if (u.organizationId === orgId) {
      userById.set(u.id, u);
    }
  }
  const countedInvitedUserIds = new Set<string>();
  let pendingInvites = 0;
  for (const inv of db.invitations ?? []) {
    if (inv.organizationId !== orgId) continue;
    if (inv.status !== 'pending' || inv.usedAt || inv.revokedAt) continue;
    const expMs = Date.parse(inv.expiresAt);
    if (Number.isFinite(expMs) && expMs <= nowMs) continue;
    const linked = userById.get(inv.userId);
    if (linked && (linked.status !== 'invited' || linked.role === 'platform:platform_admin')) {
      continue;
    }
    if (countedInvitedUserIds.has(inv.userId)) continue;
    countedInvitedUserIds.add(inv.userId);
    pendingInvites += 1;
  }
  return activeUsers + pendingInvites;
}

export function getConfirmedAdditionalSeats(
  db: FocusDatabaseSchema,
  orgId: string,
  sub?: TenantSubscriptionRecord
): number {
  const fromPurchases = (db.additionalSeatPurchases ?? [])
    .filter((p) => p.organizationId === orgId && p.paymentStatus === 'paid' && Boolean(p.activatedAt))
    .reduce((sum, p) => sum + Math.max(0, Math.round(p.seatDelta || 0)), 0);
  const fromSub = Math.max(0, Math.round(sub?.additionalPurchasedSeats ?? 0));
  return Math.max(fromPurchases, fromSub);
}

export function evaluateOrganizationEntitlements(
  db: FocusDatabaseSchema,
  org: OrganizationRecord,
  nowMs = Date.now()
): OrganizationEntitlementSnapshot {
  ensureEntitlementCollections(db);
  const matrixMap = getEffectivePlanMatrixMap(db);
  const sub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id);

  const rawTier = sub?.planTier ?? 'starter';
  const effectiveOfficialPlan = normalizeOfficialPlan(rawTier);
  const planDef = matrixMap[effectiveOfficialPlan];
  const nowIso = new Date(nowMs).toISOString();

  const status = sub?.status ?? org.subscriptionStatus ?? 'active';
  const paymentStatus = sub?.paymentStatus ?? 'paid';
  const isTrial = Boolean(sub?.isTrial || status === 'trialing');

  const endMs = sub?.endDate ? Date.parse(sub.endDate) : Number.NaN;
  const trialEndMs = sub?.trialEndsAt ? Date.parse(sub.trialEndsAt) : endMs;
  const graceEndMs = sub?.gracePeriodEndsAt ? Date.parse(sub.gracePeriodEndsAt) : Number.NaN;

  const trialExpired = isTrial && Number.isFinite(trialEndMs) && trialEndMs < nowMs;
  const gracePeriodActive =
    status === 'grace_period' && (!Number.isFinite(graceEndMs) || graceEndMs >= nowMs);
  const gracePeriodExpired =
    status === 'grace_period' && Number.isFinite(graceEndMs) && graceEndMs < nowMs;
  const contractExpired =
    status === 'expired' ||
    trialExpired ||
    gracePeriodExpired ||
    (status === 'active' && !isTrial && Number.isFinite(endMs) && endMs < nowMs && !sub?.autoRenew);

  const subscriptionLocked =
    status === 'suspended' ||
    status === 'cancelled' ||
    Boolean(sub?.accessBlocked || org.accessBlocked) ||
    contractExpired;

  // Active & expired temporary grants strictly scoped to this organizationId
  const orgGrants = (db.temporaryEntitlementGrants ?? []).filter((g) => g.organizationId === org.id);
  const activeTemporaryGrants: TemporaryEntitlementGrantRecord[] = [];
  let expiredTemporaryGrantsCount = 0;

  for (const grant of orgGrants) {
    if (grant.status === 'revoked' || grant.revokedAt) continue;
    const expMs = Date.parse(grant.expiresAt);
    if (Number.isFinite(expMs) && expMs <= nowMs) {
      expiredTemporaryGrantsCount += 1;
      continue;
    }
    if (grant.status === 'active') {
      activeTemporaryGrants.push(grant);
    }
  }

  const temporaryExtraSeats = activeTemporaryGrants.reduce(
    (sum, g) => sum + Math.max(0, Math.round(g.extraSeats ?? 0)),
    0
  );

  // Additional seats only allowed on Enterprise (or plans with allowsAdditionalSeats)
  const confirmedAdditionalSeats = planDef.allowsAdditionalSeats
    ? getConfirmedAdditionalSeats(db, org.id, sub)
    : 0;

  const includedSeats = planDef.includedSeats;
  const maxAllowedByPlan = includedSeats + confirmedAdditionalSeats;
  const storedSeatLimit = sub?.seatLimit ?? org.seatLimit ?? includedSeats;

  // Respect contracted lower seat limits (e.g., Starter org contracted at 3 seats) while strictly capping at plan max
  const baseSeatCap =
    storedSeatLimit > 0 ? Math.min(storedSeatLimit, maxAllowedByPlan) : includedSeats;
  const effectiveSeatLimit = baseSeatCap + temporaryExtraSeats;

  const usedSeats = countBillableSeatsForOrg(db, org.id);
  const remainingSeats = Math.max(0, effectiveSeatLimit - usedSeats);

  const orgStructures = db.structures.filter((s) => s.organizationId === org.id);
  const usedTeams = orgStructures.filter(
    (s) => s.structureType === 'team' || s.structureType === 'classroom' || s.structureType === 'grade'
  ).length;
  const usedDepartments = orgStructures.filter((s) => s.structureType === 'department').length;
  const usedBranches = orgStructures.filter((s) => s.structureType === 'branch').length;
  const totalStructureUnits = orgStructures.length;

  // Compute feature map strictly from official plan + valid temporary grants, locked if subscription expired/suspended
  const featureMap = {} as Record<EntitlementFeatureKey, boolean>;
  const planFeatureSet = new Set<EntitlementFeatureKey>(planDef.features);
  const tempFeatureSet = new Set<EntitlementFeatureKey>(
    activeTemporaryGrants
      .map((g) => g.featureKey)
      .filter((k): k is EntitlementFeatureKey => Boolean(k))
  );

  const paymentBlocksPremium =
    !isTrial &&
    (paymentStatus === 'failed' || paymentStatus === 'overdue') &&
    !gracePeriodActive &&
    Boolean(sub?.blockWhenUnpaid);

  for (const key of ALL_ENTITLEMENT_FEATURES) {
    if (subscriptionLocked || paymentBlocksPremium) {
      // Preserve privacy & localization markers; lock all operational/premium features
      featureMap[key] = key === 'privacy_d308' || key === 'localization_en_he_rtl';
    } else {
      featureMap[key] = planFeatureSet.has(key) || tempFeatureSet.has(key);
    }
  }

  const enabledFeatures = ALL_ENTITLEMENT_FEATURES.filter((k) => featureMap[k]);
  const lockedFeatures = ALL_ENTITLEMENT_FEATURES.filter((k) => !featureMap[k]);

  // Compliance evaluation
  const complianceReasons: string[] = [];
  let complianceStatus: EntitlementComplianceStatus = 'COMPLIANT';

  const openViolations = (db.entitlementViolations ?? []).filter(
    (v) => v.organizationId === org.id && v.resolutionStatus === 'open'
  );

  if (contractExpired) {
    complianceStatus = 'EXPIRED';
    complianceReasons.push('Subscription contract or trial period has expired.');
  } else if (status === 'cancelled' || status === 'suspended') {
    complianceStatus = 'EXPIRED';
    complianceReasons.push(`Subscription status is ${status}; premium entitlements are locked.`);
  }

  if (storedSeatLimit > maxAllowedByPlan + temporaryExtraSeats) {
    complianceStatus = 'VIOLATION';
    complianceReasons.push(
      `Configured seat limit (${storedSeatLimit}) exceeds authorized ${planDef.name} cap (${maxAllowedByPlan + temporaryExtraSeats}).`
    );
  }

  if (usedSeats > effectiveSeatLimit) {
    complianceStatus = 'VIOLATION';
    complianceReasons.push(
      `Active employee seats (${usedSeats}) exceed effective seat limit (${effectiveSeatLimit}).`
    );
  }

  if (planDef.maxTeams !== null && totalStructureUnits > planDef.maxTeams) {
    if (complianceStatus === 'COMPLIANT') complianceStatus = 'WARNING';
    complianceReasons.push(
      `Active teams/units (${totalStructureUnits}) exceed ${planDef.name} limit (${planDef.maxTeams}); new creation is blocked.`
    );
  }

  if (!isTrial && (paymentStatus === 'failed' || paymentStatus === 'overdue')) {
    if (status === 'active' && !gracePeriodActive) {
      complianceStatus = 'VIOLATION';
      complianceReasons.push(
        `Payment status is ${paymentStatus} while subscription remains active outside grace period.`
      );
    } else if (complianceStatus === 'COMPLIANT') {
      complianceStatus = 'WARNING';
      complianceReasons.push(
        `Payment status is ${paymentStatus}${gracePeriodActive ? ' (within grace period)' : ''}.`
      );
    }
  }

  if (expiredTemporaryGrantsCount > 0) {
    if (complianceStatus === 'COMPLIANT') complianceStatus = 'WARNING';
    complianceReasons.push(
      `${expiredTemporaryGrantsCount} temporary entitlement grant(s) have expired and been revoked from active access.`
    );
  }

  if (openViolations.length > 0) {
    const hasHardViolation = openViolations.some((v) => v.severity === 'violation');
    if (hasHardViolation) {
      complianceStatus = 'VIOLATION';
    } else if (complianceStatus === 'COMPLIANT') {
      complianceStatus = 'WARNING';
    }
    complianceReasons.push(`${openViolations.length} unresolved entitlement audit alert(s).`);
  }

  return {
    organizationId: org.id,
    organizationName: org.name,
    planTier: rawTier,
    effectiveOfficialPlan,
    planName: sub?.planName ?? planDef.name,
    subscriptionStatus: status,
    paymentStatus,
    isTrial,
    gracePeriodActive,
    gracePeriodEndsAt: sub?.gracePeriodEndsAt,
    startDate: sub?.startDate ?? org.createdAt,
    renewalDate: sub?.nextBillingDate ?? sub?.endDate ?? nowIso,
    expirationDate: sub?.endDate ?? nowIso,
    includedSeats,
    additionalPurchasedSeats: confirmedAdditionalSeats,
    temporaryExtraSeats,
    effectiveSeatLimit,
    usedSeats,
    remainingSeats,
    maxTeams: planDef.maxTeams,
    usedTeams,
    usedDepartments,
    usedBranches,
    enabledFeatures,
    lockedFeatures,
    featureMap,
    activeTemporaryGrants,
    expiredTemporaryGrantsCount,
    scheduledPlanChange: sub?.scheduledPlanChange,
    pendingUpgrade: sub?.pendingUpgrade,
    lastVerifiedAt: sub?.lastEntitlementVerifiedAt ?? nowIso,
    complianceStatus,
    complianceReasons,
  };
}

export function recordEntitlementViolationInDb(
  db: FocusDatabaseSchema,
  params: {
    org: OrganizationRecord;
    affectedFeature: string;
    expectedEntitlement: string;
    actualAttemptOrDiscrepancy: string;
    severity: 'warning' | 'violation' | 'expired';
    detectionSource: EntitlementViolationRecord['detectionSource'];
    actor?: Pick<UserAccountRecord, 'id' | 'role'> | null;
    notifyRoot?: boolean;
  }
): EntitlementViolationRecord {
  ensureEntitlementCollections(db);
  const nowIso = new Date().toISOString();
  const record: EntitlementViolationRecord = {
    id: `entv-${crypto.randomBytes(6).toString('hex')}`,
    organizationId: params.org.id,
    organizationName: params.org.name,
    affectedFeature: params.affectedFeature,
    expectedEntitlement: params.expectedEntitlement,
    actualAttemptOrDiscrepancy: params.actualAttemptOrDiscrepancy,
    severity: params.severity,
    detectionSource: params.detectionSource,
    actorUserId: params.actor?.id,
    actorRole: params.actor?.role,
    createdAt: nowIso,
    resolutionStatus: 'open',
  };

  db.entitlementViolations!.unshift(record);
  if (db.entitlementViolations!.length > 500) {
    db.entitlementViolations!.length = 500;
  }

  // Notify original Root Platform Owner (no sensitive employee PII exposed)
  if (params.notifyRoot !== false) {
    const rootAdmins = db.users.filter((u) => u.role === 'platform:platform_admin' && u.isRootSuperAdmin);
    for (const root of rootAdmins) {
      db.notifications.unshift({
        id: `ntf-${crypto.randomBytes(6).toString('hex')}`,
        userId: root.id,
        organizationId: root.organizationId,
        kind: 'system',
        title: `Entitlement ${params.severity.toUpperCase()}: ${params.org.name}`,
        message: `${params.affectedFeature} — ${params.actualAttemptOrDiscrepancy} (Expected: ${params.expectedEntitlement})`,
        read: false,
        createdAt: nowIso,
      });
    }
    if (db.notifications.length > 1000) {
      db.notifications.length = 1000;
    }
  }

  return record;
}

export function revalidateOrganizationEntitlementsInDb(
  db: FocusDatabaseSchema,
  org: OrganizationRecord,
  nowMs = Date.now()
): { snapshot: OrganizationEntitlementSnapshot; correctedFields: string[] } {
  ensureEntitlementCollections(db);
  const nowIso = new Date(nowMs).toISOString();
  const correctedFields: string[] = [];
  const sub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id);

  // 1. Mark any lapsed temporary grants as expired
  for (const grant of db.temporaryEntitlementGrants ?? []) {
    if (grant.organizationId !== org.id) continue;
    if (grant.status === 'active' && Date.parse(grant.expiresAt) <= nowMs) {
      grant.status = 'expired';
      correctedFields.push(`expired_temp_grant:${grant.id}`);
      recordEntitlementViolationInDb(db, {
        org,
        affectedFeature: grant.featureKey ?? `extra_seats:${grant.extraSeats ?? 0}`,
        expectedEntitlement: 'Temporary grant expires at configured deadline',
        actualAttemptOrDiscrepancy: `Temporary grant ${grant.id} expired at ${grant.expiresAt} and was automatically revoked.`,
        severity: 'expired',
        detectionSource: 'config_audit',
      });
    }
  }

  // 2. Apply due scheduled downgrade non-destructively
  if (sub?.scheduledPlanChange && Date.parse(sub.scheduledPlanChange.effectiveAt) <= nowMs) {
    const matrixMap = getEffectivePlanMatrixMap(db);
    const nextPlan = matrixMap[sub.scheduledPlanChange.targetPlanTier];
    sub.planTier = nextPlan.tier;
    sub.planName = nextPlan.name;
    sub.includedSeats = nextPlan.includedSeats;
    if (sub.scheduledPlanChange.targetBillingCycle) {
      sub.billingCycle = sub.scheduledPlanChange.targetBillingCycle;
    }
    if (!nextPlan.allowsAdditionalSeats) {
      sub.additionalPurchasedSeats = 0;
    }
    sub.seatLimit = Math.min(
      Math.max(1, sub.scheduledPlanChange.targetSeatLimit || nextPlan.includedSeats),
      nextPlan.includedSeats + (sub.additionalPurchasedSeats ?? 0)
    );
    const priced = computeCanonicalPlanPricing(nextPlan.tier, sub.seatLimit, sub.billingCycle, db);
    sub.monthlyPriceUsd = priced.monthlyPriceUsd;
    sub.contractPriceUsd = priced.contractTotalUsd;
    org.subscriptionPlan = nextPlan.name;
    org.seatLimit = sub.seatLimit;
    org.monthlyPriceEstimate = sub.monthlyPriceUsd;
    sub.scheduledPlanChange = undefined;
    correctedFields.push(`applied_scheduled_downgrade:${nextPlan.tier}`);
  }

  // 3. Enforce authoritative seat cap consistency (never auto-upgrade!)
  if (sub) {
    const matrixMap = getEffectivePlanMatrixMap(db);
    const officialPlan = normalizeOfficialPlan(sub.planTier);
    const planDef = matrixMap[officialPlan];
    const confirmedAdditional = planDef.allowsAdditionalSeats
      ? getConfirmedAdditionalSeats(db, org.id, sub)
      : 0;
    const tempSeats = (db.temporaryEntitlementGrants ?? [])
      .filter((g) => g.organizationId === org.id && g.status === 'active' && Date.parse(g.expiresAt) > nowMs)
      .reduce((sum, g) => sum + Math.max(0, Math.round(g.extraSeats ?? 0)), 0);

    sub.includedSeats = planDef.includedSeats;
    sub.additionalPurchasedSeats = confirmedAdditional;
    const maxAuthorizedSeats = planDef.includedSeats + confirmedAdditional + tempSeats;
    if (sub.seatLimit > maxAuthorizedSeats) {
      recordEntitlementViolationInDb(db, {
        org,
        affectedFeature: 'seat_limit_config',
        expectedEntitlement: `${planDef.name} max ${maxAuthorizedSeats} seats`,
        actualAttemptOrDiscrepancy: `Stored seatLimit (${sub.seatLimit}) exceeded authorized cap (${maxAuthorizedSeats}); restored strictly to plan limit.`,
        severity: 'violation',
        detectionSource: 'config_audit',
      });
      sub.seatLimit = maxAuthorizedSeats;
      correctedFields.push(`restored_seat_limit:${maxAuthorizedSeats}`);
    }
    if (org.seatLimit !== sub.seatLimit) {
      org.seatLimit = sub.seatLimit;
      correctedFields.push(`synced_org_seat_limit:${sub.seatLimit}`);
    }
    sub.lastEntitlementVerifiedAt = nowIso;
    sub.updatedAt = nowIso;
  }

  const snapshot = evaluateOrganizationEntitlements(db, org, nowMs);
  return { snapshot, correctedFields };
}

export function buildFeatureEntitlementAuditBundle(
  db: FocusDatabaseSchema,
  rootOrgId: string,
  nowMs = Date.now()
): FeatureEntitlementAuditBundle {
  ensureEntitlementCollections(db);
  const nowIso = new Date(nowMs).toISOString();
  const customerOrgs = db.organizations.filter((o) => o.id !== rootOrgId);
  const violations = (db.entitlementViolations ?? [])
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const temporaryGrants = (db.temporaryEntitlementGrants ?? [])
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const seatPurchases = (db.additionalSeatPurchases ?? [])
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const organizations: FeatureEntitlementAuditOrgRow[] = customerOrgs.map((org) => {
    const snap = evaluateOrganizationEntitlements(db, org, nowMs);
    const sub = (db.subscriptions ?? []).find((s) => s.organizationId === org.id);
    const orgOpenViolations = violations.filter(
      (v) => v.organizationId === org.id && v.resolutionStatus === 'open'
    );
    return {
      ...snap,
      monthlyPriceUsd: sub?.monthlyPriceUsd ?? org.monthlyPriceEstimate ?? 0,
      openViolationsCount: orgOpenViolations.length,
      recentViolationAt: orgOpenViolations[0]?.createdAt,
    };
  });

  const summary = {
    totalOrganizations: organizations.length,
    compliantCount: organizations.filter((o) => o.complianceStatus === 'COMPLIANT').length,
    warningCount: organizations.filter((o) => o.complianceStatus === 'WARNING').length,
    violationCount: organizations.filter((o) => o.complianceStatus === 'VIOLATION').length,
    expiredCount: organizations.filter((o) => o.complianceStatus === 'EXPIRED').length,
    openViolationsCount: violations.filter((v) => v.resolutionStatus === 'open').length,
    activeTemporaryGrantsCount: temporaryGrants.filter(
      (g) => g.status === 'active' && Date.parse(g.expiresAt) > nowMs
    ).length,
  };

  return {
    generatedAt: nowIso,
    summary,
    organizations,
    violations: violations.slice(0, 200),
    temporaryGrants: temporaryGrants.slice(0, 150),
    seatPurchases: seatPurchases.slice(0, 150),
    officialPlanMatrix: getEffectivePlanMatrixList(db),
  };
}
