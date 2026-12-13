export type LocaleCode = 'en' | 'he' | 'ka';

export type TextDirection = 'ltr' | 'rtl';

export interface LocaleConfig {
  code: LocaleCode;
  name: string;
  nativeName: string;
  shortLabel: string;
  dir: TextDirection;
}

export interface DashboardAreaPlaceholder {
  id: string;
  title: string;
  description: string;
  reservedSlotLabel: string;
}

export interface UiExperienceCopy {
  readonly topNav: {
    readonly home: string;
    readonly focus: string;
    readonly tasks: string;
    readonly rewards: string;
    readonly achievements: string;
    readonly profile: string;
    readonly pricing: string;
    readonly signIn: string;
    readonly register: string;
    readonly openWorkspace: string;
  };
  readonly demoBanner: {
    readonly badgeLabel: string;
    readonly summary: string;
    readonly activeAccountLabel: string;
    readonly switchAccountAction: string;
  };
  readonly landingPage: {
    readonly heroTagline: string;
    readonly heroHeadline: string;
    readonly heroSubtitle: string;
    readonly primaryCtaStart: string;
    readonly secondaryCtaDemo: string;
    readonly signInCta: string;
    readonly heroVisualAlt: string;
    readonly howItWorksHeading: string;
    readonly howItWorksSubtitle: string;
    readonly howSteps: readonly {
      readonly stepNumber: string;
      readonly title: string;
      readonly description: string;
    }[];
    readonly benefitsSchoolHeading: string;
    readonly benefitsSchoolPoints: readonly string[];
    readonly benefitsWorkHeading: string;
    readonly benefitsWorkPoints: readonly string[];
    readonly schoolVisualAlt: string;
    readonly workVisualAlt: string;
    readonly rewardsShowcaseHeading: string;
    readonly rewardsShowcaseBody: string;
    readonly rewardsShowcasePoints: readonly string[];
    readonly pricingPreviewHeading: string;
    readonly pricingPreviewSubtitle: string;
    readonly viewFullPricing: string;
    readonly faqHeading: string;
    readonly faqs: readonly {
      readonly question: string;
      readonly answer: string;
    }[];
    readonly contactHeading: string;
    readonly contactSubtitle: string;
    readonly formNameLabel: string;
    readonly formEmailLabel: string;
    readonly formOrgLabel: string;
    readonly formLineLabel: string;
    readonly formMessageLabel: string;
    readonly formSubmitLabel: string;
    readonly formSuccessTitle: string;
    readonly formSuccessBody: string;
    readonly formErrorInvalid: string;
  };
  readonly homeDashboard: {
    readonly welcomePrefix: string;
    readonly subtitleSchool: string;
    readonly subtitleWork: string;
    readonly motivationalMessages: readonly string[];
    readonly todayFocusTitle: string;
    readonly dailyGoalLabel: string;
    readonly weeklyGoalLabel: string;
    readonly startFocusCta: string;
    readonly resumeFocusCta: string;
    readonly coinBalanceTitle: string;
    readonly coinDemoNote: string;
    readonly streakTitle: string;
    readonly streakDaysUnit: string;
    readonly recentAchievementsTitle: string;
    readonly viewAllAchievements: string;
    readonly weeklyProgressTitle: string;
    readonly weeklyProgressSubtitle: string;
    readonly minutesUnit: string;
    readonly shortDays: readonly string[];
    readonly activeSessionNotice: string;
    readonly goalCompleteNotice: string;
    readonly privacyReminder: string;
  };
  readonly focusScreen: {
    readonly heading: string;
    readonly subheading: string;
    readonly calmModeOn: string;
    readonly calmModeOff: string;
    readonly durationHeading: string;
    readonly presetDemoShortLabel: string;
    readonly customMinutesLabel: string;
    readonly plannedLabel: string;
    readonly elapsedLabel: string;
    readonly remainingLabel: string;
    readonly startButton: string;
    readonly pauseButton: string;
    readonly resumeButton: string;
    readonly breakButton: string;
    readonly completeButton: string;
    readonly abandonButton: string;
    readonly earlyCompleteHint: string;
    readonly lockNotice: string;
    readonly statusLabels: Record<'idle' | 'active' | 'paused' | 'completed' | 'cancelled', string>;
    readonly eventTimelineTitle: string;
    readonly eventEmptyText: string;
    readonly eventTypeLabels: Record<
      | 'session_started'
      | 'session_paused'
      | 'session_resumed'
      | 'session_interrupted'
      | 'session_interruption_recovered'
      | 'session_completed'
      | 'session_cancelled'
      | 'break_taken',
      string
    >;
    readonly completionModalTitle: string;
    readonly abandonedModalTitle: string;
    readonly completionSummaryText: string;
    readonly abandonedSummaryText: string;
    readonly demoCoinsPreviewLabel: string;
    readonly backToFocusAction: string;
    readonly goRewardsAction: string;
    readonly nonSurveillanceNote: string;
  };
  readonly rewardsCenter: {
    readonly heading: string;
    readonly subheading: string;
    readonly policyBannerTitle: string;
    readonly policyBannerBody: string;
    readonly balanceLabel: string;
    readonly earnedTodayLabel: string;
    readonly earnedWeekLabel: string;
    readonly earnedMonthLabel: string;
    readonly multiplierLabel: string;
    readonly multiplierHint: string;
    readonly levelTitle: string;
    readonly levelSubtitle: string;
    readonly challengesHeading: string;
    readonly dailyBadge: string;
    readonly weeklyBadge: string;
    readonly challengeTitles: Record<string, string>;
    readonly challengeDescriptions: Record<string, string>;
    readonly catalogHeading: string;
    readonly catalogSubheading: string;
    readonly requestPreviewCta: string;
    readonly insufficientCoinsLabel: string;
    readonly previewIntegrationNote: string;
    readonly historyHeading: string;
    readonly historyEmpty: string;
    readonly ledgerCompletedNote: string;
    readonly ledgerPreviewNote: string;
    readonly achievementsStripTitle: string;
  };
  readonly achievementsPage: {
    readonly heading: string;
    readonly subheading: string;
    readonly filterAll: string;
    readonly filterMilestones: string;
    readonly filterStreaks: string;
    readonly filterGoals: string;
    readonly unlockedLabel: string;
    readonly inProgressLabel: string;
    readonly healthyFramingNote: string;
    readonly badges: Record<
      | 'first_session'
      | 'focused_25m'
      | 'focused_60m'
      | 'streak_5d'
      | 'streak_7d'
      | 'streak_30d'
      | 'weekly_goal'
      | 'monthly_goal'
      | 'personal_improvement',
      { readonly title: string; readonly description: string }
    >;
  };
  readonly profilePage: {
    readonly heading: string;
    readonly subheading: string;
    readonly detailsTitle: string;
    readonly displayNameLabel: string;
    readonly orgLabel: string;
    readonly roleLabel: string;
    readonly domainLabel: string;
    readonly goalsTitle: string;
    readonly dailyGoalInput: string;
    readonly weeklyGoalInput: string;
    readonly saveGoalsCta: string;
    readonly goalsSavedMessage: string;
    readonly languageTitle: string;
    readonly notificationsTitle: string;
    readonly breakReminderToggle: string;
    readonly celebrationToggle: string;
    readonly weeklyDigestToggle: string;
    readonly calmDefaultToggle: string;
    readonly historyTitle: string;
    readonly historyPrivacyNote: string;
    readonly historyEmpty: string;
    readonly accountSettingsTitle: string;
    readonly accountSettingsBody: string;
    readonly switchPersonaButton: string;
  };
  readonly orgExperiences: {
    readonly roleSwitcherLabel: string;
    readonly privacyBoundaryTitle: string;
    readonly privacyBoundaryBody: string;
    readonly studentSelfNotice: string;
    readonly employeeSelfNotice: string;
    readonly launchFocusButton: string;
    readonly aggregateParticipationLabel: string;
    readonly aggregateMinutesLabel: string;
    readonly healthyBreaksLabel: string;
    readonly activeMembersLabel: string;
    readonly orgGoalsTitle: string;
    readonly reportsExportCta: string;
    readonly reportsExportNotice: string;
    readonly adminNavLabel: string;
    readonly roleNames: Record<string, string>;
  };
  readonly adminPanel: {
    readonly headingSchool: string;
    readonly headingWork: string;
    readonly subheading: string;
    readonly rbacNotice: string;
    readonly tabs: {
      readonly profile: string;
      readonly structures: string;
      readonly memberships: string;
      readonly subscription: string;
      readonly settings: string;
    };
    readonly orgStatusLabel: string;
    readonly countryLabel: string;
    readonly defaultLocaleLabel: string;
    readonly subscriptionStatusLabel: string;
    readonly seatLimitLabel: string;
    readonly activeUsageLabel: string;
    readonly viewPricingCta: string;
  };
  readonly pricingPage: {
    readonly heading: string;
    readonly subheading: string;
    readonly disclaimerTitle: string;
    readonly disclaimerBody: string;
    readonly schoolTab: string;
    readonly workTab: string;
    readonly monthlyLabel: string;
    readonly annualLabel: string;
    readonly annualSavingsLabel: string;
    readonly activeUsersSliderLabel: string;
    readonly baseFeeLabel: string;
    readonly perActiveUserLabel: string;
    readonly illustrativeEstimateLabel: string;
    readonly requestProposalCta: string;
    readonly proposalSentTitle: string;
    readonly proposalSentBody: string;
    readonly comparisonHeading: string;
    readonly comparisonFeatures: readonly {
      readonly feature: string;
      readonly schoolValue: string;
      readonly workValue: string;
    }[];
  };
  readonly authModal: {
    readonly signInTitle: string;
    readonly registerTitle: string;
    readonly previewNotice: string;
    readonly personaPickerLabel: string;
    readonly orgNameLabel: string;
    readonly emailLabel: string;
    readonly domainSelectLabel: string;
    readonly submitSignIn: string;
    readonly submitRegister: string;
    readonly cancelLabel: string;
    readonly registerSuccess: string;
  };
}

