import type { LocaleCode } from './types';

export interface AppExtendedCopy {
  nav: {
    store: string;
    teacher: string;
    groupPortal: string;
    loyalty: string;
    admin: string;
    superAdmin: string;
    subscriptions: string;
    darkMode: string;
    lightMode: string;
    notifications: string;
    markAllRead: string;
    noNotifications: string;
    installApp: string;
    installedApp: string;
    signOut: string;
    primaryNavAria: string;
    mobileNavAria: string;
  };
  pwa: {
    offlineTitle: string;
    offlineSubtitle: string;
    installCta: string;
    iosModalTitle: string;
    iosStep1: string;
    iosStep2: string;
    iosStep3: string;
    gotIt: string;
    notificationsTitle: string;
    notificationsEnable: string;
    notificationsEnabled: string;
    notificationsBlocked: string;
    nativeRoadmapTitle: string;
    nativeRoadmapBody: string;
  };
  auth: {
    modalTitle: string;
    closeAria: string;
    signInTab: string;
    registerTab: string;
    forgotTab: string;
    rolesTab: string;
    setupTab: string;
    inviteTab: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordMinPlaceholder: string;
    displayNameLabel: string;
    displayNamePlaceholder: string;
    roleSelectLabel: string;
    orgSelectLabel: string;
    orgNameLabel: string;
    setupOrgPlaceholder: string;
    setupSubtitle: string;
    setupSubmitBtn: string;
    inviteTokenLabel: string;
    inviteTokenPlaceholder: string;
    inviteActivateBtn: string;
    inviteSubtitle: string;
    forgotLink: string;
    recoveryEmailHint: string;
    sendRecoveryCode: string;
    recoveryCodeLabel: string;
    newPasswordLabel: string;
    resetPasswordBtn: string;
    resetSuccess: string;
    resetErrorFallback: string;
    securitySubtitle: string;
    rolePickerSubtitle: string;
    registerRoleStudent: string;
    registerRoleTeacher: string;
    registerRoleEmployee: string;
    registerRoleCustomer: string;
    onboardingTitle: string;
    onboardingSubtitle: string;
    onboardingStartBtn: string;
  };
  dashboard: {
    lifetimeLabel: string;
    levelPrefix: string;
    goalShortPrefix: string;
    minuteShort: string;
    dayShort: string;
    activeChallengesTitle: string;
    viewStoreCta: string;
    consistencyCircleTitle: string;
    consistencyCircleSubtitle: string;
    youBadge: string;
    thisWeekSuffix: string;
    emptyChallenges: string;
  };
  focus: {
    coinPerMinLabel: string;
    coinPerMinPluralLabel: string;
    preset1m: string;
    preset15m: string;
    preset25m: string;
    preset45m: string;
    minuteShort: string;
    secondShort: string;
    coinsLabel: string;
    validatedTimeLabel: string;
    interruptionAlertTitle: string;
    interruptionDetectedPause: string;
    interruptionGraceNotice: string;
    interruptionAutoResumed: string;
    interruptionAutoClosed: string;
    awayDurationLabel: string;
    occurredAtLabel: string;
    interruptionsCountLabel: string;
    excludedUnverifiedLabel: string;
    resumeFocusBtn: string;
    dismissBtn: string;
    policyActiveLabel: string;
    policyPauseRegisterDesc: string;
    policyPauseOnlyDesc: string;
    policyRegisterOnlyDesc: string;
    platformGuardBtn: string;
    platformGuardTitle: string;
    platformGuardSubtitle: string;
    webPwaCapLabel: string;
    webPwaCapDesc: string;
    androidCapLabel: string;
    androidCapDesc: string;
    iosCapLabel: string;
    iosCapDesc: string;
    verifiedLimitationNote: string;
    noUnverifiedCoinsNote: string;
    modeFocusLabel: string;
    modeShortBreakLabel: string;
    modeLongBreakLabel: string;
    breakZeroCoinsNote: string;
    linkTaskLabel: string;
    linkTaskNoneOption: string;
    monthlyStatsHeading: string;
    sessionsThisMonthLabel: string;
    minutesThisMonthLabel: string;
    recentSessionsHeading: string;
    colSessionDate: string;
    colSessionType: string;
    colSessionDuration: string;
    colSessionStatus: string;
    colSessionCoins: string;
    emptySessionsHistory: string;
  };
  store: {
    heading: string;
    subheading: string;
    searchPlaceholder: string;
    filterAll: string;
    filterFeatured: string;
    filterExclusive: string;
    filterOrg: string;
    filterPreview: string;
    filterPopular: string;
    filterNew: string;
    filterLimited: string;
    categoryAll: string;
    recommendedHeading: string;
    inStockSuffix: string;
    outOfStock: string;
    redeemNow: string;
    viewDetails: string;
    confirmRedeemTitle: string;
    confirmRedeemBody: string;
    confirmButton: string;
    receiptTitle: string;
    receiptCodeLabel: string;
    receiptStatusNote: string;
    purchaseHistoryHeading: string;
    emptyCatalog: string;
    emptyPurchases: string;
    needMoreCoins: string;
    earnMoreLink: string;
    coinsUnit: string;
    balanceAfterLabel: string;
    liveFulfillmentLabel: string;
    previewFulfillmentLabel: string;
    catalogScopeNote: string;
    exclusiveLabel: string;
    termsLabel: string;
    expiresLabel: string;
    noExpirationLabel: string;
    availabilityLabel: string;
    manageCatalogCta: string;
    clearFiltersBtn: string;
    perUserLimitBadge: string;
    scheduledForPrefix: string;
    limitReachedBtn: string;
  };
  teacher: {
    heading: string;
    subheading: string;
    privacyBanner: string;
    rosterTitle: string;
    colMember: string;
    colCohort: string;
    colStreakLevel: string;
    colBalance: string;
    colActions: string;
    generalCohort: string;
    participantsLabel: string;
    weeklyCohortSuffix: string;
    goalSuffix: string;
    awardPointsCta: string;
    deductPointsCta: string;
    modalAwardTitle: string;
    modalDeductTitle: string;
    amountLabel: string;
    reasonLabel: string;
    reasonPlaceholderAward: string;
    reasonPlaceholderDeduct: string;
    reasonRequiredHint: string;
    submitPointsBtn: string;
    cancelBtn: string;
    classroomsTitle: string;
    newClassroomPlaceholder: string;
    createClassroomBtn: string;
    challengesTitle: string;
    newChallengeTitle: string;
    challengeTitleLabel: string;
    challengeDescLabel: string;
    challengeTargetLabel: string;
    challengeRewardLabel: string;
    cadenceDaily: string;
    cadenceWeekly: string;
    cadenceSpecial: string;
    publishChallengeBtn: string;
    storeManagerTitle: string;
    redemptionsQueueTitle: string;
    approveBtn: string;
    readyBtn: string;
    fulfillBtn: string;
    rejectBtn: string;
    cancelRedemptionBtn: string;
    activityLogTitle: string;
    exportCsvBtn: string;
    exportJsonBtn: string;
    handledByLabel: string;
    balanceInlinePrefix: string;
    classroomScopeNotice: string;
    emptyRoster: string;
    emptyClassrooms: string;
    emptyChallenges: string;
    emptyRedemptions: string;
    emptyActivity: string;
    assistanceHeading: string;
    assistanceSubheading: string;
    colOverdueTasks: string;
    colRecentMinutes: string;
    emptyAssistance: string;
    pendingTaskApprovalsHeading: string;
    emptyTaskApprovals: string;
    scopeBannerPrefix: string;
  };
  admin: {
    heading: string;
    subheading: string;
    permissionDeniedTitle: string;
    permissionDeniedBody: string;
    tabAnalytics: string;
    tabUsers: string;
    tabStore: string;
    tabRedemptions: string;
    tabSettings: string;
    tabAudit: string;
    tabTimetables: string;
    tabGeofence: string;
    tabMonitoring: string;
    addUserTitle: string;
    fullNamePlaceholder: string;
    emailPlaceholder: string;
    createUserBtn: string;
    colUser: string;
    colRole: string;
    colCoins: string;
    colStatus: string;
    colControls: string;
    suspendBtn: string;
    activateBtn: string;
    addRewardTitle: string;
    rewardTitlePlaceholder: string;
    rewardDescPlaceholder: string;
    coinsFieldLabel: string;
    stockFieldLabel: string;
    createRewardBtn: string;
    stockShortLabel: string;
    addFiveStockBtn: string;
    editBtn: string;
    saveBtn: string;
    deleteBtn: string;
    confirmDeleteItem: string;
    categoryLabel: string;
    providerLabel: string;
    providerOrgOption: string;
    providerPartnerOption: string;
    providerDemoOption: string;
    exclusiveToggleLabel: string;
    termsPlaceholder: string;
    expiresPlaceholder: string;
    hideBtn: string;
    showBtn: string;
    replaceBtn: string;
    duplicateBtn: string;
    storeMgr: {
      centerHeading: string;
      centerSubheading: string;
      openAddBtn: string;
      closeAddBtn: string;
      searchPlaceholder: string;
      statusAll: string;
      statusActive: string;
      statusHidden: string;
      statusOutOfStock: string;
      audienceLabel: string;
      audienceAll: string;
      audienceStudents: string;
      audienceEmployees: string;
      audienceCustomers: string;
      classroomAccessLabel: string;
      classroomAllNote: string;
      imageSectionLabel: string;
      uploadImageBtn: string;
      imageUrlPlaceholder: string;
      presetGalleryLabel: string;
      customCategoryPlaceholder: string;
      pricePresetsLabel: string;
      kpiTotalRewards: string;
      kpiActiveRewards: string;
      kpiDisabledOrEmpty: string;
      kpiTotalRedemptions: string;
      selectedCountLabel: string;
      selectAllBtn: string;
      clearSelectionBtn: string;
      bulkActivateBtn: string;
      bulkDeactivateBtn: string;
      bulkDeleteBtn: string;
      redeemedCountLabel: string;
      replaceModalTitle: string;
      replaceModalHint: string;
      replacingLabel: string;
      confirmReplaceBtn: string;
      changeHistoryHeading: string;
      noHistoryNote: string;
      noMatchingRewards: string;
      uploadedPhotoAttached: string;
      invalidImageError: string;
      processImageError: string;
      archivedFilterLabel: string;
      archivedBadge: string;
      archiveBtn: string;
      restoreBtn: string;
      perUserLimitLabel: string;
      availableFromLabel: string;
      stockAlertsHeading: string;
      popularRewardsHeading: string;
      lowStockBadge: string;
    };
    emptyRedemptions: string;
    emptyAudit: string;
    orgNameLabel: string;
    ageTierLabel: string;
    currencyLabel: string;
    timezoneLabel: string;
    tzJerusalem: string;
    tzNewYork: string;
    tzTbilisi: string;
    tzLondon: string;
    pointsPerMinLabel: string;
    dailyBonusLabel: string;
    welcomeBonusLabel: string;
    requireDeductReasonLabel: string;
    allowSelfRegLabel: string;
    featuresHeading: string;
    streaksEnabledLabel: string;
    requireTaskApprovalLabel: string;
    allowGroupTasksLabel: string;
    interruptionPolicyHeading: string;
    policyModeLabel: string;
    modePauseRegister: string;
    modePauseOnly: string;
    modeRegisterOnly: string;
    gracePeriodLabel: string;
    maxInterruptionsLabel: string;
    autoCloseExceededLabel: string;
    saveSettingsBtn: string;
    billingHeading: string;
    perMonthShort: string;
    seatsSuffix: string;
    activeDisplayCurrencyLabel: string;
    auditHeading: string;
    exportCsv: string;
    exportJson: string;
    commercialReadinessHeading: string;
    commercialReadinessSub: string;
    readinessStatusActiveLocal: string;
    readinessStatusBrowserOnly: string;
    readinessStatusNotConfigured: string;
    readinessItems: {
      database: string;
      databaseNote: string;
      auth: string;
      authNote: string;
      email: string;
      emailNote: string;
      push: string;
      pushNote: string;
      billing: string;
      billingNote: string;
      backups: string;
      backupsNote: string;
    };
  };
  ageTier: {
    label: string;
    elementary: string;
    secondary: string;
    university_adult: string;
    elementaryDesc: string;
    secondaryDesc: string;
    universityAdultDesc: string;
    elementaryGuide: string;
    overrideLabel: string;
    orgDefaultOption: string;
  };
  personalAnalytics: {
    heading: string;
    subheading: string;
    verifiedFocusTimeLabel: string;
    avgSessionLabel: string;
    interruptionsLabel: string;
    awayTimeLabel: string;
    dailyGoalPctLabel: string;
    weeklyGoalPctLabel: string;
    consistencyScoreLabel: string;
    selfComparisonTitle: string;
    selfComparisonSub: string;
    thisWeekLabel: string;
    priorBaselineLabel: string;
    deltaAhead: string;
    deltaBelow: string;
    recentRedemptionsTitle: string;
    noRedemptionsYet: string;
    tasksCompletedLabel: string;
    tasksPendingLabel: string;
    tasksOverdueLabel: string;
    goalsAchievedLabel: string;
    coinsEarnedWeekLabel: string;
    coinsSpentWeekLabel: string;
    streakDisabledNote: string;
  };
  orgAnalytics: {
    heading: string;
    subheading: string;
    activeUsers: string;
    verifiedHours: string;
    totalInterruptions: string;
    avgAwayTime: string;
    redemptionsRate: string;
    participationRate: string;
    categoryBreakdownTitle: string;
    weeklyTrendTitle: string;
    noRedemptionData: string;
    minutesUnit: string;
    hoursUnit: string;
    secondsUnit: string;
    redemptionsCountUnit: string;
  };
  loyalty: {
    heading: string;
    subheading: string;
    clubBrandTitle: string;
    cardLabel: string;
    tierLabel: string;
    lifetimePrefix: string;
    targetPrefix: string;
    checkinBtn: string;
    checkinNote: string;
    nextTierHint: string;
    offersHeading: string;
    openFullStore: string;
    tierBenefitsTitle: string;
    myRedemptionsHeading: string;
    myRedemptionsEmpty: string;
    businessAnalyticsHeading: string;
    silverPerks: string;
    goldPerks: string;
    platinumPerks: string;
    emptyOffers: string;
  };
  superAdmin: {
    heading: string;
    subheading: string;
    governanceTagline: string;
    permissionTitle: string;
    permissionBody: string;
    totalOrgs: string;
    totalUsers: string;
    pendingOrders: string;
    mrrLabel: string;
    switchContextLabel: string;
    openOrgAdmin: string;
    globalAuditHeading: string;
    perMonthShort: string;
    domainSchool: string;
    domainWork: string;
    emptyOrgs: string;
    emptyAudit: string;
    openSubscriptionsBtn: string;
  };
  profile: {
    appearanceHeading: string;
    displayCurrencyLabel: string;
    currencies: Record<'USD' | 'ILS' | 'EUR' | 'GBP' | 'GEL', string>;
    coinsUnit: string;
    minuteShort: string;
  };
  landingExtra: {
    heroStatusFocusBlock: string;
    badgeNoSurveillance: string;
    badgeRecognition: string;
    perMonthIllustrative: string;
    perSeatIllustrative: string;
    schoolPriceDetail: string;
    workPriceDetail: string;
    perMonthShort: string;
    capabilityHeader: string;
  };
  workModule: {
    overviewSubtitle: string;
    teamsHeading: string;
    teamsSubheading: string;
    wellbeingHeading: string;
    wellbeingSubheading: string;
    insightsHeading: string;
    insightsSubheading: string;
  };
  notices: {
    signedInAs: string;
    welcomeToFocus: string;
    switchedTo: string;
    preferencesUpdated: string;
    sessionStarted: string;
    sessionPaused: string;
    sessionResumed: string;
    breakLogged: string;
    sessionCompletedZero: string;
    sessionCompletedCoins: string;
    sessionClosed: string;
    redeemedCode: string;
    loyaltyCheckinSuccess: string;
    awardedCoins: string;
    deductedCoins: string;
    createdUnit: string;
    publishedChallenge: string;
    addedReward: string;
    updatedReward: string;
    replacedReward: string;
    bulkUpdatedRewards: string;
    removedReward: string;
    redemptionUpdated: string;
    createdUser: string;
    updatedUser: string;
    updatedOrg: string;
    exportedReport: string;
    createdTask: string;
    updatedTask: string;
    approvedTask: string;
    returnedTask: string;
    deletedTask: string;
    createdGoal: string;
    updatedGoal: string;
    deletedGoal: string;
  };
  tasksGoals: {
    heading: string;
    subheading: string;
    tabTasks: string;
    tabGoals: string;
    filterAll: string;
    filterMine: string;
    filterGroup: string;
    filterOverdue: string;
    filterPendingApproval: string;
    filterCompleted: string;
    newTaskBtn: string;
    newGoalBtn: string;
    taskTitleLabel: string;
    taskTitlePlaceholder: string;
    taskDescLabel: string;
    taskDescPlaceholder: string;
    scopeLabel: string;
    scopeIndividual: string;
    scopeGroup: string;
    priorityLabel: string;
    priorityLow: string;
    priorityMedium: string;
    priorityHigh: string;
    priorityUrgent: string;
    dueAtLabel: string;
    coinRewardLabel: string;
    assigneeLabel: string;
    structureLabel: string;
    linkGoalLabel: string;
    noGoalOption: string;
    requireApprovalToggle: string;
    createTaskSubmit: string;
    goalTitleLabel: string;
    goalTitlePlaceholder: string;
    goalScopePersonal: string;
    goalScopeGroup: string;
    goalScopeOrg: string;
    goalTargetLabel: string;
    goalUnitLabel: string;
    unitMinutes: string;
    unitTasks: string;
    unitSessions: string;
    createGoalSubmit: string;
    overdueBadge: string;
    focusOnTaskBtn: string;
    submitCompleteBtn: string;
    markDoneBtn: string;
    approveBtn: string;
    returnBtn: string;
    deleteBtn: string;
    linkedMinutesLabel: string;
    emptyTasks: string;
    emptyGoals: string;
    groupTasksDisabledNote: string;
  };
  analyticsCenter: {
    heading: string;
    subheading: string;
    scopedNotice: string;
    presetToday: string;
    presetWeek: string;
    presetMonth: string;
    presetQuarter: string;
    presetYear: string;
    presetCustom: string;
    fromDateLabel: string;
    toDateLabel: string;
    allUnitsOption: string;
    allMembersOption: string;
    emptyDataTitle: string;
    emptyDataBody: string;
    kpiDau: string;
    kpiWau: string;
    kpiMau: string;
    kpiActiveMembers: string;
    kpiInactiveMembers: string;
    kpiTotalMinutes: string;
    kpiCompletedSessions: string;
    kpiInterruptedSessions: string;
    kpiAvgSession: string;
    kpiTasksCreated: string;
    kpiTasksCompleted: string;
    kpiCompletionRate: string;
    kpiOverdueTasks: string;
    kpiGoalsAchieved: string;
    kpiCoinsFlow: string;
    kpiRedemptions: string;
    kpiBreakCompliance: string;
    chartFocusOverTime: string;
    chartActiveUsers: string;
    chartTasksCreatedCompleted: string;
    chartTaskStatus: string;
    chartFocusByGroup: string;
    chartCompletionByGroup: string;
    chartCoinsFlow: string;
    chartPopularRewards: string;
    chartRedemptionStatus: string;
    chartDurationDistribution: string;
    chartBreakActivity: string;
    chartWeekdayHeatmap: string;
    weekdayShort: readonly string[];
    insightsHeading: string;
    noInsightsNote: string;
    insightTitles: Record<string, string>;
    insightBodies: Record<string, string>;
    refreshBtn: string;
  };
  subscriptions: {
    heading: string;
    subheading: string;
    ownerTagline: string;
    permissionTitle: string;
    permissionBody: string;
    createBtn: string;
    checkExpirationsBtn: string;
    checkCompletedNotice: string;
    periodMonthly: string;
    periodQuarterly: string;
    periodYearly: string;
    searchPlaceholder: string;
    filterAll: string;
    filterActive: string;
    filterSuspended: string;
    filterExpired: string;
    filterCancelled: string;
    filterPendingPayment: string;
    filterEndingSoon: string;
    kpiActiveBusinesses: string;
    kpiSuspended: string;
    kpiExpired: string;
    kpiEndingSoon: string;
    kpiNewSubs: string;
    kpiRenewalRate: string;
    kpiCancellationRate: string;
    kpiMrr: string;
    kpiArr: string;
    kpiMonthlyRevenue: string;
    kpiAnnualRevenue: string;
    kpiOutstandingPayments: string;
    chartCustomerGrowth: string;
    chartRevenueOverTime: string;
    chartStatusBreakdown: string;
    chartActiveBusinesses: string;
    chartNewSubs: string;
    chartCollectedRevenue: string;
    chartMrr: string;
    chartEmpty: string;
    colBusiness: string;
    colAdmin: string;
    colPlan: string;
    colPrice: string;
    colUsers: string;
    colDates: string;
    colStatus: string;
    colActions: string;
    manageBtn: string;
    renewBtn: string;
    daysLeftSuffix: string;
    expiredDaysAgo: string;
    autoRenewOn: string;
    autoRenewOff: string;
    manualRenewalFlag: string;
    blockedBadge: string;
    unpaidBadge: string;
    onlineWord: string;
    pendingWord: string;
    remainingWord: string;
    overLimitTag: string;
    approachingTag: string;
    emptyList: string;
    tabControls: string;
    tabPayments: string;
    tabContracts: string;
    tabHistory: string;
    controlActionsHeading: string;
    activateBtn: string;
    suspendBtn: string;
    blockAccessBtn: string;
    unblockAccessBtn: string;
    cancelBtn: string;
    scheduleCancelBtn: string;
    endContractBtn: string;
    enableAutoRenewBtn: string;
    disableAutoRenewBtn: string;
    reactivateBtn: string;
    recordPaymentBtn: string;
    markUnpaidBtn: string;
    grantGraceBtn: string;
    extendContractBtn: string;
    updatePlanHeading: string;
    savePlanBtn: string;
    lifecycleSettingsHeading: string;
    blockWhenUnpaidLabel: string;
    manualRenewalLabel: string;
    expirationNoticesLabel: string;
    gracePeriodDaysLabel: string;
    saveSettingsBtn: string;
    scheduleCancelDateLabel: string;
    graceDaysInputLabel: string;
    extendDaysInputLabel: string;
    dangerZoneHeading: string;
    dangerZoneNote: string;
    permanentDeleteBtn: string;
    createModalTitle: string;
    createModalSubtitle: string;
    orgNameLabel: string;
    domainLabel: string;
    domainSchoolOpt: string;
    domainWorkOpt: string;
    adminNameLabel: string;
    adminEmailLabel: string;
    adminPasswordLabel: string;
    contactPhoneLabel: string;
    planNameLabel: string;
    planTierLabel: string;
    billingCycleLabel: string;
    cycleMonthly: string;
    cycleQuarterly: string;
    cycleAnnual: string;
    monthlyPriceLabel: string;
    seatLimitLabel: string;
    startDateLabel: string;
    endDateLabel: string;
    initialStatusLabel: string;
    paymentStatusLabel: string;
    notesLabel: string;
    createSubmitBtn: string;
    renewModalTitle: string;
    renewModalSubtitle: string;
    paymentConfirmedLabel: string;
    paymentMethodLabel: string;
    methodCard: string;
    methodWire: string;
    methodInvoice: string;
    methodManual: string;
    termsSummaryLabel: string;
    renewalNoteLabel: string;
    renewSubmitBtn: string;
    confirmModalTitle: string;
    confirmReasonLabel: string;
    confirmReasonPlaceholder: string;
    confirmSubmitBtn: string;
    deleteModalTitle: string;
    deleteModalWarning: string;
    deleteTypeNameLabel: string;
    deleteReasonLabel: string;
    deleteConfirmBtn: string;
    cancelModalBtn: string;
    closeBtn: string;
    noPayments: string;
    noContracts: string;
    noHistory: string;
    invoiceCol: string;
    amountCol: string;
    methodCol: string;
    paymentDateCol: string;
    contractVersionPrefix: string;
    contractTermsCol: string;
    seatsLabel: string;
    previousLabel: string;
    newLabel: string;
    blockedScreenTitle: string;
    blockedScreenSubtitle: string;
    blockedScreenHelp: string;
    blockedSignOutBtn: string;
    tenantCardHeading: string;
    tenantCardManagedNote: string;
    tenantCardPlanLabel: string;
    tenantCardStatusLabel: string;
    tenantCardSeatsLabel: string;
  };
  schoolControl: {
    days: readonly string[];
    slotTypes: {
      lesson: string;
      break: string;
      free_period: string;
      special_activity: string;
    };
    gpsStatus: {
      inside: string;
      outside: string;
      permission_denied: string;
      unavailable: string;
      verified_inside: string;
      paused_unverified: string;
      disconnected_left_radius: string;
      disconnected_permission: string;
      not_required: string;
    };
    attendance: {
      present: string;
      absent: string;
      excused: string;
      unverified: string;
    };
    overrideModes: {
      replace_day: string;
      cancel_lessons: string;
      add_special_lesson: string;
    };
    // Admin Timetables Tab
    timetablesHeading: string;
    timetablesSubheading: string;
    selectClassLabel: string;
    newClassBtn: string;
    newClassModalTitle: string;
    newClassNameLabel: string;
    newClassGradeLabel: string;
    newClassSectionLabel: string;
    createClassSubmitBtn: string;
    timetableNameLabel: string;
    academicTermLabel: string;
    timetableActiveToggle: string;
    saveTimetableBtn: string;
    copyTimetableBtn: string;
    copyModalTitle: string;
    copyTargetExistingLabel: string;
    copyCreateNewOption: string;
    copyIncludeOverridesLabel: string;
    confirmCopyBtn: string;
    periodsCountSuffix: string;
    addPeriodBtn: string;
    periodSubjectPlaceholder: string;
    periodRoomPlaceholder: string;
    periodTeacherPlaceholder: string;
    periodStartLabel: string;
    periodEndLabel: string;
    periodTypeLabel: string;
    pointsEligibleLabel: string;
    noPeriodsDay: string;
    removeBtn: string;
    overridesHeading: string;
    overridesSubheading: string;
    overrideDateLabel: string;
    overrideModeLabel: string;
    overrideNotePlaceholder: string;
    addOverrideBtn: string;
    noOverridesText: string;
    studentAssignHeading: string;
    studentAssignSubheading: string;
    colStudent: string;
    colAssignedClass: string;
    colConsentStatus: string;
    assignClassBtn: string;
    unassignedClass: string;
    consentConfirmedBadge: string;
    consentPendingBadge: string;
    // Admin GPS Geofence Tab
    geofenceHeading: string;
    geofenceSubheading: string;
    geofenceEnabledLabel: string;
    enforceScheduleLabel: string;
    requireTeacherAuthLabel: string;
    parentalConsentReqLabel: string;
    campusNameLabel: string;
    latitudeLabel: string;
    longitudeLabel: string;
    useBrowserLocationBtn: string;
    radiusMetersLabel: string;
    radiusPresetsLabel: string;
    customRadiusLabel: string;
    accuracyBufferLabel: string;
    staleTimeoutLabel: string;
    retentionHoursLabel: string;
    consentNoticeLabel: string;
    saveGeofenceBtn: string;
    mapClickHint: string;
    campusPinLabel: string;
    approvedZoneLabel: string;
    metersUnit: string;
    minutesUnit: string;
    hoursUnit: string;
    secondsUnit: string;
    gpsSettingsSectionTitle: string;
    gpsSettingsSectionSubtitle: string;
    gpsStatusEnabled: string;
    gpsStatusDisabled: string;
    schoolAddressLabel: string;
    addressSearchPlaceholder: string;
    addressSuggestionsLabel: string;
    noAddressMatches: string;
    addressSearchFailed: string;
    zoomInBtn: string;
    zoomOutBtn: string;
    fitBoundaryBtn: string;
    markerDragHint: string;
    radiusSliderLabel: string;
    advancedSettingsToggle: string;
    gpsSettingsAuditHeading: string;
    noGpsAuditChanges: string;
    colAdmin: string;
    colSettingsChange: string;
    mapsFallbackTitle: string;
    mapsMissingKeyNotice: string;
    mapsAuthErrorNotice: string;
    lastUpdatedMetaLabel: string;
    immediateSyncHint: string;
    gpsSettingsShortBadge: string;
    gpsQuickCardTitle: string;
    gpsQuickCardManageBtn: string;
    orgProfileGpsBtn: string;
    campusLocationLabel: string;
    verificationStatusLabel: string;
    boundaryRadiusLabel: string;
    schoolOrgProfileHeading: string;
    schoolOrgProfileSubheading: string;
    inlineEditGpsBtn: string;
    hideInlineGpsBtn: string;
    gpsSavedSuccess: string;
    adminQuickBannerSignedInAs: string;
    adminQuickBannerOpenDashboard: string;
    adminQuickBannerOpenGps: string;
    // Admin Monitoring & Analytics Tab
    monitoringHeading: string;
    monitoringSubheading: string;
    periodDaily: string;
    periodWeekly: string;
    allClassesOption: string;
    refreshBtn: string;
    kpiActiveSessions: string;
    kpiVerifiedInside: string;
    kpiLeftRadius: string;
    kpiAutoDisconnected: string;
    kpiUnauthorizedAttempts: string;
    kpiGpsFailures: string;
    kpiAttendanceVerified: string;
    kpiVerifiedMinutes: string;
    liveCampusMapTitle: string;
    liveCampusMapSubtitle: string;
    classBreakdownTitle: string;
    classBreakdownSubtitle: string;
    activeSessionsTitle: string;
    noActiveSessionsText: string;
    attendanceRecordsTitle: string;
    noAttendanceRecordsText: string;
    gpsLogsTitle: string;
    noGpsLogsText: string;
    colTime: string;
    colLesson: string;
    colGpsState: string;
    colDistance: string;
    colDuration: string;
    colTeacher: string;
    colPresentCount: string;
    colEvent: string;
    colDetails: string;
    colDisconnectedCount: string;
    colUnauthorizedCount: string;
    // Teacher Portal Live Lesson Control
    teacherLiveHeading: string;
    teacherLiveSubheading: string;
    selectLessonClassLabel: string;
    scheduledPeriodLabel: string;
    customSubjectLabel: string;
    startAuthorizeLessonBtn: string;
    liveNowBadge: string;
    saveAttendanceBtn: string;
    endLessonBtn: string;
    cancelLessonBtn: string;
    cancelReasonPlaceholder: string;
    suspiciousReportTitle: string;
    suspiciousStudentOptional: string;
    allStudentsOption: string;
    suspiciousReasonPlaceholder: string;
    submitSuspiciousBtn: string;
    noClassStudentsText: string;
    // Student Focus Verification Card
    studentScheduleTitle: string;
    schoolClockLabel: string;
    todayTimetableLabel: string;
    noClassesToday: string;
    currentSlotLabel: string;
    noCurrentSlotText: string;
    breakNoPointsBanner: string;
    teacherAuthWaitingBanner: string;
    attendanceBlockedBanner: string;
    verifiedLessonReadyBanner: string;
    gpsCardTitle: string;
    verifyGpsBtn: string;
    verifyingGpsBtn: string;
    consentCheckboxPrefix: string;
    distanceFromCampusLabel: string;
    approvedRadiusLabel: string;
    gpsAccuracyLabel: string;
    lastCheckedLabel: string;
    notCheckedYet: string;
    gpsDisconnectedAlertTitle: string;
    gpsDisconnectedExitMsg: string;
    gpsDisconnectedPermissionMsg: string;
    gpsDisconnectedUnavailableMsg: string;
    gpsDisconnectedSuspiciousMsg: string;
    gpsDisconnectedTeacherMsg: string;
    gpsDisconnectedTimetableMsg: string;
    reverifyToContinueHint: string;
  };
  roles: Record<string, string>;
}

