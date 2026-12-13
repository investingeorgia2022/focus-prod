import type { Locale } from './locales';
import type {
  BonusAllocationStrategy,
  BonusGoalCategory,
  BonusGoalDataSource,
  BonusGoalMeasurementType,
  BonusGoalMode,
  BonusGoalScope,
  BonusGoalStatus,
  BonusGoalVerificationStatus,
  BonusPayoutStatus,
  BonusRecommendationStatus,
  BonusRewardType,
  BonusRolloverPolicy,
} from '../server/types';

export interface BonusCopyDictionary {
  readonly navLabel: string;
  readonly pageTitle: string;
  readonly pageSubtitle: string;
  readonly teamScopedBadge: string;
  readonly periodLabel: string;
  readonly allDepartments: string;
  readonly refresh: string;
  readonly saving: string;
  readonly cancel: string;
  readonly save: string;
  readonly close: string;
  readonly tabs: {
    readonly dashboard: string;
    readonly budgets: string;
    readonly goals: string;
    readonly recommendations: string;
    readonly allocation: string;
    readonly approvals: string;
    readonly reports: string;
    readonly settings: string;
  };
  readonly kpis: {
    readonly monthlyBudget: string;
    readonly allocatedBudget: string;
    readonly pendingApproval: string;
    readonly remainingBudget: string;
    readonly eligibleEmployees: string;
    readonly completedGoals: string;
    readonly pendingVerifications: string;
    readonly focusCoinsPool: string;
    readonly utilization: string;
    readonly ofTotal: string;
  };
  readonly dashboard: {
    readonly deptAllocationTitle: string;
    readonly deptAllocationSubtitle: string;
    readonly monthlyTrendTitle: string;
    readonly monthlyTrendSubtitle: string;
    readonly rewardMixTitle: string;
    readonly rewardMixSubtitle: string;
    readonly emptyTitle: string;
    readonly emptyBody: string;
    readonly setupFirstBudgetCta: string;
    readonly createFirstGoalCta: string;
    readonly chartEmpty: string;
    readonly quickActionsTitle: string;
    readonly recentAuditTitle: string;
    readonly noAuditYet: string;
  };
  readonly budgets: {
    readonly heading: string;
    readonly subtitle: string;
    readonly configureBudgetBtn: string;
    readonly monthlyLimit: string;
    readonly quarterlyLimit: string;
    readonly annualLimit: string;
    readonly rolloverPolicy: string;
    readonly rolloverCap: string;
    readonly rolledOverNote: string;
    readonly cashPool: string;
    readonly giftCardsPool: string;
    readonly physicalPool: string;
    readonly focusCoinsPoolLabel: string;
    readonly focusCoinsSeparateNote: string;
    readonly employeeMin: string;
    readonly employeeMax: string;
    readonly employeeMaxCoins: string;
    readonly warningThreshold: string;
    readonly criticalThreshold: string;
    readonly reserved: string;
    readonly approved: string;
    readonly distributed: string;
    readonly remaining: string;
    readonly deptAllocationsTitle: string;
    readonly deptAllocationsSubtitle: string;
    readonly saveAllocationBtn: string;
    readonly noBudgetForMonth: string;
    readonly notes: string;
    readonly employeeMaxOverride: string;
  };
  readonly goals: {
    readonly heading: string;
    readonly subtitle: string;
    readonly createGoalBtn: string;
    readonly goalName: string;
    readonly description: string;
    readonly category: string;
    readonly mode: string;
    readonly scope: string;
    readonly assigneeEmployee: string;
    readonly assigneeStructure: string;
    readonly measurementType: string;
    readonly unitLabel: string;
    readonly targetValue: string;
    readonly weight: string;
    readonly deadline: string;
    readonly dataSource: string;
    readonly qualitativeMethod: string;
    readonly qualitativeReviewer: string;
    readonly managerNotes: string;
    readonly recordMeasurementBtn: string;
    readonly syncFocusBtn: string;
    readonly verifyBtn: string;
    readonly rejectBtn: string;
    readonly requestRevisionBtn: string;
    readonly editGoalBtn: string;
    readonly changeReasonLabel: string;
    readonly excusedReasonLabel: string;
    readonly measuredValueLabel: string;
    readonly evidenceSummaryLabel: string;
    readonly rubricAssessmentLabel: string;
    readonly performanceBreakdownTitle: string;
    readonly performanceBreakdownSubtitle: string;
    readonly viewBreakdownBtn: string;
    readonly weightedScore: string;
    readonly dataCoverage: string;
    readonly verifiedGoals: string;
    readonly missingOrPending: string;
    readonly excusedCount: string;
    readonly formulaLabel: string;
    readonly revisionHistoryTitle: string;
    readonly noGoalsEmpty: string;
    readonly noMeasurementsPending: string;
    readonly pendingVerificationsQueue: string;
  };
  readonly recommendations: {
    readonly heading: string;
    readonly subtitle: string;
    readonly advisoryNotice: string;
    readonly strategyLabel: string;
    readonly rewardTypeLabel: string;
    readonly catalogItemLabel: string;
    readonly cycleNameLabel: string;
    readonly generateBtn: string;
    readonly employeeCol: string;
    readonly scoreCol: string;
    readonly sourcesCol: string;
    readonly rewardCol: string;
    readonly statusCol: string;
    readonly explanationTitle: string;
    readonly fairnessTitle: string;
    readonly warningsTitle: string;
    readonly skippedNotice: string;
    readonly emptyTitle: string;
    readonly emptyBody: string;
    readonly inspectBtn: string;
  };
  readonly approvals: {
    readonly heading: string;
    readonly subtitle: string;
    readonly approveBtn: string;
    readonly rejectBtn: string;
    readonly returnBtn: string;
    readonly requestVerificationBtn: string;
    readonly modifyBtn: string;
    readonly commentLabel: string;
    readonly commentRequiredHint: string;
    readonly internalNotesLabel: string;
    readonly modifiedAmountLabel: string;
    readonly modifiedCoinsLabel: string;
    readonly stageLabel: string;
    readonly historyTitle: string;
    readonly noPendingApprovals: string;
    readonly stageManager: string;
    readonly stageHr: string;
    readonly stageFinal: string;
    readonly stageApproved: string;
    readonly stageClosed: string;
  };
  readonly allocation: {
    readonly heading: string;
    readonly subtitle: string;
    readonly readyToDistributeTitle: string;
    readonly distributedHistoryTitle: string;
    readonly issueRewardBtn: string;
    readonly exportPayrollCsvBtn: string;
    readonly exportPayrollJsonBtn: string;
    readonly markPaidBtn: string;
    readonly markFulfilledBtn: string;
    readonly paymentRefPlaceholder: string;
    readonly payrollConnectorTitle: string;
    readonly payrollNotConfigured: string;
    readonly payrollConfigured: string;
    readonly redemptionCodeLabel: string;
    readonly ledgerCreditedLabel: string;
    readonly noApprovedReady: string;
    readonly noDistributionsYet: string;
    readonly complianceNotice: string;
  };
  readonly reports: {
    readonly heading: string;
    readonly subtitle: string;
    readonly startMonth: string;
    readonly endMonth: string;
    readonly rewardTypeFilter: string;
    readonly allRewardTypes: string;
    readonly exportCsvBtn: string;
    readonly exportJsonBtn: string;
    readonly forecastTitle: string;
    readonly monthlyRunRate: string;
    readonly projectedQuarter: string;
    readonly projectedAnnual: string;
    readonly annualVariance: string;
    readonly deptPerfTitle: string;
    readonly empAchievementTitle: string;
    readonly pendingSummaryTitle: string;
    readonly unverifiedSummaryTitle: string;
    readonly historyTableTitle: string;
    readonly auditLogTitle: string;
  };
  readonly settings: {
    readonly heading: string;
    readonly subtitle: string;
    readonly defaultStrategy: string;
    readonly combinationWeightsTitle: string;
    readonly weightGoal: string;
    readonly weightImprovement: string;
    readonly weightBusiness: string;
    readonly approvalWorkflowTitle: string;
    readonly requireManagerReview: string;
    readonly requireHrReview: string;
    readonly hrReviewersLabel: string;
    readonly requireFinalOwner: string;
    readonly significantChangePct: string;
    readonly maxAchievementCap: string;
    readonly requireQualReviewer: string;
    readonly allowFocusCriterion: string;
    readonly retentionDays: string;
    readonly payrollIntegrationTitle: string;
    readonly payrollProviderName: string;
    readonly payrollConfiguredToggle: string;
    readonly payrollWebhookToggle: string;
    readonly payrollDefaultFormat: string;
    readonly payrollNotes: string;
    readonly saveSettingsBtn: string;
    readonly savedToast: string;
  };
  readonly employeePortal: {
    readonly sectionTitle: string;
    readonly sectionSubtitle: string;
    readonly myApprovedRewards: string;
    readonly myPerformanceGoals: string;
    readonly approvedCash: string;
    readonly approvedPerks: string;
    readonly focusCoinsAwarded: string;
    readonly weightedCompletion: string;
    readonly noApprovedRewardsYet: string;
    readonly noBonusGoalsYet: string;
    readonly eligibilityLabel: string;
    readonly conditionsLabel: string;
    readonly expiresLabel: string;
    readonly redemptionCode: string;
    readonly excusedBadge: string;
    readonly privacyNote: string;
  };
  readonly enums: {
    readonly strategies: Record<BonusAllocationStrategy, string>;
    readonly rewardTypes: Record<BonusRewardType, string>;
    readonly rolloverPolicies: Record<BonusRolloverPolicy, string>;
    readonly categories: Record<BonusGoalCategory, string>;
    readonly scopes: Record<BonusGoalScope, string>;
    readonly modes: Record<BonusGoalMode, string>;
    readonly measurementTypes: Record<BonusGoalMeasurementType, string>;
    readonly dataSources: Record<BonusGoalDataSource, string>;
    readonly verificationStatuses: Record<BonusGoalVerificationStatus, string>;
    readonly goalStatuses: Record<BonusGoalStatus, string>;
    readonly recommendationStatuses: Record<BonusRecommendationStatus, string>;
    readonly payoutStatuses: Record<BonusPayoutStatus, string>;
  };
}

