/**
 * @fileoverview Trilingual (English, Native Israeli Hebrew RTL, Georgian LTR) copy
 * for the 4-tab illustrative Product Demonstration and the complete 15-question FAQ
 * on the FOCUS Rewards public homepage.
 *
 * All product preview figures are explicitly labeled as illustrative scenarios.
 * Brand names "FOCUS Rewards" and "FocusCoins" stay in English in every locale.
 */

import type { LocaleCode } from './types';

export type InsightsPreviewTabId = 'budgets' | 'goals' | 'approvals' | 'employee';
export type FaqTopicId = 'all' | 'platform' | 'bonuses' | 'privacy';

export interface LandingFaqItem {
  readonly id: string;
  readonly topic: Exclude<FaqTopicId, 'all'>;
  readonly question: string;
  readonly answer: string;
}

export interface LandingInteractiveCopy {
  readonly insights: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly illustrativeDisclosure: string;
    readonly tabs: ReadonlyArray<{
      readonly id: InsightsPreviewTabId;
      readonly label: string;
      readonly caption: string;
    }>;
    readonly budgetsPanel: {
      readonly title: string;
      readonly periodLabel: string;
      readonly monthlyBudgetLabel: string;
      readonly allocatedLabel: string;
      readonly pendingLabel: string;
      readonly remainingLabel: string;
      readonly separatePoolNote: string;
      readonly poolsHeading: string;
      readonly departmentsHeading: string;
      readonly pools: ReadonlyArray<{
        readonly label: string;
        readonly amount: number;
        readonly used: number;
        readonly isCoins?: boolean;
      }>;
      readonly departments: ReadonlyArray<{
        readonly name: string;
        readonly allocated: number;
        readonly utilizedPct: number;
      }>;
    };
    readonly goalsPanel: {
      readonly title: string;
      readonly subtitle: string;
      readonly colGoal: string;
      readonly colType: string;
      readonly colWeight: string;
      readonly colStatus: string;
      readonly colScore: string;
      readonly weightedSummaryLabel: string;
      readonly excusedFootnote: string;
      readonly rows: ReadonlyArray<{
        readonly goal: string;
        readonly type: string;
        readonly weight: string;
        readonly status: string;
        readonly score: string;
        readonly isExcused?: boolean;
      }>;
    };
    readonly approvalsPanel: {
      readonly title: string;
      readonly subtitle: string;
      readonly advisoryNote: string;
      readonly employeeRole: string;
      readonly verifiedScoreLabel: string;
      readonly suggestedAmountLabel: string;
      readonly rationaleLabel: string;
      readonly rationaleText: string;
      readonly workflowHeading: string;
      readonly stages: ReadonlyArray<{
        readonly step: string;
        readonly actor: string;
        readonly state: string;
        readonly completed: boolean;
      }>;
      readonly payrollNote: string;
    };
    readonly employeePanel: {
      readonly title: string;
      readonly privacyNotice: string;
      readonly goalScoreLabel: string;
      readonly approvedBonusLabel: string;
      readonly focusCoinsLabel: string;
      readonly historyHeading: string;
      readonly records: ReadonlyArray<{
        readonly title: string;
        readonly category: string;
        readonly status: string;
        readonly value: string;
      }>;
    };
  };
  readonly faq: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly topics: ReadonlyArray<{
      readonly id: FaqTopicId;
      readonly label: string;
    }>;
    readonly items: readonly LandingFaqItem[];
  };
}

