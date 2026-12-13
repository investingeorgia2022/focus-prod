import { UiExperienceCopy } from './types';

export const UI_COPY_HE: UiExperienceCopy = {
  topNav: {
    home: 'בית',
    focus: 'טיימר מיקוד',
    tasks: 'משימות ויעדים',
    rewards: 'הטבות ותמריצים',
    achievements: 'הישגים מקצועיים',
    profile: 'פרופיל',
    pricing: 'תמחור',
    signIn: 'התחברות',
    register: 'בקשת התנסות',
    openWorkspace: 'פתיחת מרחב עבודה',
  },
  demoBanner: {
    badgeLabel: 'סביבת עבודה פעילה',
    summary:
      'מפגשי מיקוד, יתרות FocusCoins ומימושי הטבות ארגוניות מסתנכרנים מול החברה הפעילה תוך שמירה מלאה על פרטיות אישית.',
    activeAccountLabel: 'פרופיל פעיל',
    switchAccountAction: 'החלפת פרופיל',
  },
  landingPage: {
    heroTagline: 'פלטפורמת B2B ארגונית למיקוד בעבודה, מעורבות צוותים ותגמולים',
    heroHeadline: 'מיקוד רגוע ומובנה לצוותים וארגונים מודרניים.',
    heroSubtitle:
      'מערכת FOCUS Rewards מעניקה לחברות סביבה השומרת על פרטיות מלאה, מגינה על בלוקי עבודה עמוקה, מעודדת הפסקות התאוששות ומתגמלת עובדים בהטבות ארגוניות.',
    primaryCtaStart: 'התנסות בטיימר המיקוד',
    secondaryCtaDemo: 'תיאום פגישת היכרות',
    signInCta: 'כניסה מהירה לחשבון',
    heroVisualAlt: 'חלל עבודה אקוסטי שקט עם מחיצות זכוכית ותאורה עקיפה חמימה',
    howItWorksHeading: 'איך FOCUS Rewards עובדת',
    howItWorksSubtitle:
      'תהליך שקוף המבוסס על אוטונומיית עובדים, מדידת זמן מאומתת בשרת והפרדה מוחלטת בין מפגשים אישיים לדיווח הנהלה מצרפי.',
    howSteps: [
      {
        stepNumber: '01',
        title: 'בחירת בלוק עבודה מכוון',
        description:
          'עובדים בוחרים משך מיקוד (מדקה אחת עד 180 דקות, ברירת מחדל 25 דקות) ללא אכיפה כפויה וללא ניטור מסך.',
      },
      {
        stepNumber: '02',
        title: 'השהיה חופשית והפסקות בריאות',
        description:
          'זמן השהיה אינו נספר כמיקוד, והפסקות מים או מתיחה מתועדות להתאוששות בריאה. מפגש פעיל אחד בלבד בכל חברה.',
      },
      {
        stepNumber: '03',
        title: 'הוקרה מאומתת בשרת',
        description:
          'השלמת מפגש מחשבת דקות מיקוד מאומתות ומזכה ב-FocusCoins — בעוד היסטוריית המפגשים נשארת פרטית לחלוטין.',
      },
    ],
    benefitsSchoolHeading: 'מותאם לצוותים ומחלקות',
    benefitsSchoolPoints: [
      'בלוקי עבודה עמוקה המפתחים הרגלי ריכוז בני-קיימא ללא מעקב או ניטור',
      'מדדים מצרפיים לצוותים ומחלקות — ללא דירוגים פומביים או צפייה בטיימר אישי',
      'הטבות ארגוניות כגון שוברי קפה, ציוד עבודה וכרטיסי רווחה',
      'תמיכה רב-לשונית מלאה לארגונים בינלאומיים בעברית, אנגלית וגאורגית',
    ],
    benefitsWorkHeading: 'מותאם להנהלה וארגונים',
    benefitsWorkPoints: [
      'מגן על עבודה עמוקה רציפה לצד הפסקות התאוששות לצמצום שחיקה דיגיטלית',
      'הגנת פרטיות קפדנית לעובדים: מנהלים רואים מגמות צוות מצרפיות בלבד',
      'מבנה מחלקות, סניפים וצוותים, יעדי קבוצה ותקציבי הטבות מבוקרים',
      'בידוד נתונים מלא בין חברות, סניפים ויחידות ארגוניות',
    ],
    schoolVisualAlt: 'סביבת משרד מודרנית ושקטה באור יום טבעי',
    workVisualAlt: 'חלל עבודה אקוסטי שקט עם מחיצות זכוכית ותאורה עקיפה חמימה',
    rewardsShowcaseHeading: 'FocusCoins והוקרה ארגונית מאוזנת',
    rewardsShowcaseBody:
      'מטבעות FocusCoins ממירים דקות מיקוד מאומתות להוקרה ארגונית משמעותית — ללא לחץ חברתי וללא טבלאות תחרות מלחיצות.',
    rewardsShowcasePoints: [
      'רצפי עבודה מעודדים התמדה מאוזנת מבלי להעניש על ימי מנוחה',
      'ציוני דרך ויעדים אישיים המוקירים ביצוע עקבי ואיכותי',
      'מימוש הטבות באישור מנהלים עם מעקב מלא ביומן החברה',
    ],
    pricingPreviewHeading: 'מודל תמחור B2B שקוף לארגונים',
    pricingPreviewSubtitle:
      'בנוי ממנוי בסיס לחברה בתוספת תעריף למשתמש פעיל. הסכומים המוצגים הם הערכות תכנון להמחשה בלבד.',
    viewFullPricing: 'פתיחת מחשבון התמחור',
    faqHeading: 'שאלות נפוצות',
    faqs: [
      {
        question: 'האם FOCUS Rewards מנטרת הקלדות, מצלמות או מסכי עובדים?',
        answer:
          'לא. טלמטריית מעקב אסורה לחלוטין בקוד ובמדיניות. FOCUS Rewards מתעדת רק אירועי מחזור חיים של מפגש המיקוד (התחלה, השהיה, המשך, הפסקה, סיום) ביוזמת העובד.',
      },
      {
        question: 'האם ראשי צוותים או מנהלים יכולים לראות את מפגשי המיקוד האישיים שלי?',
        answer:
          'לא. לפי מדיניות הפרטיות של המערכת, מפגשים ואירועים אישיים נגישים לעובד בלבד. מנהלים ומנהלי מערכת רואים מגמות מצרפיות ברמת צוות או מחלקה.',
      },
      {
        question: 'האם FocusCoins הם כסף אמיתי או מטבע קריפטו?',
        answer:
          'לא. אלו נקודות הוקרה פנימיות המשויכות לחברה יחידה בלבד. רק דקות מיקוד שהושלמו ואומתו על ידי השרת צוברות מטבעות.',
      },
      {
        question: 'כיצד פועל מודל התמחור ההיברידי לחברות?',
        answer:
          'החברה משלמת דמי בסיס חודשיים לפי חבילת הארגון בתוספת עלות שקופה לכל עובד פעיל, בחיוב חודשי או שנתי.',
      },
    ],
    contactHeading: 'תיאום פגישת היכרות או פיילוט ארגוני',
    contactSubtitle:
      'השאירו את פרטי החברה כדי לתאם הדגמה מותאמת לארגון שלכם.',
    formNameLabel: 'שם מלא',
    formEmailLabel: 'דוא״ל עסקי',
    formOrgLabel: 'שם החברה',
    formLineLabel: 'מסלול מוצר',
    formMessageLabel: 'מטרות ושפות מועדפות',
    formSubmitLabel: 'שליחת פנייה',
    formSuccessTitle: 'בקשת ההדגמה נשמרה',
    formSuccessBody:
      'תודה רבה. פרטי החברה אומתו ונקלטו לתיאום פגישת ההטמעה.',
    formErrorInvalid: 'נא להזין שם, כתובת דוא״ל עסקית תקינה ושם חברה.',
  },
  homeDashboard: {
    welcomePrefix: 'שלום,',
    subtitleSchool: 'קצב העבודה העמוקה שלך · פרטי לחשבון העובד',
    subtitleWork: 'קצב העבודה העמוקה שלך · פרטי לחשבון העובד',
    motivationalMessages: [
      'צעדים שקטים ועקביים מצטברים — אפשר להשהות בכל רגע למנוחה.',
      'איכות הקשב חשובה מאורך השעות. שמרו על בלוק שקט של 25 דקות היום.',
      'הפסקות קבועות שומרות על אנרגיה מאוזנת לאורך כל שבוע העבודה.',
    ],
    todayFocusTitle: 'מוכנים לבלוק עבודה עמוקה?',
    dailyGoalLabel: 'יעד יומי',
    weeklyGoalLabel: 'יעד שבועי',
    startFocusCta: 'התחלת מפגש מיקוד',
    resumeFocusCta: 'חזרה למפגש הפעיל',
    coinBalanceTitle: 'יתרת FocusCoins',
    coinDemoNote: 'נקודות הוקרה פנימיות למימוש במרכז הטבות העובדים — אינן כסף מזומן או שכר',
    streakTitle: 'מדד התמדה אישי',
    streakDaysUnit: 'ימים',
    recentAchievementsTitle: 'הישגים מקצועיים',
    viewAllAchievements: 'לכל ההישגים המקצועיים',
    weeklyProgressTitle: 'קצב מיקוד שבועי',
    weeklyProgressSubtitle: 'דקות מיקוד מאומתות מול היעד היומי האישי שלך',
    minutesUnit: 'דק׳',
    shortDays: ['ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳', 'א׳'],
    activeSessionNotice: 'קיים מפגש מיקוד פעיל או מושהה הנעול למרחב זה.',
    goalCompleteNotice: 'היעד היומי הושג — זכרו לקחת הפסקה מרעננת.',
    privacyReminder: 'פרטיות מלאה: מנהלים ומנהלי מערכת אינם יכולים לצפות בטיימרים אישיים.',
  },
  focusScreen: {
    heading: 'מפגש מיקוד',
    subheading: 'טיימר מכוון ומאומת לשמירה על עבודה עמוקה בקצב אישי',
    calmModeOn: 'יציאה ממצב שקט',
    calmModeOff: 'מצב שקט ללא הסחות',
    durationHeading: 'בחירת משך מתוכנן',
    presetDemoShortLabel: 'בדיקה קצרה (5 שנ׳)',
    customMinutesLabel: 'משך מותאם (1–180 דק׳)',
    plannedLabel: 'מתוכנן',
    elapsedLabel: 'זמן מאומת',
    remainingLabel: 'נותר',
    startButton: 'התחלת מפגש',
    pauseButton: 'השהיה',
    resumeButton: 'המשך',
    breakButton: 'תיעוד הפסקה בריאה',
    completeButton: 'סיום והשלמה',
    abandonButton: 'סגירה מוקדמת (ביטול)',
    earlyCompleteHint:
      'השלמה מוקדמת מותרת בכל עת. זמן המיקוד המאומת מחושב ללא זמני השהיה.',
    lockNotice: 'מפגש מיקוד פעיל אחד בכל פעם לשמירה על ריכוז נקי.',
    statusLabels: {
      idle: 'מוכן להתחלה',
      active: 'במיקוד · פעיל',
      paused: 'מושהה · נעול',
      completed: 'הושלם ואומת',
      cancelled: 'נסגר מוקדם',
    },
    eventTimelineTitle: 'יומן אירועי המפגש (פרטי בלבד)',
    eventEmptyText: 'התחילו מפגש מיקוד כדי לראות את השלבים בזמן אמת.',
    eventTypeLabels: {
      session_started: 'המפגש החל',
      session_paused: 'הושהה (זמן לא נספר)',
      session_resumed: 'המשך מיקוד',
      session_interrupted: 'זוהתה הפרעת מיקוד (יציאה מהאפליקציה)',
      session_interruption_recovered: 'חזרה למסך המיקוד (זמן היעדרות הוחרג)',
      session_completed: 'הושלם ואומת',
      session_cancelled: 'נסגר ידנית (בוטל)',
      break_taken: 'הפסקה בריאה תועדה',
    },
    completionModalTitle: 'המפגש הושלם ואומת',
    abandonedModalTitle: 'המפגש נסגר בבטחה',
    completionSummaryText:
      'המפגש נשמר בהצלחה והדקות המאומתות נוספו ליתרה האישית שלך.',
    abandonedSummaryText:
      'המפגש נסגר בצורה נקייה ללא קנס. מפגשים מבוטלים אינם צוברים FocusCoins.',
    demoCoinsPreviewLabel: 'FocusCoins שנצברו',
    backToFocusAction: 'התחלת מפגש נוסף',
    goRewardsAction: 'מעבר למרכז הטבות העובדים',
    nonSurveillanceNote:
      'אפס מעקב: ללא תיעוד מקשים, תנועות עכבר, צילומי מסך או ניטור רקע.',
  },
  rewardsCenter: {
    heading: 'מרכז הטבות העובדים',
    subheading: 'בונוסים ארגוניים, תמריצי עובדים והטבות תעסוקה המנוהלים ומאושרים על ידי הארגון',
    policyBannerTitle: 'מדיניות הטבות ותמריצים ו-FocusCoins',
    policyBannerBody:
      'מטבעות FocusCoins הם נקודות הוקרה פנימיות ואינם כסף מזומן. הטבות כספיות או הטבות זמן וגמישות דורשות אישור מפורש של בעל העסק.',
    balanceLabel: 'יתרת FocusCoins',
    earnedTodayLabel: 'היום',
    earnedWeekLabel: 'השבוע',
    earnedMonthLabel: 'החודש',
    multiplierLabel: 'קצב FocusCoins (לדקה מאומתת)',
    multiplierHint: 'מוגדר על ידי החברה',
    levelTitle: 'הישגים מקצועיים והתמדה',
    levelSubtitle: 'ההתקדמות משקפת בלוקי עבודה מצטברים — ללא דירוג תחרותי',
    challengesHeading: 'יעדי מיקוד',
    dailyBadge: 'יומי',
    weeklyBadge: 'שבועי',
    challengeTitles: {
      daily_focus_target: 'יעד המיקוד היומי',
      daily_mindful_break: 'קצב הפסקות מאוזן',
      weekly_consistency: 'יעד המיקוד השבועי',
    },
    challengeDescriptions: {
      daily_focus_target: 'הגיעו ליעד המיקוד היומי בקצב האישי שלכם.',
      daily_mindful_break: 'תעדו לפחות 2 הפסקות שתייה או מתיחה היום.',
      weekly_consistency: 'צברו בלוקי מיקוד יציבים לאורך שבוע העבודה.',
    },
    catalogHeading: 'קטלוג הטבות ותמריצים',
    catalogSubheading: 'מבודד לסביבת החברה הפעילה · תחת אישור בעל העסק וניהול משאבי אנוש',
    requestPreviewCta: 'מימוש הטבה',
    insufficientCoinsLabel: 'נדרשים עוד FocusCoins',
    previewIntegrationNote:
      'מימוש הטבה מנכה FocusCoins ויוצר בקשת מימוש מתועדת לצוות משאבי האנוש והתפעול.',
    historyHeading: 'היסטוריית תנועות FocusCoins',
    historyEmpty: 'השלימו מפגש מאומת של דקה אחת ומעלה כדי לראות זיכוי בזמן אמת.',
    ledgerCompletedNote: 'מפגש מיקוד מאומת',
    ledgerPreviewNote: 'מימוש הטבת עובד',
    achievementsStripTitle: 'הישגים מקצועיים וציוני דרך',
  },
  achievementsPage: {
    heading: 'הישגים מקצועיים וציוני דרך',
    subheading:
      'מעקב אחר ביצוע אישי, בלוקי עבודה עמוקה מאומתים ועקביות — בפרטיות מלאה.',
    filterAll: 'הכל',
    filterMilestones: 'אבני דרך',
    filterStreaks: 'מדדי עקביות',
    filterGoals: 'יעדים',
    unlockedLabel: 'הושג',
    inProgressLabel: 'בתהליך',
    healthyFramingNote:
      'כל ציון דרך מעודד עקביות חיובית. ימי מנוחה לעולם אינם מוחקים התקדמות קודמת.',
    badges: {
      first_session: {
        title: 'מפגש מיקוד ראשון',
        description: 'השלמה ואימות של בלוק העבודה העמוקה הראשון שלך.',
      },
      focused_25m: {
        title: '25 דקות מיקוד',
        description: 'השלמת מרווח מיקוד קלאסי של 25 דקות עבודה ממוקדת.',
      },
      focused_60m: {
        title: '60 דקות מיקוד',
        description: 'השלמת בלוק ריכוז רציף ומלא של 60 דקות.',
      },
      streak_5d: {
        title: '5 ימי עקביות',
        description: 'שמירה על הרגל מיקוד יומי עקבי במשך 5 ימי עבודה.',
      },
      streak_7d: {
        title: '7 ימי התמדה',
        description: 'התמדה בשבוע מאוזן שלם של מיקוד יומיומי.',
      },
      streak_30d: {
        title: '30 ימי מיומנות',
        description: 'בניית שגרה חודשית יציבה של עבודה איכותית ומאוזנת.',
      },
      weekly_goal: {
        title: 'יעד מיקוד שבועי',
        description: 'עמידה ביעד השבועי שהגדרת לעצמך.',
      },
      monthly_goal: {
        title: 'יעד מיקוד חודשי',
        description: 'השלמת 4 שבועות רצופים של היעד השבועי האישי.',
      },
      personal_improvement: {
        title: 'שיפור אישי',
        description: 'שיפור העקביות שלך ביחס לשבוע הקודם עם הפסקות בריאות.',
      },
    },
  },
  profilePage: {
    heading: 'פרופיל משתמש והעדפות',
    subheading: 'ניהול יעדים אישיים, שפת ממשק, כיווניות והיסטוריית מיקוד פרטית',
    detailsTitle: 'זהות והקשר ארגוני',
    displayNameLabel: 'שם תצוגה',
    orgLabel: 'חברה',
    roleLabel: 'תפקיד והרשאות',
    domainLabel: 'סביבת עבודה',
    goalsTitle: 'יעדי מיקוד אישיים',
    dailyGoalInput: 'יעד מיקוד יומי (דקות)',
    weeklyGoalInput: 'יעד מיקוד שבועי (דקות)',
    saveGoalsCta: 'שמירת יעדים אישיים',
    goalsSavedMessage: 'היעדים האישיים עודכנו במסך הבית וביוזמות.',
    languageTitle: 'שפה וכיווניות מסך',
    notificationsTitle: 'העדפות רווחה והתראות',
    breakReminderToggle: 'תזכורת עדינה להפסקה במהלך בלוקים ארוכים',
    celebrationToggle: 'הצגת סיכום הוקרה רגוע בסיום מפגש',
    weeklyDigestToggle: 'דוח סיכום שבועי אישי',
    calmDefaultToggle: 'פתיחת טיימר המיקוד במצב שקט כברירת מחדל',
    historyTitle: 'היסטוריית מיקוד אישית (לעיני המשתמש בלבד)',
    historyPrivacyNote:
      'מוגן לפי מדיניות הפרטיות הארגונית: גלוי אך ורק לך ואינו משותף עם מנהלים או מנהלי מערכת.',
    historyEmpty: 'טרם תועדו מפגשים לחשבון זה. התחילו בלוק מיקוד כדי לצפות בהתקדמות.',
    accountSettingsTitle: 'פרטיות, אבטחה והחלפת תפקיד',
    accountSettingsBody:
      'הנתונים שלך נשמרים בסביבה המבודדת של החברה שלך. ניתן להחליף פרופילים כדי לבחון הרשאות ותפקידים.',
    switchPersonaButton: 'פתיחת פורטל תפקידים',
  },
  orgExperiences: {
    roleSwitcherLabel: 'תצוגת תפקיד פעילה',
    privacyBoundaryTitle: 'מגן הפרטיות הארגוני פעיל',
    privacyBoundaryBody:
      'מנהלי צוותים, מנהלי סניפים ומנהלי מערכת רואים מדדי השתתפות מצרפיים ואנונימיים בלבד. מפגשים ואירועים אישיים נשארים פרטיים לחלוטין.',
    studentSelfNotice:
      'תצוגת עובד: הפעלת בלוקי עבודה עמוקה פרטיים, שמירה על איזון יום העבודה והטבות רווחה.',
    employeeSelfNotice:
      'תצוגת עובד: הפעלת בלוקי עבודה עמוקה פרטיים, שמירה על איזון יום העבודה והטבות רווחה.',
    launchFocusButton: 'פתיחת מפגש מיקוד אישי',
    aggregateParticipationLabel: 'השתתפות ביעדים',
    aggregateMinutesLabel: 'סה״כ דקות שבועיות מצרפי',
    healthyBreaksLabel: 'שיעור הפסקות בריאות',
    activeMembersLabel: 'משתתפים פעילים',
    orgGoalsTitle: 'יעדי רווחה ארגוניים',
    reportsExportCta: 'הפקת סיכום מצרפי',
    reportsExportNotice:
      'הדוח המצרפי הופק מקומית — ללא שום טיימרים או אירועים של עובדים בודדים.',
    adminNavLabel: 'ניהול ארגון',
    roleNames: {
      employee: 'עובד/ת',
      manager: 'מנהל/ת צוות',
      'work:admin': 'מנהל/ת ארגון',
      'work:owner': 'בעל/ת עסק',
      'work:branch_admin': 'מנהל/ת סניף',
      'work:customer': 'חבר/ת מועדון',
    },
  },
  adminPanel: {
    headingSchool: 'FOCUS Rewards — ניהול ארגון',
    headingWork: 'FOCUS Rewards — ניהול ארגון',
    subheading:
      'פרופיל ארגון, מחלקות וצוותים, מטריצת תפקידים והרשאות וניהול מנויים',
    rbacNotice:
      'בקרת הרשאות מבוססת תפקיד: הפעולות כפופות להרשאות החברה, הסניף והצוות.',
    tabs: {
      profile: 'פרופיל חברה',
      structures: 'מחלקות וצוותים',
      memberships: 'חברים והרשאות',
      subscription: 'מנוי ושימוש',
      settings: 'הגדרות',
    },
    orgStatusLabel: 'סטטוס ארגון',
    countryLabel: 'מדינה / תחום שיפוט',
    defaultLocaleLabel: 'שפת ברירת מחדל',
    subscriptionStatusLabel: 'מצב מנוי',
    seatLimitLabel: 'מגבלת מושבים מוקצית',
    activeUsageLabel: 'עובדים פעילים כעת',
    viewPricingCta: 'השוואת מסלולים ותמחור',
  },
  pricingPage: {
    heading: 'תמחור ארגוני ומנויי B2B',
    subheading:
      'בנוי ממנוי בסיס לחברה בתוספת תעריף שקוף לעובד פעיל.',
    disclaimerTitle: 'מודל רישוי שקוף לחברות וארגונים',
    disclaimerBody:
      'חשבו את התקציב החודשי או השנתי המוערך למטה. התאמות נפח וחשבוניות מוגדרות בעת הצטרפות החברה.',
    schoolTab: 'צוותים בצמיחה',
    workTab: 'ארגונים ורשתות',
    monthlyLabel: 'חיוב חודשי',
    annualLabel: 'חיוב שנתי',
    annualSavingsLabel: 'חיסכון בחיוב שנתי (-10%)',
    activeUsersSliderLabel: 'אומדן עובדים פעילים בחודש',
    baseFeeLabel: 'מנוי בסיס לחברה',
    perActiveUserLabel: 'עלות מושבים פעילים',
    illustrativeEstimateLabel: 'סה״כ אומדן חודשי',
    requestProposalCta: 'בקשת הצעת פיילוט מותאמת',
    proposalSentTitle: 'בקשת הצעת הפיילוט נשמרה',
    proposalSentBody:
      'התוכנית וכמות המושבים המוערכת נשמרו לצורך המשך תהליך ההצטרפות.',
    comparisonHeading: 'בידוד נתונים וממשל ארגוני',
    comparisonFeatures: [
      {
        feature: 'בידוד נתונים ברמת חברה ולקוח',
        schoolValue: 'מחיצת נתונים מבודדת לחברה',
        workValue: 'סביבת עבודה ארגונית מבודדת לחלוטין',
      },
      {
        feature: 'פרטיות מפגש אישי',
        schoolValue: 'פרטי לעובד בלבד (מוסתר ממנהלים)',
        workValue: 'פרטי לעובד בלבד (מוסתר ממנהלים)',
      },
      {
        feature: 'היררכיה ארגונית',
        schoolValue: 'סניפים, מחלקות וצוותים',
        workValue: 'מחלקות, צוותים ויחידות עבודה',
      },
      {
        feature: 'קטלוג תגמולים והוקרה',
        schoolValue: 'הטבות רווחה ואירוח ארגוניות',
        workValue: 'קטלוג הטבות, ציוד וכרטיסים עסקי',
      },
      {
        feature: 'שפות נתמכות',
        schoolValue: 'עברית, אנגלית, גאורגית',
        workValue: 'עברית, אנגלית, גאורגית',
      },
    ],
  },
  authModal: {
    signInTitle: 'כניסה למרחב העבודה של FOCUS Rewards',
    registerTitle: 'פתיחת חשבון חברה ב-FOCUS Rewards',
    previewNotice:
      'בחרו פרופיל ארגוני מיידי או התחברו עם פרטי החברה לבדיקת הפרדת הרשאות ופרטיות.',
    personaPickerLabel: 'בחירת תפקיד וסביבה',
    orgNameLabel: 'שם החברה',
    emailLabel: 'דוא״ל עסקי',
    domainSelectLabel: 'סביבת עבודה',
    submitSignIn: 'כניסה למרחב העבודה',
    submitRegister: 'פתיחת חשבון',
    cancelLabel: 'סגירה',
    registerSuccess:
      'סביבת העבודה מוכנה. מעבירים אותך לסביבת החברה שנבחרה.',
  },
};