export interface TranslationDictionary {
  brand: {
    wordmark: string;
    logoPlaceholderNotice: string;
  };
  nav: {
    overview: string;
    school: string;
    work: string;
    languageLabel: string;
    openMenu: string;
    closeMenu: string;
  };
  landing: {
    kicker: string;
    headline: string;
    subtitle: string;
    primaryCtaSchool: string;
    primaryCtaWork: string;
    separationHeading: string;
    separationSubtitle: string;
    schoolCard: {
      title: string;
      audience: string;
      summary: string;
      shellModulesLabel: string;
      modules: string[];
      cta: string;
    };
    workCard: {
      title: string;
      audience: string;
      summary: string;
      shellModulesLabel: string;
      modules: string[];
      cta: string;
    };
    foundationNoteTitle: string;
    foundationNoteBody: string;
    i18nReadinessTitle: string;
    i18nReadinessBody: string;
  };
  schoolShell: {
    productTitle: string;
    environmentLabel: string;
    backToOverview: string;
    switchToWork: string;
    sidebarLabel: string;
    navItems: {
      overview: string;
      classrooms: string;
      wellbeing: string;
      rewards: string;
      reports: string;
      admin: string;
    };
    placeholderNotice: string;
    areas: Record<
      'overview' | 'classrooms' | 'wellbeing' | 'rewards' | 'reports',
      {
        heading: string;
        subheading: string;
        primarySlot: DashboardAreaPlaceholder;
        secondarySlots: DashboardAreaPlaceholder[];
      }
    >;
  };
  workShell: {
    productTitle: string;
    environmentLabel: string;
    backToOverview: string;
    switchToSchool: string;
    sidebarLabel: string;
    navItems: {
      overview: string;
      teams: string;
      wellbeing: string;
      rewards: string;
      insights: string;
      admin: string;
    };
    placeholderNotice: string;
    areas: Record<
      'overview' | 'teams' | 'wellbeing' | 'rewards' | 'insights',
      {
        heading: string;
        subheading: string;
        primarySlot: DashboardAreaPlaceholder;
        secondarySlots: DashboardAreaPlaceholder[];
      }
    >;
  };
  common: {
    placeholderBadgeText: string;
    notImplementedNote: string;
    directionIndicator: string;
    pageNotFoundTitle: string;
    pageNotFoundDescription: string;
    returnToOverview: string;
  };
  footer: {
    tagline: string;
    directionLabel: string;
    copyright: string;
  };
  ui: UiExperienceCopy;
}