export const APP_EXTENDED_COPY: Record<LocaleCode, AppExtendedCopy> = {
  en: {
    nav: {
      store: 'Employee Benefits Center',
      teacher: 'Team Operations',
      groupPortal: 'Group Portal',
      loyalty: 'Loyalty Club',
      admin: 'Admin Center',
      superAdmin: 'Super Admin',
      subscriptions: 'Subscriptions',
      darkMode: 'Dark Mode',
      lightMode: 'Light Mode',
      notifications: 'Notifications',
      markAllRead: 'Mark all read',
      noNotifications: 'All caught up — no unread alerts.',
      installApp: 'Install App',
      installedApp: 'App Installed',
      signOut: 'Sign Out',
      primaryNavAria: 'Primary navigation',
      mobileNavAria: 'Mobile navigation',
    },
    pwa: {
      offlineTitle: 'Offline mode active',
      offlineSubtitle: 'Cached interface ready — live sync resumes automatically when reconnected.',
      installCta: 'Install FOCUS App',
      iosModalTitle: 'Install FOCUS on iPhone / iPad',
      iosStep1: '1. Tap the Share button in Safari bottom bar.',
      iosStep2: '2. Scroll down and tap "Add to Home Screen".',
      iosStep3: '3. Tap "Add" to launch FOCUS full-screen anytime.',
      gotIt: 'Got it',
      notificationsTitle: 'Focus Reminders & Alert Permissions',
      notificationsEnable: 'Enable Push Alerts',
      notificationsEnabled: 'Browser Notifications Active',
      notificationsBlocked: 'Notifications Blocked in Browser',
      nativeRoadmapTitle: 'App Store & Google Play Mobile Apps',
      nativeRoadmapBody:
        'Install cleanly as a full-screen web app today, with dedicated iOS and Android store releases supported when enabled for your organization.',
    },
    auth: {
      modalTitle: 'FOCUS Rewards Access Portal',
      closeAria: 'Close dialog',
      signInTab: 'Sign In',
      registerTab: 'Create Account',
      forgotTab: 'Reset Password',
      rolesTab: 'Dev Role Preview',
      setupTab: 'Initial Setup',
      inviteTab: 'Accept Invite',
      emailLabel: 'Work Email',
      emailPlaceholder: 'name@company.io',
      passwordLabel: 'Password',
      passwordMinPlaceholder: 'Min. 8 chars (letters & numbers)',
      displayNameLabel: 'Full Name',
      displayNamePlaceholder: 'Ariella Levy',
      roleSelectLabel: 'Account Role',
      orgSelectLabel: 'Organization',
      orgNameLabel: 'Primary Organization Name',
      setupOrgPlaceholder: 'Acme Enterprise Group',
      setupSubtitle:
        'Create the first platform administrator account and primary workspace to initialize FOCUS Rewards.',
      setupSubmitBtn: 'Initialize Platform',
      inviteTokenLabel: 'One-Time Invitation Token',
      inviteTokenPlaceholder: 'Paste your invitation token',
      inviteActivateBtn: 'Set Password & Activate',
      inviteSubtitle:
        'Enter your one-time workspace invitation token and choose a strong password.',
      forgotLink: 'Forgot password?',
      recoveryEmailHint:
        'Request a single-use recovery code. If an active account exists, an administrator or configured delivery channel provides the code.',
      sendRecoveryCode: 'Request Recovery Code',
      recoveryCodeLabel: '6-Digit Recovery Code',
      newPasswordLabel: 'New Password',
      resetPasswordBtn: 'Update Password',
      resetSuccess: 'Password updated! You can now sign in with your new password.',
      resetErrorFallback: 'Could not reset password.',
      securitySubtitle: 'Enterprise session security with single-use invitations and verified access.',
      rolePickerSubtitle:
        'Development-only preview across Business Teams, Customer Loyalty, and Platform Owner.',
      registerRoleStudent: 'Team Member',
      registerRoleTeacher: 'Team Manager',
      registerRoleEmployee: 'Employee',
      registerRoleCustomer: 'Loyalty Customer',
      onboardingTitle: 'Welcome to FOCUS Rewards',
      onboardingSubtitle:
        'Set calm focus blocks, earn verified FocusCoins, unlock streak milestones, and redeem curated rewards.',
      onboardingStartBtn: 'Enter My Dashboard',
    },
    dashboard: {
      lifetimeLabel: 'Lifetime',
      levelPrefix: 'Tier',
      goalShortPrefix: 'Goal:',
      minuteShort: 'm',
      dayShort: 'd',
      activeChallengesTitle: 'Focus Goals',
      viewStoreCta: 'Employee Benefits Center',
      consistencyCircleTitle: 'Optional Team Recognition',
      consistencyCircleSubtitle: 'Recognizing steady consistency and sustainable focus habits across your organization',
      youBadge: 'You',
      thisWeekSuffix: 'this week',
      emptyChallenges: 'No active focus goals published in your workspace yet.',
    },
    focus: {
      coinPerMinLabel: 'coin/min',
      coinPerMinPluralLabel: 'coins/min',
      preset1m: '1m',
      preset15m: '15m',
      preset25m: '25m Pomodoro',
      preset45m: '45m Deep',
      minuteShort: 'm',
      secondShort: 's',
      coinsLabel: 'FocusCoins',
      validatedTimeLabel: 'Validated Time',
      interruptionAlertTitle: 'Focus Interruption Detected',
      interruptionDetectedPause:
        'You left the focus screen. The timer paused immediately and unverified time was excluded from FocusCoins.',
      interruptionGraceNotice:
        'Quick return detected inside grace window — no interruption strike counted, away time still excluded.',
      interruptionAutoResumed:
        'Interruption logged under organization policy (Register Only). Unverified away time was excluded.',
      interruptionAutoClosed:
        'Session closed automatically because maximum interruptions for this focus block were exceeded.',
      awayDurationLabel: 'Time Away (Excluded)',
      occurredAtLabel: 'Left App At',
      interruptionsCountLabel: 'Interruptions',
      excludedUnverifiedLabel: 'Excluded Unverified Time',
      resumeFocusBtn: 'Resume Focus Session',
      dismissBtn: 'Acknowledge',
      policyActiveLabel: 'Active Interruption Policy',
      policyPauseRegisterDesc: 'Pause + Register Interruption',
      policyPauseOnlyDesc: 'Pause Timer Only',
      policyRegisterOnlyDesc: 'Log Interruption & Exclude Away Time',
      platformGuardBtn: 'Device Detection Capabilities',
      platformGuardTitle: 'Smart Interruption Detection & Device Capabilities',
      platformGuardSubtitle:
        'How FOCUS protects verified focus time when you leave the screen across browser, Android, and iPhone.',
      webPwaCapLabel: 'Web & Installed App (Active Here)',
      webPwaCapDesc:
        'Detects tab or app switches, closing the window, network drops, and automatically recovers active sessions if the browser restarts.',
      androidCapLabel: 'Android Mobile App (Optional)',
      androidCapDesc:
        'Supports background app-switch checks, incoming call detection, screen-lock awareness, and optional focus protection on Android.',
      iosCapLabel: 'iPhone & iOS App (Optional)',
      iosCapDesc:
        'Supports background transitions, active call awareness, and Apple Screen Time focus safeguards on iOS devices.',
      verifiedLimitationNote:
        'Browser security boundaries allow detecting tab/app switches, screen lock, page hide, and offline drops, but cannot name which external app was opened.',
      noUnverifiedCoinsNote:
        'Server-verified timing: time spent away from the focus screen never earns FocusCoins.',
      modeFocusLabel: 'Deep Focus',
      modeShortBreakLabel: 'Short Break (5m)',
      modeLongBreakLabel: 'Long Break (15m)',
      breakZeroCoinsNote: 'Restorative break timers recharge energy cleanly and award 0 FocusCoins.',
      linkTaskLabel: 'Link Focus Session to Task',
      linkTaskNoneOption: 'Free focus session (no linked task)',
      monthlyStatsHeading: 'Monthly Focus Activity',
      sessionsThisMonthLabel: 'Sessions This Month',
      minutesThisMonthLabel: 'Minutes This Month',
      recentSessionsHeading: 'Recent Sessions & Breaks',
      colSessionDate: 'Date',
      colSessionType: 'Mode',
      colSessionDuration: 'Verified Duration',
      colSessionStatus: 'Status',
      colSessionCoins: 'Coins',
      emptySessionsHistory: 'No focus or break sessions recorded yet.',
    },
    store: {
      heading: 'Employee Benefits Center',
      subheading:
        'Corporate incentives, financial bonuses, dining allowances, time flexibility, wellness memberships, equipment, and executive development.',
      searchPlaceholder: 'Search benefits, categories, incentives...',
      filterAll: 'All Benefits',
      filterFeatured: 'Featured',
      filterExclusive: 'Executive',
      filterOrg: 'Employer-Funded',
      filterPreview: 'Partner Vouchers',
      filterPopular: 'Popular',
      filterNew: 'New',
      filterLimited: 'Limited',
      categoryAll: 'All Categories',
      recommendedHeading: 'Featured Corporate Benefits',
      inStockSuffix: 'available',
      outOfStock: 'Unavailable',
      redeemNow: 'Claim Benefit',
      viewDetails: 'Details',
      confirmRedeemTitle: 'Confirm Benefit Claim',
      confirmRedeemBody: 'This will deduct FocusCoins and register your corporate benefit claim for HR fulfillment.',
      confirmButton: 'Confirm Benefit Claim',
      receiptTitle: 'Benefit Claim Registered',
      receiptCodeLabel: 'Benefit Reference Code',
      receiptStatusNote: 'Track your claim status below while People Operations or HR completes fulfillment.',
      purchaseHistoryHeading: 'Claimed Benefits & Fulfillment Status',
      emptyCatalog: 'No benefits match your search or category filter.',
      emptyPurchases: 'No claimed benefits yet. Earn FocusCoins through validated focus blocks and Focus Goals.',
      needMoreCoins: 'Need',
      earnMoreLink: 'Start a focus block',
      coinsUnit: 'FocusCoins',
      balanceAfterLabel: 'Balance after claim:',
      liveFulfillmentLabel: 'Employer-Provided Benefit',
      previewFulfillmentLabel: 'Third-Party Voucher',
      catalogScopeNote:
        'FocusCoins are internal workplace recognition points, not cash. Employer-funded monetary and time-flexibility benefits require explicit Business Owner authorization.',
      exclusiveLabel: 'Executive',
      termsLabel: 'Eligibility & Fulfillment Policy',
      expiresLabel: 'Valid until',
      noExpirationLabel: 'No fixed expiration',
      availabilityLabel: 'Availability',
      manageCatalogCta: 'Manage Benefits Catalog',
      clearFiltersBtn: 'Reset Filters',
      perUserLimitBadge: 'Limit {n}/employee',
      scheduledForPrefix: 'Available from',
      limitReachedBtn: 'Claim Limit Reached',
    },
    teacher: {
      heading: 'Team Operations Portal',
      subheading:
        'Recognize employee effort, organize teams and challenges, and view aggregate rhythms under strict privacy protection.',
      privacyBanner:
        'Privacy Shield Active: Managers see aggregate team trends and point balances only — individual session timestamps stay strictly private.',
      rosterTitle: 'Team Roster & Recognition',
      colMember: 'Member',
      colCohort: 'Team',
      colStreakLevel: 'Streak / Level',
      colBalance: 'Balance',
      colActions: 'Actions',
      generalCohort: 'General Team',
      participantsLabel: 'participants',
      weeklyCohortSuffix: 'weekly team',
      goalSuffix: 'goal',
      awardPointsCta: '+ Award Points',
      deductPointsCta: '- Deduct Points',
      modalAwardTitle: 'Award FocusCoins',
      modalDeductTitle: 'Deduct FocusCoins (Reason Required)',
      amountLabel: 'Points Amount (1–1000)',
      reasonLabel: 'Written Explanation',
      reasonPlaceholderAward: 'e.g., Sprint mentorship & deep work milestone',
      reasonPlaceholderDeduct: 'e.g., Duplicate redemption correction (required)',
      reasonRequiredHint: 'Audit policy requires a clear written reason when deducting points.',
      submitPointsBtn: 'Confirm Adjustment',
      cancelBtn: 'Cancel',
      classroomsTitle: 'Departments & Teams',
      newClassroomPlaceholder: 'e.g., Engineering · Backend',
      createClassroomBtn: 'Create Team',
      challengesTitle: 'Team Challenges & Missions',
      newChallengeTitle: 'Launch New Challenge',
      challengeTitleLabel: 'Challenge Title',
      challengeDescLabel: 'Description',
      challengeTargetLabel: 'Target Value',
      challengeRewardLabel: 'Coin Reward',
      cadenceDaily: 'Daily',
      cadenceWeekly: 'Weekly',
      cadenceSpecial: 'Special',
      publishChallengeBtn: 'Publish Challenge',
      storeManagerTitle: 'Team Reward Requests',
      redemptionsQueueTitle: 'Pending Employee Redemptions',
      approveBtn: 'Approve',
      readyBtn: 'Mark Ready',
      fulfillBtn: 'Deliver / Fulfill',
      rejectBtn: 'Reject & Refund',
      cancelRedemptionBtn: 'Cancel & Refund',
      activityLogTitle: 'Recent Points Activity',
      exportCsvBtn: 'Export CSV',
      exportJsonBtn: 'Export JSON',
      handledByLabel: 'By',
      balanceInlinePrefix: 'Balance:',
      classroomScopeNotice:
        'Scoped Access Active: you only see and manage members in departments, teams, or branches assigned to you.',
      emptyRoster: 'No members assigned to your groups yet.',
      emptyClassrooms: 'No teams created yet. Add your first team above.',
      emptyChallenges: 'No challenges created yet. Launch a team goal using the form above.',
      emptyRedemptions: 'No redemption requests awaiting review.',
      emptyActivity: 'No point awards or redemptions recorded yet.',
      assistanceHeading: 'Members Needing Support',
      assistanceSubheading: 'Members in your scope with overdue tasks or 0 verified focus minutes in the selected month.',
      colOverdueTasks: 'Overdue Tasks',
      colRecentMinutes: 'Recent Focus (30d)',
      emptyAssistance: 'All members in your scope are on track with no overdue items.',
      pendingTaskApprovalsHeading: 'Tasks Awaiting Approval',
      emptyTaskApprovals: 'No tasks are currently waiting for your approval.',
      scopeBannerPrefix: 'Active Scope:',
    },
    admin: {
      heading: 'Administrator Control Center',
      subheading:
        'Manage workforce analytics, employees & roles, perks catalog inventory, approvals, workspace mode, and audit logs.',
      permissionDeniedTitle: 'Administrator Permissions Required',
      permissionDeniedBody:
        'Sign in as David Levi (Business Admin) or Alex Rivera (Super Admin) to access control center operations.',
      tabAnalytics: 'Org Analytics',
      tabUsers: 'Users & Roles',
      tabStore: 'Corporate Perks Catalog',
      tabRedemptions: 'Redemptions',
      tabSettings: 'Company Profile & Settings',
      tabAudit: 'Audit & Exports',
      tabTimetables: 'Team Schedules',
      tabGeofence: 'Location Policy',
      tabMonitoring: 'Operations Monitoring',
      addUserTitle: 'Provision New User',
      fullNamePlaceholder: 'Full Name',
      emailPlaceholder: 'email@company.io',
      createUserBtn: 'Create User',
      colUser: 'User',
      colRole: 'Role',
      colCoins: 'Coins',
      colStatus: 'Status',
      colControls: 'Controls',
      suspendBtn: 'Suspend',
      activateBtn: 'Activate',
      addRewardTitle: 'Add Store Reward',
      rewardTitlePlaceholder: 'Reward Title',
      rewardDescPlaceholder: 'Short reward description...',
      coinsFieldLabel: 'Coins',
      stockFieldLabel: 'Stock',
      createRewardBtn: 'Publish Reward',
      stockShortLabel: 'Stock',
      addFiveStockBtn: '+5 Stock',
      editBtn: 'Edit',
      saveBtn: 'Save',
      deleteBtn: 'Remove',
      confirmDeleteItem: 'Remove this reward?',
      categoryLabel: 'Category',
      providerLabel: 'Fulfillment Source',
      providerOrgOption: 'Organization Reward (Live)',
      providerPartnerOption: 'External Partner Preview',
      providerDemoOption: 'Demo Preview Product',
      exclusiveToggleLabel: 'Exclusive Company Perk',
      termsPlaceholder: 'Redemption terms & pickup desk instructions...',
      expiresPlaceholder: 'YYYY-MM-DD (optional)',
      hideBtn: 'Hide',
      showBtn: 'Show',
      replaceBtn: 'Replace',
      duplicateBtn: 'Duplicate',
      storeMgr: {
        centerHeading: 'Rewards Store Management Center',
        centerSubheading:
          'Full control over your isolated company catalog — create, edit, upload custom images, set custom point prices, assign departments/audiences, replace unavailable items, and track redemptions.',
        openAddBtn: '+ New Reward',
        closeAddBtn: 'Close Form',
        searchPlaceholder: 'Search catalog by name, category, or terms...',
        statusAll: 'All Statuses',
        statusActive: 'Active Only',
        statusHidden: 'Disabled / Hidden',
        statusOutOfStock: 'Out of Stock',
        audienceLabel: 'Target Audience',
        audienceAll: 'Everyone in Org',
        audienceStudents: 'Team Members Only',
        audienceEmployees: 'Employees Only',
        audienceCustomers: 'Loyalty Customers Only',
        classroomAccessLabel: 'Visible Departments / Teams (leave unchecked for all)',
        classroomAllNote: 'Visible across all departments & teams',
        imageSectionLabel: 'Reward Photo / Asset',
        uploadImageBtn: 'Upload Photo',
        imageUrlPlaceholder: 'Or paste /src/... / https:// image URL',
        presetGalleryLabel: 'Preset Gallery',
        customCategoryPlaceholder: 'Or custom category name...',
        pricePresetsLabel: 'Quick price presets:',
        kpiTotalRewards: 'Catalog Rewards',
        kpiActiveRewards: 'Active Live',
        kpiDisabledOrEmpty: 'Hidden / Empty',
        kpiTotalRedemptions: 'Total Redeemed',
        selectedCountLabel: 'selected',
        selectAllBtn: 'Select All Filtered',
        clearSelectionBtn: 'Clear Selection',
        bulkActivateBtn: 'Activate Selected',
        bulkDeactivateBtn: 'Disable Selected',
        bulkDeleteBtn: 'Delete Selected',
        redeemedCountLabel: 'redeemed',
        replaceModalTitle: 'Replace Catalog Reward',
        replaceModalHint:
          'Deactivates the current reward (preserving past voucher receipts) and publishes your new replacement reward immediately.',
        replacingLabel: 'Replacing:',
        confirmReplaceBtn: 'Publish Replacement Reward',
        changeHistoryHeading: 'Recent Catalog Changes & Redemptions',
        noHistoryNote: 'Catalog edits, replacements, and member redemptions appear here automatically.',
        noMatchingRewards: 'No catalog rewards match your current filters.',
        uploadedPhotoAttached: 'Custom uploaded photo attached',
        invalidImageError: 'Please select a valid image file (PNG, JPG, WEBP).',
        processImageError: 'Unable to process this image file.',
        archivedFilterLabel: 'Archived',
        archivedBadge: 'Archived',
        archiveBtn: 'Archive',
        restoreBtn: 'Restore',
        perUserLimitLabel: 'Per-Member Limit (optional)',
        availableFromLabel: 'Available From Date (optional)',
        stockAlertsHeading: 'Low & Out-of-Stock Alerts',
        popularRewardsHeading: 'Most Popular Rewards',
        lowStockBadge: 'Low Stock',
      },
      emptyRedemptions: 'No member reward redemptions recorded in this organization yet.',
      emptyAudit: 'No audit log entries recorded for this workspace yet.',
      orgNameLabel: 'Organization Name',
      ageTierLabel: 'Age-Adaptive Experience Tier',
      currencyLabel: 'Display & Billing Currency',
      timezoneLabel: 'Organization Timezone',
      tzJerusalem: 'Asia/Jerusalem (GMT+2)',
      tzNewYork: 'America/New_York (EST)',
      tzTbilisi: 'Asia/Tbilisi (GET)',
      tzLondon: 'Europe/London (GMT)',
      pointsPerMinLabel: 'FocusCoins per Completed Minute',
      dailyBonusLabel: 'Daily Goal Bonus Coins',
      welcomeBonusLabel: 'New Member Welcome Coins',
      requireDeductReasonLabel: 'Require written reason on point deduction',
      allowSelfRegLabel: 'Allow member self-registration',
      featuresHeading: 'Organization Feature & Task Controls',
      streaksEnabledLabel: 'Display daily streaks to members',
      requireTaskApprovalLabel: 'Require manager approval for assigned tasks',
      allowGroupTasksLabel: 'Allow group-level tasks across departments & teams',
      interruptionPolicyHeading: 'Smart Focus Interruption Policy',
      policyModeLabel: 'Action on App / Tab Switch',
      modePauseRegister: 'Pause Timer & Register Interruption (Recommended)',
      modePauseOnly: 'Pause Timer Only (Do Not Count Strike)',
      modeRegisterOnly: 'Register Interruption & Exclude Away Time',
      gracePeriodLabel: 'Accidental Exit Grace Period (seconds)',
      maxInterruptionsLabel: 'Max Counted Interruptions / Session (0 = unlimited)',
      autoCloseExceededLabel: 'Automatically end session when max interruptions exceeded',
      saveSettingsBtn: 'Save Organization Settings',
      billingHeading: 'Subscription & Infrastructure Status',
      perMonthShort: '/mo',
      seatsSuffix: 'seats',
      activeDisplayCurrencyLabel: 'Active display currency:',
      auditHeading: 'Immutable Security & Action Audit Trail',
      exportCsv: 'Download Aggregate CSV',
      exportJson: 'Download Aggregate JSON',
      commercialReadinessHeading: 'Cloud & Enterprise Integration Status',
      commercialReadinessSub:
        'Live runtime architecture alongside optional enterprise cloud connectors.',
      readinessStatusActiveLocal: 'Active (Local Server)',
      readinessStatusBrowserOnly: 'Browser Supported',
      readinessStatusNotConfigured: 'Optional Add-on',
      readinessItems: {
        database: 'Persistent Data Store',
        databaseNote: 'Server-side JSON persistence active; upgradeable to managed PostgreSQL for multi-region scale.',
        auth: 'Identity & Institutional SSO',
        authNote: 'Signed HMAC JWT & Scrypt auth active; supports SAML/OAuth IdP binding on enterprise plans.',
        email: 'Transactional Email Delivery',
        emailNote: 'In-app recovery codes active; connects to SMTP or SendGrid in production deployment.',
        push: 'Mobile & OS Push Notifications',
        pushNote: 'In-app notification center active; native FCM/APNs connects with mobile store builds.',
        billing: 'Billing & Automated Invoicing',
        billingNote: 'Seat pricing displayed for planning; card checkout and automated tax invoices connect on activation.',
        backups: 'Scheduled Cloud Snapshots',
        backupsNote: 'On-demand aggregate CSV/JSON exports active; automated cloud snapshots enabled on managed hosting.',
      },
    },
    ageTier: {
      label: 'Experience Mode',
      elementary: 'Minimalist Focus',
      secondary: 'Balanced Workspace',
      university_adult: 'Enterprise Precision',
      elementaryDesc: 'Simplified interface, larger focus controls, clear friendly prompts, reduced chart density.',
      secondaryDesc: 'Balanced workspace with personal goals, interruption metrics, and rewards marketplace.',
      universityAdultDesc: 'Executive-grade precision view with compact analytics, policy insight, and deep work controls.',
      elementaryGuide: 'Pick a focus timer below, keep this screen open, and earn FocusCoins toward your team goals.',
      overrideLabel: 'Personal Experience Preview Override',
      orgDefaultOption: 'Follow Organization Setting',
    },
    personalAnalytics: {
      heading: 'Personal Progress & Consistency',
      subheading: 'Compare against your own prior baseline — private and individual.',
      verifiedFocusTimeLabel: 'Verified Focus Time',
      avgSessionLabel: 'Avg Session Length',
      interruptionsLabel: 'Interruptions',
      awayTimeLabel: 'Away Time Excluded',
      dailyGoalPctLabel: 'Daily Goal Completion',
      weeklyGoalPctLabel: 'Weekly Goal Completion',
      consistencyScoreLabel: 'Personal Consistency Score',
      selfComparisonTitle: 'Self-Comparison vs. Prior Baseline',
      selfComparisonSub: 'Your verified focus minutes this week compared to your own trailing baseline (no public peer ranking).',
      thisWeekLabel: 'This Week',
      priorBaselineLabel: 'Prior Baseline',
      deltaAhead: '+{pct}% ahead of your prior baseline',
      deltaBelow: '{pct}% vs your prior baseline',
      recentRedemptionsTitle: 'Recent Redemption History',
      noRedemptionsYet: 'No rewards redeemed yet.',
      tasksCompletedLabel: 'Tasks Completed',
      tasksPendingLabel: 'Pending Tasks',
      tasksOverdueLabel: 'Overdue Tasks',
      goalsAchievedLabel: 'Goals Achieved',
      coinsEarnedWeekLabel: 'Earned This Week',
      coinsSpentWeekLabel: 'Spent This Week',
      streakDisabledNote: 'Streak tracking is turned off by your organization.',
    },
    orgAnalytics: {
      heading: 'Team & Organization Analytics',
      subheading: 'Anonymized aggregate metrics across verified sessions and benefit redemptions.',
      activeUsers: 'Active Members',
      verifiedHours: 'Verified Focus Hours',
      totalInterruptions: 'Interruptions Logged',
      avgAwayTime: 'Avg Away Duration',
      redemptionsRate: 'Fulfilled / Total Vouchers',
      participationRate: 'Goal Participation',
      categoryBreakdownTitle: 'Redemptions by Category',
      weeklyTrendTitle: 'Team Focus Volume Trend',
      noRedemptionData: 'No redemptions recorded in this scope yet.',
      minutesUnit: 'min',
      hoursUnit: 'hrs',
      secondsUnit: 's',
      redemptionsCountUnit: 'orders',
    },
    loyalty: {
      heading: 'Meridian Loyalty & Rewards Club',
      subheading:
        'Digital customer membership card, tier perks, roastery offers, and check-in bonus coins.',
      clubBrandTitle: 'Meridian Loyalty Club',
      cardLabel: 'Digital Member Card',
      tierLabel: 'Current Tier',
      lifetimePrefix: 'Lifetime:',
      targetPrefix: 'Target:',
      checkinBtn: 'Record Roastery Check-In (+20 Coins)',
      checkinNote: 'Earn loyalty coins on every café or partner check-in.',
      nextTierHint: 'Earn lifetime coins to climb from Silver -> Gold (500) -> Platinum (1200).',
      offersHeading: 'Exclusive Member & Employee Offers',
      openFullStore: 'Open Full Store',
      tierBenefitsTitle: 'Membership Tier Perks',
      myRedemptionsHeading: 'My Redemption History & Vouchers',
      myRedemptionsEmpty: 'No vouchers redeemed yet. Redeem an offer above or visit the Rewards Store.',
      businessAnalyticsHeading: 'Isolated Business Engagement Metrics',
      silverPerks: '1x visit coins + seasonal drinks access',
      goldPerks: '1.5x weekend roastery bonus + priority lounge pickup',
      platinumPerks: 'Hardware eligibility + VIP event & hardware allocation',
      emptyOffers: 'No active offers available in this loyalty club yet.',
    },
    superAdmin: {
      heading: 'Global Platform Super Admin',
      subheading:
        'Multi-tenant governance overseeing all isolated FOCUS Rewards corporate organizations.',
      governanceTagline: 'FOCUS Global Platform Governance',
      permissionTitle: 'Platform Super Admin Required',
      permissionBody:
        'Select Alex Rivera (Super Admin) from the Role Switcher to manage global multi-tenant organizations.',
      totalOrgs: 'Active Organizations',
      totalUsers: 'Total Provisioned Accounts',
      pendingOrders: 'Open Redemptions',
      mrrLabel: 'Monthly Subscription Estimate',
      switchContextLabel: 'Inspect Organization Tenant',
      openOrgAdmin: 'Open Tenant Control Center',
      globalAuditHeading: 'Global Cross-Tenant Audit Stream',
      perMonthShort: '/mo',
      domainSchool: 'Division',
      domainWork: 'Work',
      emptyOrgs: 'No organizations are provisioned on the platform yet.',
      emptyAudit: 'No audit events recorded across tenants yet.',
      openSubscriptionsBtn: 'Open Subscription Management',
    },
    profile: {
      appearanceHeading: 'Appearance & International Settings',
      displayCurrencyLabel: 'Display Currency',
      currencies: {
        USD: 'USD — US Dollar',
        ILS: 'ILS — Israeli New Shekel',
        EUR: 'EUR — Euro',
        GBP: 'GBP — British Pound',
        GEL: 'GEL — Georgian Lari',
      },
      coinsUnit: 'coins',
      minuteShort: 'm',
    },
    landingExtra: {
      heroStatusFocusBlock: '25:00 · Self-Only Focus Block',
      badgeNoSurveillance: 'Zero Surveillance',
      badgeRecognition: 'FocusCoins · Internal Non-Monetary Recognition',
      perMonthIllustrative: '/ mo',
      perSeatIllustrative: '/ active seat / mo',
      schoolPriceDetail: 'Growth tier + per active employee · Annual corporate billing available',
      workPriceDetail: 'Base fee + per active employee seat · Team & loyalty program ready',
      perMonthShort: '/ mo',
      capabilityHeader: 'Capability',
    },
    workModule: {
      overviewSubtitle: 'Private workspace overview and team coordination metrics.',
      teamsHeading: 'Teams & Departments',
      teamsSubheading: 'Aggregate focus participation across isolated company units.',
      wellbeingHeading: 'Workday Wellbeing & Recovery',
      wellbeingSubheading: 'Healthy break cadence and balanced deep-work rhythm without surveillance.',
      insightsHeading: 'Organization Insights & Metrics',
      insightsSubheading: 'Aggregate participation trends, healthy break rates, and active challenges.',
    },
    notices: {
      signedInAs: 'Signed in as',
      welcomeToFocus: 'Welcome to FOCUS Rewards,',
      switchedTo: 'Switched to',
      preferencesUpdated: 'Preferences updated.',
      sessionStarted: 'Focus session started. Only one active session is allowed at a time.',
      sessionPaused: 'Session paused. Paused duration does not count toward focus time.',
      sessionResumed: 'Focus session resumed.',
      breakLogged: 'Healthy break logged.',
      sessionCompletedZero: 'Session completed! Complete at least 1 minute to earn FocusCoins.',
      sessionCompletedCoins: 'Session completed! Earned +{coins} FocusCoins ({minutes} min).',
      sessionClosed: 'Session closed early with zero penalty.',
      redeemedCode: 'Redeemed {title}. Voucher code: {code}',
      loyaltyCheckinSuccess: '+20 Loyalty FocusCoins added! Thank you for visiting.',
      awardedCoins: 'Awarded +{amount} FocusCoins.',
      deductedCoins: 'Deducted {amount} FocusCoins.',
      createdUnit: 'Created "{name}".',
      publishedChallenge: 'Published challenge "{title}".',
      addedReward: 'Added "{title}" to the Rewards Store.',
      updatedReward: 'Reward item updated.',
      replacedReward: 'Published replacement reward "{title}".',
      bulkUpdatedRewards: 'Updated {count} catalog rewards.',
      removedReward: 'Reward removed from catalog.',
      redemptionUpdated: 'Redemption marked as {status}.',
      createdUser: 'Created account for {name}.',
      updatedUser: 'User account updated.',
      updatedOrg: 'Organization settings saved.',
      exportedReport: 'Exported aggregate report ({filename}).',
      createdTask: 'Task "{title}" created.',
      updatedTask: 'Task progress updated.',
      approvedTask: 'Task approved and coins credited.',
      returnedTask: 'Task returned for updates.',
      deletedTask: 'Task removed.',
      createdGoal: 'Goal "{title}" created.',
      updatedGoal: 'Goal updated.',
      deletedGoal: 'Goal removed.',
    },
    tasksGoals: {
      heading: 'Tasks & Goals Workspace',
      subheading: 'Manage personal and group tasks, connect deep focus blocks, and track measurable goals.',
      tabTasks: 'Tasks',
      tabGoals: 'Goals',
      filterAll: 'All',
      filterMine: 'Assigned / Personal',
      filterGroup: 'Group Tasks',
      filterOverdue: 'Overdue',
      filterPendingApproval: 'Pending Approval',
      filterCompleted: 'Completed',
      newTaskBtn: '+ New Task',
      newGoalBtn: '+ New Goal',
      taskTitleLabel: 'Task Title',
      taskTitlePlaceholder: 'e.g., Complete Q3 Product Roadmap Review',
      taskDescLabel: 'Details / Instructions',
      taskDescPlaceholder: 'Short deliverables or checklist notes...',
      scopeLabel: 'Task Scope',
      scopeIndividual: 'Individual Task',
      scopeGroup: 'Group / Team Task',
      priorityLabel: 'Priority',
      priorityLow: 'Low',
      priorityMedium: 'Medium',
      priorityHigh: 'High',
      priorityUrgent: 'Urgent',
      dueAtLabel: 'Due Date',
      coinRewardLabel: 'Completion Reward (Coins)',
      assigneeLabel: 'Assign To Member',
      structureLabel: 'Department / Team',
      linkGoalLabel: 'Connect to Goal',
      noGoalOption: 'No linked goal',
      requireApprovalToggle: 'Require approval before awarding coins',
      createTaskSubmit: 'Create Task',
      goalTitleLabel: 'Goal Title',
      goalTitlePlaceholder: 'e.g., Complete 420 verified focus minutes',
      goalScopePersonal: 'Personal Goal',
      goalScopeGroup: 'Group Goal',
      goalScopeOrg: 'Organization Goal',
      goalTargetLabel: 'Target Value',
      goalUnitLabel: 'Target Unit',
      unitMinutes: 'Focus Minutes',
      unitTasks: 'Completed Tasks',
      unitSessions: 'Focus Sessions',
      createGoalSubmit: 'Create Goal',
      overdueBadge: 'Overdue',
      focusOnTaskBtn: 'Focus on Task',
      submitCompleteBtn: 'Submit for Approval',
      markDoneBtn: 'Mark Completed',
      approveBtn: 'Approve',
      returnBtn: 'Return',
      deleteBtn: 'Delete',
      linkedMinutesLabel: 'Linked Focus',
      emptyTasks: 'No tasks match this filter yet.',
      emptyGoals: 'No active goals created yet.',
      groupTasksDisabledNote: 'Group tasks are disabled by your organization administrator.',
    },
    analyticsCenter: {
      heading: 'Organization Analytics & Insights',
      subheading: 'Real verified metrics calculated across sessions, tasks, goals, breaks, and rewards.',
      scopedNotice: 'Scoped Analytics Active: numbers strictly reflect your authorized branches, departments, or teams.',
      presetToday: 'Today',
      presetWeek: '7 Days',
      presetMonth: '30 Days',
      presetQuarter: 'Quarter',
      presetYear: 'Year',
      presetCustom: 'Custom Range',
      fromDateLabel: 'From',
      toDateLabel: 'To',
      allUnitsOption: 'All Units / Groups',
      allMembersOption: 'All Members',
      emptyDataTitle: 'No activity recorded in this filter range',
      emptyDataBody: 'Adjust the date range or unit filter to inspect historical activity.',
      kpiDau: 'Daily Active (DAU)',
      kpiWau: 'Weekly Active (WAU)',
      kpiMau: 'Monthly Active (MAU)',
      kpiActiveMembers: 'Active in Period',
      kpiInactiveMembers: 'Inactive in Period',
      kpiTotalMinutes: 'Total Focus Time',
      kpiCompletedSessions: 'Completed Sessions',
      kpiInterruptedSessions: 'Interrupted / Ended',
      kpiAvgSession: 'Avg Session Length',
      kpiTasksCreated: 'Tasks Created',
      kpiTasksCompleted: 'Tasks Completed',
      kpiCompletionRate: 'Task Completion Rate',
      kpiOverdueTasks: 'Overdue Tasks',
      kpiGoalsAchieved: 'Goals Achieved',
      kpiCoinsFlow: 'Coins Earned / Spent',
      kpiRedemptions: 'Redemptions (Fulfilled/All)',
      kpiBreakCompliance: 'Break Balance Ratio',
      chartFocusOverTime: 'Focus Minutes Over Time',
      chartActiveUsers: 'Active Members Over Time',
      chartTasksCreatedCompleted: 'Tasks Created vs. Completed',
      chartTaskStatus: 'Task Status Distribution',
      chartFocusByGroup: 'Focus Minutes by Group / Unit',
      chartCompletionByGroup: 'Task Completion Rate by Group',
      chartCoinsFlow: 'FocusCoins Earned vs. Spent',
      chartPopularRewards: 'Top Redeemed Rewards',
      chartRedemptionStatus: 'Redemption Lifecycle Status',
      chartDurationDistribution: 'Focus Session Duration Distribution',
      chartBreakActivity: 'Break Activity Over Time',
      chartWeekdayHeatmap: 'Weekday Focus Activity',
      weekdayShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      insightsHeading: 'Deterministic Data Insights',
      noInsightsNote: 'No notable anomalies or milestones triggered in this date range.',
      insightTitles: {
        overdue_tasks_rise: 'Overdue tasks increased',
        group_focus_growth: 'Verified focus volume grew',
        popular_reward: 'Top requested reward',
        high_completion_group: 'Highest task completion group',
        low_engagement_members: 'Members with zero activity in period',
        interruption_spike: 'Focus interruption rate elevated',
        break_balance: 'Healthy break cadence observed',
      },
      insightBodies: {
        overdue_tasks_rise: '{current} overdue tasks in range (up from {previous} prior period).',
        group_focus_growth: '+{growthPct}% focus growth ({currentMinutes}m vs. {previousMinutes}m prior period).',
        popular_reward: '"{title}" leads with {count} redemptions ({coinsSpent} FocusCoins).',
        high_completion_group: '{groupName} achieved {ratePct}% completion ({completed} tasks finished).',
        low_engagement_members: '{count} of {total} members had zero recorded sessions or task updates.',
        interruption_spike: '{interruptions} interruptions logged across {sessions} focus sessions.',
        break_balance: '{breakCount} restorative breaks completed ({ratioPct}% break-to-session ratio).',
      },
      refreshBtn: 'Refresh',
    },
    subscriptions: {
      heading: 'Subscription Management',
      subheading:
        'Full commercial lifecycle control, access enforcement, billing history, and SaaS revenue analytics across all client businesses.',
      ownerTagline: 'Main Company Owner · Commercial SaaS Control',
      permissionTitle: 'Main Company Owner Access Only',
      permissionBody:
        'Only the Main Company Owner account (Super Admin) can view analytics or manage business subscriptions.',
      createBtn: '+ New Subscription',
      checkExpirationsBtn: 'Run Expiration & Notice Check',
      checkCompletedNotice: 'Expiration rules, scheduled cancellations, and 30/14/7-day renewal notices evaluated.',
      periodMonthly: 'Monthly',
      periodQuarterly: 'Quarterly',
      periodYearly: 'Yearly',
      searchPlaceholder: 'Search business, administrator, email, phone, or plan...',
      filterAll: 'All',
      filterActive: 'Active',
      filterSuspended: 'Suspended',
      filterExpired: 'Expired',
      filterCancelled: 'Cancelled',
      filterPendingPayment: 'Pending Payment',
      filterEndingSoon: 'Ending Soon (≤30d)',
      kpiActiveBusinesses: 'Active Businesses',
      kpiSuspended: 'Suspended',
      kpiExpired: 'Expired',
      kpiEndingSoon: 'Ending Soon',
      kpiNewSubs: 'New Subscriptions',
      kpiRenewalRate: 'Renewal Rate',
      kpiCancellationRate: 'Cancellation Rate',
      kpiMrr: 'MRR (Recurring)',
      kpiArr: 'ARR (Annualized)',
      kpiMonthlyRevenue: 'Monthly Collected',
      kpiAnnualRevenue: 'Annual Collected',
      kpiOutstandingPayments: 'Outstanding Dues',
      chartCustomerGrowth: 'Customer Growth Over Time',
      chartRevenueOverTime: 'Collected Revenue & MRR',
      chartStatusBreakdown: 'Subscriptions by Status',
      chartActiveBusinesses: 'Active Businesses',
      chartNewSubs: 'New Subscriptions',
      chartCollectedRevenue: 'Collected Revenue',
      chartMrr: 'Active MRR',
      chartEmpty: 'No subscription records available yet.',
      colBusiness: 'Company',
      colAdmin: 'Admin & Contact',
      colPlan: 'Plan & Billing',
      colPrice: 'Price / Balance',
      colUsers: 'Users / Seats',
      colDates: 'Contract Window',
      colStatus: 'Status',
      colActions: 'Actions',
      manageBtn: 'Manage',
      renewBtn: 'Renew',
      daysLeftSuffix: 'd remaining',
      expiredDaysAgo: 'Expired',
      autoRenewOn: 'Auto-renew on',
      autoRenewOff: 'Manual renewal',
      manualRenewalFlag: 'Manual sign-off required',
      blockedBadge: 'Access Blocked',
      unpaidBadge: 'Payment Due',
      onlineWord: 'online',
      pendingWord: 'pending',
      remainingWord: 'left',
      overLimitTag: 'Over Limit',
      approachingTag: 'Near Limit',
      emptyList: 'No business subscriptions match this filter.',
      tabControls: 'Controls & Plan',
      tabPayments: 'Payment History',
      tabContracts: 'Contract History',
      tabHistory: 'Activity History',
      controlActionsHeading: 'Immediate Lifecycle & Access Controls',
      activateBtn: 'Activate Subscription',
      suspendBtn: 'Suspend Business',
      blockAccessBtn: 'Block Access',
      unblockAccessBtn: 'Unblock Access',
      cancelBtn: 'Cancel Subscription',
      scheduleCancelBtn: 'Schedule Cancellation',
      endContractBtn: 'End Contract Now',
      enableAutoRenewBtn: 'Enable Auto-Renewal',
      disableAutoRenewBtn: 'Disable Auto-Renewal',
      reactivateBtn: 'Reactivate Business',
      recordPaymentBtn: 'Confirm Payment',
      markUnpaidBtn: 'Mark Unpaid / Due',
      grantGraceBtn: 'Grant Grace Period',
      extendContractBtn: 'Extend Contract',
      updatePlanHeading: 'Modify Plan, Pricing & Seats',
      savePlanBtn: 'Apply Plan Changes',
      lifecycleSettingsHeading: 'Billing & Expiration Rules',
      blockWhenUnpaidLabel: 'Automatically block business access when payment is overdue/pending',
      manualRenewalLabel: 'Require manual renewal review before extending expired contracts',
      expirationNoticesLabel: 'Send automatic 30-, 14-, and 7-day expiration notifications',
      gracePeriodDaysLabel: 'Default Grace Period (days)',
      saveSettingsBtn: 'Save Rules',
      scheduleCancelDateLabel: 'Future Cancellation Date',
      graceDaysInputLabel: 'Grace Period Days',
      extendDaysInputLabel: 'Extension Days',
      dangerZoneHeading: 'Data Protection & Permanent Deletion',
      dangerZoneNote:
        'Ending or cancelling a subscription always preserves all users, coin balances, sessions, tasks, store items, and audit records. Permanent deletion irreversibly erases the organization.',
      permanentDeleteBtn: 'Permanently Delete Business',
      createModalTitle: 'Create Company Subscription',
      createModalSubtitle:
        'Provision a new isolated organization, administrator account, billing schedule, and initial contract.',
      orgNameLabel: 'Company Name',
      domainLabel: 'Environment',
      domainSchoolOpt: 'FOCUS Enterprise (Multi-Branch)',
      domainWorkOpt: 'FOCUS Business (Company / Loyalty)',
      adminNameLabel: 'Business Administrator Name',
      adminEmailLabel: 'Administrator Email',
      adminPasswordLabel: 'Initial Password',
      contactPhoneLabel: 'Contact Phone',
      planNameLabel: 'Subscription Plan Name',
      planTierLabel: 'Plan Tier',
      billingCycleLabel: 'Billing Cycle',
      cycleMonthly: 'Monthly',
      cycleQuarterly: 'Quarterly',
      cycleAnnual: 'Annual',
      monthlyPriceLabel: 'Monthly Price (USD)',
      seatLimitLabel: 'User Seat Limit',
      startDateLabel: 'Contract Start Date',
      endDateLabel: 'Contract End Date',
      initialStatusLabel: 'Initial Status',
      paymentStatusLabel: 'Payment Status',
      notesLabel: 'Internal Contract Notes',
      createSubmitBtn: 'Provision Subscription',
      renewModalTitle: 'Renew Subscription & Restore Access',
      renewModalSubtitle:
        'Update contract dates, pricing, and payment confirmation while preserving 100% of existing accounts, balances, tasks, store items, and analytics.',
      paymentConfirmedLabel: 'Payment confirmed for this renewal cycle',
      paymentMethodLabel: 'Payment Method',
      methodCard: 'Corporate Card',
      methodWire: 'Wire Transfer',
      methodInvoice: 'Invoice (Net-30)',
      methodManual: 'Manual Confirmation',
      termsSummaryLabel: 'Contract Terms Summary',
      renewalNoteLabel: 'Renewal Audit Reason / Note',
      renewSubmitBtn: 'Confirm Renewal & Preserve Data',
      confirmModalTitle: 'Confirm Subscription Action',
      confirmReasonLabel: 'Written Reason (required for audit log)',
      confirmReasonPlaceholder: 'Explain why this action is being taken...',
      confirmSubmitBtn: 'Confirm & Apply',
      deleteModalTitle: 'Permanently Delete Business',
      deleteModalWarning:
        'This permanently deletes all users, balances, sessions, rewards store items, and operational records for this organization. History logs retain the deletion event.',
      deleteTypeNameLabel: 'Type exact business name to confirm:',
      deleteReasonLabel: 'Written reason for permanent deletion',
      deleteConfirmBtn: 'Delete Permanently',
      cancelModalBtn: 'Cancel',
      closeBtn: 'Close',
      noPayments: 'No payments recorded for this organization yet.',
      noContracts: 'No historical contracts recorded yet.',
      noHistory: 'No subscription activity entries yet.',
      invoiceCol: 'Invoice',
      amountCol: 'Amount',
      methodCol: 'Method',
      paymentDateCol: 'Date',
      contractVersionPrefix: 'Contract v',
      contractTermsCol: 'Terms',
      seatsLabel: 'Seats',
      previousLabel: 'Previous',
      newLabel: 'New',
      blockedScreenTitle: 'Organization Access Restricted',
      blockedScreenSubtitle:
        'Access for your company workspace is currently unavailable due to its subscription status.',
      blockedScreenHelp:
        'Please ask your organization administrator to contact the FOCUS Rewards platform owner to renew or reactivate the subscription. All existing accounts, coin balances, and records remain safely preserved.',
      blockedSignOutBtn: 'Sign Out / Switch Account',
      tenantCardHeading: 'Organization Subscription Status',
      tenantCardManagedNote: 'Managed centrally by the FOCUS Rewards Main Company Owner.',
      tenantCardPlanLabel: 'Active Plan',
      tenantCardStatusLabel: 'Subscription Status',
      tenantCardSeatsLabel: 'Licensed Seats',
    },
    schoolControl: {
      days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      slotTypes: {
        lesson: 'Lesson',
        break: 'Break',
        free_period: 'Free Period',
        special_activity: 'Special Activity',
      },
      gpsStatus: {
        inside: 'Verified Inside Campus',
        outside: 'Outside Approved Area',
        permission_denied: 'Permission Denied',
        unavailable: 'GPS Unavailable',
        verified_inside: 'Verified Inside',
        paused_unverified: 'Paused (Re-verifying GPS)',
        disconnected_left_radius: 'Disconnected (Left Radius)',
        disconnected_permission: 'Disconnected (Auth/Permission)',
        not_required: 'Not Required',
      },
      attendance: {
        present: 'Present',
        absent: 'Absent',
        excused: 'Excused',
        unverified: 'Awaiting Check',
      },
      overrideModes: {
        replace_day: 'Replace Entire Day',
        cancel_lessons: 'Cancel All Lessons',
        add_special_lesson: 'Add Special Activity',
      },
      timetablesHeading: 'Class & Timetable Management',
      timetablesSubheading:
        'Configure individual Sunday–Saturday schedules, breaks, temporary date changes, copy templates, and assign students to classes.',
      selectClassLabel: 'Active Class',
      newClassBtn: 'New Class & Timetable',
      newClassModalTitle: 'Create Classroom & Timetable',
      newClassNameLabel: 'Classroom Display Name',
      newClassGradeLabel: 'Grade (e.g. Grade 7)',
      newClassSectionLabel: 'Class / Section (e.g. Class 1)',
      createClassSubmitBtn: 'Create Class',
      timetableNameLabel: 'Timetable Name',
      academicTermLabel: 'Term / Year',
      timetableActiveToggle: 'Timetable Active',
      saveTimetableBtn: 'Save & Sync Timetable',
      copyTimetableBtn: 'Copy Timetable',
      copyModalTitle: 'Copy Timetable to Another Class',
      copyTargetExistingLabel: 'Destination Class',
      copyCreateNewOption: 'Create a new destination class',
      copyIncludeOverridesLabel: 'Include date overrides',
      confirmCopyBtn: 'Copy & Activate',
      periodsCountSuffix: 'periods',
      addPeriodBtn: 'Add Period',
      periodSubjectPlaceholder: 'Subject or Break Name',
      periodRoomPlaceholder: 'Room',
      periodTeacherPlaceholder: 'Teacher Name',
      periodStartLabel: 'Start',
      periodEndLabel: 'End',
      periodTypeLabel: 'Type',
      pointsEligibleLabel: 'Earns Points',
      noPeriodsDay: 'No periods scheduled for this day.',
      removeBtn: 'Remove',
      overridesHeading: 'Temporary Date Overrides',
      overridesSubheading: 'Override schedules or cancel classes for exams, field trips, or holidays.',
      overrideDateLabel: 'Date (YYYY-MM-DD)',
      overrideModeLabel: 'Override Mode',
      overrideNotePlaceholder: 'Reason (e.g. Science Fair)',
      addOverrideBtn: 'Add Date Override',
      noOverridesText: 'No temporary date changes configured.',
      studentAssignHeading: 'Student Class Enrollment',
      studentAssignSubheading:
        'Assign students to classes so their study timer automatically enforces the matching timetable.',
      colStudent: 'Student',
      colAssignedClass: 'Assigned Class',
      colConsentStatus: 'Location Consent',
      assignClassBtn: 'Assign',
      unassignedClass: 'Unassigned',
      consentConfirmedBadge: 'Consent Confirmed',
      consentPendingBadge: 'Pending Consent',
      geofenceHeading: 'Campus GPS Geofencing & Verification Rules',
      geofenceSubheading:
        'Define exact school coordinates and approved radius. Points are strictly blocked outside campus or during breaks.',
      geofenceEnabledLabel: 'Enforce GPS campus boundary during student focus sessions',
      enforceScheduleLabel: 'Enforce class timetable schedule (block breaks & off-hours)',
      requireTeacherAuthLabel: 'Require teacher live lesson start & attendance verification',
      parentalConsentReqLabel: 'Require student / parental GPS consent acknowledgment',
      campusNameLabel: 'Campus Name',
      latitudeLabel: 'Campus Latitude',
      longitudeLabel: 'Campus Longitude',
      useBrowserLocationBtn: 'Use Current Browser Location',
      radiusMetersLabel: 'Approved GPS Radius',
      radiusPresetsLabel: 'Quick Radius Presets',
      customRadiusLabel: 'Custom Radius (15–5,000 m)',
      accuracyBufferLabel: 'GPS Accuracy Buffer (m)',
      staleTimeoutLabel: 'GPS Recheck Timeout (sec)',
      retentionHoursLabel: 'Location Snapshot Retention (hrs)',
      consentNoticeLabel: 'Privacy & Consent Notice Text',
      saveGeofenceBtn: 'Save GPS Policy',
      mapClickHint: 'Click inside the campus radar plot to adjust the boundary center point or preview student positions.',
      campusPinLabel: 'Campus Center',
      approvedZoneLabel: 'Approved Radius',
      metersUnit: 'm',
      minutesUnit: 'min',
      hoursUnit: 'hrs',
      secondsUnit: 's',
      gpsSettingsSectionTitle: 'GPS Location & Attendance Settings',
      gpsSettingsSectionSubtitle:
        'Configure the school location on Google Maps, adjust the approved GPS boundary radius, and enforce attendance verification rules.',
      gpsStatusEnabled: 'GPS Verification Enabled',
      gpsStatusDisabled: 'GPS Verification Disabled',
      schoolAddressLabel: 'School Address',
      addressSearchPlaceholder: 'Search school name, street address, or city...',
      addressSuggestionsLabel: 'Address suggestions',
      noAddressMatches: 'No matching addresses found.',
      addressSearchFailed: 'Unable to load address suggestions right now.',
      zoomInBtn: 'Zoom in',
      zoomOutBtn: 'Zoom out',
      fitBoundaryBtn: 'Fit zone',
      markerDragHint:
        'Search an address, click on the map, or drag the school marker and boundary circle to reposition.',
      radiusSliderLabel: 'Boundary Radius Slider (50–1,000 m)',
      advancedSettingsToggle: 'Advanced GPS Tolerance, Retention & Privacy Notice',
      gpsSettingsAuditHeading: 'GPS Settings Audit Log',
      noGpsAuditChanges: 'No GPS boundary edits recorded yet.',
      colAdmin: 'Administrator',
      colSettingsChange: 'Previous & New Settings',
      mapsFallbackTitle: 'Interactive Campus Boundary Map Active',
      mapsMissingKeyNotice:
        'Embedded Google Maps requires VITE_GOOGLE_MAPS_API_KEY (Maps JavaScript API & Places API New enabled with billing). Use coordinates, browser GPS, or click the interactive boundary grid below.',
      mapsAuthErrorNotice:
        'Google Maps failed authentication. Verify billing, Maps JavaScript API, Places API (New), and referrer restrictions. Interactive boundary editing remains available below.',
      lastUpdatedMetaLabel: 'Last updated',
      immediateSyncHint: 'Changes apply immediately to active student focus sessions and attendance checks.',
      gpsSettingsShortBadge: 'GPS Settings',
      gpsQuickCardTitle: 'School GPS Location & Attendance Settings',
      gpsQuickCardManageBtn: 'Manage GPS Settings',
      orgProfileGpsBtn: 'Open GPS Settings',
      campusLocationLabel: 'School Location & Address',
      verificationStatusLabel: 'GPS Verification',
      boundaryRadiusLabel: 'Approved Radius',
      schoolOrgProfileHeading: 'School Organization Profile',
      schoolOrgProfileSubheading:
        'Manage your school organization profile, active subscription summary, and GPS Location & Attendance Settings.',
      inlineEditGpsBtn: 'Edit GPS & Map Here',
      hideInlineGpsBtn: 'Collapse Map',
      gpsSavedSuccess: 'GPS Location & Attendance Settings saved for this school.',
      adminQuickBannerSignedInAs: 'Signed in as School Administrator',
      adminQuickBannerOpenDashboard: 'Open School Admin Dashboard',
      adminQuickBannerOpenGps: 'Open GPS Settings',
      monitoringHeading: 'Live Campus Study & GPS Monitoring',
      monitoringSubheading:
        'Track active verified sessions, out-of-radius auto-disconnections, attendance checks, and unauthorized attempts.',
      periodDaily: 'Daily View',
      periodWeekly: 'Weekly View',
      allClassesOption: 'All Classes',
      refreshBtn: 'Refresh Live Data',
      kpiActiveSessions: 'Active Sessions',
      kpiVerifiedInside: 'Verified Inside Campus',
      kpiLeftRadius: 'Left Radius Events',
      kpiAutoDisconnected: 'Auto-Disconnected',
      kpiUnauthorizedAttempts: 'Blocked Attempts',
      kpiGpsFailures: 'GPS Unavailable / Denied',
      kpiAttendanceVerified: 'Attendance Verified',
      kpiVerifiedMinutes: 'Verified Study Time',
      liveCampusMapTitle: 'Campus Geofence Status Map',
      liveCampusMapSubtitle: 'Relative meter offsets from school center (temporary privacy-minimized view)',
      classBreakdownTitle: 'Study Minutes by Class',
      classBreakdownSubtitle: 'Verified minutes earned vs. blocked attempts',
      activeSessionsTitle: 'Active Verified Study Sessions',
      noActiveSessionsText: 'No active student study sessions right now.',
      attendanceRecordsTitle: 'Teacher Lesson Authorizations & Attendance',
      noAttendanceRecordsText: 'No live lesson attendance records yet.',
      gpsLogsTitle: 'GPS & Unauthorized Attempt Audit Log',
      noGpsLogsText: 'No GPS or schedule events recorded in this period.',
      colTime: 'Time',
      colLesson: 'Lesson',
      colGpsState: 'GPS State',
      colDistance: 'Distance',
      colDuration: 'Duration',
      colTeacher: 'Teacher',
      colPresentCount: 'Present',
      colEvent: 'Event',
      colDetails: 'Details',
      colDisconnectedCount: 'Disconnected',
      colUnauthorizedCount: 'Blocked',
      teacherLiveHeading: 'Live Lesson Authorization & Attendance',
      teacherLiveSubheading:
        'Start lessons to authorize student earning, verify attendance, or stop active sessions immediately.',
      selectLessonClassLabel: 'Select Classroom',
      scheduledPeriodLabel: 'Scheduled Period',
      customSubjectLabel: 'Lesson Subject Override',
      startAuthorizeLessonBtn: 'Start & Authorize Lesson',
      liveNowBadge: 'Live & Authorized',
      saveAttendanceBtn: 'Save Attendance',
      endLessonBtn: 'End Lesson',
      cancelLessonBtn: 'Cancel Lesson',
      cancelReasonPlaceholder: 'Optional reason for ending/cancelling',
      suspiciousReportTitle: 'Flag Suspicious Activity',
      suspiciousStudentOptional: 'Student (optional)',
      allStudentsOption: 'Entire Class / General',
      suspiciousReasonPlaceholder: 'Describe suspicious behavior or location anomaly...',
      submitSuspiciousBtn: 'Submit Report',
      noClassStudentsText: 'No active students enrolled in this class yet.',
      studentScheduleTitle: 'Your Class Schedule & Eligibility',
      schoolClockLabel: 'School Time',
      todayTimetableLabel: "Today's Periods",
      noClassesToday: 'No classes scheduled today.',
      currentSlotLabel: 'Current Period',
      noCurrentSlotText: 'Outside scheduled class hours — FocusCoins cannot be earned now.',
      breakNoPointsBanner: 'Break / Free Period active — focus points are paused until the next lesson.',
      teacherAuthWaitingBanner: 'Waiting for your teacher to start and verify this live lesson.',
      attendanceBlockedBanner: 'Attendance check required or marked absent/excused by your teacher.',
      verifiedLessonReadyBanner: 'Eligible to study and earn FocusCoins inside campus boundaries.',
      gpsCardTitle: 'School GPS Boundary Verification',
      verifyGpsBtn: 'Verify School GPS',
      verifyingGpsBtn: 'Checking Location...',
      consentCheckboxPrefix: 'I confirm location consent:',
      distanceFromCampusLabel: 'Distance from Campus',
      approvedRadiusLabel: 'Approved Radius',
      gpsAccuracyLabel: 'GPS Accuracy',
      lastCheckedLabel: 'Last Verified',
      notCheckedYet: 'Not verified yet',
      gpsDisconnectedAlertTitle: 'Study Session Automatically Disconnected',
      gpsDisconnectedExitMsg:
        'You moved outside the approved school GPS boundary. The session stopped immediately with 0 pending points. Return inside campus and re-verify GPS to start a new session.',
      gpsDisconnectedPermissionMsg:
        'Location permission was denied or revoked. Enable browser location access inside campus and verify GPS again.',
      gpsDisconnectedUnavailableMsg:
        'GPS signal became unavailable during your session. Re-enable location services inside school to start a new session.',
      gpsDisconnectedSuspiciousMsg:
        'An inconsistent GPS jump was detected and blocked. Re-verify inside campus before starting a new session.',
      gpsDisconnectedTeacherMsg: 'Your teacher ended or updated the live lesson session.',
      gpsDisconnectedTimetableMsg: 'The scheduled lesson period ended, so focus earning stopped automatically.',
      reverifyToContinueHint: 'Verify GPS inside school to unlock a new verified focus session.',
    },
    roles: {
      'school:student': 'Team Member',
      'school:teacher': 'Team Manager',
      'school:branch_admin': 'Branch Admin',
      'school:admin': 'Organization Admin',
      'work:employee': 'Employee',
      'work:customer': 'Loyalty Customer',
      'work:manager': 'Team Manager',
      'work:branch_admin': 'Branch Admin',
      'work:owner': 'Business Owner',
      'work:admin': 'Business Admin',
      'platform:platform_admin': 'Super Admin',
    },
  },
  he: {
    nav: {
      store: 'מרכז הטבות העובדים',
      teacher: 'תפעול צוותים',
      groupPortal: 'פורטל קבוצתי',
      loyalty: 'מועדון לקוחות',
      admin: 'מרכז ניהול',
      superAdmin: 'מנהל על',
      subscriptions: 'ניהול מנויים',
      darkMode: 'מצב כהה',
      lightMode: 'מצב בהיר',
      notifications: 'התראות',
      markAllRead: 'סימון הכל כנקרא',
      noNotifications: 'הכל מעודכן — אין התראות חדשות.',
      installApp: 'התקנת אפליקציה',
      installedApp: 'מותקן כאפליקציה',
      signOut: 'התנתקות',
      primaryNavAria: 'ניווט ראשי',
      mobileNavAria: 'ניווט לנייד',
    },
    pwa: {
      offlineTitle: 'מצב לא מקוון פעיל',
      offlineSubtitle: 'ממשק האפליקציה שמור במטמון — הסנכרון יחודש אוטומטית עם חזרת הרשת.',
      installCta: 'התקנת FOCUS Rewards כאפליקציה',
      iosModalTitle: 'התקנת FOCUS באייפון / אייפד',
      iosStep1: '1. הקישו על כפתור השיתוף בסרגל התחתון של Safari.',
      iosStep2: '2. יש לגלול מטה ולבחור "הוסף למסך הבית".',
      iosStep3: '3. אשרו "הוסף" להפעלת האפליקציה במסך מלא בכל עת.',
      gotIt: 'הבנתי',
      notificationsTitle: 'התראות מיקוד ותגמולים',
      notificationsEnable: 'הפעלת התראות דפדפן',
      notificationsEnabled: 'התראות מופעלות במכשיר',
      notificationsBlocked: 'התראות חסומות בהגדרות הדפדפן',
      nativeRoadmapTitle: 'אריזה לחנויות האפליקציות',
      nativeRoadmapBody:
        'זמינה כעת להתקנה מלאה כאפליקציית רשת מתקדמת במסך מלא, ומוכנה לחיבור חבילות מובייל בעתיד.',
    },
    auth: {
      modalTitle: 'פורטל הגישה של FOCUS Rewards',
      closeAria: 'סגירת חלונית',
      signInTab: 'כניסה',
      registerTab: 'הרשמה',
      forgotTab: 'שחזור סיסמה',
      rolesTab: 'תצוגת פיתוח',
      setupTab: 'התקנה ראשונית',
      inviteTab: 'הפעלת הזמנה',
      emailLabel: 'דוא״ל ארגוני',
      emailPlaceholder: 'name@company.io',
      passwordLabel: 'סיסמה',
      passwordMinPlaceholder: 'לפחות 8 תווים (אותיות ומספרים)',
      displayNameLabel: 'שם מלא',
      displayNamePlaceholder: 'אריאלה לוי',
      roleSelectLabel: 'תפקיד במערכת',
      orgSelectLabel: 'חברה / ארגון',
      orgNameLabel: 'שם הארגון הראשי',
      setupOrgPlaceholder: 'קבוצת אקמי בע״מ',
      setupSubtitle:
        'צרו את חשבון מנהל המערכת הראשון והארגון הראשי כדי לאתחל את FOCUS Rewards.',
      setupSubmitBtn: 'אתחול המערכת',
      inviteTokenLabel: 'קוד הזמנה חד-פעמי',
      inviteTokenPlaceholder: 'הדביקו את קוד ההזמנה',
      inviteActivateBtn: 'הגדרת סיסמה והפעלת חשבון',
      inviteSubtitle:
        'הזינו את קוד ההזמנה החד-פעמי מהארגון ובחרו סיסמה חזקה לחשבונכם.',
      forgotLink: 'שכחתי סיסמה',
      recoveryEmailHint:
        'שלחו בקשה לקוד שחזור חד-פעמי. אם קיים חשבון פעיל, הקוד יסופק דרך ערוץ האימות או מנהל המערכת.',
      sendRecoveryCode: 'שליחת קוד שחזור',
      recoveryCodeLabel: 'קוד שחזור (6 ספרות)',
      newPasswordLabel: 'סיסמה חדשה',
      resetPasswordBtn: 'עדכון סיסמה',
      resetSuccess: 'הסיסמה עודכנה בהצלחה! כעת ניתן להתחבר.',
      resetErrorFallback: 'לא ניתן לעדכן את הסיסמה.',
      securitySubtitle: 'אבטחת התחברות ארגונית עם הזמנות חד-פעמיות וגישה מאומתת.',
      rolePickerSubtitle:
        'תצוגת פיתוח בלבד להחלפה בין תפקידי עובד, מנהל צוות, מנהל עסק ובעל פלטפורמה.',
      registerRoleStudent: 'חבר/ת צוות',
      registerRoleTeacher: 'מנהל/ת צוות',
      registerRoleEmployee: 'עובד/ת',
      registerRoleCustomer: 'לקוח/ת מועדון',
      onboardingTitle: 'ברוכים הבאים אל FOCUS Rewards',
      onboardingSubtitle:
        'נהלו מקטעי מיקוד רגועים, צברו מטבעות מאומתים, השלימו אתגרים וממשו הטבות בחנות.',
      onboardingStartBtn: 'כניסה ללוח הבקרה שלי',
    },
    dashboard: {
      lifetimeLabel: 'מצטבר',
      levelPrefix: 'דרגה',
      goalShortPrefix: 'יעד:',
      minuteShort: 'דק׳',
      dayShort: 'י׳',
      activeChallengesTitle: 'יעדי מיקוד',
      viewStoreCta: 'מרכז הטבות העובדים',
      consistencyCircleTitle: 'הוקרת צוות אופציונלית',
      consistencyCircleSubtitle: 'הוקרת התמדה עקבית והרגלי עבודה מאוזנים בארגון',
      youBadge: 'את/ה',
      thisWeekSuffix: 'השבוע',
      emptyChallenges: 'אין כרגע יעדי מיקוד פעילים במרחב העבודה שלך.',
    },
    focus: {
      coinPerMinLabel: 'מטבע לדקה',
      coinPerMinPluralLabel: 'מטבעות לדקה',
      preset1m: 'דקה אחת',
      preset15m: '15 דק׳',
      preset25m: '25 דק׳ פומודורו',
      preset45m: '45 דק׳ עומק',
      minuteShort: 'דק׳',
      secondShort: 'שנ׳',
      coinsLabel: 'FocusCoins',
      validatedTimeLabel: 'זמן מאומת',
      interruptionAlertTitle: 'זוהתה יציאה ממסך המיקוד',
      interruptionDetectedPause:
        'עזבת את האפליקציה או את לשונית המיקוד. הטיימר הושהה מיד והזמן מחוץ למסך הוחרג מחישוב FocusCoins.',
      interruptionGraceNotice:
        'חזרה מהירה בתוך חלון החסד — ההפרעה לא נספרה בחריגה, אך זמן ההיעדרות הוחרג מהטיימר.',
      interruptionAutoResumed:
        'ההפרעה נרשמה לפי מדיניות הארגון (רישום בלבד). הזמן מחוץ לאפליקציה הוחרג מחישוב המטבעות.',
      interruptionAutoClosed:
        'מפגש המיקוד נסגר אוטומטית משום שמספר ההפרעות המרבי למפגש נחצה.',
      awayDurationLabel: 'זמן היעדרות (לא נספר)',
      occurredAtLabel: 'מועד עזיבה',
      interruptionsCountLabel: 'הפרעות',
      excludedUnverifiedLabel: 'זמן לא מאומת שהוחרג',
      resumeFocusBtn: 'חידוש מפגש המיקוד',
      dismissBtn: 'הבנתי',
      policyActiveLabel: 'מדיניות הפרעות פעילה',
      policyPauseRegisterDesc: 'השהיית טיימר + רישום הפרעה',
      policyPauseOnlyDesc: 'השהיית טיימר בלבד',
      policyRegisterOnlyDesc: 'רישום הפרעה והחרגת זמן היעדרות',
      platformGuardBtn: 'יכולות זיהוי לפי מכשיר',
      platformGuardTitle: 'מערכת הפרעות חכמה ויכולות זיהוי לפי מכשיר',
      platformGuardSubtitle:
        'כיצד FOCUS מגנה על זמן מיקוד מאומת בעת עזיבת המסך בדפדפן, באנדרואיד ובאייפון.',
      webPwaCapLabel: 'דפדפן ואפליקציית רשת (פעיל כאן)',
      webPwaCapDesc:
        'מזהה מעבר ללשונית או לאפליקציה אחרת, סגירת חלון וניתוקי רשת, ומשחזר אוטומטית מפגש פעיל בעת טעינה מחדש.',
      androidCapLabel: 'אפליקציית Android (אופציונלי)',
      androidCapDesc:
        'תמיכה בזיהוי יציאה מהאפליקציה, שיחות נכנסות, נעילת מסך והגנות מיקוד מותאמות במכשירי אנדרואיד.',
      iosCapLabel: 'אפליקציית iPhone / iOS (אופציונלי)',
      iosCapDesc:
        'תמיכה בזיהוי מעבר לרקע, שיחות פעילות וכלי ההגנה על זמן מסך במכשירי אפל.',
      verifiedLimitationNote:
        'מגבלות הדפדפן מאפשרות זיהוי מדויק של עזיבת לשונית/אפליקציה, נעילת מסך וניתוק רשת, אך אינן חושפות איזו אפליקציה חיצונית נפתחה.',
      noUnverifiedCoinsNote:
        'חישוב זמן מאומת בשרת: זמן היעדרות ממסך המיקוד לעולם אינו מזכה ב-FocusCoins.',
      modeFocusLabel: 'מיקוד עמוק',
      modeShortBreakLabel: 'הפסקה קצרה (5 דק׳)',
      modeLongBreakLabel: 'הפסקה ארוכה (15 דק׳)',
      breakZeroCoinsNote: 'טיימר הפסקה נועד להתרעננות ומזכה ב-0 מטבעות FocusCoins.',
      linkTaskLabel: 'קישור מפגש המיקוד למשימה',
      linkTaskNoneOption: 'מיקוד חופשי (ללא משימה מקושרת)',
      monthlyStatsHeading: 'פעילות מיקוד חודשית',
      sessionsThisMonthLabel: 'מפגשים החודש',
      minutesThisMonthLabel: 'דקות החודש',
      recentSessionsHeading: 'מפגשי מיקוד והפסקות אחרונים',
      colSessionDate: 'תאריך',
      colSessionType: 'מצב',
      colSessionDuration: 'זמן מאומת',
      colSessionStatus: 'סטטוס',
      colSessionCoins: 'מטבעות',
      emptySessionsHistory: 'טרם תועדו מפגשי מיקוד או הפסקות.',
    },
    store: {
      heading: 'מרכז הטבות העובדים',
      subheading: 'תמריצים כספיים, ארוחות ומסעדות, גמישות זמן, רווחה, ציוד עבודה ופיתוח מקצועי באישור הארגון.',
      searchPlaceholder: 'חיפוש הטבות, קטגוריות ותמריצים...',
      filterAll: 'כל ההטבות',
      filterFeatured: 'נבחרות',
      filterExclusive: 'בכירים',
      filterOrg: 'במימון מעסיק',
      filterPreview: 'שוברי שותפים',
      filterPopular: 'פופולריות',
      filterNew: 'חדשות',
      filterLimited: 'זמן מוגבל',
      categoryAll: 'כל הקטגוריות',
      recommendedHeading: 'הטבות ארגוניות מובילות',
      inStockSuffix: 'זמין',
      outOfStock: 'לא זמין',
      redeemNow: 'מימוש הטבה',
      viewDetails: 'פרטים מלאים',
      confirmRedeemTitle: 'אישור מימוש הטבה',
      confirmRedeemBody: 'נקודות FocusCoins ינוכו מהיתרה ותירשם בקשת מימוש הטבה עבור צוות משאבי האנוש.',
      confirmButton: 'אישור מימוש הטבה',
      receiptTitle: 'בקשת ההטבה נקלטה',
      receiptCodeLabel: 'קוד אסמכתא להטבה',
      receiptStatusNote: 'ניתן לעקוב אחר סטטוס הטיפול בהטבה בהיסטוריית המימושים למטה.',
      purchaseHistoryHeading: 'הטבות שמומשו וסטטוס אספקה',
      emptyCatalog: 'לא נמצאו הטבות התואמות לחיפוש או לסינון שנבחר.',
      emptyPurchases: 'טרם מומשו הטבות. צברו FocusCoins באמצעות מפגשי מיקוד ויעדי מיקוד.',
      needMoreCoins: 'חסרים',
      earnMoreLink: 'התחלת מפגש מיקוד',
      coinsUnit: 'FocusCoins',
      balanceAfterLabel: 'יתרה לאחר מימוש:',
      liveFulfillmentLabel: 'הטבה במימון מעסיק',
      previewFulfillmentLabel: 'שובר צד שלישי',
      catalogScopeNote:
        'מטבעות FocusCoins הם נקודות הוקרה פנימיות ואינם כסף מזומן. הטבות כספיות והטבות זמן וגמישות דורשות אישור מפורש של בעל העסק.',
      exclusiveLabel: 'מאושר הנהלה',
      termsLabel: 'תנאי זכאות ומימוש',
      expiresLabel: 'בתוקף עד',
      noExpirationLabel: 'ללא תאריך תפוגה קבוע',
      availabilityLabel: 'זמינות',
      manageCatalogCta: 'ניהול קטלוג ההטבות',
      clearFiltersBtn: 'איפוס מסננים',
      perUserLimitBadge: 'מוגבל ל-{n} לעובד',
      scheduledForPrefix: 'זמין מתאריך',
      limitReachedBtn: 'הגעת למגבלת המימוש',
    },
    teacher: {
      heading: 'פורטל תפעול וניהול צוותים',
      subheading:
        'הענקת נקודות הוקרה, ניהול צוותים ואתגרים, ומעקב מעורבות מצרפי תחת פרטיות מלאה.',
      privacyBanner:
        'מגן פרטיות פעיל: מנהלים רואים מדדי צוות מצרפיים ויתרות בלבד — זמני מפגשי מיקוד אישיים נשמרים פרטיים.',
      rosterTitle: 'צוות העובדים וניהול הוקרה',
      colMember: 'עובד/ת',
      colCohort: 'צוות / מחלקה',
      colStreakLevel: 'רצף ורמה',
      colBalance: 'יתרה',
      colActions: 'פעולות',
      generalCohort: 'צוות כללי',
      participantsLabel: 'משתתפים',
      weeklyCohortSuffix: 'בשבוע (מצרפי)',
      goalSuffix: 'עמידה ביעד',
      awardPointsCta: '+ הענקת נקודות',
      deductPointsCta: '- הורדת נקודות',
      modalAwardTitle: 'הענקת מטבעות FocusCoins',
      modalDeductTitle: 'הורדת נקודות (נדרשת סיבה)',
      amountLabel: 'כמות מטבעות (1–1000)',
      reasonLabel: 'הסבר כתוב לתיעוד',
      reasonPlaceholderAward: 'למשל: חונכות מקצועית והובלת פרויקט ממוקד',
      reasonPlaceholderDeduct: 'למשל: תיקון זיכוי כפול (חובה לפרט)',
      reasonRequiredHint: 'מדיניות הביקורת מחייבת ציון סיבה ברורה בעת הפחתת נקודות.',
      submitPointsBtn: 'אישור עדכון יתרה',
      cancelBtn: 'ביטול',
      classroomsTitle: 'מחלקות וצוותים',
      newClassroomPlaceholder: 'למשל: פיתוח · Backend',
      createClassroomBtn: 'הוספת צוות',
      challengesTitle: 'אתגרי צוות ויעדים',
      newChallengeTitle: 'יצירת אתגר חדש',
      challengeTitleLabel: 'כותרת האתגר',
      challengeDescLabel: 'תיאור קצר',
      challengeTargetLabel: 'יעד מספרי',
      challengeRewardLabel: 'בונוס מטבעות',
      cadenceDaily: 'יומי',
      cadenceWeekly: 'שבועי',
      cadenceSpecial: 'מיוחד',
      publishChallengeBtn: 'פרסום אתגר',
      storeManagerTitle: 'ניהול בקשות הטבות בצוות',
      redemptionsQueueTitle: 'בקשות מימוש של עובדים',
      approveBtn: 'אישור',
      readyBtn: 'סימון כמוכן',
      fulfillBtn: 'נמסר והושלם',
      rejectBtn: 'דחייה והחזר מטבעות',
      cancelRedemptionBtn: 'ביטול והחזר מטבעות',
      activityLogTitle: 'יומן תנועות אחרונות',
      exportCsvBtn: 'ייצוא CSV',
      exportJsonBtn: 'ייצוא JSON',
      handledByLabel: 'טופל על ידי',
      balanceInlinePrefix: 'יתרה:',
      classroomScopeNotice:
        'גישה מוגבלת להיקף: מוצגים ומנוהלים אך ורק משתתפים במחלקות, בצוותים או בסניפים המשויכים אליך.',
      emptyRoster: 'עדיין לא שויכו עובדים לצוותים שלך.',
      emptyClassrooms: 'טרם נוצרו צוותים. הוסיפו את הראשון למעלה.',
      emptyChallenges: 'אין כרגע אתגרים פתוחים. צרו אתגר צוותי חדש בטופס למעלה.',
      emptyRedemptions: 'אין בקשות מימוש הממתינות לאישור.',
      emptyActivity: 'טרם תועדו הענקות או מימושי נקודות.',
      assistanceHeading: 'עובדים הזקוקים לתמיכה',
      assistanceSubheading: 'עובדים בהיקף שלך עם משימות באיחור או ללא דקות מיקוד מאומתות החודש.',
      colOverdueTasks: 'משימות באיחור',
      colRecentMinutes: 'דקות מיקוד (30 יום)',
      emptyAssistance: 'כל חברי הצוות בהיקף שלך עומדים ביעדים וללא פיגורים.',
      pendingTaskApprovalsHeading: 'משימות הממתינות לאישורך',
      emptyTaskApprovals: 'אין כרגע משימות הממתינות לאישור.',
      scopeBannerPrefix: 'היקף פעיל:',
    },
    admin: {
      heading: 'מרכז בקרה למנהל המערכת',
      subheading:
        'ניהול אנליטיקה ארגונית, עובדים ותפקידים, מלאי החנות, אישורי מימוש, תצורת ממשק ויומני ביקורת.',
      permissionDeniedTitle: 'נדרשות הרשאות מנהל ארגון',
      permissionDeniedBody:
        'יש להתחבר כמנהל עסק או מנהל-על דרך פורטל התפקידים כדי לנהל הגדרות חברה.',
      tabAnalytics: 'אנליטיקה ארגונית',
      tabUsers: 'עובדים ותפקידים',
      tabStore: 'קטלוג הטבות חברה',
      tabRedemptions: 'אישורי מימוש',
      tabSettings: 'פרופיל והגדרות חברה',
      tabAudit: 'ביקורת וייצוא',
      tabTimetables: 'לוחות זמנים',
      tabGeofence: 'מדיניות מיקום',
      tabMonitoring: 'בקרה ארגונית',
      addUserTitle: 'הוספת עובד חדש',
      fullNamePlaceholder: 'שם מלא',
      emailPlaceholder: 'email@company.io',
      createUserBtn: 'יצירת משתמש',
      colUser: 'משתמש',
      colRole: 'תפקיד',
      colCoins: 'מטבעות',
      colStatus: 'סטטוס',
      colControls: 'ניהול',
      suspendBtn: 'השעיה',
      activateBtn: 'הפעלה',
      addRewardTitle: 'הוספת הטבה חדשה לקטלוג',
      rewardTitlePlaceholder: 'שם ההטבה',
      rewardDescPlaceholder: 'תיאור קצר של ההטבה...',
      coinsFieldLabel: 'מטבעות',
      stockFieldLabel: 'מלאי',
      createRewardBtn: 'פרסום הטבה',
      stockShortLabel: 'מלאי',
      addFiveStockBtn: '+5 למלאי',
      editBtn: 'עריכה',
      saveBtn: 'שמירה',
      deleteBtn: 'הסרה',
      confirmDeleteItem: 'להסיר הטבה זו?',
      categoryLabel: 'קטגוריה',
      providerLabel: 'מקור מימוש',
      providerOrgOption: 'הטבה ארגונית זמינה',
      providerPartnerOption: 'תצוגת שותף חיצוני',
      providerDemoOption: 'מוצר תצוגה / הדגמה',
      exclusiveToggleLabel: 'הטבה בלעדית של החברה',
      termsPlaceholder: 'תנאי מימוש והנחיות איסוף...',
      expiresPlaceholder: 'YYYY-MM-DD (אופציונלי)',
      hideBtn: 'הסתרה',
      showBtn: 'הצגה',
      replaceBtn: 'החלפת הטבה',
      duplicateBtn: 'שכפול',
      storeMgr: {
        centerHeading: 'מרכז ניהול קטלוג ההטבות',
        centerSubheading:
          'שליטה מלאה בקטלוג החברה הנפרד שלכם — הוספה, עריכה, העלאת תמונות, תמחור מותאם אישית, שיוך למחלקות וקהלים, החלפת הטבות לא זמינות ומעקב מימושים.',
        openAddBtn: '+ הוספת הטבה חדשה',
        closeAddBtn: 'סגירת טופס',
        searchPlaceholder: 'חיפוש הטבות לפי שם, קטגוריה או תנאים...',
        statusAll: 'כל הסטטוסים',
        statusActive: 'פעילות בלבד',
        statusHidden: 'מושבתות / מוסתרות',
        statusOutOfStock: 'אזלו מהמלאי',
        audienceLabel: 'קהל יעד',
        audienceAll: 'כל המשתתפים בארגון',
        audienceStudents: 'חברי צוות בלבד',
        audienceEmployees: 'עובדים בלבד',
        audienceCustomers: 'לקוחות מועדון בלבד',
        classroomAccessLabel: 'חשיפה למחלקות / צוותים ספציפיים (ללא סימון = פתוח לכולם)',
        classroomAllNote: 'זמין לכל המחלקות והצוותים',
        imageSectionLabel: 'תמונת ההטבה',
        uploadImageBtn: 'העלאת תמונה מהמכשיר',
        imageUrlPlaceholder: 'או הדביקו קישור תמונה (HTTPS / נתיב מקומי)',
        presetGalleryLabel: 'גלריית תמונות מוכנות',
        customCategoryPlaceholder: 'או הקלידו שם קטגוריה חדש...',
        pricePresetsLabel: 'מחירים מהירים לדוגמה:',
        kpiTotalRewards: 'הטבות בקטלוג',
        kpiActiveRewards: 'פעילות בחנות',
        kpiDisabledOrEmpty: 'מושבתות / אזלו מהמלאי',
        kpiTotalRedemptions: 'סה״כ מימושים',
        selectedCountLabel: 'נבחרו',
        selectAllBtn: 'בחירת הכל בסינון',
        clearSelectionBtn: 'ניקוי בחירה',
        bulkActivateBtn: 'הפעלת נבחרות',
        bulkDeactivateBtn: 'השבתת נבחרות',
        bulkDeleteBtn: 'מחיקת נבחרות',
        redeemedCountLabel: 'מומשו',
        replaceModalTitle: 'החלפת הטבה קיימת בקטלוג',
        replaceModalHint:
          'משבית את ההטבה הקיימת תוך שמירה על היסטוריית השוברים הקודמים, ומפרסם במקומה את ההטבה החדשה באופן מיידי.',
        replacingLabel: 'מוחלפת:',
        confirmReplaceBtn: 'פרסום הטבה מחליפה',
        changeHistoryHeading: 'היסטוריית שינויים ומימושים בקטלוג',
        noHistoryNote: 'עדכוני מחיר, החלפות הטבות ומימושי עובדים יוצגו כאן בזמן אמת.',
        noMatchingRewards: 'לא נמצאו הטבות התואמות לסינון שנבחר.',
        uploadedPhotoAttached: 'תמונה מותאמת צורפה',
        invalidImageError: 'יש לבחור קובץ תמונה תקין (PNG, JPG, WEBP).',
        processImageError: 'לא ניתן היה לעבד את קובץ התמונה.',
        archivedFilterLabel: 'בארכיון',
        archivedBadge: 'ארכיון',
        archiveBtn: 'העברה לארכיון',
        restoreBtn: 'שחזור',
        perUserLimitLabel: 'מגבלת מימושים למשתמש (אופציונלי)',
        availableFromLabel: 'זמין החל מתאריך (אופציונלי)',
        stockAlertsHeading: 'התראות מלאי נמוך ואזל',
        popularRewardsHeading: 'ההטבות המבוקשות ביותר',
        lowStockBadge: 'מלאי נמוך',
      },
      emptyRedemptions: 'טרם נרשמו בקשות מימוש בארגון זה.',
      emptyAudit: 'טרם תועדו אירועי ביקורת בסביבה זו.',
      orgNameLabel: 'שם החברה / הארגון',
      ageTierLabel: 'מצב חוויית משתמש מותאמת',
      currencyLabel: 'מטבע תצוגה וחיוב',
      timezoneLabel: 'אזור זמן ארגוני',
      tzJerusalem: 'ישראל (אסיה/ירושלים)',
      tzNewYork: 'ניו יורק (ארה״ב מזרח)',
      tzTbilisi: 'טביליסי (גאורגיה)',
      tzLondon: 'לונדון (בריטניה)',
      pointsPerMinLabel: 'מטבעות לכל דקת מיקוד',
      dailyBonusLabel: 'בונוס השלמת יעד יומי',
      welcomeBonusLabel: 'מתנת הצטרפות למשתמש חדש',
      requireDeductReasonLabel: 'חיוב הזנת סיבה בעת הורדת נקודות',
      allowSelfRegLabel: 'אפשר הרשמה עצמאית של משתמשים',
      featuresHeading: 'הגדרות מודולים ומשימות ארגוניות',
      streaksEnabledLabel: 'הצגת מד רצפים יומי למשתמשים',
      requireTaskApprovalLabel: 'חיוב אישור מנהל לפני הענקת מטבעות על משימה',
      allowGroupTasksLabel: 'אפשר פתיחת משימות קבוצתיות במחלקות ובצוותים',
      interruptionPolicyHeading: 'מדיניות הפרעות מיקוד חכמה',
      policyModeLabel: 'פעולה בעת עזיבת האפליקציה או הלשונית',
      modePauseRegister: 'השהיית טיימר + רישום הפרעה (מומלץ)',
      modePauseOnly: 'השהיית טיימר בלבד (ללא ספירת חריגה)',
      modeRegisterOnly: 'רישום הפרעה והחרגת זמן היעדרות',
      gracePeriodLabel: 'זמן חסד ליציאה מקרית (שניות)',
      maxInterruptionsLabel: 'מקסימום הפרעות למפגש (0 = ללא הגבלה)',
      autoCloseExceededLabel: 'סגירה אוטומטית של המפגש בחריגה מהמכסה',
      saveSettingsBtn: 'שמירת הגדרות ארגון',
      billingHeading: 'סטטוס מנוי ותשתית ארגונית',
      perMonthShort: 'לחודש',
      seatsSuffix: 'מושבים',
      activeDisplayCurrencyLabel: 'מטבע תצוגה פעיל:',
      auditHeading: 'יומן ביקורת ואבטחה ארגוני',
      exportCsv: 'הורד דוח CSV מצרפי',
      exportJson: 'הורד דוח JSON מצרפי',
      commercialReadinessHeading: 'תשתית ענן ומוכנות ארגונית',
      commercialReadinessSub:
        'סטטוס המודולים הפעילים בסביבה זו לצד חיבורי ענן ואבטחה אופציונליים לארגונים.',
      readinessStatusActiveLocal: 'פעיל (שרת מקומי)',
      readinessStatusBrowserOnly: 'נתמך בדפדפן',
      readinessStatusNotConfigured: 'הרחבה ארגונית',
      readinessItems: {
        database: 'שמירת נתונים מנוהלת',
        databaseNote: 'שמירה בשרת פעילה כאן; ניתנת לשדרוג ל-PostgreSQL מנוהל בפריסה רבת-אזורים.',
        auth: 'זהות וכניסה ארגונית (SSO)',
        authNote: 'אימות HMAC JWT ו-Scrypt פעיל; תומך בחיבור SAML/OAuth לחבילות ארגוניות.',
        email: 'שליחת דוא״ל ושחזור סיסמה',
        emailNote: 'קודי שחזור זמינים בתוך המערכת; מתחבר לשרת SMTP או SendGrid בפריסת ענן.',
        push: 'התראות דחיפה (Push)',
        pushNote: 'מרכז התראות חי פועל באפליקציה; התראות רקע מתחברות ל-FCM/APNs בגרסאות המובייל.',
        billing: 'סליקה והפקת חשבוניות',
        billingNote: 'מחשבוני התמחור מציגים אומדני תכנון; חיוב כרטיסים וחשבוניות מופעלים בעת הצטרפות.',
        backups: 'גיבויי ענן מתוזמנים',
        backupsNote: 'ייצוא מצרפי ידני ל-CSV/JSON פועל כעת; צילומי גיבוי מתוזמנים זמינים באירוח מנוהל.',
      },
    },
    ageTier: {
      label: 'מצב חוויה',
      elementary: 'מיקוד מינימליסטי',
      secondary: 'סביבת עבודה מאוזנת',
      university_adult: 'ממשק ניהול מתקדם',
      elementaryDesc: 'ממשק מופשט, כפתורים גדולים וברורים, הנחיות פשוטות ופחות עומס חזותי.',
      secondaryDesc: 'חוויה מאוזנת עם יעדים אישיים, מדדי הפרעות וקטלוג תגמולים.',
      universityAdultDesc: 'תצוגת עבודה מדויקת למנהלים עם אנליטיקה קומפקטית ובקרת מדיניות.',
      elementaryGuide: 'בחרו זמן מיקוד למטה, השאירו את המסך פתוח וצברו FocusCoins ליעדי הצוות.',
      overrideLabel: 'תצוגה אישית מועדפת',
      orgDefaultOption: 'לפי הגדרת החברה / הארגון',
    },
    personalAnalytics: {
      heading: 'התקדמות אישית והתמדה',
      subheading: 'השוואה עצמית מול קו הבסיס האישי שלך — בפרטיות מלאה.',
      verifiedFocusTimeLabel: 'זמן מיקוד מאומת',
      avgSessionLabel: 'משך מפגש ממוצע',
      interruptionsLabel: 'מספר הפרעות',
      awayTimeLabel: 'זמן היעדרות שהוחרג',
      dailyGoalPctLabel: 'עמידה ביעד יומי',
      weeklyGoalPctLabel: 'עמידה ביעד שבועי',
      consistencyScoreLabel: 'מדד התמדה אישי',
      selfComparisonTitle: 'השוואה עצמית מול תקופה קודמת',
      selfComparisonSub: 'דקות המיקוד המאומתות שלך השבוע לעומת קו הבסיס הקודם שלך (ללא דירוג מול עמיתים).',
      thisWeekLabel: 'השבוע',
      priorBaselineLabel: 'קו בסיס קודם',
      deltaAhead: '+{pct}% יותר מקו הבסיס הקודם שלך',
      deltaBelow: '{pct}% לעומת קו הבסיס הקודם שלך',
      recentRedemptionsTitle: 'היסטוריית מימושים אחרונים',
      noRedemptionsYet: 'טרם בוצעו מימושים.',
      tasksCompletedLabel: 'משימות שהושלמו',
      tasksPendingLabel: 'משימות פתוחות',
      tasksOverdueLabel: 'באיחור',
      goalsAchievedLabel: 'יעדים שהושגו',
      coinsEarnedWeekLabel: 'נצברו השבוע',
      coinsSpentWeekLabel: 'נוצלו השבוע',
      streakDisabledNote: 'מעקב רצפים כבוי בהגדרות הארגון.',
    },
    orgAnalytics: {
      heading: 'אנליטיקת קבוצות וארגון',
      subheading: 'מדדים מצרפיים אנונימיים על פני מפגשי מיקוד מאומתים ומימושים.',
      activeUsers: 'משתמשים פעילים',
      verifiedHours: 'שעות מיקוד מאומתות',
      totalInterruptions: 'הפרעות שתועדו',
      avgAwayTime: 'ממוצע היעדרות',
      redemptionsRate: 'הושלמו / סה״כ שוברים',
      participationRate: 'שיעור עמידה ביעד',
      categoryBreakdownTitle: 'מימושים לפי קטגוריה',
      weeklyTrendTitle: 'מגמת מיקוד קבוצתית',
      noRedemptionData: 'עדיין לא תועדו מימושים בהיקף זה.',
      minutesUnit: 'דק׳',
      hoursUnit: 'שע׳',
      secondsUnit: 'שנ׳',
      redemptionsCountUnit: 'מימושים',
    },
    loyalty: {
      heading: 'מועדון לקוחות ותמריצים עסקי',
      subheading: 'כרטיס חבר דיגיטלי, דרגות נאמנות, מבצעי רשת וצ׳ק-אין לבתי עסק.',
      clubBrandTitle: 'מועדון מרידיאן',
      cardLabel: 'כרטיס חבר דיגיטלי',
      tierLabel: 'דרגה נוכחית',
      lifetimePrefix: 'מצטבר:',
      targetPrefix: 'יעד הבא:',
      checkinBtn: 'צ׳ק-אין בביקור בסניף (+20 מטבעות)',
      checkinNote: 'ניתן לצבור מטבעות מועדון בכל ביקור או פעילות עסקית.',
      nextTierHint: 'צבירת מטבעות מקדמת מכסף לזהב (500) ולפלטינום (1200).',
      offersHeading: 'הטבות בלעדיות לעובדים ולקוחות',
      openFullStore: 'לכל החנות',
      tierBenefitsTitle: 'יתרונות דרגת החברות',
      myRedemptionsHeading: 'היסטוריית המימושים והשוברים שלי',
      myRedemptionsEmpty: 'עדיין לא מומשו הטבות. ניתן לממש הטבה למעלה או להיכנס לקטלוג ההטבות.',
      businessAnalyticsHeading: 'מדדי מעורבות עסקיים',
      silverPerks: 'מטבעות בכל ביקור וגישה לתפריט העונתי',
      goldPerks: 'בונוס 1.5x בסופי שבוע ואיסוף מהיר בטרקלין',
      platinumPerks: 'זכאות לציוד מובחר, אירועי VIP והטבות חומרה',
      emptyOffers: 'אין עדיין הטבות פעילות במועדון זה.',
    },
    superAdmin: {
      heading: 'קונסולת מנהל-על גלובלית',
      subheading: 'שליטה ופיקוח רוחבי על כלל החברות והארגונים המבודדים ב-FOCUS Rewards.',
      governanceTagline: 'ניהול פלטפורמת FOCUS הגלובלית',
      permissionTitle: 'נדרשת גישת מנהל-על',
      permissionBody: 'יש לבחור בחשבון מנהל-על דרך פורטל התפקידים כדי לנהל את כלל הארגונים במערכת.',
      totalOrgs: 'ארגונים פעילים',
      totalUsers: 'סה״כ חשבונות במערכת',
      pendingOrders: 'מימושים ממתינים',
      mrrLabel: 'הכנסה חודשית משוערת',
      switchContextLabel: 'מעבר לניהול ארגון',
      openOrgAdmin: 'פתיחת מרכז ניהול לארגון זה',
      globalAuditHeading: 'זרם ביקורת גלובלי',
      perMonthShort: 'לחודש',
      domainSchool: 'חטיבה',
      domainWork: 'עסקים',
      emptyOrgs: 'אין עדיין ארגונים מוקמים בפלטפורמה.',
      emptyAudit: 'לא נרשמו עדיין אירועי ביקורת רוחביים.',
      openSubscriptionsBtn: 'פתיחת מערכת ניהול מנויים',
    },
    profile: {
      appearanceHeading: 'נראות והגדרות בינלאומיות',
      displayCurrencyLabel: 'מטבע תצוגה',
      currencies: {
        USD: 'USD — דולר אמריקאי',
        ILS: 'ILS — שקל חדש',
        EUR: 'EUR — אירו',
        GBP: 'GBP — לירה שטרלינג',
        GEL: 'GEL — לארי גאורגי',
      },
      coinsUnit: 'מטבעות',
      minuteShort: 'דק׳',
    },
    landingExtra: {
      heroStatusFocusBlock: '25:00 · בלוק מיקוד אישי ופרטי',
      badgeNoSurveillance: 'אפס מעקב וניטור',
      badgeRecognition: 'FocusCoins · נקודות הוקרה ארגוניות ללא ערך כספי',
      perMonthIllustrative: 'לחודש',
      perSeatIllustrative: 'למושב פעיל / חודש',
      schoolPriceDetail: 'חבילת צמיחה + לפי עובד פעיל · אפשרות לחיוב שנתי',
      workPriceDetail: 'מנוי בסיס + לפי עובד פעיל · כולל מועדון לקוחות ותמריצים',
      perMonthShort: 'לחודש',
      capabilityHeader: 'יכולת',
    },
    workModule: {
      overviewSubtitle: 'סקירה אישית ותיאום קצב העבודה בצוות.',
      teamsHeading: 'צוותים ומחלקות בארגון',
      teamsSubheading: 'השתתפות מצרפית ודקות עבודה עמוקה בכל יחידה ארגונית.',
      wellbeingHeading: 'רווחה ואיזון יום העבודה',
      wellbeingSubheading: 'קצב הפסקות מאוזן ועבודה עמוקה ללא פגיעה בפרטיות.',
      insightsHeading: 'תובנות ארגוניות ומדדים',
      insightsSubheading: 'מגמות עקביות קבוצתיות, שיעור הפסקות ויעדים פעילים.',
    },
    notices: {
      signedInAs: 'מחובר/ת כ-',
      welcomeToFocus: 'ברוכים הבאים אל FOCUS Rewards,',
      switchedTo: 'הפרופיל הוחלף אל',
      preferencesUpdated: 'ההעדפות עודכנו בהצלחה.',
      sessionStarted: 'מפגש המיקוד החל. מותר מפגש פעיל אחד בלבד בכל רגע נתון.',
      sessionPaused: 'מפגש המיקוד הושהה. זמן ההשהיה אינו נספר בזמן המיקוד.',
      sessionResumed: 'מפגש המיקוד ממשיך כעת.',
      breakLogged: 'הפסקה בריאה תועדה.',
      sessionCompletedZero: 'מפגש המיקוד הושלם! יש להשלים לפחות דקה אחת לצבירת FocusCoins.',
      sessionCompletedCoins: 'מפגש המיקוד הושלם! נצברו +{coins} מטבעות FocusCoins ({minutes} דק׳).',
      sessionClosed: 'מפגש המיקוד נסגר מוקדם ללא כל קנס.',
      redeemedCode: 'ההטבה "{title}" מומשה בהצלחה. קוד שובר: {code}',
      loyaltyCheckinSuccess: 'נוספו +20 מטבעות מועדון! תודה על הביקור.',
      awardedCoins: 'הוענקו +{amount} מטבעות FocusCoins.',
      deductedCoins: 'הופחתו {amount} מטבעות FocusCoins.',
      createdUnit: 'נוצרה יחידה חדשה: "{name}".',
      publishedChallenge: 'האתגר "{title}" פורסם בהצלחה.',
      addedReward: 'ההטבה "{title}" נוספה לקטלוג ההטבות.',
      updatedReward: 'פרטי ההטבה עודכנו.',
      replacedReward: 'ההטבה המחליפה "{title}" פורסמה בהצלחה.',
      bulkUpdatedRewards: 'עודכנו {count} הטבות בקטלוג.',
      removedReward: 'ההטבה הוסרה מהקטלוג.',
      redemptionUpdated: 'סטטוס המימוש עודכן ל-{status}.',
      createdUser: 'נוצר חשבון חדש עבור {name}.',
      updatedUser: 'פרטי המשתמש עודכנו.',
      updatedOrg: 'הגדרות הארגון נשמרו.',
      exportedReport: 'הדוח המצרפי יוצא בהצלחה ({filename}).',
      createdTask: 'המשימה "{title}" נוצרה בהצלחה.',
      updatedTask: 'התקדמות המשימה עודכנה.',
      approvedTask: 'המשימה אושרה והמטבעות זוכו.',
      returnedTask: 'המשימה הוחזרה לעדכון.',
      deletedTask: 'המשימה נמחקה.',
      createdGoal: 'היעד "{title}" הוגדר בהצלחה.',
      updatedGoal: 'היעד עודכן.',
      deletedGoal: 'היעד הוסר.',
    },
    tasksGoals: {
      heading: 'מרכז משימות ויעדים',
      subheading: 'ניהול משימות אישיות וקבוצתיות, קישור למפגשי מיקוד ומעקב אחר השגת יעדים.',
      tabTasks: 'משימות',
      tabGoals: 'יעדים',
      filterAll: 'הכול',
      filterMine: 'אישיות / משויכות אליי',
      filterGroup: 'קבוצתיות',
      filterOverdue: 'באיחור',
      filterPendingApproval: 'ממתינות לאישור',
      filterCompleted: 'הושלמו',
      newTaskBtn: '+ משימה חדשה',
      newGoalBtn: '+ יעד חדש',
      taskTitleLabel: 'כותרת המשימה',
      taskTitlePlaceholder: 'למשל: השלמת סקירת מפת דרכים לרבעון Q3',
      taskDescLabel: 'פרטים והנחיות',
      taskDescPlaceholder: 'תיאור קצר או שלבי ביצוע...',
      scopeLabel: 'היקף המשימה',
      scopeIndividual: 'משימה אישית',
      scopeGroup: 'משימה קבוצתית',
      priorityLabel: 'עדיפות',
      priorityLow: 'נמוכה',
      priorityMedium: 'רגילה',
      priorityHigh: 'גבוהה',
      priorityUrgent: 'דחופה',
      dueAtLabel: 'תאריך יעד',
      coinRewardLabel: 'תגמול בהשלמה (מטבעות)',
      assigneeLabel: 'שיוך למשתתף',
      structureLabel: 'מחלקה / צוות',
      linkGoalLabel: 'קישור ליעד',
      noGoalOption: 'ללא קישור ליעד',
      requireApprovalToggle: 'חייב אישור מנהל לפני זיכוי מטבעות',
      createTaskSubmit: 'יצירת משימה',
      goalTitleLabel: 'כותרת היעד',
      goalTitlePlaceholder: 'למשל: צבירת 420 דקות מיקוד מאומתות',
      goalScopePersonal: 'יעד אישי',
      goalScopeGroup: 'יעד קבוצתי',
      goalScopeOrg: 'יעד ארגוני',
      goalTargetLabel: 'ערך יעד',
      goalUnitLabel: 'יחידת מדידה',
      unitMinutes: 'דקות מיקוד',
      unitTasks: 'משימות שהושלמו',
      unitSessions: 'מפגשי מיקוד',
      createGoalSubmit: 'יצירת יעד',
      overdueBadge: 'באיחור',
      focusOnTaskBtn: 'התחלת מיקוד במשימה',
      submitCompleteBtn: 'שליחה לאישור',
      markDoneBtn: 'סימון כהושלם',
      approveBtn: 'אישור',
      returnBtn: 'החזרה לעדכון',
      deleteBtn: 'מחיקה',
      linkedMinutesLabel: 'מיקוד מקושר',
      emptyTasks: 'אין משימות התואמות לסינון הנוכחי.',
      emptyGoals: 'טרם הוגדרו יעדים פעילים.',
      groupTasksDisabledNote: 'משימות קבוצתיות מושבתות כרגע בהגדרות הארגון.',
    },
    analyticsCenter: {
      heading: 'מרכז אנליטיקה ותובנות ארגוני',
      subheading: 'נתוני אמת מחושבים ממפגשי מיקוד, משימות, יעדים, הפסקות ומימושים.',
      scopedNotice: 'אנליטיקה בהיקף מוגבל: הנתונים משקפים רק את המחלקות, הצוותים והסניפים שבניהולך.',
      presetToday: 'היום',
      presetWeek: '7 ימים',
      presetMonth: '30 ימים',
      presetQuarter: 'רבעון',
      presetYear: 'שנה',
      presetCustom: 'טווח מותאם',
      fromDateLabel: 'מתאריך',
      toDateLabel: 'עד תאריך',
      allUnitsOption: 'כל היחידות / הקבוצות',
      allMembersOption: 'כל המשתתפים',
      emptyDataTitle: 'אין פעילות מתועדת בטווח שנבחר',
      emptyDataBody: 'שנו את טווח התאריכים או את הסינון כדי לצפות בפעילות ההיסטורית.',
      kpiDau: 'פעילים יומי (DAU)',
      kpiWau: 'פעילים שבועי (WAU)',
      kpiMau: 'פעילים חודשי (MAU)',
      kpiActiveMembers: 'פעילים בתקופה',
      kpiInactiveMembers: 'ללא פעילות בתקופה',
      kpiTotalMinutes: 'סך זמן מיקוד',
      kpiCompletedSessions: 'מפגשים שהושלמו',
      kpiInterruptedSessions: 'הופסקו / בוטלו',
      kpiAvgSession: 'ממוצע למפגש',
      kpiTasksCreated: 'משימות שנוצרו',
      kpiTasksCompleted: 'משימות שהושלמו',
      kpiCompletionRate: 'שיעור השלמת משימות',
      kpiOverdueTasks: 'משימות באיחור',
      kpiGoalsAchieved: 'יעדים שהושגו',
      kpiCoinsFlow: 'מטבעות נצברו / נוצלו',
      kpiRedemptions: 'מימושים (נמסרו/סך הכל)',
      kpiBreakCompliance: 'איזון הפסקות',
      chartFocusOverTime: 'דקות מיקוד לאורך זמן',
      chartActiveUsers: 'משתתפים פעילים לאורך זמן',
      chartTasksCreatedCompleted: 'משימות שנוצרו מול שהושלמו',
      chartTaskStatus: 'התפלגות סטטוס משימות',
      chartFocusByGroup: 'דקות מיקוד לפי קבוצה / יחידה',
      chartCompletionByGroup: 'שיעור השלמת משימות לפי קבוצה',
      chartCoinsFlow: 'מטבעות שנצברו מול שנוצלו',
      chartPopularRewards: 'ההטבות הפופולריות ביותר',
      chartRedemptionStatus: 'סטטוס מימוש הטבות',
      chartDurationDistribution: 'התפלגות משך מפגשי מיקוד',
      chartBreakActivity: 'פעילות הפסקות לאורך זמן',
      chartWeekdayHeatmap: 'פעילות מיקוד לפי ימי השבוע',
      weekdayShort: ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'],
      insightsHeading: 'תובנות מבוססות נתונים',
      noInsightsNote: 'לא זוהו חריגות או מגמות בולטות בטווח תאריכים זה.',
      insightTitles: {
        overdue_tasks_rise: 'עלייה במשימות באיחור',
        group_focus_growth: 'עלייה בזמן המיקוד המאומת',
        popular_reward: 'ההטבה המבוקשת ביותר',
        high_completion_group: 'הקבוצה בעלת שיעור ההשלמה הגבוה ביותר',
        low_engagement_members: 'משתתפים ללא פעילות בתקופה',
        interruption_spike: 'שיעור הפרעות מיקוד גבוה',
        break_balance: 'קצב הפסקות מאוזן ובריא',
      },
      insightBodies: {
        overdue_tasks_rise: '{current} משימות באיחור בטווח זה (לעומת {previous} בתקופה הקודמת).',
        group_focus_growth: 'עלייה של +{growthPct}% בזמן המיקוד ({currentMinutes} דק׳ לעומת {previousMinutes} דק׳).',
        popular_reward: '"{title}" מובילה עם {count} מימושים ({coinsSpent} מטבעות FocusCoins).',
        high_completion_group: '{groupName} הגיעה ל-{ratePct}% השלמה ({completed} משימות הושלמו).',
        low_engagement_members: '{count} מתוך {total} משתתפים היו ללא מפגשי מיקוד או עדכוני משימות.',
        interruption_spike: '{interruptions} הפרעות תועדו על פני {sessions} מפגשי מיקוד.',
        break_balance: '{breakCount} הפסקות התרעננות הושלמו ({ratioPct}% יחס הפסקות למפגשים).',
      },
      refreshBtn: 'רענון',
    },
    subscriptions: {
      heading: 'ניהול מנויים וחוזים',
      subheading:
        'שליטה מסחרית מלאה, אכיפת גישה, היסטוריית תשלומים ודוחות הכנסות SaaS עבור כלל החברות והעסקים במערכת.',
      ownerTagline: 'בעל החברה הראשית · בקרת מנויים והרשאות',
      permissionTitle: 'גישה לבעל החברה הראשית בלבד',
      permissionBody:
        'רק בעל החברה הראשית (מנהל-על) רשאי לצפות בדוחות מנויים, ליצור חוזים או לשנות גישת חברות.',
      createBtn: '+ מנוי חדש',
      checkExpirationsBtn: 'בדיקת פקיעות והתראות',
      checkCompletedNotice: 'בדיקת חוזים שפגו, ביטולים מתוזמנים והתראות 30/14/7 ימים הושלמה.',
      periodMonthly: 'חודשי',
      periodQuarterly: 'רבעוני',
      periodYearly: 'שנתי',
      searchPlaceholder: 'חיפוש עסק, מנהל, דוא״ל, טלפון או תוכנית...',
      filterAll: 'הכל',
      filterActive: 'פעילים',
      filterSuspended: 'מושעים',
      filterExpired: 'פגי תוקף',
      filterCancelled: 'מבוטלים',
      filterPendingPayment: 'ממתינים לתשלום',
      filterEndingSoon: 'מסתיימים בקרוב (עד 30 יום)',
      kpiActiveBusinesses: 'ארגונים פעילים',
      kpiSuspended: 'מושעים',
      kpiExpired: 'פגי תוקף',
      kpiEndingSoon: 'מסתיימים בקרוב',
      kpiNewSubs: 'מנויים חדשים',
      kpiRenewalRate: 'שיעור חידוש',
      kpiCancellationRate: 'שיעור ביטול',
      kpiMrr: 'הכנסה חודשית חוזרת',
      kpiArr: 'הכנסה שנתית חוזרת',
      kpiMonthlyRevenue: 'גבייה חודשית בפועל',
      kpiAnnualRevenue: 'גבייה שנתית בפועל',
      kpiOutstandingPayments: 'יתרות פתוחות לגבייה',
      chartCustomerGrowth: 'צמיחת לקוחות לאורך זמן',
      chartRevenueOverTime: 'הכנסות שנגבו מול הכנסה חוזרת',
      chartStatusBreakdown: 'התפלגות מנויים לפי סטטוס',
      chartActiveBusinesses: 'ארגונים פעילים',
      chartNewSubs: 'מנויים חדשים',
      chartCollectedRevenue: 'הכנסה שנגבתה',
      chartMrr: 'הכנסה חודשית חוזרת',
      chartEmpty: 'אין עדיין נתוני מנויים זמינים.',
      colBusiness: 'חברה / עסק',
      colAdmin: 'מנהל ופרטי קשר',
      colPlan: 'תוכנית ומחזור חיוב',
      colPrice: 'מחיר / יתרה',
      colUsers: 'משתמשים / מושבים',
      colDates: 'תקופת החוזה',
      colStatus: 'סטטוס',
      colActions: 'פעולות',
      manageBtn: 'ניהול',
      renewBtn: 'חידוש מנוי',
      daysLeftSuffix: 'ימים נותרו',
      expiredDaysAgo: 'פג תוקף',
      autoRenewOn: 'חידוש אוטומטי פעיל',
      autoRenewOff: 'חידוש ידני',
      manualRenewalFlag: 'נדרש אישור ידני',
      blockedBadge: 'הגישה חסומה',
      unpaidBadge: 'חוב פתוח',
      onlineWord: 'מחוברים',
      pendingWord: 'ממתינות',
      remainingWord: 'פנויים',
      overLimitTag: 'חריגה ממכסה',
      approachingTag: 'קרוב למכסה',
      emptyList: 'לא נמצאו מנויים התואמים לסינון זה.',
      tabControls: 'שליטה ותוכנית',
      tabPayments: 'היסטוריית תשלומים',
      tabContracts: 'היסטוריית חוזים',
      tabHistory: 'יומן פעילות מלא',
      controlActionsHeading: 'פעולות שליטה מיידיות במנוי ובגישה',
      activateBtn: 'הפעלת מנוי',
      suspendBtn: 'השעיה מיידית',
      blockAccessBtn: 'חסימת גישה',
      unblockAccessBtn: 'שחרור חסימת גישה',
      cancelBtn: 'ביטול מנוי',
      scheduleCancelBtn: 'תזמון ביטול עתידי',
      endContractBtn: 'סיום חוזה כעת',
      enableAutoRenewBtn: 'הפעלת חידוש אוטומטי',
      disableAutoRenewBtn: 'כיבוי חידוש אוטומטי',
      reactivateBtn: 'הפעלה מחדש של הארגון',
      recordPaymentBtn: 'אישור קבלת תשלום',
      markUnpaidBtn: 'סימון אי-תשלום',
      grantGraceBtn: 'מתן תקופת חסד',
      extendContractBtn: 'הארכת חוזה',
      updatePlanHeading: 'עדכון תוכנית, מחיר ומכסת מושבים',
      savePlanBtn: 'החל שינויי תוכנית',
      lifecycleSettingsHeading: 'מדיניות חיוב ופקיעת תוקף',
      blockWhenUnpaidLabel: 'חסימה אוטומטית של גישת העסק בעת חוב או תשלום ממתין',
      manualRenewalLabel: 'דרישת חידוש ידני לפני הארכת חוזים שפגו',
      expirationNoticesLabel: 'שליחת התראות אוטומטיות 30, 14 ו-7 ימים לפני סיום חוזה',
      gracePeriodDaysLabel: 'ברירת מחדל לתקופת חסד (ימים)',
      saveSettingsBtn: 'שמירת מדיניות',
      scheduleCancelDateLabel: 'תאריך ביטול עתידי',
      graceDaysInputLabel: 'ימי חסד להקצאה',
      extendDaysInputLabel: 'ימים להארכה',
      dangerZoneHeading: 'שמירת נתונים ומחיקה לצמיתות',
      dangerZoneNote:
        'סיום או ביטול מנוי משמרים תמיד את כל המשתמשים, יתרות המטבעות, מפגשי המיקוד, המשימות, קטלוג ההטבות והביקורת. מחיקה לצמיתות מסירה את הארגון ללא אפשרות שחזור.',
      permanentDeleteBtn: 'מחיקה לצמיתות של הארגון',
      createModalTitle: 'יצירת מנוי חדש לחברה',
      createModalSubtitle:
        'הקמת סביבת ארגון מבודדת, חשבון מנהל, תנאי חיוב וחוזה ראשוני.',
      orgNameLabel: 'שם החברה / העסק',
      domainLabel: 'סוג סביבה',
      domainSchoolOpt: 'FOCUS ארגונים (רב-סניפי)',
      domainWorkOpt: 'FOCUS עסקים (חברה / מועדון לקוחות)',
      adminNameLabel: 'שם מנהל הארגון',
      adminEmailLabel: 'דוא״ל מנהל הארגון',
      adminPasswordLabel: 'סיסמה ראשונית',
      contactPhoneLabel: 'טלפון ליצירת קשר',
      planNameLabel: 'שם תוכנית המנוי',
      planTierLabel: 'רמת תוכנית',
      billingCycleLabel: 'מחזור חיוב',
      cycleMonthly: 'חודשי',
      cycleQuarterly: 'רבעוני',
      cycleAnnual: 'שנתי',
      monthlyPriceLabel: 'מחיר חודשי (בדולר)',
      seatLimitLabel: 'מכסת משתמשים',
      startDateLabel: 'תאריך תחילת חוזה',
      endDateLabel: 'תאריך סיום חוזה',
      initialStatusLabel: 'סטטוס פתיחה',
      paymentStatusLabel: 'סטטוס תשלום',
      notesLabel: 'הערות חוזה פנימיות',
      createSubmitBtn: 'הקמת מנוי וארגון',
      renewModalTitle: 'חידוש מנוי והחזרת גישה מלאה',
      renewModalSubtitle:
        'עדכון תאריכי חוזה, מחיר ואישור תשלום תוך שמירה מלאה של 100% מהמשתמשים, היתרות, המשימות, החנות והאנליטיקה.',
      paymentConfirmedLabel: 'התשלום עבור מחזור החידוש אושר והתקבל',
      paymentMethodLabel: 'אמצעי תשלום',
      methodCard: 'כרטיס אשראי ארגוני',
      methodWire: 'העברה בנקאית',
      methodInvoice: 'חשבונית שוטף+30',
      methodManual: 'אישור ידני',
      termsSummaryLabel: 'סיכום תנאי החוזה החדש',
      renewalNoteLabel: 'פירוט / סיבת חידוש ליומן',
      renewSubmitBtn: 'אישור חידוש ושמירת נתונים',
      confirmModalTitle: 'אישור פעולת מנוי',
      confirmReasonLabel: 'נימוק כתוב (נשמר ביומן הבקרה)',
      confirmReasonPlaceholder: 'הזינו סיבה ברורה לביצוע הפעולה...',
      confirmSubmitBtn: 'אישור וביצוע',
      deleteModalTitle: 'מחיקה לצמיתות של ארגון',
      deleteModalWarning:
        'פעולה זו תמחק לצמיתות את כל המשתמשים, יתרות המטבעות, מפגשי המיקוד, קטלוג ההטבות והרשומות התפעוליות של ארגון זה. היסטוריית המחיקה תישמר ביומן.',
      deleteTypeNameLabel: 'הקלידו את שם הארגון המדויק לאישור:',
      deleteReasonLabel: 'נימוק מפורט למחיקה לצמיתות',
      deleteConfirmBtn: 'מחיקה לצמיתות',
      cancelModalBtn: 'ביטול',
      closeBtn: 'סגירה',
      noPayments: 'טרם תועדו תשלומים עבור ארגון זה.',
      noContracts: 'אין עדיין חוזים היסטוריים מתועדים.',
      noHistory: 'טרם נרשמו פעולות ביומן המנוי.',
      invoiceCol: 'חשבונית',
      amountCol: 'סכום',
      methodCol: 'אמצעי',
      paymentDateCol: 'תאריך',
      contractVersionPrefix: 'חוזה מס׳ ',
      contractTermsCol: 'תנאים',
      seatsLabel: 'מושבים',
      previousLabel: 'קודם',
      newLabel: 'חדש',
      blockedScreenTitle: 'הגישה לסביבת החברה מוגבלת כעת',
      blockedScreenSubtitle:
        'הגישה לסביבת העבודה של החברה שלך אינה זמינה כרגע עקב מצב המנוי או התשלום.',
      blockedScreenHelp:
        'יש לפנות למנהל הארגון בבקשה ליצור קשר עם בעל הפלטפורמה של FOCUS Rewards לחידוש או להפעלת המנוי מחדש. כל המשתמשים, היתרות והנתונים שמורים במלואם.',
      blockedSignOutBtn: 'התנתקות / מעבר לחשבון אחר',
      tenantCardHeading: 'מצב מנוי הארגון',
      tenantCardManagedNote: 'מנוהל באופן מרכזי על ידי בעל הפלטפורמה של FOCUS Rewards.',
      tenantCardPlanLabel: 'תוכנית פעילה',
      tenantCardStatusLabel: 'סטטוס מנוי',
      tenantCardSeatsLabel: 'מכסת משתמשים מורשית',
    },
    schoolControl: {
      days: ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'],
      slotTypes: {
        lesson: 'שיעור פעיל',
        break: 'הפסקה',
        free_period: 'שעה חופשית',
        special_activity: 'פעילות מיוחדת',
      },
      gpsStatus: {
        inside: 'מאומת בתוך תחום בית הספר',
        outside: 'מחוץ לגבול הגאוגרפי המאושר',
        permission_denied: 'הרשאת מיקום נדחתה',
        unavailable: 'אות מיקום אינו זמין',
        verified_inside: 'מאומת בשטח הקמפוס',
        paused_unverified: 'מושהה (אימות מיקום מחדש)',
        disconnected_left_radius: 'נותק (יציאה מהטווח)',
        disconnected_permission: 'נותק (אישור/הרשאה)',
        not_required: 'לא נדרש',
      },
      attendance: {
        present: 'נוכח/ת',
        absent: 'חיסור',
        excused: 'מאושר',
        unverified: 'ממתין לבדיקה',
      },
      overrideModes: {
        replace_day: 'החלפת יום לימודים מלא',
        cancel_lessons: 'ביטול לימודים לתאריך',
        add_special_lesson: 'הוספת שיעור / פעילות מיוחדת',
      },
      timetablesHeading: 'ניהול כיתות ומערכות שעות',
      timetablesSubheading:
        'הגדרת מערכות שעות פרטניות לכל כיתה לימים א׳–ש׳, הפסקות, שינויים זמניים לתאריכים, שכפול מערכת ושיוך תלמידים.',
      selectClassLabel: 'כיתה פעילה',
      newClassBtn: 'כיתה ומערכת חדשה',
      newClassModalTitle: 'הקמת כיתה ומערכת שעות חדשה',
      newClassNameLabel: 'שם הכיתה לתצוגה',
      newClassGradeLabel: 'שכבה (לדוגמה: שכבה ז׳)',
      newClassSectionLabel: 'מספר כיתה (לדוגמה: כיתה 1)',
      createClassSubmitBtn: 'יצירת כיתה',
      timetableNameLabel: 'שם מערכת השעות',
      academicTermLabel: 'שנה / תקופה',
      timetableActiveToggle: 'מערכת שעות פעילה',
      saveTimetableBtn: 'שמירה וסנכרון מערכת',
      copyTimetableBtn: 'העתקת מערכת לכיתה',
      copyModalTitle: 'שכפול מערכת שעות לכיתה אחרת',
      copyTargetExistingLabel: 'כיתת היעד',
      copyCreateNewOption: 'יצירת כיתת יעד חדשה',
      copyIncludeOverridesLabel: 'כולל שינויים זמניים לתאריכים',
      confirmCopyBtn: 'העתקה והפעלה',
      periodsCountSuffix: 'שעות לימוד',
      addPeriodBtn: 'הוספת שיעור / הפסקה',
      periodSubjectPlaceholder: 'שם מקצוע או הפסקה',
      periodRoomPlaceholder: 'חדר',
      periodTeacherPlaceholder: 'שם מורה',
      periodStartLabel: 'התחלה',
      periodEndLabel: 'סיום',
      periodTypeLabel: 'סוג',
      pointsEligibleLabel: 'זכאי לנקודות',
      noPeriodsDay: 'לא הוגדרו שעות במערכת ליום זה.',
      removeBtn: 'הסרה',
      overridesHeading: 'שינויים זמניים לפי תאריך',
      overridesSubheading: 'שינוי ימי מערכת, ימי טיול, מבחנים או ביטול לימודים בתאריך מסוים.',
      overrideDateLabel: 'תאריך (YYYY-MM-DD)',
      overrideModeLabel: 'אופן השינוי',
      overrideNotePlaceholder: 'הערה (לדוגמה: יום מדעים)',
      addOverrideBtn: 'הוספת שינוי תאריך',
      noOverridesText: 'אין שינויים זמניים מוגדרים.',
      studentAssignHeading: 'שיוך תלמידים לכיתות',
      studentAssignSubheading:
        'שייכו כל תלמיד לכיתתו כדי שטיימר המיקוד יאמת את השיעורים הפעילים במערכת השעות המתאימה.',
      colStudent: 'תלמיד/ה',
      colAssignedClass: 'כיתה משויכת',
      colConsentStatus: 'אישור מיקום',
      assignClassBtn: 'שיוך לכיתה',
      unassignedClass: 'ללא כיתה משויכת',
      consentConfirmedBadge: 'הסכמה אושרה',
      consentPendingBadge: 'ממתין להסכמה',
      geofenceHeading: 'הגדרות גבול גאוגרפי וכללי אימות מיקום',
      geofenceSubheading:
        'קבעו קואורדינטות מדויקות ורדיוס מאושר לקמפוס. צבירת נקודות חסומה מחוץ לשטח או בזמן הפסקות.',
      geofenceEnabledLabel: 'אכיפת בדיקת מיקום בשטח בית הספר בזמן מפגש לימוד',
      enforceScheduleLabel: 'אכיפת מערכת שעות כיתתית (חסימת הפסקות ושעות חופשיות)',
      requireTeacherAuthLabel: 'חיוב אישור פתיחת שיעור ובדיקת נוכחות מצד המורה',
      parentalConsentReqLabel: 'דרישת אישור והסכמת הורים/תלמיד לשיתוף מיקום בעת שיעור',
      campusNameLabel: 'שם הקמפוס',
      latitudeLabel: 'קו רוחב',
      longitudeLabel: 'קו אורך',
      useBrowserLocationBtn: 'שימוש במיקום הנוכחי בדפדפן',
      radiusMetersLabel: 'רדיוס מאושר לבית הספר',
      radiusPresetsLabel: 'טווחים מהירים לבחירה',
      customRadiusLabel: 'רדיוס מותאם אישית (15–5,000 מ׳)',
      accuracyBufferLabel: 'מרווח דיוק GPS (מ׳)',
      staleTimeoutLabel: 'תוקף אימות מיקום (שניות)',
      retentionHoursLabel: 'שמירת נתוני מיקום זמניים (שעות)',
      consentNoticeLabel: 'נוסח הודעת פרטיות והסכמה',
      saveGeofenceBtn: 'שמירת מדיניות מיקום',
      mapClickHint: 'לחצו על מפת הקמפוס כדי לעדכן את נקודת המרכז או לצפות בטווח השטח המאושר.',
      campusPinLabel: 'מרכז הקמפוס',
      approvedZoneLabel: 'טווח מאושר',
      metersUnit: 'מ׳',
      minutesUnit: 'דק׳',
      hoursUnit: 'שע׳',
      secondsUnit: 'שנ׳',
      gpsSettingsSectionTitle: 'הגדרות מיקום GPS ונוכחות',
      gpsSettingsSectionSubtitle:
        'הגדירו את מיקום בית הספר על גבי המפה, התאימו את רדיוס הגבול המאושר ואכפו כללי נוכחות ואימות בזמן אמת.',
      gpsStatusEnabled: 'אימות GPS פעיל',
      gpsStatusDisabled: 'אימות GPS כבוי',
      schoolAddressLabel: 'כתובת בית הספר',
      addressSearchPlaceholder: 'חיפוש שם מוסד, רחוב או עיר...',
      addressSuggestionsLabel: 'הצעות כתובת',
      noAddressMatches: 'לא נמצאו כתובות תואמות.',
      addressSearchFailed: 'לא ניתן לטעון הצעות כתובת כרגע.',
      zoomInBtn: 'התקרבות',
      zoomOutBtn: 'התרחקות',
      fitBoundaryBtn: 'התאמה לגבול',
      markerDragHint:
        'חפשו כתובת, לחצו על המפה או גררו את סמן בית הספר ומעגל הגבול לעדכון מיקום מדויק.',
      radiusSliderLabel: 'מחוון רדיוס גבול (50–1,000 מ׳)',
      advancedSettingsToggle: 'הגדרות דיוק מתקדמות, שמירת נתונים והודעת פרטיות',
      gpsSettingsAuditHeading: 'יומן שינויים בהגדרות GPS',
      noGpsAuditChanges: 'טרם תועדו שינויים בהגדרות המיקום של בית הספר.',
      colAdmin: 'מנהל מבצע',
      colSettingsChange: 'הגדרות קודמות מול חדשות',
      mapsFallbackTitle: 'תצוגת גבול אינטראקטיבית חלופית פעילה',
      mapsMissingKeyNotice:
        'תצוגת המפה המשולבת דורשת הגדרת מפתח דפדפן עבור שירותי מפות ומקומות עם חיוב פעיל. ניתן להגדיר קואורדינטות מדויקות, לאתר מהדפדפן או ללחוץ על תצוגת הגבול למטה.',
      mapsAuthErrorNotice:
        'אימות שירות המפות נכשל. יש לבדוק תקינות מפתח, חיוב פעיל והרשאות דומיין. עריכת הגבול והרדיוס ממשיכה לפעול כרגיל למטה.',
      lastUpdatedMetaLabel: 'עדכון אחרון',
      immediateSyncHint: 'כל שינוי חל מיידית על מפגשי למידה פעילים של תלמידים ובדיקות הנוכחות.',
      gpsSettingsShortBadge: 'הגדרות GPS',
      gpsQuickCardTitle: 'הגדרות מיקום GPS ונוכחות של בית הספר',
      gpsQuickCardManageBtn: 'ניהול הגדרות GPS',
      orgProfileGpsBtn: 'פתיחת הגדרות GPS',
      campusLocationLabel: 'מיקום וכתובת בית הספר',
      verificationStatusLabel: 'אימות GPS',
      boundaryRadiusLabel: 'רדיוס מאושר',
      schoolOrgProfileHeading: 'פרופיל ארגון בית הספר',
      schoolOrgProfileSubheading:
        'ניהול פרטי בית הספר, סיכום המנוי הפעיל והגדרות מיקום GPS ונוכחות.',
      inlineEditGpsBtn: 'עריכת GPS ומפה כאן',
      hideInlineGpsBtn: 'סגירת עריכה מהירה',
      gpsSavedSuccess: 'הגדרות מיקום ה-GPS והנוכחות נשמרו עבור בית ספר זה.',
      adminQuickBannerSignedInAs: 'מחובר/ת כמנהל/ת בית ספר',
      adminQuickBannerOpenDashboard: 'פתיחת לוח בקרה למנהל בית הספר',
      adminQuickBannerOpenGps: 'פתיחת הגדרות GPS',
      monitoringHeading: 'מוקד ניטור מיקום, שיעורים ונוכחות בזמן אמת',
      monitoringSubheading:
        'מעקב אחר מפגשים פעילים ומאומתים, ניתוקים ביציאה מהרדיוס, נוכחות תלמידים וניסיונות חסומים.',
      periodDaily: 'יומי',
      periodWeekly: 'שבועי',
      allClassesOption: 'כל הכיתות',
      refreshBtn: 'רענון נתונים',
      kpiActiveSessions: 'מפגשים פעילים',
      kpiVerifiedInside: 'מאומתים בקמפוס',
      kpiLeftRadius: 'חריגות גבול',
      kpiAutoDisconnected: 'ניתוקים אוטומטיים',
      kpiUnauthorizedAttempts: 'ניסיונות חסומים',
      kpiGpsFailures: 'כשלי מיקום / הרשאה',
      kpiAttendanceVerified: 'נוכחות מאומתת',
      kpiVerifiedMinutes: 'דקות לימוד מאומתות',
      liveCampusMapTitle: 'מפת מצב גבול בית הספר',
      liveCampusMapSubtitle: 'תצוגת היסט במטרים ממרכז הקמפוס (ללא שמירת מעקב רציף)',
      classBreakdownTitle: 'פעילות וצבירה לפי כיתות',
      classBreakdownSubtitle: 'דקות למידה מאומתות מול ניסיונות חסומים',
      activeSessionsTitle: 'מפגשי למידה פעילים כעת',
      noActiveSessionsText: 'אין מפגשי למידה פעילים כרגע.',
      attendanceRecordsTitle: 'פתיחת שיעורים ואישורי נוכחות מורים',
      noAttendanceRecordsText: 'טרם תועדו בדיקות נוכחות לשיעורים.',
      gpsLogsTitle: 'יומן בקרת מיקום וניסיונות לא מאושרים',
      noGpsLogsText: 'אין אירועי מיקום או חסימות בטווח שנבחר.',
      colTime: 'שעה',
      colLesson: 'שיעור',
      colGpsState: 'מצב מיקום',
      colDistance: 'מרחק',
      colDuration: 'משך',
      colTeacher: 'מורה',
      colPresentCount: 'נוכחים',
      colEvent: 'אירוע',
      colDetails: 'פירוט',
      colDisconnectedCount: 'ניתוקים',
      colUnauthorizedCount: 'חסימות',
      teacherLiveHeading: 'ניהול שיעור פעיל ואימות נוכחות',
      teacherLiveSubheading:
        'פתחו ואשרו שיעור פעיל לצבירת נקודות, סמנו נוכחות תלמידים, או עצרו מפגשים פעילים מיידית.',
      selectLessonClassLabel: 'בחירת כיתה',
      scheduledPeriodLabel: 'משבצת במערכת',
      customSubjectLabel: 'נושא שיעור להפעלה',
      startAuthorizeLessonBtn: 'פתיחה ואישור שיעור חי',
      liveNowBadge: 'שיעור פעיל ומאושר',
      saveAttendanceBtn: 'שמירת נוכחות',
      endLessonBtn: 'סיום שיעור',
      cancelLessonBtn: 'ביטול שיעור',
      cancelReasonPlaceholder: 'סיבת סיום או ביטול (רשות)',
      suspiciousReportTitle: 'דיווח על פעילות חשודה',
      suspiciousStudentOptional: 'תלמיד/ה (אופציונלי)',
      allStudentsOption: 'כלל הכיתה / כללי',
      suspiciousReasonPlaceholder: 'תארו חריגת מיקום או ניסיון עקיפה...',
      submitSuspiciousBtn: 'שליחת דיווח',
      noClassStudentsText: 'אין תלמידים משויכים לכיתה זו.',
      studentScheduleTitle: 'הכיתה שלך ומערכת השעות להיום',
      schoolClockLabel: 'שעון בית הספר',
      todayTimetableLabel: 'שיעורי היום',
      noClassesToday: 'אין שיעורים מתוכננים להיום.',
      currentSlotLabel: 'משבצת נוכחית',
      noCurrentSlotText: 'מחוץ לשעות השיעורים במערכת — לא ניתן לצבור מטבעות כעת.',
      breakNoPointsBanner: 'זמן הפסקה או שעה חופשית — צבירת הנקודות חסומה עד השיעור הבא.',
      teacherAuthWaitingBanner: 'ממתין למורה שיפתח ויאשר את השיעור החי בכיתה.',
      attendanceBlockedBanner: 'נדרש אימות נוכחות פעיל כנוכח/ת מצד המורה.',
      verifiedLessonReadyBanner: 'הכיתה והשיעור מאושרים — ניתן ללמוד ולצבור מטבעות בתוך תחום בית הספר.',
      gpsCardTitle: 'אימות מיקום בשטח בית הספר',
      verifyGpsBtn: 'אימות מיקום בבית הספר',
      verifyingGpsBtn: 'מאמת מיקום...',
      consentCheckboxPrefix: 'אני מאשר/ת הודעת פרטיות מיקום:',
      distanceFromCampusLabel: 'מרחק ממרכז הקמפוס',
      approvedRadiusLabel: 'רדיוס מאושר',
      gpsAccuracyLabel: 'דיוק מדידה',
      lastCheckedLabel: 'בדיקה אחרונה',
      notCheckedYet: 'טרם אומת מיקום',
      gpsDisconnectedAlertTitle: 'מפגש הלמידה נותק אוטומטית',
      gpsDisconnectedExitMsg:
        'יצאת אל מחוץ לגבול השטח המאושר של בית הספר. המפגש נעצר מיידית עם 0 נקודות ממתינות. יש לחזור לקמפוס ולאמת מיקום מחדש.',
      gpsDisconnectedPermissionMsg:
        'הרשאת המיקום נדחתה או בוטלה. יש לאפשר שירותי מיקום בדפדפן ולאמת מחדש בשטח הקמפוס.',
      gpsDisconnectedUnavailableMsg:
        'אות המיקום אינו זמין כרגע. יש לוודא זמינות שירותי מיקום במכשיר ולאמת מחדש בקמפוס.',
      gpsDisconnectedSuspiciousMsg:
        'זוהתה קפיצת מיקום חריגה והמפגש נעצר מטעמי בטיחות. יש לבצע אימות מיקום מחדש בקמפוס.',
      gpsDisconnectedTeacherMsg: 'המורה סיים/ה או ביטל/ה את השיעור הפעיל.',
      gpsDisconnectedTimetableMsg: 'זמן השיעור במערכת השעות הסתיים והצבירה נעצרה אוטומטית.',
      reverifyToContinueHint: 'אמתו מיקום בתוך בית הספר כדי לפתוח מפגש למידה חדש.',
    },
    roles: {
      'school:student': 'חבר/ת צוות',
      'school:teacher': 'מנהל/ת צוות',
      'school:branch_admin': 'מנהל/ת סניף',
      'school:admin': 'מנהל/ת ארגון',
      'work:employee': 'עובד/ת',
      'work:customer': 'לקוח/ת מועדון',
      'work:manager': 'מנהל/ת צוות',
      'work:branch_admin': 'מנהל/ת סניף',
      'work:owner': 'בעל/ת עסק',
      'work:admin': 'מנהל/ת מערכת עסקית',
      'platform:platform_admin': 'מנהל/ת על',
    },
  },
  ka: {
    nav: {
      store: 'თანამშრომელთა ბენეფიტების ცენტრი',
      teacher: 'გუნდური ოპერაციები',
      groupPortal: 'ჯგუფის პორტალი',
      loyalty: 'ლოიალობის კლუბი',
      admin: 'ადმინ ცენტრი',
      superAdmin: 'სუპერ ადმინი',
      subscriptions: 'გამოწერების მართვა',
      darkMode: 'მუქი თემა',
      lightMode: 'ნათელი თემა',
      notifications: 'შეტყობინებები',
      markAllRead: 'ყველას წაკითხულად მონიშვნა',
      noNotifications: 'ახალი შეტყობინებები არ არის.',
      installApp: 'აპის ინსტალაცია',
      installedApp: 'დაინსტალირებულია',
      signOut: 'გასვლა',
      primaryNavAria: 'მთავარი ნავიგაცია',
      mobileNavAria: 'მობილური ნავიგაცია',
    },
    pwa: {
      offlineTitle: 'ოფლაინ რეჟიმი აქტიურია',
      offlineSubtitle: 'ქეშირებული ინტერფეისი მზადაა — სინქრონიზაცია ავტომატურად განახლდება.',
      installCta: 'დააინსტალირეთ FOCUS აპი',
      iosModalTitle: 'ინსტალაცია iPhone / iPad-ზე',
      iosStep1: '1. დააჭირეთ Share ღილაკს Safari-ში.',
      iosStep2: '2. აირჩიეთ "Add to Home Screen".',
      iosStep3: '3. დააჭირეთ "Add" სრულეკრანიანი აპისთვის.',
      gotIt: 'გასაგებია',
      notificationsTitle: 'შეტყობინებების უფლება',
      notificationsEnable: 'ჩართვა',
      notificationsEnabled: 'შეტყობინებები ჩართულია',
      notificationsBlocked: 'დაბლოკილია ბრაუზერში',
      nativeRoadmapTitle: 'App Store და Google Play შეფუთვა',
      nativeRoadmapBody: 'მზადაა PWA რეჟიმში დასაყენებლად და შემდგომი მობილური შეფუთვისთვის.',
    },
    auth: {
      modalTitle: 'FOCUS Rewards წვდომის პორტალი',
      closeAria: 'დახურვა',
      signInTab: 'შესვლა',
      registerTab: 'რეგისტრაცია',
      forgotTab: 'პაროლის აღდგენა',
      rolesTab: 'როლების გადართვა',
      setupTab: 'საწყისი დაყენება',
      inviteTab: 'მოწვევის მიღება',
      emailLabel: 'სამუშაო ელფოსტა',
      emailPlaceholder: 'name@company.io',
      passwordLabel: 'პაროლი',
      passwordMinPlaceholder: 'მინ. 8 სიმბოლო (ასოები და ციფრები)',
      displayNameLabel: 'სახელი და გვარი',
      displayNamePlaceholder: 'მარიამ ბერიძე',
      roleSelectLabel: 'როლი',
      orgSelectLabel: 'კომპანია',
      orgNameLabel: 'ორგანიზაციის სახელი',
      setupOrgPlaceholder: 'Acme Enterprise',
      setupSubtitle:
        'შექმენით პირველი პლატფორმის ადმინისტრატორი და მთავარი ორგანიზაცია FOCUS Rewards-ის გასაშვებად.',
      setupSubmitBtn: 'პლატფორმის ინიციალიზაცია',
      inviteTokenLabel: 'ერთჯერადი მოწვევის კოდი',
      inviteTokenPlaceholder: 'ჩასვით მოწვევის კოდი',
      inviteActivateBtn: 'პაროლის დაყენება და გააქტიურება',
      inviteSubtitle:
        'შეიყვანეთ ორგანიზაციის ერთჯერადი მოწვევის კოდი და დააყენეთ ძლიერი პაროლი.',
      forgotLink: 'დაგავიწყდათ პაროლი?',
      recoveryEmailHint:
        'მოითხოვეთ ერთჯერადი აღდგენის კოდი. აქტიური ანგარიშის შემთხვევაში კოდი გაიცემა დადასტურებული არხით ან ადმინისტრატორის მეშვეობით.',
      sendRecoveryCode: 'კოდის მოთხოვნა',
      recoveryCodeLabel: 'აღდგენის კოდი (6 ციფრი)',
      newPasswordLabel: 'ახალი პაროლი',
      resetPasswordBtn: 'პაროლის განახლება',
      resetSuccess: 'პაროლი განახლდა!',
      resetErrorFallback: 'პაროლის განახლება ვერ მოხერხდა.',
      securitySubtitle: 'საწარმოო სესიების უსაფრთხოება და ერთჯერადი მოწვევები.',
      rolePickerSubtitle: 'შეამოწმეთ კორპორაციული როლები მხოლოდ დეველოპმენტ რეჟიმში.',
      registerRoleStudent: 'გუნდის წევრი',
      registerRoleTeacher: 'გუნდის მენეჯერი',
      registerRoleEmployee: 'თანამშრომელი',
      registerRoleCustomer: 'ლოიალური მომხმარებელი',
      onboardingTitle: 'კეთილი იყოს თქვენი მობრძანება FOCUS Rewards-ში',
      onboardingSubtitle: 'დაგეგმეთ ფოკუს ბლოკები, დააგროვეთ მონეტები და მიიღეთ ჯილდოები.',
      onboardingStartBtn: 'დაშბორდზე გადასვლა',
    },
    dashboard: {
      lifetimeLabel: 'სულ დაგროვილი',
      levelPrefix: 'საფეხური',
      goalShortPrefix: 'მიზანი:',
      minuteShort: 'წთ',
      dayShort: 'დღ',
      activeChallengesTitle: 'ფოკუსის მიზნები',
      viewStoreCta: 'თანამშრომელთა ბენეფიტების ცენტრი',
      consistencyCircleTitle: 'გუნდური აღიარება (არასავალდებულო)',
      consistencyCircleSubtitle: 'სტაბილური ჩვევებისა და თანმიმდევრულობის აღნიშვნა ორგანიზაციაში',
      youBadge: 'თქვენ',
      thisWeekSuffix: 'ამ კვირაში',
      emptyChallenges: 'აქტიური ფოკუსის მიზნები ჯერ არ არის გამოქვეყნებული.',
    },
    focus: {
      coinPerMinLabel: 'მონეტა/წთ',
      coinPerMinPluralLabel: 'მონეტა/წთ',
      preset1m: '1 წთ',
      preset15m: '15 წთ',
      preset25m: '25 წთ პომოდორო',
      preset45m: '45 წთ ღრმა',
      minuteShort: 'წთ',
      secondShort: 'წმ',
      coinsLabel: 'FocusCoins',
      validatedTimeLabel: 'დამოწმებული დრო',
      interruptionAlertTitle: 'დაფიქსირდა ფოკუსის შეწყვეტა',
      interruptionDetectedPause:
        'თქვენ გახვედით ფოკუს ეკრანიდან. ტაიმერი დაპაუზდა და გარე დრო გამოირიცხა.',
      interruptionGraceNotice:
        'სწრაფი დაბრუნება საშეღავათო ფანჯარაში — დარღვევა არ ჩაითვალა, გარე დრო გამოირიცხა.',
      interruptionAutoResumed:
        'შეწყვეტა დაფიქსირდა პოლიტიკის მიხედვით; გარე დრო გამოირიცხა.',
      interruptionAutoClosed:
        'სესია დაიხურა დასაშვები შეწყვეტების ლიმიტის გადაჭარბების გამო.',
      awayDurationLabel: 'არყოფნის ხანგრძლივობა (გამორიცხული)',
      occurredAtLabel: 'გასვლის დრო',
      interruptionsCountLabel: 'შეწყვეტები',
      excludedUnverifiedLabel: 'გამორიცხული არადამოწმებული დრო',
      resumeFocusBtn: 'ფოკუსის გაგრძელება',
      dismissBtn: 'გასაგებია',
      policyActiveLabel: 'აქტიური შეწყვეტის პოლიტიკა',
      policyPauseRegisterDesc: 'პაუზა + შეწყვეტის რეგისტრაცია',
      policyPauseOnlyDesc: 'მხოლოდ ტაიმერის პაუზა',
      policyRegisterOnlyDesc: 'რეგისტრაცია და დროის გამორიცხვა',
      platformGuardBtn: 'მოწყობილობის დეტექციის შესაძლებლობები',
      platformGuardTitle: 'შეწყვეტის ჭკვიანი დეტექცია მოწყობილობების მიხედვით',
      platformGuardSubtitle:
        'როგორ იცავს FOCUS დამოწმებულ ფოკუს დროს ბრაუზერში, Android-ზე და iPhone-ზე.',
      webPwaCapLabel: 'ვები და დაინსტალირებული აპი (აქტიურია აქ)',
      webPwaCapDesc:
        'აფიქსირებს ჩანართის ან აპის შეცვლას, ფანჯრის დახურვასა და ქსელის გაწყვეტას, და ავტომატურად აღადგენს აქტიურ სესიას გადატვირთვისას.',
      androidCapLabel: 'Android აპლიკაცია (არასავალდებულო)',
      androidCapDesc:
        'უზრუნველყოფს ფონურ გადასვლაზე რეაგირებას, შემომავალი ზარების და ეკრანის დაბლოკვის ამოცნობას Android მოწყობილობებზე.',
      iosCapLabel: 'iPhone / iOS აპლიკაცია (არასავალდებულო)',
      iosCapDesc:
        'უზრუნველყოფს ფონურ რეჟიმში გადასვლის, აქტიური ზარებისა და Apple Screen Time ფოკუს დაცვის მხარდაჭერას.',
      verifiedLimitationNote:
        'ბრაუზერი აფიქსირებს ჩანართის/ეკრანის დატოვებას, მაგრამ ვერ ასახელებს გარე აპს.',
      noUnverifiedCoinsNote:
        'სერვერით დამოწმებული დრო: ფოკუს ეკრანის გარეთ გატარებული დრო არასდროს აგროვებს FocusCoins-ს.',
      modeFocusLabel: 'ღრმა ფოკუსი',
      modeShortBreakLabel: 'მოკლე შესვენება (5წთ)',
      modeLongBreakLabel: 'გრძელი შესვენება (15წთ)',
      breakZeroCoinsNote: 'შესვენების ტაიმერი განტვირთვისთვისაა და აგროვებს 0 FocusCoins-ს.',
      linkTaskLabel: 'ფოკუს სესიის მიბმა დავალებაზე',
      linkTaskNoneOption: 'თავისუფალი ფოკუს სესია',
      monthlyStatsHeading: 'თვის ფოკუს აქტივობა',
      sessionsThisMonthLabel: 'სესიები ამ თვეში',
      minutesThisMonthLabel: 'წუთები ამ თვეში',
      recentSessionsHeading: 'ბოლო სესიები და შესვენებები',
      colSessionDate: 'თარიღი',
      colSessionType: 'რეჟიმი',
      colSessionDuration: 'დამოწმებული დრო',
      colSessionStatus: 'სტატუსი',
      colSessionCoins: 'მონეტა',
      emptySessionsHistory: 'ფოკუს ან შესვენების სესიები ჯერ არ არის.',
    },
    store: {
      heading: 'თანამშრომელთა ბენეფიტების ცენტრი',
      subheading: 'ფინანსური ბონუსები, კვება, დროის მოქნილობა, კეთილდღეობა, ტექნიკა და პროფესიული განვითარება.',
      searchPlaceholder: 'ძიება ბენეფიტებსა და კატეგორიებში...',
      filterAll: 'ყველა ბენეფიტი',
      filterFeatured: 'რჩეული',
      filterExclusive: 'ექსკლუზიური',
      filterOrg: 'დამსაქმებლის ბენეფიტი',
      filterPreview: 'პარტნიორი ვაუჩერები',
      filterPopular: 'პოპულარული',
      filterNew: 'ახალი',
      filterLimited: 'შეზღუდული',
      categoryAll: 'ყველა კატეგორია',
      recommendedHeading: 'რეკომენდებული კორპორაციული ბენეფიტები',
      inStockSuffix: 'ხელმისაწვდომია',
      outOfStock: 'მიუწვდომელია',
      redeemNow: 'ბენეფიტის მოთხოვნა',
      viewDetails: 'დეტალები',
      confirmRedeemTitle: 'ბენეფიტის მოთხოვნის დადასტურება',
      confirmRedeemBody: 'FocusCoins ჩამოიჭრება ბალანსიდან და მოთხოვნა გადაეცემა HR გუნდს შესასრულებლად.',
      confirmButton: 'ბენეფიტის დადასტურება',
      receiptTitle: 'ბენეფიტის მოთხოვნა დარეგისტრირდა',
      receiptCodeLabel: 'ბენეფიტის კოდი',
      receiptStatusNote: 'სტატუსს იხილავთ მოთხოვნილი ბენეფიტების ისტორიაში.',
      purchaseHistoryHeading: 'მოთხოვნილი ბენეფიტები და სტატუსი',
      emptyCatalog: 'ფილტრით ბენეფიტები ვერ მოიძებნა.',
      emptyPurchases: 'ჯერ არ გაქვთ მოთხოვნილი ბენეფიტები.',
      needMoreCoins: 'საჭიროა კიდევ',
      earnMoreLink: 'დაიწყეთ ფოკუს სესია',
      coinsUnit: 'FocusCoins',
      balanceAfterLabel: 'ბალანსი მოთხოვნის შემდეგ:',
      liveFulfillmentLabel: 'დამსაქმებლის ბენეფიტი',
      previewFulfillmentLabel: 'მესამე მხარის ვაუჩერი',
      catalogScopeNote:
        'FocusCoins არის შიდა აღიარების ქულები და არა რეალური ფული. ფინანსური და დროის მოქნილობის ბენეფიტები საჭიროებს ბიზნესის მფლობელის დადასტურებას.',
      exclusiveLabel: 'ექსკლუზიური',
      termsLabel: 'უფლებამოსილებისა და გაცემის პირობები',
      expiresLabel: 'ვადა',
      noExpirationLabel: 'უვადო',
      availabilityLabel: 'ხელმისაწვდომობა',
      manageCatalogCta: 'ბენეფიტების კატალოგის მართვა',
      clearFiltersBtn: 'ფილტრების გასუფთავება',
      perUserLimitBadge: 'ლიმიტი {n}/თანამშრომელზე',
      scheduledForPrefix: 'ხელმისაწვდომია',
      limitReachedBtn: 'ლიმიტი ამოიწურა',
    },
    teacher: {
      heading: 'გუნდური ოპერაციების პორტალი',
      subheading: 'თანამშრომელთა აღიარება, გუნდები და გამოწვევები კონფიდენციალობის სრული დაცვით.',
      privacyBanner: 'კონფიდენციალობის დაცვა აქტიურია: მენეჯერები ხედავენ მხოლოდ გუნდის აგრეგირებულ პროგრესსა და ბალანსს.',
      rosterTitle: 'გუნდის სია და აღიარება',
      colMember: 'თანამშრომელი',
      colCohort: 'გუნდი',
      colStreakLevel: 'სერია / დონე',
      colBalance: 'ბალანსი',
      colActions: 'ქმედებები',
      generalCohort: 'საერთო გუნდი',
      participantsLabel: 'მონაწილე',
      weeklyCohortSuffix: 'კვირაში',
      goalSuffix: 'მიზანი',
      awardPointsCta: '+ ქულების მინიჭება',
      deductPointsCta: '- ქულების გამოკლება',
      modalAwardTitle: 'მონეტების მინიჭება',
      modalDeductTitle: 'მონეტების გამოკლება (მიზეზი სავალდებულოა)',
      amountLabel: 'რაოდენობა',
      reasonLabel: 'მიზეზი',
      reasonPlaceholderAward: 'მაგ: პროექტის ფოკუსირებული შესრულება',
      reasonPlaceholderDeduct: 'მაგ: კორექცია (სავალდებულო)',
      reasonRequiredHint: 'გამოკლებისას მიზეზის მითითება სავალდებულოა.',
      submitPointsBtn: 'დადასტურება',
      cancelBtn: 'გაუქმება',
      classroomsTitle: 'დეპარტამენტები და გუნდები',
      newClassroomPlaceholder: 'მაგ: ინჟინერია · Backend',
      createClassroomBtn: 'გუნდის დამატება',
      challengesTitle: 'გუნდური გამოწვევები',
      newChallengeTitle: 'ახალი გამოწვევა',
      challengeTitleLabel: 'სათაური',
      challengeDescLabel: 'აღწერა',
      challengeTargetLabel: 'მიზანი',
      challengeRewardLabel: 'ჯილდო (მონეტა)',
      cadenceDaily: 'დღიური',
      cadenceWeekly: 'კვირის',
      cadenceSpecial: 'სპეციალური',
      publishChallengeBtn: 'გამოქვეყნება',
      storeManagerTitle: 'გუნდის ჯილდოების მოთხოვნები',
      redemptionsQueueTitle: 'თანამშრომელთა მომლოდინე გამოსყიდვები',
      approveBtn: 'დამტკიცება',
      readyBtn: 'მზადაა ასაღებად',
      fulfillBtn: 'გაცემულია',
      rejectBtn: 'უარყოფა და დაბრუნება',
      cancelRedemptionBtn: 'გაუქმება და დაბრუნება',
      activityLogTitle: 'ქულების ისტორია',
      exportCsvBtn: 'CSV ექსპორტი',
      exportJsonBtn: 'JSON ექსპორტი',
      handledByLabel: 'დაამუშავა:',
      balanceInlinePrefix: 'ბალანსი:',
      classroomScopeNotice:
        'შეზღუდული წვდომა: ხედავთ მხოლოდ თქვენზე მიმაგრებულ დეპარტამენტებს, გუნდებს ან ფილიალებს.',
      emptyRoster: 'თქვენს ჯგუფებში წევრები ჯერ არ არიან.',
      emptyClassrooms: 'გუნდები ჯერ არ შექმნილა.',
      emptyChallenges: 'გამოწვევები ჯერ არ გამოქვეყნებულა.',
      emptyRedemptions: 'დამტკიცების მოლოდინში მოთხოვნები არ არის.',
      emptyActivity: 'ქულების ისტორია ჯერ ცარიელია.',
      assistanceHeading: 'მხარდაჭერის საჭიროების მქონე წევრები',
      assistanceSubheading: 'თქვენი გუნდის წევრები ვადაგადაცილებული დავალებებით ან 0 ფოკუს წუთით.',
      colOverdueTasks: 'ვადაგადაცილებული',
      colRecentMinutes: 'ბოლო ფოკუსი (30დ)',
      emptyAssistance: 'ყველა წევრი გრაფიკშია ვადაგადაცილების გარეშე.',
      pendingTaskApprovalsHeading: 'დამტკიცების მოლოდინში დავალებები',
      emptyTaskApprovals: 'დასამტკიცებელი დავალებები ამჟამად არ არის.',
      scopeBannerPrefix: 'აქტიური არეალი:',
    },
    admin: {
      heading: 'ადმინისტრატორის ცენტრი',
      subheading: 'ანალიტიკა, თანამშრომლები, კორპორაციული ბენეფიტები, რეჟიმი, ვალუტა და აუდიტი.',
      permissionDeniedTitle: 'საჭიროა ადმინისტრატორის უფლებები',
      permissionDeniedBody: 'შედით ადმინისტრატორის ანგარიშით სამართავი პანელის გასახსნელად.',
      tabAnalytics: 'ანალიტიკა',
      tabUsers: 'თანამშრომლები',
      tabStore: 'ბენეფიტების კატალოგი',
      tabRedemptions: 'გამოსყიდვები',
      tabSettings: 'კომპანიის პროფილი',
      tabAudit: 'აუდიტი და ექსპორტი',
      tabTimetables: 'გუნდური განრიგები',
      tabGeofence: 'მდებარეობის წესები',
      tabMonitoring: 'ოპერაციული მონიტორინგი',
      addUserTitle: 'ახალი თანამშრომელი',
      fullNamePlaceholder: 'სრული სახელი',
      emailPlaceholder: 'email@company.io',
      createUserBtn: 'შექმნა',
      colUser: 'მომხმარებელი',
      colRole: 'როლი',
      colCoins: 'მონეტა',
      colStatus: 'სტატუსი',
      colControls: 'მართვა',
      suspendBtn: 'შეჩერება',
      activateBtn: 'გააქტიურება',
      addRewardTitle: 'ახალი ჯილდო',
      rewardTitlePlaceholder: 'ჯილდოს სახელი',
      rewardDescPlaceholder: 'მოკლე აღწერა...',
      coinsFieldLabel: 'მონეტა',
      stockFieldLabel: 'მარაგი',
      createRewardBtn: 'დამატება',
      stockShortLabel: 'მარაგი',
      addFiveStockBtn: '+5 მარაგი',
      editBtn: 'რედაქტირება',
      saveBtn: 'შენახვა',
      deleteBtn: 'წაშლა',
      confirmDeleteItem: 'წავშალოთ ჯილდო?',
      categoryLabel: 'კატეგორია',
      providerLabel: 'წყარო',
      providerOrgOption: 'ორგანიზაციული (აქტიური)',
      providerPartnerOption: 'გარე პარტნიორი',
      providerDemoOption: 'სადემონსტრაციო',
      exclusiveToggleLabel: 'ექსკლუზიური ჯილდო',
      termsPlaceholder: 'გამოყენების პირობები...',
      expiresPlaceholder: 'YYYY-MM-DD',
      hideBtn: 'დამალვა',
      showBtn: 'ჩვენება',
      replaceBtn: 'შეცვლა',
      duplicateBtn: 'დუბლირება',
      storeMgr: {
        centerHeading: 'ჯილდოების მაღაზიის მართვის ცენტრი',
        centerSubheading:
          'სრული კონტროლი ორგანიზაციის კატალოგზე — შექმნა, რედაქტირება, სურათების ატვირთვა, ფასების მართვა, აუდიტორია და ჩანაცვლება.',
        openAddBtn: '+ ახალი ჯილდო',
        closeAddBtn: 'დახურვა',
        searchPlaceholder: 'ძიება კატალოგში...',
        statusAll: 'ყველა სტატუსი',
        statusActive: 'აქტიური',
        statusHidden: 'დამალული',
        statusOutOfStock: 'მარაგი ამოიწურა',
        audienceLabel: 'სამიზნე აუდიტორია',
        audienceAll: 'ყველა მონაწილე',
        audienceStudents: 'მხოლოდ გუნდის წევრები',
        audienceEmployees: 'მხოლოდ თანამშრომლები',
        audienceCustomers: 'მხოლოდ ლოიალური მომხმარებლები',
        classroomAccessLabel: 'დეპარტამენტების / გუნდების წვდომა (ცარიელი = ყველასთვის)',
        classroomAllNote: 'ხელმისაწვდომია ყველა გუნდისთვის',
        imageSectionLabel: 'ჯილდოს ფოტო',
        uploadImageBtn: 'ფოტოს ატვირთვა',
        imageUrlPlaceholder: 'ან ჩასვით სურათის ბმული',
        presetGalleryLabel: 'მზა სურათები',
        customCategoryPlaceholder: 'ან შეიყვანეთ ახალი კატეგორია...',
        pricePresetsLabel: 'სწრაფი ფასები:',
        kpiTotalRewards: 'სულ ჯილდო',
        kpiActiveRewards: 'აქტიური',
        kpiDisabledOrEmpty: 'გამორთული / ცარიელი',
        kpiTotalRedemptions: 'გამოსყიდვები',
        selectedCountLabel: 'არჩეულია',
        selectAllBtn: 'ყველას არჩევა',
        clearSelectionBtn: 'გასუფთავება',
        bulkActivateBtn: 'გააქტიურება',
        bulkDeactivateBtn: 'გამორთვა',
        bulkDeleteBtn: 'წაშლა',
        redeemedCountLabel: 'გამოსყიდული',
        replaceModalTitle: 'ჯილდოს ჩანაცვლება',
        replaceModalHint: 'თიშავს ძველ ჯილდოს ისტორიის შენარჩუნებით და აქვეყნებს ახალს.',
        replacingLabel: 'იცვლება:',
        confirmReplaceBtn: 'ჩანაცვლების გამოქვეყნება',
        changeHistoryHeading: 'კატალოგის ცვლილებები და გამოსყიდვები',
        noHistoryNote: 'ცვლილებები და გამოსყიდვები აქ გამოჩნდება.',
        noMatchingRewards: 'შესაბამისი ჯილდოები ვერ მოიძებნა.',
        uploadedPhotoAttached: 'მორგებული ფოტო ატვირთულია',
        invalidImageError: 'გთხოვთ აირჩიოთ ვალიდური სურათი (PNG, JPG, WEBP).',
        processImageError: 'სურათის დამუშავება ვერ მოხერხდა.',
        archivedFilterLabel: 'არქივი',
        archivedBadge: 'არქივშია',
        archiveBtn: 'არქივში გადატანა',
        restoreBtn: 'აღდგენა',
        perUserLimitLabel: 'ლიმიტი წევრზე (არასავალდებულო)',
        availableFromLabel: 'ხელმისაწვდომია თარიღიდან',
        stockAlertsHeading: 'დაბალი ან ამოწურული მარაგი',
        popularRewardsHeading: 'პოპულარული ჯილდოები',
        lowStockBadge: 'მცირე მარაგი',
      },
      emptyRedemptions: 'ამ ორგანიზაციაში ჯილდოების მოთხოვნები ჯერ არ დაფიქსირებულა.',
      emptyAudit: 'ამ სამუშაო სივრცეში აუდიტის ჩანაწერები ჯერ არ არის.',
      orgNameLabel: 'ორგანიზაციის სახელი',
      ageTierLabel: 'ასაკობრივი გამოცდილების რეჟიმი',
      currencyLabel: 'ვალუტა',
      timezoneLabel: 'დროის სარტყელი',
      tzJerusalem: 'Asia/Jerusalem (GMT+2)',
      tzNewYork: 'America/New_York (EST)',
      tzTbilisi: 'Asia/Tbilisi (GET)',
      tzLondon: 'Europe/London (GMT)',
      pointsPerMinLabel: 'მონეტა წუთში',
      dailyBonusLabel: 'დღის ბონუსი',
      welcomeBonusLabel: 'მისალმების ბონუსი',
      requireDeductReasonLabel: 'მიზეზი სავალდებულოა გამოკლებისას',
      allowSelfRegLabel: 'თვითრეგისტრაციის დაშვება',
      featuresHeading: 'ორგანიზაციის ფუნქციებისა და დავალებების მართვა',
      streaksEnabledLabel: 'ყოველდღიური სერიების ჩვენება მონაწილეებისთვის',
      requireTaskApprovalLabel: 'დავალების დამტკიცება ქულების დარიცხვამდე',
      allowGroupTasksLabel: 'ჯგუფური დავალებების დაშვება',
      interruptionPolicyHeading: 'ჭკვიანი ფოკუსის შეწყვეტის პოლიტიკა',
      policyModeLabel: 'ქმედება აპიდან გასვლისას',
      modePauseRegister: 'პაუზა + რეგისტრაცია (რეკომენდებული)',
      modePauseOnly: 'მხოლოდ პაუზა',
      modeRegisterOnly: 'რეგისტრაცია და გარე დროის გამორიცხვა',
      gracePeriodLabel: 'შეღავათის პერიოდი (წამი)',
      maxInterruptionsLabel: 'მაქს. შეწყვეტა (0 = ულიმიტო)',
      autoCloseExceededLabel: 'სესიის ავტომატური დახურვა ლიმიტისას',
      saveSettingsBtn: 'შენახვა',
      billingHeading: 'გამოწერის და ინფრასტრუქტურის სტატუსი',
      perMonthShort: '/თვე',
      seatsSuffix: 'ადგილი',
      activeDisplayCurrencyLabel: 'აქტიური ვალუტა:',
      auditHeading: 'აუდიტის ჟურნალი',
      exportCsv: 'CSV ჩამოტვირთვა',
      exportJson: 'JSON ჩამოტვირთვა',
      commercialReadinessHeading: 'ღრუბლოვანი და კორპორაციული ინტეგრაციები',
      commercialReadinessSub:
        'აქტიური პლატფორმის არქიტექტურა და არჩევითი კორპორაციული ღრუბლოვანი სერვისები.',
      readinessStatusActiveLocal: 'აქტიური (სერვერი)',
      readinessStatusBrowserOnly: 'ბრაუზერში მხარდაჭერილი',
      readinessStatusNotConfigured: 'არჩევითი დამატება',
      readinessItems: {
        database: 'მართვადი მონაცემთა ბაზა',
        databaseNote: 'სერვერული შენახვა აქტიურია; გაფართოებისთვის შესაძლებელია PostgreSQL-ზე გადაყვანა.',
        auth: 'იდენტობა და SSO',
        authNote: 'HMAC JWT და Scrypt აქტიურია; კორპორაციული SSO მხარდაჭერილია SAML/OAuth-ით.',
        email: 'ელფოსტის მიწოდება',
        emailNote: 'აღდგენის კოდები მუშაობს შიგნით; წარმოებაში უკავშირდება SMTP ან SendGrid სერვისს.',
        push: 'მობილური Push შეტყობინებები',
        pushNote: 'შიდა შეტყობინებები მუშაობს; ფონური Push უკავშირდება FCM/APNs მობილურ აპებში.',
        billing: 'ბილინგი და ინვოისები',
        billingNote: 'ფასების კალკულატორი დაგეგმვისთვისაა; გადახდა და ინვოისები ერთვება გააქტიურებისას.',
        backups: 'ავტომატური ღრუბლოვანი სარეზერვო ასლები',
        backupsNote: 'CSV/JSON ექსპორტი მუშაობს; დაგეგმილი ღრუბლოვანი ასლები ერთვება ჰოსტინგზე.',
      },
    },
    ageTier: {
      label: 'გამოცდილების რეჟიმი',
      elementary: 'მინიმალისტური ფოკუსი',
      secondary: 'დაბალანსებული სივრცე',
      university_adult: 'კორპორაციული რეჟიმი',
      elementaryDesc: 'გამარტივებული ინტერფეისი, დიდი ღილაკები და მკაფიო მითითებები.',
      secondaryDesc: 'დაბალანსებული რეჟიმი პირადი მიზნებით, მეტრიკითა და მაღაზიით.',
      universityAdultDesc: 'პროფესიონალური კომპაქტური ანალიტიკა და პროდუქტიულობის კონტროლი.',
      elementaryGuide: 'აირჩიეთ დრო, შეინარჩუნეთ ფოკუსი და დააგროვეთ FocusCoins გუნდის მიზნებისთვის.',
      overrideLabel: 'პირადი ინტერფეისის რეჟიმი',
      orgDefaultOption: 'კომპანიის პარამეტრის გამოყენება',
    },
    personalAnalytics: {
      heading: 'პირადი პროგრესი და თანმიმდევრულობა',
      subheading: 'შედარება საკუთარ წინა შედეგებთან — სრულად კონფიდენციალურად.',
      verifiedFocusTimeLabel: 'დამოწმებული ფოკუს დრო',
      avgSessionLabel: 'საშუალო სესია',
      interruptionsLabel: 'შეწყვეტები',
      awayTimeLabel: 'გამორიცხული გასვლის დრო',
      dailyGoalPctLabel: 'დღის მიზანი',
      weeklyGoalPctLabel: 'კვირის მიზანი',
      consistencyScoreLabel: 'თანმიმდევრულობა',
      selfComparisonTitle: 'საკუთარ წინა ბაზასთან შედარება',
      selfComparisonSub: 'თქვენი ამ კვირის დამოწმებული წუთები საკუთარ წინა ბაზასთან შედარებით (საჯარო რეიტინგის გარეშე).',
      thisWeekLabel: 'ეს კვირა',
      priorBaselineLabel: 'წინა ბაზა',
      deltaAhead: '+{pct}% წინ წინა ბაზასთან შედარებით',
      deltaBelow: '{pct}% წინა ბაზასთან შედარებით',
      recentRedemptionsTitle: 'ბოლო გამოსყიდვების ისტორია',
      noRedemptionsYet: 'ჯილდოები ჯერ არ გამოგისყიდიათ.',
      tasksCompletedLabel: 'შესრულებული დავალებები',
      tasksPendingLabel: 'მიმდინარე დავალებები',
      tasksOverdueLabel: 'ვადაგადაცილებული',
      goalsAchievedLabel: 'მიღწეული მიზნები',
      coinsEarnedWeekLabel: 'დაგროვილი ამ კვირაში',
      coinsSpentWeekLabel: 'დახარჯული ამ კვირაში',
      streakDisabledNote: 'სერიების თვალთვალი გამორთულია ორგანიზაციის მიერ.',
    },
    orgAnalytics: {
      heading: 'ჯგუფური და ორგანიზაციული ანალიტიკა',
      subheading: 'ანონიმიზებული აგრეგირებული მეტრიკები დამოწმებული სესიებიდან.',
      activeUsers: 'აქტიური წევრები',
      verifiedHours: 'დამოწმებული საათები',
      totalInterruptions: 'შეწყვეტების რაოდენობა',
      avgAwayTime: 'საშუალო გასვლა',
      redemptionsRate: 'შესრულებული / სულ ვაუჩერი',
      participationRate: 'მიზანში მონაწილეობა',
      categoryBreakdownTitle: 'გამოსყიდვები კატეგორიებით',
      weeklyTrendTitle: 'ჯგუფური ფოკუსის ტენდენცია',
      noRedemptionData: 'ამ ჯგუფში გამოსყიდვები ჯერ არ არის.',
      minutesUnit: 'წთ',
      hoursUnit: 'სთ',
      secondsUnit: 'წმ',
      redemptionsCountUnit: 'შეკვეთა',
    },
    loyalty: {
      heading: 'ბიზნეს ლოიალობის კლუბი',
      subheading: 'ციფრული ბარათი, დონეები და ექსკლუზიური შეთავაზებები.',
      clubBrandTitle: 'Meridian ლოიალობის კლუბი',
      cardLabel: 'ციფრული წევრის ბარათი',
      tierLabel: 'დონე',
      lifetimePrefix: 'სულ:',
      targetPrefix: 'მიზანი:',
      checkinBtn: 'ვიზიტის ჩექ-ინი (+20 მონეტა)',
      checkinNote: 'დააგროვეთ მონეტები ყოველ ვიზიტზე.',
      nextTierHint: 'Silver -> Gold (500) -> Platinum (1200)',
      offersHeading: 'შეთავაზებები',
      openFullStore: 'სრული მაღაზია',
      tierBenefitsTitle: 'დონის პრივილეგიები',
      myRedemptionsHeading: 'ჩემი გამოსყიდვები და ვაუჩერები',
      myRedemptionsEmpty: 'ვაუჩერები ჯერ არ არის გამოსყიდული.',
      businessAnalyticsHeading: 'ბიზნეს ჩართულობა',
      silverPerks: '1x მონეტა ვიზიტზე + სეზონური სასმელები',
      goldPerks: '1.5x უიქენდის ბონუსი + პრიორიტეტული მიღება',
      platinumPerks: 'VIP ღონისძიებები და პრემიუმ მოწყობილობები',
      emptyOffers: 'ლოიალობის კლუბში აქტიური შეთავაზებები ჯერ არ არის.',
    },
    superAdmin: {
      heading: 'პლატფორმის მმართველობის კონსოლა',
      subheading: 'ყველა ორგანიზაციის გლობალური მართვა.',
      governanceTagline: 'FOCUS გლობალური მართვა',
      permissionTitle: 'საჭიროა სუპერ ადმინის წვდომა',
      permissionBody: 'აირჩიეთ სუპერ ადმინის პროფილი ორგანიზაციების გლობალური მართვისთვის.',
      totalOrgs: 'ორგანიზაციები',
      totalUsers: 'მომხმარებლები',
      pendingOrders: 'მომლოდინე შეკვეთები',
      mrrLabel: 'თვიური გეგმის ღირებულება',
      switchContextLabel: 'ორგანიზაციის არჩევა',
      openOrgAdmin: 'ადმინ ცენტრის გახსნა',
      globalAuditHeading: 'გლობალური აუდიტი',
      perMonthShort: '/თვე',
      domainSchool: 'განყოფილება',
      domainWork: 'ბიზნესი',
      emptyOrgs: 'პლატფორმაზე ორგანიზაციები ჯერ არ არის რეგისტრირებული.',
      emptyAudit: 'აუდიტის ჩანაწერები ჯერ არ არის.',
      openSubscriptionsBtn: 'გამოწერების მართვის გახსნა',
    },
    profile: {
      appearanceHeading: 'გარეგნობა და საერთაშორისო პარამეტრები',
      displayCurrencyLabel: 'ვალუტა',
      currencies: {
        USD: 'USD — აშშ დოლარი',
        ILS: 'ILS — ისრაელის შეკელი',
        EUR: 'EUR — ევრო',
        GBP: 'GBP — ბრიტანული ფუნტი',
        GEL: 'GEL — ქართული ლარი',
      },
      coinsUnit: 'მონეტა',
      minuteShort: 'წთ',
    },
    landingExtra: {
      heroStatusFocusBlock: '25:00 · კონფიდენციალური ფოკუს ბლოკი',
      badgeNoSurveillance: 'ნულოვანი თვალთვალი',
      badgeRecognition: 'FocusCoins · შიდა არაფულადი აღიარება',
      perMonthIllustrative: '/ თვე',
      perSeatIllustrative: '/ აქტიურ ადგილზე',
      schoolPriceDetail: 'ზრდის პაკეტი + თანამშრომელზე · წლიური გეგმა',
      workPriceDetail: 'საბაზისო ტარიფი + თანამშრომელზე · ლოიალობის მხარდაჭერით',
      perMonthShort: '/ თვე',
      capabilityHeader: 'შესაძლებლობა',
    },
    workModule: {
      overviewSubtitle: 'პირადი სამუშაო მიმოხილვა და გუნდური ტემპი.',
      teamsHeading: 'გუნდები და დეპარტამენტები',
      teamsSubheading: 'აგრეგირებული მონაწილეობა იზოლირებულ კორპორაციულ ერთეულებში.',
      wellbeingHeading: 'სამუშაო კეთილდღეობა',
      wellbeingSubheading: 'ჯანსაღი შესვენებები და ღრმა მუშაობის ბალანსი.',
      insightsHeading: 'ორგანიზაციული ანალიტიკა',
      insightsSubheading: 'გუნდური ტენდენციები, შესვენებები და აქტიური გამოწვევები.',
    },
    notices: {
      signedInAs: 'შესული ხართ როგორც',
      welcomeToFocus: 'კეთილი იყოს თქვენი მობრძანება,',
      switchedTo: 'გადაერთო:',
      preferencesUpdated: 'პარამეტრები განახლდა.',
      sessionStarted: 'ფოკუს სესია დაიწყო.',
      sessionPaused: 'სესია დაპაუზდა.',
      sessionResumed: 'სესია გაგრძელდა.',
      breakLogged: 'ჯანსაღი შესვენება დაფიქსირდა.',
      sessionCompletedZero: 'სესია დასრულდა! დაასრულეთ მინ. 1 წუთი FocusCoins-ის მისაღებად.',
      sessionCompletedCoins: 'სესია დასრულდა! დაგროვდა +{coins} FocusCoins ({minutes} წთ).',
      sessionClosed: 'სესია დაიხურა ჯარიმის გარეშე.',
      redeemedCode: 'გამოსყიდულია "{title}". კოდი: {code}',
      loyaltyCheckinSuccess: '+20 ლოიალობის მონეტა დაემატა!',
      awardedCoins: 'მიენიჭა +{amount} FocusCoins.',
      deductedCoins: 'ჩამოიჭრა {amount} FocusCoins.',
      createdUnit: 'შეიქმნა "{name}".',
      publishedChallenge: 'გამოწვევა "{title}" გამოქვეყნდა.',
      addedReward: '"{title}" დაემატა მაღაზიაში.',
      updatedReward: 'ჯილდო განახლდა.',
      replacedReward: 'შემცვლელი ჯილდო "{title}" გამოქვეყნდა.',
      bulkUpdatedRewards: 'განახლდა {count} ჯილდო.',
      removedReward: 'ჯილდო წაიშალა.',
      redemptionUpdated: 'სტატუსი შეიცვალა: {status}.',
      createdUser: 'ანგარიში შეიქმნა: {name}.',
      updatedUser: 'მომხმარებელი განახლდა.',
      updatedOrg: 'ორგანიზაციის პარამეტრები შენახულია.',
      exportedReport: 'ანგარიში ექსპორტირდა ({filename}).',
      createdTask: 'დავალება "{title}" შეიქმნა.',
      updatedTask: 'დავალების პროგრესი განახლდა.',
      approvedTask: 'დავალება დამტკიცდა და მონეტები დაირიცხა.',
      returnedTask: 'დავალება დაბრუნდა შესწორებისთვის.',
      deletedTask: 'დავალება წაიშალა.',
      createdGoal: 'მიზანი "{title}" შეიქმნა.',
      updatedGoal: 'მიზანი განახლდა.',
      deletedGoal: 'მიზანი წაიშალა.',
    },
    tasksGoals: {
      heading: 'დავალებებისა და მიზნების სივრცე',
      subheading: 'მართეთ პირადი და ჯგუფური დავალებები, დააკავშირეთ ფოკუს სესიებთან და აკონტროლეთ მიზნები.',
      tabTasks: 'დავალებები',
      tabGoals: 'მიზნები',
      filterAll: 'ყველა',
      filterMine: 'პირადი / მოცემული',
      filterGroup: 'ჯგუფური',
      filterOverdue: 'ვადაგადაცილებული',
      filterPendingApproval: 'დამტკიცების მოლოდინში',
      filterCompleted: 'შესრულებული',
      newTaskBtn: '+ ახალი დავალება',
      newGoalBtn: '+ ახალი მიზანი',
      taskTitleLabel: 'დავალების სათაური',
      taskTitlePlaceholder: 'მაგ: Q3 პროდუქტის გეგმის მიმოხილვა',
      taskDescLabel: 'დეტალები',
      taskDescPlaceholder: 'მოკლე ინსტრუქცია...',
      scopeLabel: 'არეალი',
      scopeIndividual: 'ინდივიდუალური',
      scopeGroup: 'ჯგუფური',
      priorityLabel: 'პრიორიტეტი',
      priorityLow: 'დაბალი',
      priorityMedium: 'საშუალო',
      priorityHigh: 'მაღალი',
      priorityUrgent: 'სასწრაფო',
      dueAtLabel: 'ვადა',
      coinRewardLabel: 'ჯილდო (მონეტა)',
      assigneeLabel: 'მონაწილე',
      structureLabel: 'დეპარტამენტი / გუნდი',
      linkGoalLabel: 'მიზანთან კავშირი',
      noGoalOption: 'კავშირის გარეშე',
      requireApprovalToggle: 'დამტკიცება სავალდებულოა ჯილდოს დარიცხვამდე',
      createTaskSubmit: 'დავალების შექმნა',
      goalTitleLabel: 'მიზნის სათაური',
      goalTitlePlaceholder: 'მაგ: 420 დამოწმებული ფოკუს წუთის დაგროვება',
      goalScopePersonal: 'პირადი მიზანი',
      goalScopeGroup: 'ჯგუფური მიზანი',
      goalScopeOrg: 'ორგანიზაციული მიზანი',
      goalTargetLabel: 'სამიზნე მნიშვნელობა',
      goalUnitLabel: 'ერთეული',
      unitMinutes: 'ფოკუს წუთი',
      unitTasks: 'დასრულებული დავალება',
      unitSessions: 'ფოკუს სესია',
      createGoalSubmit: 'მიზნის შექმნა',
      overdueBadge: 'ვადაგადაცილებული',
      focusOnTaskBtn: 'ფოკუსი დავალებაზე',
      submitCompleteBtn: 'გაგზავნა დასამტკიცებლად',
      markDoneBtn: 'დასრულებად მონიშვნა',
      approveBtn: 'დამტკიცება',
      returnBtn: 'დაბრუნება',
      deleteBtn: 'წაშლა',
      linkedMinutesLabel: 'დაკავშირებული ფოკუსი',
      emptyTasks: 'ამ ფილტრით დავალებები ვერ მოიძებნა.',
      emptyGoals: 'აქტიური მიზნები ჯერ არ შექმნილა.',
      groupTasksDisabledNote: 'ჯგუფური დავალებები გამორთულია ორგანიზაციის პარამეტრებში.',
    },
    analyticsCenter: {
      heading: 'ორგანიზაციული ანალიტიკა და ინსაითები',
      subheading: 'რეალური დამოწმებული მეტრიკები სესიებიდან, დავალებებიდან, მიზნებიდან და ჯილდოებიდან.',
      scopedNotice: 'შეზღუდული ანალიტიკა: მონაცემები ასახავს მხოლოდ თქვენს ჯგუფებსა და ფილიალებს.',
      presetToday: 'დღეს',
      presetWeek: '7 დღე',
      presetMonth: '30 დღე',
      presetQuarter: 'კვარტალი',
      presetYear: 'წელი',
      presetCustom: 'პერიოდი',
      fromDateLabel: 'დან',
      toDateLabel: 'მდე',
      allUnitsOption: 'ყველა ჯგუფი / ერთეული',
      allMembersOption: 'ყველა წევრი',
      emptyDataTitle: 'არჩეულ პერიოდში აქტივობა არ ფიქსირდება',
      emptyDataBody: 'ისტორიული მონაცემების სანახავად შეცვალეთ პერიოდი ან ფილტრი.',
      kpiDau: 'დღიური აქტიური (DAU)',
      kpiWau: 'კვირის აქტიური (WAU)',
      kpiMau: 'თვის აქტიური (MAU)',
      kpiActiveMembers: 'აქტიური პერიოდში',
      kpiInactiveMembers: 'არააქტიური პერიოდში',
      kpiTotalMinutes: 'სულ ფოკუს დრო',
      kpiCompletedSessions: 'დასრულებული სესია',
      kpiInterruptedSessions: 'შეწყვეტილი / გაუქმებული',
      kpiAvgSession: 'საშუალო სესია',
      kpiTasksCreated: 'შექმნილი დავალება',
      kpiTasksCompleted: 'დასრულებული დავალება',
      kpiCompletionRate: 'შესრულების მაჩვენებელი',
      kpiOverdueTasks: 'ვადაგადაცილებული',
      kpiGoalsAchieved: 'მიღწეული მიზანი',
      kpiCoinsFlow: 'მონეტა დაგროვილი / დახარჯული',
      kpiRedemptions: 'გამოსყიდვა (გაცემული/სულ)',
      kpiBreakCompliance: 'შესვენების ბალანსი',
      chartFocusOverTime: 'ფოკუს წუთები დროში',
      chartActiveUsers: 'აქტიური წევრები დროში',
      chartTasksCreatedCompleted: 'შექმნილი vs დასრულებული დავალებები',
      chartTaskStatus: 'დავალებების სტატუსი',
      chartFocusByGroup: 'ფოკუს წუთები ჯგუფების მიხედვით',
      chartCompletionByGroup: 'დავალებების შესრულება ჯგუფებით',
      chartCoinsFlow: 'FocusCoins დაგროვილი vs დახარჯული',
      chartPopularRewards: 'ტოპ მოთხოვნადი ჯილდოები',
      chartRedemptionStatus: 'გამოსყიდვის სტატუსები',
      chartDurationDistribution: 'სესიების ხანგრძლივობის განაწილება',
      chartBreakActivity: 'შესვენებების აქტივობა დროში',
      chartWeekdayHeatmap: 'კვირის დღეების ფოკუს აქტივობა',
      weekdayShort: ['კვ', 'ორ', 'სა', 'ოთ', 'ხუ', 'პა', 'შა'],
      insightsHeading: 'მონაცემებზე დაფუძნებული ინსაითები',
      noInsightsNote: 'ამ პერიოდში გამორჩეული ანომალიები არ დაფიქსირებულა.',
      insightTitles: {
        overdue_tasks_rise: 'ვადაგადაცილებული დავალებების ზრდა',
        group_focus_growth: 'დამოწმებული ფოკუს დროის ზრდა',
        popular_reward: 'ყველაზე პოპულარული ჯილდო',
        high_completion_group: 'ლიდერი ჯგუფი შესრულებით',
        low_engagement_members: 'არააქტიური წევრები პერიოდში',
        interruption_spike: 'შეწყვეტების მაღალი სიხშირე',
        break_balance: 'ჯანსაღი შესვენებების ბალანსი',
      },
      insightBodies: {
        overdue_tasks_rise: '{current} ვადაგადაცილებული დავალება (წინა პერიოდში: {previous}).',
        group_focus_growth: '+{growthPct}% ფოკუს ზრდა ({currentMinutes}წთ vs {previousMinutes}წთ).',
        popular_reward: '"{title}" ლიდერობს {count} გამოსყიდვით ({coinsSpent} FocusCoins).',
        high_completion_group: '{groupName}-მ მიაღწია {ratePct}%-ს ({completed} დავალება).',
        low_engagement_members: '{total} წევრიდან {count}-ს არ ჰქონდა ფოკუს ან დავალების აქტივობა.',
        interruption_spike: '{sessions} სესიაში დაფიქსირდა {interruptions} შეწყვეტა.',
        break_balance: 'დასრულდა {breakCount} შესვენება ({ratioPct}% თანაფარდობა).',
      },
      refreshBtn: 'განახლება',
    },
    subscriptions: {
      heading: 'გამოწერების მართვა',
      subheading:
        'კომერციული სასიცოცხლო ციკლის სრული კონტროლი, წვდომის ბლოკირება, გადახდების ისტორია და SaaS ანალიტიკა.',
      ownerTagline: 'კომპანიის მთავარი მფლობელი · კომერციული კონტროლი',
      permissionTitle: 'მხოლოდ კომპანიის მთავარი მფლობელისთვის',
      permissionBody:
        'მხოლოდ მთავარ მფლობელს (სუპერ ადმინს) შეუძლია გამოწერების მართვა და ანალიტიკის ნახვა.',
      createBtn: '+ ახალი გამოწერა',
      checkExpirationsBtn: 'ვადების და შეტყობინებების შემოწმება',
      checkCompletedNotice: 'ვადების, დაგეგმილი გაუქმებებისა და 30/14/7-დღიანი შეხსენებების შემოწმება დასრულდა.',
      periodMonthly: 'თვიური',
      periodQuarterly: 'კვარტალური',
      periodYearly: 'წლიური',
      searchPlaceholder: 'ძიება ბიზნესით, ადმინით, ელფოსტით ან გეგმით...',
      filterAll: 'ყველა',
      filterActive: 'აქტიური',
      filterSuspended: 'შეჩერებული',
      filterExpired: 'ვადაგასული',
      filterCancelled: 'გაუქმებული',
      filterPendingPayment: 'გადახდის მოლოდინში',
      filterEndingSoon: 'მალე იწურება (≤30დ)',
      kpiActiveBusinesses: 'აქტიური ბიზნესები',
      kpiSuspended: 'შეჩერებული',
      kpiExpired: 'ვადაგასული',
      kpiEndingSoon: 'მალე იწურება',
      kpiNewSubs: 'ახალი გამოწერები',
      kpiRenewalRate: 'განახლების კოეფ.',
      kpiCancellationRate: 'გაუქმების კოეფ.',
      kpiMrr: 'თვიური შემოსავალი (MRR)',
      kpiArr: 'წლიური შემოსავალი (ARR)',
      kpiMonthlyRevenue: 'თვიური გადახდები',
      kpiAnnualRevenue: 'წლიური გადახდები',
      kpiOutstandingPayments: 'დაუფარავი ბალანსი',
      chartCustomerGrowth: 'კლიენტების ზრდა დროში',
      chartRevenueOverTime: 'შემოსავალი და MRR დროში',
      chartStatusBreakdown: 'გამოწერები სტატუსით',
      chartActiveBusinesses: 'აქტიური ბიზნესები',
      chartNewSubs: 'ახალი გამოწერები',
      chartCollectedRevenue: 'მიღებული შემოსავალი',
      chartMrr: 'აქტიური MRR',
      chartEmpty: 'გამოწერის მონაცემები ჯერ არ არის.',
      colBusiness: 'კომპანია',
      colAdmin: 'ადმინი და კონტაქტი',
      colPlan: 'გეგმა და ციკლი',
      colPrice: 'ფასი / ბალანსი',
      colUsers: 'მომხმარებლები',
      colDates: 'კონტრაქტის ვადა',
      colStatus: 'სტატუსი',
      colActions: 'მოქმედებები',
      manageBtn: 'მართვა',
      renewBtn: 'განახლება',
      daysLeftSuffix: 'დღე დარჩა',
      expiredDaysAgo: 'ვადაგასულია',
      autoRenewOn: 'ავტო-განახლება ჩართ.',
      autoRenewOff: 'ხელით განახლება',
      manualRenewalFlag: 'საჭიროა დადასტურება',
      blockedBadge: 'წვდომა დაბლოკილია',
      unpaidBadge: 'გადაუხდელია',
      onlineWord: 'ონლაინ',
      pendingWord: 'მოლოდინში',
      remainingWord: 'დარჩა',
      overLimitTag: 'ლიმიტს აჭარბებს',
      approachingTag: 'ლიმიტთან ახლოს',
      emptyList: 'ფილტრს არც ერთი გამოწერა არ შეესაბამება.',
      tabControls: 'მართვა და გეგმა',
      tabPayments: 'გადახდები',
      tabContracts: 'კონტრაქტები',
      tabHistory: 'სრული ისტორია',
      controlActionsHeading: 'დაუყოვნებელი წვდომისა და სტატუსის კონტროლი',
      activateBtn: 'გამოწერის გააქტიურება',
      suspendBtn: 'ბიზნესის შეჩერება',
      blockAccessBtn: 'წვდომის ბლოკირება',
      unblockAccessBtn: 'წვდომის აღდგენა',
      cancelBtn: 'გამოწერის გაუქმება',
      scheduleCancelBtn: 'გაუქმების დაგეგმვა',
      endContractBtn: 'კონტრაქტის დასრულება',
      enableAutoRenewBtn: 'ავტო-განახლების ჩართვა',
      disableAutoRenewBtn: 'ავტო-განახლების გამორთვა',
      reactivateBtn: 'ხელახალი გააქტიურება',
      recordPaymentBtn: 'გადახდის დადასტურება',
      markUnpaidBtn: 'გადაუხდელად მონიშვნა',
      grantGraceBtn: 'საშეღავათო პერიოდი',
      extendContractBtn: 'კონტრაქტის გაგრძელება',
      updatePlanHeading: 'გეგმის, ფასისა და ლიმიტის შეცვლა',
      savePlanBtn: 'ცვლილებების შენახვა',
      lifecycleSettingsHeading: 'ბილინგისა და ვადების წესები',
      blockWhenUnpaidLabel: 'ბიზნესზე წვდომის ავტომატური ბლოკირება გადაუხდელობისას',
      manualRenewalLabel: 'ვადის გასვლისას სავალდებულო ხელით განახლება',
      expirationNoticesLabel: 'ავტომატური შეტყობინებები 30, 14 და 7 დღით ადრე',
      gracePeriodDaysLabel: 'საშეღავათო პერიოდი (დღეები)',
      saveSettingsBtn: 'წესების შენახვა',
      scheduleCancelDateLabel: 'გაუქმების თარიღი',
      graceDaysInputLabel: 'საშეღავათო დღეები',
      extendDaysInputLabel: 'გაგრძელების დღეები',
      dangerZoneHeading: 'მონაცემთა დაცვა და სამუდამო წაშლა',
      dangerZoneNote:
        'გამოწერის გაუქმება ინარჩუნებს ყველა მომხმარებელს, ბალანსს, სესიასა და მაღაზიას. სამუდამო წაშლა შეუქცევადია.',
      permanentDeleteBtn: 'ბიზნესის სამუდამო წაშლა',
      createModalTitle: 'ახალი კომპანიის გამოწერა',
      createModalSubtitle:
        'შექმენით იზოლირებული ორგანიზაცია, ადმინის ანგარიში, ბილინგის პირობები და საწყისი კონტრაქტი.',
      orgNameLabel: 'კომპანიის სახელი',
      domainLabel: 'გარემო',
      domainSchoolOpt: 'FOCUS კორპორაცია (მრავალფილიალიანი)',
      domainWorkOpt: 'FOCUS ბიზნესი (კომპანია / ლოიალობა)',
      adminNameLabel: 'ადმინისტრატორის სახელი',
      adminEmailLabel: 'ადმინისტრატორის ელფოსტა',
      adminPasswordLabel: 'საწყისი პაროლი',
      contactPhoneLabel: 'ტელეფონი',
      planNameLabel: 'გეგმის სახელი',
      planTierLabel: 'გეგმის დონე',
      billingCycleLabel: 'ბილინგის ციკლი',
      cycleMonthly: 'თვიური',
      cycleQuarterly: 'კვარტალური',
      cycleAnnual: 'წლიური',
      monthlyPriceLabel: 'თვიური ფასი (USD)',
      seatLimitLabel: 'მომხმარებელთა ლიმიტი',
      startDateLabel: 'დაწყების თარიღი',
      endDateLabel: 'დასრულების თარიღი',
      initialStatusLabel: 'საწყისი სტატუსი',
      paymentStatusLabel: 'გადახდის სტატუსი',
      notesLabel: 'შენიშვნები',
      createSubmitBtn: 'გამოწერის შექმნა',
      renewModalTitle: 'გამოწერის განახლება და წვდომის აღდგენა',
      renewModalSubtitle:
        'განაახლეთ კონტრაქტის ვადები და გადახდა მომხმარებლების, ბალანსების და ისტორიის სრული შენარჩუნებით.',
      paymentConfirmedLabel: 'განახლების გადახდა დადასტურებულია',
      paymentMethodLabel: 'გადახდის მეთოდი',
      methodCard: 'ბარათი',
      methodWire: 'საბანკო გადარიცხვა',
      methodInvoice: 'ინვოისი (Net-30)',
      methodManual: 'ხელით დადასტურება',
      termsSummaryLabel: 'კონტრაქტის პირობები',
      renewalNoteLabel: 'განახლების კომენტარი',
      renewSubmitBtn: 'განახლების დადასტურება',
      confirmModalTitle: 'მოქმედების დადასტურება',
      confirmReasonLabel: 'წერილობითი მიზეზი (სავალდებულოა)',
      confirmReasonPlaceholder: 'მიუთითეთ მოქმედების მიზეზი...',
      confirmSubmitBtn: 'დადასტურება',
      deleteModalTitle: 'ბიზნესის სამუდამო წაშლა',
      deleteModalWarning:
        'ეს სამუდამოდ წაშლის ორგანიზაციის მომხმარებლებს, ბალანსებს, სესიებს და ჯილდოებს.',
      deleteTypeNameLabel: 'დასადასტურებლად აკრიფეთ ბიზნესის ზუსტი სახელი:',
      deleteReasonLabel: 'სამუდამო წაშლის მიზეზი',
      deleteConfirmBtn: 'სამუდამოდ წაშლა',
      cancelModalBtn: 'გაუქმება',
      closeBtn: 'დახურვა',
      noPayments: 'გადახდები ჯერ არ ფიქსირდება.',
      noContracts: 'კონტრაქტების ისტორია ცარიელია.',
      noHistory: 'ისტორიის ჩანაწერები ჯერ არ არის.',
      invoiceCol: 'ინვოისი',
      amountCol: 'თანხა',
      methodCol: 'მეთოდი',
      paymentDateCol: 'თარიღი',
      contractVersionPrefix: 'კონტრაქტი v',
      contractTermsCol: 'პირობები',
      seatsLabel: 'ადგილი',
      previousLabel: 'წინა',
      newLabel: 'ახალი',
      blockedScreenTitle: 'ორგანიზაციის წვდომა შეზღუდულია',
      blockedScreenSubtitle:
        'თქვენი კომპანიის სივრცე დროებით მიუწვდომელია გამოწერის სტატუსის გამო.',
      blockedScreenHelp:
        'გთხოვთ სთხოვოთ ადმინისტრატორს დაუკავშირდეს პლატფორმის მფლობელს გამოწერის განახლებისთვის. ყველა მონაცემი და ბალანსი დაცულია.',
      blockedSignOutBtn: 'გასვლა / სხვა ანგარიში',
      tenantCardHeading: 'ორგანიზაციის გამოწერის სტატუსი',
      tenantCardManagedNote: 'იმართება FOCUS Rewards-ის მთავარი მფლობელის მიერ.',
      tenantCardPlanLabel: 'აქტიური გეგმა',
      tenantCardStatusLabel: 'სტატუსი',
      tenantCardSeatsLabel: 'ლიცენზირებული ადგილები',
    },
    schoolControl: {
      days: ['კვი', 'ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ'],
      slotTypes: {
        lesson: 'გაკვეთილი',
        break: 'დასვენება',
        free_period: 'თავისუფალი საათი',
        special_activity: 'სპეციალური აქტივობა',
      },
      gpsStatus: {
        inside: 'დამოწმებულია კამპუსში',
        outside: 'ზონის გარეთ',
        permission_denied: 'ნებართვა უარყოფილია',
        unavailable: 'GPS მიუწვდომელია',
        verified_inside: 'დამოწმებულია',
        paused_unverified: 'დაპაუზებულია (ხელახალი შემოწმება)',
        disconnected_left_radius: 'გათიშულია (ზონიდან გასვლა)',
        disconnected_permission: 'გათიშულია (ავტორიზაცია/ნებართვა)',
        not_required: 'არასავალდებულო',
      },
      attendance: {
        present: 'დამსწრე',
        absent: 'არ არის',
        excused: 'საპატიო',
        unverified: 'მოლოდინში',
      },
      overrideModes: {
        replace_day: 'დღის სრული შეცვლა',
        cancel_lessons: 'გაკვეთილების გაუქმება',
        add_special_lesson: 'სპეციალური აქტივობის დამატება',
      },
      timetablesHeading: 'კლასები და გაკვეთილების ცხრილი',
      timetablesSubheading:
        'მართეთ ინდივიდუალური ცხრილები კვირა-შაბათისთვის, დასვენებები, დროებითი ცვლილებები და მოსწავლეთა განაწილება.',
      selectClassLabel: 'კლასი',
      newClassBtn: 'ახალი კლასი და ცხრილი',
      newClassModalTitle: 'ახალი კლასისა და ცხრილის შექმნა',
      newClassNameLabel: 'კლასის სახელი',
      newClassGradeLabel: 'საფეხური (მაგ. მე-7 კლასი)',
      newClassSectionLabel: 'სექცია (მაგ. კლასი 1)',
      createClassSubmitBtn: 'კლასის შექმნა',
      timetableNameLabel: 'ცხრილის სახელი',
      academicTermLabel: 'სასწავლო პერიოდი',
      timetableActiveToggle: 'აქტიური ცხრილი',
      saveTimetableBtn: 'ცხრილის შენახვა და სინქრონიზაცია',
      copyTimetableBtn: 'ცხრილის კოპირება',
      copyModalTitle: 'ცხრილის კოპირება სხვა კლასში',
      copyTargetExistingLabel: 'სამიზნე კლასი',
      copyCreateNewOption: 'ახალი კლასის შექმნა',
      copyIncludeOverridesLabel: 'დროებითი თარიღების ჩათვლით',
      confirmCopyBtn: 'კოპირება და გააქტიურება',
      periodsCountSuffix: 'გაკვეთილი',
      addPeriodBtn: 'გაკვეთილის დამატება',
      periodSubjectPlaceholder: 'საგანი ან დასვენება',
      periodRoomPlaceholder: 'ოთახი',
      periodTeacherPlaceholder: 'მასწავლებელი',
      periodStartLabel: 'დაწყება',
      periodEndLabel: 'დასრულება',
      periodTypeLabel: 'ტიპი',
      pointsEligibleLabel: 'ქულების დარიცხვა',
      noPeriodsDay: 'ამ დღისთვის გაკვეთილები არ არის.',
      removeBtn: 'წაშლა',
      overridesHeading: 'დროებითი ცვლილებები თარიღით',
      overridesSubheading: 'შეცვალეთ ან გააუქმეთ გაკვეთილები კონკრეტულ თარიღებში.',
      overrideDateLabel: 'თარიღი (YYYY-MM-DD)',
      overrideModeLabel: 'რეჟიმი',
      overrideNotePlaceholder: 'მიზეზი',
      addOverrideBtn: 'ცვლილების დამატება',
      noOverridesText: 'დროებითი ცვლილებები არ არის.',
      studentAssignHeading: 'მოსწავლეთა განაწილება კლასებში',
      studentAssignSubheading: 'მიაკუთვნეთ მოსწავლე კლასს ცხრილის ავტომატური კონტროლისთვის.',
      colStudent: 'მოსწავლე',
      colAssignedClass: 'კლასი',
      colConsentStatus: 'თანხმობა',
      assignClassBtn: 'მინიჭება',
      unassignedClass: 'განაწილებული არ არის',
      consentConfirmedBadge: 'თანხმობა დადასტურებულია',
      consentPendingBadge: 'თანხმობის მოლოდინში',
      geofenceHeading: 'კამპუსის GPS გეოფენსინგი და წესები',
      geofenceSubheading:
        'განსაზღვრეთ სკოლის კოორდინატები და დაშვებული რადიუსი. ქულების დარიცხვა დაბლოკილია საზღვრებს გარეთ.',
      geofenceEnabledLabel: 'GPS გეოფენსინგის ჩართვა ფოკუს სესიების დროს',
      enforceScheduleLabel: 'კლასის ცხრილის კონტროლი (დასვენებების ბლოკირება)',
      requireTeacherAuthLabel: 'მასწავლებლის დადასტურებისა და დასწრების მოთხოვნა',
      parentalConsentReqLabel: 'მშობლის / მოსწავლის GPS თანხმობის მოთხოვნა',
      campusNameLabel: 'კამპუსის სახელი',
      latitudeLabel: 'განედი (Lat)',
      longitudeLabel: 'გრძედი (Lng)',
      useBrowserLocationBtn: 'ბრაუზერის მიმდინარე მდებარეობა',
      radiusMetersLabel: 'დაშვებული რადიუსი',
      radiusPresetsLabel: 'სწრაფი რადიუსები',
      customRadiusLabel: 'რადიუსი მეტრებში (15–5,000)',
      accuracyBufferLabel: 'GPS სიზუსტის ბუფერი (მ)',
      staleTimeoutLabel: 'GPS ვადის ამოწურვა (წმ)',
      retentionHoursLabel: 'მდებარეობის შენახვის ვადა (სთ)',
      consentNoticeLabel: 'კონფიდენციალურობის ტექსტი',
      saveGeofenceBtn: 'GPS წესების შენახვა',
      mapClickHint: 'დააწკაპუნეთ რუკაზე კამპუსის ცენტრის გადასაადგილებლად.',
      campusPinLabel: 'კამპუსის ცენტრი',
      approvedZoneLabel: 'დაშვებული ზონა',
      metersUnit: 'მ',
      minutesUnit: 'წთ',
      hoursUnit: 'სთ',
      secondsUnit: 'წმ',
      gpsSettingsSectionTitle: 'GPS მდებარეობისა და დასწრების პარამეტრები',
      gpsSettingsSectionSubtitle:
        'განსაზღვრეთ სკოლის მდებარეობა Google Maps-ზე, შეცვალეთ დაშვებული GPS რადიუსი და დააყენეთ დასწრების წესები.',
      gpsStatusEnabled: 'GPS შემოწმება ჩართულია',
      gpsStatusDisabled: 'GPS შემოწმება გამორთულია',
      schoolAddressLabel: 'სკოლის მისამართი',
      addressSearchPlaceholder: 'მოძებნეთ სკოლა, ქუჩა ან ქალაქი...',
      addressSuggestionsLabel: 'მისამართის შემოთავაზებები',
      noAddressMatches: 'შესაბამისი მისამართი ვერ მოიძებნა.',
      addressSearchFailed: 'მისამართების ძიება ამჟამად მიუწვდომელია.',
      zoomInBtn: 'მიახლოება',
      zoomOutBtn: 'დაშორება',
      fitBoundaryBtn: 'ზონაზე მორგება',
      markerDragHint: 'მოძებნეთ მისამართი, დააწკაპუნეთ რუკაზე ან გადააადგილეთ სკოლის მარკერი.',
      radiusSliderLabel: 'რადიუსის სლაიდერი (50–1,000 მ)',
      advancedSettingsToggle: 'დამატებითი GPS და კონფიდენციალურობის პარამეტრები',
      gpsSettingsAuditHeading: 'GPS პარამეტრების ცვლილებების ჟურნალი',
      noGpsAuditChanges: 'GPS ცვლილებები ჯერ არ დაფიქსირებულა.',
      colAdmin: 'ადმინისტრატორი',
      colSettingsChange: 'წინა და ახალი პარამეტრები',
      mapsFallbackTitle: 'კამპუსის ინტერაქტიული საზღვრის რუკა',
      mapsMissingKeyNotice:
        'Google Maps-ის რუკისთვის საჭიროა VITE_GOOGLE_MAPS_API_KEY (Maps JavaScript API და Places API New). შეგიძლიათ გამოიყენოთ კოორდინატები ან ქვედა ინტერაქტიული ბადე.',
      mapsAuthErrorNotice:
        'Google Maps-ის ავტორიზაცია ვერ მოხერხდა. შეამოწმეთ API გასაღები და ბილინგი; საზღვრის რედაქტირება კვლავ მუშაობს ქვემოთ.',
      lastUpdatedMetaLabel: 'ბოლო განახლება',
      immediateSyncHint: 'ცვლილებები მომენტალურად ვრცელდება აქტიურ სტუდენტურ სესიებზე.',
      gpsSettingsShortBadge: 'GPS პარამეტრები',
      gpsQuickCardTitle: 'სკოლის GPS მდებარეობისა და დასწრების პარამეტრები',
      gpsQuickCardManageBtn: 'GPS პარამეტრების მართვა',
      orgProfileGpsBtn: 'GPS პარამეტრების გახსნა',
      campusLocationLabel: 'სკოლის მდებარეობა და მისამართი',
      verificationStatusLabel: 'GPS შემოწმება',
      boundaryRadiusLabel: 'დაშვებული რადიუსი',
      schoolOrgProfileHeading: 'სკოლის ორგანიზაციის პროფილი',
      schoolOrgProfileSubheading:
        'მართეთ სკოლის ორგანიზაციული პროფილი, აქტიური გამოწერა და GPS მდებარეობისა და დასწრების პარამეტრები.',
      inlineEditGpsBtn: 'GPS-ის რედაქტირება აქ',
      hideInlineGpsBtn: 'ჩაკეცვა',
      gpsSavedSuccess: 'სკოლის GPS მდებარეობისა და დასწრების პარამეტრები შენახულია.',
      adminQuickBannerSignedInAs: 'შესული ხართ როგორც სკოლის ადმინისტრატორი',
      adminQuickBannerOpenDashboard: 'სკოლის ადმინ პანელის გახსნა',
      adminQuickBannerOpenGps: 'GPS პარამეტრების გახსნა',
      monitoringHeading: 'სკოლის ლაივ მონიტორინგი და GPS აუდიტი',
      monitoringSubheading: 'აკონტროლეთ აქტიური სესიები, რადიუსიდან გასვლები, დასწრება და დაბლოკილი მცდელობები.',
      periodDaily: 'დღიური',
      periodWeekly: 'კვირის',
      allClassesOption: 'ყველა კლასი',
      refreshBtn: 'განახლება',
      kpiActiveSessions: 'აქტიური სესიები',
      kpiVerifiedInside: 'კამპუსში დამოწმებული',
      kpiLeftRadius: 'ზონიდან გასვლები',
      kpiAutoDisconnected: 'ავტო-გათიშვა',
      kpiUnauthorizedAttempts: 'დაბლოკილი მცდელობები',
      kpiGpsFailures: 'GPS ხარვეზები',
      kpiAttendanceVerified: 'დადასტურებული დასწრება',
      kpiVerifiedMinutes: 'დამოწმებული წუთები',
      liveCampusMapTitle: 'კამპუსის GPS სტატუსის რუკა',
      liveCampusMapSubtitle: 'დისტანცია კამპუსის ცენტრიდან მეტრებში',
      classBreakdownTitle: 'სწავლის დრო კლასების მიხედვით',
      classBreakdownSubtitle: 'დამოწმებული წუთები და დაბლოკილი მცდელობები',
      activeSessionsTitle: 'აქტიური სასწავლო სესიები',
      noActiveSessionsText: 'აქტიური სესიები ამჟამად არ არის.',
      attendanceRecordsTitle: 'გაკვეთილების ავტორიზაცია და დასწრება',
      noAttendanceRecordsText: 'დასწრების ჩანაწერები ჯერ არ არის.',
      gpsLogsTitle: 'GPS და არაავტორიზებული მცდელობების ჟურნალი',
      noGpsLogsText: 'ამ პერიოდში მოვლენები არ დაფიქსირებულა.',
      colTime: 'დრო',
      colLesson: 'გაკვეთილი',
      colGpsState: 'GPS სტატუსი',
      colDistance: 'მანძილი',
      colDuration: 'ხანგრძლივობა',
      colTeacher: 'მასწავლებელი',
      colPresentCount: 'დამსწრე',
      colEvent: 'მოვლენა',
      colDetails: 'დეტალები',
      colDisconnectedCount: 'გათიშული',
      colUnauthorizedCount: 'დაბლოკილი',
      teacherLiveHeading: 'გაკვეთილის ავტორიზაცია და დასწრება',
      teacherLiveSubheading: 'დაიწყეთ გაკვეთილი ქულების დასაშვებად და შეამოწმეთ მოსწავლეთა დასწრება.',
      selectLessonClassLabel: 'აირჩიეთ კლასი',
      scheduledPeriodLabel: 'ცხრილის გაკვეთილი',
      customSubjectLabel: 'საგნის სათაური',
      startAuthorizeLessonBtn: 'გაკვეთილის დაწყება და დაშვება',
      liveNowBadge: 'აქტიური გაკვეთილი',
      saveAttendanceBtn: 'დასწრების შენახვა',
      endLessonBtn: 'დასრულება',
      cancelLessonBtn: 'გაუქმება',
      cancelReasonPlaceholder: 'მიზეზი (არასავალდებულო)',
      suspiciousReportTitle: 'საეჭვო აქტივობის შეტყობინება',
      suspiciousStudentOptional: 'მოსწავლე (არასავალდებულო)',
      allStudentsOption: 'მთელი კლასი',
      suspiciousReasonPlaceholder: 'აღწერეთ საეჭვო ქცევა ან მდებარეობა...',
      submitSuspiciousBtn: 'გაგზავნა',
      noClassStudentsText: 'ამ კლასში მოსწავლეები არ არიან.',
      studentScheduleTitle: 'თქვენი კლასი და დღევანდელი ცხრილი',
      schoolClockLabel: 'სკოლის დრო',
      todayTimetableLabel: 'დღევანდელი გაკვეთილები',
      noClassesToday: 'დღეს გაკვეთილები არ არის.',
      currentSlotLabel: 'მიმდინარე პერიოდი',
      noCurrentSlotText: 'გაკვეთილების საათებს გარეთ — ქულების დაგროვება შეჩერებულია.',
      breakNoPointsBanner: 'დასვენება ან თავისუფალი საათი — ქულები შემდეგ გაკვეთილამდე არ ირიცხება.',
      teacherAuthWaitingBanner: 'ელოდება მასწავლებლის მიერ გაკვეთილის დაწყებასა და დაშვებას.',
      attendanceBlockedBanner: 'საჭიროა მასწავლებლის მიერ დასწრების დადასტურება.',
      verifiedLessonReadyBanner: 'გაკვეთილი აქტიურია — შეგიძლიათ ისწავლოთ კამპუსის საზღვრებში.',
      gpsCardTitle: 'სკოლის GPS საზღვრის შემოწმება',
      verifyGpsBtn: 'GPS შემოწმება',
      verifyingGpsBtn: 'მოწმდება...',
      consentCheckboxPrefix: 'ვეთანხმები GPS შეტყობინებას:',
      distanceFromCampusLabel: 'მანძილი კამპუსიდან',
      approvedRadiusLabel: 'დაშვებული რადიუსი',
      gpsAccuracyLabel: 'GPS სიზუსტე',
      lastCheckedLabel: 'ბოლო შემოწმება',
      notCheckedYet: 'ჯერ არ შემოწმებულა',
      gpsDisconnectedAlertTitle: 'სესია ავტომატურად გაითიშა',
      gpsDisconnectedExitMsg:
        'თქვენ გახვედით სკოლის დაშვებული GPS ზონიდან. სესია შეჩერდა 0 ქულით. დაბრუნდით კამპუსში და ხელახლა შეამოწმეთ GPS.',
      gpsDisconnectedPermissionMsg:
        'მდებარეობის ნებართვა უარყოფილია. ჩართეთ GPS ნებართვა და ხელახლა შეამოწმეთ კამპუსში.',
      gpsDisconnectedUnavailableMsg: 'GPS სიგნალი მიუწვდომელი გახდა სესიის დროს.',
      gpsDisconnectedSuspiciousMsg: 'დაფიქსირდა GPS მდებარეობის ანომალიური ნახტომი.',
      gpsDisconnectedTeacherMsg: 'მასწავლებელმა დაასრულა ან გააუქმა მიმდინარე გაკვეთილი.',
      gpsDisconnectedTimetableMsg: 'გაკვეთილის დრო ამოიწურა და ქულების დაგროვება შეჩერდა.',
      reverifyToContinueHint: 'ახალი სესიისთვის გაიარეთ GPS შემოწმება კამპუსში.',
    },
    roles: {
      'school:student': 'გუნდის წევრი',
      'school:teacher': 'გუნდის მენეჯერი',
      'school:branch_admin': 'ფილიალის ადმინი',
      'school:admin': 'ორგანიზაციის ადმინი',
      'work:employee': 'თანამშრომელი',
      'work:customer': 'ლოიალური მომხმარებელი',
      'work:manager': 'გუნდის მენეჯერი',
      'work:branch_admin': 'ფილიალის ადმინი',
      'work:owner': 'ბიზნესის მფლობელი',
      'work:admin': 'ბიზნეს ადმინი',
      'platform:platform_admin': 'სუპერ ადმინი',
    },
  },
};
