import type { LocaleCode } from './types';

export interface SuperAdminCopy {
  header: {
    rootTag: string;
    secondaryTag: string;
    title: string;
    subtitle: string;
    refreshBtn: string;
    stepUpVerifiedBtn: string;
    stepUpPromptBtn: string;
  };
  tabs: {
    overview: string;
    organizations: string;
    subscriptions: string;
    financials: string;
    businessOwners: string;
    invitations: string;
    settings: string;
    audit: string;
  };
  inviteBanner: {
    title: string;
    boundOrgPrefix: string;
    copyCodeBtn: string;
    copyLinkBtn: string;
    copiedBtn: string;
    closeAria: string;
  };
  overview: {
    orgsTitle: string;
    activeWord: string;
    trialingWord: string;
    suspendedWord: string;
    ownersTitle: string;
    activeAccountsSuffix: string;
    activeEmployeesTitle: string;
    onlineNowSuffix: string;
    pendingInvitesSuffix: string;
    capacityAlertsTitle: string;
    overLimitWord: string;
    approachingLimitWord: string;
    subsTitle: string;
    trialWord: string;
    expiredWord: string;
    cancelledWord: string;
    payingVsUnpaidTitle: string;
    payingVsUnpaidNote: string;
    mrrTitle: string;
    arrPrefix: string;
    totalRevenueTitle: string;
    realPaymentsOnlyNote: string;
    auditChainTitle: string;
    chainVerified: string;
    chainCheckRequired: string;
    chainedEventsSuffix: string;
    securityDenialsTitle: string;
    securityDenialsNote: string;
    privacyBoundaryTitle: string;
    privacyBoundaryBody: string;
    rootIdentityLabel: string;
    paymentGatewayLabel: string;
    gatewayConnected: string;
    gatewayManualLedger: string;
    orgImpersonationLabel: string;
    impersonationDisabled: string;
    recentActivityTitle: string;
    viewFullAuditBtn: string;
    noAuditEvents: string;
  };
  orgs: {
    searchPlaceholder: string;
    allStatusesOption: string;
    createOrgBtn: string;
    provisionHeading: string;
    orgNameLabel: string;
    orgNamePlaceholder: string;
    contactEmailLabel: string;
    contactEmailPlaceholder: string;
    contactPhoneLabel: string;
    contactPhonePlaceholder: string;
    planLabel: string;
    billingCycleLabel: string;
    seatLimitLabel: string;
    countryCodeLabel: string;
    currencyLabel: string;
    intendedOwnerEmailLabel: string;
    intendedOwnerEmailPlaceholder: string;
    startTrialCheckbox: string;
    recordPaymentCheckbox: string;
    generateInviteCheckbox: string;
    cancelBtn: string;
    submitCreateBtn: string;
    planPrefix: string;
    perMonthSuffix: string;
    seatsPrefix: string;
    paymentPrefix: string;
    ownersPrefix: string;
    unassignedOwnerNote: string;
    generateOwnerCodeBtn: string;
    editBtn: string;
    suspendBtn: string;
    reactivateBtn: string;
    deleteBtn: string;
    editOrgNameLabel: string;
    editContactEmailLabel: string;
    editContactPhoneLabel: string;
    editPlanTierLabel: string;
    editMonthlyPriceLabel: string;
    editSeatLimitLabel: string;
    saveCommercialBtn: string;
    emptyFilter: string;
    activeSeatsLabel: string;
    onlineNowLabel: string;
    pendingInvitesLabel: string;
    remainingSeatsLabel: string;
    utilizationLabel: string;
    overLimitBadge: string;
    approachingLimitBadge: string;
    commercialDetailsBtn: string;
    hideCommercialBtn: string;
    contractTermsLabel: string;
    billingCycleLabelCard: string;
    contractValueLabel: string;
    totalPaidLabel: string;
    balanceLabel: string;
    autoRenewOn: string;
    autoRenewOff: string;
    recentPaymentsTitle: string;
    contractsTitle: string;
    noPaymentsNote: string;
    noContractsNote: string;
  };
  subs: {
    filterAll: string;
    filterActive: string;
    filterTrial: string;
    filterSuspended: string;
    filterExpired: string;
    filterCancelled: string;
    runExpirationBtn: string;
    fullBillingManagerBtn: string;
    trialTag: string;
    statusPrefix: string;
    paymentPrefix: string;
    pricePrefix: string;
    seatsPrefix: string;
    onlineNowWord: string;
    pendingWord: string;
    remainingWord: string;
    endsPrefix: string;
    recordedPaymentsPrefix: string;
    recordPaymentBtn: string;
    logFailedPaymentBtn: string;
    extend30DaysBtn: string;
    suspendBtn: string;
    reactivateBtn: string;
    cancelBtn: string;
    emptyList: string;
    catalogHeading: string;
    displayNameLabel: string;
    monthlyUsdLabel: string;
    annualUsdLabel: string;
    includedSeatsLabel: string;
    extraSeatUsdLabel: string;
    savePlanPrefix: string;
    savePlanSuffix: string;
    manualPaymentReason: string;
    failedPaymentReason: string;
    commercialActionReason: string;
  };
  financials: {
    ledgerNoticeTitle: string;
    ledgerConnectedBody: string;
    ledgerManualBody: string;
    totalRecordedTitle: string;
    allTimeCollectedNote: string;
    monthlyAnnualTitle: string;
    ytdAnnualPrefix: string;
    activeMrrArrTitle: string;
    arrPrefix: string;
    outstandingFailedTitle: string;
    failedCountPrefix: string;
    growthHeading: string;
    monthlyReportBtn: string;
    annualReportBtn: string;
    colMonth: string;
    colYear: string;
    colCollectedRevenue: string;
    colMrr: string;
    colFailedUsd: string;
    colNewSubs: string;
    colCancellations: string;
    revenueByPlanHeading: string;
    colPlan: string;
    colPaying: string;
    colTotalOrgs: string;
    colCollected: string;
    revenuePerOrgHeading: string;
    colOrganization: string;
    colMonthly: string;
    colDue: string;
    noCustomerOrgs: string;
    recentPaymentsHeading: string;
    colDate: string;
    colMethod: string;
    colStatus: string;
    colAmount: string;
    noRecordedPayments: string;
  };
  owners: {
    headingPrefix: string;
    subtitle: string;
    orgPrefix: string;
    planPrefix: string;
    subPrefix: string;
    accountPrefix: string;
    createdPrefix: string;
    securityEventsPrefix: string;
    suspendBtn: string;
    reactivateBtn: string;
    reassignOrgBtn: string;
    confirmReassignBtn: string;
    emptyList: string;
    governanceReason: string;
  };
  invitations: {
    heading: string;
    subtitle: string;
    bindToOrgLabel: string;
    createNewOrgOption: string;
    bindStrictlyPrefix: string;
    intendedCompanyLabel: string;
    intendedCompanyPlaceholder: string;
    restrictEmailLabel: string;
    restrictEmailPlaceholder: string;
    planTierLabel: string;
    maxUsesAndExpiryLabel: string;
    usesPlaceholder: string;
    daysPlaceholder: string;
    notesLabel: string;
    notesPlaceholder: string;
    generateBtn: string;
    listHeadingPrefix: string;
    boundOrgPrefix: string;
    newOrgOnSignup: string;
    statusPrefix: string;
    usesPrefix: string;
    expiresPrefix: string;
    emailPrefix: string;
    regenerateBtn: string;
    revokeBtn: string;
    emptyList: string;
  };
  settings: {
    heading: string;
    officialRootLabel: string;
    immutableRootNote: string;
    saveBtn: string;
    platformBrandLabel: string;
    supportEmailLabel: string;
    defaultLanguageLabel: string;
    langEn: string;
    langHe: string;
    langKa: string;
    globalBannerLabel: string;
    globalBannerPlaceholder: string;
    defaultTrialDaysLabel: string;
    trialDefaultPlanLabel: string;
    trialSeatLimitLabel: string;
    mfaPolicyLabel: string;
    mfaOptional: string;
    mfaRecommended: string;
    mfaRequiredAdmins: string;
    sessionTtlLabel: string;
    auditRetentionLabel: string;
    enableTrialsLabel: string;
    allowPublicSignupLabel: string;
    requireStepUpLabel: string;
    requireEmailVerificationLabel: string;
    allowSecondaryAdminsLabel: string;
    allowManagerPromotionLabel: string;
    featureControlsHeading: string;
    featureFreeTrial: string;
    featureEmployeeRewards: string;
    featureCustomBranding: string;
    featureApiWebhooks: string;
    adminsSectionHeading: string;
    protectedRootDesc: string;
    secondaryAdminPrefix: string;
    suspendBtn: string;
    reactivateBtn: string;
    revokeBtn: string;
    secondaryNamePlaceholder: string;
    secondaryEmailPlaceholder: string;
    inviteSecondaryBtn: string;
    oneTimeAdminInvitePrefix: string;
    copyInviteLinkBtn: string;
    copiedBtn: string;
  };
  audit: {
    chainHeadingPrefix: string;
    chainIntact: string;
    chainAlert: string;
    verifiedRecordsSuffix: string;
    denialsSuffix: string;
    filterAllBtn: string;
    filterSecurityBtn: string;
    targetPrefix: string;
    emptyList: string;
  };
  stepUpModal: {
    title: string;
    body: string;
    passwordPlaceholder: string;
    cancelBtn: string;
    verifyBtn: string;
  };
  deleteModal: {
    title: string;
    warningPrefix: string;
    warningMiddle: string;
    warningSuffix: string;
    typeExactNamePrefix: string;
    auditReasonLabel: string;
    auditReasonPlaceholder: string;
    cancelBtn: string;
    confirmDeleteBtn: string;
  };
  plans: {
    starter: string;
    growth: string;
    enterprise: string;
  };
  cycles: {
    monthly: string;
    quarterly: string;
    annual: string;
  };
  paymentMethods: Record<string, string>;
}