const EN_INTERACTIVE: LandingInteractiveCopy = {
  insights: {
    eyebrow: 'Interactive Product Preview',
    headline: 'See how budgets, verified goals, and approvals connect.',
    subtitle:
      'Switch between four illustrative workspace scenarios modeled directly on the FOCUS Rewards Bonus Management and Employee views.',
    illustrativeDisclosure:
      'Illustrative scenarios for product demonstration only — not real customer figures. Live workspaces calculate strictly from your organization’s verified records.',
    tabs: [
      {
        id: 'budgets',
        label: 'Budget Governance',
        caption: 'Illustrative scenario: monthly caps, separate FocusCoins pool, and department limits.',
      },
      {
        id: 'goals',
        label: 'Verified Goals',
        caption: 'Illustrative scenario: weighted quantitative & qualitative goals plus excused-leave handling.',
      },
      {
        id: 'approvals',
        label: 'Recommendations & Approval',
        caption: 'Illustrative scenario: explainable advisory bonus suggestion routed through human sign-off.',
      },
      {
        id: 'employee',
        label: 'Employee View',
        caption: 'Illustrative scenario: private personal view of verified goals and approved rewards.',
      },
    ],
    budgetsPanel: {
      title: 'Monthly Reward Budget Control',
      periodLabel: 'Illustrative Scenario · Q4',
      monthlyBudgetLabel: 'Monthly Monetary Cap',
      allocatedLabel: 'Approved & Distributed',
      pendingLabel: 'Pending Approval',
      remainingLabel: 'Remaining Available',
      separatePoolNote: 'FocusCoins Pool (Separate Non-Cash Ledger): 15,000 FC cap · 3,200 FC awarded',
      poolsHeading: 'Separate Reward Type Pools',
      departmentsHeading: 'Department Sub-Budget Utilization',
      pools: [
        { label: 'Cash Bonuses', amount: 8000, used: 4200 },
        { label: 'Gift Cards', amount: 2500, used: 950 },
        { label: 'Physical Rewards', amount: 1500, used: 450 },
        { label: 'FocusCoins (Separate)', amount: 15000, used: 3200, isCoins: true },
      ],
      departments: [
        { name: 'Customer Operations', allocated: 4500, utilizedPct: 62 },
        { name: 'Product & Engineering', allocated: 4500, utilizedPct: 48 },
        { name: 'Commercial & Growth', allocated: 3000, utilizedPct: 35 },
      ],
    },
    goalsPanel: {
      title: 'Weighted Goal Verification',
      subtitle: 'Only verified goals count toward recommendations. Approved excused leave is excluded without penalty.',
      colGoal: 'Goal',
      colType: 'Type',
      colWeight: 'Weight',
      colStatus: 'Verification',
      colScore: 'Result',
      weightedSummaryLabel: 'Verified Weighted Score (60% + 40% active weights)',
      excusedFootnote: 'Excused-leave goals are omitted from the denominator rather than scored as 0%.',
      rows: [
        {
          goal: 'Quarterly Client Onboarding SLA',
          type: 'Quantitative',
          weight: '60%',
          status: 'Verified by Manager',
          score: '110%',
        },
        {
          goal: 'Cross-Team Documentation Quality',
          type: 'Qualitative Rubric',
          weight: '40%',
          status: 'Verified by Reviewer',
          score: '95%',
        },
        {
          goal: 'Regional Conference Support',
          type: 'Quantitative',
          weight: 'Excluded',
          status: 'Approved Excused Leave',
          score: '—',
          isExcused: true,
        },
      ],
    },
    approvalsPanel: {
      title: 'Advisory Recommendation & Human Sign-Off',
      subtitle: 'Recommendations are advisory only. Financial rewards require explicit human approval at every stage.',
      advisoryNote: 'No automatic cash payouts · Manual edits require a written reason',
      employeeRole: 'Illustrative Employee · Customer Operations',
      verifiedScoreLabel: 'Verified Goal Score',
      suggestedAmountLabel: 'Advisory Cash Bonus',
      rationaleLabel: 'Calculation Basis',
      rationaleText:
        'Calculated from 104% weighted completion across 2 verified goals inside the Customer Operations sub-budget and configured per-employee min/max caps.',
      workflowHeading: 'Multi-Stage Approval Trail',
      stages: [
        { step: 'Stage 1 · Manager Review', actor: 'Department Manager', state: 'Approved with note', completed: true },
        { step: 'Stage 2 · Optional HR Check', actor: 'People Operations', state: 'Policy verified', completed: true },
        { step: 'Stage 3 · Final Owner Approval', actor: 'Business Owner / Admin', state: 'Awaiting sign-off', completed: false },
      ],
      payrollNote: 'Once approved, cash bonuses export to payroll in CSV/JSON with payout status tracking.',
    },
    employeePanel: {
      title: 'My Verified Goals & Approved Rewards',
      privacyNotice: 'Visible only to the employee and authorized reviewers. Company budgets and internal notes remain private.',
      goalScoreLabel: 'Verified Goal Score',
      approvedBonusLabel: 'Approved Cash Bonus',
      focusCoinsLabel: 'Approved FocusCoins',
      historyHeading: 'Approved Rewards & Fulfillment',
      records: [
        {
          title: 'Quarterly Performance Bonus',
          category: 'Cash Bonus',
          status: 'Exported to Payroll',
          value: '$1,250',
        },
        {
          title: 'Dining & Wellness Gift Card',
          category: 'Catalog Reward',
          status: 'Issued · Code Ready',
          value: 'BNS-8412',
        },
        {
          title: 'Verified Milestone Recognition',
          category: 'FocusCoins Ledger',
          status: 'Credited',
          value: '400 FC',
        },
      ],
    },
  },
  faq: {
    eyebrow: 'Frequently Asked Questions',
    headline: '15 clear answers about how FOCUS Rewards works.',
    subtitle: 'Everything below reflects real functionality built into FOCUS Rewards today.',
    topics: [
      { id: 'all', label: 'All Questions (15)' },
      { id: 'platform', label: 'Platform & Goals (5)' },
      { id: 'bonuses', label: 'Bonuses & Rewards (5)' },
      { id: 'privacy', label: 'Approvals & Privacy (5)' },
    ],
    items: [
      {
        id: 'faq-01',
        topic: 'platform',
        question: 'What is FOCUS Rewards and what problem does it solve?',
        answer:
          'FOCUS Rewards is a B2B employee performance, recognition, and bonus management platform. It helps organizations replace informal, impression-based bonus decisions with predefined goals, verified progress records, structured reward budgets, and accountable human approvals.',
      },
      {
        id: 'faq-02',
        topic: 'bonuses',
        question: 'Does FOCUS Rewards pay bonuses automatically based on focus time?',
        answer:
          'No. Focus time alone never triggers automatic financial payouts. Cash bonuses are driven by verified organization-defined goals, budget guardrails, and explicit human approval. Focus sessions are optional and can earn non-cash FocusCoins or contribute as one configured criterion inside an eligible goal.',
      },
      {
        id: 'faq-03',
        topic: 'bonuses',
        question: 'If an employee hits one goal, do they automatically receive money?',
        answer:
          'No. Reaching a goal does not automatically issue cash. Eligibility, weighting across all assigned goals, department budget caps, company policies, and human approvals always determine final rewards.',
      },
      {
        id: 'faq-04',
        topic: 'bonuses',
        question: 'What is the difference between FocusCoins and cash bonuses?',
        answer:
          'FocusCoins are a separate non-cash internal recognition balance used for everyday engagement and catalog rewards. Cash bonuses are monetary awards drawn strictly from your approved monetary bonus budget, requiring human sign-off and payroll export.',
      },
      {
        id: 'faq-05',
        topic: 'platform',
        question: 'What kinds of goals can businesses define and measure?',
        answer:
          'Organizations can create individual or team goals using quantitative numeric targets, milestone checklists, or structured qualitative rubrics — complete with custom weights, due dates, department assignment, and optional verified focus criteria.',
      },
      {
        id: 'faq-06',
        topic: 'platform',
        question: 'How does FOCUS Rewards handle approved leave or excused absences fairly?',
        answer:
          'When a goal period overlaps with approved excused leave, authorized reviewers can mark the affected goal as excused. The calculation engine removes that goal from the weighted denominator rather than scoring it as 0%, preventing unfair penalties.',
      },
      {
        id: 'faq-07',
        topic: 'privacy',
        question: 'Does FOCUS Rewards replace managerial judgment?',
        answer:
          'No. The platform provides predefined criteria, verified progress records, and explainable advisory recommendations so managers and business owners make better-informed, more consistent decisions — while keeping full human discretion and approval control.',
      },
      {
        id: 'faq-08',
        topic: 'privacy',
        question: 'How does the bonus approval workflow work?',
        answer:
          'By default, recommendations move through Manager review and final Business Owner / Admin approval, with an optional HR policy-check step. Any manual edit to a recommended amount requires a written justification logged in the audit trail.',
      },
      {
        id: 'faq-09',
        topic: 'bonuses',
        question: 'What types of rewards can organizations offer in FOCUS Rewards?',
        answer:
          'Organizations can govern four distinct reward tracks under one platform: approved Cash Bonuses, digital Gift Cards and Vouchers, Physical Rewards and corporate perks (gear, dining, wellness, learning, flexible time), and internal non-cash FocusCoins.',
      },
      {
        id: 'faq-10',
        topic: 'platform',
        question: 'How do monthly reward budgets and department caps work?',
        answer:
          'Business owners configure monthly, quarterly, or annual monetary caps, split sub-budgets across departments, set per-employee minimum and maximum limits, and maintain a completely separate non-cash FocusCoins pool so monetary budgets are never mixed.',
      },
      {
        id: 'faq-11',
        topic: 'bonuses',
        question: 'How are approved cash bonuses handed off to payroll?',
        answer:
          'FOCUS Rewards exports approved cash bonuses in clean CSV and JSON payroll files and tracks each record through pending, exported, and paid statuses. Direct third-party payroll API connectors are not bundled out of the box.',
      },
      {
        id: 'faq-12',
        topic: 'privacy',
        question: 'Does FOCUS Rewards monitor employee screens, cameras, or keystrokes?',
        answer:
          'No. Invasive surveillance telemetry is strictly prohibited in both code and policy. Verified Focus Sessions record only deliberate employee-initiated session lifecycle events (start, pause, resume, break, complete) with server-verified duration.',
      },
      {
        id: 'faq-13',
        topic: 'privacy',
        question: 'Who can see employee goals, scores, and bonuses?',
        answer:
          'Each company operates in an isolated tenant. Employees see only their own goals, verified progress, and approved rewards. Managers see their authorized team scope, Business Owners govern their own organization, and the Platform Owner cannot access private customer employee analytics.',
      },
      {
        id: 'faq-14',
        topic: 'platform',
        question: 'Which languages, currencies, and pricing options are supported?',
        answer:
          'FOCUS Rewards runs natively in English (LTR), Hebrew (full RTL), and Georgian (LTR) with multi-currency display. Pricing follows a transparent hybrid model — a plan base fee plus active employee seats — which you can estimate interactively on the Pricing page.',
      },
      {
        id: 'faq-15',
        topic: 'privacy',
        question: 'How can our organization test FOCUS Rewards?',
        answer:
          'You can explore transparent seat-based plans on the Pricing page, launch a self-serve organization trial directly from the site, or generate a pilot brief below to share with your leadership team.',
      },
    ],
  },
};

