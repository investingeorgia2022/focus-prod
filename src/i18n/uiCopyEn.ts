import { UiExperienceCopy } from './types';

export const UI_COPY_EN: UiExperienceCopy = {
  topNav: {
    home: 'Home',
    focus: 'Focus Timer',
    tasks: 'Tasks & Goals',
    rewards: 'Benefits & Incentives',
    achievements: 'Professional Achievements',
    profile: 'Profile',
    pricing: 'Pricing',
    signIn: 'Sign In',
    register: 'Request Trial',
    openWorkspace: 'Open Workspace',
  },
  demoBanner: {
    badgeLabel: 'Active Workspace',
    summary:
      'Focus sessions, FocusCoins balances, and corporate reward redemptions sync cleanly across your isolated company workspace.',
    activeAccountLabel: 'Active Profile',
    switchAccountAction: 'Switch Profile',
  },
  landingPage: {
    heroTagline: 'Enterprise Focus, Workforce Engagement & Corporate Rewards Platform',
    heroHeadline: 'Calm, structured focus for modern teams and organizations.',
    heroSubtitle:
      'FOCUS Rewards empowers companies to protect deep-work blocks, support healthy workday recovery, and reward sustained execution with curated corporate perks.',
    primaryCtaStart: 'Try Live Focus Timer',
    secondaryCtaDemo: 'Request a Demo',
    signInCta: 'Quick Workspace Access',
    heroVisualAlt: 'Acoustic deep-work studio with indirect lighting and focused professionals',
    howItWorksHeading: 'How FOCUS Rewards Works',
    howItWorksSubtitle:
      'A transparent workflow grounded in employee autonomy, server-validated focus time, and strict separation between personal sessions and executive reporting.',
    howSteps: [
      {
        stepNumber: '01',
        title: 'Choose an Intentional Focus Block',
        description:
          'Employees select a focus duration (from 1 minute up to 180 minutes, defaulting to 25 minutes) without forced schedules or invasive screen monitoring.',
      },
      {
        stepNumber: '02',
        title: 'Pause Freely & Take Healthy Breaks',
        description:
          'Pauses exclude idle time cleanly and restorative hydration or stretch breaks are encouraged. Only one active session per organization runs at a time.',
      },
      {
        stepNumber: '03',
        title: 'Server-Validated Recognition',
        description:
          'Completed sessions record server-calculated elapsed minutes and award FocusCoins — while individual session logs remain strictly private to the employee.',
      },
    ],
    benefitsSchoolHeading: 'Built for Departments & Teams',
    benefitsSchoolPoints: [
      'Structured deep-work blocks that build sustainable focus habits without surveillance',
      'Department & team aggregate rhythms — never individual employee monitoring or public rankings',
      'Curated corporate perks such as coffee credits, workspace gear, and wellness passes',
      'Full multilingual support for global organizations in English, Hebrew, and Georgian',
    ],
    benefitsWorkHeading: 'Built for Enterprise Leadership',
    benefitsWorkPoints: [
      'Protects uninterrupted deep work alongside restorative breaks to reduce burnout',
      'Strict employee privacy protection: managers see aggregate team trends, never personal timers',
      'Department hierarchies, branch scopes, team goals, and controlled reward budgets',
      'Complete tenant data isolation across client companies, branches, and departments',
    ],
    schoolVisualAlt: 'Modern collaborative corporate office lounge with natural daylight',
    workVisualAlt: 'Acoustic deep-work studio with warm indirect lighting and glass partitions',
    rewardsShowcaseHeading: 'Meaningful FocusCoins & Corporate Recognition',
    rewardsShowcaseBody:
      'FocusCoins convert validated focus minutes into structured corporate recognition across your company, built without intrusive tracking or public peer pressure.',
    rewardsShowcasePoints: [
      'Streaks celebrate gentle consistency instead of punishing off days',
      'Goal milestones honor personal execution and steady focus habits',
      'Manager-approved perk redemptions tracked directly in your company ledger',
    ],
    pricingPreviewHeading: 'Transparent B2B Organization Pricing',
    pricingPreviewSubtitle:
      'Structured around a company base subscription plus active employee seat pricing. Rates below are illustrative planning estimates.',
    viewFullPricing: 'Open Interactive Pricing Calculator',
    faqHeading: 'Frequently Asked Questions',
    faqs: [
      {
        question: 'Does FOCUS Rewards monitor keystrokes, webcams, or employee screens?',
        answer:
          'No. Surveillance telemetry is strictly prohibited in both code and policy. FOCUS Rewards tracks only session lifecycle events (start, pause, resume, break, complete, end) initiated deliberately by the employee.',
      },
      {
        question: 'Can team managers or executives view my individual focus sessions?',
        answer:
          'No. Under our privacy-by-design architecture, individual focus sessions and event timelines are strictly self-only. Managers and company admins receive aggregate team trends only.',
      },
      {
        question: 'Are FocusCoins cryptocurrency or real money?',
        answer:
          'No. FocusCoins are strictly internal, non-monetary recognition points scoped to a single company. Only completed, server-validated focus minutes are eligible to earn points.',
      },
      {
        question: 'How does the hybrid B2B pricing model work?',
        answer:
          'Companies pay a base workspace subscription tailored to their plan tier plus a transparent fee per active employee seat, available in monthly or annual billing cycles.',
      },
    ],
    contactHeading: 'Request a Guided Walkthrough or Pilot',
    contactSubtitle:
      'Share your company context below to schedule a guided B2B onboarding session.',
    formNameLabel: 'Full Name',
    formEmailLabel: 'Work Email',
    formOrgLabel: 'Company Name',
    formLineLabel: 'Workspace Tier',
    formMessageLabel: 'Goals & Preferred Languages',
    formSubmitLabel: 'Request Walkthrough',
    formSuccessTitle: 'Walkthrough Request Saved',
    formSuccessBody:
      'Thank you. Your inquiry passed validation and has been logged for enterprise onboarding review.',
    formErrorInvalid: 'Please enter a valid name, work email address, and company name.',
  },
  homeDashboard: {
    welcomePrefix: 'Welcome back,',
    subtitleSchool: 'Your personal deep-work cadence · Private to your employee workspace',
    subtitleWork: 'Your personal deep-work cadence · Private to your employee workspace',
    motivationalMessages: [
      'Steady, unhurried focus blocks add up — pause whenever you need to recharge.',
      'Quality attention beats long hours. Protect a quiet 25-minute deep-work window today.',
      'Consistent recovery breaks keep your energy sustainable across the workweek.',
    ],
    todayFocusTitle: 'Ready for a calm deep-work block?',
    dailyGoalLabel: 'Daily Goal',
    weeklyGoalLabel: 'Weekly Goal',
    startFocusCta: 'Start Focus Session',
    resumeFocusCta: 'Return to Active Session',
    coinBalanceTitle: 'FocusCoins Balance',
    coinDemoNote: 'Internal recognition points redeemable inside your Employee Benefits Center — not cash or salary',
    streakTitle: 'Consistency Cadence',
    streakDaysUnit: 'days',
    recentAchievementsTitle: 'Professional Achievements',
    viewAllAchievements: 'View Professional Achievements',
    weeklyProgressTitle: '7-Day Focus Rhythm',
    weeklyProgressSubtitle: 'Validated focused minutes vs your daily personal target',
    minutesUnit: 'min',
    shortDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    activeSessionNotice: 'You have an active or paused session locked to this workspace.',
    goalCompleteNotice: 'Daily focus goal reached — remember to take a restorative break.',
    privacyReminder: 'Self-only sessions: managers and administrators cannot inspect individual timers.',
  },
  focusScreen: {
    heading: 'Focus Session',
    subheading: 'Calm intentional timer built for steady, uninterrupted deep work',
    calmModeOn: 'Exit Calm Mode',
    calmModeOff: 'Calm Distraction-Free Mode',
    durationHeading: 'Select Planned Duration',
    presetDemoShortLabel: '5s Quick Test',
    customMinutesLabel: 'Custom Duration (1–180 min)',
    plannedLabel: 'Planned',
    elapsedLabel: 'Validated Elapsed',
    remainingLabel: 'Remaining',
    startButton: 'Start Session',
    pauseButton: 'Pause',
    resumeButton: 'Resume',
    breakButton: 'Log Healthy Break',
    completeButton: 'Complete Session',
    abandonButton: 'End Early (Cancel)',
    earlyCompleteHint:
      'Early completion is always permitted. Validated focused time excludes paused intervals.',
    lockNotice:
      'One active or paused focus session runs at a time to protect clean tracking.',
    statusLabels: {
      idle: 'Ready to Start',
      active: 'Focused · Running',
      paused: 'Paused · Timer Held',
      completed: 'Completed & Validated',
      cancelled: 'Ended Early',
    },
    eventTimelineTitle: 'Session Lifecycle Stream (Self-Only)',
    eventEmptyText: 'Start a session to observe live validated focus milestones.',
    eventTypeLabels: {
      session_started: 'Session started',
      session_paused: 'Paused (time excluded)',
      session_resumed: 'Resumed focus',
      session_interrupted: 'Focus interrupted (left app/tab)',
      session_interruption_recovered: 'Returned to focus (away time excluded)',
      session_completed: 'Completed & validated',
      session_cancelled: 'Ended manually (cancelled)',
      break_taken: 'Healthy break logged',
    },
    completionModalTitle: 'Session Completed & Validated',
    abandonedModalTitle: 'Session Closed Safely',
    completionSummaryText:
      'Your session has been saved cleanly and validated focus minutes were added to your account.',
    abandonedSummaryText:
      'Your session closed cleanly with zero penalty. Cancelled sessions do not accrue FocusCoins.',
    demoCoinsPreviewLabel: 'FocusCoins Earned',
    backToFocusAction: 'Start Another Session',
    goRewardsAction: 'Open Employee Benefits Center',
    nonSurveillanceNote:
      'Zero surveillance: no keystrokes, mouse movement, screenshots, or background monitoring.',
  },
  rewardsCenter: {
    heading: 'Employee Benefits Center',
    subheading: 'Corporate bonuses, employee incentives, and workplace benefits funded and governed by your organization',
    policyBannerTitle: 'Corporate Benefits & FocusCoins Policy',
    policyBannerBody:
      'FocusCoins are internal workplace recognition points — not currency. Employer-funded financial or time-flexibility benefits require explicit Business Owner authorization.',
    balanceLabel: 'FocusCoins Balance',
    earnedTodayLabel: 'Earned Today',
    earnedWeekLabel: 'This Week',
    earnedMonthLabel: 'This Month',
    multiplierLabel: 'FocusCoins Rate (per validated min)',
    multiplierHint: 'Configured per organization',
    levelTitle: 'Consistency Tier · Steady Focus',
    levelSubtitle: 'Progress reflects cumulative deep-work blocks — never competitive rank',
    challengesHeading: 'Focus Goals',
    dailyBadge: 'Daily',
    weeklyBadge: 'Weekly',
    challengeTitles: {
      daily_focus_target: 'Daily Focus Target',
      daily_mindful_break: 'Restorative Break Rhythm',
      weekly_consistency: 'Weekly Focus Goal',
    },
    challengeDescriptions: {
      daily_focus_target: 'Complete your daily personal focus target at your own pace.',
      daily_mindful_break: 'Log at least 2 hydration or stretch recovery breaks today.',
      weekly_consistency: 'Accumulate steady deep-work blocks across the workweek.',
    },
    catalogHeading: 'Benefits & Incentives Catalog',
    catalogSubheading: 'Scoped to your active company · Governed by Business Owners & HR',
    requestPreviewCta: 'Claim Benefit',
    insufficientCoinsLabel: 'Need More FocusCoins',
    previewIntegrationNote:
      'Claiming a benefit deducts FocusCoins and creates an auditable fulfillment record for People Operations.',
    historyHeading: 'FocusCoins Activity Ledger',
    historyEmpty: 'Complete a validated session of 1+ minutes to add a live ledger credit.',
    ledgerCompletedNote: 'Server-validated focus session',
    ledgerPreviewNote: 'Employee benefit claim',
    achievementsStripTitle: 'Professional Achievements & Milestones',
  },
  achievementsPage: {
    heading: 'Professional Achievements & Milestones',
    subheading:
      'Track your personal execution, verified deep-work blocks, and steady consistency — strictly private.',
    filterAll: 'All Milestones',
    filterMilestones: 'Session Milestones',
    filterStreaks: 'Consistency Rhythm',
    filterGoals: 'Goal Progress',
    unlockedLabel: 'Completed',
    inProgressLabel: 'In Progress',
    healthyFramingNote:
      'All milestones reward positive consistency. Off days never erase your lifetime progress.',
    badges: {
      first_session: {
        title: 'First Focus Session',
        description: 'Complete and validate your very first intentional deep-work block.',
      },
      focused_25m: {
        title: '25 Focused Minutes',
        description: 'Finish a classic 25-minute uninterrupted deep-work interval.',
      },
      focused_60m: {
        title: '60 Focused Minutes',
        description: 'Complete a full 60-minute sustained concentration block.',
      },
      streak_5d: {
        title: '5-Day Consistency',
        description: 'Maintain steady daily focus habits across 5 workdays.',
      },
      streak_7d: {
        title: '7-Day Rhythm',
        description: 'Sustain a balanced full week of daily focus sessions.',
      },
      streak_30d: {
        title: '30-Day Mastery',
        description: 'Build a long-term monthly rhythm of restorative, high-focus work.',
      },
      weekly_goal: {
        title: 'Weekly Focus Goal',
        description: 'Reach your self-configured weekly focus target.',
      },
      monthly_goal: {
        title: 'Monthly Focus Goal',
        description: 'Achieve 4 consecutive weeks of your weekly personal goal.',
      },
      personal_improvement: {
        title: 'Personal Improvement',
        description: 'Outpace your own prior week with healthier break cadence.',
      },
    },
  },
  profilePage: {
    heading: 'User Profile & Preferences',
    subheading: 'Manage personal goals, language directionality, and self-only focus history',
    detailsTitle: 'Identity & Workspace Context',
    displayNameLabel: 'Display Name',
    orgLabel: 'Company',
    roleLabel: 'Assigned Role',
    domainLabel: 'Workspace Environment',
    goalsTitle: 'Personal Focus Goals',
    dailyGoalInput: 'Daily Focus Target (minutes)',
    weeklyGoalInput: 'Weekly Focus Target (minutes)',
    saveGoalsCta: 'Save Personal Goals',
    goalsSavedMessage: 'Personal targets updated across your Home Dashboard and Initiatives.',
    languageTitle: 'Language & Layout Direction',
    notificationsTitle: 'Wellbeing & Notification Preferences',
    breakReminderToggle: 'Gentle break cadence reminder during long blocks',
    celebrationToggle: 'Show calm completion summary on session completion',
    weeklyDigestToggle: 'Personal weekly reflection digest',
    calmDefaultToggle: 'Open Focus Timer in Calm Distraction-Free Mode by default',
    historyTitle: 'Personal Focus History (Self-Only)',
    historyPrivacyNote:
      'Protected by privacy-first architecture: visible only to you and never shared with managers or company admins.',
    historyEmpty: 'No sessions recorded yet for this account. Start a focus block to see your timeline.',
    accountSettingsTitle: 'Privacy, Security & Role Switching',
    accountSettingsBody:
      'Your data stays isolated inside your company workspace. Open the role portal to explore or switch enterprise accounts.',
    switchPersonaButton: 'Open Role Portal',
  },
  orgExperiences: {
    roleSwitcherLabel: 'Preview Role View',
    privacyBoundaryTitle: 'Employee Privacy Protection Active',
    privacyBoundaryBody:
      'Team managers, branch leads, and company administrators see anonymized, aggregate team participation metrics only. Individual sessions and events remain strictly self-only.',
    studentSelfNotice:
      'Employee View: launch your personal deep-work blocks, track private focus history, and explore corporate perks.',
    employeeSelfNotice:
      'Employee View: launch private deep-work blocks, preserve workday balance, and view anonymized team wellbeing trends.',
    launchFocusButton: 'Launch Personal Focus Session',
    aggregateParticipationLabel: 'Goal Participation Rate',
    aggregateMinutesLabel: 'Aggregate Weekly Minutes',
    healthyBreaksLabel: 'Healthy Break Rhythm',
    activeMembersLabel: 'Active Participants',
    orgGoalsTitle: 'Company Wellbeing Goals',
    reportsExportCta: 'Generate Aggregate Summary',
    reportsExportNotice:
      'Aggregate team report prepared locally — excludes all individual employee timers and event streams.',
    adminNavLabel: 'Admin Portal',
    roleNames: {
      employee: 'Employee',
      manager: 'Team Manager',
      'work:admin': 'Company Admin',
      'work:owner': 'Business Owner',
      'work:branch_admin': 'Branch Admin',
      'work:customer': 'Loyalty Member',
    },
  },
  adminPanel: {
    headingSchool: 'FOCUS Rewards — Company Administration',
    headingWork: 'FOCUS Rewards — Company Administration',
    subheading:
      'Tenant-scoped profile, departments & teams, role-based permissions, and subscription readiness',
    rbacNotice:
      'Strict Role-Based Access Control: operations respect company, branch, and team-scoped permissions.',
    tabs: {
      profile: 'Company Profile',
      structures: 'Departments & Teams',
      memberships: 'Members & Permissions',
      subscription: 'Subscription & Usage',
      settings: 'Settings',
    },
    orgStatusLabel: 'Company Status',
    countryLabel: 'Jurisdiction',
    defaultLocaleLabel: 'Default Locale',
    subscriptionStatusLabel: 'Subscription State',
    seatLimitLabel: 'Allocated Seat Limit',
    activeUsageLabel: 'Current Active Employees',
    viewPricingCta: 'Compare Plans & Pricing',
  },
  pricingPage: {
    heading: 'Enterprise Subscription & B2B Pricing',
    subheading:
      'Designed around a predictable company base subscription plus transparent active employee seat pricing.',
    disclaimerTitle: 'Transparent Enterprise & Team Licensing',
    disclaimerBody:
      'Estimate your monthly or annual budget below. Final volume tiers and billing onboarding are configured with your organization.',
    schoolTab: 'Growth Teams',
    workTab: 'Enterprise Scale',
    monthlyLabel: 'Monthly Billing',
    annualLabel: 'Annual Billing',
    annualSavingsLabel: 'Annual plan savings (-10%)',
    activeUsersSliderLabel: 'Estimated Active Monthly Employees',
    baseFeeLabel: 'Company Base Subscription',
    perActiveUserLabel: 'Active-Seat Licensing',
    illustrativeEstimateLabel: 'Estimated Monthly Total',
    requestProposalCta: 'Request Tailored Pilot Quote',
    proposalSentTitle: 'Pilot Quote Request Saved',
    proposalSentBody:
      'Your selected plan and estimated active seat count have been logged for enterprise onboarding discussion.',
    comparisonHeading: 'Enterprise Governance & Isolation',
    comparisonFeatures: [
      {
        feature: 'Tenant Data Isolation',
        schoolValue: 'Dedicated organization partition',
        workValue: 'Dedicated company workspace isolation',
      },
      {
        feature: 'Individual Session Privacy',
        schoolValue: 'Strictly private (hidden from managers & admins)',
        workValue: 'Strictly private (hidden from managers & admins)',
      },
      {
        feature: 'Organizational Hierarchy',
        schoolValue: 'Branches, Departments, Teams',
        workValue: 'Departments, Teams, Work Units',
      },
      {
        feature: 'Recognition & Rewards Catalog',
        schoolValue: 'Workplace wellness & dining perks',
        workValue: 'Curated corporate perks & hardware',
      },
      {
        feature: 'Supported Languages',
        schoolValue: 'English, Hebrew, Georgian',
        workValue: 'English, Hebrew, Georgian',
      },
    ],
  },
  authModal: {
    signInTitle: 'Sign In to FOCUS Rewards',
    registerTitle: 'Create Company Account',
    previewNotice:
      'Select an instant evaluation role below or sign in with company credentials to test role-based access isolation.',
    personaPickerLabel: 'Select Workspace Role',
    orgNameLabel: 'Company Name',
    emailLabel: 'Work Email',
    domainSelectLabel: 'Workspace Environment',
    submitSignIn: 'Enter Workspace',
    submitRegister: 'Create Account',
    cancelLabel: 'Close',
    registerSuccess:
      'Workspace provisioned. Redirecting into your company environment.',
  },
};