export const SUPER_ADMIN_COPY: Record<LocaleCode, SuperAdminCopy> = {
  en: {
    header: {
      rootTag: 'ROOT PLATFORM OWNER · PRIVATE GOVERNANCE CONSOLE',
      secondaryTag: 'PLATFORM GOVERNANCE CONSOLE',
      title: 'FOCUS Rewards — Root Platform Owner Dashboard',
      subtitle:
        'Commercial organization governance, subscription billing, global financials, Business Owner management, and security audit logs. Customer employee dashboards, focus histories, GPS data, and internal analytics remain strictly isolated.',
      refreshBtn: 'Refresh',
      stepUpVerifiedBtn: 'Step-Up Verified',
      stepUpPromptBtn: 'Verify Step-Up',
    },
    tabs: {
      overview: 'Global Overview',
      organizations: 'Organizations',
      subscriptions: 'Subscriptions',
      financials: 'Global Financials',
      businessOwners: 'Business Owners',
      invitations: 'Invitation Codes',
      settings: 'Platform Settings',
      audit: 'Security & Audit',
    },
    inviteBanner: {
      title: 'New Business Owner Invitation Code (Shown Once)',
      boundOrgPrefix: 'Bound Organization:',
      copyCodeBtn: 'Copy Code',
      copyLinkBtn: 'Copy Link',
      copiedBtn: 'Copied',
      closeAria: 'Close',
    },
    overview: {
      orgsTitle: 'Organizations (Status Breakdown)',
      activeWord: 'active',
      trialingWord: 'trialing',
      suspendedWord: 'suspended',
      ownersTitle: 'Business Owners',
      activeAccountsSuffix: 'active accounts',
      activeEmployeesTitle: 'Active Employee Accounts',
      onlineNowSuffix: 'online now',
      pendingInvitesSuffix: 'pending invites',
      capacityAlertsTitle: 'Seat Capacity Alerts',
      overLimitWord: 'over limit',
      approachingLimitWord: 'approaching limit',
      subsTitle: 'Subscriptions Breakdown',
      trialWord: 'trial',
      expiredWord: 'expired',
      cancelledWord: 'cancelled',
      payingVsUnpaidTitle: 'Paying vs. Unpaid Orgs',
      payingVsUnpaidNote: 'Paying active · Unpaid / overdue',
      mrrTitle: 'Active MRR (Recorded)',
      arrPrefix: 'ARR:',
      totalRevenueTitle: 'Total Recorded Revenue',
      realPaymentsOnlyNote: 'Real payments only · Zero simulated MRR',
      auditChainTitle: 'Audit Hash Chain',
      chainVerified: 'VERIFIED',
      chainCheckRequired: 'CHECK REQUIRED',
      chainedEventsSuffix: 'chained events',
      securityDenialsTitle: 'Security Denials Logged',
      securityDenialsNote: 'Privacy & cross-tenant protections active',
      privacyBoundaryTitle: 'Platform Privacy Boundary',
      privacyBoundaryBody:
        'By design and server-side enforcement, this private console exposes only commercial organization records, billing, subscriptions, Business Owners, and security audit logs. Individual employee dashboards, focus session histories, GPS telemetry, and internal organization analytics are permanently excluded and rejected with HTTP 403.',
      rootIdentityLabel: 'Root Identity',
      paymentGatewayLabel: 'Payment Gateway',
      gatewayConnected: 'Connected',
      gatewayManualLedger: 'Manual Ledger Only',
      orgImpersonationLabel: 'Org Impersonation',
      impersonationDisabled: 'Disabled (403)',
      recentActivityTitle: 'Recent Platform Admin Activity',
      viewFullAuditBtn: 'View Full Audit Log',
      noAuditEvents: 'No platform administrative events recorded yet.',
    },
    orgs: {
      searchPlaceholder: 'Search organizations or owner email...',
      allStatusesOption: 'All Statuses',
      createOrgBtn: 'Create New Organization',
      provisionHeading: 'Provision Commercial Organization',
      orgNameLabel: 'Organization Name *',
      orgNamePlaceholder: 'Apex Global Logistics',
      contactEmailLabel: 'Commercial Contact Email',
      contactEmailPlaceholder: 'billing@company.com',
      contactPhoneLabel: 'Contact Phone',
      contactPhonePlaceholder: '+1 555 0100',
      planLabel: 'Subscription Plan',
      billingCycleLabel: 'Billing Cycle',
      seatLimitLabel: 'Seat Limit',
      countryCodeLabel: 'Country Code',
      currencyLabel: 'Currency',
      intendedOwnerEmailLabel: 'Intended Owner Email (for Invite)',
      intendedOwnerEmailPlaceholder: 'founder@company.com',
      startTrialCheckbox: 'Start as Free Trial ($0 MRR)',
      recordPaymentCheckbox: 'Record Initial Payment Received',
      generateInviteCheckbox: 'Generate Org-Bound Business Owner Code (BIZ-)',
      cancelBtn: 'Cancel',
      submitCreateBtn: 'Create Organization',
      planPrefix: 'Plan:',
      perMonthSuffix: '/mo',
      seatsPrefix: 'Seats:',
      paymentPrefix: 'Payment:',
      ownersPrefix: 'Owner(s):',
      unassignedOwnerNote: 'Unassigned — Generate a BIZ- invite code',
      generateOwnerCodeBtn: 'Generate Owner Code',
      editBtn: 'Edit',
      suspendBtn: 'Suspend',
      reactivateBtn: 'Reactivate',
      deleteBtn: 'Delete',
      editOrgNameLabel: 'Organization Name',
      editContactEmailLabel: 'Contact Email',
      editContactPhoneLabel: 'Contact Phone',
      editPlanTierLabel: 'Plan Tier',
      editMonthlyPriceLabel: 'Monthly Price (USD)',
      editSeatLimitLabel: 'Seat Limit',
      saveCommercialBtn: 'Save Commercial Details',
      emptyFilter: 'No customer organizations match your current filter.',
      activeSeatsLabel: 'Active Seats',
      onlineNowLabel: 'Online Now',
      pendingInvitesLabel: 'Pending Invites',
      remainingSeatsLabel: 'Remaining Seats',
      utilizationLabel: 'Utilization',
      overLimitBadge: 'Over Seat Limit',
      approachingLimitBadge: 'Approaching Limit',
      commercialDetailsBtn: 'Commercial & History',
      hideCommercialBtn: 'Hide Details',
      contractTermsLabel: 'Contract & Commercial Terms',
      billingCycleLabelCard: 'Billing Cycle',
      contractValueLabel: 'Contract Value',
      totalPaidLabel: 'Verified Paid',
      balanceLabel: 'Outstanding',
      autoRenewOn: 'Auto-renew on',
      autoRenewOff: 'Manual renewal',
      recentPaymentsTitle: 'Recent Payments & Invoices',
      contractsTitle: 'Contract Versions',
      noPaymentsNote: 'No payments recorded yet.',
      noContractsNote: 'Standard commercial agreement active.',
    },
    subs: {
      filterAll: 'All',
      filterActive: 'Active',
      filterTrial: 'Trial',
      filterSuspended: 'Suspended',
      filterExpired: 'Expired',
      filterCancelled: 'Cancelled',
      runExpirationBtn: 'Run Expiration Check',
      fullBillingManagerBtn: 'Full Billing Manager',
      trialTag: '(Trial)',
      statusPrefix: 'Status:',
      paymentPrefix: 'Payment:',
      pricePrefix: 'Price:',
      seatsPrefix: 'Seats:',
      onlineNowWord: 'online',
      pendingWord: 'pending',
      remainingWord: 'remaining',
      endsPrefix: 'Ends:',
      recordedPaymentsPrefix: 'Recorded Payments:',
      recordPaymentBtn: 'Record Payment',
      logFailedPaymentBtn: 'Log Failed Payment',
      extend30DaysBtn: '+30d',
      suspendBtn: 'Suspend',
      reactivateBtn: 'Reactivate',
      cancelBtn: 'Cancel',
      emptyList: 'No subscriptions in this status category.',
      catalogHeading: 'Subscription Plan Catalog (Monthly & Annual Pricing)',
      displayNameLabel: 'Display Name',
      monthlyUsdLabel: 'Monthly ($ USD)',
      annualUsdLabel: 'Annual ($ USD)',
      includedSeatsLabel: 'Included Seats',
      extraSeatUsdLabel: 'Extra Seat ($/mo)',
      savePlanPrefix: 'Save',
      savePlanSuffix: 'Plan',
      manualPaymentReason: 'Manual payment recorded by Root Platform Owner',
      failedPaymentReason: 'Failed payment attempt recorded',
      commercialActionReason: 'Platform commercial action',
    },
    financials: {
      ledgerNoticeTitle: 'Real Recorded Ledger Only:',
      ledgerConnectedBody: 'Connected payment processor ledger active.',
      ledgerManualBody:
        'No external payment gateway is connected yet. All totals, MRR, ARR, and reports reflect actual recorded subscription payments only — never simulated revenue.',
      totalRecordedTitle: 'Total Recorded Revenue',
      allTimeCollectedNote: 'All-time collected payments',
      monthlyAnnualTitle: 'Monthly / Annual Collected',
      ytdAnnualPrefix: 'YTD Annual:',
      activeMrrArrTitle: 'Active MRR / ARR',
      arrPrefix: 'ARR:',
      outstandingFailedTitle: 'Outstanding & Failed',
      failedCountPrefix: 'failed',
      growthHeading: 'Revenue Growth & Financial Reports',
      monthlyReportBtn: 'Monthly Report',
      annualReportBtn: 'Annual Report',
      colMonth: 'Month',
      colYear: 'Year',
      colCollectedRevenue: 'Collected Revenue',
      colMrr: 'MRR',
      colFailedUsd: 'Failed USD',
      colNewSubs: 'New Subs',
      colCancellations: 'Cancellations',
      revenueByPlanHeading: 'Revenue by Subscription Plan',
      colPlan: 'Plan',
      colPaying: 'Paying',
      colTotalOrgs: 'Total Orgs',
      colCollected: 'Collected',
      revenuePerOrgHeading: 'Revenue per Organization',
      colOrganization: 'Organization',
      colMonthly: 'Monthly',
      colDue: 'Due',
      noCustomerOrgs: 'No customer organizations recorded yet.',
      recentPaymentsHeading: 'Recent Recorded Payments',
      colDate: 'Date',
      colMethod: 'Method',
      colStatus: 'Status',
      colAmount: 'Amount',
      noRecordedPayments:
        'No recorded payments yet. Record a payment under Subscriptions to update this ledger.',
    },
    owners: {
      headingPrefix: 'Business Owner Accounts',
      subtitle:
        'Commercial governance over customer Business Owners. Regular employees remain strictly private inside each tenant workspace.',
      orgPrefix: 'Org:',
      planPrefix: 'Plan:',
      subPrefix: 'Sub:',
      accountPrefix: 'Account:',
      createdPrefix: 'Created:',
      securityEventsPrefix: 'Security Events:',
      suspendBtn: 'Suspend',
      reactivateBtn: 'Reactivate',
      reassignOrgBtn: 'Reassign Org',
      confirmReassignBtn: 'Confirm Reassign',
      emptyList:
        'No Business Owner accounts registered yet. Create an organization and issue a BIZ- invitation code.',
      governanceReason: 'Root Platform Owner account governance action',
    },
    invitations: {
      heading: 'Generate Business Owner Invitation Code (BIZ-)',
      subtitle:
        'Cryptographically hashed codes restricted exclusively to the Root Platform Owner. Bind strictly to an existing organization or allow provisioning a new business workspace. Never grants Platform Owner privileges.',
      bindToOrgLabel: 'Bind to Organization',
      createNewOrgOption: 'Create New Organization on Signup',
      bindStrictlyPrefix: 'Bind strictly to:',
      intendedCompanyLabel: 'Intended Company Name',
      intendedCompanyPlaceholder: 'Acme Corp',
      restrictEmailLabel: 'Restrict to Owner Email (Optional)',
      restrictEmailPlaceholder: 'owner@client.com',
      planTierLabel: 'Plan Tier',
      maxUsesAndExpiryLabel: 'Max Uses / Expiration (Days)',
      usesPlaceholder: 'Uses',
      daysPlaceholder: 'Days',
      notesLabel: 'Notes',
      notesPlaceholder: 'Enterprise contract Q4',
      generateBtn: 'Generate Business Owner Code',
      listHeadingPrefix: 'Business Owner Invitation Codes & Redemptions',
      boundOrgPrefix: 'Bound Org:',
      newOrgOnSignup: 'New Org on Signup',
      statusPrefix: 'Status:',
      usesPrefix: 'Uses:',
      expiresPrefix: 'Expires:',
      emailPrefix: 'Email:',
      regenerateBtn: 'Regenerate',
      revokeBtn: 'Revoke',
      emptyList: 'No Business Owner invitation codes created yet.',
    },
    settings: {
      heading: 'Global Platform Settings & Policies',
      officialRootLabel: 'Official Root Owner:',
      immutableRootNote: '(Immutable Root Identity)',
      saveBtn: 'Save Platform Settings',
      platformBrandLabel: 'Platform Brand Name',
      supportEmailLabel: 'Global Support Email',
      defaultLanguageLabel: 'Default Language',
      langEn: 'English (EN)',
      langHe: 'Hebrew (HE)',
      langKa: 'Georgian (KA)',
      globalBannerLabel: 'Global Notification Banner (Optional)',
      globalBannerPlaceholder: 'Optional maintenance or platform-wide announcement...',
      defaultTrialDaysLabel: 'Default Trial Days',
      trialDefaultPlanLabel: 'Trial Default Plan',
      trialSeatLimitLabel: 'Trial Seat Limit',
      mfaPolicyLabel: 'MFA Policy',
      mfaOptional: 'Optional',
      mfaRecommended: 'Recommended',
      mfaRequiredAdmins: 'Required for Admins',
      sessionTtlLabel: 'Session TTL (Days)',
      auditRetentionLabel: 'Audit Data Retention (Days)',
      enableTrialsLabel: 'Enable Self-Serve Free Trials',
      allowPublicSignupLabel: 'Allow Public Business Signup',
      requireStepUpLabel: 'Require Step-Up Auth for Sensitive Actions',
      requireEmailVerificationLabel: 'Require Email Verification Policy',
      allowSecondaryAdminsLabel: 'Allow Secondary Platform Admins',
      allowManagerPromotionLabel: 'Allow Org Manager-to-Admin Promotion',
      featureControlsHeading: 'Global Feature Controls',
      featureFreeTrial: 'Free Trial Signup',
      featureEmployeeRewards: 'Employee Self-Rewards',
      featureCustomBranding: 'Custom Tenant Branding',
      featureApiWebhooks: 'API Webhooks',
      adminsSectionHeading: 'Platform Owner & Secondary Platform Admins',
      protectedRootDesc: 'Protected Original Root Platform Owner (Cannot be deleted or downgraded)',
      secondaryAdminPrefix: 'Secondary Platform Admin',
      suspendBtn: 'Suspend',
      reactivateBtn: 'Reactivate',
      revokeBtn: 'Revoke',
      secondaryNamePlaceholder: 'Secondary Admin Name',
      secondaryEmailPlaceholder: 'admin@focusrewards.com',
      inviteSecondaryBtn: 'Invite Secondary Platform Admin',
      oneTimeAdminInvitePrefix: 'One-Time Platform Admin Invite Link',
      copyInviteLinkBtn: 'Copy Invite Link',
      copiedBtn: 'Copied',
    },
    audit: {
      chainHeadingPrefix: 'Tamper-Evident SHA-256 Audit Chain:',
      chainIntact: 'INTACT & VERIFIED',
      chainAlert: 'INTEGRITY ALERT',
      verifiedRecordsSuffix: 'verified records',
      denialsSuffix: 'security & privacy denials logged',
      filterAllBtn: 'All Platform Logs',
      filterSecurityBtn: 'Security & Privacy Denials',
      targetPrefix: 'target:',
      emptyList: 'No audit records in this view.',
    },
    stepUpModal: {
      title: 'Root Platform Owner Step-Up Verification',
      body: 'Re-enter your Root Platform Owner password to unlock sensitive governance actions for 15 minutes.',
      passwordPlaceholder: 'Enter Root Platform Owner password',
      cancelBtn: 'Cancel',
      verifyBtn: 'Verify Identity',
    },
    deleteModal: {
      title: 'Permanently Delete Organization',
      warningPrefix: 'This permanently removes',
      warningMiddle: 'and its subscription workspace.',
      warningSuffix: 'Type the exact organization name and provide a written audit reason.',
      typeExactNamePrefix: 'Type exact name:',
      auditReasonLabel: 'Audit Reason *',
      auditReasonPlaceholder: 'Contract terminated per customer written request',
      cancelBtn: 'Cancel',
      confirmDeleteBtn: 'Confirm Permanent Delete',
    },
    plans: {
      starter: 'Starter',
      growth: 'Growth',
      enterprise: 'Enterprise',
    },
    cycles: {
      monthly: 'Monthly',
      quarterly: 'Quarterly',
      annual: 'Annual',
    },
    paymentMethods: {
      card: 'Corporate Card',
      wire_transfer: 'Wire Transfer',
      invoice_net30: 'Invoice Net-30',
      manual_entry: 'Manual Entry',
    },
  },
  he: {
    header: {
      rootTag: 'בעל הפלטפורמה הראשי · קונסולת ממשל פרטית',
      secondaryTag: 'קונסולת ממשל הפלטפורמה',
      title: 'FOCUS Rewards — לוח ניהול בעל הפלטפורמה',
      subtitle:
        'ניהול מסחרי של ארגונים, חיוב מנויים, פיננסים גלובליים, ניהול בעלי עסקים ויומני ביקורת ואבטחה. לוחות העובדים של הלקוחות, היסטוריית מפגשי המיקוד, נתוני GPS וניתוחים פנימיים נותרים מבודדים לחלוטין.',
      refreshBtn: 'רענון נתונים',
      stepUpVerifiedBtn: 'אימות מוגבר פעיל',
      stepUpPromptBtn: 'אימות מוגבר לפעולות רגישות',
    },
    tabs: {
      overview: 'סקירה גלובלית',
      organizations: 'ארגונים',
      subscriptions: 'מנויים ותוכניות',
      financials: 'פיננסים גלובליים',
      businessOwners: 'בעלי עסקים',
      invitations: 'קודי הזמנה',
      settings: 'הגדרות פלטפורמה',
      audit: 'אבטחה וביקורת',
    },
    inviteBanner: {
      title: 'קוד הזמנה חדש לבעל עסק (מוצג פעם אחת בלבד)',
      boundOrgPrefix: 'ארגון משויך:',
      copyCodeBtn: 'העתקת קוד',
      copyLinkBtn: 'העתקת קישור',
      copiedBtn: 'הועתק',
      closeAria: 'סגירה',
    },
    overview: {
      orgsTitle: 'ארגונים (פילוח סטטוס)',
      activeWord: 'פעילים',
      trialingWord: 'בניסיון',
      suspendedWord: 'מושהים',
      ownersTitle: 'בעלי עסקים',
      activeAccountsSuffix: 'חשבונות פעילים',
      activeEmployeesTitle: 'חשבונות עובדים פעילים',
      onlineNowSuffix: 'מחוברים כעת',
      pendingInvitesSuffix: 'הזמנות ממתינות',
      capacityAlertsTitle: 'התראות מכסת מושבים',
      overLimitWord: 'חריגה ממכסה',
      approachingLimitWord: 'קרובים למכסה',
      subsTitle: 'פילוח מנויים',
      trialWord: 'ניסיון',
      expiredWord: 'פגי תוקף',
      cancelledWord: 'מבוטלים',
      payingVsUnpaidTitle: 'ארגונים משלמים מול לא משלמים',
      payingVsUnpaidNote: 'משלמים פעילים · ללא תשלום / באיחור',
      mrrTitle: 'MRR פעיל (מתועד)',
      arrPrefix: 'ARR:',
      totalRevenueTitle: 'סך ההכנסות המתועדות',
      realPaymentsOnlyNote: 'תשלומים אמיתיים בלבד · ללא סימולציית הכנסות',
      auditChainTitle: 'שרשרת גיבוב הביקורת',
      chainVerified: 'מאומתת ותקינה',
      chainCheckRequired: 'נדרשת בדיקה',
      chainedEventsSuffix: 'אירועים בשרשרת',
      securityDenialsTitle: 'חסימות אבטחה מתועדות',
      securityDenialsNote: 'הגנות פרטיות והפרדת לקוחות פעילות',
      privacyBoundaryTitle: 'חומת הפרטיות של הפלטפורמה',
      privacyBoundaryBody:
        'כחלק מהארכיטקטורה והאכיפה בצד השרת, קונסולה פרטית זו חושפת אך ורק רשומות מסחריות של ארגונים, חיובים, מנויים, בעלי עסקים ויומני ביקורת ואבטחה. לוחות עובדים, היסטוריית מפגשי מיקוד, נתוני מיקום וניתוחים פנימיים של ארגוני לקוחות ממודרים ונדחים אוטומטית (HTTP 403).',
      rootIdentityLabel: 'זהות בעלים ראשית',
      paymentGatewayLabel: 'שער תשלומים',
      gatewayConnected: 'מחובר',
      gatewayManualLedger: 'ספר תשלומים ידני בלבד',
      orgImpersonationLabel: 'התחזות לארגונים',
      impersonationDisabled: 'חסומה (403)',
      recentActivityTitle: 'פעילות ניהולית אחרונה בפלטפורמה',
      viewFullAuditBtn: 'צפייה ביומן הביקורת המלא',
      noAuditEvents: 'טרם תועדו אירועי ניהול פלטפורמה.',
    },
    orgs: {
      searchPlaceholder: 'חיפוש ארגון או דוא״ל בעלים...',
      allStatusesOption: 'כל הסטטוסים',
      createOrgBtn: 'הקמת ארגון חדש',
      provisionHeading: 'הקמת ארגון מסחרי חדש',
      orgNameLabel: 'שם הארגון *',
      orgNamePlaceholder: 'אלפא פתרונות גלובליים בע״מ',
      contactEmailLabel: 'דוא״ל איש קשר מסחרי',
      contactEmailPlaceholder: 'billing@company.com',
      contactPhoneLabel: 'טלפון ליצירת קשר',
      contactPhonePlaceholder: '+972-50-000-0000',
      planLabel: 'תוכנית מנוי',
      billingCycleLabel: 'מחזור חיוב',
      seatLimitLabel: 'מכסת מושבים',
      countryCodeLabel: 'קוד מדינה',
      currencyLabel: 'מטבע',
      intendedOwnerEmailLabel: 'דוא״ל בעל העסק המיועד (להזמנה)',
      intendedOwnerEmailPlaceholder: 'founder@company.com',
      startTrialCheckbox: 'פתיחה כתקופת ניסיון חינמית ($0 MRR)',
      recordPaymentCheckbox: 'תיעוד תשלום ראשוני שהתקבל',
      generateInviteCheckbox: 'הפקת קוד הזמנה לבעל העסק המשויך לארגון (BIZ-)',
      cancelBtn: 'ביטול',
      submitCreateBtn: 'הקמת ארגון',
      planPrefix: 'תוכנית:',
      perMonthSuffix: 'לחודש',
      seatsPrefix: 'מושבים:',
      paymentPrefix: 'תשלום:',
      ownersPrefix: 'בעלים:',
      unassignedOwnerNote: 'טרם שויך בעלים — יש להפיק קוד הזמנה (BIZ-)',
      generateOwnerCodeBtn: 'הפקת קוד בעלים',
      editBtn: 'עריכה',
      suspendBtn: 'השהיה',
      reactivateBtn: 'הפעלה מחדש',
      deleteBtn: 'מחיקה',
      editOrgNameLabel: 'שם הארגון',
      editContactEmailLabel: 'דוא״ל ליצירת קשר',
      editContactPhoneLabel: 'טלפון ליצירת קשר',
      editPlanTierLabel: 'רמת תוכנית',
      editMonthlyPriceLabel: 'מחיר חודשי (USD)',
      editSeatLimitLabel: 'מכסת מושבים',
      saveCommercialBtn: 'שמירת פרטים מסחריים',
      emptyFilter: 'לא נמצאו ארגוני לקוחות התואמים לסינון הנוכחי.',
      activeSeatsLabel: 'מושבים פעילים',
      onlineNowLabel: 'מחוברים כעת',
      pendingInvitesLabel: 'הזמנות ממתינות',
      remainingSeatsLabel: 'מושבים פנויים',
      utilizationLabel: 'ניצולת',
      overLimitBadge: 'חריגה ממכסת המושבים',
      approachingLimitBadge: 'קרוב למכסת המושבים',
      commercialDetailsBtn: 'תנאים מסחריים והיסטוריה',
      hideCommercialBtn: 'הסתרת פרטים',
      contractTermsLabel: 'תנאי חוזה והסכם מסחרי',
      billingCycleLabelCard: 'מחזור חיוב',
      contractValueLabel: 'שווי חוזה',
      totalPaidLabel: 'שולם ואומת',
      balanceLabel: 'יתרה פתוחה',
      autoRenewOn: 'חידוש אוטומטי',
      autoRenewOff: 'חידוש ידני',
      recentPaymentsTitle: 'תשלומים וחשבוניות אחרונות',
      contractsTitle: 'גרסאות חוזה',
      noPaymentsNote: 'טרם תועדו תשלומים.',
      noContractsNote: 'הסכם מסחרי סטנדרטי פעיל.',
    },
    subs: {
      filterAll: 'הכול',
      filterActive: 'פעיל',
      filterTrial: 'ניסיון',
      filterSuspended: 'מושהה',
      filterExpired: 'פג תוקף',
      filterCancelled: 'מבוטל',
      runExpirationBtn: 'בדיקת תוקף מנויים',
      fullBillingManagerBtn: 'מנהל החיובים המלא',
      trialTag: '(ניסיון)',
      statusPrefix: 'סטטוס:',
      paymentPrefix: 'תשלום:',
      pricePrefix: 'מחיר:',
      seatsPrefix: 'מושבים:',
      onlineNowWord: 'מחוברים',
      pendingWord: 'ממתינות',
      remainingWord: 'פנויים',
      endsPrefix: 'תאריך סיום:',
      recordedPaymentsPrefix: 'תשלומים מתועדים:',
      recordPaymentBtn: 'תיעוד תשלום',
      logFailedPaymentBtn: 'רישום תשלום שנכשל',
      extend30DaysBtn: 'הארכה ב-30 ימים',
      suspendBtn: 'השהיה',
      reactivateBtn: 'הפעלה מחדש',
      cancelBtn: 'ביטול',
      emptyList: 'אין מנויים בקטגוריית הסטטוס הזו.',
      catalogHeading: 'קטלוג תוכניות מנוי (תמחור חודשי ושנתי)',
      displayNameLabel: 'שם תצוגה',
      monthlyUsdLabel: 'חודשי ($ USD)',
      annualUsdLabel: 'שנתי ($ USD)',
      includedSeatsLabel: 'מושבים כלולים',
      extraSeatUsdLabel: 'מושב נוסף ($ לחודש)',
      savePlanPrefix: 'שמירת תוכנית',
      savePlanSuffix: '',
      manualPaymentReason: 'תשלום ידני שתועד ע״י בעל הפלטפורמה הראשי',
      failedPaymentReason: 'ניסיון תשלום שנכשל תועד',
      commercialActionReason: 'פעולה מסחרית בפלטפורמה',
    },
    financials: {
      ledgerNoticeTitle: 'ספר חשבונות מתועד בלבד:',
      ledgerConnectedBody: 'ממשק עיבוד התשלומים המחובר פעיל.',
      ledgerManualBody:
        'טרם חובר שער סליקה חיצוני. כל הסיכומים, ה-MRR, ה-ARR והדוחות משקפים אך ורק תשלומי מנוי מתועדים בפועל — לעולם לא הכנסות מדומות.',
      totalRecordedTitle: 'סך ההכנסות המתועדות',
      allTimeCollectedNote: 'כלל התשלומים שנגבו עד כה',
      monthlyAnnualTitle: 'גבייה חודשית / שנתית',
      ytdAnnualPrefix: 'שנתי מצטבר:',
      activeMrrArrTitle: 'MRR / ARR פעיל',
      arrPrefix: 'ARR:',
      outstandingFailedTitle: 'יתרות פתוחות ונכשלות',
      failedCountPrefix: 'נכשלו',
      growthHeading: 'צמיחת הכנסות ודוחות פיננסיים',
      monthlyReportBtn: 'דוח חודשי',
      annualReportBtn: 'דוח שנתי',
      colMonth: 'חודש',
      colYear: 'שנה',
      colCollectedRevenue: 'הכנסות שנגבו',
      colMrr: 'MRR',
      colFailedUsd: 'סכום שנכשל (USD)',
      colNewSubs: 'מנויים חדשים',
      colCancellations: 'ביטולים',
      revenueByPlanHeading: 'הכנסות לפי תוכנית מנוי',
      colPlan: 'תוכנית',
      colPaying: 'משלמים',
      colTotalOrgs: 'סה״כ ארגונים',
      colCollected: 'נגבה',
      revenuePerOrgHeading: 'הכנסות לפי ארגון',
      colOrganization: 'ארגון',
      colMonthly: 'חודשי',
      colDue: 'לתשלום',
      noCustomerOrgs: 'טרם תועדו ארגוני לקוחות.',
      recentPaymentsHeading: 'תשלומים מתועדים אחרונים',
      colDate: 'תאריך',
      colMethod: 'אמצעי תשלום',
      colStatus: 'סטטוס',
      colAmount: 'סכום',
      noRecordedPayments: 'אין תשלומים מתועדים עדיין. יש לתעד תשלום בלשונית המנויים לעדכון הספר.',
    },
    owners: {
      headingPrefix: 'חשבונות בעלי עסקים',
      subtitle:
        'ניהול מסחרי של בעלי העסקים הלקוחות. עובדים רגילים נותרים ממודרים ופרטיים בתוך סביבת העבודה של כל ארגון.',
      orgPrefix: 'ארגון:',
      planPrefix: 'תוכנית:',
      subPrefix: 'מנוי:',
      accountPrefix: 'חשבון:',
      createdPrefix: 'נוצר בתאריך:',
      securityEventsPrefix: 'אירועי אבטחה:',
      suspendBtn: 'השהיה',
      reactivateBtn: 'הפעלה מחדש',
      reassignOrgBtn: 'שיוך מחדש לארגון',
      confirmReassignBtn: 'אישור שיוך מחדש',
      emptyList: 'טרם נרשמו חשבונות של בעלי עסקים. יש להקים ארגון ולהנפיק קוד הזמנה BIZ-.',
      governanceReason: 'פעולת ניהול חשבון ע״י בעל הפלטפורמה הראשי',
    },
    invitations: {
      heading: 'הפקת קוד הזמנה לבעל עסק (BIZ-)',
      subtitle:
        'קודים מוצפנים המוגבלים להפקה ע״י בעל הפלטפורמה הראשי בלבד. ניתן לשייך לארגון קיים או לאפשר הקמת סביבת עסק חדשה בעת ההרשמה. אינו מעניק הרשאות בעל פלטפורמה.',
      bindToOrgLabel: 'שיוך לארגון',
      createNewOrgOption: 'הקמת ארגון חדש בעת ההרשמה',
      bindStrictlyPrefix: 'שיוך מחייב ל:',
      intendedCompanyLabel: 'שם החברה המיועדת',
      intendedCompanyPlaceholder: 'חברת דוגמה בע״מ',
      restrictEmailLabel: 'הגבלה לדוא״ל בעלים (אופציונלי)',
      restrictEmailPlaceholder: 'owner@client.com',
      planTierLabel: 'רמת תוכנית',
      maxUsesAndExpiryLabel: 'מכסת שימושים / תוקף (ימים)',
      usesPlaceholder: 'שימושים',
      daysPlaceholder: 'ימים',
      notesLabel: 'הערות',
      notesPlaceholder: 'הסכם ארגוני רבעון 4',
      generateBtn: 'הפקת קוד בעל עסק',
      listHeadingPrefix: 'קודי הזמנה לבעלי עסקים ומימושים',
      boundOrgPrefix: 'ארגון משויך:',
      newOrgOnSignup: 'ארגון חדש בהרשמה',
      statusPrefix: 'סטטוס:',
      usesPrefix: 'שימושים:',
      expiresPrefix: 'תפוגה:',
      emailPrefix: 'דוא״ל:',
      regenerateBtn: 'יצירה מחדש',
      revokeBtn: 'ביטול קוד',
      emptyList: 'טרם הונפקו קודי הזמנה לבעלי עסקים.',
    },
    settings: {
      heading: 'הגדרות ומדיניות פלטפורמה גלובלית',
      officialRootLabel: 'בעלים ראשי רשמי:',
      immutableRootNote: '(זהות ראשית קבועה)',
      saveBtn: 'שמירת הגדרות פלטפורמה',
      platformBrandLabel: 'שם מותג הפלטפורמה',
      supportEmailLabel: 'דוא״ל תמיכה גלובלי',
      defaultLanguageLabel: 'שפת ברירת מחדל',
      langEn: 'אנגלית (EN)',
      langHe: 'עברית (HE)',
      langKa: 'גאורגית (KA)',
      globalBannerLabel: 'באנר הודעות גלובלי (אופציונלי)',
      globalBannerPlaceholder: 'הודעת תחזוקה או עדכון כללי לכלל הארגונים...',
      defaultTrialDaysLabel: 'ימי ניסיון כברירת מחדל',
      trialDefaultPlanLabel: 'תוכנית ברירת מחדל לתקופת ניסיון',
      trialSeatLimitLabel: 'מכסת מושבים בתקופת ניסיון',
      mfaPolicyLabel: 'מדיניות אימות דו-שלבי (MFA)',
      mfaOptional: 'אופציונלי',
      mfaRecommended: 'מומלץ',
      mfaRequiredAdmins: 'חובה למנהלים',
      sessionTtlLabel: 'תוקף התחברות (ימים)',
      auditRetentionLabel: 'שמירת נתוני ביקורת (ימים)',
      enableTrialsLabel: 'אפשר תקופות ניסיון בשירות עצמי',
      allowPublicSignupLabel: 'אפשר הרשמה ציבורית של עסקים',
      requireStepUpLabel: 'חיוב אימות מוגבר לפעולות רגישות',
      requireEmailVerificationLabel: 'חיוב מדיניות אימות דוא״ל',
      allowSecondaryAdminsLabel: 'אפשר מנהלי פלטפורמה משניים',
      allowManagerPromotionLabel: 'אפשר קידום ממנהל צוות למנהל ארגון',
      featureControlsHeading: 'בקרת תכונות גלובלית',
      featureFreeTrial: 'הרשמה לתקופת ניסיון',
      featureEmployeeRewards: 'בחירת הטבות ע״י עובדים',
      featureCustomBranding: 'מיתוג ארגוני מותאם אישית',
      featureApiWebhooks: 'ממשקי Webhook ו-API',
      adminsSectionHeading: 'בעל הפלטפורמה ומנהלי פלטפורמה משניים',
      protectedRootDesc: 'בעל פלטפורמה ראשי מוגן (לא ניתן למחוק או להוריד הרשאה)',
      secondaryAdminPrefix: 'מנהל פלטפורמה משני',
      suspendBtn: 'השהיה',
      reactivateBtn: 'הפעלה מחדש',
      revokeBtn: 'ביטול הרשאה',
      secondaryNamePlaceholder: 'שם המנהל המשני',
      secondaryEmailPlaceholder: 'admin@focusrewards.com',
      inviteSecondaryBtn: 'הזמנת מנהל פלטפורמה משני',
      oneTimeAdminInvitePrefix: 'קישור הזמנה חד-פעמי למנהל פלטפורמה',
      copyInviteLinkBtn: 'העתקת קישור הזמנה',
      copiedBtn: 'הועתק',
    },
    audit: {
      chainHeadingPrefix: 'שרשרת ביקורת SHA-256 מוגנת משינויים:',
      chainIntact: 'שלמה ומאומתת',
      chainAlert: 'התראה על שלמות המידע',
      verifiedRecordsSuffix: 'רשומות מאומתות',
      denialsSuffix: 'חסימות אבטחה ופרטיות מתועדות',
      filterAllBtn: 'כל יומני הפלטפורמה',
      filterSecurityBtn: 'חסימות אבטחה ופרטיות',
      targetPrefix: 'יעד:',
      emptyList: 'אין רשומות ביקורת בתצוגה זו.',
    },
    stepUpModal: {
      title: 'אימות מוגבר של בעל הפלטפורמה הראשי',
      body: 'יש להזין שוב את סיסמת בעל הפלטפורמה הראשי כדי לפתוח גישה לפעולות ממשל רגישות למשך 15 דקות.',
      passwordPlaceholder: 'הזנת סיסמת בעל הפלטפורמה הראשי',
      cancelBtn: 'ביטול',
      verifyBtn: 'אימות זהות',
    },
    deleteModal: {
      title: 'מחיקת ארגון לצמיתות',
      warningPrefix: 'פעולה זו תמחק לצמיתות את הארגון',
      warningMiddle: 'ואת סביבת המנוי שלו.',
      warningSuffix: 'יש להקליד את שם הארגון המדויק ולנמק את הסיבה לתיעוד ביומן הביקורת.',
      typeExactNamePrefix: 'הקלדת השם המדויק:',
      auditReasonLabel: 'נימוק לביקורת *',
      auditReasonPlaceholder: 'סיום חוזה בהתאם לבקשת לקוח בכתב',
      cancelBtn: 'ביטול',
      confirmDeleteBtn: 'אישור מחיקה לצמיתות',
    },
    plans: {
      starter: 'בסיסית (Starter)',
      growth: 'צמיחה (Growth)',
      enterprise: 'ארגונית (Enterprise)',
    },
    cycles: {
      monthly: 'חודשי',
      quarterly: 'רבעוני',
      annual: 'שנתי',
    },
    paymentMethods: {
      card: 'כרטיס אשראי עסקי',
      wire_transfer: 'העברה בנקאית',
      invoice_net30: 'חשבונית שוטף + 30',
      manual_entry: 'רישום ידני',
    },
  },
  ka: {
    header: {
      rootTag: 'პლატფორმის მთავარი მფლობელი · პრივატული მართვის კონსოლი',
      secondaryTag: 'პლატფორმის მართვის კონსოლი',
      title: 'FOCUS Rewards — პლატფორმის მფლობელის მთავარი კონსოლი',
      subtitle:
        'ორგანიზაციების კომერციული მართვა, გამოწერების ბილინგი, გლობალური ფინანსები, ბიზნესის მფლობელების მართვა და უსაფრთხოების აუდიტი. კლიენტების თანამშრომელთა მონაცემები სრულად იზოლირებულია.',
      refreshBtn: 'განახლება',
      stepUpVerifiedBtn: 'გაძლიერებული ავტორიზაცია აქტიურია',
      stepUpPromptBtn: 'გაძლიერებული დადასტურება',
    },
    tabs: {
      overview: 'გლობალური მიმოხილვა',
      organizations: 'ორგანიზაციები',
      subscriptions: 'გამოწერები',
      financials: 'გლობალური ფინანსები',
      businessOwners: 'ბიზნესის მფლობელები',
      invitations: 'მოწვევის კოდები',
      settings: 'პარამეტრები',
      audit: 'უსაფრთხოება და აუდიტი',
    },
    inviteBanner: {
      title: 'ახალი ბიზნესის მფლობელის მოწვევის კოდი (ნაჩვენებია ერთჯერადად)',
      boundOrgPrefix: 'მიბმული ორგანიზაცია:',
      copyCodeBtn: 'კოდის კოპირება',
      copyLinkBtn: 'ბმულის კოპირება',
      copiedBtn: 'დაკოპირდა',
      closeAria: 'დახურვა',
    },
    overview: {
      orgsTitle: 'ორგანიზაციები (სტატუსები)',
      activeWord: 'აქტიური',
      trialingWord: 'საცდელი',
      suspendedWord: 'შეჩერებული',
      ownersTitle: 'ბიზნესის მფლობელები',
      activeAccountsSuffix: 'აქტიური ანგარიში',
      activeEmployeesTitle: 'აქტიური თანამშრომლები',
      onlineNowSuffix: 'ონლაინ ახლა',
      pendingInvitesSuffix: 'მომლოდინე მოწვევა',
      capacityAlertsTitle: 'ადგილების ლიმიტის გაფრთხილება',
      overLimitWord: 'ლიმიტს აჭარბებს',
      approachingLimitWord: 'ლიმიტთან ახლოს',
      subsTitle: 'გამოწერების სტატუსი',
      trialWord: 'საცდელი',
      expiredWord: 'ვადაგასული',
      cancelledWord: 'გაუქმებული',
      payingVsUnpaidTitle: 'გადამხდელი და გადაუხდელი ორგანიზაციები',
      payingVsUnpaidNote: 'გადამხდელი აქტიური · გადაუხდელი / ვადაგადაცილებული',
      mrrTitle: 'აქტიური MRR (დაფიქსირებული)',
      arrPrefix: 'ARR:',
      totalRevenueTitle: 'სრული დაფიქსირებული შემოსავალი',
      realPaymentsOnlyNote: 'მხოლოდ რეალური გადახდები',
      auditChainTitle: 'აუდიტის ჰეშ-ჯაჭვი',
      chainVerified: 'დადასტურებულია',
      chainCheckRequired: 'საჭიროებს შემოწმებას',
      chainedEventsSuffix: 'ჯაჭვური მოვლენა',
      securityDenialsTitle: 'დაფიქსირებული უსაფრთხოების ბლოკირებები',
      securityDenialsNote: 'კონფიდენციალურობის და იზოლაციის დაცვა აქტიურია',
      privacyBoundaryTitle: 'პლატფორმის კონფიდენციალურობის ზღვარი',
      privacyBoundaryBody:
        'სერვერული წესებით ეს კონსოლი აჩვენებს მხოლოდ ორგანიზაციების კომერციულ ჩანაწერებს, ბილინგს, გამოწერებს, ბიზნესის მფლობელებსა და უსაფრთხოების აუდიტს. თანამშრომელთა პანელები და GPS მონაცემები სრულად დაბლოკილია (HTTP 403).',
      rootIdentityLabel: 'მთავარი იდენტობა',
      paymentGatewayLabel: 'გადახდის არხი',
      gatewayConnected: 'დაკავშირებულია',
      gatewayManualLedger: 'მხოლოდ ხელით რეესტრი',
      orgImpersonationLabel: 'ორგანიზაციაში შესვლა',
      impersonationDisabled: 'გამორთულია (403)',
      recentActivityTitle: 'პლატფორმის ბოლო ადმინისტრაციული აქტივობა',
      viewFullAuditBtn: 'სრული აუდიტის ჟურნალი',
      noAuditEvents: 'ადმინისტრაციული მოვლენები ჯერ არ დაფიქსირებულა.',
    },
    orgs: {
      searchPlaceholder: 'ძიება ორგანიზაციით ან ელ-ფოსტით...',
      allStatusesOption: 'ყველა სტატუსი',
      createOrgBtn: 'ახალი ორგანიზაციის შექმნა',
      provisionHeading: 'კომერციული ორგანიზაციის შექმნა',
      orgNameLabel: 'ორგანიზაციის სახელი *',
      orgNamePlaceholder: 'Apex Global Logistics',
      contactEmailLabel: 'საკონტაქტო ელ-ფოსტა',
      contactEmailPlaceholder: 'billing@company.com',
      contactPhoneLabel: 'საკონტაქტო ტელეფონი',
      contactPhonePlaceholder: '+995 555 0100',
      planLabel: 'გამოწერის გეგმა',
      billingCycleLabel: 'ბილინგის ციკლი',
      seatLimitLabel: 'ადგილების ლიმიტი',
      countryCodeLabel: 'ქვეყნის კოდი',
      currencyLabel: 'ვალუტა',
      intendedOwnerEmailLabel: 'მფლობელის ელ-ფოსტა (მოწვევისთვის)',
      intendedOwnerEmailPlaceholder: 'founder@company.com',
      startTrialCheckbox: 'დაიწყოს უფასო საცდელი პერიოდით ($0 MRR)',
      recordPaymentCheckbox: 'საწყისი გადახდის დაფიქსირება',
      generateInviteCheckbox: 'ორგანიზაციაზე მიბმული კოდის გენერაცია (BIZ-)',
      cancelBtn: 'გაუქმება',
      submitCreateBtn: 'ორგანიზაციის შექმნა',
      planPrefix: 'გეგმა:',
      perMonthSuffix: '/თვე',
      seatsPrefix: 'ადგილები:',
      paymentPrefix: 'გადახდა:',
      ownersPrefix: 'მფლობელ(ებ)ი:',
      unassignedOwnerNote: 'არ არის მიბმული — დააგენერირეთ BIZ- კოდი',
      generateOwnerCodeBtn: 'მფლობელის კოდის შექმნა',
      editBtn: 'რედაქტირება',
      suspendBtn: 'შეჩერება',
      reactivateBtn: 'განახლება',
      deleteBtn: 'წაშლა',
      editOrgNameLabel: 'ორგანიზაციის სახელი',
      editContactEmailLabel: 'საკონტაქტო ელ-ფოსტა',
      editContactPhoneLabel: 'საკონტაქტო ტელეფონი',
      editPlanTierLabel: 'გეგმის დონე',
      editMonthlyPriceLabel: 'თვიური ფასი (USD)',
      editSeatLimitLabel: 'ადგილების ლიმიტი',
      saveCommercialBtn: 'კომერციული დეტალების შენახვა',
      emptyFilter: 'ფილტრთან შესაბამისი ორგანიზაციები ვერ მოიძებნა.',
      activeSeatsLabel: 'აქტიური ადგილები',
      onlineNowLabel: 'ონლაინ',
      pendingInvitesLabel: 'მომლოდინე მოწვევა',
      remainingSeatsLabel: 'დარჩენილი ადგილები',
      utilizationLabel: 'დატვირთვა',
      overLimitBadge: 'ლიმიტს აჭარბებს',
      approachingLimitBadge: 'ლიმიტთან ახლოს',
      commercialDetailsBtn: 'კომერციული დეტალები',
      hideCommercialBtn: 'დამალვა',
      contractTermsLabel: 'კონტრაქტის პირობები',
      billingCycleLabelCard: 'ბილინგის ციკლი',
      contractValueLabel: 'კონტრაქტის ღირებულება',
      totalPaidLabel: 'გადახდილია',
      balanceLabel: 'დავალიანება',
      autoRenewOn: 'ავტო-განახლება',
      autoRenewOff: 'ხელით განახლება',
      recentPaymentsTitle: 'ბოლო გადახდები',
      contractsTitle: 'კონტრაქტის ვერსიები',
      noPaymentsNote: 'გადახდები ჯერ არ არის.',
      noContractsNote: 'სტანდარტული შეთანხმება აქტიურია.',
    },
    subs: {
      filterAll: 'ყველა',
      filterActive: 'აქტიური',
      filterTrial: 'საცდელი',
      filterSuspended: 'შეჩერებული',
      filterExpired: 'ვადაგასული',
      filterCancelled: 'გაუქმებული',
      runExpirationBtn: 'ვადების შემოწმება',
      fullBillingManagerBtn: 'ბილინგის სრული მართვა',
      trialTag: '(საცდელი)',
      statusPrefix: 'სტატუსი:',
      paymentPrefix: 'გადახდა:',
      pricePrefix: 'ფასი:',
      seatsPrefix: 'ადგილები:',
      onlineNowWord: 'ონლაინ',
      pendingWord: 'მოლოდინში',
      remainingWord: 'დარჩენილი',
      endsPrefix: 'ვადა:',
      recordedPaymentsPrefix: 'გადახდები:',
      recordPaymentBtn: 'გადახდის დაფიქსირება',
      logFailedPaymentBtn: 'წარუმატებელი გადახდა',
      extend30DaysBtn: '+30 დღე',
      suspendBtn: 'შეჩერება',
      reactivateBtn: 'განახლება',
      cancelBtn: 'გაუქმება',
      emptyList: 'ამ სტატუსში გამოწერები არ არის.',
      catalogHeading: 'გამოწერის გეგმების კატალოგი',
      displayNameLabel: 'საჩვენებელი სახელი',
      monthlyUsdLabel: 'თვიური ($ USD)',
      annualUsdLabel: 'წლიური ($ USD)',
      includedSeatsLabel: 'ჩართული ადგილები',
      extraSeatUsdLabel: 'დამატებითი ადგილი ($/თვე)',
      savePlanPrefix: 'შენახვა:',
      savePlanSuffix: '',
      manualPaymentReason: 'ხელით დაფიქსირებული გადახდა პლატფორმის მფლობელის მიერ',
      failedPaymentReason: 'წარუმატებელი გადახდის მცდელობა',
      commercialActionReason: 'პლატფორმის კომერციული მოქმედება',
    },
    financials: {
      ledgerNoticeTitle: 'მხოლოდ რეალური რეესტრი:',
      ledgerConnectedBody: 'დაკავშირებული გადახდის პროცესორი აქტიურია.',
      ledgerManualBody:
        'გარე გადახდის არხი ჯერ არ არის მიერთებული. ყველა ჯამი და MRR/ARR ეფუძნება მხოლოდ რეალურად დაფიქსირებულ გადახდებს.',
      totalRecordedTitle: 'დაფიქსირებული შემოსავალი',
      allTimeCollectedNote: 'სრული აკრეფილი გადახდები',
      monthlyAnnualTitle: 'თვიური / წლიური აკრეფა',
      ytdAnnualPrefix: 'წლიური:',
      activeMrrArrTitle: 'აქტიური MRR / ARR',
      arrPrefix: 'ARR:',
      outstandingFailedTitle: 'დავალიანება და წარუმატებელი',
      failedCountPrefix: 'წარუმატებელი',
      growthHeading: 'შემოსავლის ზრდა და ფინანსური ანგარიშები',
      monthlyReportBtn: 'თვიური ანგარიში',
      annualReportBtn: 'წლიური ანგარიში',
      colMonth: 'თვე',
      colYear: 'წელი',
      colCollectedRevenue: 'აკრეფილი შემოსავალი',
      colMrr: 'MRR',
      colFailedUsd: 'წარუმატებელი USD',
      colNewSubs: 'ახალი გამოწერები',
      colCancellations: 'გაუქმებები',
      revenueByPlanHeading: 'შემოსავალი გეგმების მიხედვით',
      colPlan: 'გეგმა',
      colPaying: 'გადამხდელი',
      colTotalOrgs: 'სულ ორგ.',
      colCollected: 'აკრეფილი',
      revenuePerOrgHeading: 'შემოსავალი ორგანიზაციების მიხედვით',
      colOrganization: 'ორგანიზაცია',
      colMonthly: 'თვიური',
      colDue: 'დავალიანება',
      noCustomerOrgs: 'კლიენტი ორგანიზაციები ჯერ არ არის.',
      recentPaymentsHeading: 'ბოლო დაფიქსირებული გადახდები',
      colDate: 'თარიღი',
      colMethod: 'მეთოდი',
      colStatus: 'სტატუსი',
      colAmount: 'თანხა',
      noRecordedPayments: 'დაფიქსირებული გადახდები ჯერ არ არის.',
    },
    owners: {
      headingPrefix: 'ბიზნესის მფლობელების ანგარიშები',
      subtitle:
        'კლიენტი ბიზნესის მფლობელების კომერციული მართვა. თანამშრომლები რჩებიან კონფიდენციალურნი თითოეულ სამუშაო სივრცეში.',
      orgPrefix: 'ორგ.:',
      planPrefix: 'გეგმა:',
      subPrefix: 'გამოწერა:',
      accountPrefix: 'ანგარიში:',
      createdPrefix: 'შექმნილია:',
      securityEventsPrefix: 'უსაფრთხოების მოვლენები:',
      suspendBtn: 'შეჩერება',
      reactivateBtn: 'განახლება',
      reassignOrgBtn: 'ორგანიზაციის შეცვლა',
      confirmReassignBtn: 'დადასტურება',
      emptyList: 'ბიზნესის მფლობელების ანგარიშები ჯერ არ არის.',
      governanceReason: 'მთავარი მფლობელის მართვის მოქმედება',
    },
    invitations: {
      heading: 'ბიზნესის მფლობელის მოწვევის კოდის შექმნა (BIZ-)',
      subtitle:
        'კრიპტოგრაფიულად ჰეშირებული კოდები მხოლოდ პლატფორმის მთავარი მფლობელისთვის. არასოდეს ანიჭებს პლატფორმის მფლობელის პრივილეგიებს.',
      bindToOrgLabel: 'ორგანიზაციაზე მიბმა',
      createNewOrgOption: 'ახალი ორგანიზაციის შექმნა რეგისტრაციისას',
      bindStrictlyPrefix: 'მიბმულია:',
      intendedCompanyLabel: 'კომპანიის დაგეგმილი სახელი',
      intendedCompanyPlaceholder: 'Acme Corp',
      restrictEmailLabel: 'შეზღუდვა ელ-ფოსტით (არასავალდებულო)',
      restrictEmailPlaceholder: 'owner@client.com',
      planTierLabel: 'გეგმის დონე',
      maxUsesAndExpiryLabel: 'გამოყენება / ვადა (დღეები)',
      usesPlaceholder: 'რაოდენობა',
      daysPlaceholder: 'დღე',
      notesLabel: 'შენიშვნები',
      notesPlaceholder: 'კორპორატიული კონტრაქტი Q4',
      generateBtn: 'ბიზნესის მფლობელის კოდის შექმნა',
      listHeadingPrefix: 'მოწვევის კოდები და გამოყენებები',
      boundOrgPrefix: 'მიბმული ორგ.:',
      newOrgOnSignup: 'ახალი ორგანიზაცია რეგისტრაციისას',
      statusPrefix: 'სტატუსი:',
      usesPrefix: 'გამოყენება:',
      expiresPrefix: 'ვადა:',
      emailPrefix: 'ელ-ფოსტა:',
      regenerateBtn: 'ხელახალი შექმნა',
      revokeBtn: 'გაუქმება',
      emptyList: 'მოწვევის კოდები ჯერ არ შექმნილა.',
    },
    settings: {
      heading: 'პლატფორმის გლობალური პარამეტრები და პოლიტიკა',
      officialRootLabel: 'ოფიციალური მთავარი მფლობელი:',
      immutableRootNote: '(უცვლელი მთავარი იდენტობა)',
      saveBtn: 'პარამეტრების შენახვა',
      platformBrandLabel: 'პლატფორმის ბრენდის სახელი',
      supportEmailLabel: 'მხარდაჭერის ელ-ფოსტა',
      defaultLanguageLabel: 'ნაგულისხმევი ენა',
      langEn: 'ინგლისური (EN)',
      langHe: 'ებრაული (HE)',
      langKa: 'ქართული (KA)',
      globalBannerLabel: 'გლობალური შეტყობინების ბანერი',
      globalBannerPlaceholder: 'არასავალდებულო სისტემური შეტყობინება...',
      defaultTrialDaysLabel: 'საცდელი დღეები',
      trialDefaultPlanLabel: 'საცდელი გეგმა',
      trialSeatLimitLabel: 'საცდელი ადგილების ლიმიტი',
      mfaPolicyLabel: 'MFA პოლიტიკა',
      mfaOptional: 'არასავალდებულო',
      mfaRecommended: 'რეკომენდებული',
      mfaRequiredAdmins: 'სავალდებულო ადმინებისთვის',
      sessionTtlLabel: 'სესიის ხანგრძლივობა (დღეები)',
      auditRetentionLabel: 'აუდიტის შენახვა (დღეები)',
      enableTrialsLabel: 'თვითმომსახურების საცდელი პერიოდი',
      allowPublicSignupLabel: 'საჯარო ბიზნეს-რეგისტრაცია',
      requireStepUpLabel: 'გაძლიერებული ავტორიზაცია მგრძნობიარე ქმედებებზე',
      requireEmailVerificationLabel: 'ელ-ფოსტის დადასტურების მოთხოვნა',
      allowSecondaryAdminsLabel: 'მეორადი პლატფორმის ადმინების დაშვება',
      allowManagerPromotionLabel: 'მენეჯერის ადმინად დაწინაურება',
      featureControlsHeading: 'ფუნქციების გლობალური კონტროლი',
      featureFreeTrial: 'უფასო საცდელი რეგისტრაცია',
      featureEmployeeRewards: 'თანამშრომელთა თვითჯილდოები',
      featureCustomBranding: 'ორგანიზაციის ბრენდინგი',
      featureApiWebhooks: 'API Webhooks',
      adminsSectionHeading: 'პლატფორმის მფლობელი და მეორადი ადმინები',
      protectedRootDesc: 'დაცული მთავარი მფლობელი (წაშლა ან დაქვეითება შეუძლებელია)',
      secondaryAdminPrefix: 'მეორადი პლატფორმის ადმინი',
      suspendBtn: 'შეჩერება',
      reactivateBtn: 'განახლება',
      revokeBtn: 'გაუქმება',
      secondaryNamePlaceholder: 'ადმინის სახელი',
      secondaryEmailPlaceholder: 'admin@focusrewards.com',
      inviteSecondaryBtn: 'მეორადი ადმინის მოწვევა',
      oneTimeAdminInvitePrefix: 'ერთჯერადი ადმინის მოწვევის ბმული',
      copyInviteLinkBtn: 'ბმულის კოპირება',
      copiedBtn: 'დაკოპირდა',
    },
    audit: {
      chainHeadingPrefix: 'SHA-256 დაცული აუდიტის ჯაჭვი:',
      chainIntact: 'მთლიანი და დადასტურებული',
      chainAlert: 'მთლიანობის გაფრთხილება',
      verifiedRecordsSuffix: 'დადასტურებული ჩანაწერი',
      denialsSuffix: 'უსაფრთხოების ბლოკირება',
      filterAllBtn: 'ყველა ჩანაწერი',
      filterSecurityBtn: 'უსაფრთხოება და ბლოკირებები',
      targetPrefix: 'სამიზნე:',
      emptyList: 'აუდიტის ჩანაწერები არ არის.',
    },
    stepUpModal: {
      title: 'მთავარი მფლობელის გაძლიერებული დადასტურება',
      body: 'შეიყვანეთ პაროლი მგრძნობიარე მართვის ქმედებების გასახსნელად 15 წუთით.',
      passwordPlaceholder: 'შეიყვანეთ პლატფორმის მფლობელის პაროლი',
      cancelBtn: 'გაუქმება',
      verifyBtn: 'იდენტობის დადასტურება',
    },
    deleteModal: {
      title: 'ორგანიზაციის სამუდამოდ წაშლა',
      warningPrefix: 'ეს სამუდამოდ წაშლის ორგანიზაციას',
      warningMiddle: 'და მის გამოწერის სივრცეს.',
      warningSuffix: 'შეიყვანეთ ორგანიზაციის ზუსტი სახელი და აუდიტის მიზეზი.',
      typeExactNamePrefix: 'ზუსტი სახელი:',
      auditReasonLabel: 'აუდიტის მიზეზი *',
      auditReasonPlaceholder: 'კონტრაქტის შეწყვეტა კლიენტის მოთხოვნით',
      cancelBtn: 'გაუქმება',
      confirmDeleteBtn: 'წაშლის დადასტურება',
    },
    plans: {
      starter: 'Starter',
      growth: 'Growth',
      enterprise: 'Enterprise',
    },
    cycles: {
      monthly: 'თვიური',
      quarterly: 'კვარტალური',
      annual: 'წლიური',
    },
    paymentMethods: {
      card: 'კორპორატიული ბარათი',
      wire_transfer: 'საბანკო გადარიცხვა',
      invoice_net30: 'ინვოისი Net-30',
      manual_entry: 'ხელით ჩანაწერი',
    },
  },
};
