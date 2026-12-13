import { LocaleCode, TranslationDictionary } from './types';
import { UI_COPY_EN } from './uiCopyEn';
import { UI_COPY_HE } from './uiCopyHe';
import { UI_COPY_KA } from './uiCopyKa';

export const TRANSLATIONS: Record<LocaleCode, TranslationDictionary> = {
  en: {
    brand: {
      wordmark: 'FOCUS Rewards',
      logoPlaceholderNotice: 'FOCUS Rewards Brand Identity',
    },
    nav: {
      overview: 'Overview',
      school: 'Teams & Operations',
      work: 'FOCUS Rewards Workspace',
      languageLabel: 'Language',
      openMenu: 'Open navigation menu',
      closeMenu: 'Close navigation menu',
    },
    landing: {
      kicker: 'Enterprise Focus, Engagement & Corporate Rewards Platform',
      headline: 'Built for sustained deep work and workplace engagement.',
      subtitle:
        'FOCUS Rewards helps companies protect deep-work blocks, support healthy workday recovery, and reward employees with curated corporate perks.',
      primaryCtaSchool: 'Open Team Operations',
      primaryCtaWork: 'Open Workspace',
      separationHeading: 'Enterprise Architecture',
      separationSubtitle:
        'FOCUS Rewards separates individual focus privacy from aggregate manager insights across branches, departments, and teams.',
      schoolCard: {
        title: 'Teams & Departments',
        audience: 'Branches · Departments · Teams',
        summary:
          'Dedicated coordination shell structured for workplace departments, team goals, workday wellbeing, and corporate perks.',
        shellModulesLabel: 'Workspace Areas',
        modules: [
          'Executive Overview',
          'Teams & Departments',
          'Workday Wellbeing',
          'Rewards Catalog',
          'Workforce Insights',
        ],
        cta: 'Open Teams Portal',
      },
      workCard: {
        title: 'FOCUS Rewards Workspace',
        audience: 'Organizations · Teams · Employees',
        summary:
          'Dedicated workplace environment for deep focus sessions, team engagement analytics, and curated corporate recognition.',
        shellModulesLabel: 'Workspace Areas',
        modules: [
          'Work Overview',
          'Teams & Departments',
          'Workday Wellbeing',
          'Rewards & Perks',
          'Organization Insights',
        ],
        cta: 'Enter Workspace',
      },
      foundationNoteTitle: 'Enterprise Readiness',
      foundationNoteBody:
        'Multi-tenant company isolation, role-based access control, FocusCoins ledger, and aggregate executive analytics.',
      i18nReadinessTitle: 'Multilingual Experience',
      i18nReadinessBody:
        'Full multilingual support with instant switching across English, Hebrew, and Georgian for distributed teams.',
    },
    schoolShell: {
      productTitle: 'FOCUS Rewards',
      environmentLabel: 'Team Operations Workspace',
      backToOverview: 'Platform Overview',
      switchToWork: 'Workspace Overview',
      sidebarLabel: 'Team Operations Navigation',
      navItems: {
        overview: 'Overview',
        classrooms: 'Teams',
        wellbeing: 'Wellbeing',
        rewards: 'Rewards',
        reports: 'Insights',
        admin: 'Admin Portal',
      },
      placeholderNotice:
        'Dedicated workspace module for department focus operations and recognition.',
      areas: {
        overview: {
          heading: 'FOCUS Rewards — Executive Overview',
          subheading: 'Primary workspace container for company-level summaries and navigation.',
          primarySlot: {
            id: 'org-overview-main',
            title: 'Organization Summary Canvas',
            description: 'Central workspace region for company focus cadence and goals.',
            reservedSlotLabel: 'Workspace · Main Viewport',
          },
          secondarySlots: [
            {
              id: 'org-overview-activity',
              title: 'Department Activity Region',
              description: 'Aggregate team and department focus summaries.',
              reservedSlotLabel: 'Workspace · Column 1',
            },
            {
              id: 'org-overview-schedule',
              title: 'Quarterly Cadence Region',
              description: 'Department milestones and engagement programs.',
              reservedSlotLabel: 'Workspace · Column 2',
            },
          ],
        },
        classrooms: {
          heading: 'Teams & Departments',
          subheading: 'Dashboard area for managing company departments and team units.',
          primarySlot: {
            id: 'org-teams-directory',
            title: 'Team Directory Area',
            description: 'Department lists, team structures, and manager assignments.',
            reservedSlotLabel: 'Workspace · Directory View',
          },
          secondarySlots: [
            {
              id: 'org-teams-detail',
              title: 'Unit Configuration Area',
              description: 'Team structure configuration and budgets.',
              reservedSlotLabel: 'Workspace · Side Panel',
            },
            {
              id: 'org-teams-status',
              title: 'Participation Overview Area',
              description: 'Aggregate team goal participation overview.',
              reservedSlotLabel: 'Workspace · Summary',
            },
          ],
        },
        wellbeing: {
          heading: 'Workday Wellbeing',
          subheading: 'Dashboard area for healthy recovery breaks and digital balance at work.',
          primarySlot: {
            id: 'org-wellbeing-main',
            title: 'Wellbeing Overview Area',
            description: 'Workday recovery indicators and sustainable focus balance.',
            reservedSlotLabel: 'Workspace · Wellbeing Canvas',
          },
          secondarySlots: [
            {
              id: 'org-wellbeing-routines',
              title: 'Healthy Routines Area',
              description: 'Restorative break cadence resources.',
              reservedSlotLabel: 'Workspace · Resources',
            },
            {
              id: 'org-wellbeing-notes',
              title: 'Team Guidance Area',
              description: 'Workplace sustainability best practices.',
              reservedSlotLabel: 'Workspace · Guidance',
            },
          ],
        },
        rewards: {
          heading: 'Corporate Rewards',
          subheading: 'Company catalog configuration and manager redemption approvals.',
          primarySlot: {
            id: 'org-rewards-catalog',
            title: 'Rewards Catalog Area',
            description: 'Corporate perks, hardware, dining, and wellness rewards.',
            reservedSlotLabel: 'Workspace · Catalog Grid',
          },
          secondarySlots: [
            {
              id: 'org-rewards-history',
              title: 'Recognition Log Area',
              description: 'Company FocusCoins ledger and voucher history.',
              reservedSlotLabel: 'Workspace · Log',
            },
            {
              id: 'org-rewards-settings',
              title: 'Reward Administration Area',
              description: 'Company administrator catalog controls.',
              reservedSlotLabel: 'Workspace · Admin',
            },
          ],
        },
        reports: {
          heading: 'Workforce Insights',
          subheading: 'Company-wide aggregate reporting and exportable summaries.',
          primarySlot: {
            id: 'org-reports-main',
            title: 'Reporting Canvas',
            description: 'Exportable aggregate reports and departmental summaries.',
            reservedSlotLabel: 'Workspace · Report View',
          },
          secondarySlots: [
            {
              id: 'org-reports-filters',
              title: 'Report Scope Area',
              description: 'Date range and department selectors.',
              reservedSlotLabel: 'Workspace · Filters',
            },
            {
              id: 'org-reports-archive',
              title: 'Export History Area',
              description: 'Saved aggregate CSV and JSON exports.',
              reservedSlotLabel: 'Workspace · Archive',
            },
          ],
        },
      },
    },
    workShell: {
      productTitle: 'FOCUS Rewards',
      environmentLabel: 'Enterprise Workplace Environment',
      backToOverview: 'Platform Overview',
      switchToSchool: 'Team Operations',
      sidebarLabel: 'Workspace Navigation',
      navItems: {
        overview: 'Overview',
        teams: 'Teams',
        wellbeing: 'Wellbeing',
        rewards: 'Rewards',
        insights: 'Insights',
        admin: 'Admin Portal',
      },
      placeholderNotice:
        'Enterprise workplace productivity, team analytics, and corporate rewards.',
      areas: {
        overview: {
          heading: 'FOCUS Rewards — Workplace Overview',
          subheading: 'Primary workspace container for organization-level summaries and navigation.',
          primarySlot: {
            id: 'work-overview-main',
            title: 'Workplace Summary Canvas',
            description: 'Central workspace overview for company focus execution and goals.',
            reservedSlotLabel: 'Workspace · Main Viewport',
          },
          secondarySlots: [
            {
              id: 'work-overview-teams',
              title: 'Department Activity Region',
              description: 'Cross-team aggregate focus summaries.',
              reservedSlotLabel: 'Workspace · Column 1',
            },
            {
              id: 'work-overview-cadence',
              title: 'Workday Cadence Region',
              description: 'Deep-work blocks and restorative break cadence.',
              reservedSlotLabel: 'Workspace · Column 2',
            },
          ],
        },
        teams: {
          heading: 'Teams & Departments',
          subheading: 'Organizational structure and aggregate team metrics.',
          primarySlot: {
            id: 'work-teams-directory',
            title: 'Organization Directory Area',
            description: 'Departments, team units, and member directories.',
            reservedSlotLabel: 'Workspace · Directory View',
          },
          secondarySlots: [
            {
              id: 'work-teams-groups',
              title: 'Team Configuration Area',
              description: 'Department and team workspace settings.',
              reservedSlotLabel: 'Workspace · Side Panel',
            },
            {
              id: 'work-teams-capacity',
              title: 'Team Summary Area',
              description: 'Team-level aggregate overview panels.',
              reservedSlotLabel: 'Workspace · Summary',
            },
          ],
        },
        wellbeing: {
          heading: 'Workday Wellbeing',
          subheading: 'Employee digital wellbeing and sustainable focus rhythm.',
          primarySlot: {
            id: 'work-wellbeing-main',
            title: 'Workplace Wellbeing Area',
            description: 'Focus-rest balance and burnout prevention insights.',
            reservedSlotLabel: 'Workspace · Wellbeing Canvas',
          },
          secondarySlots: [
            {
              id: 'work-wellbeing-breaks',
              title: 'Recovery & Breaks Area',
              description: 'Restorative break rhythm guidance.',
              reservedSlotLabel: 'Workspace · Recovery',
            },
            {
              id: 'work-wellbeing-programs',
              title: 'Wellbeing Programs Area',
              description: 'Company-wide wellness initiatives.',
              reservedSlotLabel: 'Workspace · Initiatives',
            },
          ],
        },
        rewards: {
          heading: 'Workplace Rewards & Perks',
          subheading: 'Corporate perks catalog, FocusCoins ledger, and redemptions.',
          primarySlot: {
            id: 'work-rewards-catalog',
            title: 'Perks & Rewards Catalog Area',
            description: 'Workplace incentives and curated corporate recognition perks.',
            reservedSlotLabel: 'Workspace · Catalog Grid',
          },
          secondarySlots: [
            {
              id: 'work-rewards-ledger',
              title: 'Recognition History Area',
              description: 'FocusCoins reward activity logs.',
              reservedSlotLabel: 'Workspace · History',
            },
            {
              id: 'work-rewards-governance',
              title: 'Program Settings Area',
              description: 'Organization reward rate and budget settings.',
              reservedSlotLabel: 'Workspace · Settings',
            },
          ],
        },
        insights: {
          heading: 'Organization Insights',
          subheading: 'Executive and operational workforce engagement reporting.',
          primarySlot: {
            id: 'work-insights-main',
            title: 'Insights Canvas',
            description: 'Aggregated company engagement reports and focus trends.',
            reservedSlotLabel: 'Workspace · Insights View',
          },
          secondarySlots: [
            {
              id: 'work-insights-segments',
              title: 'Department Filters Area',
              description: 'Date range and department filtering.',
              reservedSlotLabel: 'Workspace · Filters',
            },
            {
              id: 'work-insights-exports',
              title: 'Aggregate Exports Area',
              description: 'CSV and JSON workforce report exports.',
              reservedSlotLabel: 'Workspace · Exports',
            },
          ],
        },
      },
    },
    common: {
      placeholderBadgeText: 'Enterprise Module',
      notImplementedNote: 'Workspace View',
      directionIndicator: 'Direction',
      pageNotFoundTitle: 'Page Not Found',
      pageNotFoundDescription:
        'The requested route does not match an available FOCUS Rewards view.',
      returnToOverview: 'Return to Overview',
    },
    footer: {
      tagline: 'FOCUS Rewards · Enterprise Focus, Engagement & Corporate Recognition',
      directionLabel: 'Layout Direction',
      copyright: '© 2026 FOCUS Rewards. All rights reserved.',
    },
    ui: UI_COPY_EN,
  },
  he: {
    brand: {
      wordmark: 'FOCUS Rewards',
      logoPlaceholderNotice: 'זהות המותג FOCUS Rewards',
    },
    nav: {
      overview: 'סקירה כללית',
      school: 'תפעול צוותים',
      work: 'סביבת FOCUS Rewards',
      languageLabel: 'שפה',
      openMenu: 'פתח תפריט ניווט',
      closeMenu: 'סגור תפריט ניווט',
    },
    landing: {
      kicker: 'פלטפורמת B2B למיקוד בעבודה, מעורבות צוותים ותגמולים',
      headline: 'בנויה לעבודה עמוקה רציפה ומעורבות עובדים.',
      subtitle:
        'FOCUS Rewards מסייעת לחברות להגן על בלוקי עבודה עמוקה, לעודד התאוששות בריאה ולתגמל עובדים בהטבות ארגוניות מבוקרות.',
      primaryCtaSchool: 'פתיחת פורטל צוותים',
      primaryCtaWork: 'פתיחת מרחב העבודה',
      separationHeading: 'ארכיטקטורה ארגונית',
      separationSubtitle:
        'FOCUS Rewards מפרידה בין פרטיות העובד הבודד לבין תובנות הנהלה מצרפיות ברמת סניף, מחלקה וצוות.',
      schoolCard: {
        title: 'צוותים ומחלקות',
        audience: 'סניפים · מחלקות · צוותים',
        summary:
          'סביבה ממוקדת לניהול מחלקות, יעדי צוות, רווחה בעבודה והטבות ארגוניות.',
        shellModulesLabel: 'אזורי המערכת',
        modules: [
          'סקירת הנהלה',
          'צוותים ומחלקות',
          'רווחה בעבודה',
          'קטלוג הטבות',
          'תובנות ארגוניות',
        ],
        cta: 'כניסה לפורטל צוותים',
      },
      workCard: {
        title: 'סביבת FOCUS Rewards',
        audience: 'ארגונים · צוותים · עובדים',
        summary:
          'סביבת עבודה ייעודית למפגשי עבודה עמוקה, אנליטיקת מעורבות צוותים והוקרה ארגונית.',
        shellModulesLabel: 'אזורי המערכת',
        modules: [
          'סקירת עבודה',
          'צוותים ומחלקות',
          'רווחה בעבודה',
          'הטבות ותגמולים',
          'תובנות ארגוניות',
        ],
        cta: 'כניסה לסביבת העבודה',
      },
      foundationNoteTitle: 'מוכנות ארגונית',
      foundationNoteBody:
        'הפרדת לקוחות ארגונית מלאה, הרשאות מבוססות תפקיד, יומן FocusCoins ואנליטיקה מצרפית.',
      i18nReadinessTitle: 'חוויה רב-לשונית מלאה',
      i18nReadinessBody:
        'תמיכה רב-לשונית מלאה עם מעבר מיידי וחלק בין עברית, אנגלית וגאורגית עבור צוותים בינלאומיים.',
    },
    schoolShell: {
      productTitle: 'FOCUS Rewards',
      environmentLabel: 'פורטל תפעול צוותים',
      backToOverview: 'חזרה לסקירה הכללית',
      switchToWork: 'סקירת סביבת העבודה',
      sidebarLabel: 'ניווט תפעול צוותים',
      navItems: {
        overview: 'סקירה',
        classrooms: 'צוותים',
        wellbeing: 'רווחה',
        rewards: 'תגמולים',
        reports: 'תובנות',
        admin: 'פורטל ניהול',
      },
      placeholderNotice: 'מודול ייעודי לניהול מיקוד והוקרה בצוותים ובמחלקות.',
      areas: {
        overview: {
          heading: 'FOCUS Rewards — סקירת הנהלה',
          subheading: 'אזור עבודה ראשי לסיכומים ארגוניים וניווט.',
          primarySlot: {
            id: 'org-overview-main',
            title: 'אזור סיכום ארגוני',
            description: 'מקום מרכזי למעקב אחר קצב המיקוד והיעדים בחברה.',
            reservedSlotLabel: 'מרחב עבודה · תצוגה ראשית',
          },
          secondarySlots: [
            {
              id: 'org-overview-activity',
              title: 'אזור פעילות מחלקות',
              description: 'סיכומים מצרפיים של צוותים ומחלקות.',
              reservedSlotLabel: 'מרחב עבודה · עמודה 1',
            },
            {
              id: 'org-overview-schedule',
              title: 'אזור קצב רבעוני',
              description: 'אבני דרך ותוכניות מעורבות ארגוניות.',
              reservedSlotLabel: 'מרחב עבודה · עמודה 2',
            },
          ],
        },
        classrooms: {
          heading: 'צוותים ומחלקות',
          subheading: 'ניהול מחלקות, סניפים וצוותי עבודה.',
          primarySlot: {
            id: 'org-teams-directory',
            title: 'אזור אינדקס צוותים',
            description: 'רשימות מחלקות, מבנה צוותים ושיוך מנהלים.',
            reservedSlotLabel: 'מרחב עבודה · אינדקס',
          },
          secondarySlots: [
            {
              id: 'org-teams-detail',
              title: 'אזור הגדרות יחידה',
              description: 'הגדרות מבנה צוות ותקציבים.',
              reservedSlotLabel: 'מרחב עבודה · חלונית צד',
            },
            {
              id: 'org-teams-status',
              title: 'אזור סיכום השתתפות',
              description: 'סקירת עמידה ביעדי צוות מצרפיים.',
              reservedSlotLabel: 'מרחב עבודה · סיכום',
            },
          ],
        },
        wellbeing: {
          heading: 'רווחה בעבודה',
          subheading: 'איזון דיגיטלי והתאוששות בריאה לאורך יום העבודה.',
          primarySlot: {
            id: 'org-wellbeing-main',
            title: 'אזור סקירת רווחה',
            description: 'מדדי התאוששות ואיזון עומסי עבודה עמוקה.',
            reservedSlotLabel: 'מרחב עבודה · רווחה',
          },
          secondarySlots: [
            {
              id: 'org-wellbeing-routines',
              title: 'אזור שגרות בריאות',
              description: 'משאבים לניהול הפסקות התרעננות.',
              reservedSlotLabel: 'מרחב עבודה · משאבים',
            },
            {
              id: 'org-wellbeing-notes',
              title: 'אזור הנחיות לצוותים',
              description: 'עקרונות עבודה מאוזנת ובריאה.',
              reservedSlotLabel: 'מרחב עבודה · הנחיות',
            },
          ],
        },
        rewards: {
          heading: 'הטבות ותגמולים ארגוניים',
          subheading: 'ניהול קטלוג ההטבות ואישור בקשות מימוש.',
          primarySlot: {
            id: 'org-rewards-catalog',
            title: 'אזור קטלוג הטבות',
            description: 'הטבות ארגוניות, ציוד עבודה, אירוח ורווחה.',
            reservedSlotLabel: 'מרחב עבודה · קטלוג',
          },
          secondarySlots: [
            {
              id: 'org-rewards-history',
              title: 'אזור יומן הוקרה',
              description: 'יומן תנועות FocusCoins והיסטוריית שוברים.',
              reservedSlotLabel: 'מרחב עבודה · יומן',
            },
            {
              id: 'org-rewards-settings',
              title: 'אזור ניהול הטבות',
              description: 'בקרות קטלוג למנהל הארגון.',
              reservedSlotLabel: 'מרחב עבודה · ניהול',
            },
          ],
        },
        reports: {
          heading: 'תובנות כוח אדם',
          subheading: 'דוחות מצרפיים ברמת הארגון וייצוא נתונים.',
          primarySlot: {
            id: 'org-reports-main',
            title: 'אזור הפקת דוחות',
            description: 'דוחות מצרפיים הניתנים לייצוא ברמת מחלקה.',
            reservedSlotLabel: 'מרחב עבודה · דוחות',
          },
          secondarySlots: [
            {
              id: 'org-reports-filters',
              title: 'אזור סינון דוחות',
              description: 'בחירת טווח תאריכים ומחלקות.',
              reservedSlotLabel: 'מרחב עבודה · מסננים',
            },
            {
              id: 'org-reports-archive',
              title: 'אזור היסטוריית ייצוא',
              description: 'קבצי CSV ו-JSON מצרפיים.',
              reservedSlotLabel: 'מרחב עבודה · ארכיון',
            },
          ],
        },
      },
    },
    workShell: {
      productTitle: 'FOCUS Rewards',
      environmentLabel: 'סביבת עבודה ארגונית',
      backToOverview: 'חזרה לסקירה הכללית',
      switchToSchool: 'תפעול צוותים',
      sidebarLabel: 'ניווט מרחב עבודה',
      navItems: {
        overview: 'סקירה',
        teams: 'צוותים',
        wellbeing: 'רווחה',
        rewards: 'תגמולים',
        insights: 'תובנות',
        admin: 'פורטל ניהול',
      },
      placeholderNotice: 'פרודוקטיביות ארגונית, אנליטיקת צוותים והטבות עובדים.',
      areas: {
        overview: {
          heading: 'FOCUS Rewards — סקירת עבודה',
          subheading: 'אזור עבודה ראשי לסיכומים ארגוניים וניווט.',
          primarySlot: {
            id: 'work-overview-main',
            title: 'אזור סיכום ארגוני',
            description: 'סקירה מרכזית של מיקוד ויעדי החברה.',
            reservedSlotLabel: 'מרחב עבודה · תצוגה ראשית',
          },
          secondarySlots: [
            {
              id: 'work-overview-teams',
              title: 'אזור פעילות מחלקות',
              description: 'סיכומים מצרפיים בין צוותים.',
              reservedSlotLabel: 'מרחב עבודה · עמודה 1',
            },
            {
              id: 'work-overview-cadence',
              title: 'אזור קצב יום העבודה',
              description: 'בלוקי עבודה עמוקה וקצב הפסקות.',
              reservedSlotLabel: 'מרחב עבודה · עמודה 2',
            },
          ],
        },
        teams: {
          heading: 'צוותים ומחלקות',
          subheading: 'מבנה ארגוני ומדדי צוות מצרפיים.',
          primarySlot: {
            id: 'work-teams-directory',
            title: 'אזור אינדקס ארגוני',
            description: 'רשימות מחלקות, צוותים וחברי חברה.',
            reservedSlotLabel: 'מרחב עבודה · אינדקס',
          },
          secondarySlots: [
            {
              id: 'work-teams-groups',
              title: 'אזור הגדרות צוות',
              description: 'הגדרות מחלקות וצוותי עבודה.',
              reservedSlotLabel: 'מרחב עבודה · חלונית צד',
            },
            {
              id: 'work-teams-capacity',
              title: 'אזור סיכום צוותי',
              description: 'סיכומים מצרפיים ברמת צוות.',
              reservedSlotLabel: 'מרחב עבודה · סיכום',
            },
          ],
        },
        wellbeing: {
          heading: 'רווחה בעבודה',
          subheading: 'רווחה דיגיטלית לעובדים וקצב עבודה בר-קיימא.',
          primarySlot: {
            id: 'work-wellbeing-main',
            title: 'אזור רווחה ארגונית',
            description: 'איזון בין עבודה עמוקה להתאוששות.',
            reservedSlotLabel: 'מרחב עבודה · רווחה',
          },
          secondarySlots: [
            {
              id: 'work-wellbeing-breaks',
              title: 'אזור התאוששות והפסקות',
              description: 'הנחיות לקצב הפסקות בריא.',
              reservedSlotLabel: 'מרחב עבודה · התאוששות',
            },
            {
              id: 'work-wellbeing-programs',
              title: 'אזור תוכניות רווחה',
              description: 'יוזמות רווחה כלל-ארגוניות.',
              reservedSlotLabel: 'מרחב עבודה · יוזמות',
            },
          ],
        },
        rewards: {
          heading: 'תגמולים והטבות בעבודה',
          subheading: 'קטלוג הטבות ארגוניות, יומן FocusCoins ומימושים.',
          primarySlot: {
            id: 'work-rewards-catalog',
            title: 'אזור קטלוג הטבות ותגמולים',
            description: 'תמריצים ארגוניים והוקרת עובדים.',
            reservedSlotLabel: 'מרחב עבודה · קטלוג',
          },
          secondarySlots: [
            {
              id: 'work-rewards-ledger',
              title: 'אזור היסטוריית הוקרה',
              description: 'יומן פעילות מטבעות FocusCoins.',
              reservedSlotLabel: 'מרחב עבודה · היסטוריה',
            },
            {
              id: 'work-rewards-governance',
              title: 'אזור הגדרות תוכנית',
              description: 'הגדרות צבירה ותקציב בחברה.',
              reservedSlotLabel: 'מרחב עבודה · הגדרות',
            },
          ],
        },
        insights: {
          heading: 'תובנות ארגוניות',
          subheading: 'דיווח תפעולי וניהולי על מעורבות הצוותים.',
          primarySlot: {
            id: 'work-insights-main',
            title: 'אזור תובנות',
            description: 'דוחות מעורבות ומגמות מיקוד מצרפיות.',
            reservedSlotLabel: 'מרחב עבודה · תובנות',
          },
          secondarySlots: [
            {
              id: 'work-insights-segments',
              title: 'אזור סינון מחלקות',
              description: 'סינון לפי טווחי תאריכים ומחלקות.',
              reservedSlotLabel: 'מרחב עבודה · מסננים',
            },
            {
              id: 'work-insights-exports',
              title: 'אזור ייצוא מצרפי',
              description: 'ייצוא דוחות CSV ו-JSON.',
              reservedSlotLabel: 'מרחב עבודה · ייצוא',
            },
          ],
        },
      },
    },
    common: {
      placeholderBadgeText: 'מודול ארגוני',
      notImplementedNote: 'תצוגת מרחב עבודה',
      directionIndicator: 'כיוון',
      pageNotFoundTitle: 'העמוד לא נמצא',
      pageNotFoundDescription:
        'הכתובת שהוזנה אינה תואמת לאף תצוגה זמינה במערכת FOCUS Rewards.',
      returnToOverview: 'חזרה לסקירת הפלטפורמה',
    },
    footer: {
      tagline: 'FOCUS Rewards · מיקוד ארגוני, מעורבות עובדים והוקרה עסקית',
      directionLabel: 'כיווניות פריסה',
      copyright: '© 2026 FOCUS Rewards. כל הזכויות שמורות.',
    },
    ui: UI_COPY_HE,
  },
  ka: {
    brand: {
      wordmark: 'FOCUS Rewards',
      logoPlaceholderNotice: 'FOCUS Rewards ბრენდის იდენტობა',
    },
    nav: {
      overview: 'მიმოხილვა',
      school: 'გუნდების მართვა',
      work: 'FOCUS Rewards სივრცე',
      languageLabel: 'ენა',
      openMenu: 'ნავიგაციის მენიუს გახსნა',
      closeMenu: 'ნავიგაციის მენიუს დახურვა',
    },
    landing: {
      kicker: 'კორპორაციული ფოკუსის, ჩართულობისა და ჯილდოების პლატფორმა',
      headline: 'შექმნილია მდგრადი ღრმა მუშაობისა და გუნდური ჩართულობისთვის.',
      subtitle:
        'FOCUS Rewards ეხმარება კომპანიებს დაიცვან ფოკუს ბლოკები, წაახალისონ ჯანსაღი აღდგენა და დააჯილდოონ თანამშრომლები კორპორაციული ბენეფიტებით.',
      primaryCtaSchool: 'გუნდების პორტალი',
      primaryCtaWork: 'სამუშაო სივრცის გახსნა',
      separationHeading: 'კორპორაციული არქიტექტურა',
      separationSubtitle:
        'FOCUS Rewards გამიჯნავს თანამშრომლის პირად კონფიდენციალობას მენეჯერების აგრეგირებული ანალიტიკისგან ფილიალებსა და დეპარტამენტებში.',
      schoolCard: {
        title: 'გუნდები და დეპარტამენტები',
        audience: 'ფილიალები · დეპარტამენტები · გუნდები',
        summary:
          'კოორდინაციის სივრცე კორპორაციული დეპარტამენტების, გუნდური მიზნებისა და ბენეფიტებისთვის.',
        shellModulesLabel: 'სივრცის არეები',
        modules: [
          'მმართველობითი მიმოხილვა',
          'გუნდები და დეპარტამენტები',
          'სამუშაო კეთილდღეობა',
          'ჯილდოების კატალოგი',
          'ორგანიზაციული ანალიტიკა',
        ],
        cta: 'გუნდების პორტალში შესვლა',
      },
      workCard: {
        title: 'FOCUS Rewards სივრცე',
        audience: 'ორგანიზაციები · გუნდები · თანამშრომლები',
        summary:
          'სამუშაო გარემო ღრმა ფოკუს სესიებისთვის, გუნდური ანალიტიკისა და კორპორაციული აღიარებისთვის.',
        shellModulesLabel: 'სივრცის არეები',
        modules: [
          'სამუშაო მიმოხილვა',
          'გუნდები და დეპარტამენტები',
          'სამუშაო კეთილდღეობა',
          'ჯილდოები და ბენეფიტები',
          'ორგანიზაციული ანალიტიკა',
        ],
        cta: 'სივრცეში შესვლა',
      },
      foundationNoteTitle: 'კორპორაციული მზაობა',
      foundationNoteBody:
        'კომპანიების მონაცემთა იზოლაცია, როლებზე დაფუძნებული უფლებები, FocusCoins აღრიცხვა და აგრეგირებული ანალიტიკა.',
      i18nReadinessTitle: 'მრავალენოვანი გამოცდილება',
      i18nReadinessBody:
        'სრული მრავალენოვანი მხარდაჭერა ინგლისურ, ივრითულ და ქართულ ენებს შორის მყისიერი გადართვით.',
    },
    schoolShell: {
      productTitle: 'FOCUS Rewards',
      environmentLabel: 'გუნდური ოპერაციების სივრცე',
      backToOverview: 'პლატფორმის მიმოხილვა',
      switchToWork: 'სამუშაო მიმოხილვა',
      sidebarLabel: 'გუნდური ოპერაციების ნავიგაცია',
      navItems: {
        overview: 'მიმოხილვა',
        classrooms: 'გუნდები',
        wellbeing: 'კეთილდღეობა',
        rewards: 'ჯილდოები',
        reports: 'ანალიტიკა',
        admin: 'ადმინ პორტალი',
      },
      placeholderNotice: 'დეპარტამენტების ფოკუს ოპერაციებისა და აღიარების მოდული.',
      areas: {
        overview: {
          heading: 'FOCUS Rewards — მმართველობითი მიმოხილვა',
          subheading: 'ძირითადი სამუშაო სივრცე კომპანიის შეჯამებებისა და ნავიგაციისთვის.',
          primarySlot: {
            id: 'org-overview-main',
            title: 'ორგანიზაციის შეჯამების არე',
            description: 'ცენტრალური სივრცე კომპანიის ფოკუს რიტმისა და მიზნებისთვის.',
            reservedSlotLabel: 'სივრცე · მთავარი ხედი',
          },
          secondarySlots: [
            {
              id: 'org-overview-activity',
              title: 'დეპარტამენტების აქტივობის არე',
              description: 'გუნდებისა და დეპარტამენტების აგრეგირებული შეჯამებები.',
              reservedSlotLabel: 'სივრცე · სვეტი 1',
            },
            {
              id: 'org-overview-schedule',
              title: 'კვარტალური რიტმის არე',
              description: 'დეპარტამენტის ეტაპები და ჩართულობის პროგრამები.',
              reservedSlotLabel: 'სივრცე · სვეტი 2',
            },
          ],
        },
        classrooms: {
          heading: 'გუნდები და დეპარტამენტები',
          subheading: 'კომპანიის დეპარტამენტებისა და გუნდური ერთეულების მართვა.',
          primarySlot: {
            id: 'org-teams-directory',
            title: 'გუნდების დირექტორიის არე',
            description: 'დეპარტამენტების სია, გუნდური სტრუქტურა და მენეჯერები.',
            reservedSlotLabel: 'სივრცე · დირექტორია',
          },
          secondarySlots: [
            {
              id: 'org-teams-detail',
              title: 'ერთეულის კონფიგურაციის არე',
              description: 'გუნდის სტრუქტურა და პარამეტრები.',
              reservedSlotLabel: 'სივრცე · გვერდითი პანელი',
            },
            {
              id: 'org-teams-status',
              title: 'მონაწილეობის შეჯამების არე',
              description: 'გუნდური მიზნების შესრულების აგრეგირებული ხედი.',
              reservedSlotLabel: 'სივრცე · შეჯამება',
            },
          ],
        },
        wellbeing: {
          heading: 'სამუშაო კეთილდღეობა',
          subheading: 'ჯანსაღი აღდგენითი შესვენებები და ციფრული ბალანსი.',
          primarySlot: {
            id: 'org-wellbeing-main',
            title: 'კეთილდღეობის მიმოხილვის არე',
            description: 'აღდგენისა და დაბალანსებული ღრმა მუშაობის მაჩვენებლები.',
            reservedSlotLabel: 'სივრცე · კეთილდღეობა',
          },
          secondarySlots: [
            {
              id: 'org-wellbeing-routines',
              title: 'ჯანსაღი რუტინების არე',
              description: 'შესვენებების რიტმის რესურსები.',
              reservedSlotLabel: 'სივრცე · რესურსები',
            },
            {
              id: 'org-wellbeing-notes',
              title: 'გუნდური რეკომენდაციები',
              description: 'სამუშაო დღის მდგრადობის პრაქტიკა.',
              reservedSlotLabel: 'სივრცე · მხარდაჭერა',
            },
          ],
        },
        rewards: {
          heading: 'კორპორაციული ჯილდოები',
          subheading: 'კომპანიის კატალოგი და მენეჯერის დადასტურებები.',
          primarySlot: {
            id: 'org-rewards-catalog',
            title: 'ჯილდოების კატალოგის არე',
            description: 'კორპორაციული ბენეფიტები, ტექნიკა და კვების ვაუჩერები.',
            reservedSlotLabel: 'სივრცე · კატალოგი',
          },
          secondarySlots: [
            {
              id: 'org-rewards-history',
              title: 'აღიარების ჟურნალის არე',
              description: 'FocusCoins აღრიცხვა და ვაუჩერების ისტორია.',
              reservedSlotLabel: 'სივრცე · ჟურნალი',
            },
            {
              id: 'org-rewards-settings',
              title: 'ჯილდოების ადმინისტრირება',
              description: 'ადმინისტრატორის კატალოგის პარამეტრები.',
              reservedSlotLabel: 'სივრცე · მართვა',
            },
          ],
        },
        reports: {
          heading: 'გუნდური ანალიტიკა',
          subheading: 'კომპანიის აგრეგირებული ანგარიშგება და ექსპორტი.',
          primarySlot: {
            id: 'org-reports-main',
            title: 'ანგარიშების სივრცე',
            description: 'დეპარტამენტების აგრეგირებული ანგარიშები.',
            reservedSlotLabel: 'სივრცე · ანგარიშები',
          },
          secondarySlots: [
            {
              id: 'org-reports-filters',
              title: 'ანგარიშის ფილტრები',
              description: 'თარიღისა და დეპარტამენტის ფილტრები.',
              reservedSlotLabel: 'სივრცე · ფილტრები',
            },
            {
              id: 'org-reports-archive',
              title: 'ექსპორტის ისტორია',
              description: 'CSV და JSON ანგარიშები.',
              reservedSlotLabel: 'სივრცე · არქივი',
            },
          ],
        },
      },
    },
    workShell: {
      productTitle: 'FOCUS Rewards',
      environmentLabel: 'კორპორაციული სამუშაო გარემო',
      backToOverview: 'პლატფორმის მიმოხილვა',
      switchToSchool: 'გუნდების მართვა',
      sidebarLabel: 'სამუშაო სივრცის ნავიგაცია',
      navItems: {
        overview: 'მიმოხილვა',
        teams: 'გუნდები',
        wellbeing: 'კეთილდღეობა',
        rewards: 'ჯილდოები',
        insights: 'ანალიტიკა',
        admin: 'ადმინ პორტალი',
      },
      placeholderNotice: 'კორპორაციული პროდუქტიულობა, გუნდური ანალიტიკა და ჯილდოები.',
      areas: {
        overview: {
          heading: 'FOCUS Rewards — სამუშაო მიმოხილვა',
          subheading: 'ძირითადი სამუშაო სივრცე ორგანიზაციული შეჯამებებისა და ნავიგაციისთვის.',
          primarySlot: {
            id: 'work-overview-main',
            title: 'სამუშაო სივრცის შეჯამების არე',
            description: 'კომპანიის ფოკუს შესრულებისა და მიზნების მიმოხილვა.',
            reservedSlotLabel: 'სივრცე · მთავარი ხედი',
          },
          secondarySlots: [
            {
              id: 'work-overview-teams',
              title: 'დეპარტამენტების აქტივობა',
              description: 'გუნდებს შორის აგრეგირებული შეჯამებები.',
              reservedSlotLabel: 'სივრცე · სვეტი 1',
            },
            {
              id: 'work-overview-cadence',
              title: 'სამუშაო დღის რიტმი',
              description: 'ფოკუსისა და აღდგენითი შესვენების ბლოკები.',
              reservedSlotLabel: 'სივრცე · სვეტი 2',
            },
          ],
        },
        teams: {
          heading: 'გუნდები და დეპარტამენტები',
          subheading: 'ორგანიზაციული სტრუქტურა და გუნდური მეტრიკები.',
          primarySlot: {
            id: 'work-teams-directory',
            title: 'ორგანიზაციის დირექტორია',
            description: 'დეპარტამენტები, გუნდები და წევრების სია.',
            reservedSlotLabel: 'სივრცე · დირექტორია',
          },
          secondarySlots: [
            {
              id: 'work-teams-groups',
              title: 'გუნდის კონფიგურაცია',
              description: 'დეპარტამენტებისა და გუნდების პარამეტრები.',
              reservedSlotLabel: 'სივრცე · გვერდითი პანელი',
            },
            {
              id: 'work-teams-capacity',
              title: 'გუნდის შეჯამება',
              description: 'გუნდური მიმოხილვის პანელები.',
              reservedSlotLabel: 'სივრცე · შეჯამება',
            },
          ],
        },
        wellbeing: {
          heading: 'სამუშაო კეთილდღეობა',
          subheading: 'თანამშრომელთა ციფრული კეთილდღეობა და მდგრადი ბალანსი.',
          primarySlot: {
            id: 'work-wellbeing-main',
            title: 'ორგანიზაციული კეთილდღეობა',
            description: 'ბალანსი ღრმა მუშაობასა და აღდგენას შორის.',
            reservedSlotLabel: 'სივრცე · კეთილდღეობა',
          },
          secondarySlots: [
            {
              id: 'work-wellbeing-breaks',
              title: 'აღდგენა და შესვენებები',
              description: 'შესვენებების ჯანსაღი რეკომენდაციები.',
              reservedSlotLabel: 'სივრცე · აღდგენა',
            },
            {
              id: 'work-wellbeing-programs',
              title: 'კეთილდღეობის პროგრამები',
              description: 'კორპორაციული ინიციატივები.',
              reservedSlotLabel: 'სივრცე · ინიციატივები',
            },
          ],
        },
        rewards: {
          heading: 'სამუშაო ჯილდოები და ბენეფიტები',
          subheading: 'კორპორაციული ბენეფიტების კატალოგი და FocusCoins აღრიცხვა.',
          primarySlot: {
            id: 'work-rewards-catalog',
            title: 'ჯილდოების კატალოგი',
            description: 'ორგანიზაციული სტიმულები და კორპორაციული ჯილდოები.',
            reservedSlotLabel: 'სივრცე · კატალოგი',
          },
          secondarySlots: [
            {
              id: 'work-rewards-ledger',
              title: 'აღიარების ისტორია',
              description: 'FocusCoins ჯილდოების ჟურნალი.',
              reservedSlotLabel: 'სივრცე · ისტორია',
            },
            {
              id: 'work-rewards-governance',
              title: 'პროგრამის პარამეტრები',
              description: 'კორპორაციული ჯილდოების კონფიგურაცია.',
              reservedSlotLabel: 'სივრცე · პარამეტრები',
            },
          ],
        },
        insights: {
          heading: 'ორგანიზაციული ანალიტიკა',
          subheading: 'ოპერაციული და მმართველობითი ანგარიშგება.',
          primarySlot: {
            id: 'work-insights-main',
            title: 'ანალიტიკის სივრცე',
            description: 'აგრეგირებული ჩართულობის ანგარიშები და ტენდენციები.',
            reservedSlotLabel: 'სივრცე · ანალიტიკა',
          },
          secondarySlots: [
            {
              id: 'work-insights-segments',
              title: 'დეპარტამენტების ფილტრები',
              description: 'თარიღისა და გუნდის ფილტრები.',
              reservedSlotLabel: 'სივრცე · ფილტრები',
            },
            {
              id: 'work-insights-exports',
              title: 'ექსპორტის არე',
              description: 'CSV და JSON ანგარიშების ექსპორტი.',
              reservedSlotLabel: 'სივრცე · ექსპორტი',
            },
          ],
        },
      },
    },
    common: {
      placeholderBadgeText: 'კორპორაციული მოდული',
      notImplementedNote: 'სამუშაო ხედი',
      directionIndicator: 'მიმართულება',
      pageNotFoundTitle: 'გვერდი ვერ მოიძებნა',
      pageNotFoundDescription:
        'მოთხოვნილი მისამართი არ შეესაბამება FOCUS Rewards-ის არცერთ ხედს.',
      returnToOverview: 'მიმოხილვაზე დაბრუნება',
    },
    footer: {
      tagline: 'FOCUS Rewards · კორპორაციული ფოკუსი, ჩართულობა და აღიარება',
      directionLabel: 'განლაგების მიმართულება',
      copyright: '© 2026 FOCUS Rewards. ყველა უფლება დაცულია.',
    },
    ui: UI_COPY_KA,
  },
};
