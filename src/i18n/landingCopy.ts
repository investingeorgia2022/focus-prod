/**
 * @fileoverview Refined, high-impact trilingual (English, Native Israeli Hebrew RTL,
 * Georgian LTR) homepage messaging for FOCUS Rewards.
 *
 * Principle: LESS TEXT. MORE IMPACT.
 * Central philosophy: moving away from subjective, impression-based bonus decisions
 * toward clear predefined goals, measurable achievements, and structured human-approved rewards.
 *
 * Brand names "FOCUS Rewards" and "FocusCoins" stay in English in every locale.
 */

import type { LocaleCode } from './types';
import { CORPORATE_REWARD_IMAGES } from '../shared/rewardMedia';

export interface WorkflowStageCopy {
  readonly stepNum: string;
  readonly shortLabel: string;
  readonly title: string;
  readonly summary: string;
  readonly outcome: string;
  readonly roleOwner: string;
  readonly checkpoints: readonly string[];
}

export interface RewardTrackItem {
  readonly id: string;
  readonly imageUrl?: string;
  readonly category: string;
  readonly title: string;
  readonly description: string;
  readonly policyTag: string;
  readonly isFocusCoins?: boolean;
}

export interface PublicLandingCopy {
  readonly nav: {
    readonly problem: string;
    readonly howItWorks: string;
    readonly gallery: string;
    readonly forBusinesses: string;
    readonly forEmployees: string;
    readonly rewards: string;
    readonly faq: string;
    readonly pricing: string;
    readonly login: string;
    readonly createBusiness: string;
  };
  readonly hero: {
    readonly kicker: string;
    readonly headline: string;
    readonly supportingHeadline: string;
    readonly subheadline: string;
    readonly primaryStartBusiness: string;
    readonly secondaryHowItWorks: string;
    readonly tertiaryPricing: string;
    readonly openWorkspace: string;
    readonly openBonusWorkspace: string;
    readonly openPlatformControl: string;
    readonly trustLine: readonly string[];
    readonly imageAlt: string;
    readonly captionLeft: string;
    readonly captionRight: string;
  };
  readonly problem: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly intro: string;
    readonly respectNote: string;
    readonly points: ReadonlyArray<{
      readonly num: string;
      readonly title: string;
      readonly description: string;
    }>;
  };
  readonly solution: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly governanceNoteTitle: string;
    readonly governanceNoteBody: string;
    readonly steps: ReadonlyArray<{
      readonly num: string;
      readonly title: string;
      readonly description: string;
    }>;
  };
  readonly gallery: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly title: string;
      readonly imageUrl: string;
      readonly alt: string;
    }>;
  };
  readonly approach: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly intro: string;
    readonly traditionalColumnTitle: string;
    readonly structuredColumnTitle: string;
    readonly comparisons: ReadonlyArray<{
      readonly dimension: string;
      readonly traditional: string;
      readonly structured: string;
    }>;
    readonly honestyNoteTitle: string;
    readonly honestyNoteBody: string;
    readonly imageAlt: string;
  };
  readonly howItWorks: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly ownerLabel: string;
    readonly outcomeLabel: string;
    readonly checkpointsLabel: string;
    readonly stages: readonly WorkflowStageCopy[];
  };
  readonly verifiedFocus: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly clarificationTitle: string;
    readonly clarificationBody: string;
    readonly pillars: ReadonlyArray<{
      readonly num: string;
      readonly title: string;
      readonly description: string;
    }>;
  };
  readonly employeeExperience: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly points: ReadonlyArray<{
      readonly num: string;
      readonly title: string;
      readonly description: string;
    }>;
    readonly ctaLabel: string;
    readonly sideImageAlt: string;
    readonly sideCaptionTitle: string;
    readonly sideCaptionBody: string;
  };
  readonly managerExperience: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly governanceNote: string;
    readonly points: ReadonlyArray<{
      readonly num: string;
      readonly title: string;
      readonly description: string;
    }>;
    readonly primaryCta: string;
    readonly secondaryCta: string;
    readonly sideImageAlt: string;
  };
  readonly rewardsAndBonuses: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly complianceNote: string;
    readonly browseCta: string;
    readonly tracks: readonly RewardTrackItem[];
  };
  readonly finalCta: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly subtitle: string;
    readonly primaryPricingCta: string;
    readonly secondaryStartCta: string;
    readonly signInCta: string;
    readonly readinessNote: string;
    readonly pilotHeading: string;
    readonly pilotSubtitle: string;
    readonly deliveryDisclosure: string;
    readonly workEmailLabel: string;
    readonly companyNameLabel: string;
    readonly companySizeLabel: string;
    readonly employeesSuffix: string;
    readonly prepareDraftLabel: string;
    readonly draftReadyTitle: string;
    readonly draftReadyBody: string;
    readonly copySummaryLabel: string;
    readonly copiedLabel: string;
    readonly openEmailLabel: string;
    readonly editFormLabel: string;
  };
  readonly footerSubtitle: string;
}