const HE_INTERACTIVE: LandingInteractiveCopy = {
  insights: {
    eyebrow: 'הדגמת המוצר',
    headline: 'כך מתחברים תקציבים, יעדים מאומתים ואישורי בונוס.',
    subtitle:
      'דפדפו בין ארבע תצוגות להמחשה המבוססות ישירות על מסכי ניהול הבונוסים וחוויית העובד ב-FOCUS Rewards.',
    illustrativeDisclosure:
      'תרחישים להמחשה בלבד — אלו אינם נתוני לקוח אמיתיים. בסביבת ארגון חיה כל מספר מחושב אך ורק מרשומות מאומתות.',
    tabs: [
      {
        id: 'budgets',
        label: 'בקרת תקציב',
        caption: 'תרחיש להמחשה: תקרה חודשית, מסגרת FocusCoins נפרדת ותקציבי מחלקות.',
      },
      {
        id: 'goals',
        label: 'יעדים מאומתים',
        caption: 'תרחיש להמחשה: שקלול יעדים כמותיים ואיכותיים והחרגת היעדרות מאושרת.',
      },
      {
        id: 'approvals',
        label: 'המלצות ואישורים',
        caption: 'תרחיש להמחשה: המלצת בונוס מנומקת העוברת בסבב אישור אנושי.',
      },
      {
        id: 'employee',
        label: 'מבט העובד',
        caption: 'תרחיש להמחשה: תצוגה אישית ופרטית של יעדים מאומתים ותגמולים שאושרו.',
      },
    ],
    budgetsPanel: {
      title: 'בקרת תקציב תגמולים חודשי',
      periodLabel: 'תרחיש להמחשה · רבעון 4',
      monthlyBudgetLabel: 'תקרה כספית חודשית',
      allocatedLabel: 'אושר וחולק',
      pendingLabel: 'ממתין לאישור',
      remainingLabel: 'יתרה זמינה',
      separatePoolNote: 'מסגרת FocusCoins (נפרדת ולא-כספית): תקרת 15,000 FC · הוענקו 3,200 FC',
      poolsHeading: 'תקציבים נפרדים לפי סוג תגמול',
      departmentsHeading: 'ניצול תתי-תקציב לפי מחלקה',
      pools: [
        { label: 'בונוסים כספיים', amount: 8000, used: 4200 },
        { label: 'כרטיסי מתנה ושוברים', amount: 2500, used: 950 },
        { label: 'מתנות פיזיות והטבות', amount: 1500, used: 450 },
        { label: 'FocusCoins (מסגרת נפרדת)', amount: 15000, used: 3200, isCoins: true },
      ],
      departments: [
        { name: 'תפעול ושירות לקוחות', allocated: 4500, utilizedPct: 62 },
        { name: 'מוצר והנדסה', allocated: 4500, utilizedPct: 48 },
        { name: 'מכירות וצמיחה', allocated: 3000, utilizedPct: 35 },
      ],
    },
    goalsPanel: {
      title: 'שקלול יעדים מאומתים',
      subtitle: 'רק יעדים שאומתו נכנסים לחישוב ההמלצה. היעדרות מאושרת מוחרגת בלי לפגוע בציון.',
      colGoal: 'יעד',
      colType: 'סוג',
      colWeight: 'משקל',
      colStatus: 'אימות',
      colScore: 'תוצאה',
      weightedSummaryLabel: 'ציון משוקלל מאומת (60% + 40% משקולות פעילים)',
      excusedFootnote: 'יעדים בהיעדרות מאושרת מושמטים מהמכנה ואינם מקבלים ציון 0%.',
      rows: [
        {
          goal: 'עמידה ב-SLA קליטת לקוחות',
          type: 'כמותי',
          weight: '60%',
          status: 'אומת על ידי מנהל',
          score: '110%',
        },
        {
          goal: 'איכות תיעוד בין-צוותי',
          type: 'מחוון איכותי',
          weight: '40%',
          status: 'אומת על ידי בודק',
          score: '95%',
        },
        {
          goal: 'תמיכה בכנס אזורי',
          type: 'כמותי',
          weight: 'מוחרג',
          status: 'היעדרות מאושרת',
          score: '—',
          isExcused: true,
        },
      ],
    },
    approvalsPanel: {
      title: 'המלצת בונוס מנומקת ואישור אנושי',
      subtitle: 'ההמלצה היא כלי עזר בלבד. כל תגמול כספי מחייב אישור אנושי מפורש בכל שלב.',
      advisoryNote: 'אין תשלומים אוטומטיים · כל עריכה ידנית מחייבת נימוק כתוב',
      employeeRole: 'עובד לדוגמה · תפעול ושירות לקוחות',
      verifiedScoreLabel: 'ציון יעדים מאומת',
      suggestedAmountLabel: 'המלצה לבונוס כספי',
      rationaleLabel: 'בסיס החישוב',
      rationaleText:
        'מחושב מציון משוקלל של 104% בשני יעדים מאומתים, בתוך תת-התקציב של המחלקה וגבולות המינימום/מקסימום לעובד.',
      workflowHeading: 'מסלול אישורים מדורג',
      stages: [
        { step: 'שלב 1 · סקירת מנהל', actor: 'מנהל מחלקה', state: 'אושר עם הערה', completed: true },
        { step: 'שלב 2 · בדיקת משאבי אנוש', actor: 'משאבי אנוש (אופציונלי)', state: 'תואם מדיניות', completed: true },
        { step: 'שלב 3 · אישור סופי', actor: 'בעל עסק / אדמין', state: 'ממתין לחתימה', completed: false },
      ],
      payrollNote: 'לאחר האישור הסופי, הבונוס עובר לייצוא שכר ב-CSV/JSON ולמעקב ביצוע תשלום.',
    },
    employeePanel: {
      title: 'היעדים המאומתים והתגמולים שלי',
      privacyNotice: 'גלוי רק לעובד ולמאשרים מורשים. תקציבי החברה והערות פנימיות נשארים חסויים.',
      goalScoreLabel: 'ציון יעדים מאומת',
      approvedBonusLabel: 'בונוס כספי שאושר',
      focusCoinsLabel: 'FocusCoins שאושרו',
      historyHeading: 'תגמולים מאושרים וסטטוס מימוש',
      records: [
        {
          title: 'בונוס ביצועים רבעוני',
          category: 'בונוס כספי',
          status: 'יוצא לשכר',
          value: '$1,250',
        },
        {
          title: 'שובר מסעדות ופנאי',
          category: 'קטלוג הטבות',
          status: 'הונפק · קוד מוכן',
          value: 'BNS-8412',
        },
        {
          title: 'הוקרה על אבן דרך מאומתת',
          category: 'יתרת FocusCoins',
          status: 'זוכה לחשבון',
          value: '400 FC',
        },
      ],
    },
  },
  faq: {
    eyebrow: 'שאלות נפוצות',
    headline: '15 תשובות ברורות על איך FOCUS Rewards עובדת.',
    subtitle: 'כל תשובה מתארת בדיוק את היכולות הקיימות והפעילות ב-FOCUS Rewards היום.',
    topics: [
      { id: 'all', label: 'כל השאלות (15)' },
      { id: 'platform', label: 'פלטפורמה ויעדים (5)' },
      { id: 'bonuses', label: 'בונוסים ותגמולים (5)' },
      { id: 'privacy', label: 'אישורים ופרטיות (5)' },
    ],
    items: [
      {
        id: 'faq-01',
        topic: 'platform',
        question: 'מהי FOCUS Rewards ואיזו בעיה היא פותרת?',
        answer:
          'FOCUS Rewards היא פלטפורמה עסקית לניהול ביצועים, הוקרה ובונוסים לעובדים. היא עוזרת לארגונים לעבור מהחלטות בונוס המבוססות על התרשמות אישית ליעדים שנקבעו מראש, התקדמות מאומתת, בקרת תקציב ואישורים אנושיים מתועדים.',
      },
      {
        id: 'faq-02',
        topic: 'bonuses',
        question: 'האם FOCUS Rewards משלמת בונוסים אוטומטית לפי שעות מיקוד?',
        answer:
          'לא. זמן מיקוד לבדו לעולם אינו מזכה אוטומטית בבונוס כספי. בונוסים נקבעים לפי יעדים ארגוניים מאומתים, תקציב מוגדר ואישור אנושי. סשני מיקוד הם כלי אופציונלי לצבירת FocusCoins או כמדד משני ביעד שהארגון הגדיר.',
      },
      {
        id: 'faq-03',
        topic: 'bonuses',
        question: 'האם עמידה ביעד אחד מבטיחה אוטומטית תשלום כספי?',
        answer:
          'לא. עמידה ביעד בודד אינה מפעילה תשלום אוטומטי. הזכאות והסכום תלויים במדיניות הארגון, בשקלול כלל היעדים, בתקציב המחלקה ובאישורים הנדרשים.',
      },
      {
        id: 'faq-04',
        topic: 'bonuses',
        question: 'מה ההבדל בין FocusCoins לבונוס כספי?',
        answer:
          'FocusCoins הם יתרת הוקרה פנימית לא-כספית לפעילות שוטפת ומימוש בקטלוג ההטבות. בונוסים כספיים מנוהלים בתקציב כספי נפרד, מחייבים אישור אנושי ומועברים לייצוא שכר.',
      },
      {
        id: 'faq-05',
        topic: 'platform',
        question: 'אילו סוגי יעדים עסקים יכולים להגדיר ולמדוד?',
        answer:
          'אפשר להגדיר יעדים אישיים או צוותיים באמצעות מדדים כמותיים, אבני דרך או מחווני הערכה איכותיים — כולל משקולות מותאמות, תאריכי יעד, שיוך למחלקות ושילוב אופציונלי של קריטריון מיקוד מאומת.',
      },
      {
        id: 'faq-06',
        topic: 'platform',
        question: 'איך המערכת מתמודדת בהוגנות עם חופשה או היעדרות מאושרת?',
        answer:
          'כשתקופת יעד חופפת לחופשה או היעדרות מאושרת, גורם מוסמך יכול לסמן את היעד כמוחרג. מנוע החישוב משמיט את היעד מהמכנה המשוקלל במקום לתת לו ציון 0%, כך שהעובד אינו נפגע שלא בצדק.',
      },
      {
        id: 'faq-07',
        topic: 'privacy',
        question: 'האם המערכת מבטלת את שיקול הדעת של המנהל?',
        answer:
          'לא. המערכת מספקת קריטריונים מוסכמים, נתונים מאומתים והמלצות מנומקות כדי לעזור למנהלים ולבעלי עסקים לקבל החלטות הוגנות ועקביות יותר — תוך שמירה מלאה על שיקול הדעת והאישור האנושי.',
      },
      {
        id: 'faq-08',
        topic: 'privacy',
        question: 'איך עובד תהליך האישור של בונוסים?',
        answer:
          'כברירת מחדל ההמלצות עוברות סקירת מנהל ואישור סופי של בעל העסק או מנהל הארגון, עם שלב בדיקה אופציונלי של משאבי אנוש. כל שינוי ידני בסכום מחייב נימוק כתוב הנשמר ביומן הביקורת.',
      },
      {
        id: 'faq-09',
        topic: 'bonuses',
        question: 'אילו סוגי תגמולים ארגון יכול להציע ב-FOCUS Rewards?',
        answer:
          'ניתן לנהל תחת מערכת אחת ארבעה מסלולי תגמול מופרדים: בונוסים כספיים מאושרים, כרטיסי מתנה ושוברים דיגיטליים, מתנות פיזיות והטבות ארגוניות (ציוד, מסעדות, בריאות, הכשרה וגמישות בזמן), ו-FocusCoins להוקרה שוטפת.',
      },
      {
        id: 'faq-10',
        topic: 'platform',
        question: 'איך עובדות תקרות התקציב החודשיות ותתי-התקציבים למחלקות?',
        answer:
          'בעל העסק מגדיר תקרה כספית חודשית, רבעונית או שנתית, מחלק תתי-תקציבים לפי מחלקות, קובע גבולות מינימום ומקסימום לעובד ומנהל תקרת FocusCoins נפרדת לחלוטין כדי שלא יהיה ערבוב בין תקציבים.',
      },
      {
        id: 'faq-11',
        topic: 'bonuses',
        question: 'איך בונוסים כספיים מועברים לשכר?',
        answer:
          'המערכת מייצאת בונוסים מאושרים בקובצי CSV ו-JSON מסודרים ומאפשרת מעקב סטטוס (ממתין, יוצא לשכר, שולם). חיבור API ישיר לתוכנות שכר חיצוניות אינו מובנה כברירת מחדל.',
      },
      {
        id: 'faq-12',
        topic: 'privacy',
        question: 'האם FOCUS Rewards מנטרת מסכים, מצלמות או הקלדות של עובדים?',
        answer:
          'לא. מעקב פולשני אסור לחלוטין בקוד ובמדיניות. סשני מיקוד מאומתים מתעדים רק אירועים שהעובד יוזם בעצמו (התחלה, השהיה, המשך, הפסקה וסיום) עם אימות משך בצד השרת.',
      },
      {
        id: 'faq-13',
        topic: 'privacy',
        question: 'מי יכול לראות יעדים, ציונים ובונוסים של עובדים?',
        answer:
          'כל ארגון פועל בסביבה מבודדת. עובדים רואים רק את היעדים והתגמולים שלהם, מנהלים רואים את הצוותים שבסמכותם, בעל העסק מנהל את הארגון שלו, ולבעל הפלטפורמה אין גישה לנתוני עובדים פרטיים של חברות לקוח.',
      },
      {
        id: 'faq-14',
        topic: 'platform',
        question: 'באילו שפות ומטבעות המערכת תומכת ואיך בנוי התמחור?',
        answer:
          'המערכת פועלת בעברית מלאה (RTL), באנגלית ובגאורגית עם תמיכה במטבעות מרובים. התמחור שקוף ומבוסס על מנוי בסיס לארגון בתוספת עלות לכל עובד פעיל — וניתן לחשב עלות משוערת ישירות במחשבון בעמוד התמחור.',
      },
      {
        id: 'faq-15',
        topic: 'privacy',
        question: 'איך אפשר להתנסות ב-FOCUS Rewards?',
        answer:
          'אפשר לעבור לעמוד התמחור כדי לבדוק את המסלולים, לפתוח מיד סביבת ניסיון עצמאית לעסק, או להכין למטה תקציר פיילוט לשיתוף עם ההנהלה.',
      },
    ],
  },
};

