import type { LocaleCode } from './types';
import type {
  CompetitiveGoalAssignmentStatus,
  CompetitiveGoalDistributionMode,
} from '../server/competitiveGoalTypes';

export interface CompetitiveGoalsCopy {
  navLabel: string;
  pageTitle: string;
  pageSubtitle: string;
  createGoalBtn: string;
  refreshBtn: string;
  loading: string;
  privacyWallTitle: string;
  privacyWallBody: string;
  tabs: {
    myGoals: string;
    managerDashboard: string;
    reviewQueue: string;
    rankings: string;
    coinHistory: string;
  };
  kpis: {
    activeGoals: string;
    pendingReview: string;
    avgCompletionTime: string;
    avgQualityScore: string;
    onTimeRate: string;
    coinsIssued: string;
    onTimeLabel: string;
    lateLabel: string;
  };
  statuses: Record<CompetitiveGoalAssignmentStatus, string>;
  modes: Record<CompetitiveGoalDistributionMode, string>;
  actions: {
    startGoal: string;
    pauseGoal: string;
    resumeGoal: string;
    completeGoalBtn: string;
    resubmitGoalBtn: string;
    reviewBtn: string;
    deleteGoal: string;
    cancel: string;
    save: string;
    confirmSubmit: string;
    approve: string;
    requestCorrections: string;
    reject: string;
    openEvidence: string;
  };
  fields: {
    title: string;
    description: string;
    requirements: string;
    qualityStandards: string;
    completionCriteria: string;
    comparisonGroupKey: string;
    comparisonGroupHint: string;
    deadline: string;
    assignmentScope: string;
    scopeIndividual: string;
    scopeMulti: string;
    scopeTeam: string;
    selectEmployees: string;
    selectTeam: string;
    distributionMode: string;
    weightsTitle: string;
    weightsSumLabel: string;
    weightsSumError: string;
    qualityWeight: string;
    speedWeight: string;
    deadlineWeight: string;
    rewardsTitle: string;
    baseCoins: string;
    maxQualityBonus: string;
    maxSpeedBonus: string;
    deadlineBonus: string;
    rank1Bonus: string;
    rank2Bonus: string;
    rank3Bonus: string;
    minQualityForSpeed: string;
    expectedDurationMin: string;
    allowPause: string;
    pauseReason: string;
    submissionNote: string;
    evidenceUrl: string;
    qualityScore: string;
    reviewerNotes: string;
  };
  labels: {
    assignedAt: string;
    startedAt: string;
    submittedAt: string;
    deadlineAt: string;
    totalElapsed: string;
    activeWorking: string;
    pausedTime: string;
    potentialReward: string;
    rewardBreakdown: string;
    base: string;
    qualityBonus: string;
    speedBonus: string;
    deadlineBonus: string;
    rankingBonus: string;
    totalCoins: string;
    finalScore: string;
    rank: string;
    onTime: string;
    late: string;
    notStarted: string;
    noCoinsBeforeApproval: string;
    speedBonusWithheld: string;
    timerStartsOnClick: string;
    pauseIntervals: string;
    attemptHistory: string;
    attemptNumber: string;
    approvingManager: string;
    serverVerifiedUtc: string;
    daysShort: string;
    hoursShort: string;
    minutesShort: string;
    noMyGoals: string;
    noManagedGoals: string;
    noPendingReviews: string;
    noRankings: string;
    noCoinHistory: string;
    reviewModalTitle: string;
    createModalTitle: string;
    submitModalTitle: string;
    submitModalHint: string;
    pauseModalTitle: string;
    previewTitle: string;
    employeeColumn: string;
    goalColumn: string;
    statusColumn: string;
    durationColumn: string;
    qualityColumn: string;
    coinsColumn: string;
    dateColumn: string;
    reasonColumn: string;
    confirmDelete: string;
    qualityRequiredError: string;
    notesRequiredError: string;
    noEmployeesError: string;
    noTeamError: string;
    requiredTitleError: string;
    requiredDeadlineError: string;
    unsafeUrlError: string;
    groupAverage: string;
    competitiveNote: string;
    rankingScopeNote: string;
    resubmitBanner: string;
    rejectedBanner: string;
    approvedBanner: string;
    pendingReviewBanner: string;
    pausedNow: string;
  };
}