const EN_LANDING: PublicLandingCopy = {
  nav: {
    problem: 'The Problem',
    howItWorks: 'How It Works',
    gallery: 'In Action',
    forBusinesses: 'For Managers',
    forEmployees: 'For Employees',
    rewards: 'Rewards',
    faq: 'FAQ',
    pricing: 'Pricing',
    login: 'Log In',
    createBusiness: 'Start Free Trial',
  },
  hero: {
    kicker: 'Enterprise Focus & Bonus Governance',
    headline: "Don't Reward Who Gets Noticed.\nReward Who Delivers Results.",
    supportingHeadline: 'Bonuses based on achievement. Not personal impressions.',
    subheadline:
      'FOCUS Rewards helps businesses set clear goals, measure verified progress, and manage employee bonuses and rewards through a transparent, structured approval process.',
    primaryStartBusiness: 'Start for Your Business',
    secondaryHowItWorks: 'See How It Works',
    tertiaryPricing: 'Explore Pricing',
    openWorkspace: 'Open My Workspace',
    openBonusWorkspace: 'Open Bonus Management',
    openPlatformControl: 'Open Platform Control Center',
    trustLine: [
      'Predefined Goals & Budgets',
      'Verified Progress Tracking',
      'Human-Approved Rewards',
    ],
    imageAlt:
      'Employee working with deep concentration in a modern architectural office',
    captionLeft: 'FOCUS Rewards',
    captionRight: 'Clear Goals · Measurable Achievement · Human Approval',
  },
  problem: {
    eyebrow: 'The Problem',
    headline: 'Without a Clear System, Bonuses Become Guesswork.',
    intro:
      'When bonus decisions rely on informal impressions, even thoughtful leaders struggle to keep recognition consistent.',
    respectNote:
      'Shared criteria and verified progress make every reward decision clearer for leadership and employees alike.',
    points: [
      {
        num: '01',
        title: 'Results are not always visible',
        description:
          'Quiet contributors who consistently deliver on targets are easily overlooked next to louder voices.',
      },
      {
        num: '02',
        title: 'Inconsistent evaluation criteria',
        description:
          'Without shared standards, similar achievements earn very different bonuses across managers and teams.',
      },
      {
        num: '03',
        title: 'Employees feel overlooked',
        description:
          'When people cannot see what qualifies for a bonus, rewards lose their clarity and motivating impact.',
      },
      {
        num: '04',
        title: 'Disconnected goals and payouts',
        description:
          'Goals, progress updates, and reward decisions sit in separate tools, leaving leadership without one clear picture.',
      },
    ],
  },
  solution: {
    eyebrow: 'The FOCUS Solution',
    headline: 'Three Simple Steps From Goal to Approved Reward.',
    subtitle:
      'A structured operational flow that keeps expectations clear, progress measurable, and every payout accountable.',
    governanceNoteTitle: 'Human Approval on Every Financial Reward',
    governanceNoteBody:
      'Focus time alone does not automatically trigger cash bonuses. Financial rewards always require manager review and final leadership approval.',
    steps: [
      {
        num: '01',
        title: 'Set Goals & Budgets',
        description:
          'Businesses define measurable goals, reward criteria, and available budgets in advance.',
      },
      {
        num: '02',
        title: 'Measure Progress & Achievement',
        description:
          'FOCUS Rewards helps track relevant progress and verified focus activity according to organizational settings.',
      },
      {
        num: '03',
        title: 'Review, Approve & Reward',
        description:
          'Managers review recommendations, optional HR review can take place, and the business owner gives final approval before rewards are granted.',
      },
    ],
  },
  gallery: {
    eyebrow: 'FOCUS in Action',
    headline: 'Built for Focused Work, Fair Recognition, and Real Value.',
    subtitle:
      'Four pillars connecting everyday execution with transparent leadership oversight and rewards employees genuinely want.',
    items: [
      {
        id: 'focused-work',
        title: 'Focused Work',
        imageUrl: CORPORATE_REWARD_IMAGES.heroLanding,
        alt: 'Employee working with deep concentration in a modern professional office',
      },
      {
        id: 'recognition-achievement',
        title: 'Recognition & Achievement',
        imageUrl: CORPORATE_REWARD_IMAGES.galleryRecognition,
        alt: 'Executive congratulating an employee on a verified quarterly achievement in a modern office',
      },
      {
        id: 'premium-rewards',
        title: 'Premium Employee Rewards',
        imageUrl: CORPORATE_REWARD_IMAGES.galleryPremiumRewards,
        alt: 'Curated corporate rewards including gift cards, travel vouchers, presentation gift boxes, wellness items, and lifestyle perks',
      },
      {
        id: 'business-insights',
        title: 'Business Insights',
        imageUrl: CORPORATE_REWARD_IMAGES.technologyTabletWorkspace,
        alt: 'Business manager reviewing team performance metrics and reward budgets on a modern analytics screen',
      },
    ],
  },
  approach: {
    eyebrow: 'The FOCUS Approach',
    headline: 'Less Guesswork. More Measurable Recognition.',
    intro:
      'Define goals and budgets upfront, verify real progress, and route explainable bonus recommendations through structured human approval.',
    traditionalColumnTitle: 'Subjective Impressions',
    structuredColumnTitle: 'With FOCUS Rewards',
    comparisons: [
      {
        dimension: 'Criteria',
        traditional: 'End-of-quarter memory, rapport, and office visibility.',
        structured: 'Predefined quantitative and qualitative goals verified on record.',
      },
      {
        dimension: 'Calculation',
        traditional: 'Ad-hoc spreadsheets with uneven standards between managers.',
        structured: 'Weighted scoring and advisory suggestions inside department budget caps.',
      },
      {
        dimension: 'Approvals',
        traditional: 'Scattered email threads with no live budget control.',
        structured: 'Manager review, optional HR check, and final Owner sign-off with audit trail.',
      },
      {
        dimension: 'Clarity',
        traditional: 'Bonuses arrive as a surprise with little guidance on how to grow.',
        structured: 'Clear goals from day one and a private personal reward history.',
      },
    ],
    honestyNoteTitle: 'Better tools — human judgment stays in charge',
    honestyNoteBody:
      'FOCUS Rewards does not replace managerial discretion or trigger automatic cash payouts. It backs every decision with clear criteria, verified records, and accountable sign-off.',
    imageAlt:
      'A manager and employee having a transparent one-on-one review over clear documented goals',
  },
  howItWorks: {
    eyebrow: 'How It Works',
    headline: 'Five clear steps from goals to approved rewards.',
    subtitle:
      'Clear rules upfront, verified progress throughout, and human sign-off before anything is paid.',
    ownerLabel: 'Owner',
    outcomeLabel: 'Result',
    checkpointsLabel: 'Safeguards',
    stages: [
      {
        stepNum: '01',
        shortLabel: 'Define Goals',
        title: 'Businesses define clear goals and reward budgets',
        summary:
          'Set measurable KPIs, qualitative rubrics, weights, monthly monetary caps, and department sub-budgets before the cycle starts.',
        outcome: 'Active budget guardrails and agreed goal expectations.',
        roleOwner: 'Business Owner · Organization Admin',
        checkpoints: [
          'Monetary bonus budgets stay strictly separate from FocusCoins',
          'Per-employee min/max limits prevent accidental overspending',
        ],
      },
      {
        stepNum: '02',
        shortLabel: 'Align Employees',
        title: 'Employees know exactly what they need to achieve',
        summary:
          'Each employee sees their assigned goals, weights, deadlines, and policy rules privately — with zero hidden criteria.',
        outcome: 'Shared clarity before work begins.',
        roleOwner: 'Employee · Direct Manager',
        checkpoints: [
          'Only personal goals and approved rewards are shown to each employee',
          'Approved excused leave is excluded fairly instead of scored as zero',
        ],
      },
      {
        stepNum: '03',
        shortLabel: 'Measure & Verify',
        title: 'Track progress and optional verified focus activity',
        summary:
          'Employees update goal progress — and can run server-verified focus sessions when enabled — while managers verify real completion.',
        outcome: 'Audited performance scores ready for review.',
        roleOwner: 'Employee · Department Manager',
        checkpoints: [
          'Unverified progress never enters bonus calculations',
          'Focus sessions contribute only when explicitly configured by the business',
        ],
      },
      {
        stepNum: '04',
        shortLabel: 'Recommend & Review',
        title: 'Managers receive insights and bonus recommendations',
        summary:
          'FOCUS Rewards calculates explainable advisory bonus suggestions inside your budget caps and routes them through Manager, optional HR, and Owner approval.',
        outcome: 'Documented, human-approved bonus decisions.',
        roleOwner: 'Manager · Optional HR · Business Owner',
        checkpoints: [
          'Recommendations are advisory only — zero automatic cash payouts',
          'Every manual amount adjustment requires a written justification',
        ],
      },
      {
        stepNum: '05',
        shortLabel: 'Approve & Reward',
        title: 'Recognize achievements through approved rewards',
        summary:
          'Export approved cash bonuses to payroll (CSV/JSON) with payout tracking, or issue gift cards, physical rewards, and FocusCoins.',
        outcome: 'Fulfilled rewards visible privately in each employee’s history.',
        roleOwner: 'Business Owner · Finance / Payroll · Employee',
        checkpoints: [
          'Cash bonuses track cleanly across pending, exported, and paid states',
          'Gift cards and physical perks issue traceable fulfillment codes',
        ],
      },
    ],
  },
  verifiedFocus: {
    eyebrow: 'Verified Focus',
    headline: 'Verified focus sessions — never an automatic paycheck.',
    subtitle:
      'Enable privacy-safe Focus Sessions with server-verified duration and configurable interruption rules whenever deeper work habits matter.',
    clarificationTitle: 'Focus time alone never triggers automatic cash bonuses',
    clarificationBody:
      'Each business decides whether verified focus sessions earn non-cash FocusCoins or count as one configured input inside a relevant goal.',
    pillars: [
      {
        num: '01',
        title: 'Server-verified duration',
        description:
          'Start, pause, and completion timestamps are validated server-side — never editable in the browser.',
      },
      {
        num: '02',
        title: 'Configurable interruption rules',
        description:
          'Set your own grace windows and pause policies without invasive screen or keystroke monitoring.',
      },
      {
        num: '03',
        title: 'Optional link to company goals',
        description:
          'Keep focus strictly for FocusCoins recognition, or attach it explicitly to specific team goals.',
      },
    ],
  },
  employeeExperience: {
    eyebrow: 'For Employees',
    headline: 'When the goal is clear, the reward is clear.',
    subtitle:
      'A private workspace showing what matters, what has been verified, and every approved reward you have earned.',
    points: [
      {
        num: '01',
        title: 'Clear expectations upfront',
        description:
          'See assigned goals, weights, and timelines before the cycle begins — no guesswork.',
      },
      {
        num: '02',
        title: 'Live verified progress',
        description:
          'Track manager-verified milestones alongside optional FocusCoins earned along the way.',
      },
      {
        num: '03',
        title: 'Private reward history & catalog',
        description:
          'View approved bonuses, voucher codes, and catalog perks while keeping peer data private.',
      },
    ],
    ctaLabel: 'Log In to Employee Workspace',
    sideImageAlt: 'Curated digital gift cards and employee recognition rewards',
    sideCaptionTitle: 'Privacy-first by design',
    sideCaptionBody:
      'Employees see only their own goals and approved rewards. Company budgets, peer scores, and internal manager notes stay confidential.',
  },
  managerExperience: {
    eyebrow: 'For Business Owners & Managers',
    headline: 'Fairness shouldn’t depend on luck. Make it part of the system.',
    subtitle:
      'Equip managers with verified performance signals while owners retain full budget control and final approval authority.',
    governanceNote:
      'Strict multi-tenant isolation keeps every organization’s people, goals, and budgets completely private.',
    points: [
      {
        num: '01',
        title: 'Live budget guardrails',
        description:
          'Control monthly, quarterly, or annual ceilings across departments, reward types, and per-employee caps.',
      },
      {
        num: '02',
        title: 'Explainable bonus recommendations',
        description:
          'Start every review with verified goal scores and policy-checked suggestions instead of blank spreadsheets.',
      },
      {
        num: '03',
        title: 'Structured sign-off & payroll export',
        description:
          'Route approvals from Manager to optional HR to final Owner approval, then export approved cash bonuses via CSV/JSON.',
      },
    ],
    primaryCta: 'Start for Your Business',
    secondaryCta: 'Explore Pricing',
    sideImageAlt: 'Executive workspace displaying structured budget allocation and performance insights',
  },
  rewardsAndBonuses: {
    eyebrow: 'Rewards & Bonuses',
    headline: 'Four reward tracks under one budget roof.',
    subtitle:
      'Combine formal goal-based bonuses with everyday non-cash recognition without mixing budgets.',
    complianceNote:
      'Hitting a single goal or finishing focus sessions never guarantees automatic cash. All rewards follow company eligibility rules, budget caps, and human approval.',
    browseCta: 'See Interactive Preview',
    tracks: [
      {
        id: 'track-focuscoins',
        category: 'Non-Cash Recognition',
        title: 'FocusCoins',
        description:
          'Internal non-cash points for verified focus sessions and everyday milestones, redeemable in your company catalog.',
        policyTag: 'Separate pool · Never deducted from cash bonus budgets',
        isFocusCoins: true,
      },
      {
        id: 'track-cash',
        imageUrl: CORPORATE_REWARD_IMAGES.financialIncentives,
        category: 'Monetary Bonuses',
        title: 'Cash Bonuses',
        description:
          'Goal-based monetary rewards reviewed by managers, approved by owners, and exported via CSV/JSON for payroll.',
        policyTag: 'Human approval required · Payroll export & payout status',
      },
      {
        id: 'track-giftcards',
        imageUrl: CORPORATE_REWARD_IMAGES.giftCards,
        category: 'Digital Vouchers',
        title: 'Gift Cards & Vouchers',
        description:
          'Shopping, dining, and lifestyle gift cards issued with traceable codes inside dedicated category budgets.',
        policyTag: 'Budget-capped · Traceable issuance',
      },
      {
        id: 'track-physical',
        imageUrl: CORPORATE_REWARD_IMAGES.technologyAudioWatch,
        category: 'Company Catalog',
        title: 'Physical Rewards & Benefits',
        description:
          'Workspace gear, wellness perks, dining, learning stipends, and flexible time benefits managed by your admin.',
        policyTag: 'Custom organization catalog · Admin-controlled stock',
      },
    ],
  },
  finalCta: {
    eyebrow: 'Get Started',
    headline: 'Clear goals. Measurable achievement. Meaningful rewards.',
    subtitle:
      'Start a self-serve workspace in minutes, calculate seat pricing, or prepare a structured pilot brief for your team.',
    primaryPricingCta: 'Explore Pricing',
    secondaryStartCta: 'Start for Your Business',
    signInCta: 'Log In',
    readinessNote:
      'Available in English (LTR), Hebrew (RTL), and Georgian (LTR) with multi-currency support and tenant isolation.',
    pilotHeading: 'Prepare a Pilot Inquiry',
    pilotSubtitle:
      'Generate a structured pilot brief ready to copy or send to our onboarding team.',
    deliveryDisclosure:
      'Automated CRM/email delivery is not connected in this environment. Submitting validates your brief locally so you can copy it or open an email draft directly.',
    workEmailLabel: 'Work Email',
    companyNameLabel: 'Company Name',
    companySizeLabel: 'Team Size',
    employeesSuffix: 'employees',
    prepareDraftLabel: 'Generate Pilot Brief',
    draftReadyTitle: 'Pilot Brief Ready to Send',
    draftReadyBody:
      'Validated locally (not transmitted automatically). Copy the brief below, open your email app, or launch a self-serve trial right away.',
    copySummaryLabel: 'Copy Pilot Brief',
    copiedLabel: 'Copied to Clipboard',
    openEmailLabel: 'Open Email Draft',
    editFormLabel: 'Edit Details',
  },
  footerSubtitle:
    'Goal-based employee performance, recognition, and structured bonus management.',
};

