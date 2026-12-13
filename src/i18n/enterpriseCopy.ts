import type {
  AdminPermissionKey,
  GranularPermissionCategory,
  GranularPermissionKey,
  ManagerDelegationFlags,
} from '../server/types';
import type { LocaleCode } from './types';

export type PermissionTemplateId =
  | 'team_coordinator'
  | 'rewards_manager'
  | 'analytics_lead'
  | 'hr_people_ops'
  | 'readonly_auditor';

export interface EnterpriseCopyBundle {
  stepUp: {
    badgeVerified: string;
    badgeRequired: string;
    verifyBtn: string;
    modalTitle: string;
    modalSubtitle: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    submitBtn: string;
    cancelBtn: string;
    inlineHint: string;
  };
  platformTabs: {
    tenants: string;
    governance: string;
    plansSettings: string;
    auditSecurity: string;
  };
  governance: {
    rootProtectedBadge: string;
    rootActorNote: string;
    secondaryReadOnlyNote: string;
    inviteTitle: string;
    inviteSubtitle: string;
    namePlaceholder: string;
    emailPlaceholder: string;
    inviteBtn: string;
    inviteIssuedTitle: string;
    superAdminsHeading: string;
    suspendBtn: string;
    reactivateBtn: string;
    revokeBtn: string;
    pendingInvitesHeading: string;
    orgAdminsHeading: string;
    demoteBtn: string;
    suspendAdminBtn: string;
    noOrgAdmins: string;
    occupiedSeatsLabel: string;
    businessInvitesHeading: string;
    businessInvitesSubtitle: string;
    intendedCompanyPlaceholder: string;
    intendedEmailPlaceholder: string;
    planTierLabel: string;
    seatLimitLabel: string;
    maxUsesLabel: string;
    expiresInDaysLabel: string;
    notesPlaceholder: string;
    createBusinessInviteBtn: string;
    issuedBusinessBannerTitle: string;
    copyCodeBtn: string;
    copyLinkBtn: string;
    regenerateBtn: string;
    usesLabel: string;
    redeemedByLabel: string;
    noBusinessInvites: string;
  };
  plansSettings: {
    settingsHeading: string;
    platformNameLabel: string;
    supportEmailLabel: string;
    allowAdditionalSuperAdminsLabel: string;
    requireStepUpLabel: string;
    defaultSeatLimitLabel: string;
    sessionTtlDaysLabel: string;
    trialEnabledLabel: string;
    defaultTrialDaysLabel: string;
    trialDefaultPlanLabel: string;
    trialSeatLimitLabel: string;
    allowManagerToAdminLabel: string;
    saveSettingsBtn: string;
    plansHeading: string;
    planNameLabel: string;
    monthlyPriceLabel: string;
    includedSeatsLabel: string;
    extraSeatPriceLabel: string;
    planActiveLabel: string;
    savePlanBtn: string;
  };
  auditSecurity: {
    chainValidBadge: string;
    chainBrokenBadge: string;
    entriesCheckedSuffix: string;
    securityDenialsHeading: string;
    noSecurityDenials: string;
    allAuditHeading: string;
  };
  orgAdmin: {
    departmentTeamLabel: string;
    noTeamOption: string;
    adminPermissionsHeading: string;
    ownerOnlyPermNote: string;
    permissionLabels: Record<AdminPermissionKey, string>;
    invitationsHeading: string;
    invitationsSubtitle: string;
    noInvitations: string;
    statusPending: string;
    statusAccepted: string;
    statusRevoked: string;
    statusExpired: string;
    revokeInviteBtn: string;
    reinviteBtn: string;
    copyLinkBtn: string;
    copiedNotice: string;
    brandingHeading: string;
    logoUrlLabel: string;
    logoUrlPlaceholder: string;
    subdomainLabel: string;
    subdomainPlaceholder: string;
    subdomainPreviewSuffix: string;
    workScheduleHeading: string;
    enforceWorkScheduleLabel: string;
    workStartLabel: string;
    workEndLabel: string;
    workDaysLabel: string;
  };
  entryPortal: {
    hubTitle: string;
    hubSubtitle: string;
    optionOwnerTitle: string;
    optionOwnerDesc: string;
    optionTrialTitle: string;
    optionTrialDesc: string;
    optionSignInTitle: string;
    optionSignInDesc: string;
    secondaryCodeLink: string;
    secondaryBizInviteLink: string;
    backToHubBtn: string;
    businessNameLabel: string;
    businessNamePlaceholder: string;
    ownerNameLabel: string;
    ownerNamePlaceholder: string;
    workEmailLabel: string;
    workEmailPlaceholder: string;
    phoneLabel: string;
    phonePlaceholder: string;
    countryLabel: string;
    currencyLabel: string;
    timezoneLabel: string;
    planLabel: string;
    billingCycleLabel: string;
    seatLimitLabel: string;
    cycleMonthly: string;
    cycleQuarterly: string;
    cycleAnnual: string;
    paymentConfirmLabel: string;
    createBusinessBtn: string;
    trialGuaranteeNote: string;
    startTrialBtnPrefix: string;
    startTrialBtnSuffix: string;
    signInAutoRouteNote: string;
    codePromptLabel: string;
    codePlaceholder: string;
    verifyCodeBtn: string;
    codeVerifiedTitle: string;
    assignedRoleLabel: string;
    assignedTeamLabel: string;
    joinCompanyBtn: string;
    bizInviteCodeLabel: string;
    bizInvitePlaceholder: string;
    verifyBizInviteBtn: string;
    bizInviteActivateTrial: string;
    bizInviteActivatePaid: string;
    completeBizInviteBtn: string;
  };
  trialBanner: {
    activeBadge: string;
    expiredBadge: string;
    daysRemainingSuffix: string;
    noAutoChargeNote: string;
    upgradePlanBtn: string;
  };
  orgAccessCodes: {
    sectionTitle: string;
    sectionSubtitle: string;
    managerSectionTitle: string;
    managerSectionSubtitle: string;
    employeeSectionTitle: string;
    employeeSectionSubtitle: string;
    delegatedEmployeeNotice: string;
    createManagerCodeBtn: string;
    createEmployeeCodeBtn: string;
    labelLabel: string;
    labelPlaceholder: string;
    teamLabel: string;
    anyTeamOption: string;
    maxUsesLabel: string;
    expiresInDaysLabel: string;
    templateLabel: string;
    customTemplateOption: string;
    generateBtn: string;
    copyCodeBtn: string;
    copyJoinLinkBtn: string;
    revokeBtn: string;
    regenerateBtn: string;
    usageLabel: string;
    joinedMembersLabel: string;
    noCodes: string;
    newlyIssuedLabel: string;
  };
  permissionsMatrix: {
    directoryHeading: string;
    directorySubtitle: string;
    searchPlaceholder: string;
    allRolesFilter: string;
    allTeamsFilter: string;
    allStatusFilter: string;
    selectMemberPrompt: string;
    roleTransitionHeading: string;
    promoteToManagerBtn: string;
    promoteToAdminBtn: string;
    demoteToEmployeeBtn: string;
    promoteToBranchAdminBtn: string;
    assignTeamLabel: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    confirmTransitionBtn: string;
    cancelBtn: string;
    matrixHeading: string;
    matrixSubtitle: string;
    templateHeading: string;
    applyTemplateBtn: string;
    clearCustomBtn: string;
    savePermissionsBtn: string;
    teamScopedOnlyLabel: string;
    ownerProtectedNote: string;
    selfEditNote: string;
    categoryLabels: Record<GranularPermissionCategory, string>;
    permissionLabels: Record<GranularPermissionKey, string>;
    templateLabels: Record<PermissionTemplateId, string>;
    stateInherited: string;
    stateGranted: string;
    stateRestricted: string;
    stateDenied: string;
    delegationHeading: string;
    delegationSubtitle: string;
    delegationLabels: Record<keyof ManagerDelegationFlags, string>;
  };
}

