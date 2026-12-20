import type { LocaleCode } from './types';
import type {
  ForecastConfidence,
  ForecastStatus,
  SmartNotificationEventType,
} from '../server/threeModulesTypes';

export interface ThreeModulesCopy {
  nav: {
    roi: string;
    notifications: string;
    forecast: string;
  };
  common: {
    loading: string;
    refresh: string;
    save: string;
    cancel: string;
    insufficientData: string;
    daysShort: string;
    hoursShort: string;
    minutesShort: string;
    privacyWallTitle: string;
    privacyWallBody: string;
    restrictedTitle: string;
    restrictedBody: string;
    teamScopedBadge: string;
    measuredBadge: string;
    estimateBadge: string;
    noDataDash: string;
  };
  roi: {
    title: string;
    subtitle: string;
    periods: { monthly: string; quarterly: string; yearly: string };
    exportCsv: string;
    exportExcel: string;
    editAssumptions: string;
    assumptionsTitle: string;
    formulaHint: string;
    kpis: {
      goalsAssigned: string;
      goalsCompleted: string;
      completionRate: string;
      avgCompletionTime: string;
      timeImprovement: string;
      coinsAwarded: string;
      rewardsValue: string;
      subscriptionCost: string;
      estimatedValue: string;
      estimatedRoi: string;
      totalCosts: string;
    };
    sections: {
      measuredTitle: string;
      estimatesTitle: string;
      trendChartTitle: string;
      teamsTitle: string;
      employeesTitle: string;
      vsPrevious: string;
    };
    columns: {
      team: string;
      employee: string;
      assigned: string;
      completed: string;
      rate: string;
      prevRate: string;
      delta: string;
      avgTime: string;
      timeSaved: string;
      quality: string;
      coins: string;
    };
    assumptionsFields: {
      currency: string;
      valuePerGoal: string;
      hourlyLaborValue: string;
      monthlyOperationalCost: string;
      monthlyRewardOverride: string;
      monthlySubOverride: string;
      notes: string;
    };
    insufficientBanner: string;
    missingLabels: Record<string, string>;
    sourceLabels: Record<string, string>;
    faster: string;
    slower: string;
  };
  notifications: {
    title: string;
    subtitle: string;
    syncBtn: string;
    markAllReadBtn: string;
    markReadBtn: string;
    filterAll: string;
    filterUnread: string;
    tabs: { inbox: string; preferences: string; send: string };
    empty: string;
    unreadLabel: string;
    essentialBadge: string;
    optionalBadge: string;
    channelsTitle: string;
    inAppLabel: string;
    emailLabel: string;
    pushLabel: string;
    emailUnconfiguredNote: string;
    pushSupportedBtn: string;
    pushGrantedLabel: string;
    pushDeniedLabel: string;
    pushUnsupportedLabel: string;
    quietHoursTitle: string;
    quietStart: string;
    quietEnd: string;
    eventPrefsTitle: string;
    eventPrefsHint: string;
    sendForm: {
      title: string;
      subject: string;
      message: string;
      severity: string;
      targetTeam: string;
      sendBtn: string;
      sentNotice: string;
      allEmployeesHint: string;
    };
    eventLabels: Record<SmartNotificationEventType, string>;
    categories: { employee: string; manager: string; owner: string; system: string };
  };
  forecast: {
    title: string;
    subtitle: string;
    periodMonthly: string;
    periodQuarterly: string;
    editTargetBtn: string;
    targetModalTitle: string;
    targetRateLabel: string;
    targetGoalsLabel: string;
    disclaimerBanner: string;
    statuses: Record<ForecastStatus, string>;
    confidenceLabel: string;
    confidenceLevels: Record<ForecastConfidence, string>;
    kpis: {
      expectedRate: string;
      expectedCompleted: string;
      expectedAvgTime: string;
      daysRemaining: string;
      targetProgress: string;
      overdueNow: string;
    };
    sections: {
      comparisonTitle: string;
      factorsTitle: string;
      teamsRiskTitle: string;
      delayedGoalsTitle: string;
      employeeTrendsTitle: string;
    };
    columns: {
      period: string;
      actual: string;
      predicted: string;
      variance: string;
      team: string;
      overdue: string;
      atRisk: string;
      projected: string;
      status: string;
      goal: string;
      employee: string;
      deadline: string;
      delayHours: string;
      trend: string;
    };
    trends: {
      improving: string;
      stable: string;
      declining: string;
      insufficient_data: string;
    };
    factorLabels: Record<string, string>;
    emptyTeams: string;
    emptyDelayed: string;
    emptyEmployees: string;
    insufficientBanner: string;
  };
}