const HE_LANDING: PublicLandingCopy = {
  nav: {
    problem: 'הבעיה',
    howItWorks: 'איך זה עובד',
    gallery: 'בפעולה',
    forBusinesses: 'למנהלים',
    forEmployees: 'לעובדים',
    rewards: 'תגמולים',
    faq: 'שאלות נפוצות',
    pricing: 'תמחור',
    login: 'כניסה',
    createBusiness: 'התחלה לניסיון',
  },
  hero: {
    kicker: 'ניהול יעדים, הוקרה ובונוסים לעסקים',
    headline: 'אל תתגמלו את מי שהכי בולט.\nתגמלו את מי שמביא תוצאות.',
    supportingHeadline: 'בונוסים מבוססי הישגים. לא התרשמות אישית.',
    subheadline:
      'FOCUS Rewards עוזרת לעסקים להגדיר יעדים ברורים, למדוד התקדמות מאומתת ולנהל בונוסים ותגמולים לעובדים בתהליך אישור שקוף ומסודר.',
    primaryStartBusiness: 'התחלה לעסק שלך',
    secondaryHowItWorks: 'איך זה עובד',
    tertiaryPricing: 'צפייה בתמחור',
    openWorkspace: 'פתיחת סביבת העבודה',
    openBonusWorkspace: 'מעבר לניהול בונוסים',
    openPlatformControl: 'כניסה למרכז השליטה',
    trustLine: [
      'יעדים ותקציבים שנקבעים מראש',
      'מדידת התקדמות מאומתת',
      'אישור אנושי לכל תגמול כספי',
    ],
    imageAlt: 'עובד בעבודה ממוקדת בסביבת משרד עסקית מודרנית',
    captionLeft: 'FOCUS Rewards',
    captionRight: 'יעדים ברורים · הישגים מאומתים · אישור אנושי',
  },
  problem: {
    eyebrow: 'הבעיה בשיטה הישנה',
    headline: 'בלי מערכת ברורה, בונוסים הופכים לניחוש.',
    intro:
      'כשהחלטות תגמול נשענות על התרשמות כללית, גם מנהלים הוגנים מתקשים לשמור על אחידות.',
    respectNote:
      'קריטריונים משותפים והתקדמות מאומתת הופכים כל החלטת בונוס לברורה, הוגנת וקלה להסברה.',
    points: [
      {
        num: '01',
        title: 'התוצאות לא תמיד נראות לעין',
        description:
          'עובדים שקטים שמספקים תוצאות מצוינות לאורך זמן נבלעים בקלות מול מי שבולט יותר ביום-יום.',
      },
      {
        num: '02',
        title: 'אמות מידה לא אחידות',
        description:
          'בלי קריטריונים משותפים, הישגים דומים מקבלים הערכה ובונוסים שונים בין מנהלים וצוותים.',
      },
      {
        num: '03',
        title: 'עובדים חשים שלא רואים אותם',
        description:
          'כשלא ברור מה באמת מזכה בבונוס, התגמול מאבד מהבהירות ומהכוח המניע שלו.',
      },
      {
        num: '04',
        title: 'יעדים, ביצועים ותגמולים מנותקים',
        description:
          'יעדים שמורים במצגות, משוב במיילים ותשלומים באקסל — ולהנהלה אין תמונה אחת מדויקת.',
      },
    ],
  },
  solution: {
    eyebrow: 'הפתרון של FOCUS',
    headline: 'שלושה שלבים פשוטים מהגדרת היעד ועד לתגמול.',
    subtitle:
      'תהליך עבודה מסודר ששומר על ציפיות ברורות, התקדמות מדידה ואחריות ניהולית מלאה.',
    governanceNoteTitle: 'אישור אנושי לכל בונוס כספי',
    governanceNoteBody:
      'זמן מיקוד לבדו אינו מפעיל בונוס כספי באופן אוטומטי. תגמולים כספיים מחייבים תמיד סקירת מנהל ואישור סופי של ההנהלה.',
    steps: [
      {
        num: '01',
        title: 'הגדרת יעדים ותקציבים',
        description:
          'העסק מגדיר מראש יעדים מדידים, קריטריונים לתגמול ומסגרות תקציב זמינות.',
      },
      {
        num: '02',
        title: 'מדידת התקדמות והישגים',
        description:
          'FOCUS Rewards מסייעת לעקוב אחר התקדמות רלוונטית ופעילות מיקוד מאומתת בהתאם להגדרות הארגון.',
      },
      {
        num: '03',
        title: 'סקירה, אישור ותגמול',
        description:
          'המנהלים סוקרים את ההמלצות, ניתן לבצע בדיקת משאבי אנוש אופציונלית, ובעל העסק נותן אישור סופי לפני מתן התגמול.',
      },
    ],
  },
  gallery: {
    eyebrow: 'FOCUS בפעולה',
    headline: 'עבודה ממוקדת, הוקרה הוגנת ותגמולים עם ערך אמיתי.',
    subtitle:
      'ארבעה מבטים שמחברים בין ביצוע יומיומי איכותי, בקרה ניהולית והטבות שעובדים באמת רוצים לקבל.',
    items: [
      {
        id: 'focused-work',
        title: 'עבודה ממוקדת',
        imageUrl: CORPORATE_REWARD_IMAGES.heroLanding,
        alt: 'עובד מרוכז בעבודה מקצועית במשרד עסקי מודרני',
      },
      {
        id: 'recognition-achievement',
        title: 'הוקרה והישגים',
        imageUrl: CORPORATE_REWARD_IMAGES.galleryRecognition,
        alt: 'מנהלת מברכת עובד על עמידה ביעד רבעוני בסביבת משרד יוקרתית',
      },
      {
        id: 'premium-rewards',
        title: 'תגמולי עובדים נבחרים',
        imageUrl: CORPORATE_REWARD_IMAGES.galleryPremiumRewards,
        alt: 'מבחר תגמולים לעובדים הכולל כרטיסי מתנה יוקרתיים, שוברי חופשה, מארזי שי ומוצרי לייף סטייל',
      },
      {
        id: 'business-insights',
        title: 'תובנות עסקיות',
        imageUrl: CORPORATE_REWARD_IMAGES.technologyTabletWorkspace,
        alt: 'סביבת ניהול עסקית להצגת מדדי ביצועים ובקרת תקציבי בונוסים',
      },
    ],
  },
  approach: {
    eyebrow: 'הגישה של FOCUS Rewards',
    headline: 'פחות תחושות בטן. יותר החלטות מבוססות נתונים.',
    intro:
      'מגדירים יעדים ותקציב מראש, מאמתים הישגים לאורך הדרך ומעבירים המלצות בונוס מנומקות בסבב אישור אנושי מסודר.',
    traditionalColumnTitle: 'בונוסים לפי התרשמות',
    structuredColumnTitle: 'עם FOCUS Rewards',
    comparisons: [
      {
        dimension: 'קריטריונים',
        traditional: 'זיכרון של סוף רבעון, כימיה אישית ונראות במשרד.',
        structured: 'יעדים כמותיים ואיכותיים שהוגדרו מראש ואומתו בתיעוד מסודר.',
      },
      {
        dimension: 'חישוב הבונוס',
        traditional: 'אקסלים מאולתרים וסטנדרטים שונים ממנהל למנהל.',
        structured: 'שקלול שקוף והמלצות תגמול בתוך תקרת התקציב של המחלקה.',
      },
      {
        dimension: 'אישור ובקרה',
        traditional: 'אישורים מפוזרים במייל בלי תמונת תקציב עדכנית.',
        structured: 'סקירת מנהל, בדיקת משאבי אנוש (אופציונלי) ואישור סופי של בעל העסק.',
      },
      {
        dimension: 'שקיפות לעובד',
        traditional: 'הבונוס מגיע כהפתעה בלי להבין למה או איך להשתפר.',
        structured: 'יעדים ברורים מהיום הראשון והיסטוריית תגמולים אישית ופרטית.',
      },
    ],
    honestyNoteTitle: 'כלים טובים יותר — שיקול הדעת נשאר אנושי',
    honestyNoteBody:
      'FOCUS Rewards לא מחליפה את המנהל ולא מחלקת כסף אוטומטית. היא מעמידה לרשות ההנהלה קריטריונים ברורים, נתונים מאומתים ואישור מתועד.',
    imageAlt: 'מנהלת ועובד בשיחת משוב רגועה ושקופה מול יעדים ברורים',
  },
  howItWorks: {
    eyebrow: 'איך זה עובד',
    headline: 'חמישה שלבים פשוטים — מיעד ברור ועד תגמול מאושר.',
    subtitle:
      'כללים מוגדרים מראש, מדידה מאומתת לאורך הדרך ואישור אנושי לפני כל תשלום.',
    ownerLabel: 'אחראי השלב',
    outcomeLabel: 'תוצאה',
    checkpointsLabel: 'בקרות מובנות',
    stages: [
      {
        stepNum: '01',
        shortLabel: 'הגדרת יעדים',
        title: 'העסק מגדיר מראש יעדים ותקציב תגמולים',
        summary:
          'קובעים מדדים כמותיים ואיכותיים, משקולות, תקרת תקציב חודשית וחלוקה למחלקות לפני פתיחת התקופה.',
        outcome: 'מסגרת תקציב פעילה ויעדים ברורים לכל צוות.',
        roleOwner: 'בעל עסק · מנהל ארגון',
        checkpoints: [
          'התקציב הכספי מופרד לחלוטין מיתרת FocusCoins',
          'תקרות מינימום ומקסימום לעובד מונעות חריגות תקציב',
        ],
      },
      {
        stepNum: '02',
        shortLabel: 'בהירות לעובדים',
        title: 'כל עובד יודע בדיוק מה נדרש ממנו',
        summary:
          'העובדים רואים מראש את היעדים, המשקולות ותאריכי היעד שלהם בסביבה אישית ופרטית — בלי כללים נסתרים.',
        outcome: 'תיאום ציפיות מלא עוד לפני תחילת הביצוע.',
        roleOwner: 'עובד · מנהל ישיר',
        checkpoints: [
          'כל עובד רואה רק את היעדים והתגמולים המאושרים שלו',
          'היעדרות מאושרת מוחרגת בהוגנות במקום להיחשב כאפס',
        ],
      },
      {
        stepNum: '03',
        shortLabel: 'מדידה ואימות',
        title: 'מדידת התקדמות ומיקוד מאומת לפי כללי הארגון',
        summary:
          'העובדים מעדכנים התקדמות — ויכולים להפעיל סשני מיקוד מאומתים אם הוגדרו — והמנהלים מאמתים את הביצוע בפועל.',
        outcome: 'ציוני עמידה ביעדים מאומתים ומוכנים לשקלול.',
        roleOwner: 'עובד · מנהל מחלקה',
        checkpoints: [
          'דיווח שלא אומת לעולם אינו נכנס לחישוב בונוסים',
          'סשני מיקוד נספרים ביעד רק כשהארגון הגדיר זאת במפורש',
        ],
      },
      {
        stepNum: '04',
        shortLabel: 'המלצה ואישור',
        title: 'המנהלים מקבלים תובנות והמלצות בונוס מנומקות',
        summary:
          'המערכת מציעה תגמולים בהתאם לציונים המאומתים ולתקציב הזמין, ומעבירה אותם לסקירת מנהל, בדיקת משאבי אנוש ואישור סופי.',
        outcome: 'החלטות בונוס מתועדות ומאושרות על ידי גורם אנושי.',
        roleOwner: 'מנהל · משאבי אנוש (אופציונלי) · בעל עסק',
        checkpoints: [
          'ההמלצה היא כלי עזר בלבד — אין תשלומים אוטומטיים',
          'כל התאמה ידנית בסכום מחייבת נימוק כתוב ביומן הביקורת',
        ],
      },
      {
        stepNum: '05',
        shortLabel: 'תגמול והוקרה',
        title: 'הוקרת הישגים זכאים באמצעות תגמולים מאושרים',
        summary:
          'בונוסים כספיים מיוצאים לקובץ שכר (CSV/JSON) עם מעקב ביצוע, ושוברים, מתנות או FocusCoins מונפקים לעובדים.',
        outcome: 'תיעוד נקי ופרטי של כל תגמול שאושר עבור העובד.',
        roleOwner: 'בעל עסק · כספים ושכר · עובד',
        checkpoints: [
          'מעקב סטטוס לבונוסים כספיים: ממתין, יוצא לשכר ושולם',
          'שוברי מתנה והטבות מונפקים עם קוד מעקב מסודר',
        ],
      },
    ],
  },
  verifiedFocus: {
    eyebrow: 'מיקוד מאומת',
    headline: 'סשני מיקוד מאומתים — אף פעם לא תשלום אוטומטי לפי דקות.',
    subtitle:
      'ארגונים שמעודדים עבודה עמוקה יכולים להפעיל סשני מיקוד מאומתים בצד השרת, עם מדיניות הפרעות מותאמת וללא מעקב פולשני.',
    clarificationTitle: 'זמן מיקוד לבדו לעולם לא מפעיל בונוס כספי אוטומטי',
    clarificationBody:
      'העסק בוחר האם סשנים מאומתים צוברים FocusCoins להוקרה שוטפת, או משמשים מדד אחד מוגדר מראש בתוך יעד עסקי רלוונטי.',
    pillars: [
      {
        num: '01',
        title: 'אימות משך בצד השרת',
        description:
          'זמני התחלה, השהיה וסיום מאומתים בשרת ולא נשענים על שעון דפדפן שניתן לעריכה.',
      },
      {
        num: '02',
        title: 'מדיניות הפרעות גמישה',
        description:
          'הארגון מגדיר חלונות חסד והפסקות — בלי צילומי מסך, מצלמות או מעקב הקלדות.',
      },
      {
        num: '03',
        title: 'חיבור אופציונלי ליעדים',
        description:
          'אפשר להשתמש במיקוד לצבירת FocusCoins בלבד, או לשלב אותו במפורש ביעדים מתאימים.',
      },
    ],
  },
  employeeExperience: {
    eyebrow: 'לעובדים',
    headline: 'כשהיעד ברור, גם התגמול ברור.',
    subtitle:
      'אזור אישי פרטי שמציג מה חשוב, מה כבר אומת ואילו תגמולים אושרו עבורך.',
    points: [
      {
        num: '01',
        title: 'ציפיות ברורות מהיום הראשון',
        description:
          'רואים מראש את היעדים, המשקולות ולוחות הזמנים — בלי ניחושים ובלי כללים נסתרים.',
      },
      {
        num: '02',
        title: 'מעקב אחר הישגים מאומתים',
        description:
          'עוקבים בזמן אמת אחרי אבני דרך שאומתו על ידי המנהל ולצדן FocusCoins שנצברו.',
      },
      {
        num: '03',
        title: 'היסטוריית תגמולים פרטית וקטלוג הטבות',
        description:
          'צופים בבונוסים שאושרו, קודי שוברים והטבות הארגון — בפרטיות מלאה.',
      },
    ],
    ctaLabel: 'כניסה לאזור העובד',
    sideImageAlt: 'שוברי מתנה והטבות עובדים נבחרות',
    sideCaptionTitle: 'פרטיות מובנית לכל עובד',
    sideCaptionBody:
      'העובד רואה רק את היעדים והתגמולים המאושרים שלו. תקציבי החברה, ציונים של עמיתים והערות פנימיות של מנהלים נשארים חסויים.',
  },
  managerExperience: {
    eyebrow: 'לבעלי עסקים ומנהלים',
    headline: 'הוגנות לא צריכה להיות עניין של מזל. היא צריכה להיות חלק מהשיטה.',
    subtitle:
      'מציידים מנהלים בנתוני ביצועים אמינים, ושומרים בידי בעל העסק שליטה מלאה בתקציב ובאישור הסופי.',
    governanceNote:
      'הפרדת ארגונים מלאה שומרת על נתוני העובדים, היעדים והתקציבים של כל חברה מבודדים ומוגנים.',
    points: [
      {
        num: '01',
        title: 'שליטה חיה בתקציב',
        description:
          'מגדירים תקרות חודשיות, רבעוניות או שנתיות למחלקות, לסוגי תגמולים ולעובד בודד.',
      },
      {
        num: '02',
        title: 'המלצות בונוס מנומקות',
        description:
          'מתחילים כל סבב עם ציונים מאומתים והמלצות בדוקות תקציב במקום לבנות אקסלים מאפס.',
      },
      {
        num: '03',
        title: 'אישורים מדורגים וייצוא לשכר',
        description:
          'מנהלים סבב אישור ממנהל למשאבי אנוש ולבעל העסק, ומייצאים בונוסים מאושרים ב-CSV/JSON.',
      },
    ],
    primaryCta: 'התחלה לעסק שלך',
    secondaryCta: 'צפייה בתמחור',
    sideImageAlt: 'סביבת ניהול עסקית עם בקרת תקציבים ותובנות ביצועים',
  },
  rewardsAndBonuses: {
    eyebrow: 'תגמולים ובונוסים',
    headline: 'ארבעה מסלולי תגמול — תחת בקרת תקציב אחת.',
    subtitle:
      'משלבים בונוסים עסקיים מבוססי יעדים עם הוקרה יומיומית, בלי לערבב בין תקציבים.',
    complianceNote:
      'עמידה ביעד אחד או השלמת סשני מיקוד אינם מבטיחים תשלום כספי אוטומטי. כל תגמול כפוף למדיניות הארגון, לתקציב ולאישור אנושי.',
    browseCta: 'לצפייה בהדגמה האינטראקטיבית',
    tracks: [
      {
        id: 'track-focuscoins',
        category: 'הוקרה לא-כספית',
        title: 'FocusCoins',
        description:
          'נקודות הוקרה פנימיות לסשני מיקוד מאומתים ולאבני דרך שוטפות, למימוש בקטלוג החברה.',
        policyTag: 'מסגרת נפרדת · לא יורד מתקציב הבונוסים הכספי',
        isFocusCoins: true,
      },
      {
        id: 'track-cash',
        imageUrl: CORPORATE_REWARD_IMAGES.financialIncentives,
        category: 'תגמול כספי',
        title: 'בונוסים כספיים',
        description:
          'בונוסים מבוססי יעדים שעוברים סקירת מנהל ואישור בעלים, עם ייצוא לשכר (CSV/JSON) ומעקב תשלום.',
        policyTag: 'מחייב אישור אנושי · ייצוא לשכר ומעקב סטטוס',
      },
      {
        id: 'track-giftcards',
        imageUrl: CORPORATE_REWARD_IMAGES.giftCards,
        category: 'שוברים דיגיטליים',
        title: 'כרטיסי מתנה ושוברים',
        description:
          'שוברי קניות, מסעדות ולייף-סטייל המונפקים עם קוד מעקב מתוך תקציב שוברים ייעודי.',
        policyTag: 'מוגבל בתקציב · הנפקה מתועדת',
      },
      {
        id: 'track-physical',
        imageUrl: CORPORATE_REWARD_IMAGES.technologyAudioWatch,
        category: 'קטלוג הארגון',
        title: 'מתנות פיזיות והטבות',
        description:
          'ציוד עבודה, בריאות, מסעדות, הכשרה מקצועית או גמישות בזמן — בקטלוג שהארגון מנהל.',
        policyTag: 'קטלוג מותאם לחברה · ניהול מלאי ואישורים',
      },
    ],
  },
  finalCta: {
    eyebrow: 'יוצאים לדרך',
    headline: 'יעדים ברורים. הישגים מדידים. תגמול משמעותי.',
    subtitle:
      'פתחו סביבת עבודה לעסק תוך דקות, חשבו עלות בעמוד התמחור או הכינו פניית פיילוט מסודרת להנהלה.',
    primaryPricingCta: 'צפייה בתמחור',
    secondaryStartCta: 'התחלה לעסק שלך',
    signInCta: 'כניסה לחשבון',
    readinessNote:
      'זמין בעברית מלאה (RTL), באנגלית ובגאורגית, עם תמיכה במטבעות מרובים והפרדת ארגונים.',
    pilotHeading: 'הכנת פניית פיילוט',
    pilotSubtitle:
      'מלאו את פרטי הצוות כדי להכין תקציר פיילוט מסודר להעתקה או לשליחה במייל.',
    deliveryDisclosure:
      'שליחה אוטומטית ל-CRM או למערכת דיוור אינה מחוברת כרגע בסביבה זו. הטופס מאמת את הפרטים מקומית ומכין תקציר מוכן להעתקה או לטיוטת מייל.',
    workEmailLabel: 'דוא״ל עסקי',
    companyNameLabel: 'שם הארגון',
    companySizeLabel: 'גודל הצוות',
    employeesSuffix: 'עובדים',
    prepareDraftLabel: 'הכנת תקציר פיילוט',
    draftReadyTitle: 'תקציר הפיילוט מוכן לשליחה',
    draftReadyBody:
      'הפרטים אומתו מקומית בלבד (לא נשלחו אוטומטית). ניתן להעתיק את התקציר, לפתוח טיוטת מייל או לפתוח ניסיון עצמאי מיד.',
    copySummaryLabel: 'העתקת תקציר הפיילוט',
    copiedLabel: 'הועתק ללוח',
    openEmailLabel: 'פתיחת טיוטת מייל',
    editFormLabel: 'עריכת פרטים',
  },
  footerSubtitle:
    'פלטפורמה עסקית לניהול יעדים, הוקרה ובונוסים מבוססי ביצועים.',
};