export const ENTERPRISE_COPY: Record<LocaleCode, EnterpriseCopyBundle> = {
  en: {
    stepUp: {
      badgeVerified: 'Step-Up Verified',
      badgeRequired: 'Step-Up Required for Sensitive Actions',
      verifyBtn: 'Verify Password',
      modalTitle: 'Super Admin Password Verification',
      modalSubtitle:
        'Confirm your administrator password to authorize sensitive platform governance actions for the next 15 minutes.',
      passwordLabel: 'Administrator Password',
      passwordPlaceholder: 'Enter your current password',
      submitBtn: 'Verify & Unlock',
      cancelBtn: 'Cancel',
      inlineHint: 'Administrator password (required if step-up verification has not been completed)',
    },
    platformTabs: {
      tenants: 'Organizations & Tenants',
      governance: 'Super Admin Governance',
      plansSettings: 'Global Plans & Settings',
      auditSecurity: 'Audit & Security',
    },
    governance: {
      rootProtectedBadge: 'ROOT PROTECTED',
      rootActorNote: 'Original Root Super Admin — full platform authority active.',
      secondaryReadOnlyNote:
        'Secondary Super Admin — creating Super Admins and altering global platform settings are restricted to the Root Super Admin.',
      inviteTitle: 'Provision Secondary Super Admin',
      inviteSubtitle:
        'Root Super Admin only. Issues a single-use cryptographic invitation token.',
      namePlaceholder: 'Full Name',
      emailPlaceholder: 'superadmin@focusrewards.com',
      inviteBtn: 'Create Super Admin Invite',
      inviteIssuedTitle: 'One-Time Super Admin Invitation Token',
      superAdminsHeading: 'Platform Super Administrators',
      suspendBtn: 'Suspend',
      reactivateBtn: 'Reactivate',
      revokeBtn: 'Revoke Access',
      pendingInvitesHeading: 'Super Admin Invitations',
      orgAdminsHeading: 'Organization Owners & Admins',
      demoteBtn: 'Demote to Employee',
      suspendAdminBtn: 'Suspend Admin',
      noOrgAdmins: 'No organization owners or admins assigned.',
      occupiedSeatsLabel: 'Seats',
      businessInvitesHeading: 'Business Onboarding Invitations',
      businessInvitesSubtitle:
        'Generate cryptographically verified BIZ codes and invitation links for new organizations. Grants isolated Business Owner workspace access only.',
      intendedCompanyPlaceholder: 'Intended Company Name (optional)',
      intendedEmailPlaceholder: 'Intended Owner Email (optional)',
      planTierLabel: 'Target Plan Tier',
      seatLimitLabel: 'Seat Allocation',
      maxUsesLabel: 'Max Uses',
      expiresInDaysLabel: 'Expires In (Days)',
      notesPlaceholder: 'Onboarding notes (optional)',
      createBusinessInviteBtn: 'Generate Business Invite',
      issuedBusinessBannerTitle: 'New Business Onboarding Code & Link Ready',
      copyCodeBtn: 'Copy Code',
      copyLinkBtn: 'Copy Invite Link',
      regenerateBtn: 'Regenerate',
      usesLabel: 'Uses',
      redeemedByLabel: 'Registered Businesses',
      noBusinessInvites: 'No business onboarding invitations generated yet.',
    },
    plansSettings: {
      settingsHeading: 'Global Platform Governance Settings',
      platformNameLabel: 'Platform Name',
      supportEmailLabel: 'Global Support Email',
      allowAdditionalSuperAdminsLabel: 'Allow Root Super Admin to provision secondary Super Admins',
      requireStepUpLabel: 'Require password step-up for sensitive platform actions',
      defaultSeatLimitLabel: 'Default Seat Limit for New Tenants',
      sessionTtlDaysLabel: 'Session Lifetime (Days)',
      trialEnabledLabel: 'Enable Free Trial Self-Service Onboarding',
      defaultTrialDaysLabel: 'Default Free Trial Length (Days)',
      trialDefaultPlanLabel: 'Default Free Trial Tier',
      trialSeatLimitLabel: 'Free Trial Seat Cap',
      allowManagerToAdminLabel: 'Allow Business Owners to promote Managers to Company Admin',
      saveSettingsBtn: 'Save Platform Settings',
      plansHeading: 'Global Subscription Tiers & Pricing',
      planNameLabel: 'Plan Display Name',
      monthlyPriceLabel: 'Monthly Price (USD)',
      includedSeatsLabel: 'Included Seats',
      extraSeatPriceLabel: 'Extra Seat Price (USD)',
      planActiveLabel: 'Plan Active',
      savePlanBtn: 'Save Plan Tier',
    },
    auditSecurity: {
      chainValidBadge: 'Audit Hash-Chain Verified',
      chainBrokenBadge: 'Audit Integrity Alert',
      entriesCheckedSuffix: 'sealed entries verified',
      securityDenialsHeading: 'Security Access Denials & Cross-Tenant Alerts',
      noSecurityDenials: 'No security denials or cross-tenant violations logged.',
      allAuditHeading: 'Global Tamper-Evident Audit Stream',
    },
    orgAdmin: {
      departmentTeamLabel: 'Department / Team',
      noTeamOption: 'No Assigned Team',
      adminPermissionsHeading: 'Business Admin Granular Permissions',
      ownerOnlyPermNote: 'Only the Business Owner can modify Business Admin permissions.',
      permissionLabels: {
        manage_users: 'Manage Users & Invites',
        manage_teams: 'Manage Teams & Hierarchy',
        manage_rewards: 'Manage Rewards Catalog',
        manage_redemptions: 'Approve Redemptions',
        manage_settings: 'Manage Company Settings',
        view_analytics: 'View Company Analytics',
        view_audit: 'View Audit & Exports',
        manage_tasks: 'Manage Tasks & Goals',
      },
      invitationsHeading: 'Organization Invitations & Access Links',
      invitationsSubtitle:
        'Track pending, accepted, expired, and revoked invitations. Revoking an invitation immediately invalidates its token.',
      noInvitations: 'No user invitations issued for this organization yet.',
      statusPending: 'Pending',
      statusAccepted: 'Accepted',
      statusRevoked: 'Revoked',
      statusExpired: 'Expired',
      revokeInviteBtn: 'Revoke',
      reinviteBtn: 'Re-issue Token',
      copyLinkBtn: 'Copy Invite Link',
      copiedNotice: 'Copied',
      brandingHeading: 'Workspace Branding & Custom Subdomain',
      logoUrlLabel: 'Company Logo URL (HTTPS or relative path)',
      logoUrlPlaceholder: 'https://company.com/logo.png',
      subdomainLabel: 'Custom Workspace Subdomain Slug',
      subdomainPlaceholder: 'acme-corp',
      subdomainPreviewSuffix: '.focusrewards.com',
      workScheduleHeading: 'Corporate Work Schedule Hours',
      enforceWorkScheduleLabel: 'Restrict FocusCoin earning to organization work schedule hours',
      workStartLabel: 'Workday Start',
      workEndLabel: 'Workday End',
      workDaysLabel: 'Active Workdays',
    },
    entryPortal: {
      hubTitle: 'Enterprise Workforce Focus & Rewards',
      hubSubtitle: 'Choose your path to launch an isolated company workspace or join your organization.',
      optionOwnerTitle: "I'm a Business Owner",
      optionOwnerDesc: 'Create a dedicated company workspace, configure billing & seat allocation, and invite managers.',
      optionTrialTitle: 'Try FOCUS Rewards Free',
      optionTrialDesc: 'Launch a full-featured workspace instantly with zero card charges or auto-renewal.',
      optionSignInTitle: 'Already Have an Account?',
      optionSignInDesc: 'Sign in with your work email to auto-route straight into your verified workspace.',
      secondaryCodeLink: 'Join with Organization Code',
      secondaryBizInviteLink: 'Have a Platform Business Invite?',
      backToHubBtn: 'Back to Entry Options',
      businessNameLabel: 'Company / Business Name',
      businessNamePlaceholder: 'Acme Enterprise Ltd.',
      ownerNameLabel: 'Owner Full Name',
      ownerNamePlaceholder: 'Jordan Alvarez',
      workEmailLabel: 'Work Email',
      workEmailPlaceholder: 'owner@company.com',
      phoneLabel: 'Business Phone (Optional)',
      phonePlaceholder: '+1-555-0190',
      countryLabel: 'Country Code',
      currencyLabel: 'Workspace Currency',
      timezoneLabel: 'Primary Timezone',
      planLabel: 'Enterprise Plan Tier',
      billingCycleLabel: 'Billing Cycle',
      seatLimitLabel: 'Allocated Seats',
      cycleMonthly: 'Monthly',
      cycleQuarterly: 'Quarterly',
      cycleAnnual: 'Annual (10% off)',
      paymentConfirmLabel: 'Confirm corporate subscription activation & billing terms',
      createBusinessBtn: 'Create Business Account',
      trialGuaranteeNote: 'Zero credit card required. Trial ends cleanly with no automatic billing charges.',
      startTrialBtnPrefix: 'Start',
      startTrialBtnSuffix: 'Day Free Trial',
      signInAutoRouteNote: 'Your workspace view is routed automatically from your verified account role.',
      codePromptLabel: 'Organization Access Code',
      codePlaceholder: 'EMP-XXXX-XXXX or MGR-XXXX-XXXX',
      verifyCodeBtn: 'Verify Code',
      codeVerifiedTitle: 'Organization Invitation Verified',
      assignedRoleLabel: 'Assigned Role',
      assignedTeamLabel: 'Assigned Team',
      joinCompanyBtn: 'Join Organization',
      bizInviteCodeLabel: 'Platform Business Invite Code or Token',
      bizInvitePlaceholder: 'BIZ-XXXX-XXXX or invite token',
      verifyBizInviteBtn: 'Validate Business Invite',
      bizInviteActivateTrial: 'Start with Free Trial ($0 due)',
      bizInviteActivatePaid: 'Activate Paid Plan Immediately',
      completeBizInviteBtn: 'Launch Invited Workspace',
    },
    trialBanner: {
      activeBadge: 'Enterprise Free Trial Active',
      expiredBadge: 'Free Trial Ended',
      daysRemainingSuffix: 'days remaining',
      noAutoChargeNote: 'No card on file · Zero auto-charges when trial ends',
      upgradePlanBtn: 'Upgrade Plan',
    },
    orgAccessCodes: {
      sectionTitle: 'Role-Based Organization Access Codes',
      sectionSubtitle: 'Issue revocable invitation codes that automatically assign Manager or Employee roles.',
      managerSectionTitle: 'Manager Invitation Codes (MGR-XXXX)',
      managerSectionSubtitle: 'Assigns the Team Manager role with optional department binding and preset permissions.',
      employeeSectionTitle: 'Employee Invitation Codes (EMP-XXXX)',
      employeeSectionSubtitle: 'Fast self-onboarding for team members into their assigned team.',
      delegatedEmployeeNotice: 'Team-scoped mode: codes you generate onboard employees exclusively into your assigned teams.',
      createManagerCodeBtn: 'New Manager Code',
      createEmployeeCodeBtn: 'New Employee Code',
      labelLabel: 'Code Label / Cohort',
      labelPlaceholder: 'Q4 Engineering Onboarding',
      teamLabel: 'Target Team / Department',
      anyTeamOption: 'Organization Default Team',
      maxUsesLabel: 'Max Uses',
      expiresInDaysLabel: 'Expires (Days)',
      templateLabel: 'Preset Permission Template',
      customTemplateOption: 'Role Default Permissions',
      generateBtn: 'Generate Code',
      copyCodeBtn: 'Copy Code',
      copyJoinLinkBtn: 'Copy Join Link',
      revokeBtn: 'Revoke',
      regenerateBtn: 'Regenerate',
      usageLabel: 'Redemptions',
      joinedMembersLabel: 'Members Joined via Code',
      noCodes: 'No invitation codes created yet.',
      newlyIssuedLabel: 'Latest Generated Code (share securely)',
    },
    permissionsMatrix: {
      directoryHeading: 'Employee & Manager Directory, Promotions & Permissions',
      directorySubtitle: 'Manage organizational hierarchy, execute safe role transitions, and customize 5-category granular access.',
      searchPlaceholder: 'Search by name or email...',
      allRolesFilter: 'All Roles',
      allTeamsFilter: 'All Teams',
      allStatusFilter: 'All Statuses',
      selectMemberPrompt: 'Select any team member on the left to inspect or manage their role & permissions.',
      roleTransitionHeading: 'Role Promotion & Demotion',
      promoteToManagerBtn: 'Promote to Manager',
      promoteToAdminBtn: 'Promote to Company Admin',
      demoteToEmployeeBtn: 'Demote to Employee',
      promoteToBranchAdminBtn: 'Assign Branch Admin',
      assignTeamLabel: 'Assigned Team / Department',
      reasonLabel: 'Audit Reason (optional)',
      reasonPlaceholder: 'Q4 department leadership appointment',
      confirmTransitionBtn: 'Confirm Role Change',
      cancelBtn: 'Cancel',
      matrixHeading: '5-Category Granular Custom Permissions',
      matrixSubtitle: 'Access rule: (Role Defaults + Granted) − Restricted. Explicit restrictions always take precedence.',
      templateHeading: 'Apply Quick Preset Template',
      applyTemplateBtn: 'Apply Preset',
      clearCustomBtn: 'Reset to Role Defaults',
      savePermissionsBtn: 'Save Custom Permissions',
      teamScopedOnlyLabel: 'Restrict this member’s management view to their assigned team(s) only',
      ownerProtectedNote: 'Business Owners and Platform Super Admins hold full authority and cannot be edited here.',
      selfEditNote: 'You cannot modify your own role or permission matrix for separation-of-duties security.',
      categoryLabels: {
        user_management: 'User Management',
        focus_management: 'Focus Management',
        rewards_management: 'Rewards Management',
        analytics: 'Analytics & Reporting',
        organization_management: 'Organization Management',
        bonus_management: 'Bonus Management',
      },
      permissionLabels: {
        'users:view': 'View Directory Members',
        'users:invite': 'Invite Members & Codes',
        'users:create': 'Create Direct Users',
        'users:edit': 'Edit Member Profiles',
        'users:suspend': 'Suspend / Reactivate',
        'users:assign_roles': 'Promote / Assign Roles',
        'users:manage_teams': 'Assign Member Teams',
        'focus:view_sessions': 'View Focus Sessions',
        'focus:view_team_activity': 'View Team Activity',
        'focus:manage_team_sessions': 'Manage Team Tasks & Goals',
        'focus:view_attendance': 'View Attendance Logs',
        'rewards:view': 'View Rewards Catalog',
        'rewards:create': 'Create Rewards',
        'rewards:edit': 'Edit Rewards',
        'rewards:delete': 'Delete Rewards',
        'rewards:manage_inventory': 'Manage Reward Stock',
        'rewards:approve_redemptions': 'Approve Redemptions',
        'rewards:manage_points': 'Adjust FocusCoins',
        'analytics:view_personal': 'Personal Analytics',
        'analytics:view_team': 'Team Analytics',
        'analytics:view_org': 'Organization Analytics',
        'analytics:export_reports': 'Export CSV / JSON Reports',
        'analytics:view_financial': 'Financial & Budget Metrics',
        'org:view_settings': 'View Company Settings',
        'org:edit_settings': 'Edit Company Settings',
        'org:manage_teams': 'Create & Edit Teams',
        'org:view_audit': 'View Audit Trail',
        'org:manage_billing': 'Manage Billing & Plan',
        'bonus:view': 'View Bonus Management',
        'bonus:manage_budgets': 'Manage Bonus Budgets',
        'bonus:manage_goals': 'Create & Edit Performance Goals',
        'bonus:verify_goals': 'Verify Goal Measurements',
        'bonus:generate_recommendations': 'Generate Bonus Recommendations',
        'bonus:review_manager': 'Manager Bonus Review',
        'bonus:review_hr': 'HR / Designated Bonus Review',
        'bonus:approve_final': 'Final Financial Bonus Approval',
        'bonus:distribute': 'Distribute & Export Payroll',
        'bonus:view_reports': 'View Bonus Reports & History',
        'bonus:manage_settings': 'Configure Bonus Policies',
      },
      templateLabels: {
        team_coordinator: 'Team Coordinator (Team-Scoped)',
        rewards_manager: 'Rewards & Perks Manager',
        analytics_lead: 'Analytics & Reporting Lead',
        hr_people_ops: 'HR & People Operations',
        readonly_auditor: 'Read-Only Compliance Auditor',
      },
      stateInherited: 'Inherited',
      stateGranted: 'Granted +',
      stateRestricted: 'Restricted -',
      stateDenied: 'Off',
      delegationHeading: 'Manager Delegation Authorities',
      delegationSubtitle: 'Delegated abilities remain strictly confined to this Manager’s assigned teams.',
      delegationLabels: {
        canInviteEmployees: 'Invite employees into assigned teams',
        canGenerateEmployeeCodes: 'Generate Employee (EMP-) access codes for assigned teams',
        canPromoteToManager: 'Promote in-team employees to Manager',
        canAssignPermissions: 'Assign custom employee permissions within assigned teams',
      },
    },
  },
  he: {
    stepUp: {
      badgeVerified: 'אימות סיסמה פעיל',
      badgeRequired: 'נדרש אימות סיסמה לפעולות רגישות',
      verifyBtn: 'אימות סיסמה',
      modalTitle: 'אימות סיסמה של מנהל-על',
      modalSubtitle:
        'אשרו את סיסמת המנהל שלכם כדי לאשר פעולות פלטפורמה רגישות למשך 15 הדקות הקרובות.',
      passwordLabel: 'סיסמת מנהל',
      passwordPlaceholder: 'הזינו את הסיסמה הנוכחית',
      submitBtn: 'אימות ושחרור גישה',
      cancelBtn: 'ביטול',
      inlineHint: 'סיסמת מנהל (נדרשת אם טרם בוצע אימות שלב-נוסף)',
    },
    platformTabs: {
      tenants: 'ארגונים ולקוחות',
      governance: 'ממשל מנהלי-על',
      plansSettings: 'תוכניות והגדרות גלובליות',
      auditSecurity: 'ביקורת ואבטחה',
    },
    governance: {
      rootProtectedBadge: 'חשבון שורש מוגן',
      rootActorNote: 'מנהל-העל הראשי המקורי — שליטה מלאה בפלטפורמה פעילה.',
      secondaryReadOnlyNote:
        'מנהל-על משני — יצירת מנהלי-על ושינוי הגדרות פלטפורמה גלובליות מוגבלים למנהל-העל הראשי בלבד.',
      inviteTitle: 'הקמת מנהל-על משני',
      inviteSubtitle: 'זמין למנהל-העל הראשי בלבד. מנפיק אסימון הזמנה חד-פעמי מוצפן.',
      namePlaceholder: 'שם מלא',
      emailPlaceholder: 'superadmin@focusrewards.com',
      inviteBtn: 'יצירת הזמנת מנהל-על',
      inviteIssuedTitle: 'קוד הזמנה חד-פעמי למנהל-על',
      superAdminsHeading: 'מנהלי-העל של הפלטפורמה',
      suspendBtn: 'השעיה',
      reactivateBtn: 'הפעלה מחדש',
      revokeBtn: 'ביטול גישה',
      pendingInvitesHeading: 'הזמנות מנהלי-על',
      orgAdminsHeading: 'בעלי ומנהלי הארגון',
      demoteBtn: 'העברה לתפקיד עובד',
      suspendAdminBtn: 'השעיית מנהל',
      noOrgAdmins: 'אין בעלים או מנהלים משויכים לארגון זה.',
      occupiedSeatsLabel: 'מושבים',
      businessInvitesHeading: 'הזמנות הצטרפות לעסקים',
      businessInvitesSubtitle:
        'הפקת קודי BIZ מאובטחים וקישורי הצטרפות להקמת עסק חדש. מעניק גישת בעל עסק לסביבה מבודדת בלבד.',
      intendedCompanyPlaceholder: 'שם החברה המיועדת (אופציונלי)',
      intendedEmailPlaceholder: 'דוא״ל בעל העסק המיועד (אופציונלי)',
      planTierLabel: 'תוכנית מיועדת',
      seatLimitLabel: 'מכסת מושבים',
      maxUsesLabel: 'מקסימום שימושים',
      expiresInDaysLabel: 'תוקף בימים',
      notesPlaceholder: 'הערות הצטרפות (אופציונלי)',
      createBusinessInviteBtn: 'הפקת הזמנת עסק חדשה',
      issuedBusinessBannerTitle: 'קוד וקישור הצטרפות לעסק הונפקו בהצלחה',
      copyCodeBtn: 'העתקת קוד',
      copyLinkBtn: 'העתקת קישור',
      regenerateBtn: 'הנפקה מחדש',
      usesLabel: 'מימושים',
      redeemedByLabel: 'עסקים שנרשמו',
      noBusinessInvites: 'טרם הונפקו הזמנות הצטרפות לעסקים.',
    },
    plansSettings: {
      settingsHeading: 'הגדרות ממשל גלובליות של הפלטפורמה',
      platformNameLabel: 'שם הפלטפורמה',
      supportEmailLabel: 'דוא״ל תמיכה גלובלי',
      allowAdditionalSuperAdminsLabel: 'לאפשר למנהל-העל הראשי להקים מנהלי-על משניים',
      requireStepUpLabel: 'לדרוש אימות סיסמה נוסף לפעולות רגישות בפלטפורמה',
      defaultSeatLimitLabel: 'מכסת מושבים ברירת מחדל לארגון חדש',
      sessionTtlDaysLabel: 'תוקף התחברות (ימים)',
      trialEnabledLabel: 'לאפשר פתיחת ניסיון חינם עצמאית לעסקים',
      defaultTrialDaysLabel: 'אורך תקופת ניסיון חינם (ימים)',
      trialDefaultPlanLabel: 'תוכנית ברירת מחדל לניסיון חינם',
      trialSeatLimitLabel: 'מכסת מושבים בתקופת ניסיון',
      allowManagerToAdminLabel: 'לאפשר לבעלי עסקים לקדם מנהלים לתפקיד מנהל חברה',
      saveSettingsBtn: 'שמירת הגדרות פלטפורמה',
      plansHeading: 'רמות מנוי ותמחור גלובליות',
      planNameLabel: 'שם תוכנית לתצוגה',
      monthlyPriceLabel: 'מחיר חודשי (USD)',
      includedSeatsLabel: 'מושבים כלולים',
      extraSeatPriceLabel: 'מחיר מושב נוסף (USD)',
      planActiveLabel: 'תוכנית פעילה',
      savePlanBtn: 'שמירת תוכנית',
    },
    auditSecurity: {
      chainValidBadge: 'שרשרת גיבוב ביקורת מאומתת',
      chainBrokenBadge: 'התראת שלמות ביקורת',
      entriesCheckedSuffix: 'רשומות חתומות נבדקו',
      securityDenialsHeading: 'חסימות גישה וניסיונות חוצי-ארגונים',
      noSecurityDenials: 'לא נרשמו הפרות גישה או חסימות אבטחה.',
      allAuditHeading: 'זרם ביקורת גלובלי חתום קריפטוגרפית',
    },
    orgAdmin: {
      departmentTeamLabel: 'מחלקה / צוות',
      noTeamOption: 'ללא צוות משויך',
      adminPermissionsHeading: 'הרשאות מפורטות למנהל עסקי',
      ownerOnlyPermNote: 'רק בעל העסק רשאי לעדכן הרשאות של מנהל עסקי.',
      permissionLabels: {
        manage_users: 'ניהול משתמשים והזמנות',
        manage_teams: 'ניהול צוותים והיררכיה',
        manage_rewards: 'ניהול קטלוג תגמולים',
        manage_redemptions: 'אישור מימושים',
        manage_settings: 'ניהול הגדרות ארגון',
        view_analytics: 'צפייה באנליטיקה',
        view_audit: 'צפייה בביקורת וייצוא',
        manage_tasks: 'ניהול משימות ויעדים',
      },
      invitationsHeading: 'הזמנות ארגון וקישורי הצטרפות',
      invitationsSubtitle:
        'מעקב אחר הזמנות ממתינות, שאושרו, שפג תוקפן ושבוטלו. ביטול הזמנה פוסל מיד את הקוד שלה.',
      noInvitations: 'טרם הונפקו הזמנות משתמשים בארגון זה.',
      statusPending: 'ממתין',
      statusAccepted: 'אושר',
      statusRevoked: 'בוטל',
      statusExpired: 'פג תוקף',
      revokeInviteBtn: 'ביטול הזמנה',
      reinviteBtn: 'הנפקת קוד חדש',
      copyLinkBtn: 'העתקת קישור הזמנה',
      copiedNotice: 'הועתק',
      brandingHeading: 'מיתוג סביבת עבודה ותת-דומיין מותאם',
      logoUrlLabel: 'כתובת לוגו חברה (HTTPS או נתיב יחסי)',
      logoUrlPlaceholder: 'https://company.com/logo.png',
      subdomainLabel: 'תת-דומיין ארגוני מותאם',
      subdomainPlaceholder: 'acme-corp',
      subdomainPreviewSuffix: '.focusrewards.com',
      workScheduleHeading: 'שעות עבודה רשמיות בארגון',
      enforceWorkScheduleLabel: 'הגבלת צבירת FocusCoins לשעות העבודה המוגדרות בארגון',
      workStartLabel: 'שעת התחלה',
      workEndLabel: 'שעת סיום',
      workDaysLabel: 'ימי עבודה פעילים',
    },
    entryPortal: {
      hubTitle: 'פלטפורמת מיקוד ותמריצים ארגונית',
      hubSubtitle: 'בחרו את המסלול המתאים להקמת סביבת עבודה חדשה או לכניסה לחשבון קיים.',
      optionOwnerTitle: 'אני בעל עסק / מנהל חברה',
      optionOwnerDesc: 'פתיחת סביבת חברה מבודדת, בחירת תוכנית והקצאת מושבים וצוותים.',
      optionTrialTitle: 'נסו את FOCUS Rewards בחינם',
      optionTrialDesc: 'התנסות מלאה בסביבת ארגון ללא כרטיס אשראי וללא חיוב אוטומטי.',
      optionSignInTitle: 'כבר יש לכם חשבון?',
      optionSignInDesc: 'התחברו עם דוא״ל ארגוני לניתוב אוטומטי על פי ההרשאות המאומתות שלכם.',
      secondaryCodeLink: 'הצטרפות עם קוד ארגון',
      secondaryBizInviteLink: 'יש ברשותי קוד הזמנת עסק מהפלטפורמה',
      backToHubBtn: 'חזרה לאפשרויות הכניסה',
      businessNameLabel: 'שם החברה / העסק',
      businessNamePlaceholder: 'אקמי אנטרפרייז בע״מ',
      ownerNameLabel: 'שם בעל העסק',
      ownerNamePlaceholder: 'ירדן לוי',
      workEmailLabel: 'דוא״ל עסקי',
      workEmailPlaceholder: 'owner@company.com',
      phoneLabel: 'טלפון עסקי (אופציונלי)',
      phonePlaceholder: '+972-50-000-0000',
      countryLabel: 'קוד מדינה',
      currencyLabel: 'מטבע',
      timezoneLabel: 'אזור זמן',
      planLabel: 'תוכנית עסקית',
      billingCycleLabel: 'מחזור חיוב',
      seatLimitLabel: 'מכסת מושבים',
      cycleMonthly: 'חודשי',
      cycleQuarterly: 'רבעוני',
      cycleAnnual: 'שנתי (10% הנחה)',
      paymentConfirmLabel: 'אישור הפעלת מנוי עסקי ותנאי החיוב',
      createBusinessBtn: 'פתיחת חשבון עסקי',
      trialGuaranteeNote: 'ללא הזנת כרטיס אשראי. תקופת הניסיון מסתיימת ללא שום חיוב אוטומטי.',
      startTrialBtnPrefix: 'התחלת ניסיון חינם ל-',
      startTrialBtnSuffix: 'ימים',
      signInAutoRouteNote: 'מסך היעד נפתח אוטומטית בהתאם לתפקידכם ולהרשאות המאומתות בשרת.',
      codePromptLabel: 'קוד הצטרפות ארגוני',
      codePlaceholder: 'EMP-XXXX-XXXX או MGR-XXXX-XXXX',
      verifyCodeBtn: 'בדיקת קוד',
      codeVerifiedTitle: 'קוד הארגון אומת בהצלחה',
      assignedRoleLabel: 'תפקיד שיוקצה',
      assignedTeamLabel: 'צוות משויך',
      joinCompanyBtn: 'הצטרפות לארגון',
      bizInviteCodeLabel: 'קוד הזמנה להקמת עסק',
      bizInvitePlaceholder: 'הזינו קוד BIZ-XXXX-XXXX או קוד הזמנה',
      verifyBizInviteBtn: 'אימות הזמנת עסק',
      bizInviteActivateTrial: 'התחלה עם ניסיון חינם ($0 לחיוב)',
      bizInviteActivatePaid: 'הפעלת תוכנית בתשלום מיידית',
      completeBizInviteBtn: 'הקמת סביבת עבודה מוזמנת',
    },
    trialBanner: {
      activeBadge: 'תקופת ניסיון חינם פעילה',
      expiredBadge: 'תקופת הניסיון הסתיימה',
      daysRemainingSuffix: 'ימים נותרו',
      noAutoChargeNote: 'ללא כרטיס אשראי · אפס חיובים אוטומטיים בסיום הניסיון',
      upgradePlanBtn: 'שדרוג תוכנית',
    },
    orgAccessCodes: {
      sectionTitle: 'קודי הצטרפות ארגוניים מבוססי תפקיד',
      sectionSubtitle: 'הנפקת קודים ניתנים לביטול המקצים אוטומטית תפקיד מנהל או עובד.',
      managerSectionTitle: 'קודי הזמנה למנהלים (MGR-XXXX)',
      managerSectionSubtitle: 'מקצה תפקיד מנהל צוות עם שיוך מחלקה והרשאות מוגדרות מראש.',
      employeeSectionTitle: 'קודי הזמנה לעובדים (EMP-XXXX)',
      employeeSectionSubtitle: 'הצטרפות מהירה ובטוחה של עובדים לצוות המוגדר.',
      delegatedEmployeeNotice: 'מצב מואצל: קודים שתנפיקו יצרפו עובדים אך ורק לצוותים המשויכים אליכם.',
      createManagerCodeBtn: 'קוד מנהל חדש',
      createEmployeeCodeBtn: 'קוד עובד חדש',
      labelLabel: 'תווית / קבוצת הצטרפות',
      labelPlaceholder: 'קליטת עובדי Q4',
      teamLabel: 'צוות / מחלקת יעד',
      anyTeamOption: 'צוות ברירת מחדל בארגון',
      maxUsesLabel: 'מקסימום שימושים',
      expiresInDaysLabel: 'תוקף (ימים)',
      templateLabel: 'תבנית הרשאות מוגדרת מראש',
      customTemplateOption: 'הרשאות ברירת מחדל של התפקיד',
      generateBtn: 'יצירת קוד',
      copyCodeBtn: 'העתקת קוד',
      copyJoinLinkBtn: 'העתקת קישור הצטרפות',
      revokeBtn: 'ביטול קוד',
      regenerateBtn: 'הנפקה מחדש',
      usageLabel: 'שימושים',
      joinedMembersLabel: 'חברים שהצטרפו באמצעות הקוד',
      noCodes: 'טרם נוצרו קודי הצטרפות ארגוניים.',
      newlyIssuedLabel: 'קוד חדש שהונפק (לשיתוף מאובטח)',
    },
    permissionsMatrix: {
      directoryHeading: 'ספריית עובדים ומנהלים, קידומים והרשאות',
      directorySubtitle: 'ניהול היררכיה ארגונית, העלאה או הורדה בתפקיד והגדרת הרשאות מפורטות ב-5 קטגוריות.',
      searchPlaceholder: 'חיפוש לפי שם או דוא״ל...',
      allRolesFilter: 'כל התפקידים',
      allTeamsFilter: 'כל הצוותים',
      allStatusFilter: 'כל הסטטוסים',
      selectMemberPrompt: 'בחרו חבר צוות מהרשימה כדי לצפות או לעדכן את התפקיד וההרשאות שלו.',
      roleTransitionHeading: 'קידום והעברה בתפקיד',
      promoteToManagerBtn: 'קידום למנהל צוות',
      promoteToAdminBtn: 'קידום למנהל חברה',
      demoteToEmployeeBtn: 'העברה לתפקיד עובד',
      promoteToBranchAdminBtn: 'מינוי למנהל סניף',
      assignTeamLabel: 'צוות / מחלקה משויכת',
      reasonLabel: 'סיבה לתיעוד בביקורת (אופציונלי)',
      reasonPlaceholder: 'מינוי לניהול צוות',
      confirmTransitionBtn: 'אישור שינוי תפקיד',
      cancelBtn: 'ביטול',
      matrixHeading: 'מטריצת הרשאות מותאמת (5 קטגוריות)',
      matrixSubtitle: 'כלל הגישה: (הרשאות התפקיד + הרשאות שניתנו) פחות הגבלות. הגבלה מפורשת תמיד גוברת.',
      templateHeading: 'החלת תבנית הרשאות מהירה',
      applyTemplateBtn: 'החלת תבנית',
      clearCustomBtn: 'איפוס לברירת מחדל',
      savePermissionsBtn: 'שמירת הרשאות מותאמות',
      teamScopedOnlyLabel: 'הגבלת גישת הניהול לצוותים המשויכים בלבד',
      ownerProtectedNote: 'לבעל העסק ולמנהל-העל סמכות מלאה שאינה ניתנת לצמצום כאן.',
      selfEditNote: 'מטעמי הפרדת סמכויות לא ניתן לערוך את התפקיד או ההרשאות של עצמכם.',
      categoryLabels: {
        user_management: 'ניהול משתמשים',
        focus_management: 'ניהול מיקוד ומשימות',
        rewards_management: 'ניהול הטבות ומטבעות',
        analytics: 'אנליטיקה ודוחות',
        organization_management: 'ניהול הארגון',
        bonus_management: 'ניהול בונוסים ותגמולים',
      },
      permissionLabels: {
        'users:view': 'צפייה בספריית משתמשים',
        'users:invite': 'הזמנת משתמשים וקודים',
        'users:create': 'יצירת משתמש ישירה',
        'users:edit': 'עריכת פרטי משתמש',
        'users:suspend': 'השעיה והפעלה מחדש',
        'users:assign_roles': 'קידום והקצאת תפקידים',
        'users:manage_teams': 'שיוך לצוותים',
        'focus:view_sessions': 'צפייה במפגשי מיקוד אישיים',
        'focus:view_team_activity': 'צפייה בפעילות הצוות',
        'focus:manage_team_sessions': 'ניהול משימות ויעדי צוות',
        'focus:view_attendance': 'צפייה ברישומי נוכחות',
        'rewards:view': 'צפייה בקטלוג הטבות',
        'rewards:create': 'יצירת הטבות',
        'rewards:edit': 'עריכת הטבות',
        'rewards:delete': 'מחיקת הטבות',
        'rewards:manage_inventory': 'ניהול מלאי הטבות',
        'rewards:approve_redemptions': 'אישור מימושים',
        'rewards:manage_points': 'התאמת יתרת FocusCoins',
        'analytics:view_personal': 'אנליטיקה אישית',
        'analytics:view_team': 'אנליטיקת צוות',
        'analytics:view_org': 'אנליטיקה ארגונית',
        'analytics:export_reports': 'ייצוא דוחות CSV / JSON',
        'analytics:view_financial': 'נתונים פיננסיים ותקציב',
        'org:view_settings': 'צפייה בהגדרות ארגון',
        'org:edit_settings': 'עריכת הגדרות ארגון',
        'org:manage_teams': 'יצירה ועריכת צוותים',
        'org:view_audit': 'צפייה ביומן ביקורת',
        'org:manage_billing': 'ניהול מנוי וחיובים',
        'bonus:view': 'צפייה בניהול בונוסים',
        'bonus:manage_budgets': 'ניהול תקציבי בונוסים',
        'bonus:manage_goals': 'יצירה ועריכת יעדי ביצוע',
        'bonus:verify_goals': 'אימות מדידות יעדים',
        'bonus:generate_recommendations': 'הפקת המלצות בונוס',
        'bonus:review_manager': 'סקירת מנהל לבונוסים',
        'bonus:review_hr': 'סקירת משאבי אנוש לבונוסים',
        'bonus:approve_final': 'אישור סופי לבונוס כספי',
        'bonus:distribute': 'חלוקת תגמולים וייצוא שכר',
        'bonus:view_reports': 'צפייה בדוחות והיסטוריית בונוסים',
        'bonus:manage_settings': 'הגדרות מדיניות בונוסים',
      },
      templateLabels: {
        team_coordinator: 'רכז צוות (מוגבל לצוות)',
        rewards_manager: 'מנהל הטבות ותגמולים',
        analytics_lead: 'מוביל אנליטיקה ודוחות',
        hr_people_ops: 'משאבי אנוש ותפעול אנשים',
        readonly_auditor: 'מבקר קריאה בלבד',
      },
      stateInherited: 'מוקנה מהתפקיד',
      stateGranted: 'הוענק +',
      stateRestricted: 'מוגבל -',
      stateDenied: 'כבוי',
      delegationHeading: 'סמכויות מואצלות למנהל',
      delegationSubtitle: 'סמכויות מואצלות תקפות אך ורק לצוותים שבאחריות מנהל זה.',
      delegationLabels: {
        canInviteEmployees: 'הזמנת עובדים לצוותים המשויכים',
        canGenerateEmployeeCodes: 'הפקת קודי עובדים (EMP-) לצוותים המשויכים',
        canPromoteToManager: 'קידום עובד בצוות לתפקיד מנהל',
        canAssignPermissions: 'התאמת הרשאות עובדים בצוותים המשויכים',
      },
    },
  },
  ka: {
    stepUp: {
      badgeVerified: 'დამატებითი დადასტურება აქტიურია',
      badgeRequired: 'სენსიტიური მოქმედებისთვის საჭიროა პაროლის დადასტურება',
      verifyBtn: 'პაროლის დადასტურება',
      modalTitle: 'სუპერ ადმინის პაროლის დადასტურება',
      modalSubtitle:
        'დაადასტურეთ თქვენი ადმინისტრატორის პაროლი მომდევნო 15 წუთით მგრძნობიარე მოქმედებების განბლოკვისთვის.',
      passwordLabel: 'ადმინისტრატორის პაროლი',
      passwordPlaceholder: 'შეიყვანეთ მიმდინარე პაროლი',
      submitBtn: 'დადასტურება',
      cancelBtn: 'გაუქმება',
      inlineHint: 'ადმინისტრატორის პაროლი (საჭიროა თუ დამატებითი დადასტურება არ არის გავლილი)',
    },
    platformTabs: {
      tenants: 'ორგანიზაციები',
      governance: 'სუპერ ადმინების მართვა',
      plansSettings: 'გეგმები და პარამეტრები',
      auditSecurity: 'აუდიტი და უსაფრთხოება',
    },
    governance: {
      rootProtectedBadge: 'დაცული ROOT ანგარიში',
      rootActorNote: 'ორიგინალი Root სუპერ ადმინი — სრული პლატფორმული უფლებები აქტიურია.',
      secondaryReadOnlyNote:
        'მეორადი სუპერ ადმინი — ახალი სუპერ ადმინების შექმნა და გლობალური პარამეტრები შეზღუდულია Root-ისთვის.',
      inviteTitle: 'მეორადი სუპერ ადმინის მოწვევა',
      inviteSubtitle: 'მხოლოდ Root სუპერ ადმინისთვის. ქმნის ერთჯერად კრიპტოგრაფიულ მოწვევას.',
      namePlaceholder: 'სრული სახელი',
      emailPlaceholder: 'superadmin@focusrewards.com',
      inviteBtn: 'მოწვევის შექმნა',
      inviteIssuedTitle: 'ერთჯერადი სუპერ ადმინის მოწვევის კოდი',
      superAdminsHeading: 'პლატფორმის სუპერ ადმინისტრატორები',
      suspendBtn: 'შეჩერება',
      reactivateBtn: 'აღდგენა',
      revokeBtn: 'გაუქმება',
      pendingInvitesHeading: 'სუპერ ადმინის მოწვევები',
      orgAdminsHeading: 'ორგანიზაციის მფლობელები და ადმინები',
      demoteBtn: 'თანამშრომელზე დაქვეითება',
      suspendAdminBtn: 'ადმინის შეჩერება',
      noOrgAdmins: 'მფლობელები ან ადმინები არ არის.',
      occupiedSeatsLabel: 'ადგილები',
      businessInvitesHeading: 'ბიზნესის მოწვევის კოდები და ბმულები',
      businessInvitesSubtitle:
        'შექმენით BIZ კოდები ახალი კომპანიებისთვის. ანიჭებს მხოლოდ იზოლირებულ ბიზნესის მფლობელის წვდომას.',
      intendedCompanyPlaceholder: 'კომპანიის სახელი (არასავალდებულო)',
      intendedEmailPlaceholder: 'მფლობელის ელფოსტა (არასავალდებულო)',
      planTierLabel: 'გეგმა',
      seatLimitLabel: 'ადგილების ლიმიტი',
      maxUsesLabel: 'მაქს. გამოყენება',
      expiresInDaysLabel: 'ვადა (დღეები)',
      notesPlaceholder: 'შენიშვნა (არასავალდებულო)',
      createBusinessInviteBtn: 'ბიზნეს მოწვევის შექმნა',
      issuedBusinessBannerTitle: 'ახალი ბიზნეს მოწვევის კოდი და ბმული მზადაა',
      copyCodeBtn: 'კოდის კოპირება',
      copyLinkBtn: 'ბმულის კოპირება',
      regenerateBtn: 'განახლება',
      usesLabel: 'გამოყენება',
      redeemedByLabel: 'დარეგისტრირებული ბიზნესები',
      noBusinessInvites: 'ბიზნეს მოწვევები ჯერ არ შექმნილა.',
    },
    plansSettings: {
      settingsHeading: 'პლატფორმის გლობალური პარამეტრები',
      platformNameLabel: 'პლატფორმის სახელი',
      supportEmailLabel: 'მხარდაჭერის ელფოსტა',
      allowAdditionalSuperAdminsLabel: 'მეორადი სუპერ ადმინების შექმნის ნებართვა',
      requireStepUpLabel: 'პაროლით დადასტურება სენსიტიურ მოქმედებებზე',
      defaultSeatLimitLabel: 'ნაგულისხმევი ადგილების ლიმიტი',
      sessionTtlDaysLabel: 'სესიის ვადა (დღეები)',
      trialEnabledLabel: 'უფასო საცდელი რეგისტრაციის ჩართვა',
      defaultTrialDaysLabel: 'საცდელი პერიოდის ხანგრძლივობა (დღეები)',
      trialDefaultPlanLabel: 'საცდელი პერიოდის საწყისი გეგმა',
      trialSeatLimitLabel: 'საცდელი პერიოდის ადგილების ლიმიტი',
      allowManagerToAdminLabel: 'მენეჯერების კომპანიის ადმინზე დაწინაურების დაშვება',
      saveSettingsBtn: 'პარამეტრების შენახვა',
      plansHeading: 'გლობალური სააბონენტო გეგმები',
      planNameLabel: 'გეგმის სახელი',
      monthlyPriceLabel: 'თვიური ფასი (USD)',
      includedSeatsLabel: 'ჩართული ადგილები',
      extraSeatPriceLabel: 'დამატებითი ადგილი (USD)',
      planActiveLabel: 'აქტიურია',
      savePlanBtn: 'გეგმის შენახვა',
    },
    auditSecurity: {
      chainValidBadge: 'აუდიტის ჰეშ-ჯაჭვი დამოწმებულია',
      chainBrokenBadge: 'აუდიტის მთლიანობის გაფრთხილება',
      entriesCheckedSuffix: 'დაცული ჩანაწერი შემოწმდა',
      securityDenialsHeading: 'უსაფრთხოების უარყოფები და კროს-ტენანტ გაფრთხილებები',
      noSecurityDenials: 'უსაფრთხოების დარღვევები არ დაფიქსირებულა.',
      allAuditHeading: 'გლობალური აუდიტის ჟურნალი',
    },
    orgAdmin: {
      departmentTeamLabel: 'დეპარტამენტი / გუნდი',
      noTeamOption: 'გუნდის გარეშე',
      adminPermissionsHeading: 'ბიზნეს ადმინის დეტალური უფლებები',
      ownerOnlyPermNote: 'მხოლოდ ბიზნესის მფლობელს შეუძლია უფლებების შეცვლა.',
      permissionLabels: {
        manage_users: 'მომხმარებლები და მოწვევები',
        manage_teams: 'გუნდები და იერარქია',
        manage_rewards: 'ჯილდოების კატალოგი',
        manage_redemptions: 'გამოსყიდვების დამტკიცება',
        manage_settings: 'ორგანიზაციის პარამეტრები',
        view_analytics: 'ანალიტიკის ნახვა',
        view_audit: 'აუდიტი და ექსპორტი',
        manage_tasks: 'დავალებები და მიზნები',
      },
      invitationsHeading: 'ორგანიზაციის მოწვევები და წვდომის ბმულები',
      invitationsSubtitle:
        'აკონტროლეთ მოლოდინში მყოფი, მიღებული და გაუქმებული მოწვევები.',
      noInvitations: 'ამ ორგანიზაციაში მოწვევები ჯერ არ გაგზავნილა.',
      statusPending: 'მოლოდინში',
      statusAccepted: 'მიღებული',
      statusRevoked: 'გაუქმებული',
      statusExpired: 'ვადაგასული',
      revokeInviteBtn: 'გაუქმება',
      reinviteBtn: 'ახალი კოდი',
      copyLinkBtn: 'ბმულის კოპირება',
      copiedNotice: 'დაკოპირდა',
      brandingHeading: 'ბრენდინგი და მორგებული ქვედომენი',
      logoUrlLabel: 'კომპანიის ლოგოს URL (HTTPS ან ფარდობითი ბილიკი)',
      logoUrlPlaceholder: 'https://company.com/logo.png',
      subdomainLabel: 'მორგებული ქვედომენი',
      subdomainPlaceholder: 'acme-corp',
      subdomainPreviewSuffix: '.focusrewards.com',
      workScheduleHeading: 'კორპორაციული სამუშაო გრაფიკი',
      enforceWorkScheduleLabel: 'FocusCoins დაგროვების შეზღუდვა სამუშაო საათებით',
      workStartLabel: 'დაწყება',
      workEndLabel: 'დასრულება',
      workDaysLabel: 'სამუშაო დღეები',
    },
    entryPortal: {
      hubTitle: 'კორპორაციული ფოკუსისა და ჯილდოების პლატფორმა',
      hubSubtitle: 'აირჩიეთ გზა კომპანიის ახალი სივრცის შესაქმნელად ან არსებულ ანგარიშში შესასვლელად.',
      optionOwnerTitle: 'მე ვარ ბიზნესის მფლობელი',
      optionOwnerDesc: 'შექმენით იზოლირებული კომპანიის სივრცე, აირჩიეთ გეგმა და მოიწვიეთ გუნდი.',
      optionTrialTitle: 'სცადეთ FOCUS Rewards უფასოდ',
      optionTrialDesc: 'სრული კორპორაციული გარემო ბარათისა და ავტომატური ჩამოჭრის გარეშე.',
      optionSignInTitle: 'უკვე გაქვთ ანგარიში?',
      optionSignInDesc: 'შედით სამუშაო ელფოსტით და სისტემა ავტომატურად გადაგიყვანთ საჭირო პანელზე.',
      secondaryCodeLink: 'შემოერთება ორგანიზაციის კოდით',
      secondaryBizInviteLink: 'გაქვთ პლატფორმის ბიზნეს მოწვევა?',
      backToHubBtn: 'უკან არჩევანზე',
      businessNameLabel: 'კომპანიის სახელი',
      businessNamePlaceholder: 'შპს მერიდიან ჯგუფი',
      ownerNameLabel: 'მფლობელის სახელი',
      ownerNamePlaceholder: 'გიორგი ბერიძე',
      workEmailLabel: 'სამუშაო ელფოსტა',
      workEmailPlaceholder: 'owner@company.com',
      phoneLabel: 'ტელეფონი (არასავალდებულო)',
      phonePlaceholder: '+995-555-00-00-00',
      countryLabel: 'ქვეყანა',
      currencyLabel: 'ვალუტა',
      timezoneLabel: 'დროის სარტყელი',
      planLabel: 'გეგმა',
      billingCycleLabel: 'გადახდის ციკლი',
      seatLimitLabel: 'ადგილების რაოდენობა',
      cycleMonthly: 'თვიური',
      cycleQuarterly: 'კვარტალური',
      cycleAnnual: 'წლიური (10% ფასდაკლება)',
      paymentConfirmLabel: 'დაადასტურეთ ბიზნეს გამოწერის აქტივაცია',
      createBusinessBtn: 'ბიზნეს ანგარიშის შექმნა',
      trialGuaranteeNote: 'ბარათი არ არის საჭირო. საცდელი პერიოდი სრულდება ავტომატური გადასახადის გარეშე.',
      startTrialBtnPrefix: 'დაიწყეთ',
      startTrialBtnSuffix: 'დღიანი უფასო ტესტი',
      signInAutoRouteNote: 'სამუშაო გარემო ირთვება ავტომატურად თქვენი დამოწმებული როლის მიხედვით.',
      codePromptLabel: 'ორგანიზაციის წვდომის კოდი',
      codePlaceholder: 'EMP-XXXX-XXXX ან MGR-XXXX-XXXX',
      verifyCodeBtn: 'კოდის შემოწმება',
      codeVerifiedTitle: 'მოწვევის კოდი დადასტურდა',
      assignedRoleLabel: 'მინიჭებული როლი',
      assignedTeamLabel: 'გუნდი',
      joinCompanyBtn: 'ორგანიზაციაში გაწევრიანება',
      bizInviteCodeLabel: 'ბიზნესის მოწვევის კოდი',
      bizInvitePlaceholder: 'BIZ-XXXX-XXXX',
      verifyBizInviteBtn: 'მოწვევის შემოწმება',
      bizInviteActivateTrial: 'უფასო საცდელით დაწყება ($0)',
      bizInviteActivatePaid: 'ფასიანი გეგმის დაუყოვნებლივ გააქტიურება',
      completeBizInviteBtn: 'მოწვეული სივრცის გაშვება',
    },
    trialBanner: {
      activeBadge: 'უფასო საცდელი პერიოდი აქტიურია',
      expiredBadge: 'საცდელი პერიოდი დასრულდა',
      daysRemainingSuffix: 'დღე დარჩა',
      noAutoChargeNote: 'ბარათის გარეშე · ვადის გასვლისას ჩამოჭრა არ ხდება',
      upgradePlanBtn: 'გეგმის განახლება',
    },
    orgAccessCodes: {
      sectionTitle: 'როლზე დაფუძნებული მოწვევის კოდები',
      sectionSubtitle: 'გასცეთ კოდები, რომლებიც ავტომატურად ანიჭებს მენეჯერის ან თანამშრომლის როლს.',
      managerSectionTitle: 'მენეჯერის კოდები (MGR-XXXX)',
      managerSectionSubtitle: 'ანიჭებს გუნდის მენეჯერის როლს და წინასწარ განსაზღვრულ უფლებებს.',
      employeeSectionTitle: 'თანამშრომლის კოდები (EMP-XXXX)',
      employeeSectionSubtitle: 'თანამშრომლის სწრაფი გაწევრიანება განსაზღვრულ გუნდში.',
      delegatedEmployeeNotice: 'დელეგირებული რეჟიმი: კოდები აწევრიანებს მხოლოდ თქვენს გუნდებში.',
      createManagerCodeBtn: 'ახალი მენეჯერის კოდი',
      createEmployeeCodeBtn: 'ახალი თანამშრომლის კოდი',
      labelLabel: 'დასახელება',
      labelPlaceholder: 'Q4 გუნდის მიღება',
      teamLabel: 'გუნდი / დეპარტამენტი',
      anyTeamOption: 'ნაგულისხმევი გუნდი',
      maxUsesLabel: 'მაქს. გამოყენება',
      expiresInDaysLabel: 'ვადა (დღეები)',
      templateLabel: 'უფლებების შაბლონი',
      customTemplateOption: 'როლის საბაზისო უფლებები',
      generateBtn: 'კოდის შექმნა',
      copyCodeBtn: 'კოდის კოპირება',
      copyJoinLinkBtn: 'ბმულის კოპირება',
      revokeBtn: 'გაუქმება',
      regenerateBtn: 'განახლება',
      usageLabel: 'გამოყენება',
      joinedMembersLabel: 'კოდით შემოსული წევრები',
      noCodes: 'წვდომის კოდები ჯერ არ შექმნილა.',
      newlyIssuedLabel: 'ახალი კოდი (გააზიარეთ უსაფრთხოდ)',
    },
    permissionsMatrix: {
      directoryHeading: 'თანამშრომლებისა და მენეჯერების დირექტორია და უფლებები',
      directorySubtitle: 'მართეთ დაწინაურებები, ჩამოქვეითებები და 5-კატეგორიიანი დეტალური უფლებები.',
      searchPlaceholder: 'ძიება სახელით ან ელფოსტით...',
      allRolesFilter: 'ყველა როლი',
      allTeamsFilter: 'ყველა გუნდი',
      allStatusFilter: 'ყველა სტატუსი',
      selectMemberPrompt: 'აირჩიეთ წევრი მისი როლისა და უფლებების სამართავად.',
      roleTransitionHeading: 'დაწინაურება და დაქვეითება',
      promoteToManagerBtn: 'მენეჯერზე დაწინაურება',
      promoteToAdminBtn: 'კომპანიის ადმინზე დაწინაურება',
      demoteToEmployeeBtn: 'თანამშრომელზე დაქვეითება',
      promoteToBranchAdminBtn: 'ფილიალის ადმინი',
      assignTeamLabel: 'გუნდი / დეპარტამენტი',
      reasonLabel: 'აუდიტის მიზეზი (არასავალდებულო)',
      reasonPlaceholder: 'გუნდის ლიდერად დანიშვნა',
      confirmTransitionBtn: 'როლის ცვლილების დადასტურება',
      cancelBtn: 'გაუქმება',
      matrixHeading: '5-კატეგორიიანი დეტალური უფლებების მატრიცა',
      matrixSubtitle: 'ფორმულა: (როლის საბაზისო + მინიჭებული) - შეზღუდული.',
      templateHeading: 'სწრაფი შაბლონის გამოყენება',
      applyTemplateBtn: 'შაბლონის ჩასმა',
      clearCustomBtn: 'საწყისზე დაბრუნება',
      savePermissionsBtn: 'უფლებების შენახვა',
      teamScopedOnlyLabel: 'შეზღუდეთ მართვა მხოლოდ მისი გუნდებით',
      ownerProtectedNote: 'მფლობელებსა და სუპერ ადმინებს აქვთ სრული უფლებები.',
      selfEditNote: 'საკუთარი როლის ან უფლებების შეცვლა დაუშვებელია.',
      categoryLabels: {
        user_management: 'მომხმარებლების მართვა',
        focus_management: 'ფოკუსის მართვა',
        rewards_management: 'ჯილდოების მართვა',
        analytics: 'ანალიტიკა და რეპორტები',
        organization_management: 'ორგანიზაციის მართვა',
        bonus_management: 'ბონუსების მართვა',
      },
      permissionLabels: {
        'users:view': 'დირექტორიის ნახვა',
        'users:invite': 'მოწვევები და კოდები',
        'users:create': 'მომხმარებლის შექმნა',
        'users:edit': 'პროფილის რედაქტირება',
        'users:suspend': 'შეჩერება / აღდგენა',
        'users:assign_roles': 'როლების მინიჭება',
        'users:manage_teams': 'გუნდების მინიჭება',
        'focus:view_sessions': 'ფოკუს სესიების ნახვა',
        'focus:view_team_activity': 'გუნდის აქტივობის ნახვა',
        'focus:manage_team_sessions': 'გუნდის დავალებები და მიზნები',
        'focus:view_attendance': 'დასწრების ჟურნალი',
        'rewards:view': 'ჯილდოების კატალოგი',
        'rewards:create': 'ჯილდოების შექმნა',
        'rewards:edit': 'ჯილდოების რედაქტირება',
        'rewards:delete': 'ჯილდოების წაშლა',
        'rewards:manage_inventory': 'მარაგების მართვა',
        'rewards:approve_redemptions': 'გამოსყიდვების დამტკიცება',
        'rewards:manage_points': 'FocusCoins კორექტირება',
        'analytics:view_personal': 'პირადი ანალიტიკა',
        'analytics:view_team': 'გუნდის ანალიტიკა',
        'analytics:view_org': 'ორგანიზაციის ანალიტიკა',
        'analytics:export_reports': 'CSV/JSON ექსპორტი',
        'analytics:view_financial': 'ფინანსური მეტრიკები',
        'org:view_settings': 'პარამეტრების ნახვა',
        'org:edit_settings': 'პარამეტრების შეცვლა',
        'org:manage_teams': 'გუნდების შექმნა',
        'org:view_audit': 'აუდიტის ჟურნალი',
        'org:manage_billing': 'ბილინგის მართვა',
        'bonus:view': 'ბონუსების მოდულის ნახვა',
        'bonus:manage_budgets': 'ბონუსების ბიუჯეტის მართვა',
        'bonus:manage_goals': 'შესრულების მიზნების მართვა',
        'bonus:verify_goals': 'მიზნების გაზომვის დადასტურება',
        'bonus:generate_recommendations': 'ბონუს რეკომენდაციების შექმნა',
        'bonus:review_manager': 'მენეჯერის განხილვა',
        'bonus:review_hr': 'HR განხილვა',
        'bonus:approve_final': 'საბოლოო ფინანსური დამტკიცება',
        'bonus:distribute': 'განაწილება და სახელფასო ექსპორტი',
        'bonus:view_reports': 'ბონუს რეპორტების ნახვა',
        'bonus:manage_settings': 'ბონუს პოლიტიკის პარამეტრები',
      },
      templateLabels: {
        team_coordinator: 'გუნდის კოორდინატორი',
        rewards_manager: 'ჯილდოების მენეჯერი',
        analytics_lead: 'ანალიტიკის ხელმძღვანელი',
        hr_people_ops: 'HR და ოპერაციები',
        readonly_auditor: 'მხოლოდ-წაკითხვადი აუდიტორი',
      },
      stateInherited: 'საბაზისო',
      stateGranted: 'მინიჭებული +',
      stateRestricted: 'შეზღუდული -',
      stateDenied: 'გამორთული',
      delegationHeading: 'მენეჯერის დელეგირებული უფლებები',
      delegationSubtitle: 'დელეგირება ვრცელდება მხოლოდ მის დაქვემდებარებულ გუნდებზე.',
      delegationLabels: {
        canInviteEmployees: 'თანამშრომლების მოწვევა თავის გუნდში',
        canGenerateEmployeeCodes: 'თანამშრომლის (EMP-) კოდების შექმნა',
        canPromoteToManager: 'გუნდის წევრის მენეჯერად დაწინაურება',
        canAssignPermissions: 'გუნდის თანამშრომლებისთვის უფლებების მინიჭება',
      },
    },
  },
};