const KA_INTERACTIVE: LandingInteractiveCopy = {
  insights: {
    eyebrow: 'ინტერაქტიული პროდუქტის დემო',
    headline: 'ნახეთ როგორ უკავშირდება ბიუჯეტი, მიზნები და დამტკიცება.',
    subtitle:
      'გადაერთეთ ოთხ საილუსტრაციო სცენარს შორის, რომლებიც შექმნილია FOCUS Rewards-ის რეალური სამუშაო ეკრანების მიხედვით.',
    illustrativeDisclosure:
      'საილუსტრაციო სცენარები მხოლოდ გაცნობისთვის — არ არის რეალური კლიენტების მონაცემები. რეალურ სივრცეში ყველა რიცხვი ითვლება თქვენი დადასტურებული ჩანაწერებიდან.',
    tabs: [
      {
        id: 'budgets',
        label: 'ბიუჯეტის მართვა',
        caption: 'სცენარი: თვიური ლიმიტები, FocusCoins-ის ცალკე ფონდი და დეპარტამენტის ბიუჯეტები.',
      },
      {
        id: 'goals',
        label: 'დადასტურებული მიზნები',
        caption: 'სცენარი: წონიანი მიზნების გათვლა და დამტკიცებული შვებულების სამართლიანი გამორიცხვა.',
      },
      {
        id: 'approvals',
        label: 'რეკომენდაციები და დამტკიცება',
        caption: 'სცენარი: ახსნადი ბონუსის შეთავაზება მრავალეტაპიანი ადამიანური დამტკიცებით.',
      },
      {
        id: 'employee',
        label: 'თანამშრომლის ხედვა',
        caption: 'სცენარი: პირადი ხედვა დადასტურებულ მიზნებსა და დამტკიცებულ ჯილდოებზე.',
      },
    ],
    budgetsPanel: {
      title: 'თვიური ბონუსების ბიუჯეტის კონტროლი',
      periodLabel: 'საილუსტრაციო სცენარი · Q4',
      monthlyBudgetLabel: 'თვიური ფულადი ლიმიტი',
      allocatedLabel: 'დამტკიცებული და გაცემული',
      pendingLabel: 'დამტკიცების მოლოდინში',
      remainingLabel: 'დარჩენილი ხელმისაწვდომი',
      separatePoolNote: 'FocusCoins ფონდი (ცალკე არაფულადი ბალანსი): 15,000 FC ლიმიტი · 3,200 FC გაცემული',
      poolsHeading: 'ცალკე ფონდები ჯილდოს ტიპის მიხედვით',
      departmentsHeading: 'დეპარტამენტების ქვებიუჯეტების ათვისება',
      pools: [
        { label: 'ფულადი ბონუსები', amount: 8000, used: 4200 },
        { label: 'სასაჩუქრე ბარათები', amount: 2500, used: 950 },
        { label: 'ფიზიკური ჯილდოები', amount: 1500, used: 450 },
        { label: 'FocusCoins (ცალკე)', amount: 15000, used: 3200, isCoins: true },
      ],
      departments: [
        { name: 'მომხმარებელთა ოპერაციები', allocated: 4500, utilizedPct: 62 },
        { name: 'პროდუქტი და ინჟინერია', allocated: 4500, utilizedPct: 48 },
        { name: 'კომერციული და ზრდა', allocated: 3000, utilizedPct: 35 },
      ],
    },
    goalsPanel: {
      title: 'მიზნების წონიანი შეფასება',
      subtitle: 'გათვლაში შედის მხოლოდ დადასტურებული მიზნები. შვებულება გამოირიცხება ჯარიმის გარეშე.',
      colGoal: 'მიზანი',
      colType: 'ტიპი',
      colWeight: 'წონა',
      colStatus: 'დადასტურება',
      colScore: 'შედეგი',
      weightedSummaryLabel: 'დადასტურებული წონიანი ქულა (60% + 40% აქტიური წონა)',
      excusedFootnote: 'დამტკიცებული შვებულების მიზნები ამოღებულია მნიშვნელიდან 0%-ის ნაცვლად.',
      rows: [
        {
          goal: 'კლიენტების ჩართვის კვარტალური SLA',
          type: 'რაოდენობრივი',
          weight: '60%',
          status: 'მენეჯერმა დაადასტურა',
          score: '110%',
        },
        {
          goal: 'გუნდებს შორის დოკუმენტაციის ხარისხი',
          type: 'ხარისხობრივი რუბრიკა',
          weight: '40%',
          status: 'შემფასებელმა დაადასტურა',
          score: '95%',
        },
        {
          goal: 'რეგიონული კონფერენციის მხარდაჭერა',
          type: 'რაოდენობრივი',
          weight: 'გამორიცხული',
          status: 'დამტკიცებული შვებულება',
          score: '—',
          isExcused: true,
        },
      ],
    },
    approvalsPanel: {
      title: 'სარეკომენდაციო გათვლა და ადამიანური დამტკიცება',
      subtitle: 'რეკომენდაცია მხოლოდ დამხმარეა. ფულადი ჯილდო მოითხოვს ადამიანის თანხმობას ყველა ეტაპზე.',
      advisoryNote: 'ავტომატური ფულადი გადახდები არ არსებობს · ცვლილება მოითხოვს წერილობით მიზეზს',
      employeeRole: 'საილუსტრაციო თანამშრომელი · ოპერაციები',
      verifiedScoreLabel: 'დადასტურებული ქულა',
      suggestedAmountLabel: 'სარეკომენდაციო ბონუსი',
      rationaleLabel: 'გათვლის საფუძველი',
      rationaleText:
        'გამოთვლილია 2 დადასტურებული მიზნის 104%-იანი წონიანი შესრულებიდან, დეპარტამენტის ბიუჯეტისა და ლიმიტების ფარგლებში.',
      workflowHeading: 'დამტკიცების ეტაპები',
      stages: [
        { step: 'ეტაპი 1 · მენეჯერის განხილვა', actor: 'დეპარტამენტის მენეჯერი', state: 'დამტკიცდა შენიშვნით', completed: true },
        { step: 'ეტაპი 2 · HR შემოწმება', actor: 'ადამიანური რესურსები', state: 'პოლიტიკა შემოწმდა', completed: true },
        { step: 'ეტაპი 3 · საბოლოო დამტკიცება', actor: 'მფლობელი / ადმინი', state: 'ელოდება დამტკიცებას', completed: false },
      ],
      payrollNote: 'დამტკიცების შემდეგ ფულადი ბონუსი ექსპორტირდება CSV/JSON ფორმატში გადახდის აღრიცხვით.',
    },
    employeePanel: {
      title: 'ჩემი დადასტურებული მიზნები და ჯილდოები',
      privacyNotice: 'ხილულია მხოლოდ თანამშრომლისა და უფლებამოსილი შემფასებლებისთვის.',
      goalScoreLabel: 'დადასტურებული ქულა',
      approvedBonusLabel: 'დამტკიცებული ბონუსი',
      focusCoinsLabel: 'დამტკიცებული FocusCoins',
      historyHeading: 'დამტკიცებული ჯილდოების ისტორია',
      records: [
        {
          title: 'კვარტალური შედეგების ბონუსი',
          category: 'ფულადი ბონუსი',
          status: 'ექსპორტირებულია სახელფასოში',
          value: '$1,250',
        },
        {
          title: 'კვებისა და ველნესის ვაუჩერი',
          category: 'კატალოგის ჯილდო',
          status: 'გაცემულია · კოდი მზადაა',
          value: 'BNS-8412',
        },
        {
          title: 'დადასტურებული მიღწევის აღიარება',
          category: 'FocusCoins ბალანსი',
          status: 'ჩარიცხულია',
          value: '400 FC',
        },
      ],
    },
  },
  faq: {
    eyebrow: 'ხშირად დასმული კითხვები',
    headline: '15 მკაფიო პასუხი FOCUS Rewards-ის მუშაობაზე.',
    subtitle: 'თითოეული პასუხი ასახავს იმ ფუნქციონალს, რომელიც დღეს რეალურად მუშაობს FOCUS Rewards-ში.',
    topics: [
      { id: 'all', label: 'ყველა კითხვა (15)' },
      { id: 'platform', label: 'პლატფორმა და მიზნები (5)' },
      { id: 'bonuses', label: 'ბონუსები და ჯილდოები (5)' },
      { id: 'privacy', label: 'დამტკიცება და კონფიდენციალურობა (5)' },
    ],
    items: [
      {
        id: 'faq-01',
        topic: 'platform',
        question: 'რა არის FOCUS Rewards და რა პრობლემას წყვეტს?',
        answer:
          'FOCUS Rewards არის B2B პლატფორმა თანამშრომელთა შეფასების, აღიარებისა და ბონუსების მართვისთვის. ის ეხმარება კომპანიებს სუბიექტური ბონუსები შეცვალონ წინასწარ შეთანხმებული მიზნებით, დადასტურებული შედეგებით, ბიუჯეტის კონტროლითა და ადამიანური დამტკიცებით.',
      },
      {
        id: 'faq-02',
        topic: 'bonuses',
        question: 'იხდის თუ არა FOCUS Rewards ბონუსს ავტომატურად ფოკუსის დროის მიხედვით?',
        answer:
          'არა. ფოკუსის დრო ავტომატურად არასოდეს გასცემს ფულად ბონუსს. ფულადი ჯილდოები ეფუძნება დადასტურებულ მიზნებს, ბიუჯეტის წესებსა და ადამიანურ დამტკიცებას. ფოკუს სესიები არჩევითია FocusCoins-ისთვის ან კონკრეტული მიზნის ერთ-ერთ კრიტერიუმად.',
      },
      {
        id: 'faq-03',
        topic: 'bonuses',
        question: 'ერთი მიზნის შესრულება ავტომატურად ნიშნავს ფულად ბონუსს?',
        answer:
          'არა. საბოლოო ჯილდო ყოველთვის დამოკიდებულია კომპანიის პოლიტიკაზე, ყველა მიზნის წონაზე, ბიუჯეტის ლიმიტებსა და საჭირო დამტკიცებებზე.',
      },
      {
        id: 'faq-04',
        topic: 'bonuses',
        question: 'რით განსხვავდება FocusCoins ფულადი ბონუსისგან?',
        answer:
          'FocusCoins არის ცალკე არაფულადი აღიარების ბალანსი ყოველდღიური მიღწევებისა და კატალოგისთვის. ფულადი ბონუსები გაიცემა მხოლოდ დამტკიცებული ფულადი ბიუჯეტიდან და ექსპორტირდება სახელფასოში.',
      },
      {
        id: 'faq-05',
        topic: 'platform',
        question: 'რა ტიპის მიზნების განსაზღვრა შეუძლია კომპანიას?',
        answer:
          'კომპანიებს შეუძლიათ შექმნან ინდივიდუალური და გუნდური მიზნები რაოდენობრივი მაჩვენებლებით, ეტაპებით ან ხარისხობრივი რუბრიკებით — წონებით, ვადებით, დეპარტამენტის მიბმითა და არჩევითი ფოკუს კრიტერიუმით.',
      },
      {
        id: 'faq-06',
        topic: 'platform',
        question: 'როგორ ითვალისწინებს სისტემა დამტკიცებულ შვებულებას?',
        answer:
          'თუ მიზნის პერიოდი ემთხვევა დამტკიცებულ შვებულებას, უფლებამოსილ შემფასებელს შეუძლია ეს მიზანი მონიშნოს როგორც გამორიცხული. სისტემა მას იღებს წონიანი მნიშვნელიდან 0%-ის დაწერის ნაცვლად.',
      },
      {
        id: 'faq-07',
        topic: 'privacy',
        question: 'ანაცვლებს თუ არა პლატფორმა მენეჯერის გადაწყვეტილებას?',
        answer:
          'არა. სისტემა აძლევს მენეჯერებს ობიექტურ მონაცემებს, მკაფიო კრიტერიუმებსა და სარეკომენდაციო გათვლებს, ხოლო საბოლოო გადაწყვეტილება და დამტკიცება ადამიანებს რჩებათ.',
      },
      {
        id: 'faq-08',
        topic: 'privacy',
        question: 'როგორ მუშაობს დამტკიცების პროცესი?',
        answer:
          'სტანდარტულად რეკომენდაცია გადის მენეჯერის განხილვას და მფლობელის/ადმინის საბოლოო დამტკიცებას (არჩევითი HR ეტაპით). თანხის ნებისმიერი ცვლილება მოითხოვს წერილობით მიზეზს.',
      },
      {
        id: 'faq-09',
        topic: 'bonuses',
        question: 'რა ტიპის ჯილდოების შეთავაზებაა შესაძლებელი FOCUS Rewards-ში?',
        answer:
          'ერთ სივრცეში იმართება ჯილდოების ოთხი მიმართულება: დამტკიცებული ფულადი ბონუსები, ციფრული სასაჩუქრე ბარათები, ფიზიკური ჯილდოები და კორპორატიული ბენეფიტები, ასევე არაფულადი FocusCoins.',
      },
      {
        id: 'faq-10',
        topic: 'platform',
        question: 'როგორ მუშაობს თვიური ბიუჯეტები და დეპარტამენტის ლიმიტები?',
        answer:
          'ბიზნესის მფლობელი ადგენს თვიურ, კვარტალურ ან წლიურ ფულად ლიმიტს, ანაწილებს ქვებიუჯეტებს დეპარტამენტებზე, განსაზღვრავს ინდივიდუალურ ზღვრებს და ცალკე მართავს FocusCoins-ის ფონდს.',
      },
      {
        id: 'faq-11',
        topic: 'bonuses',
        question: 'როგორ გადაეცემა დამტკიცებული ფულადი ბონუსები სახელფასო სისტემას?',
        answer:
          'დამტკიცებული ფულადი ბონუსები ექსპორტირდება CSV და JSON ფაილებში გადახდის სტატუსის აღრიცხვით. მესამე მხარის სახელფასო API ინტეგრაციები ავტომატურად ჩაშენებული არ არის.',
      },
      {
        id: 'faq-12',
        topic: 'privacy',
        question: 'აკონტროლებს თუ არა FOCUS Rewards ეკრანს, კამერას ან კლავიატურას?',
        answer:
          'არა. ფარული თვალთვალი მკაცრად აკრძალულია კოდსა და პოლიტიკაში. დადასტურებული ფოკუს სესიები აღრიცხავს მხოლოდ თანამშრომლის მიერ დაწყებულ სესიის ეტაპებს სერვერული დროის შემოწმებით.',
      },
      {
        id: 'faq-13',
        topic: 'privacy',
        question: 'ვინ ხედავს თანამშრომლების მიზნებსა და ბონუსებს?',
        answer:
          'ყველა კომპანია მუშაობს იზოლირებულ გარემოში. თანამშრომელი ხედავს მხოლოდ საკუთარ მონაცემებს, მენეჯერი — თავის გუნდს, ხოლო პლატფორმის მფლობელს არ აქვს წვდომა კლიენტი კომპანიების თანამშრომლების შიდა ანალიტიკაზე.',
      },
      {
        id: 'faq-14',
        topic: 'platform',
        question: 'რა ენები, ვალუტები და ტარიფებია მხარდაჭერილი?',
        answer:
          'FOCUS Rewards მუშაობს ინგლისურ (LTR), ებრაულ (სრული RTL) და ქართულ (LTR) ენებზე მრავალვალუტიანი ჩვენებით. ფასი შედგება გეგმის საბაზისო ტარიფისა და აქტიური თანამშრომლების რაოდენობისგან — გამოთვლა შესაძლებელია ფასების გვერდის კალკულატორში.',
      },
      {
        id: 'faq-15',
        topic: 'privacy',
        question: 'როგორ შეუძლია ჩვენს კომპანიას FOCUS Rewards-ის გამოცდა?',
        answer:
          'შეგიძლიათ ნახოთ ფასების გვერდი, გახსნათ თვითმომსახურე საცდელი სივრცე პირდაპირ საიტიდან ან მოამზადოთ პილოტის მოთხოვნა ქვემოთ მოცემული ფორმით.',
      },
    ],
  },
};

export const LANDING_INTERACTIVE_COPY: Record<LocaleCode, LandingInteractiveCopy> = {
  en: EN_INTERACTIVE,
  he: HE_INTERACTIVE,
  ka: KA_INTERACTIVE,
};