const KA_LANDING: PublicLandingCopy = {
  nav: {
    problem: 'პრობლემა',
    howItWorks: 'როგორ მუშაობს',
    gallery: 'გალერეა',
    forBusinesses: 'მენეჯერებისთვის',
    forEmployees: 'თანამშრომლებისთვის',
    rewards: 'ჯილდოები',
    faq: 'კითხვები',
    pricing: 'ფასები',
    login: 'შესვლა',
    createBusiness: 'უფასო ცდა',
  },
  hero: {
    kicker: 'მიზნებზე დაფუძნებული შეფასება და ბონუსების მართვა',
    headline: 'ნუ დააჯილდოებთ მხოლოდ თვალშისაცემს.\nდააჯილდოვეთ შედეგის მომტანი.',
    supportingHeadline: 'ბონუსები მიღწევების მიხედვით. და არა პირადი შთაბეჭდილებით.',
    subheadline:
      'FOCUS Rewards ეხმარება ბიზნესებს მკაფიო მიზნების დასახვაში, დადასტურებული პროგრესის გაზომვასა და თანამშრომელთა ბონუსების გამჭვირვალე, სტრუქტურირებული დამტკიცებით მართვაში.',
    primaryStartBusiness: 'დაიწყეთ ბიზნესისთვის',
    secondaryHowItWorks: 'როგორ მუშაობს',
    tertiaryPricing: 'ფასების ნახვა',
    openWorkspace: 'სამუშაო სივრცის გახსნა',
    openBonusWorkspace: 'ბონუსების მართვა',
    openPlatformControl: 'პლატფორმის მართვის ცენტრი',
    trustLine: [
      'წინასწარ განსაზღვრული მიზნები და ბიუჯეტი',
      'დადასტურებული პროგრესის აღრიცხვა',
      'ადამიანური დამტკიცება ყველა ჯილდოზე',
    ],
    imageAlt:
      'თანამშრომელი კონცენტრირებულად მუშაობს თანამედროვე ოფისში',
    captionLeft: 'FOCUS Rewards',
    captionRight: 'მკაფიო მიზნები · გაზომვადი შედეგი · ადამიანური დამტკიცება',
  },
  problem: {
    eyebrow: 'პრობლემა',
    headline: 'მკაფიო სისტემის გარეშე ბონუსები ვარაუდად იქცევა.',
    intro:
      'როცა ბონუსები ზოგად შთაბეჭდილებებს ეყრდნობა, სამართლიან მენეჯერებსაც უჭირთ ერთიანი სტანდარტის შენარჩუნება.',
    respectNote:
      'საერთო კრიტერიუმები და დადასტურებული პროგრესი ყოველ ჯილდოს უფრო გასაგებს და დასაბუთებულს ხდის.',
    points: [
      {
        num: '01',
        title: 'შედეგები ყოველთვის არ ჩანს',
        description:
          'თანამშრომლები, რომლებიც მშვიდად და სტაბილურად აღწევენ მიზნებს, ადვილად რჩებიან ჩრდილში.',
      },
      {
        num: '02',
        title: 'არათანმიმდევრული შეფასების კრიტერიუმები',
        description:
          'საერთო წესების გარეშე მსგავსმა წვლილმა შეიძლება სრულიად განსხვავებული ბონუსი მოიტანოს.',
      },
      {
        num: '03',
        title: 'თანამშრომლები თავს დაუფასებლად გრძნობენ',
        description:
          'როცა გაუგებარია რა განსაზღვრავს ჯილდოს, ბონუსი კარგავს მოტივაციურ ძალას.',
      },
      {
        num: '04',
        title: 'გათიშული მიზნები, შედეგები და ჯილდოები',
        description:
          'მიზნები პრეზენტაციებშია, უკუკავშირი ელფოსტაში, ხოლო გადახდები ცხრილებში — ერთიანი სურათის გარეშე.',
      },
    ],
  },
  solution: {
    eyebrow: 'FOCUS-ის გადაწყვეტილება',
    headline: 'სამი მარტივი ნაბიჯი მიზნიდან დამტკიცებულ ჯილდომდე.',
    subtitle:
      'სტრუქტურირებული პროცესი, რომელიც უზრუნველყოფს მკაფიო მოლოდინებს, გაზომვად პროგრესს და პასუხისმგებლიან დამტკიცებას.',
    governanceNoteTitle: 'ფინანსური ჯილდო მოითხოვს ადამიანურ დამტკიცებას',
    governanceNoteBody:
      'მხოლოდ ფოკუსირების დრო ავტომატურად არ რთავს ფულად ბონუსს. ფინანსური ჯილდოები ყოველთვის საჭიროებს მენეჯერის განხილვასა და საბოლოო დამტკიცებას.',
    steps: [
      {
        num: '01',
        title: 'დასახეთ მიზნები და ბიუჯეტები',
        description:
          'ბიზნესები წინასწარ განსაზღვრავენ გაზომვად მიზნებს, დაჯილდოების კრიტერიუმებსა და ხელმისაწვდომ ბიუჯეტებს.',
      },
      {
        num: '02',
        title: 'გაზომეთ პროგრესი და მიღწევები',
        description:
          'FOCUS Rewards ეხმარება რელევანტური პროგრესისა და დადასტურებული ფოკუს-აქტივობის აღრიცხვაში ორგანიზაციის წესების მიხედვით.',
      },
      {
        num: '03',
        title: 'განიხილეთ, დაამტკიცეთ და დააჯილდოვეთ',
        description:
          'მენეჯერები განიხილავენ რეკომენდაციებს, საჭიროების შემთხვევაში ერთვება HR, ხოლო საბოლოო დამტკიცებას იძლევა ბიზნესის მფლობელი.',
      },
    ],
  },
  gallery: {
    eyebrow: 'FOCUS მოქმედებაში',
    headline: 'შექმნილია კონცენტრირებული მუშაობისთვის, სამართლიანი აღიარებისა და რეალური ღირებულებისთვის.',
    subtitle:
      'ოთხი მიმართულება, რომელიც აკავშირებს ყოველდღიურ შედეგებს, მენეჯმენტის ხედვას და თანამშრომლებისთვის სასურველ ჯილდოებს.',
    items: [
      {
        id: 'focused-work',
        title: 'ფოკუსირებული მუშაობა',
        imageUrl: CORPORATE_REWARD_IMAGES.heroLanding,
        alt: 'თანამშრომელი კონცენტრირებულად მუშაობს თანამედროვე ოფისში',
      },
      {
        id: 'recognition-achievement',
        title: 'აღიარება და მიღწევა',
        imageUrl: CORPORATE_REWARD_IMAGES.galleryRecognition,
        alt: 'ხელმძღვანელი ულოცავს თანამშრომელს კვარტალური მიზნის შესრულებას თანამედროვე ოფისში',
      },
      {
        id: 'premium-rewards',
        title: 'პრემიუმ თანამშრომელთა ჯილდოები',
        imageUrl: CORPORATE_REWARD_IMAGES.galleryPremiumRewards,
        alt: 'თანამშრომელთა რჩეული ჯილდოები: სასაჩუქრე ბარათები, სამოგზაურო ვაუჩერები, სასაჩუქრე ყუთები და ველნეს საჩუქრები',
      },
      {
        id: 'business-insights',
        title: 'ბიზნეს ანალიტიკა',
        imageUrl: CORPORATE_REWARD_IMAGES.technologyTabletWorkspace,
        alt: 'ბიზნეს მენეჯერი აფასებს გუნდის შედეგებსა და ბიუჯეტის ანალიტიკას თანამედროვე ეკრანზე',
      },
    ],
  },
  approach: {
    eyebrow: 'FOCUS Rewards-ის მიდგომა',
    headline: 'ნაკლები ვარაუდი. მეტი გაზომვადი აღიარება.',
    intro:
      'განსაზღვრეთ მიზნები და ბიუჯეტი წინასწარ, დაადასტურეთ პროგრესი და გაატარეთ ბონუსის რეკომენდაციები სტრუქტურირებულ დამტკიცებაში.',
    traditionalColumnTitle: 'სუბიექტური შთაბეჭდილებები',
    structuredColumnTitle: 'FOCUS Rewards-თან ერთად',
    comparisons: [
      {
        dimension: 'კრიტერიუმი',
        traditional: 'ბოლო კვარტლის მეხსიერება, სიმპათია და ხილვადობა.',
        structured: 'წინასწარ შეთანხმებული რაოდენობრივი და ხარისხობრივი მიზნები.',
      },
      {
        dimension: 'გამოთვლა',
        traditional: 'არათანმიმდევრული ცხრილები სხვადასხვა მენეჯერთან.',
        structured: 'წონიანი ქულები და სარეკომენდაციო თანხები ბიუჯეტის ფარგლებში.',
      },
      {
        dimension: 'დამტკიცება',
        traditional: 'გაფანტული წერილები ბიუჯეტის კონტროლის გარეშე.',
        structured: 'მენეჯერი → არჩევითი HR → მფლობელის საბოლოო დამტკიცება აუდიტით.',
      },
      {
        dimension: 'სიცხადე',
        traditional: 'მოულოდნელი ბონუსი გაუგებარი მიზეზით.',
        structured: 'მკაფიო მოლოდინები პირველივე დღიდან და პირადი ჯილდოების ისტორია.',
      },
    ],
    honestyNoteTitle: 'უკეთესი ინსტრუმენტები — საბოლოო სიტყვა ადამიანს ეკუთვნის',
    honestyNoteBody:
      'FOCUS Rewards არ ანაცვლებს მენეჯერულ შეფასებას და ავტომატურად არ რიცხავს ფულს. ის ამყარებს გადაწყვეტილებებს ფაქტებითა და გამჭვირვალე დამტკიცებით.',
    imageAlt: 'მენეჯერი და თანამშრომელი მკაფიო მიზნებს განიხილავენ',
  },
  howItWorks: {
    eyebrow: 'როგორ მუშაობს',
    headline: 'ხუთი მარტივი ნაბიჯი მიზნებიდან დამტკიცებულ ჯილდომდე.',
    subtitle:
      'წინასწარ გაწერილი წესები, დადასტურებული პროგრესი და ადამიანური დამტკიცება ყოველი გადახდის წინ.',
    ownerLabel: 'პასუხისმგებელი',
    outcomeLabel: 'შედეგი',
    checkpointsLabel: 'დაცვის მექანიზმები',
    stages: [
      {
        stepNum: '01',
        shortLabel: 'მიზნების განსაზღვრა',
        title: 'კომპანია წინასწარ განსაზღვრავს მიზნებსა და ბიუჯეტს',
        summary:
          'დააყენეთ რაოდენობრივი და ხარისხობრივი მიზნები, წონები, თვიური ლიმიტები და დეპარტამენტის ბიუჯეტები.',
        outcome: 'აქტიური ბიუჯეტის ლიმიტები და შეთანხმებული მოლოდინები.',
        roleOwner: 'მფლობელი · ადმინისტრატორი',
        checkpoints: [
          'ფულადი ბიუჯეტი მკაცრად გამიჯნულია FocusCoins-ისგან',
          'ინდივიდუალური ლიმიტები იცავს გადახარჯვისგან',
        ],
      },
      {
        stepNum: '02',
        shortLabel: 'თანამშრომლის სიცხადე',
        title: 'თანამშრომელმა იცის რა უნდა მიაღწიოს',
        summary:
          'ყველა თანამშრომელი წინასწარ ხედავს საკუთარ მიზნებს, წონებსა და ვადებს კონფიდენციალურად.',
        outcome: 'სრული სიცხადე მუშაობის დაწყებამდე.',
        roleOwner: 'თანამშრომელი · მენეჯერი',
        checkpoints: [
          'თანამშრომელი ხედავს მხოლოდ საკუთარ მიზნებსა და ჯილდოებს',
          'დამტკიცებული შვებულება სამართლიანად გამოირიცხება',
        ],
      },
      {
        stepNum: '03',
        shortLabel: 'გაზომვა და დადასტურება',
        title: 'პროგრესისა და არჩევითი ფოკუს სესიების გაზომვა',
        summary:
          'თანამშრომლები აახლებენ პროგრესს და საჭიროების შემთხვევაში იყენებენ დადასტურებულ ფოკუს სესიებს, ხოლო მენეჯერი ამოწმებს შედეგს.',
        outcome: 'დადასტურებული ქულები რეკომენდაციისთვის.',
        roleOwner: 'თანამშრომელი · დეპარტამენტის მენეჯერი',
        checkpoints: [
          'დაუდასტურებელი პროგრესი ბონუსში არ შედის',
          'ფოკუს სესია მიზანში მხოლოდ კომპანიის კონფიგურაციით ითვლება',
        ],
      },
      {
        stepNum: '04',
        shortLabel: 'რეკომენდაცია და განხილვა',
        title: 'მენეჯერები იღებენ ანალიტიკასა და ბონუსის რეკომენდაციებს',
        summary:
          'სისტემა ამზადებს ახსნად სარეკომენდაციო გათვლებს ბიუჯეტის ფარგლებში და აგზავნის მენეჯერის, HR-ისა და მფლობელის დამტკიცებაზე.',
        outcome: 'დოკუმენტირებული, ადამიანის მიერ დამტკიცებული გადაწყვეტილებები.',
        roleOwner: 'მენეჯერი · HR (არჩევითი) · მფლობელი',
        checkpoints: [
          'რეკომენდაცია მხოლოდ დამხმარეა — ავტომატური გადახდები არ არსებობს',
          'თანხის ნებისმიერი ცვლილება მოითხოვს წერილობით მიზეზს',
        ],
      },
      {
        stepNum: '05',
        shortLabel: 'დამტკიცება და ჯილდო',
        title: 'მიღწევების აღიარება დამტკიცებული ჯილდოებით',
        summary:
          'ფულადი ბონუსები ექსპორტირდება CSV/JSON ფორმატში გადახდის აღრიცხვით, ხოლო ვაუჩერები, საჩუქრები და FocusCoins გაიცემა სისტემიდან.',
        outcome: 'დამტკიცებული ჯილდოების პირადი ისტორია თითოეული თანამშრომლისთვის.',
        roleOwner: 'მფლობელი · ფინანსები · თანამშრომელი',
        checkpoints: [
          'ფულადი ბონუსების სტატუსი: მოლოდინში, ექსპორტირებული, გადახდილი',
          'ვაუჩერები და ფიზიკური ჯილდოები იღებენ აღრიცხვის კოდს',
        ],
      },
    ],
  },
  verifiedFocus: {
    eyebrow: 'დადასტურებული ფოკუსი',
    headline: 'დადასტურებული ფოკუს სესიები — არასოდეს ავტომატური ანაზღაურება.',
    subtitle:
      'ჩართეთ კონფიდენციალური ფოკუს სესიები სერვერზე დადასტურებული ხანგრძლივობით და მოქნილი წყვეტის წესებით.',
    clarificationTitle: 'ფოკუსის დრო ავტომატურად არასოდეს გასცემს ფულად ბონუსს',
    clarificationBody:
      'თითოეული კომპანია თავად წყვეტს, დააგროვოს სესიებმა არაფულადი FocusCoins თუ იყოს კონკრეტული მიზნის ერთ-ერთი კრიტერიუმი.',
    pillars: [
      {
        num: '01',
        title: 'სერვერზე დადასტურებული დრო',
        description:
          'დაწყების, პაუზისა და დასრულების დრო მოწმდება სერვერზე და არა ბრაუზერში.',
      },
      {
        num: '02',
        title: 'მოქნილი წყვეტის წესები',
        description:
          'დააყენეთ პაუზის წესები ეკრანის ან კლავიატურის თვალთვალის გარეშე.',
      },
      {
        num: '03',
        title: 'არჩევითი კავშირი მიზნებთან',
        description:
          'გამოიყენეთ მხოლოდ FocusCoins-ისთვის ან მიაბით კონკრეტულ გუნდურ მიზნებს.',
      },
    ],
  },
  employeeExperience: {
    eyebrow: 'თანამშრომლებისთვის',
    headline: 'როცა მიზანი მკაფიოა, ჯილდოც მკაფიოა.',
    subtitle:
      'პირადი სივრცე, სადაც ჩანს რა არის მნიშვნელოვანი, რა დადასტურდა და რა ჯილდო დამტკიცდა.',
    points: [
      {
        num: '01',
        title: 'მკაფიო მოლოდინები წინასწარ',
        description:
          'ნახეთ მიზნები, წონები და ვადები პერიოდის დაწყებამდე — ფარული წესების გარეშე.',
      },
      {
        num: '02',
        title: 'დადასტურებული პროგრესი',
        description:
          'ადევნეთ თვალი მენეჯერის მიერ დადასტურებულ ეტაპებსა და FocusCoins-ს.',
      },
      {
        num: '03',
        title: 'პირადი ისტორია და კატალოგი',
        description:
          'ნახეთ დამტკიცებული ბონუსები, ვაუჩერების კოდები და კომპანიის ბენეფიტები კონფიდენციალურად.',
      },
    ],
    ctaLabel: 'შესვლა თანამშრომლის სივრცეში',
    sideImageAlt: 'კორპორატიული სასაჩუქრე ბარათები და ჯილდოები',
    sideCaptionTitle: 'კონფიდენციალური პირადი სივრცე',
    sideCaptionBody:
      'თანამშრომელი ხედავს მხოლოდ საკუთარ მიზნებსა და დამტკიცებულ ჯილდოებს. კომპანიის ბიუჯეტები და სხვების შედეგები დაცულია.',
  },
  managerExperience: {
    eyebrow: 'მფლობელებისა და მენეჯერებისთვის',
    headline: 'სამართლიანობა შემთხვევითობაზე არ უნდა იყოს დამოკიდებული.',
    subtitle:
      'მიაწოდეთ მენეჯერებს დადასტურებული მონაცემები და შეინარჩუნეთ სრული კონტროლი ბიუჯეტსა და საბოლოო დამტკიცებაზე.',
    governanceNote:
      'მკაცრი ორგანიზაციული იზოლაცია თითოეული კომპანიის მონაცემებს სრულად იცავს.',
    points: [
      {
        num: '01',
        title: 'ბიუჯეტის ზუსტი კონტროლი',
        description:
          'მართეთ თვიური, კვარტალური და წლიური ლიმიტები დეპარტამენტებისა და თანამშრომლების მიხედვით.',
      },
      {
        num: '02',
        title: 'ახსნადი რეკომენდაციები',
        description:
          'დაიწყეთ შეფასება დადასტურებული ქულებით და ბიუჯეტზე შემოწმებული შეთავაზებებით.',
      },
      {
        num: '03',
        title: 'ეტაპობრივი დამტკიცება და ექსპორტი',
        description:
          'მენეჯერის, HR-ისა და მფლობელის დამტკიცების შემდეგ გაიტანეთ ფულადი ბონუსები CSV/JSON ფორმატში.',
      },
    ],
    primaryCta: 'დაიწყეთ ბიზნესისთვის',
    secondaryCta: 'ფასების ნახვა',
    sideImageAlt: 'მენეჯმენტის სამუშაო სივრცე ბიუჯეტისა და შედეგების ანალიტიკით',
  },
  rewardsAndBonuses: {
    eyebrow: 'ჯილდოები და ბონუსები',
    headline: 'ჯილდოების ოთხი მიმართულება — ერთიანი კონტროლით.',
    subtitle:
      'გააერთიანეთ მიზნებზე დაფუძნებული ბონუსები და ყოველდღიური აღიარება ბიუჯეტების აღრევის გარეშე.',
    complianceNote:
      'ერთი მიზნის შესრულება ან ფოკუს სესია ავტომატურად არ გასცემს ფულად ბონუსს. ყველა ჯილდო ექვემდებარება კომპანიის წესებს, ბიუჯეტსა და დამტკიცებას.',
    browseCta: 'ინტერაქტიული დემოს ნახვა',
    tracks: [
      {
        id: 'track-focuscoins',
        category: 'არაფულადი აღიარება',
        title: 'FocusCoins',
        description:
          'შიდა არაფულადი ქულები დადასტურებული ფოკუს სესიებისა და ყოველდღიური მიღწევებისთვის.',
        policyTag: 'ცალკე ფონდი · არ აკლდება ფულად ბიუჯეტს',
        isFocusCoins: true,
      },
      {
        id: 'track-cash',
        imageUrl: CORPORATE_REWARD_IMAGES.financialIncentives,
        category: 'ფულადი ბონუსები',
        title: 'ფულადი ბონუსები',
        description:
          'მიზნებზე დაფუძნებული ბონუსები ადამიანური დამტკიცებით და CSV/JSON სახელფასო ექსპორტით.',
        policyTag: 'აუცილებელია დამტკიცება · გადახდის სტატუსის აღრიცხვა',
      },
      {
        id: 'track-giftcards',
        imageUrl: CORPORATE_REWARD_IMAGES.giftCards,
        category: 'ციფრული ვაუჩერები',
        title: 'სასაჩუქრე ბარათები',
        description:
          'სავაჭრო და სარესტორნო ვაუჩერები აღრიცხვადი კოდებით ცალკე ბიუჯეტის ფარგლებში.',
        policyTag: 'ბიუჯეტით შეზღუდული · გაცემის კონტროლი',
      },
      {
        id: 'track-physical',
        imageUrl: CORPORATE_REWARD_IMAGES.technologyAudioWatch,
        category: 'კომპანიის კატალოგი',
        title: 'ფიზიკური ჯილდოები და ბენეფიტები',
        description:
          'ტექნიკა, ველნესი, კვება, სწავლება და მოქნილი დრო — კომპანიის ადმინისტრატორის კატალოგიდან.',
        policyTag: 'ინდივიდუალური კატალოგი · მარაგის კონტროლი',
      },
    ],
  },
  finalCta: {
    eyebrow: 'დაწყება',
    headline: 'მკაფიო მიზნები. გაზომვადი შედეგები. მნიშვნელოვანი ჯილდოები.',
    subtitle:
      'გახსენით სამუშაო სივრცე რამდენიმე წუთში, გამოთვალეთ ფასი ან მოამზადეთ პილოტის მოთხოვნა.',
    primaryPricingCta: 'ფასების ნახვა',
    secondaryStartCta: 'დაიწყეთ ბიზნესისთვის',
    signInCta: 'შესვლა',
    readinessNote:
      'ხელმისაწვდომია ინგლისურად, ებრაულად (RTL) და ქართულად — მრავალვალუტიანი მხარდაჭერით.',
    pilotHeading: 'პილოტის მოთხოვნის მომზადება',
    pilotSubtitle:
      'შექმენით სტრუქტურირებული პილოტის ტექსტი კოპირებისთვის ან ელფოსტით გასაგზავნად.',
    deliveryDisclosure:
      'ამ გარემოში ავტომატური CRM/ელფოსტის გაგზავნა არ არის მიბმული. ფორმა ლოკალურად ამოწმებს მონაცემებს და გიმზადებთ ტექსტს კოპირებისთვის ან ელფოსტის გასახსნელად.',
    workEmailLabel: 'სამუშაო ელფოსტა',
    companyNameLabel: 'კომპანიის სახელი',
    companySizeLabel: 'გუნდის ზომა',
    employeesSuffix: 'თანამშრომელი',
    prepareDraftLabel: 'მოთხოვნის ტექსტის მომზადება',
    draftReadyTitle: 'პილოტის ტექსტი მზად არის',
    draftReadyBody:
      'მონაცემები შემოწმდა ლოკალურად (ავტომატურად არ გაგზავნილა). დააკოპირეთ ტექსტი, გახსენით ელფოსტა ან დაიწყეთ საცდელი სივრცე ახლავე.',
    copySummaryLabel: 'ტექსტის კოპირება',
    copiedLabel: 'დაკოპირდა',
    openEmailLabel: 'ელფოსტის გახსნა',
    editFormLabel: 'დეტალების შეცვლა',
  },
  footerSubtitle:
    'მიზნებზე დაფუძნებული შეფასების, აღიარებისა და ბონუსების მართვის პლატფორმა.',
};

export const PUBLIC_LANDING_COPY: Record<LocaleCode, PublicLandingCopy> = {
  en: EN_LANDING,
  he: HE_LANDING,
  ka: KA_LANDING,
};