export const THREE_MODULES_COPY: Record<LocaleCode, ThreeModulesCopy> = {
  en: {
    nav: {
      roi: 'Business ROI',
      notifications: 'Alerts',
      forecast: 'Forecast',
    },
    common: {
      loading: 'Loading verified data…',
      refresh: 'Refresh',
      save: 'Save',
      cancel: 'Cancel',
      insufficientData: 'Insufficient Data',
      daysShort: 'd',
      hoursShort: 'h',
      minutesShort: 'm',
      privacyWallTitle: 'Platform Owner Privacy Boundary',
      privacyWallBody:
        'Organization ROI analytics, smart operational alerts, and performance forecasts are strictly isolated from the Root Platform Owner.',
      restrictedTitle: 'Manager or Owner Access Required',
      restrictedBody:
        'This executive analytics dashboard is restricted to Business Owners and authorized managers.',
      teamScopedBadge: 'Team-Scoped View',
      measuredBadge: 'Measured',
      estimateBadge: 'Estimate',
      noDataDash: '—',
    },
    roi: {
      title: 'Business ROI Dashboard',
      subtitle:
        'Measure real FOCUS Rewards output, separate verified operational data from financial assumptions, and compare periods.',
      periods: { monthly: 'Month vs Prev', quarterly: 'Quarter vs Prev', yearly: 'Year vs Prev' },
      exportCsv: 'Export CSV',
      exportExcel: 'Export Excel',
      editAssumptions: 'ROI Assumptions',
      assumptionsTitle: 'Configure Financial Assumptions',
      formulaHint: 'ROI = ((Estimated Financial Benefit − Total FOCUS Costs) / Total FOCUS Costs) × 100',
      kpis: {
        goalsAssigned: 'Goals Assigned',
        goalsCompleted: 'Approved Goals',
        completionRate: 'Completion Rate',
        avgCompletionTime: 'Avg. Completion Time',
        timeImprovement: 'Time Improvement',
        coinsAwarded: 'FocusCoins Awarded',
        rewardsValue: 'Approved Rewards Value',
        subscriptionCost: 'Subscription Cost',
        estimatedValue: 'Estimated Business Value',
        estimatedRoi: 'Estimated ROI',
        totalCosts: 'Total FOCUS Costs',
      },
      sections: {
        measuredTitle: 'Measured Operational Results',
        estimatesTitle: 'Financial Breakdown & Estimated ROI',
        trendChartTitle: '6-Period Goals & Completion Trend',
        teamsTitle: 'Team Performance Improvements',
        employeesTitle: 'Employee Performance Improvements',
        vsPrevious: 'vs previous period',
      },
      columns: {
        team: 'Team',
        employee: 'Employee',
        assigned: 'Assigned',
        completed: 'Approved',
        rate: 'Rate',
        prevRate: 'Prev Rate',
        delta: 'Change',
        avgTime: 'Avg. Active Time',
        timeSaved: 'Speed Δ',
        quality: 'Quality',
        coins: 'FocusCoins',
      },
      assumptionsFields: {
        currency: 'Currency Code',
        valuePerGoal: 'Estimated Value per Completed Goal',
        hourlyLaborValue: 'Hourly Labor Value (for time saved)',
        monthlyOperationalCost: 'Monthly Operational Cost',
        monthlyRewardOverride: 'Monthly Reward Cost Override (optional)',
        monthlySubOverride: 'Monthly Subscription Override (optional)',
        notes: 'Assumption Notes & Justification',
      },
      insufficientBanner:
        'More data or financial assumptions are required before ROI can be calculated reliably. No estimated figures are fabricated.',
      missingLabels: {
        no_approved_goals: 'No completed & approved goals in this period.',
        missing_financial_assumptions:
          'Configure estimated value per completed goal or hourly labor value.',
        missing_focus_costs:
          'No subscription, reward, or operational cost recorded for this period.',
        team_scoped_view_no_org_roi:
          'Organization-wide ROI is available only to Business Owners / Admins.',
      },
      sourceLabels: {
        measured: 'Measured DB',
        measured_payments: 'Paid Invoices',
        active_plan: 'Active Plan',
        override: 'Manual Override',
        unavailable: 'Not Available',
      },
      faster: 'faster',
      slower: 'slower',
    },
    notifications: {
      title: 'Smart Notifications',
      subtitle:
        'Role-aware alerts for goals, deadlines, approvals, operational issues, and ROI readiness with deduplication and quiet hours.',
      syncBtn: 'Check Updates',
      markAllReadBtn: 'Mark All Read',
      markReadBtn: 'Mark Read',
      filterAll: 'All',
      filterUnread: 'Unread',
      tabs: { inbox: 'Inbox', preferences: 'Preferences', send: 'Send Notice' },
      empty: 'No smart notifications in this view.',
      unreadLabel: 'unread',
      essentialBadge: 'Essential',
      optionalBadge: 'Optional',
      channelsTitle: 'Delivery Channels',
      inAppLabel: 'In-app notifications',
      emailLabel: 'Email notifications (optional)',
      pushLabel: 'Browser / mobile push alerts',
      emailUnconfiguredNote: 'SMTP/email provider is not configured on the server; email alerts will be marked skipped.',
      pushSupportedBtn: 'Enable Browser Push',
      pushGrantedLabel: 'Browser push allowed',
      pushDeniedLabel: 'Browser push blocked in browser settings',
      pushUnsupportedLabel: 'Browser push not supported on this device',
      quietHoursTitle: 'Quiet Hours (UTC, non-essential alerts)',
      quietStart: 'Start (HH:MM)',
      quietEnd: 'End (HH:MM)',
      eventPrefsTitle: 'Event Preferences',
      eventPrefsHint: 'Essential alerts remain enabled for operational safety; optional alerts can be toggled.',
      sendForm: {
        title: 'Send Important Manager Notification',
        subject: 'Title',
        message: 'Message',
        severity: 'Priority',
        targetTeam: 'Target Team',
        sendBtn: 'Send Notification',
        sentNotice: 'Notification delivered to scoped recipients.',
        allEmployeesHint: 'Choose a team you manage.',
      },
      eventLabels: {
        employee_goal_assigned: 'New goal assigned',
        employee_goal_deadline_approaching: 'Goal deadline approaching',
        employee_goal_overdue: 'Goal overdue',
        employee_goal_approved: 'Submitted goal approved',
        employee_goal_returned: 'Goal rejected or returned for corrections',
        employee_coins_awarded: 'FocusCoins awarded',
        employee_manager_notice: 'Important manager notification',
        manager_goal_submitted: 'Employee submitted completed goal',
        manager_goal_deadline_approaching: 'Team goal deadline approaching',
        manager_goal_overdue: 'Overdue team goal',
        manager_approval_required: 'Goal requires approval',
        manager_team_performance_change: 'Significant team performance shift',
        manager_operational_issue: 'Operational issue requiring attention',
        owner_performance_change: 'Organization performance shift',
        owner_team_falling_behind: 'Team falling behind goals',
        owner_monthly_target_risk: 'Monthly target approaching or at risk',
        owner_roi_report_available: 'ROI report ready',
      },
      categories: { employee: 'Employee', manager: 'Manager', owner: 'Owner', system: 'System' },
    },
    forecast: {
      title: 'Business Performance Forecast',
      subtitle:
        'Estimate end-of-month and quarterly completion trends from actual historical records and active deadlines.',
      periodMonthly: 'Monthly Forecast',
      periodQuarterly: 'Quarterly Forecast',
      editTargetBtn: 'Set Target',
      targetModalTitle: 'Configure Period Target',
      targetRateLabel: 'Target Completion Rate (%)',
      targetGoalsLabel: 'Target Completed Goals',
      disclaimerBanner:
        'Statistical estimate only — predictions rely on available historical records and current pace and are not guaranteed results.',
      statuses: {
        on_track: 'On Track',
        at_risk: 'At Risk',
        below_target: 'Below Target',
        insufficient_data: 'Insufficient Data',
      },
      confidenceLabel: 'Confidence',
      confidenceLevels: {
        high: 'High',
        medium: 'Medium',
        low: 'Low',
        insufficient: 'Insufficient History',
      },
      kpis: {
        expectedRate: 'Expected Completion Rate',
        expectedCompleted: 'Expected Completed Goals',
        expectedAvgTime: 'Expected Avg. Time',
        daysRemaining: 'Days Remaining',
        targetProgress: 'Target Progress',
        overdueNow: 'Overdue Right Now',
      },
      sections: {
        comparisonTitle: 'Actual vs Predicted Results',
        factorsTitle: 'Key Factors Affecting This Forecast',
        teamsRiskTitle: 'Teams at Risk of Missing Targets',
        delayedGoalsTitle: 'Goals Likely to Be Delayed',
        employeeTrendsTitle: 'Employee Performance Trends',
      },
      columns: {
        period: 'Period',
        actual: 'Actual',
        predicted: 'Predicted',
        variance: 'Variance',
        team: 'Team',
        overdue: 'Overdue',
        atRisk: 'At Risk',
        projected: 'Projected',
        status: 'Status',
        goal: 'Goal',
        employee: 'Employee',
        deadline: 'Deadline (UTC)',
        delayHours: 'Est. Delay (h)',
        trend: 'Trend',
      },
      trends: {
        improving: 'Improving',
        stable: 'Stable',
        declining: 'Declining',
        insufficient_data: 'Insufficient Data',
      },
      factorLabels: {
        insufficient_history: 'Not enough historical or current goal data for a reliable forecast.',
        historical_baseline_applied: 'Historical completion baseline applied from previous periods.',
        limited_historical_baseline: 'Limited historical data available — forecast carries higher uncertainty.',
        overdue_goals_reducing_projection: 'Active overdue goals are reducing the projected completion rate.',
        pending_reviews_may_boost_completion: 'Pending manager reviews can increase completed goals once approved.',
        completion_speed_improving: 'Recent average completion time is faster than historical baseline.',
        completion_speed_slowing: 'Recent average completion time is slower than historical baseline.',
        compared_against_configured_target: 'Status evaluated against your configured period target.',
      },
      emptyTeams: 'No team assignments found for this period.',
      emptyDelayed: 'No active goals are currently projected to miss their deadline.',
      emptyEmployees: 'No employee trend records in this period.',
      insufficientBanner:
        'Insufficient historical data to produce a reliable forecast. Assign and complete goals to improve projection accuracy.',
    },
  },
  he: {
    nav: {
      roi: 'ROI עסקי',
      notifications: 'התראות',
      forecast: 'תחזית',
    },
    common: {
      loading: 'טוען נתונים מאומתים…',
      refresh: 'רענון',
      save: 'שמירה',
      cancel: 'ביטול',
      insufficientData: 'אין מספיק נתונים',
      daysShort: 'י׳',
      hoursShort: 'ש׳',
      minutesShort: 'ד׳',
      privacyWallTitle: 'חומת הפרטיות של בעל הפלטפורמה',
      privacyWallBody:
        'לוח ROI עסקי, התראות תפעוליות חכמות ותחזיות ביצועים מופרדים לחלוטין מבעל הפלטפורמה הראשי.',
      restrictedTitle: 'נדרשת גישת מנהל או בעל עסק',
      restrictedBody: 'לוח ניהול זה זמין לבעלי עסקים ומנהלים מורשים בלבד.',
      teamScopedBadge: 'תצוגה ברמת צוות',
      measuredBadge: 'מדוד',
      estimateBadge: 'הערכה',
      noDataDash: '—',
    },
    roi: {
      title: 'לוח ROI עסקי',
      subtitle:
        'הוכחת הערך העסקי של FOCUS Rewards מתוך נתונים מאומתים, הפרדה בין מדדים בפועל להנחות פיננסיות והשוואה בין תקופות.',
      periods: { monthly: 'חודש מול קודם', quarterly: 'רבעון מול קודם', yearly: 'שנה מול קודמת' },
      exportCsv: 'ייצוא CSV',
      exportExcel: 'ייצוא Excel',
      editAssumptions: 'הנחות ROI',
      assumptionsTitle: 'הגדרת הנחות פיננסיות',
      formulaHint: 'ROI = ((תועלת פיננסית משוערת − סה״כ עלויות FOCUS) / סה״כ עלויות FOCUS) × 100',
      kpis: {
        goalsAssigned: 'יעדים שהוקצו',
        goalsCompleted: 'יעדים שאושרו',
        completionRate: 'שיעור השלמה',
        avgCompletionTime: 'זמן השלמה ממוצע',
        timeImprovement: 'שיפור בזמן השלמה',
        coinsAwarded: 'FocusCoins שחולקו',
        rewardsValue: 'ערך כספי של תגמולים',
        subscriptionCost: 'עלות מנוי',
        estimatedValue: 'ערך עסקי משוער',
        estimatedRoi: 'ROI משוער',
        totalCosts: 'סה״כ עלויות FOCUS',
      },
      sections: {
        measuredTitle: 'תוצאות תפעוליות מדודות',
        estimatesTitle: 'פירוט פיננסי ו-ROI משוער',
        trendChartTitle: 'מגמת יעדים והשלמה (6 תקופות)',
        teamsTitle: 'שיפור ביצועי צוותים',
        employeesTitle: 'שיפור ביצועי עובדים',
        vsPrevious: 'לעומת תקופה קודמת',
      },
      columns: {
        team: 'צוות',
        employee: 'עובד',
        assigned: 'הוקצו',
        completed: 'אושרו',
        rate: 'שיעור',
        prevRate: 'קודם',
        delta: 'שינוי',
        avgTime: 'זמן פעיל ממוצע',
        timeSaved: 'שיפור זמן',
        quality: 'איכות',
        coins: 'FocusCoins',
      },
      assumptionsFields: {
        currency: 'קוד מטבע',
        valuePerGoal: 'ערך כספי משוער לכל יעד שהושלם',
        hourlyLaborValue: 'ערך שעת עבודה לחיסכון בזמן',
        monthlyOperationalCost: 'עלות תפעול חודשית',
        monthlyRewardOverride: 'דריסת עלות תגמולים חודשית (אופציונלי)',
        monthlySubOverride: 'דריסת עלות מנוי חודשית (אופציונלי)',
        notes: 'הסבר להנחות העבודה',
      },
      insufficientBanner:
        'נדרשים נתונים נוספים או הנחות פיננסיות כדי לחשב ROI בצורה מהימנה. המערכת אינה ממציאה נתונים.',
      missingLabels: {
        no_approved_goals: 'אין יעדים מאושרים בתקופה זו.',
        missing_financial_assumptions: 'יש להגדיר ערך משוער ליעד או שווי שעת עבודה.',
        missing_focus_costs: 'אין נתוני עלות מנוי, תגמולים או תפעול בתקופה זו.',
        team_scoped_view_no_org_roi: 'ROI ארגוני מלא זמין לבעל העסק / אדמין בלבד.',
      },
      sourceLabels: {
        measured: 'נתון מדוד',
        measured_payments: 'חשבוניות ששולמו',
        active_plan: 'מסלול פעיל',
        override: 'הגדרה ידנית',
        unavailable: 'לא זמין',
      },
      faster: 'מהיר יותר',
      slower: 'איטי יותר',
    },
    notifications: {
      title: 'התראות חכמות',
      subtitle:
        'התראות מותאמות תפקיד ליעדים, דדליינים, אישורים, בעיות תפעוליות ודוחות ROI עם מניעת כפילויות ושעות שקט.',
      syncBtn: 'בדוק עדכונים',
      markAllReadBtn: 'סמן הכל כנקרא',
      markReadBtn: 'סמן כנקרא',
      filterAll: 'הכל',
      filterUnread: 'לא נקראו',
      tabs: { inbox: 'תיבה', preferences: 'העדפות', send: 'שליחת הודעה' },
      empty: 'אין התראות חכמות בתצוגה זו.',
      unreadLabel: 'לא נקראו',
      essentialBadge: 'חיוני',
      optionalBadge: 'אופציונלי',
      channelsTitle: 'ערוצי קבלת התראות',
      inAppLabel: 'התראות באפליקציה',
      emailLabel: 'התראות אימייל (אופציונלי)',
      pushLabel: 'התראות דחיפה בדפדפן / נייד',
      emailUnconfiguredNote: 'שרת אימייל אינו מוגדר כרגע; התראות אימייל יסומנו כדילוג.',
      pushSupportedBtn: 'אפשר התראות דפדפן',
      pushGrantedLabel: 'התראות דפדפן מאופשרות',
      pushDeniedLabel: 'התראות דפדפן חסומות בהגדרות הדפדפן',
      pushUnsupportedLabel: 'הדפדפן אינו תומך בהתראות דחיפה',
      quietHoursTitle: 'שעות שקט (UTC, התראות לא חיוניות)',
      quietStart: 'התחלה (HH:MM)',
      quietEnd: 'סיום (HH:MM)',
      eventPrefsTitle: 'העדפות לפי סוג התראה',
      eventPrefsHint: 'התראות חיוניות נשארות פעילות תמיד; ניתן לכבות התראות לא חיוניות.',
      sendForm: {
        title: 'שליחת הודעה חשובה מהמנהל',
        subject: 'כותרת',
        message: 'תוכן ההודעה',
        severity: 'דחיפות',
        targetTeam: 'צוות יעד',
        sendBtn: 'שלח התראה',
        sentNotice: 'ההתראה נשלחה לחברי הצוות המורשים.',
        allEmployeesHint: 'בחר צוות שתחת ניהולך.',
      },
      eventLabels: {
        employee_goal_assigned: 'הוקצה יעד חדש',
        employee_goal_deadline_approaching: 'דדליין של יעד מתקרב',
        employee_goal_overdue: 'יעד באיחור',
        employee_goal_approved: 'יעד שהוגש אושר',
        employee_goal_returned: 'יעד נדחה או הוחזר לתיקונים',
        employee_coins_awarded: 'הוענקו FocusCoins',
        employee_manager_notice: 'הודעה חשובה ממנהל',
        manager_goal_submitted: 'עובד הגיש יעד שהושלם',
        manager_goal_deadline_approaching: 'דדליין של יעד צוותי מתקרב',
        manager_goal_overdue: 'יעד צוותי באיחור',
        manager_approval_required: 'יעד ממתין לאישור',
        manager_team_performance_change: 'שינוי משמעותי בביצועי הצוות',
        manager_operational_issue: 'בעיה תפעולית הדורשת טיפול',
        owner_performance_change: 'שינוי בביצועי הארגון',
        owner_team_falling_behind: 'צוות מפגר אחר היעדים',
        owner_monthly_target_risk: 'יעד חודשי בסיכון',
        owner_roi_report_available: 'דוח ROI זמין לצפייה',
      },
      categories: { employee: 'עובד', manager: 'מנהל', owner: 'בעל עסק', system: 'מערכת' },
    },
    forecast: {
      title: 'תחזית ביצועים עסקיים',
      subtitle:
        'הערכת מגמות השלמה חודשיות ורבעוניות בהתבסס על נתונים היסטוריים אמיתיים ודדליינים פעילים.',
      periodMonthly: 'תחזית חודשית',
      periodQuarterly: 'תחזית רבעונית',
      editTargetBtn: 'הגדרת יעד',
      targetModalTitle: 'הגדרת יעד לתקופה',
      targetRateLabel: 'יעד שיעור השלמה (%)',
      targetGoalsLabel: 'יעד כמות יעדים מאושרים',
      disclaimerBanner:
        'הערכה סטטיסטית בלבד — התחזיות מבוססות על נתוני עבר וקצב נוכחי ואינן מהוות התחייבות לתוצאה.',
      statuses: {
        on_track: 'במסלול',
        at_risk: 'בסיכון',
        below_target: 'מתחת ליעד',
        insufficient_data: 'אין מספיק נתונים',
      },
      confidenceLabel: 'רמת ביטחון',
      confidenceLevels: {
        high: 'גבוהה',
        medium: 'בינונית',
        low: 'נמוכה',
        insufficient: 'היסטוריה חסרה',
      },
      kpis: {
        expectedRate: 'שיעור השלמה צפוי',
        expectedCompleted: 'יעדים צפויים להשלמה',
        expectedAvgTime: 'זמן ממוצע צפוי',
        daysRemaining: 'ימים נותרו',
        targetProgress: 'התקדמות ליעד',
        overdueNow: 'באיחור כעת',
      },
      sections: {
        comparisonTitle: 'תוצאות בפועל מול תחזית',
        factorsTitle: 'הגורמים המשפיעים על התחזית',
        teamsRiskTitle: 'צוותים בסיכון להחמצת יעד',
        delayedGoalsTitle: 'יעדים שצפויים להתעכב',
        employeeTrendsTitle: 'מגמות ביצועי עובדים',
      },
      columns: {
        period: 'תקופה',
        actual: 'בפועל',
        predicted: 'צפוי',
        variance: 'סטייה',
        team: 'צוות',
        overdue: 'באיחור',
        atRisk: 'בסיכון',
        projected: 'חזוי',
        status: 'סטטוס',
        goal: 'יעד',
        employee: 'עובד',
        deadline: 'דדליין (UTC)',
        delayHours: 'עיכוב משוער (ש׳)',
        trend: 'מגמה',
      },
      trends: {
        improving: 'בשיפור',
        stable: 'יציב',
        declining: 'בירידה',
        insufficient_data: 'אין מספיק נתונים',
      },
      factorLabels: {
        insufficient_history: 'אין מספיק היסטוריה או יעדים פעילים ליצירת תחזית אמינה.',
        historical_baseline_applied: 'מבוסס על קצב היסטורי מתקופות קודמות.',
        limited_historical_baseline: 'נתוני עבר מוגבלים — רמת אי-ודאות גבוהה יותר.',
        overdue_goals_reducing_projection: 'יעדים באיחור מורידים את שיעור ההשלמה החזוי.',
        pending_reviews_may_boost_completion: 'הגשות הממתינות לאישור מנהל עשויות להעלות את שיעור ההשלמה.',
        completion_speed_improving: 'זמן ההשלמה הממוצע מהיר מהבסיס ההיסטורי.',
        completion_speed_slowing: 'זמן ההשלמה הממוצע איטי מהבסיס ההיסטורי.',
        compared_against_configured_target: 'הסטטוס נמדד מול היעד שהוגדר לתקופה.',
      },
      emptyTeams: 'אין הקצאות צוות בתקופה זו.',
      emptyDelayed: 'אין יעדים פעילים הצפויים לאחר בדדליין.',
      emptyEmployees: 'אין מגמות עובדים לתקופה זו.',
      insufficientBanner:
        'אין מספיק נתונים היסטוריים לחיזוי אמין. הקצאת יעדים והשלמתם ישפרו את דיוק התחזית.',
    },
  },
  ka: {
    nav: {
      roi: 'ბიზნეს ROI',
      notifications: 'შეტყობინებები',
      forecast: 'პროგნოზი',
    },
    common: {
      loading: 'იტვირთება დამოწმებული მონაცემები…',
      refresh: 'განახლება',
      save: 'შენახვა',
      cancel: 'გაუქმება',
      insufficientData: 'არასაკმარისი მონაცემები',
      daysShort: 'დღ',
      hoursShort: 'სთ',
      minutesShort: 'წთ',
      privacyWallTitle: 'პლატფორმის მფლობელის კონფიდენციალურობის ზღვარი',
      privacyWallBody:
        'ბიზნეს ROI, ჭკვიანი შეტყობინებები და შესრულების პროგნოზი დაბლოკილია პლატფორმის მთავარი მფლობელისთვის.',
      restrictedTitle: 'საჭიროა მენეჯერის ან მფლობელის წვდომა',
      restrictedBody: 'ეს პანელი ხელმისაწვდომია მხოლოდ ბიზნესის მფლობელებისა და უფლებამოსილი მენეჯერებისთვის.',
      teamScopedBadge: 'გუნდის მასშტაბი',
      measuredBadge: 'გაზომილი',
      estimateBadge: 'შეფასება',
      noDataDash: '—',
    },
    roi: {
      title: 'ბიზნეს ROI პანელი',
      subtitle:
        'გაზომეთ FOCUS Rewards-ის რეალური ღირებულება და გამოყავით დამოწმებული მონაცემები ფინანსური დაშვებებისგან.',
      periods: { monthly: 'თვე / წინა', quarterly: 'კვარტალი / წინა', yearly: 'წელი / წინა' },
      exportCsv: 'CSV ექსპორტი',
      exportExcel: 'Excel ექსპორტი',
      editAssumptions: 'ROI დაშვებები',
      assumptionsTitle: 'ფინანსური დაშვებების კონფიგურაცია',
      formulaHint: 'ROI = ((სავარაუდო ფინანსური სარგებელი − FOCUS ხარჯები) / FOCUS ხარჯები) × 100',
      kpis: {
        goalsAssigned: 'დანიშნული მიზნები',
        goalsCompleted: 'დამტკიცებული მიზნები',
        completionRate: 'შესრულების მაჩვენებელი',
        avgCompletionTime: 'საშ. შესრულების დრო',
        timeImprovement: 'დროის გაუმჯობესება',
        coinsAwarded: 'გაცემული FocusCoins',
        rewardsValue: 'ჯილდოების ფულადი ღირებულება',
        subscriptionCost: 'გამოწერის ხარჯი',
        estimatedValue: 'სავარაუდო ბიზნეს ღირებულება',
        estimatedRoi: 'სავარაუდო ROI',
        totalCosts: 'სულ FOCUS ხარჯები',
      },
      sections: {
        measuredTitle: 'გაზომილი შედეგები',
        estimatesTitle: 'ფინანსური დეტალები და ROI',
        trendChartTitle: '6-პერიოდის მიზნების ტრენდი',
        teamsTitle: 'გუნდების შესრულების გაუმჯობესება',
        employeesTitle: 'თანამშრომლების შესრულების გაუმჯობესება',
        vsPrevious: 'წინა პერიოდთან შედარებით',
      },
      columns: {
        team: 'გუნდი',
        employee: 'თანამშრომელი',
        assigned: 'დანიშნული',
        completed: 'დამტკიცებული',
        rate: 'მაჩვენებელი',
        prevRate: 'წინა',
        delta: 'ცვლილება',
        avgTime: 'საშ. დრო',
        timeSaved: 'დროის Δ',
        quality: 'ხარისხი',
        coins: 'FocusCoins',
      },
      assumptionsFields: {
        currency: 'ვალუტა',
        valuePerGoal: 'დასრულებული მიზნის სავარაუდო ღირებულება',
        hourlyLaborValue: 'საათობრივი შრომის ღირებულება',
        monthlyOperationalCost: 'თვიური საოპერაციო ხარჯი',
        monthlyRewardOverride: 'თვიური ჯილდოების ხარჯის გადაფარვა',
        monthlySubOverride: 'თვიური გამოწერის ხარჯის გადაფარვა',
        notes: 'შენიშვნები',
      },
      insufficientBanner: 'ROI-ს სანდო გაანგარიშებისთვის საჭიროა მეტი მონაცემი ან ფინანსური დაშვება.',
      missingLabels: {
        no_approved_goals: 'ამ პერიოდში დამტკიცებული მიზნები არ არის.',
        missing_financial_assumptions: 'მიუთითეთ მიზნის ღირებულება ან საათობრივი შრომის ღირებულება.',
        missing_focus_costs: 'ხარჯების მონაცემები არ არის ჩაწერილი.',
        team_scoped_view_no_org_roi: 'სრული ROI ხელმისაწვდომია მხოლოდ მფლობელისთვის.',
      },
      sourceLabels: {
        measured: 'გაზომილი',
        measured_payments: 'გადახდილი ინვოისები',
        active_plan: 'აქტიური გეგმა',
        override: 'ხელით მითითებული',
        unavailable: 'მიუწვდომელია',
      },
      faster: 'უფრო სწრაფი',
      slower: 'უფრო ნელი',
    },
    notifications: {
      title: 'ჭკვიანი შეტყობინებები',
      subtitle: 'როლზე მორგებული შეტყობინებები მიზნებზე, ვადებზე, დამტკიცებებზე და ROI ანგარიშებზე.',
      syncBtn: 'განახლებების შემოწმება',
      markAllReadBtn: 'ყველას წაკითხვა',
      markReadBtn: 'წაკითხული',
      filterAll: 'ყველა',
      filterUnread: 'წაუკითხავი',
      tabs: { inbox: 'შემოსული', preferences: 'პარამეტრები', send: 'გაგზავნა' },
      empty: 'შეტყობინებები არ არის.',
      unreadLabel: 'წაუკითხავი',
      essentialBadge: 'აუცილებელი',
      optionalBadge: 'არასავალდებულო',
      channelsTitle: 'არხები',
      inAppLabel: 'აპლიკაციაში შეტყობინებები',
      emailLabel: 'ელ. ფოსტა (არასავალდებულო)',
      pushLabel: 'ბრაუზერის / მობილური push',
      emailUnconfiguredNote: 'სერვერზე ელ. ფოსტის პროვაიდერი არ არის გამართული.',
      pushSupportedBtn: 'Push-ის ჩართვა',
      pushGrantedLabel: 'Push ჩართულია',
      pushDeniedLabel: 'Push დაბლოკილია',
      pushUnsupportedLabel: 'Push არ არის მხარდაჭერილი',
      quietHoursTitle: 'წყნარი საათები (UTC)',
      quietStart: 'დაწყება (HH:MM)',
      quietEnd: 'დასრულება (HH:MM)',
      eventPrefsTitle: 'შეტყობინებების ტიპები',
      eventPrefsHint: 'აუცილებელი შეტყობინებები ყოველთვის აქტიურია.',
      sendForm: {
        title: 'მნიშვნელოვანი შეტყობინების გაგზავნა',
        subject: 'სათაური',
        message: 'ტექსტი',
        severity: 'პრიორიტეტი',
        targetTeam: 'გუნდი',
        sendBtn: 'გაგზავნა',
        sentNotice: 'შეტყობინება გაიგზავნა.',
        allEmployeesHint: 'აირჩიეთ თქვენი გუნდი.',
      },
      eventLabels: {
        employee_goal_assigned: 'ახალი მიზანი დაინიშნა',
        employee_goal_deadline_approaching: 'ვადა ახლოვდება',
        employee_goal_overdue: 'მიზანი ვადაგადაცილებულია',
        employee_goal_approved: 'მიზანი დამტკიცდა',
        employee_goal_returned: 'მიზანი დაბრუნდა შესწორებაზე',
        employee_coins_awarded: 'FocusCoins დაგერიცხათ',
        employee_manager_notice: 'მენეჯერის შეტყობინება',
        manager_goal_submitted: 'თანამშრომელმა გააგზავნა მიზანი',
        manager_goal_deadline_approaching: 'გუნდის ვადა ახლოვდება',
        manager_goal_overdue: 'ვადაგადაცილებული გუნდის მიზანი',
        manager_approval_required: 'საჭიროა დამტკიცება',
        manager_team_performance_change: 'გუნდის შედეგების ცვლილება',
        manager_operational_issue: 'საოპერაციო პრობლემა',
        owner_performance_change: 'ორგანიზაციის შედეგების ცვლილება',
        owner_team_falling_behind: 'გუნდი ჩამორჩება გეგმას',
        owner_monthly_target_risk: 'თვიური მიზანი რისკშია',
        owner_roi_report_available: 'ROI ანგარიში მზად არის',
      },
      categories: { employee: 'თანამშრომელი', manager: 'მენეჯერი', owner: 'მფლობელი', system: 'სისტემა' },
    },
    forecast: {
      title: 'ბიზნეს შესრულების პროგნოზი',
      subtitle: 'თვიური და კვარტალური შესრულების პროგნოზირება ისტორიულ მონაცემებზე დაყრდნობით.',
      periodMonthly: 'თვიური პროგნოზი',
      periodQuarterly: 'კვარტალური პროგნოზი',
      editTargetBtn: 'სამიზნის დაყენება',
      targetModalTitle: 'პერიოდის სამიზნე',
      targetRateLabel: 'სამიზნე შესრულება (%)',
      targetGoalsLabel: 'სამიზნე დამტკიცებული მიზნები',
      disclaimerBanner: 'სტატისტიკური შეფასებაა და არ წარმოადგენს გარანტირებულ შედეგს.',
      statuses: {
        on_track: 'გეგმის მიხედვით',
        at_risk: 'რისკის ქვეშ',
        below_target: 'სამიზნეს ქვემოთ',
        insufficient_data: 'არასაკმარისი მონაცემები',
      },
      confidenceLabel: 'სანდოობა',
      confidenceLevels: {
        high: 'მაღალი',
        medium: 'საშუალო',
        low: 'დაბალი',
        insufficient: 'არასაკმარისი ისტორია',
      },
      kpis: {
        expectedRate: 'მოსალოდნელი შესრულება',
        expectedCompleted: 'მოსალოდნელი მიზნები',
        expectedAvgTime: 'მოსალოდნელი საშ. დრო',
        daysRemaining: 'დარჩენილი დღეები',
        targetProgress: 'სამიზნის პროგრესი',
        overdueNow: 'ვადაგადაცილებული',
      },
      sections: {
        comparisonTitle: 'ფაქტობრივი vs პროგნოზირებული',
        factorsTitle: 'პროგნოზზე მოქმედი ფაქტორები',
        teamsRiskTitle: 'რისკის ქვეშ მყოფი გუნდები',
        delayedGoalsTitle: 'დაგვიანების რისკის მიზნები',
        employeeTrendsTitle: 'თანამშრომლების ტრენდები',
      },
      columns: {
        period: 'პერიოდი',
        actual: 'ფაქტობრივი',
        predicted: 'პროგნოზი',
        variance: 'სხვაობა',
        team: 'გუნდი',
        overdue: 'ვადაგადაცილებული',
        atRisk: 'რისკში',
        projected: 'პროგნოზი',
        status: 'სტატუსი',
        goal: 'მიზანი',
        employee: 'თანამშრომელი',
        deadline: 'ვადა (UTC)',
        delayHours: 'დაგვიანება (სთ)',
        trend: 'ტრენდი',
      },
      trends: {
        improving: 'უმჯობესდება',
        stable: 'სტაბილური',
        declining: 'მცირდება',
        insufficient_data: 'არასაკმარისი',
      },
      factorLabels: {
        insufficient_history: 'არასაკმარისი ისტორიული მონაცემები.',
        historical_baseline_applied: 'გამოყენებულია წინა პერიოდების ბაზა.',
        limited_historical_baseline: 'შეზღუდული ისტორია — მაღალი გაურკვევლობა.',
        overdue_goals_reducing_projection: 'ვადაგადაცილებული მიზნები ამცირებს პროგნოზს.',
        pending_reviews_may_boost_completion: 'განხილვაში მყოფი მიზნები გაზრდის შედეგს.',
        completion_speed_improving: 'შესრულების სიჩქარე უმჯობესდება.',
        completion_speed_slowing: 'შესრულების სიჩქარე შენელდა.',
        compared_against_configured_target: 'შედარებულია კონფიგურირებულ სამიზნესთან.',
      },
      emptyTeams: 'ამ პერიოდში გუნდის მონაცემები არ არის.',
      emptyDelayed: 'დაგვიანების რისკის მიზნები არ არის.',
      emptyEmployees: 'ტრენდის მონაცემები არ არის.',
      insufficientBanner: 'სანდო პროგნოზისთვის საჭიროა მეტი ისტორიული მონაცემი.',
    },
  },
};