export const BONUS_COPY: Record<Locale, BonusCopyDictionary> = {
  en: {
    navLabel: 'Bonus Management',
    pageTitle: 'Bonus Management',
    pageSubtitle:
      'Goal-based reward budgets, verified performance scoring, explainable bonus recommendations, and multi-stage financial governance.',
    teamScopedBadge: 'Team-scoped view',
    periodLabel: 'Period',
    allDepartments: 'All departments & teams',
    refresh: 'Refresh',
    saving: 'Saving...',
    cancel: 'Cancel',
    save: 'Save',
    close: 'Close',
    tabs: {
      dashboard: 'Bonus Dashboard',
      budgets: 'Budget Management',
      goals: 'Goals & Performance',
      recommendations: 'Recommendations',
      allocation: 'Rewards Allocation',
      approvals: 'Approval Center',
      reports: 'Reports & History',
      settings: 'Bonus Settings',
    },
    kpis: {
      monthlyBudget: 'Monthly Reward Budget',
      allocatedBudget: 'Approved & Distributed',
      pendingApproval: 'Pending Approval',
      remainingBudget: 'Remaining Available',
      eligibleEmployees: 'Eligible Employees',
      completedGoals: 'Completed Goals',
      pendingVerifications: 'Pending Verifications',
      focusCoinsPool: 'FocusCoins Bonus Pool',
      utilization: 'Budget Utilization',
      ofTotal: 'of',
    },
    dashboard: {
      deptAllocationTitle: 'Department Allocation & Spend',
      deptAllocationSubtitle: 'Allocated budget vs. approved and distributed rewards by unit',
      monthlyTrendTitle: 'Monthly Budget & Distribution Trend',
      monthlyTrendSubtitle: 'Historical budget capacity compared with actual distributed bonuses',
      rewardMixTitle: 'Distributed Rewards by Type',
      rewardMixSubtitle: 'Cash, gift cards, physical rewards, and separate FocusCoins awards',
      emptyTitle: 'No bonus budget configured for this period',
      emptyBody:
        'Start by configuring your monthly reward budget and defining measurable employee or team goals. All dashboard figures are calculated strictly from verified organization data.',
      setupFirstBudgetCta: 'Configure Monthly Budget',
      createFirstGoalCta: 'Create First Goal',
      chartEmpty: 'No verified activity recorded yet for this view.',
      quickActionsTitle: 'Workflow Shortcuts',
      recentAuditTitle: 'Recent Governance & Audit Events',
      noAuditYet: 'No bonus governance actions recorded yet.',
    },
    budgets: {
      heading: 'Budget Management',
      subtitle:
        'Define monthly, quarterly, and annual caps, separate reward-type pools, department allocations, employee limits, rollover policies, and threshold alerts.',
      configureBudgetBtn: 'Save Monthly Budget',
      monthlyLimit: 'Monthly Monetary Limit',
      quarterlyLimit: 'Quarterly Limit (0 = none)',
      annualLimit: 'Annual Limit (0 = none)',
      rolloverPolicy: 'Unused Budget Rollover',
      rolloverCap: 'Rollover Cap Amount',
      rolledOverNote: 'Rolled over from prior month',
      cashPool: 'Cash Bonus Pool',
      giftCardsPool: 'Gift Cards Pool',
      physicalPool: 'Physical Rewards Pool',
      focusCoinsPoolLabel: 'FocusCoins Pool (separate)',
      focusCoinsSeparateNote:
        'FocusCoins are governed in their own ledger pool and never mixed with cash balances.',
      employeeMin: 'Min Reward / Employee',
      employeeMax: 'Max Reward / Employee',
      employeeMaxCoins: 'Max FocusCoins / Employee',
      warningThreshold: 'Warning Alert (%)',
      criticalThreshold: 'Critical Alert (%)',
      reserved: 'Reserved',
      approved: 'Approved',
      distributed: 'Distributed',
      remaining: 'Remaining',
      deptAllocationsTitle: 'Department & Team Allocations',
      deptAllocationsSubtitle:
        'Assign sub-budgets to existing teams and departments. Server enforces pool ceilings.',
      saveAllocationBtn: 'Save Allocation',
      noBudgetForMonth: 'Create a monthly budget above before assigning department allocations.',
      notes: 'Budget Policy Notes',
      employeeMaxOverride: 'Employee Max Override',
    },
    goals: {
      heading: 'Goals & Performance Engine',
      subtitle:
        'Create quantitative and qualitative goals, log verified evidence, sync verified focus sessions when configured, and inspect transparent weighted calculations.',
      createGoalBtn: 'New Goal',
      goalName: 'Goal Name',
      description: 'Description',
      category: 'Category',
      mode: 'Evaluation Mode',
      scope: 'Scope',
      assigneeEmployee: 'Assigned Employee',
      assigneeStructure: 'Assigned Department / Team',
      measurementType: 'Measurement Type',
      unitLabel: 'Unit Label (optional)',
      targetValue: 'Target Value',
      weight: 'Weight (1–100)',
      deadline: 'Deadline',
      dataSource: 'Data Source',
      qualitativeMethod: 'Qualitative Assessment Method / Rubric',
      qualitativeReviewer: 'Authorized Qualitative Reviewer',
      managerNotes: 'Confidential Manager Notes (hidden from employee)',
      recordMeasurementBtn: 'Log Measurement',
      syncFocusBtn: 'Sync Verified Focus',
      verifyBtn: 'Verify',
      rejectBtn: 'Reject',
      requestRevisionBtn: 'Needs Revision',
      editGoalBtn: 'Edit Goal',
      changeReasonLabel: 'Audit Reason for Change (required)',
      excusedReasonLabel: 'Excused Leave / Adjustment Reason',
      measuredValueLabel: 'Measured Value',
      evidenceSummaryLabel: 'Evidence / Source Summary',
      rubricAssessmentLabel: 'Structured Rubric Evaluation',
      performanceBreakdownTitle: 'Transparent Employee Performance Calculation',
      performanceBreakdownSubtitle:
        'Weighted completion computed strictly from verified measurements. Missing data and approved leave are excluded without penalty.',
      viewBreakdownBtn: 'Calculation Breakdown',
      weightedScore: 'Weighted Score',
      dataCoverage: 'Verified Coverage',
      verifiedGoals: 'Verified Goals',
      missingOrPending: 'Pending / Missing',
      excusedCount: 'Excused',
      formulaLabel: 'Calculation Formula',
      revisionHistoryTitle: 'Immutable Goal Revision History',
      noGoalsEmpty: 'No performance goals created for this period yet.',
      noMeasurementsPending: 'No measurements awaiting verification.',
      pendingVerificationsQueue: 'Pending Verification Queue',
    },
    recommendations: {
      heading: 'Smart Bonus Recommendations',
      subtitle:
        'Generate explainable advisory allocations from verified goal completion, configured strategy, and active budget limits.',
      advisoryNotice:
        'Recommendations are advisory only. Financial bonuses are never auto-approved or auto-distributed.',
      strategyLabel: 'Allocation Strategy',
      rewardTypeLabel: 'Proposed Reward Type',
      catalogItemLabel: 'Rewards Catalog Item',
      cycleNameLabel: 'Cycle Name (optional)',
      generateBtn: 'Generate Recommendations',
      employeeCol: 'Employee',
      scoreCol: 'Verified Score',
      sourcesCol: 'Verified Sources',
      rewardCol: 'Recommended Reward',
      statusCol: 'Workflow Status',
      explanationTitle: 'Recommendation Explanation',
      fairnessTitle: 'Fairness & Policy Checks',
      warningsTitle: 'Verification & Cap Warnings',
      skippedNotice: 'Employees skipped due to missing or unverified goals',
      emptyTitle: 'No bonus recommendations generated yet',
      emptyBody:
        'Verify at least one employee goal and ensure a monthly budget exists, then choose a strategy to generate explainable proposals.',
      inspectBtn: 'Inspect',
    },
    approvals: {
      heading: 'Approval Center',
      subtitle:
        'Multi-stage review with server-enforced role permissions, budget locking, mandatory rationale for significant edits, and immutable audit trail.',
      approveBtn: 'Approve Stage',
      rejectBtn: 'Reject',
      returnBtn: 'Return for Revision',
      requestVerificationBtn: 'Request Verification',
      modifyBtn: 'Modify Amount',
      commentLabel: 'Review Comment / Justification',
      commentRequiredHint:
        'Required for rejections, revisions, verification requests, or significant amount changes.',
      internalNotesLabel: 'Confidential Reviewer Notes',
      modifiedAmountLabel: 'Adjusted Monetary Amount',
      modifiedCoinsLabel: 'Adjusted FocusCoins',
      stageLabel: 'Current Stage',
      historyTitle: 'Immutable Approval History',
      noPendingApprovals: 'No recommendations are currently awaiting approval.',
      stageManager: 'Manager Review',
      stageHr: 'HR / Designated Review',
      stageFinal: 'Final Owner/Admin Approval',
      stageApproved: 'Approved (Ready for Distribution)',
      stageClosed: 'Closed',
    },
    allocation: {
      heading: 'Rewards Allocation & Payouts',
      subtitle:
        'Issue finally approved bonuses idempotently into Payroll Export, existing Rewards Catalog fulfillment, or the FocusCoins ledger.',
      readyToDistributeTitle: 'Approved & Ready to Issue',
      distributedHistoryTitle: 'Issued & Distributed Rewards',
      issueRewardBtn: 'Issue Approved Reward',
      exportPayrollCsvBtn: 'Export Payroll CSV',
      exportPayrollJsonBtn: 'Export Payroll JSON',
      markPaidBtn: 'Mark Paid',
      markFulfilledBtn: 'Mark Fulfilled',
      paymentRefPlaceholder: 'Payment / wire reference',
      payrollConnectorTitle: 'External Payroll Integration Status',
      payrollNotConfigured:
        'External payroll connector is not configured. Use signed CSV/JSON payroll export and manual payout tracking until configured in Bonus Settings.',
      payrollConfigured: 'External payroll connector configured for structured export handoff.',
      redemptionCodeLabel: 'Redemption Code',
      ledgerCreditedLabel: 'Credited to FocusCoins Ledger',
      noApprovedReady: 'No approved recommendations awaiting distribution.',
      noDistributionsYet: 'No bonus rewards have been distributed yet.',
      complianceNotice:
        'Payroll disbursement, taxation, and employment-law filings remain governed by your organization’s approved payroll processes.',
    },
    reports: {
      heading: 'Reports, Forecast & Audit History',
      subtitle:
        'Analyze bonus distribution, utilization, department performance, pending verifications, and projected annual spend.',
      startMonth: 'From Month',
      endMonth: 'To Month',
      rewardTypeFilter: 'Reward Type',
      allRewardTypes: 'All Reward Types',
      exportCsvBtn: 'Export CSV',
      exportJsonBtn: 'Export JSON',
      forecastTitle: 'Budget Run-Rate & Forecast',
      monthlyRunRate: 'Avg Monthly Spend',
      projectedQuarter: 'Projected Quarter',
      projectedAnnual: 'Projected Annual',
      annualVariance: 'Annual Cap Variance',
      deptPerfTitle: 'Department Performance & Spend',
      empAchievementTitle: 'Employee Goal Achievement',
      pendingSummaryTitle: 'Pending Approvals Breakdown',
      unverifiedSummaryTitle: 'Unverified Measurements',
      historyTableTitle: 'Historical Reward Allocations',
      auditLogTitle: 'Tamper-Evident Bonus Audit Trail',
    },
    settings: {
      heading: 'Bonus Policy & Governance Settings',
      subtitle:
        'Configure default allocation strategy, approval stages, variance justification thresholds, fairness caps, retention policy, and payroll handoff.',
      defaultStrategy: 'Default Allocation Strategy',
      combinationWeightsTitle: 'Configured Combination Weights (must total 100%)',
      weightGoal: 'Goal Achievement (%)',
      weightImprovement: 'Individual Improvement (%)',
      weightBusiness: 'Business Results (%)',
      approvalWorkflowTitle: 'Approval Workflow Policy',
      requireManagerReview: 'Require Manager Review stage',
      requireHrReview: 'Require HR / Designated Reviewer stage',
      hrReviewersLabel: 'Designated HR Reviewers (optional)',
      requireFinalOwner: 'Final Owner/Admin approval is always required for financial bonuses',
      significantChangePct: 'Mandatory explanation threshold when modifying amount (%)',
      maxAchievementCap: 'Maximum Goal Achievement Cap (%)',
      requireQualReviewer: 'Require designated authorized reviewer for qualitative goals',
      allowFocusCriterion: 'Allow Verified Focus Sessions as an explicit goal criterion',
      retentionDays: 'Financial Audit Retention Policy (days)',
      payrollIntegrationTitle: 'External Payroll Integration Configuration',
      payrollProviderName: 'Payroll Provider Name (e.g. Gusto, HiBob, Hilan)',
      payrollConfiguredToggle: 'External payroll handoff configured',
      payrollWebhookToggle: 'Payroll webhook endpoint provisioned',
      payrollDefaultFormat: 'Default Payroll Export Format',
      payrollNotes: 'Payroll Handoff Notes',
      saveSettingsBtn: 'Save Bonus Settings',
      savedToast: 'Bonus settings saved.',
    },
    employeePortal: {
      sectionTitle: 'My Performance Goals & Approved Rewards',
      sectionSubtitle:
        'Your verified personal and team goals alongside approved corporate bonuses and redemption status.',
      myApprovedRewards: 'Approved Rewards & Bonuses',
      myPerformanceGoals: 'My Assigned Performance Goals',
      approvedCash: 'Approved Cash Bonuses',
      approvedPerks: 'Approved Catalog Rewards',
      focusCoinsAwarded: 'Bonus FocusCoins',
      weightedCompletion: 'Verified Goal Score',
      noApprovedRewardsYet: 'No approved goal-based bonuses have been issued yet.',
      noBonusGoalsYet: 'No bonus performance goals are assigned to you for this period.',
      eligibilityLabel: 'Eligibility & Basis',
      conditionsLabel: 'Redemption Conditions',
      expiresLabel: 'Expires',
      redemptionCode: 'Code',
      excusedBadge: 'Excused (No Penalty)',
      privacyNote: 'Visible only to you and authorized reviewers.',
    },
    enums: {
      strategies: {
        goal_achievement: 'Goal Achievement',
        individual_improvement: 'Individual Improvement',
        business_results: 'Business Results',
        configured_combination: 'Configured Goal Combination',
      },
      rewardTypes: {
        cash: 'Cash Bonus',
        gift_card: 'Gift Card',
        physical_reward: 'Physical Reward',
        focus_coins: 'FocusCoins',
      },
      rolloverPolicies: {
        none: 'No Rollover',
        carry_unused_capped: 'Carry Unused (Capped)',
        carry_unused_full: 'Carry Full Unused Balance',
      },
      categories: {
        sales_revenue: 'Sales & Revenue',
        productivity_output: 'Productivity & Output',
        work_quality: 'Work Quality',
        customer_satisfaction: 'Customer Satisfaction',
        project_completion: 'Project Completion',
        reliability_deadlines: 'Reliability & Deadlines',
        verified_focus_sessions: 'Verified Focus Sessions',
        personal_improvement: 'Personal Improvement',
        custom: 'Custom Goal',
      },
      scopes: {
        individual: 'Individual Employee',
        team: 'Team',
        department: 'Department',
        organization: 'Organization-Wide',
      },
      modes: {
        quantitative: 'Quantitative',
        qualitative: 'Qualitative (Reviewed)',
      },
      measurementTypes: {
        currency: 'Currency Amount',
        percentage: 'Percentage (%)',
        count: 'Count / Units',
        score: 'Score / Rating',
        focus_minutes: 'Verified Focus Minutes',
        milestone: 'Milestone Completion',
        custom: 'Custom Metric',
      },
      dataSources: {
        manual: 'Verified Manual Entry',
        focus_sessions: 'Verified FOCUS Sessions',
        qualitative_review: 'Qualitative Reviewer Rubric',
        external_verified: 'Verified External Report',
      },
      verificationStatuses: {
        unverified: 'Unverified',
        pending_verification: 'Pending Verification',
        verified: 'Verified',
        rejected: 'Rejected',
        needs_revision: 'Needs Revision',
      },
      goalStatuses: {
        draft: 'Draft',
        active: 'Active',
        completed: 'Completed',
        excused_leave: 'Excused Leave',
        not_applicable: 'Not Applicable',
        archived: 'Archived',
      },
      recommendationStatuses: {
        generated: 'Generated',
        manager_review: 'Manager Review',
        hr_review: 'HR Review',
        final_approval: 'Final Approval',
        approved: 'Approved',
        returned_for_revision: 'Returned for Revision',
        verification_requested: 'Verification Requested',
        rejected: 'Rejected',
        issued: 'Issued',
        completed: 'Completed',
      },
      payoutStatuses: {
        issued: 'Issued',
        payroll_exported: 'Payroll Exported',
        paid: 'Paid',
        fulfillment_pending: 'Fulfillment Pending',
        fulfilled: 'Fulfilled',
        credited: 'Credited',
      },
    },
  },

  he: {
    navLabel: 'ניהול בונוסים',
    pageTitle: 'ניהול בונוסים ותגמולים',
    pageSubtitle:
      'תקציבי תגמול מבוססי יעדים, מדידת ביצועים מאומתת, המלצות בונוס מנומקות ותהליך אישורים רב-שלבי.',
    teamScopedBadge: 'תצוגה מוגבלת לצוות',
    periodLabel: 'תקופה',
    allDepartments: 'כל המחלקות והצוותים',
    refresh: 'רענון',
    saving: 'שומר...',
    cancel: 'ביטול',
    save: 'שמירה',
    close: 'סגירה',
    tabs: {
      dashboard: 'לוח בונוסים',
      budgets: 'ניהול תקציבים',
      goals: 'יעדים וביצועים',
      recommendations: 'המלצות בונוס',
      allocation: 'חלוקת תגמולים',
      approvals: 'מרכז אישורים',
      reports: 'דוחות והיסטוריה',
      settings: 'הגדרות בונוסים',
    },
    kpis: {
      monthlyBudget: 'תקציב תגמולים חודשי',
      allocatedBudget: 'מאושר וחולק',
      pendingApproval: 'ממתין לאישור',
      remainingBudget: 'יתרה זמינה',
      eligibleEmployees: 'עובדים זכאים',
      completedGoals: 'יעדים שהושלמו',
      pendingVerifications: 'ממתינים לאימות',
      focusCoinsPool: 'תקציב FocusCoins לבונוסים',
      utilization: 'ניצול תקציב',
      ofTotal: 'מתוך',
    },
    dashboard: {
      deptAllocationTitle: 'הקצאה וניצול לפי מחלקה',
      deptAllocationSubtitle: 'תקציב מוקצה מול סכומים מאושרים ומחולקים לכל יחידה',
      monthlyTrendTitle: 'מגמת תקציב וחלוקה חודשית',
      monthlyTrendSubtitle: 'השוואת מסגרת התקציב החודשית לתגמולים שחולקו בפועל',
      rewardMixTitle: 'התפלגות תגמולים לפי סוג',
      rewardMixSubtitle: 'בונוס כספי, כרטיסי מתנה, הטבות פיזיות ו-FocusCoins בנפרד',
      emptyTitle: 'טרם הוגדר תקציב בונוסים לתקופה זו',
      emptyBody:
        'התחילו בהגדרת תקציב התגמולים החודשי וביצירת יעדים מדידים לעובדים או לצוותים. כל הנתונים בלוח מחושבים אך ורק ממידע אמיתי ומאומת של הארגון.',
      setupFirstBudgetCta: 'הגדרת תקציב חודשי',
      createFirstGoalCta: 'יצירת יעד ראשון',
      chartEmpty: 'טרם נרשמה פעילות מאומתת לתצוגה זו.',
      quickActionsTitle: 'קיצורי דרך לניהול',
      recentAuditTitle: 'אירועי בקרה וביקורת אחרונים',
      noAuditYet: 'עדיין לא נרשמו פעולות ביומן הבונוסים.',
    },
    budgets: {
      heading: 'ניהול תקציבים ומגבלות',
      subtitle:
        'הגדרת תקרות חודשיות, רבעוניות ושנתיות, סלי תגמול נפרדים, הקצאות למחלקות, תקרות לעובד, מדיניות גלגול והתראות סף.',
      configureBudgetBtn: 'שמירת תקציב חודשי',
      monthlyLimit: 'תקרה כספית חודשית',
      quarterlyLimit: 'תקרה רבעונית (0 = ללא)',
      annualLimit: 'תקרה שנתית (0 = ללא)',
      rolloverPolicy: 'מדיניות גלגול יתרה',
      rolloverCap: 'תקרת גלגול',
      rolledOverNote: 'הועבר מהחודש הקודם',
      cashPool: 'סל בונוס כספי',
      giftCardsPool: 'סל כרטיסי מתנה',
      physicalPool: 'סל הטבות פיזיות',
      focusCoinsPoolLabel: 'סל FocusCoins (נפרד)',
      focusCoinsSeparateNote:
        'מטבעות FocusCoins מנוהלים בנפרד ואינם מעורבבים לעולם עם יתרות כספיות.',
      employeeMin: 'מינימום לעובד',
      employeeMax: 'מקסימום לעובד',
      employeeMaxCoins: 'מקסימום FocusCoins לעובד',
      warningThreshold: 'התראת אזהרה (%)',
      criticalThreshold: 'התראה קריטית (%)',
      reserved: 'שמור בתהליך',
      approved: 'מאושר',
      distributed: 'חולק',
      remaining: 'נותר',
      deptAllocationsTitle: 'הקצאות תקציב למחלקות וצוותים',
      deptAllocationsSubtitle:
        'הקצאת תתי-תקציבים לצוותים ולמחלקות הקיימים. השרת אוכף את תקרות הסלים.',
      saveAllocationBtn: 'שמירת הקצאה',
      noBudgetForMonth: 'יש ליצור תקציב חודשי למעלה לפני הקצאת תקציבים למחלקות.',
      notes: 'הערות מדיניות תקציב',
      employeeMaxOverride: 'תקרה מותאמת לעובד',
    },
    goals: {
      heading: 'מנוע יעדים וביצועים',
      subtitle:
        'הגדרת יעדים כמותיים ואיכותיים, תיעוד ראיות מאומתות, סנכרון מפגשי מיקוד מאומתים לפי הגדרה ושקיפות מלאה בחישוב המשוקלל.',
      createGoalBtn: 'יעד חדש',
      goalName: 'שם היעד',
      description: 'תיאור',
      category: 'קטגוריה',
      mode: 'אופן מדידה',
      scope: 'היקף',
      assigneeEmployee: 'עובד משויך',
      assigneeStructure: 'מחלקה / צוות משויך',
      measurementType: 'סוג מדד',
      unitLabel: 'יחידת מידה (אופציונלי)',
      targetValue: 'ערך יעד',
      weight: 'משקל (1–100)',
      deadline: 'תאריך יעד',
      dataSource: 'מקור נתונים',
      qualitativeMethod: 'שיטת הערכה / מחוון איכותי',
      qualitativeReviewer: 'מעריך מורשה ליעד איכותי',
      managerNotes: 'הערות מנהל פנימיות (מוסתרות מהעובד)',
      recordMeasurementBtn: 'דיווח מדידה',
      syncFocusBtn: 'סנכרון מיקוד מאומת',
      verifyBtn: 'אימות',
      rejectBtn: 'דחייה',
      requestRevisionBtn: 'דרוש תיקון',
      editGoalBtn: 'עריכת יעד',
      changeReasonLabel: 'נימוק ביקורת לשינוי (חובה)',
      excusedReasonLabel: 'סיבת היעדרות מאושרת / התאמה',
      measuredValueLabel: 'ערך שנמדד',
      evidenceSummaryLabel: 'סיכום ראיות / מקור',
      rubricAssessmentLabel: 'פירוט הערכה לפי מחוון',
      performanceBreakdownTitle: 'פירוט שקוף של חישוב ביצועי עובדים',
      performanceBreakdownSubtitle:
        'הציון המשוקלל מחושב ממדידות מאומתות בלבד. נתונים חסרים וחופשה מאושרת מוחרגים ללא קנס.',
      viewBreakdownBtn: 'פירוט חישוב',
      weightedScore: 'ציון משוקלל',
      dataCoverage: 'כיסוי מאומת',
      verifiedGoals: 'יעדים מאומתים',
      missingOrPending: 'ממתין / חסר',
      excusedCount: 'מוחרג ללא קנס',
      formulaLabel: 'נוסחת החישוב',
      revisionHistoryTitle: 'היסטוריית גרסאות יעד (בלתי ניתנת לעריכה)',
      noGoalsEmpty: 'טרם נוצרו יעדי ביצוע לתקופה זו.',
      noMeasurementsPending: 'אין מדידות הממתינות לאימות.',
      pendingVerificationsQueue: 'תור אימות מדידות',
    },
    recommendations: {
      heading: 'המלצות בונוס חכמות',
      subtitle:
        'הפקת הצעות תגמול מנומקות על בסיס עמידה מאומתת ביעדים, אסטרטגיה נבחרת ומגבלות תקציב.',
      advisoryNotice:
        'ההמלצות הן להכוונה בלבד. בונוסים כספיים לעולם אינם מאושרים או מחולקים באופן אוטומטי.',
      strategyLabel: 'אסטרטגיית הקצאה',
      rewardTypeLabel: 'סוג תגמול מוצע',
      catalogItemLabel: 'פריט מקטלוג ההטבות',
      cycleNameLabel: 'שם מחזור (אופציונלי)',
      generateBtn: 'הפקת המלצות',
      employeeCol: 'עובד',
      scoreCol: 'ציון מאומת',
      sourcesCol: 'מקורות מאומתים',
      rewardCol: 'תגמול מומלץ',
      statusCol: 'סטטוס אישור',
      explanationTitle: 'הסבר להמלצה',
      fairnessTitle: 'בדיקות הוגנות ומדיניות',
      warningsTitle: 'התראות אימות ותקרה',
      skippedNotice: 'עובדים שדולגו עקב יעדים חסרים או לא מאומתים',
      emptyTitle: 'טרם הופקו המלצות בונוס',
      emptyBody:
        'יש לאמת לפחות יעד עובד אחד ולוודא שקיים תקציב חודשי פעיל, ולאחר מכן לבחור אסטרטגיה ולהפיק הצעות.',
      inspectBtn: 'בדיקה',
    },
    approvals: {
      heading: 'מרכז אישורים',
      subtitle:
        'תהליך אישור רב-שלבי עם אכיפת הרשאות בצד השרת, בדיקת תקציב, חובת נימוק לשינויים מהותיים ותיעוד ביקורת.',
      approveBtn: 'אישור שלב',
      rejectBtn: 'דחייה',
      returnBtn: 'החזרה לתיקון',
      requestVerificationBtn: 'בקשת אימות נוסף',
      modifyBtn: 'עדכון סכום',
      commentLabel: 'הערת סוקר / נימוק',
      commentRequiredHint:
        'חובה למלא נימוק בעת דחייה, החזרה לתיקון, בקשת אימות או שינוי סכום מהותי.',
      internalNotesLabel: 'הערות ניהול פנימיות',
      modifiedAmountLabel: 'סכום כספי מעודכן',
      modifiedCoinsLabel: 'כמות FocusCoins מעודכנת',
      stageLabel: 'שלב נוכחי',
      historyTitle: 'היסטוריית אישורים',
      noPendingApprovals: 'אין כרגע המלצות הממתינות לאישור.',
      stageManager: 'סקירת מנהל',
      stageHr: 'סקירת משאבי אנוש',
      stageFinal: 'אישור סופי (בעלים / מנהל ארגון)',
      stageApproved: 'מאושר (מוכן לחלוקה)',
      stageClosed: 'סגור',
    },
    allocation: {
      heading: 'חלוקת תגמולים והעברה לשכר',
      subtitle:
        'הנפקת בונוסים שאושרו סופית באופן חד-פעמי לייצוא שכר, מימוש מקטלוג ההטבות או זיכוי FocusCoins.',
      readyToDistributeTitle: 'מאושרים ומוכנים לחלוקה',
      distributedHistoryTitle: 'תגמולים שחולקו',
      issueRewardBtn: 'הנפקת תגמול מאושר',
      exportPayrollCsvBtn: 'ייצוא שכר CSV',
      exportPayrollJsonBtn: 'ייצוא שכר JSON',
      markPaidBtn: 'סימון כשולם',
      markFulfilledBtn: 'סימון כסופק',
      paymentRefPlaceholder: 'אסמכתא / מספר העברה',
      payrollConnectorTitle: 'סטטוס חיבור מערכת שכר חיצונית',
      payrollNotConfigured:
        'חיבור למערכת שכר חיצונית טרם הוגדר. ניתן להשתמש בייצוא CSV/JSON מאובטח ובמעקב תשלום ידני עד להגדרה בהגדרות הבונוסים.',
      payrollConfigured: 'חיבור מערכת השכר מוגדר להעברת קבצי שכר.',
      redemptionCodeLabel: 'קוד מימוש',
      ledgerCreditedLabel: 'זוכה ביומן FocusCoins',
      noApprovedReady: 'אין המלצות מאושרות הממתינות לחלוקה.',
      noDistributionsYet: 'עדיין לא חולקו בונוסים.',
      complianceNotice:
        'תשלומי שכר, ניכוי מס וחובות דיני עבודה מנוהלים באמצעות תהליכי השכר המאושרים של הארגון.',
    },
    reports: {
      heading: 'דוחות, תחזית והיסטוריית ביקורת',
      subtitle:
        'ניתוח חלוקת בונוסים, ניצול תקציב, ביצועי מחלקות, מדידות ממתינות לאימות ותחזית הוצאה שנתית.',
      startMonth: 'מחודש',
      endMonth: 'עד חודש',
      rewardTypeFilter: 'סוג תגמול',
      allRewardTypes: 'כל סוגי התגמול',
      exportCsvBtn: 'ייצוא CSV',
      exportJsonBtn: 'ייצוא JSON',
      forecastTitle: 'קצב הוצאה ותחזית תקציב',
      monthlyRunRate: 'ממוצע הוצאה חודשי',
      projectedQuarter: 'תחזית רבעונית',
      projectedAnnual: 'תחזית שנתית',
      annualVariance: 'פער מול תקרה שנתית',
      deptPerfTitle: 'ביצועי מחלקות וחלוקה',
      empAchievementTitle: 'עמידת עובדים ביעדים',
      pendingSummaryTitle: 'פירוט אישורים ממתינים',
      unverifiedSummaryTitle: 'מדידות לא מאומתות',
      historyTableTitle: 'היסטוריית חלוקת תגמולים',
      auditLogTitle: 'יומן ביקורת בונוסים מאובטח',
    },
    settings: {
      heading: 'הגדרות מדיניות בונוסים',
      subtitle:
        'ניהול אסטרטגיית ברירת מחדל, שלבי אישור, סף חובת נימוק, תקרת השגה, מדיניות שמירה והגדרות שכר.',
      defaultStrategy: 'אסטרטגיית הקצאה כברירת מחדל',
      combinationWeightsTitle: 'משקולות אסטרטגיה משולבת (סכום 100%)',
      weightGoal: 'עמידה ביעדים (%)',
      weightImprovement: 'שיפור אישי (%)',
      weightBusiness: 'תוצאות עסקיות (%)',
      approvalWorkflowTitle: 'מדיניות סבב אישורים',
      requireManagerReview: 'חובת שלב סקירת מנהל',
      requireHrReview: 'חובת שלב סקירת משאבי אנוש / סוקר ייעודי',
      hrReviewersLabel: 'סוקרי משאבי אנוש מורשים (אופציונלי)',
      requireFinalOwner: 'אישור סופי של בעל עסק או מנהל ארגון נדרש תמיד עבור בונוסים כספיים',
      significantChangePct: 'סף שינוי סכום המחייב נימוק כתוב (%)',
      maxAchievementCap: 'תקרת אחוז השגת יעד מרבית (%)',
      requireQualReviewer: 'חובת הגדרת מעריך מורשה ליעדים איכותיים',
      allowFocusCriterion: 'אפשר שילוב מפגשי מיקוד מאומתים כקריטריון יעד מפורש',
      retentionDays: 'מדיניות שמירת רשומות פיננסיות (ימים)',
      payrollIntegrationTitle: 'תצורת חיבור למערכת שכר חיצונית',
      payrollProviderName: 'שם ספק השכר (למשל חילן, מלם, HiBob)',
      payrollConfiguredToggle: 'חיבור מערכת שכר הוגדר',
      payrollWebhookToggle: 'נקודת קצה לשכר הוגדרה',
      payrollDefaultFormat: 'פורמט ייצוא שכר ברירת מחדל',
      payrollNotes: 'הערות העברה לשכר',
      saveSettingsBtn: 'שמירת הגדרות בונוסים',
      savedToast: 'הגדרות הבונוסים נשמרו בהצלחה.',
    },
    employeePortal: {
      sectionTitle: 'היעדים והתגמולים המאושרים שלי',
      sectionSubtitle:
        'היעדים האישיים והצוותיים המאומתים שלך לצד בונוסים ותגמולים שאושרו וסטטוס המימוש.',
      myApprovedRewards: 'תגמולים ובונוסים מאושרים',
      myPerformanceGoals: 'יעדי הביצוע שלי',
      approvedCash: 'בונוסים כספיים מאושרים',
      approvedPerks: 'הטבות קטלוג מאושרות',
      focusCoinsAwarded: 'בונוס FocusCoins',
      weightedCompletion: 'ציון יעדים מאומת',
      noApprovedRewardsYet: 'עדיין לא אושרו תגמולי בונוס לתקופה זו.',
      noBonusGoalsYet: 'אין יעדי בונוס משויכים אליך לתקופה זו.',
      eligibilityLabel: 'בסיס הזכאות',
      conditionsLabel: 'תנאי מימוש',
      expiresLabel: 'תוקף',
      redemptionCode: 'קוד',
      excusedBadge: 'מוחרג (ללא פגיעה)',
      privacyNote: 'מוצג לך ולסוקרים מורשים בלבד.',
    },
    enums: {
      strategies: {
        goal_achievement: 'עמידה ביעדים',
        individual_improvement: 'שיפור אישי',
        business_results: 'תוצאות עסקיות',
        configured_combination: 'שילוב יעדים מוגדר',
      },
      rewardTypes: {
        cash: 'בונוס כספי',
        gift_card: 'כרטיס מתנה',
        physical_reward: 'הטבה פיזית',
        focus_coins: 'FocusCoins',
      },
      rolloverPolicies: {
        none: 'ללא גלגול יתרה',
        carry_unused_capped: 'גלגול יתרה עם תקרה',
        carry_unused_full: 'גלגול יתרה מלאה',
      },
      categories: {
        sales_revenue: 'מכירות והכנסות',
        productivity_output: 'תפוקה ויעילות',
        work_quality: 'איכות עבודה',
        customer_satisfaction: 'שביעות רצון לקוחות',
        project_completion: 'השלמת פרויקטים',
        reliability_deadlines: 'עמידה בזמנים ואמינות',
        verified_focus_sessions: 'מפגשי מיקוד מאומתים',
        personal_improvement: 'שיפור אישי',
        custom: 'יעד ארגוני מותאם',
      },
      scopes: {
        individual: 'עובד אישי',
        team: 'צוות',
        department: 'מחלקה',
        organization: 'כלל הארגון',
      },
      modes: {
        quantitative: 'כמותי',
        qualitative: 'איכותי (בהערכה מבוקרת)',
      },
      measurementTypes: {
        currency: 'סכום כספי',
        percentage: 'אחוז (%)',
        count: 'כמות / יחידות',
        score: 'ציון / דירוג',
        focus_minutes: 'דקות מיקוד מאומתות',
        milestone: 'אבן דרך',
        custom: 'מדד מותאם',
      },
      dataSources: {
        manual: 'הזנה ידנית מאומתת',
        focus_sessions: 'מפגשי FOCUS מאומתים',
        qualitative_review: 'מחוון הערכה איכותית',
        external_verified: 'דוח חיצוני מאומת',
      },
      verificationStatuses: {
        unverified: 'לא מאומת',
        pending_verification: 'ממתין לאימות',
        verified: 'מאומת',
        rejected: 'נדחה',
        needs_revision: 'דרוש תיקון',
      },
      goalStatuses: {
        draft: 'טיוטה',
        active: 'פעיל',
        completed: 'הושלם',
        excused_leave: 'חופשה / היעדרות מאושרת',
        not_applicable: 'לא רלוונטי',
        archived: 'בארכיון',
      },
      recommendationStatuses: {
        generated: 'הופק',
        manager_review: 'בסקירת מנהל',
        hr_review: 'בסקירת משאבי אנוש',
        final_approval: 'ממתין לאישור סופי',
        approved: 'מאושר',
        returned_for_revision: 'הוחזר לתיקון',
        verification_requested: 'נדרש אימות נוסף',
        rejected: 'נדחה',
        issued: 'הונפק',
        completed: 'הושלם',
      },
      payoutStatuses: {
        issued: 'הונפק',
        payroll_exported: 'יוצא לשכר',
        paid: 'שולם',
        fulfillment_pending: 'ממתין לאספקה',
        fulfilled: 'סופק',
        credited: 'זוכה',
      },
    },
  },

  ka: {
    navLabel: 'ბონუსები',
    pageTitle: 'ბონუსების მართვა',
    pageSubtitle:
      'მიზნებზე დაფუძნებული ბიუჯეტები, დადასტურებული შესრულების შეფასება, გამჭვირვალე რეკომენდაციები და მრავალეტაპიანი დამტკიცება.',
    teamScopedBadge: 'გუნდის ფარგლები',
    periodLabel: 'პერიოდი',
    allDepartments: 'ყველა დეპარტამენტი და გუნდი',
    refresh: 'განახლება',
    saving: 'ინახება...',
    cancel: 'გაუქმება',
    save: 'შენახვა',
    close: 'დახურვა',
    tabs: {
      dashboard: 'მიმოხილვა',
      budgets: 'ბიუჯეტები',
      goals: 'მიზნები და შედეგები',
      recommendations: 'რეკომენდაციები',
      allocation: 'განაწილება',
      approvals: 'დამტკიცების ცენტრი',
      reports: 'რეპორტები და ისტორია',
      settings: 'პარამეტრები',
    },
    kpis: {
      monthlyBudget: 'თვიური ბიუჯეტი',
      allocatedBudget: 'დამტკიცებული და გაცემული',
      pendingApproval: 'დამტკიცების მოლოდინში',
      remainingBudget: 'დარჩენილი ბიუჯეტი',
      eligibleEmployees: 'უფლებამოსილი თანამშრომლები',
      completedGoals: 'შესრულებული მიზნები',
      pendingVerifications: 'დადასტურების მოლოდინში',
      focusCoinsPool: 'FocusCoins ბონუს ფონდი',
      utilization: 'ათვისება',
      ofTotal: 'სულ:',
    },
    dashboard: {
      deptAllocationTitle: 'დეპარტამენტების განაწილება',
      deptAllocationSubtitle: 'გამოყოფილი ბიუჯეტი დამტკიცებულ და გაცემულ ჯილდოებთან მიმართებით',
      monthlyTrendTitle: 'თვიური ბიუჯეტისა და გაცემის ტრენდი',
      monthlyTrendSubtitle: 'ისტორიული ბიუჯეტი რეალურ გაცემულ ბონუსებთან შედარებით',
      rewardMixTitle: 'ჯილდოების განაწილება ტიპის მიხედვით',
      rewardMixSubtitle: 'ფულადი ბონუსი, სასაჩუქრე ბარათი, ფიზიკური ჯილდო და ცალკე FocusCoins',
      emptyTitle: 'ამ პერიოდისთვის ბონუსის ბიუჯეტი ჯერ არ არის განსაზღვრული',
      emptyBody:
        'დაიწყეთ თვიური ბიუჯეტის განსაზღვრით და თანამშრომლებისთვის გაზომვადი მიზნების შექმნით. ყველა მაჩვენებელი ითვლება მხოლოდ რეალური დადასტურებული მონაცემებიდან.',
      setupFirstBudgetCta: 'თვიური ბიუჯეტის შექმნა',
      createFirstGoalCta: 'პირველი მიზნის შექმნა',
      chartEmpty: 'ამ ხედისთვის დადასტურებული აქტივობა ჯერ არ არის.',
      quickActionsTitle: 'სწრაფი მოქმედებები',
      recentAuditTitle: 'ბოლო აუდიტის ჩანაწერები',
      noAuditYet: 'ბონუსების აუდიტის ჩანაწერები ჯერ არ არის.',
    },
    budgets: {
      heading: 'ბიუჯეტის მართვა',
      subtitle:
        'თვიური, კვარტალური და წლიური ლიმიტები, ჯილდოს ტიპების ფონდები, დეპარტამენტის განაწილება, თანამშრომლის ლიმიტები და გაფრთხილებები.',
      configureBudgetBtn: 'ბიუჯეტის შენახვა',
      monthlyLimit: 'თვიური ფულადი ლიმიტი',
      quarterlyLimit: 'კვარტალური ლიმიტი (0 = შეუზღუდავი)',
      annualLimit: 'წლიური ლიმიტი (0 = შეუზღუდავი)',
      rolloverPolicy: 'ნაშთის გადატანის წესი',
      rolloverCap: 'გადატანის ლიმიტი',
      rolledOverNote: 'გადმოტანილი წინა თვიდან',
      cashPool: 'ფულადი ბონუსის ფონდი',
      giftCardsPool: 'სასაჩუქრე ბარათების ფონდი',
      physicalPool: 'ფიზიკური ჯილდოების ფონდი',
      focusCoinsPoolLabel: 'FocusCoins ფონდი (ცალკე)',
      focusCoinsSeparateNote:
        'FocusCoins იმართება ცალკე რეესტრში და არასოდეს ერევა ფულად ბალანსთან.',
      employeeMin: 'მინ. ჯილდო / თანამშრომელზე',
      employeeMax: 'მაქს. ჯილდო / თანამშრომელზე',
      employeeMaxCoins: 'მაქს. FocusCoins / თანამშრომელზე',
      warningThreshold: 'გაფრთხილების ზღვარი (%)',
      criticalThreshold: 'კრიტიკული ზღვარი (%)',
      reserved: 'დაჯავშნილი',
      approved: 'დამტკიცებული',
      distributed: 'გაცემული',
      remaining: 'დარჩენილი',
      deptAllocationsTitle: 'დეპარტამენტის და გუნდის განაწილება',
      deptAllocationsSubtitle:
        'გამოყავით ბიუჯეტი არსებულ გუნდებზე. სერვერი აკონტროლებს ლიმიტებს.',
      saveAllocationBtn: 'განაწილების შენახვა',
      noBudgetForMonth: 'ჯერ შექმენით თვიური ბიუჯეტი.',
      notes: 'ბიუჯეტის შენიშვნები',
      employeeMaxOverride: 'ინდივიდუალური მაქს. ლიმიტი',
    },
    goals: {
      heading: 'მიზნებისა და შესრულების ძრავა',
      subtitle:
        'შექმენით რაოდენობრივი და ხარისხობრივი მიზნები, დაადასტურეთ გაზომვები და ნახეთ გამჭვირვალე შეწონილი გამოთვლა.',
      createGoalBtn: 'ახალი მიზანი',
      goalName: 'მიზნის სახელი',
      description: 'აღწერა',
      category: 'კატეგორია',
      mode: 'შეფასების ტიპი',
      scope: 'მასშტაბი',
      assigneeEmployee: 'თანამშრომელი',
      assigneeStructure: 'დეპარტამენტი / გუნდი',
      measurementType: 'გაზომვის ერთეული',
      unitLabel: 'ერთეულის აღნიშვნა',
      targetValue: 'სამიზნე მნიშვნელობა',
      weight: 'წონა (1–100)',
      deadline: 'ვადა',
      dataSource: 'მონაცემთა წყარო',
      qualitativeMethod: 'ხარისხობრივი შეფასების მეთოდი',
      qualitativeReviewer: 'უფლებამოსილი შემფასებელი',
      managerNotes: 'მენეჯერის კონფიდენციალური შენიშვნა',
      recordMeasurementBtn: 'გაზომვის ჩაწერა',
      syncFocusBtn: 'ფოკუსის სინქრონიზაცია',
      verifyBtn: 'დადასტურება',
      rejectBtn: 'უარყოფა',
      requestRevisionBtn: 'გადახედვა',
      editGoalBtn: 'რედაქტირება',
      changeReasonLabel: 'ცვლილების აუდიტის მიზეზი (სავალდებულო)',
      excusedReasonLabel: 'შვებულების / გამონაკლისის მიზეზი',
      measuredValueLabel: 'გაზომილი შედეგი',
      evidenceSummaryLabel: 'მტკიცებულების მოკლე აღწერა',
      rubricAssessmentLabel: 'შეფასების კრიტერიუმის აღწერა',
      performanceBreakdownTitle: 'შესრულების გამჭვირვალე გამოთვლა',
      performanceBreakdownSubtitle:
        'შეწონილი შედეგი ითვლება მხოლოდ დადასტურებული გაზომვებიდან. არარსებული მონაცემები და შვებულება არ ისჯება.',
      viewBreakdownBtn: 'გამოთვლის დეტალები',
      weightedScore: 'შეწონილი ქულა',
      dataCoverage: 'დაფარვა',
      verifiedGoals: 'დადასტურებული',
      missingOrPending: 'მოლოდინში / აკლია',
      excusedCount: 'საპატიო',
      formulaLabel: 'გამოთვლის ფორმულა',
      revisionHistoryTitle: 'მიზნის ცვლილებების ისტორია',
      noGoalsEmpty: 'ამ პერიოდისთვის მიზნები ჯერ არ შექმნილა.',
      noMeasurementsPending: 'დადასტურების მოლოდინში გაზომვები არ არის.',
      pendingVerificationsQueue: 'დადასტურების რიგი',
    },
    recommendations: {
      heading: 'ბონუსების რეკომენდაციები',
      subtitle:
        'გამჭვირვალე წინადადებების გენერირება დადასტურებული მიზნების, არჩეული სტრატეგიისა და ბიუჯეტის საფუძველზე.',
      advisoryNotice:
        'რეკომენდაციები მხოლოდ სარეკომენდაციო ხასიათისაა. ფულადი ბონუსები არასოდეს მტკიცდება ავტომატურად.',
      strategyLabel: 'განაწილების სტრატეგია',
      rewardTypeLabel: 'შეთავაზებული ჯილდოს ტიპი',
      catalogItemLabel: 'კატალოგის ჯილდო',
      cycleNameLabel: 'ციკლის სახელი (არასავალდებულო)',
      generateBtn: 'რეკომენდაციების შექმნა',
      employeeCol: 'თანამშრომელი',
      scoreCol: 'დადასტურებული ქულა',
      sourcesCol: 'წყაროები',
      rewardCol: 'რეკომენდებული ჯილდო',
      statusCol: 'სტატუსი',
      explanationTitle: 'რეკომენდაციის განმარტება',
      fairnessTitle: 'სამართლიანობის შემოწმება',
      warningsTitle: 'გაფრთხილებები',
      skippedNotice: 'გამოტოვებული თანამშრომლები დაუდასტურებელი მიზნების გამო',
      emptyTitle: 'რეკომენდაციები ჯერ არ შექმნილა',
      emptyBody:
        'დაადასტურეთ მინიმუმ ერთი მიზანი, შექმენით თვიური ბიუჯეტი და აირჩიეთ სტრატეგია.',
      inspectBtn: 'დეტალები',
    },
    approvals: {
      heading: 'დამტკიცების ცენტრი',
      subtitle:
        'მრავალეტაპიანი განხილვა სერვერული უფლებების კონტროლით, ბიუჯეტის შემოწმებით და უცვლელი აუდიტით.',
      approveBtn: 'ეტაპის დამტკიცება',
      rejectBtn: 'უარყოფა',
      returnBtn: 'დაბრუნება',
      requestVerificationBtn: 'დამატებითი შემოწმება',
      modifyBtn: 'თანხის შეცვლა',
      commentLabel: 'კომენტარი / დასაბუთება',
      commentRequiredHint:
        'სავალდებულოა უარყოფის, დაბრუნების ან მნიშვნელოვანი ცვლილების დროს.',
      internalNotesLabel: 'შიდა შენიშვნები',
      modifiedAmountLabel: 'შეცვლილი თანხა',
      modifiedCoinsLabel: 'შეცვლილი FocusCoins',
      stageLabel: 'მიმდინარე ეტაპი',
      historyTitle: 'დამტკიცებების ისტორია',
      noPendingApprovals: 'დამტკიცების მოლოდინში რეკომენდაციები არ არის.',
      stageManager: 'მენეჯერის განხილვა',
      stageHr: 'HR განხილვა',
      stageFinal: 'საბოლოო დამტკიცება',
      stageApproved: 'დამტკიცებულია',
      stageClosed: 'დახურულია',
    },
    allocation: {
      heading: 'ჯილდოების განაწილება და გაცემა',
      subtitle:
        'დამტკიცებული ბონუსების ერთჯერადი გაცემა სახელფასო ექსპორტში, კატალოგში ან FocusCoins რეესტრში.',
      readyToDistributeTitle: 'დამტკიცებული და გასაცემი',
      distributedHistoryTitle: 'გაცემული ჯილდოები',
      issueRewardBtn: 'ჯილდოს გაცემა',
      exportPayrollCsvBtn: 'სახელფასო CSV',
      exportPayrollJsonBtn: 'სახელფასო JSON',
      markPaidBtn: 'გადახდილად მონიშვნა',
      markFulfilledBtn: 'შესრულებულად მონიშვნა',
      paymentRefPlaceholder: 'გადახდის ნომერი',
      payrollConnectorTitle: 'გარე სახელფასო ინტეგრაციის სტატუსი',
      payrollNotConfigured:
        'გარე სახელფასო კონექტორი ჯერ არ არის კონფიგურირებული. გამოიყენეთ CSV/JSON ექსპორტი და ხელით სტატუსის მართვა.',
      payrollConfigured: 'გარე სახელფასო ინტეგრაცია კონფიგურირებულია.',
      redemptionCodeLabel: 'კოდი',
      ledgerCreditedLabel: 'დაირიცხა FocusCoins-ში',
      noApprovedReady: 'გასაცემი დამტკიცებული ჯილდოები არ არის.',
      noDistributionsYet: 'ბონუსები ჯერ არ გაცემულა.',
      complianceNotice:
        'ხელფასების გადარიცხვა და საგადასახადო ვალდებულებები ხორციელდება ორგანიზაციის დამტკიცებული პროცესებით.',
    },
    reports: {
      heading: 'რეპორტები, პროგნოზი და ისტორია',
      subtitle:
        'ბონუსების განაწილების, ბიუჯეტის ათვისების, გუნდების შედეგებისა და პროგნოზის ანალიზი.',
      startMonth: 'საწყისი თვე',
      endMonth: 'საბოლოო თვე',
      rewardTypeFilter: 'ჯილდოს ტიპი',
      allRewardTypes: 'ყველა ტიპი',
      exportCsvBtn: 'CSV ექსპორტი',
      exportJsonBtn: 'JSON ექსპორტი',
      forecastTitle: 'ბიუჯეტის პროგნოზი',
      monthlyRunRate: 'საშუალო თვიური ხარჯი',
      projectedQuarter: 'კვარტალური პროგნოზი',
      projectedAnnual: 'წლიური პროგნოზი',
      annualVariance: 'წლიური ლიმიტის სხვაობა',
      deptPerfTitle: 'დეპარტამენტების შედეგები',
      empAchievementTitle: 'თანამშრომლების შედეგები',
      pendingSummaryTitle: 'მოლოდინში არსებული დამტკიცებები',
      unverifiedSummaryTitle: 'დაუდასტურებელი გაზომვები',
      historyTableTitle: 'განაწილების ისტორია',
      auditLogTitle: 'ბონუსების აუდიტის ჟურნალი',
    },
    settings: {
      heading: 'ბონუს პოლიტიკის პარამეტრები',
      subtitle:
        'სტრატეგიის, დამტკიცების ეტაპების, ზღვრების, შენახვის ვადის და სახელფასო ინტეგრაციის მართვა.',
      defaultStrategy: 'ნაგულისხმევი სტრატეგია',
      combinationWeightsTitle: 'კომბინირებული წონები (ჯამი 100%)',
      weightGoal: 'მიზნის შესრულება (%)',
      weightImprovement: 'პირადი გაუმჯობესება (%)',
      weightBusiness: 'ბიზნეს შედეგები (%)',
      approvalWorkflowTitle: 'დამტკიცების პროცესი',
      requireManagerReview: 'მენეჯერის განხილვის ეტაპი',
      requireHrReview: 'HR / სპეციალური შემფასებლის ეტაპი',
      hrReviewersLabel: 'HR შემფასებლები (არასავალდებულო)',
      requireFinalOwner: 'ფულადი ბონუსებისთვის საბოლოო დამტკიცება ყოველთვის სავალდებულოა',
      significantChangePct: 'თანხის ცვლილების დასაბუთების ზღვარი (%)',
      maxAchievementCap: 'მიზნის მაქსიმალური შესრულების ლიმიტი (%)',
      requireQualReviewer: 'ხარისხობრივი მიზნისთვის უფლებამოსილი შემფასებელი',
      allowFocusCriterion: 'დადასტურებული ფოკუს სესიების დაშვება მიზნის კრიტერიუმად',
      retentionDays: 'ფინანსური ჩანაწერების შენახვის ვადა (დღე)',
      payrollIntegrationTitle: 'გარე სახელფასო ინტეგრაცია',
      payrollProviderName: 'სახელფასო პროვაიდერის სახელი',
      payrollConfiguredToggle: 'გარე კონექტორი კონფიგურირებულია',
      payrollWebhookToggle: 'Webhook დაყენებულია',
      payrollDefaultFormat: 'ნაგულისხმევი ექსპორტის ფორმატი',
      payrollNotes: 'შენიშვნები',
      saveSettingsBtn: 'პარამეტრების შენახვა',
      savedToast: 'ბონუსების პარამეტრები შენახულია.',
    },
    employeePortal: {
      sectionTitle: 'ჩემი მიზნები და დამტკიცებული ჯილდოები',
      sectionSubtitle:
        'თქვენი დადასტურებული მიზნები, დამტკიცებული ბონუსები და გაცემის სტატუსი.',
      myApprovedRewards: 'დამტკიცებული ჯილდოები და ბონუსები',
      myPerformanceGoals: 'ჩემი შესრულების მიზნები',
      approvedCash: 'დამტკიცებული ფულადი ბონუსი',
      approvedPerks: 'დამტკიცებული კატალოგის ჯილდოები',
      focusCoinsAwarded: 'ბონუს FocusCoins',
      weightedCompletion: 'შეწონილი შედეგი',
      noApprovedRewardsYet: 'დამტკიცებული ბონუსები ჯერ არ გაცემულა.',
      noBonusGoalsYet: 'ამ პერიოდისთვის ბონუს მიზნები არ გაქვთ მინიჭებული.',
      eligibilityLabel: 'საფუძველი',
      conditionsLabel: 'გამოყენების პირობები',
      expiresLabel: 'ვადა',
      redemptionCode: 'კოდი',
      excusedBadge: 'საპატიო (ჯარიმის გარეშე)',
      privacyNote: 'ხილულია მხოლოდ თქვენთვის და უფლებამოსილი შემფასებლებისთვის.',
    },
    enums: {
      strategies: {
        goal_achievement: 'მიზნის შესრულება',
        individual_improvement: 'პირადი გაუმჯობესება',
        business_results: 'ბიზნეს შედეგები',
        configured_combination: 'კომბინირებული სტრატეგია',
      },
      rewardTypes: {
        cash: 'ფულადი ბონუსი',
        gift_card: 'სასაჩუქრე ბარათი',
        physical_reward: 'ფიზიკური ჯილდო',
        focus_coins: 'FocusCoins',
      },
      rolloverPolicies: {
        none: 'გადატანის გარეშე',
        carry_unused_capped: 'შეზღუდული გადატანა',
        carry_unused_full: 'სრული გადატანა',
      },
      categories: {
        sales_revenue: 'გაყიდვები და შემოსავალი',
        productivity_output: 'პროდუქტიულობა',
        work_quality: 'მუშაობის ხარისხი',
        customer_satisfaction: 'მომხმარებლის კმაყოფილება',
        project_completion: 'პროექტის დასრულება',
        reliability_deadlines: 'ვადების დაცვა',
        verified_focus_sessions: 'დადასტურებული ფოკუს სესიები',
        personal_improvement: 'პირადი განვითარება',
        custom: 'მორგებული მიზანი',
      },
      scopes: {
        individual: 'ინდივიდუალური',
        team: 'გუნდი',
        department: 'დეპარტამენტი',
        organization: 'ორგანიზაცია',
      },
      modes: {
        quantitative: 'რაოდენობრივი',
        qualitative: 'ხარისხობრივი',
      },
      measurementTypes: {
        currency: 'თანხა',
        percentage: 'პროცენტი (%)',
        count: 'რაოდენობა',
        score: 'ქულა',
        focus_minutes: 'ფოკუს წუთები',
        milestone: 'ეტაპი',
        custom: 'მორგებული',
      },
      dataSources: {
        manual: 'ხელით დადასტურებული',
        focus_sessions: 'FOCUS სესიები',
        qualitative_review: 'ხარისხობრივი შეფასება',
        external_verified: 'გარე ანგარიში',
      },
      verificationStatuses: {
        unverified: 'დაუდასტურებელი',
        pending_verification: 'შემოწმებაშია',
        verified: 'დადასტურებულია',
        rejected: 'უარყოფილია',
        needs_revision: 'საჭიროებს შესწორებას',
      },
      goalStatuses: {
        draft: 'დრაფტი',
        active: 'აქტიური',
        completed: 'დასრულებული',
        excused_leave: 'საპატიო შვებულება',
        not_applicable: 'არ ვრცელდება',
        archived: 'არქივი',
      },
      recommendationStatuses: {
        generated: 'შექმნილი',
        manager_review: 'მენეჯერის განხილვაში',
        hr_review: 'HR განხილვაში',
        final_approval: 'საბოლოო დამტკიცებაზე',
        approved: 'დამტკიცებული',
        returned_for_revision: 'დაბრუნებული',
        verification_requested: 'ითხოვს შემოწმებას',
        rejected: 'უარყოფილი',
        issued: 'გაცემული',
        completed: 'დასრულებული',
      },
      payoutStatuses: {
        issued: 'გაცემული',
        payroll_exported: 'ექსპორტირებული',
        paid: 'გადახდილი',
        fulfillment_pending: 'მიწოდების მოლოდინში',
        fulfilled: 'შესრულებული',
        credited: 'დარიცხული',
      },
    },
  },
};

export function formatBonusMoney(amount: number, currency: string, locale: Locale): string {
  const loc = locale === 'he' ? 'he-IL' : locale === 'ka' ? 'ka-GE' : 'en-US';
  try {
    return new Intl.NumberFormat(loc, {
      style: 'currency',
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${amount.toLocaleString(loc)} ${currency}`;
  }
}