export const COMPETITIVE_GOALS_COPY: Record<LocaleCode, CompetitiveGoalsCopy> = {
  en: {
    navLabel: 'Goals',
    pageTitle: 'Competitive Goals & Performance Rewards',
    pageSubtitle:
      'Measurable goals, server-verified completion timers, quality-first manager review, and performance-based FocusCoins.',
    createGoalBtn: 'Create Goal',
    refreshBtn: 'Refresh',
    loading: 'Loading goals and performance metrics…',
    privacyWallTitle: 'Platform Owner Privacy Boundary',
    privacyWallBody:
      'Internal employee goals, completion timers, quality reviews, and FocusCoin histories are strictly restricted to each customer organization and blocked for the Root Platform Owner.',
    tabs: {
      myGoals: 'My Goals',
      managerDashboard: 'Manager Dashboard',
      reviewQueue: 'Pending Review',
      rankings: 'Rankings',
      coinHistory: 'Coin History',
    },
    kpis: {
      activeGoals: 'Active Goals',
      pendingReview: 'Pending Review',
      avgCompletionTime: 'Avg. Active Time',
      avgQualityScore: 'Avg. Quality',
      onTimeRate: 'On-Time vs Late',
      coinsIssued: 'FocusCoins Issued',
      onTimeLabel: 'On Time',
      lateLabel: 'Late',
    },
    statuses: {
      assigned: 'Assigned',
      in_progress: 'In Progress',
      paused: 'Paused',
      pending_review: 'Pending Manager Review',
      corrections_requested: 'Corrections Requested',
      approved: 'Approved',
      rejected: 'Rejected',
    },
    modes: {
      individual: 'Individual Performance',
      competitive: 'Competitive Ranking',
      hybrid: 'Hybrid (Individual + Ranking)',
    },
    actions: {
      startGoal: 'Start Goal',
      pauseGoal: 'Pause',
      resumeGoal: 'Resume',
      completeGoalBtn: 'I Completed the Goal',
      resubmitGoalBtn: 'Resubmit Goal',
      reviewBtn: 'Review',
      deleteGoal: 'Archive / Delete',
      cancel: 'Cancel',
      save: 'Create & Assign Goal',
      confirmSubmit: 'Submit for Manager Review',
      approve: 'Approve & Award Coins',
      requestCorrections: 'Request Corrections',
      reject: 'Reject Submission',
      openEvidence: 'Open Evidence',
    },
    fields: {
      title: 'Goal Title',
      description: 'Description',
      requirements: 'Measurable Requirements',
      qualityStandards: 'Expected Quality Standards',
      completionCriteria: 'Completion Criteria',
      comparisonGroupKey: 'Comparable Group Key (Optional)',
      comparisonGroupHint:
        'Only approved submissions sharing the same group key are ranked against each other.',
      deadline: 'Deadline (Local Time → Saved in UTC)',
      assignmentScope: 'Assignment Scope',
      scopeIndividual: 'Single Employee',
      scopeMulti: 'Selected Employees',
      scopeTeam: 'Entire Team / Unit',
      selectEmployees: 'Select Employees',
      selectTeam: 'Select Team / Unit',
      distributionMode: 'Reward Distribution Mode',
      weightsTitle: 'Performance Scoring Weights (Must Equal 100%)',
      weightsSumLabel: 'Total Weight',
      weightsSumError: 'Quality, speed, and deadline weights must sum to exactly 100%.',
      qualityWeight: 'Quality Weight (%)',
      speedWeight: 'Speed Weight (%)',
      deadlineWeight: 'Deadline Weight (%)',
      rewardsTitle: 'FocusCoins Reward Structure',
      baseCoins: 'Base Coins',
      maxQualityBonus: 'Max Quality Bonus',
      maxSpeedBonus: 'Max Speed Bonus',
      deadlineBonus: 'On-Time Deadline Bonus',
      rank1Bonus: '1st Place Bonus',
      rank2Bonus: '2nd Place Bonus',
      rank3Bonus: '3rd Place Bonus',
      minQualityForSpeed: 'Min Quality for Speed Bonus (0–100)',
      expectedDurationMin: 'Target Duration (Minutes)',
      allowPause: 'Allow Pause / Resume Intervals',
      pauseReason: 'Reason for Pausing (Optional)',
      submissionNote: 'Completion Summary & Deliverables',
      evidenceUrl: 'Evidence Link (Optional, https://)',
      qualityScore: 'Quality Score (0–100)',
      reviewerNotes: 'Reviewer Feedback / Explanation',
    },
    labels: {
      assignedAt: 'Assigned',
      startedAt: 'Started',
      submittedAt: 'Submitted',
      deadlineAt: 'Deadline',
      totalElapsed: 'Total Elapsed',
      activeWorking: 'Active Work Time',
      pausedTime: 'Paused Time',
      potentialReward: 'Max Potential Reward',
      rewardBreakdown: 'Reward Breakdown',
      base: 'Base',
      qualityBonus: 'Quality',
      speedBonus: 'Speed',
      deadlineBonus: 'Deadline',
      rankingBonus: 'Ranking',
      totalCoins: 'Total FocusCoins',
      finalScore: 'Final Score',
      rank: 'Rank',
      onTime: 'On Time',
      late: 'Late',
      notStarted: 'Not Started',
      noCoinsBeforeApproval: 'FocusCoins are awarded only after manager quality approval.',
      speedBonusWithheld: 'Speed & ranking bonuses withheld below minimum quality threshold.',
      timerStartsOnClick: 'Timer starts only when you click Start Goal.',
      pauseIntervals: 'Pause Intervals',
      attemptHistory: 'Submission History',
      attemptNumber: 'Attempt',
      approvingManager: 'Approved By',
      serverVerifiedUtc: 'Server-Verified UTC',
      daysShort: 'd',
      hoursShort: 'h',
      minutesShort: 'm',
      noMyGoals: 'No competitive goals are assigned to you yet.',
      noManagedGoals: 'No competitive goals created yet. Create one to start tracking performance.',
      noPendingReviews: 'No submissions are currently waiting for review.',
      noRankings: 'Rankings will appear after comparable submissions are approved.',
      noCoinHistory: 'No performance-goal FocusCoin transactions recorded yet.',
      reviewModalTitle: 'Review Goal Submission',
      createModalTitle: 'Create Competitive Goal',
      submitModalTitle: 'I Completed the Goal',
      submitModalHint:
        'Your completion timestamp is recorded directly by the server in UTC. No FocusCoins are awarded until your manager approves quality.',
      pauseModalTitle: 'Pause Goal Timer',
      previewTitle: 'Calculated Reward Preview',
      employeeColumn: 'Employee',
      goalColumn: 'Goal',
      statusColumn: 'Status',
      durationColumn: 'Active / Elapsed',
      qualityColumn: 'Quality',
      coinsColumn: 'FocusCoins',
      dateColumn: 'Date (UTC)',
      reasonColumn: 'Reason',
      confirmDelete: 'Are you sure you want to delete this goal and its assignments?',
      qualityRequiredError: 'Enter a quality score between 0 and 100 to approve.',
      notesRequiredError: 'Please provide feedback or an explanation for this decision.',
      noEmployeesError: 'Select at least one employee.',
      noTeamError: 'Select a team to assign this goal.',
      requiredTitleError: 'Enter a goal title.',
      requiredDeadlineError: 'Choose a valid deadline.',
      unsafeUrlError: 'Evidence link must start with https:// or http://',
      groupAverage: 'Group Avg.',
      competitiveNote: 'Competitive mode focuses rewards on ranking bonuses among comparable submissions.',
      rankingScopeNote: 'Only comparable approved submissions in the same group are ranked together.',
      resubmitBanner: 'Corrections requested by your manager. Review feedback and resubmit.',
      rejectedBanner: 'This submission was rejected by your manager.',
      approvedBanner: 'Approved! FocusCoins have been credited to your balance.',
      pendingReviewBanner: 'Submitted and awaiting manager quality review. No coins issued yet.',
      pausedNow: 'Paused',
    },
  },
  he: {
    navLabel: 'יעדים',
    pageTitle: 'יעדים תחרותיים ותגמולי ביצועים',
    pageSubtitle:
      'יעדים מדידים, מדידת זמן מאומתת בשרת, בקרת איכות של מנהל ו-FocusCoins מבוססי ביצועים.',
    createGoalBtn: 'יצירת יעד',
    refreshBtn: 'רענון',
    loading: 'טוען יעדים ומדדי ביצועים…',
    privacyWallTitle: 'חומת הפרטיות של בעל הפלטפורמה',
    privacyWallBody:
      'יעדי עובדים פנימיים, זמני ביצוע, ביקורות איכות והיסטוריית FocusCoins זמינים אך ורק לארגון הלקוח וחסומים עבור בעל הפלטפורמה הראשי.',
    tabs: {
      myGoals: 'היעדים שלי',
      managerDashboard: 'לוח מנהלים',
      reviewQueue: 'ממתין לבדיקה',
      rankings: 'דירוגים',
      coinHistory: 'היסטוריית מטבעות',
    },
    kpis: {
      activeGoals: 'יעדים פעילים',
      pendingReview: 'ממתין לאישור',
      avgCompletionTime: 'זמן פעיל ממוצע',
      avgQualityScore: 'איכות ממוצעת',
      onTimeRate: 'בזמן מול איחור',
      coinsIssued: 'FocusCoins שחולקו',
      onTimeLabel: 'בזמן',
      lateLabel: 'באיחור',
    },
    statuses: {
      assigned: 'הוקצה',
      in_progress: 'בביצוע',
      paused: 'מושהה',
      pending_review: 'ממתין לבדיקת מנהל',
      corrections_requested: 'נדרשים תיקונים',
      approved: 'אושר',
      rejected: 'נדחה',
    },
    modes: {
      individual: 'ביצועים אישיים',
      competitive: 'דירוג תחרותי',
      hybrid: 'היברידי (אישי + דירוג)',
    },
    actions: {
      startGoal: 'התחל יעד',
      pauseGoal: 'השהה',
      resumeGoal: 'המשך',
      completeGoalBtn: 'השלמתי את היעד',
      resubmitGoalBtn: 'הגש יעד מחדש',
      reviewBtn: 'בדיקה',
      deleteGoal: 'מחיקה',
      cancel: 'ביטול',
      save: 'צור והקצה יעד',
      confirmSubmit: 'שלח לבדיקת מנהל',
      approve: 'אשר והענק מטבעות',
      requestCorrections: 'בקש תיקונים',
      reject: 'דחה הגשה',
      openEvidence: 'פתח קישור ראיה',
    },
    fields: {
      title: 'כותרת היעד',
      description: 'תיאור',
      requirements: 'דרישות מדידות',
      qualityStandards: 'סטנדרט איכות מצופה',
      completionCriteria: 'קריטריונים להשלמה',
      comparisonGroupKey: 'מפתח קבוצת השוואה (אופציונלי)',
      comparisonGroupHint:
        'רק הגשות מאושרות עם אותו מפתח קבוצה מדורגות זו מול זו.',
      deadline: 'מועד יעד (שעה מקומית ← נשמר ב-UTC)',
      assignmentScope: 'היקף הקצאה',
      scopeIndividual: 'עובד בודד',
      scopeMulti: 'מספר עובדים נבחרים',
      scopeTeam: 'צוות / יחידה שלמה',
      selectEmployees: 'בחר עובדים',
      selectTeam: 'בחר צוות / יחידה',
      distributionMode: 'אופן חלוקת תגמולים',
      weightsTitle: 'משקלי ניקוד ביצועים (חייב להסתכם ב-100%)',
      weightsSumLabel: 'סה״כ משקל',
      weightsSumError: 'משקלי איכות, מהירות ועמידה בלו״ז חייבים להסתכם ב-100% בדיוק.',
      qualityWeight: 'משקל איכות (%)',
      speedWeight: 'משקל מהירות (%)',
      deadlineWeight: 'משקל עמידה בזמן (%)',
      rewardsTitle: 'מבנה תגמול FocusCoins',
      baseCoins: 'מטבעות בסיס',
      maxQualityBonus: 'בונוס איכות מרבי',
      maxSpeedBonus: 'בונוס מהירות מרבי',
      deadlineBonus: 'בונוס עמידה בלו״ז',
      rank1Bonus: 'בונוס מקום 1',
      rank2Bonus: 'בונוס מקום 2',
      rank3Bonus: 'בונוס מקום 3',
      minQualityForSpeed: 'איכות מינימלית לבונוס מהירות (0–100)',
      expectedDurationMin: 'משך יעד משוער (דקות)',
      allowPause: 'אפשר השהיה / חידוש עבודה',
      pauseReason: 'סיבת ההשהיה (אופציונלי)',
      submissionNote: 'סיכום ההשלמה והתוצרים',
      evidenceUrl: 'קישור להוכחה / תוצר (אופציונלי, https://)',
      qualityScore: 'ציון איכות (0–100)',
      reviewerNotes: 'משוב מנהל / הסבר',
    },
    labels: {
      assignedAt: 'הוקצה',
      startedAt: 'התחלה',
      submittedAt: 'הוגש',
      deadlineAt: 'דדליין',
      totalElapsed: 'זמן כולל',
      activeWorking: 'זמן עבודה פעיל',
      pausedTime: 'זמן השהיה',
      potentialReward: 'תגמול פוטנציאלי מרבי',
      rewardBreakdown: 'פירוט התגמול',
      base: 'בסיס',
      qualityBonus: 'איכות',
      speedBonus: 'מהירות',
      deadlineBonus: 'עמידה בזמן',
      rankingBonus: 'דירוג',
      totalCoins: 'סה״כ FocusCoins',
      finalScore: 'ציון סופי',
      rank: 'דירוג',
      onTime: 'בזמן',
      late: 'באיחור',
      notStarted: 'טרם התחיל',
      noCoinsBeforeApproval: 'FocusCoins מוענקים אך ורק לאחר אישור איכות של מנהל.',
      speedBonusWithheld: 'בונוס מהירות ודירוג לא יוענקו מתחת לסף האיכות המינימלי.',
      timerStartsOnClick: 'הטיימר מתחיל לפעול רק בלחיצה על "התחל יעד".',
      pauseIntervals: 'תקופות השהיה',
      attemptHistory: 'היסטוריית הגשות',
      attemptNumber: 'ניסיון',
      approvingManager: 'אושר על ידי',
      serverVerifiedUtc: 'זמן שרת מאומת UTC',
      daysShort: 'ימים',
      hoursShort: 'ש׳',
      minutesShort: 'ד׳',
      noMyGoals: 'עדיין לא הוקצו לך יעדים תחרותיים.',
      noManagedGoals: 'טרם נוצרו יעדים תחרותיים. צור יעד ראשון כדי להתחיל למדוד ביצועים.',
      noPendingReviews: 'אין הגשות שממתינות לבדיקה כרגע.',
      noRankings: 'הדירוגים יופיעו לאחר אישור הגשות מאותה קבוצת השוואה.',
      noCoinHistory: 'טרם נרשמו תנועות FocusCoins מיעדי ביצועים.',
      reviewModalTitle: 'בדיקת הגשת יעד',
      createModalTitle: 'יצירת יעד תחרותי',
      submitModalTitle: 'השלמתי את היעד',
      submitModalHint:
        'חותמת הזמן נרשמת ישירות בשרת לפי UTC. לא יחולקו FocusCoins לפני אישור איכות של מנהל.',
      pauseModalTitle: 'השהיית טיימר יעד',
      previewTitle: 'תצוגה מקדימה של התגמול',
      employeeColumn: 'עובד',
      goalColumn: 'יעד',
      statusColumn: 'סטטוס',
      durationColumn: 'פעיל / כולל',
      qualityColumn: 'איכות',
      coinsColumn: 'FocusCoins',
      dateColumn: 'תאריך (UTC)',
      reasonColumn: 'סיבה',
      confirmDelete: 'האם למחוק יעד זה ואת כל ההקצאות המשויכות אליו?',
      qualityRequiredError: 'יש להזין ציון איכות בין 0 ל-100 כדי לאשר.',
      notesRequiredError: 'יש להוסיף הסבר או משוב להחלטה זו.',
      noEmployeesError: 'יש לבחור לפחות עובד אחד.',
      noTeamError: 'יש לבחור צוות להקצאת היעד.',
      requiredTitleError: 'יש להזין כותרת ליעד.',
      requiredDeadlineError: 'יש לבחור מועד יעד תקין.',
      unsafeUrlError: 'קישור חייב להתחיל ב-https:// או http://',
      groupAverage: 'ממוצע קבוצה',
      competitiveNote: 'במצב תחרותי התגמול ממוקד בבונוס הדירוג בין הגשות מאותה קבוצה.',
      rankingScopeNote: 'רק הגשות מאושרות מאותה קבוצת השוואה מדורגות יחד.',
      resubmitBanner: 'המנהל ביקש תיקונים. יש לעיין במשוב ולהגיש מחדש.',
      rejectedBanner: 'הגשה זו נדחתה על ידי המנהל.',
      approvedBanner: 'אושר! המטבעות זוכו ביתרת ה-FocusCoins שלך.',
      pendingReviewBanner: 'הוגש וממתין לבדיקת מנהל. טרם הוענקו מטבעות.',
      pausedNow: 'מושהה',
    },
  },
  ka: {
    navLabel: 'მიზნები',
    pageTitle: 'კონკურენტული მიზნები და შესრულების ჯილდოები',
    pageSubtitle:
      'გაზომვადი მიზნები, სერვერით დამოწმებული ტაიმერები, ხარისხის შეფასება და FocusCoins ჯილდოები.',
    createGoalBtn: 'მიზნის შექმნა',
    refreshBtn: 'განახლება',
    loading: 'იტვირთება მიზნები და მეტრიკები…',
    privacyWallTitle: 'პლატფორმის მფლობელის კონფიდენციალურობის ზღვარი',
    privacyWallBody:
      'თანამშრომლების შიდა მიზნები, დროის მრიცხველები, ხარისხის შეფასებები და FocusCoins ისტორია დაბლოკილია პლატფორმის მთავარი მფლობელისთვის.',
    tabs: {
      myGoals: 'ჩემი მიზნები',
      managerDashboard: 'მენეჯერის პანელი',
      reviewQueue: 'შესამოწმებელი',
      rankings: 'რეიტინგი',
      coinHistory: 'მონეტების ისტორია',
    },
    kpis: {
      activeGoals: 'აქტიური მიზნები',
      pendingReview: 'მოლოდინში',
      avgCompletionTime: 'საშ. აქტიური დრო',
      avgQualityScore: 'საშ. ხარისხი',
      onTimeRate: 'დროულად / დაგვიანებით',
      coinsIssued: 'გაცემული FocusCoins',
      onTimeLabel: 'დროულად',
      lateLabel: 'დაგვიანებით',
    },
    statuses: {
      assigned: 'დანიშნულია',
      in_progress: 'მიმდინარე',
      paused: 'დაპაუზებული',
      pending_review: 'მენეჯერის შემოწმების მოლოდინში',
      corrections_requested: 'საჭიროა შესწორება',
      approved: 'დამტკიცებულია',
      rejected: 'უარყოფილია',
    },
    modes: {
      individual: 'ინდივიდუალური',
      competitive: 'კონკურენტული რეიტინგი',
      hybrid: 'ჰიბრიდული (ინდივიდუალური + რეიტინგი)',
    },
    actions: {
      startGoal: 'მიზნის დაწყება',
      pauseGoal: 'პაუზა',
      resumeGoal: 'გაგრძელება',
      completeGoalBtn: 'მიზანი დავასრულე',
      resubmitGoalBtn: 'ხელახლა გაგზავნა',
      reviewBtn: 'შემოწმება',
      deleteGoal: 'წაშლა',
      cancel: 'გაუქმება',
      save: 'შექმნა და დანიშვნა',
      confirmSubmit: 'გაგზავნა შემოწმებაზე',
      approve: 'დამტკიცება და დაჯილდოება',
      requestCorrections: 'შესწორების მოთხოვნა',
      reject: 'უარყოფა',
      openEvidence: 'ბმულის გახსნა',
    },
    fields: {
      title: 'მიზნის სათაური',
      description: 'აღწერა',
      requirements: 'გაზომვადი მოთხოვნები',
      qualityStandards: 'მოსალოდნელი ხარისხის სტანდარტები',
      completionCriteria: 'დასრულების კრიტერიუმები',
      comparisonGroupKey: 'შესადარებელი ჯგუფის გასაღები',
      comparisonGroupHint: 'ერთი ჯგუფის დამტკიცებული შედეგები შედარდება ერთმანეთს.',
      deadline: 'ვადა (ინახება UTC-ში)',
      assignmentScope: 'დანიშვნის მასშტაბი',
      scopeIndividual: 'ერთი თანამშრომელი',
      scopeMulti: 'არჩეული თანამშრომლები',
      scopeTeam: 'მთელი გუნდი',
      selectEmployees: 'აირჩიეთ თანამშრომლები',
      selectTeam: 'აირჩიეთ გუნდი',
      distributionMode: 'ჯილდოს განაწილების რეჟიმი',
      weightsTitle: 'შეფასების წონები (ჯამში 100%)',
      weightsSumLabel: 'ჯამური წონა',
      weightsSumError: 'ხარისხის, სიჩქარის და ვადის წონები ზუსტად 100%-ს უნდა შეადგენდეს.',
      qualityWeight: 'ხარისხის წონა (%)',
      speedWeight: 'სიჩქარის წონა (%)',
      deadlineWeight: 'ვადის წონა (%)',
      rewardsTitle: 'FocusCoins ჯილდოს სტრუქტურა',
      baseCoins: 'საბაზო მონეტები',
      maxQualityBonus: 'მაქს. ხარისხის ბონუსი',
      maxSpeedBonus: 'მაქს. სიჩქარის ბონუსი',
      deadlineBonus: 'დროულად შესრულების ბონუსი',
      rank1Bonus: '1-ლი ადგილის ბონუსი',
      rank2Bonus: 'მე-2 ადგილის ბონუსი',
      rank3Bonus: 'მე-3 ადგილის ბონუსი',
      minQualityForSpeed: 'მინ. ხარისხი სიჩქარის ბონუსისთვის',
      expectedDurationMin: 'სამიზნე ხანგრძლივობა (წუთი)',
      allowPause: 'პაუზა / გაგრძელების დაშვება',
      pauseReason: 'პაუზის მიზეზი (არასავალდებულო)',
      submissionNote: 'შესრულების შეჯამება',
      evidenceUrl: 'მტკიცებულების ბმული (https://)',
      qualityScore: 'ხარისხის ქულა (0–100)',
      reviewerNotes: 'მენეჯერის კომენტარი',
    },
    labels: {
      assignedAt: 'დანიშნულია',
      startedAt: 'დაწყებულია',
      submittedAt: 'გაგზავნილია',
      deadlineAt: 'ვადა',
      totalElapsed: 'სრული დრო',
      activeWorking: 'აქტიური მუშაობის დრო',
      pausedTime: 'პაუზის დრო',
      potentialReward: 'მაქს. ჯილდო',
      rewardBreakdown: 'ჯილდოს დეტალები',
      base: 'საბაზო',
      qualityBonus: 'ხარისხი',
      speedBonus: 'სიჩქარე',
      deadlineBonus: 'ვადა',
      rankingBonus: 'რეიტინგი',
      totalCoins: 'სულ FocusCoins',
      finalScore: 'საბოლოო ქულა',
      rank: 'ადგილი',
      onTime: 'დროულად',
      late: 'დაგვიანებით',
      notStarted: 'არ დაწყებულა',
      noCoinsBeforeApproval: 'FocusCoins გაიცემა მხოლოდ მენეჯერის დამტკიცების შემდეგ.',
      speedBonusWithheld: 'მინ. ხარისხის ქვემოთ სიჩქარის და რეიტინგის ბონუსი არ გაიცემა.',
      timerStartsOnClick: 'ტაიმერი იწყება მხოლოდ "მიზნის დაწყება" ღილაკზე დაჭერით.',
      pauseIntervals: 'პაუზის ინტერვალები',
      attemptHistory: 'გაგზავნების ისტორია',
      attemptNumber: 'მცდელობა',
      approvingManager: 'დაამტკიცა',
      serverVerifiedUtc: 'სერვერის UTC დრო',
      daysShort: 'დღ',
      hoursShort: 'სთ',
      minutesShort: 'წთ',
      noMyGoals: 'კონკურენტული მიზნები ჯერ არ გაქვთ დანიშნული.',
      noManagedGoals: 'კონკურენტული მიზნები ჯერ არ შექმნილა.',
      noPendingReviews: 'შესამოწმებელი გაგზავნები არ არის.',
      noRankings: 'რეიტინგი გამოჩნდება დამტკიცებული შედეგების შემდეგ.',
      noCoinHistory: 'FocusCoins ტრანზაქციები ჯერ არ არის.',
      reviewModalTitle: 'მიზნის გაგზავნის შემოწმება',
      createModalTitle: 'კონკურენტული მიზნის შექმნა',
      submitModalTitle: 'მიზანი დავასრულე',
      submitModalHint: 'დრო ფიქსირდება სერვერზე UTC-ში. მონეტები გაიცემა დამტკიცების შემდეგ.',
      pauseModalTitle: 'ტაიმერის დაპაუზება',
      previewTitle: 'ჯილდოს წინასწარი გაანგარიშება',
      employeeColumn: 'თანამშრომელი',
      goalColumn: 'მიზანი',
      statusColumn: 'სტატუსი',
      durationColumn: 'აქტიური / სრული',
      qualityColumn: 'ხარისხი',
      coinsColumn: 'FocusCoins',
      dateColumn: 'თარიღი (UTC)',
      reasonColumn: 'მიზეზი',
      confirmDelete: 'წაიშალოს ეს მიზანი და მისი დანიშვნები?',
      qualityRequiredError: 'შეიყვანეთ ხარისხის ქულა 0-დან 100-მდე.',
      notesRequiredError: 'გთხოვთ მიუთითოთ კომენტარი ან მიზეზი.',
      noEmployeesError: 'აირჩიეთ მინიმუმ ერთი თანამშრომელი.',
      noTeamError: 'აირჩიეთ გუნდი.',
      requiredTitleError: 'შეიყვანეთ მიზნის სათაური.',
      requiredDeadlineError: 'აირჩიეთ სწორი ვადა.',
      unsafeUrlError: 'ბმული უნდა იწყებოდეს https:// ან http://-ით',
      groupAverage: 'ჯგუფის საშ.',
      competitiveNote: 'კონკურენტული რეჟიმი აქცენტს აკეთებს რეიტინგის ბონუსზე.',
      rankingScopeNote: 'ერთი ჯგუფის დამტკიცებული შედეგები შედარდება.',
      resubmitBanner: 'მენეჯერმა მოითხოვა შესწორება. გააუმჯობესეთ და ხელახლა გააგზავნეთ.',
      rejectedBanner: 'ეს გაგზავნა უარყოფილია მენეჯერის მიერ.',
      approvedBanner: 'დამტკიცებულია! FocusCoins დაგერიცხათ.',
      pendingReviewBanner: 'გაგზავნილია და ელოდება შემოწმებას.',
      pausedNow: 'დაპაუზებული',
    },
  },
};
