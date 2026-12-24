import type {
  AuditLogRecord,
  BenefitFundingType,
  ChallengeRecord,
  CoinLedgerRecord,
  NotificationRecord,
  OrganizationRecord,
  RedemptionRecord,
  RewardStoreItemRecord,
  StructureUnitRecord,
} from '../server/types';
import { resolveCorporateRewardImageUrl } from '../shared/rewardMedia';
import type { LocaleCode } from './types';

function intlLocaleTag(locale: LocaleCode): string {
  if (locale === 'he') return 'he-IL';
  if (locale === 'ka') return 'ka-GE';
  return 'en-US';
}

const KA_SHORT_MONTHS = [
  'იან',
  'თებ',
  'მარ',
  'აპრ',
  'მაი',
  'ივნ',
  'ივლ',
  'აგვ',
  'სექ',
  'ოქტ',
  'ნოე',
  'დეკ',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocaleDate(isoOrDate: string | number | Date, locale: LocaleCode): string {
  try {
    const d = new Date(isoOrDate);
    if (locale === 'ka' && !Number.isNaN(d.getTime())) {
      return `${d.getDate()} ${KA_SHORT_MONTHS[d.getMonth()]}, ${d.getFullYear()}`;
    }
    return d.toLocaleDateString(intlLocaleTag(locale), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return String(isoOrDate);
  }
}

export function formatLocaleDateTime(isoOrDate: string | number | Date, locale: LocaleCode): string {
  try {
    const d = new Date(isoOrDate);
    if (locale === 'ka' && !Number.isNaN(d.getTime())) {
      return `${d.getDate()} ${KA_SHORT_MONTHS[d.getMonth()]}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }
    return d.toLocaleString(intlLocaleTag(locale), {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(isoOrDate);
  }
}

export function formatLocaleTime(isoOrDate: string | number | Date, locale: LocaleCode): string {
  try {
    const d = new Date(isoOrDate);
    if (locale === 'ka' && !Number.isNaN(d.getTime())) {
      return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }
    return d.toLocaleTimeString(intlLocaleTag(locale), {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(isoOrDate);
  }
}

const CATEGORY_MAP: Record<string, { he: string; ka: string; en: string }> = {
  Products: { en: 'Products', he: 'מוצרים וציוד', ka: 'პროდუქტები' },
  Services: { en: 'Services', he: 'שירותים והטבות', ka: 'სერვისები' },
  Discounts: { en: 'Discounts', he: 'הנחות והטבות', ka: 'ფასდაკლებები' },
  Vouchers: { en: 'Vouchers', he: 'שוברים וזיכויים', ka: 'ვაუჩერები' },
  Hardware: { en: 'Hardware', he: 'ציוד אודיו ולמידה', ka: 'ტექნიკა' },
  Technology: { en: 'Technology', he: 'מוצרי טכנולוגיה', ka: 'ტექნოლოგიები' },
  'Audio & Earbuds': { en: 'Audio & Earbuds', he: 'אוזניות ואודיו', ka: 'აუდიო და ყურსასმენები' },
  'Tech Accessories': { en: 'Tech Accessories', he: 'אביזרי טכנולוגיה', ka: 'ტექნოლოგიური აქსესუარები' },
  'Study Perks': { en: 'Learning & Development', he: 'פיתוח והכשרה', ka: 'სწავლა და განვითარება' },
  'School Privileges': { en: 'Workplace Perks', he: 'הטבות עבודה', ka: 'სამუშაო პრივილეგიები' },
  'School Events': { en: 'Company Events', he: 'אירועי חברה', ka: 'კომპანიის ღონისძიებები' },
  'Exclusive School Rewards': { en: 'Exclusive Company Rewards', he: 'הטבות חברה בלעדיות', ka: 'ექსკლუზიური კომპანიის ჯილდოები' },
  Wellness: { en: 'Wellness', he: 'רווחה והתאוששות', ka: 'კეთილდღეობა' },
  Experiences: { en: 'Experiences', he: 'חוויות וסדנאות', ka: 'გამოცდილება' },
  'Experiences & Activities': { en: 'Experiences & Activities', he: 'חוויות ופעילויות', ka: 'გამოცდილება და აქტივობები' },
  'Cafe & Dining': { en: 'Cafe & Dining', he: 'קפה ואירוח', ka: 'კაფე და კვება' },
  'Restaurants & Dining': { en: 'Restaurants & Dining', he: 'מסעדות וארוחות', ka: 'რესტორნები და კვება' },
  'Food & Restaurants': { en: 'Food & Restaurants', he: 'אוכל ומסעדות', ka: 'კვება და რესტორნები' },
  Workspace: { en: 'Workspace', he: 'סביבת עבודה', ka: 'სამუშაო სივრცე' },
  'Gift Cards': { en: 'Gift Cards', he: 'כרטיסי מתנה', ka: 'სასაჩუქრე ბარათები' },
  'Shopping Vouchers': { en: 'Shopping Vouchers', he: 'שוברי קניות', ka: 'სავაჭრო ვაუჩერები' },
  'Cinema & Entertainment': { en: 'Cinema & Entertainment', he: 'קולנוע ובידור', ka: 'კინო და გართობა' },
  'Gaming & Digital': { en: 'Gaming & Digital', he: 'גיפטינג וגיימינג', ka: 'გეიმინგი და ციფრული' },
  'Sports & Leisure': { en: 'Sports & Leisure', he: 'ספורט ופנאי', ka: 'სპორტი და დასვენება' },
  'Sports & Football': { en: 'Sports & Football', he: 'ספורט וכדורגל', ka: 'სპორტი და ფეხბურთი' },
  'Financial Incentives': {
    en: 'Financial Incentives',
    he: 'תמריצים כספיים',
    ka: 'ფინანსური წახალისებები',
  },
  'Food & Dining': {
    en: 'Food & Dining',
    he: 'אוכל ומסעדות',
    ka: 'კვება და რესტორნები',
  },
  'Time & Flexibility': {
    en: 'Time & Flexibility',
    he: 'זמן וגמישות',
    ka: 'დრო და მოქნილობა',
  },
  'Wellness & Lifestyle': {
    en: 'Wellness & Lifestyle',
    he: 'רווחה ואורח חיים',
    ka: 'კეთილდღეობა და ცხოვრების სტილი',
  },
  'Technology & Equipment': {
    en: 'Technology & Equipment',
    he: 'טכנולוגיה וציוד עבודה',
    ka: 'ტექნოლოგიები და აღჭურვილობა',
  },
  'Professional Development': {
    en: 'Professional Development',
    he: 'פיתוח מקצועי',
    ka: 'პროფესიული განვითარება',
  },
  'Premium Experiences': {
    en: 'Premium Experiences',
    he: 'חוויות פרימיום',
    ka: 'პრემიუმ გამოცდილებები',
  },
  'Recognition & Team Benefits': {
    en: 'Recognition & Team Benefits',
    he: 'הוקרה והטבות צוות',
    ka: 'აღიარება და გუნდური ბენეფიტები',
  },
  'Achievement Rewards': { en: 'Achievement Rewards', he: 'תגמולי הישגים', ka: 'მიღწევის ჯილდოები' },
};

export function localizeCategory(category: string, locale: LocaleCode): string {
  const entry = CATEGORY_MAP[category];
  return entry ? entry[locale] : category;
}

export function localizeBenefitType(
  benefitType: BenefitFundingType | undefined,
  locale: LocaleCode
): string {
  const resolved: BenefitFundingType = benefitType ?? 'non_monetary_privilege';
  if (locale === 'he') {
    if (resolved === 'employer_funded') return 'במימון מעסיק';
    if (resolved === 'third_party_voucher') return 'שובר צד שלישי';
    return 'הטבה לא-כספית';
  }
  if (locale === 'ka') {
    if (resolved === 'employer_funded') return 'დამსაქმებლის დაფინანსებით';
    if (resolved === 'third_party_voucher') return 'პარტნიორის ვაუჩერი';
    return 'არაფულადი პრივილეგია';
  }
  if (resolved === 'employer_funded') return 'Employer-Funded';
  if (resolved === 'third_party_voucher') return 'Third-Party Voucher';
  return 'Non-Monetary Privilege';
}

interface LocalizedRewardCopy {
  title: string;
  description: string;
  limitedTimeLabel?: string;
  redemptionTerms?: string;
}

const REWARD_COPY_MAP: Record<string, Record<'he' | 'ka', LocalizedRewardCopy>> = {
  'rew-sch-earbuds': {
    he: {
      title: 'אוזניות אלחוטיות True Wireless עם ביטול רעשים',
      description: 'אוזניות אלחוטיות קומפקטיות עם נרתיק טעינה, מתנת קרן המצוינות הטכנולוגית של בית הספר.',
      limitedTimeLabel: 'גולת הכותרת של השליש',
      redemptionTerms: 'איסוף אישי מדלפק ענייני תלמידים בהצגת תעודת תלמיד ואישור מחנך/ת.',
    },
    ka: {
      title: 'True Wireless სტუდიური ყურსასმენები',
      description: 'ხმაურის ჩახშობის უსადენო ყურსასმენები დამტენი ქეისით სკოლის ტექ-ფონდიდან.',
      limitedTimeLabel: 'სემესტრის რჩეული',
      redemptionTerms: 'გაცემა სტუდენტური ბარათით სკოლის ადმინისტრაციაში.',
    },
  },
  'rew-sch-headphones': {
    he: {
      title: 'השאלת אוזניות אקוסטיות ללמידה',
      description: 'השאלה שבועית של אוזניות אולפן מבודדות רעשים ממרכז המדיה של אורורה.',
      limitedTimeLabel: 'נותרו 2 לשבוע זה',
      redemptionTerms: 'תקף ל-7 ימי לימודים; החזרה לדלפק המדיה עד יום שישי ב-15:00.',
    },
    ka: {
      title: 'აკუსტიკური სასწავლო ყურსასმენების საშვი',
      description: 'ხმის იზოლაციის სტუდიური ყურსასმენების ერთკვირიანი სარგებლობა მედიაცენტრიდან.',
      limitedTimeLabel: 'დარჩა 2 ამ კვირაში',
      redemptionTerms: 'მოქმედებს 7 სასწავლო დღე; დაბრუნება პარასკევს 15:00-მდე.',
    },
  },
  'rew-sch-privilege': {
    he: {
      title: 'הטבה בלעדית: טרקלין מצוינים וכרטיס הארכת מטלה',
      description: 'הארכת הגשה גמישה אחת (48 שעות) וגם עמדת קריאה שמורה בטרקלין ההצטיינות.',
      redemptionTerms: 'נדרש תיאום מול המורה המקצועי לפחות 24 שעות לפני מועד ההגשה.',
    },
    ka: {
      title: 'ექსკლუზიური საპატიო ლაუნჯისა და დავალების საშვი',
      description: 'დავალების ვადის 48-საათიანი გახანგრძლივება და პრიორიტეტული ადგილი ლაუნჯში.',
      redemptionTerms: 'საჭიროებს საგნის მასწავლებლის დასტურს ვადის გასვლამდე 24 საათით ადრე.',
    },
  },
  'rew-sch-stationery': {
    he: {
      title: 'ערכת מחברת ועט מיקוד אורורה',
      description: 'מחברת נקודות בכריכה קשה, עט אלומיניום וסרגל פליז מדלפק הקמפוס.',
      redemptionTerms: 'איסוף בכל שעות פעילות מזכירות הקמפוס (08:30–16:00).',
    },
    ka: {
      title: 'Aurora ფოკუს ბლოკნოტისა და კალმის ნაკრები',
      description: 'მყარი ყდის ბლოკნოტი, ალუმინის კალამი და თითბერის სახაზავი კამპუსიდან.',
      redemptionTerms: 'გაცემა კამპუსის ოფისის საათებში (08:30–16:00).',
    },
  },
  'rew-sch-wellness': {
    he: {
      title: 'סוויטת ספרייה שקטה ותה צמחים',
      description: 'שמירת תא קריאה מואר בשעות אחר הצהריים בליווי שירות תה צמחים.',
      redemptionTerms: 'למשבצת אחר הצהריים בודדת; תיאום בדלפק הספרייה.',
    },
    ka: {
      title: 'მცენარეული ჩაი და ბიბლიოთეკის მშვიდი ოთახი',
      description: 'მზისით განათებული კითხვის სივრცის დაჯავშნა მცენარეული ჩაის სერვისით.',
      redemptionTerms: 'ერთი შუადღის სლოტი; დაჯავშნა ბიბლიოთეკის რეცეფციაში.',
    },
  },
  'rew-sch-lamp': {
    he: {
      title: 'אישור ערב למעבדת STEM ורובוטיקה',
      description: 'שריון עמדת עבודה בעדיפות וזיכוי הדפסת תלת-ממד במעבדת הרובוטיקה.',
      limitedTimeLabel: 'ספיישל יום שישי',
      redemptionTerms: 'תקף לשעות פעילות מודרכות במעבדה; נדרש תדריך בטיחות.',
    },
    ka: {
      title: 'STEM რობოტიკის ლაბორატორიის საღამოს საშვი',
      description: 'პრიორიტეტული სამუშაო მაგიდა და 3D პრინტერის კრედიტი რობოტიკის ლაბორატორიაში.',
      limitedTimeLabel: 'პარასკევის შეთავაზება',
      redemptionTerms: 'მოქმედებს ლაბორატორიის ზედამხედველობის საათებში.',
    },
  },
  'rew-sch-techdesk': {
    he: {
      title: 'סוללת גיבוי מהירה USB-C ומעמד שולחני',
      description: 'סוללת 10,000mAh ניידת ומעמד אלומיניום לטאבלט באיסוף מדלפק המחשוב.',
      redemptionTerms: 'אחד לתלמיד/ה בסמסטר; איסוף מחלון התמיכה הטכנית.',
    },
    ka: {
      title: 'USB-C სწრაფი პაუერბანკი და სადგამი',
      description: '10,000mAh პაუერბანკი და ალუმინის ტაბლეტის სადგამი ტექ-ოფისიდან.',
      redemptionTerms: 'ერთი ცალი სემესტრში; გაცემა IT მხარდაჭერის ფანჯრიდან.',
    },
  },
  'rew-sch-football': {
    he: {
      title: 'סיור אצטדיון וסדנת אימון כדורגל',
      description: 'סיור מודרך באצטדיון וסדנת כושר וטקטיקה לנוער — מוצר תצוגה של חוויית ספורט חיצונית.',
      redemptionTerms: 'פריט הדגמה/תצוגה: מנפיק קוד פנימי; כפוף ללוח הזמנים של ספק הספורט.',
    },
    ka: {
      title: 'სტადიონის ტური და ფეხბურთის კლინიკა',
      description: 'გიდით სტადიონის ტური და ახალგაზრდული ტაქტიკური ვარჯიში — პარტნიორი გამოცდილების წინასწარი ხედი.',
      redemptionTerms: 'სადემონსტრაციო ხედი: ქმნის შიდა კოდს სეზონური განრიგის მიხედვით.',
    },
  },
  'rew-sch-sports': {
    he: {
      title: 'מגרש כדורגל בקמפוס ובקבוק תרמי',
      description: 'שריון מגרש קט-רגל אחר הצהריים לקבוצת הלמידה שלך בצירוף בקבוק ספורט מבודד.',
      redemptionTerms: 'שריון מגרש 48 שעות מראש דרך מחלקת הספורט.',
    },
    ka: {
      title: 'კამპუსის ფეხბურთის მოედანი და თერმო ბოთლი',
      description: 'მინი-ფეხბურთის მოედნის პრიორიტეტული ჯავშანი და თერმო ბოთლი.',
      redemptionTerms: 'დაჯავშნა 48 საათით ადრე სპორტის ოფისში.',
    },
  },
  'rew-sch-cinema': {
    he: {
      title: 'שובר כרטיס קולנוע לסוף השבוע (2D/IMAX)',
      description: 'תצוגה מקדימה לשובר קולנוע שותף להקרנות סוף שבוע בהצגת תעודת תלמיד.',
      redemptionTerms: 'תצוגת שובר שותף חיצוני; נדרש חיבור ספק כרטיסים למימוש פיזי.',
    },
    ka: {
      title: 'უიქენდის კინობილეთის ვაუჩერი (2D/IMAX)',
      description: 'პარტნიორი კინოთეატრის ბილეთის ვაუჩერის წინასწარი ხედი სტუდენტური ბარათით.',
      redemptionTerms: 'გარე პარტნიორის წინასწარი ხედი კინო-ინტეგრაციამდე.',
    },
  },
  'rew-sch-food': {
    he: {
      title: 'שובר ארוחת המבורגר ושתייה במסעדה',
      description: 'תצוגה מקדימה לשובר ארוחה מלאה במסעדה שותפה לאחר שעות הלימודים.',
      redemptionTerms: 'תצוגת שובר שותפי מזון מקומיים; לא כולל דמי משלוח.',
    },
    ka: {
      title: 'ბურგერისა და სასმელის მენიუს ვაუჩერი',
      description: 'პარტნიორი რესტორნის სადილის კომბო ვაუჩერის წინასწარი ხედი.',
      redemptionTerms: 'პარტნიორი რესტორნის წინასწარი ვაუჩერი; მიტანის საფასურის გარეშე.',
    },
  },
  'rew-sch-gaming': {
    he: {
      title: 'גיפט קארד לחנות גיימינג ודיגיטל ($15)',
      description: 'פריט תצוגה לשובר רכישה בחנויות משחקים ויצירה דיגיטלית לתלמידים מתמידים.',
      redemptionTerms: 'מוצר תצוגה מקדימה להדגמת תהליך מימוש דיגיטלי; אינו קוד מסחרי חי.',
    },
    ka: {
      title: 'ციფრული გეიმინგ მაღაზიის სასაჩუქრე ბარათი ($15)',
      description: 'სადემონსტრაციო სასაჩუქრე ბარათის წინასწარი ხედი გეიმინგ პლატფორმებისთვის.',
      redemptionTerms: 'წინასწარი პროდუქტი ციფრული გაცემის სადემონსტრაციოდ.',
    },
  },
  'rew-sch-bookstore': {
    he: {
      title: 'כרטיס מתנה לחנות הספרים בקמפוס',
      description: 'שובר קניות לספרי קריאה, חוברות מדע וציוד אמנות בחנות הספרים של המוסד.',
      redemptionTerms: 'מימוש ישיר בקופת חנות הספרים של הקמפוס בהצגת הקוד.',
    },
    ka: {
      title: 'კამპუსის წიგნის მაღაზიის სასაჩუქრე ბარათი',
      description: 'ვაუჩერი ლიტერატურის, სამეცნიერო გზამკვლევებისა და არტ-მასალებისთვის.',
      redemptionTerms: 'გამოიყენეთ უშუალოდ კამპუსის წიგნის მაღაზიის სალაროში.',
    },
  },
  'rew-wrk-espresso': {
    he: {
      title: 'כרטיסיית אספרסו ובית קלייה',
      description: 'למימוש עבור אספרסו מיוחד, מאצ׳ה או מאפה בטרקלין הדגל של מרידיאן.',
      limitedTimeLabel: 'כפל נקודות בסופ״ש',
      redemptionTerms: 'הציגו את הקוד בדלפק הבריסטה של מרידיאן.',
    },
    ka: {
      title: 'არტისანული ესპრესოსა და კაფეს ბარათი',
      description: 'გამოსაყენებელია სპეციალურ ესპრესოზე, მატჩაზე ან ნამცხვარზე Meridian ლაუნჯში.',
      limitedTimeLabel: 'ორმაგი ქულები უიქენდზე',
      redemptionTerms: 'წარადგინეთ კოდი Meridian ბარისტას დახლთან.',
    },
  },
  'rew-wrk-earbuds': {
    he: {
      title: 'אוזניות אלחוטיות Pro עם ביטול רעשים לעבודה',
      description: 'אוזניות קומפקטיות עם Bluetooth רב-ערוצי לעבודה ממוקדת במשרד ובדרך.',
      redemptionTerms: 'זמין לעובדים פעילים ולחברי Platinum דרך דלפק משאבי אנוש.',
    },
    ka: {
      title: 'Pro ANC უსადენო სამუშაო ყურსასმენები',
      description: 'კომპაქტური ხმაურის ჩახშობის ყურსასმენები ოფისისა და მგზავრობის ფოკუსისთვის.',
      redemptionTerms: 'ხელმისაწვდომია თანამშრომლებისა და Platinum წევრებისთვის HR-ში.',
    },
  },
  'rew-wrk-headphones': {
    he: {
      title: 'אוזניות אולפן עם ביטול רעשים',
      description: 'אוזניות אלחוטיות מובילות לעבודה עמוקה למהנדסים ולחברי מועדון Platinum.',
      redemptionTerms: 'מסירה דרך מחלקת ה-IT הארגונית תוך 3 ימי עסקים.',
    },
    ka: {
      title: 'სტუდიური ხმაურის ჩახშობის ყურსასმენები',
      description: 'ფლაგმანური უსადენო ყურსასმენები ღრმა მუშაობისთვის და Platinum წევრებისთვის.',
      redemptionTerms: 'მიწოდება შიდა IT ოფისიდან 3 სამუშაო დღეში.',
    },
  },
  'rew-wrk-lamp': {
    he: {
      title: 'מנורת שולחן אדריכלית לעמדת העבודה',
      description: 'מנורת אלומיניום בעמעום חם לעמדת העבודה העמוקה במשרד או בבית.',
      redemptionTerms: 'נדרש אישור ראש צוות; איסוף או משלוח ממחלקת תפעול.',
    },
    ka: {
      title: 'არქიტექტურული სამაგიდო სანათი',
      description: 'თბილი რეგულირებადი ალუმინის სანათი სახლის ან ოფისის სამუშაო მაგიდისთვის.',
      redemptionTerms: 'საჭიროებს გუნდის ლიდერის დასტურს; გაცემა ოფისიდან.',
    },
  },
  'rew-wrk-wellness': {
    he: {
      title: 'ערכת תה בוטני והפסקת התאוששות',
      description: 'כוס קרמית, מחברת פשתן ומארז התרעננות להפסקת אחר הצהריים.',
      redemptionTerms: 'איסוף מטרקלין הדגל או צירוף להזמנה הבאה.',
    },
    ka: {
      title: 'ბოტანიკური ჩაისა და აღდგენის ნაკრები',
      description: 'კერამიკული ჭიქა, ტილოს ბლოკნოტი და შუადღის კეთილდღეობის ნაკრები.',
      redemptionTerms: 'აიღეთ ფლაგმანურ ლაუნჯში.',
    },
  },
  'rew-wrk-giftcard': {
    he: {
      title: 'גיפט קארד רב-מותגי לסגנון חיים',
      description: 'תצוגה מקדימה לכרטיס מתנה חיצוני גמיש ברשתות קמעונאות וחנויות דיגיטל.',
      redemptionTerms: 'תצוגה מקדימה לשובר שותפים; יונפק עם חיבור רשת הספקים.',
    },
    ka: {
      title: 'მრავალბრენდული ლაიფსტაილ სასაჩუქრე ბარათი',
      description: 'გარე პარტნიორი სასაჩუქრე ბარათის წინასწარი ხედი საცალო და ციფრული მაღაზიებისთვის.',
      redemptionTerms: 'გარე პარტნიორი ვაუჩერის წინასწარი ხედი.',
    },
  },
  'rew-wrk-cinema': {
    he: {
      title: 'זוג כרטיסי קולנוע VIP לערב',
      description: 'תצוגה מקדימה לשובר זוגי להקרנת ערב ברשת בתי קולנוע שותפה.',
      redemptionTerms: 'תצוגת שובר שותפים להקרנות ערב רגילות או VIP.',
    },
    ka: {
      title: 'საღამოს VIP კინოს ორმაგი ბილეთი',
      description: 'პარტნიორი კინოთეატრის ორბილეთიანი საღამოს ვაუჩერის წინასწარი ხედი.',
      redemptionTerms: 'პარტნიორის წინასწარი ხედი საღამოს სეანსებისთვის.',
    },
  },
  'rew-wrk-dining': {
    he: {
      title: 'זיכוי ארוחת ערב בביסטרו השכונתי',
      description: 'תצוגה מקדימה לשובר מסעדות שותפות שיהיה זמין למימוש עם חיבור ספקים.',
      redemptionTerms: 'תצוגת שובר מסעדה; ישיבה במקום בלבד.',
    },
    ka: {
      title: 'ბისტროს სადილის კრედიტი',
      description: 'პარტნიორი რესტორნის ვაუჩერის წინასწარი ხედი გარე ინტეგრაციის შემდეგ.',
      redemptionTerms: 'პარტნიორის წინასწარი ხედი; მხოლოდ ადგილზე.',
    },
  },
  'rew-wrk-sports': {
    he: {
      title: 'כרטיס יום למועדון פאדל וכושר',
      description: 'כניסה יומית למועדון הכושר השותף ובקבוק תרמי באיסוף ממשאבי אנוש.',
      redemptionTerms: 'הציגו את השובר הארגוני בקבלת המועדון.',
    },
    ka: {
      title: 'პადელისა და ფიტნეს კლუბის დღის საშვი',
      description: 'კორპორაციული სპორტული კლუბის დღის საშვი და თერმო ბოთლი HR ოფისიდან.',
      redemptionTerms: 'წარადგინეთ კორპორაციული ვაუჩერი ფიტნეს კლუბის რეცეფციაში.',
    },
  },
};

const TITLE_TO_ID_MAP: Record<string, string> = {
  'True Wireless Studio Earbuds': 'rew-sch-earbuds',
  'Acoustic Study Headphones Pass': 'rew-sch-headphones',
  'Exclusive Honor Lounge & Homework Pass': 'rew-sch-privilege',
  'Aurora Focus Journal & Pen Kit': 'rew-sch-stationery',
  'Mindful Tea & Quiet Library Suite': 'rew-sch-wellness',
  'STEM Robotics Evening Maker Pass': 'rew-sch-lamp',
  'STEM Lab Evening Maker Pass': 'rew-sch-lamp',
  'USB-C Fast Power Bank & Desk Hub': 'rew-sch-techdesk',
  'USB-C Focus Desk Hub & Stand': 'rew-sch-techdesk',
  'Stadium Tour & Football Clinic Experience': 'rew-sch-football',
  'Campus Football Pitch & Recovery Flask': 'rew-sch-sports',
  'Campus Sports Court & Recovery Pass': 'rew-sch-sports',
  'Weekend Cinema Ticket Voucher (2D/IMAX)': 'rew-sch-cinema',
  'Weekend Cinema Screening Pass': 'rew-sch-cinema',
  'Artisan Burger & Drink Meal Voucher': 'rew-sch-food',
  'Digital Gaming Store Gift Card ($15 Eq.)': 'rew-sch-gaming',
  'Digital Learning & Gaming Store Credit': 'rew-sch-gaming',
  'Campus Bookstore Shopping Gift Card': 'rew-sch-bookstore',
  'Campus Bookstore Shopping Voucher': 'rew-sch-bookstore',
  'Artisan Espresso & Roastery Card': 'rew-wrk-espresso',
  'Pro ANC Wireless Work Earbuds': 'rew-wrk-earbuds',
  'Studio Noise-Canceling Headphones': 'rew-wrk-headphones',
  'Architectural Desk Lamp Allocation': 'rew-wrk-lamp',
  'Botanical Tea & Recovery Kit': 'rew-wrk-wellness',
  'Multi-Brand Lifestyle Gift Card': 'rew-wrk-giftcard',
  'VIP Evening Cinema Pair': 'rew-wrk-cinema',
  'Neighborhood Bistro Dinner Credit': 'rew-wrk-dining',
  'Padel & Fitness Club Day Pass': 'rew-wrk-sports',
};

export function localizeRewardTitle(rewardIdOrTitle: string, fallbackTitle: string, locale: LocaleCode): string {
  if (locale === 'en') return fallbackTitle;
  // Preserve admin-customized titles instead of overwriting with hardcoded seed copy
  if (fallbackTitle && !TITLE_TO_ID_MAP[fallbackTitle]) {
    return fallbackTitle;
  }
  const resolvedId = TITLE_TO_ID_MAP[fallbackTitle]
    ? TITLE_TO_ID_MAP[fallbackTitle]
    : REWARD_COPY_MAP[rewardIdOrTitle]
    ? rewardIdOrTitle
    : undefined;
  const mapped = resolvedId ? REWARD_COPY_MAP[resolvedId]?.[locale] : undefined;
  return mapped ? mapped.title : fallbackTitle;
}

export function localizeRewardItem(
  item: RewardStoreItemRecord,
  locale: LocaleCode
): RewardStoreItemRecord {
  const category = localizeCategory(item.category, locale);
  const imageUrl = resolveCorporateRewardImageUrl(item.imageUrl, item.category);
  if (locale === 'en' || item.customEdited || TITLE_TO_ID_MAP[item.title] !== item.id) {
    return { ...item, category, imageUrl };
  }
  const mapped = REWARD_COPY_MAP[item.id]?.[locale];
  if (!mapped) {
    return { ...item, category, imageUrl };
  }
  return {
    ...item,
    imageUrl,
    title: mapped.title,
    description: mapped.description,
    category,
    limitedTimeLabel: mapped.limitedTimeLabel ?? item.limitedTimeLabel,
    redemptionTerms: mapped.redemptionTerms ?? item.redemptionTerms,
  };
}

export function localizeProviderType(
  providerType: RewardStoreItemRecord['providerType'],
  fulfillmentType: RewardStoreItemRecord['fulfillmentType'],
  locale: LocaleCode
): { badge: string; detail: string; isPreview: boolean; tone: 'org' | 'partner' | 'demo' } {
  const resolved = providerType ?? (fulfillmentType === 'preview' ? 'external_partner' : 'organization');
  if (resolved === 'demo_preview') {
    if (locale === 'he') {
      return {
        badge: 'מוצר תצוגה / הדגמה',
        detail: 'פריט להמחשת תהליך הבחירה והמימוש באפליקציה; ללא חיבור מסחרי חיצוני פעיל.',
        isPreview: true,
        tone: 'demo',
      };
    }
    if (locale === 'ka') {
      return {
        badge: 'სადემონსტრაციო პროდუქტი',
        detail: 'კატალოგის საჩვენებელი ერთეული გარე კომერციული ინტეგრაციის გარეშე.',
        isPreview: true,
        tone: 'demo',
      };
    }
    return {
      badge: 'Demo Preview Product',
      detail: 'Sample catalog reward illustrating how merchant redemption works; no live external merchant API connected.',
      isPreview: true,
      tone: 'demo',
    };
  }
  if (resolved === 'external_partner') {
    if (locale === 'he') {
      return {
        badge: 'תגמול שותף חיצוני (תצוגה)',
        detail: 'שובר לדוגמה מרשתות חיצוניות — מנפיק קוד מעקב ארגוני עד לחיבור ממשק שותפים.',
        isPreview: true,
        tone: 'partner',
      };
    }
    if (locale === 'ka') {
      return {
        badge: 'გარე პარტნიორი (წინასწარი ხედი)',
        detail: 'გარე პარტნიორის ვაუჩერის წინასწარი ხედი API ინტეგრაციამდე.',
        isPreview: true,
        tone: 'partner',
      };
    }
    return {
      badge: 'External Partner Preview',
      detail: 'Preview voucher for an external partner category — generates an internal tracking code while merchant API sync is pending.',
      isPreview: true,
      tone: 'partner',
    };
  }
  if (locale === 'he') {
    return {
      badge: 'מימוש ארגוני זמין',
      detail: 'זמין בפועל דרך דלפק המוסד או הארגון לאחר אישור איש צוות.',
      isPreview: false,
      tone: 'org',
    };
  }
  if (locale === 'ka') {
    return {
      badge: 'ორგანიზაციული ჯილდო (აქტიური)',
      detail: 'ხელმისაწვდომია უშუალოდ ორგანიზაციაში ადმინისტრატორის დადასტურებით.',
      isPreview: false,
      tone: 'org',
    };
  }
  return {
    badge: 'Organization Reward (Live)',
    detail: 'Actively provided and fulfilled directly by your organization desk upon staff approval.',
    isPreview: false,
    tone: 'org',
  };
}

export function localizeFulfillmentLabel(
  fulfillmentType: RewardStoreItemRecord['fulfillmentType'],
  locale: LocaleCode,
  providerType?: RewardStoreItemRecord['providerType']
): { badge: string; detail: string; isPreview: boolean } {
  const res = localizeProviderType(providerType, fulfillmentType, locale);
  return { badge: res.badge, detail: res.detail, isPreview: res.isPreview };
}

const CHALLENGE_COPY: Record<string, Record<'he' | 'ka', { title: string; description: string }>> = {
  'chg-sch-daily': {
    he: {
      title: 'מיקוד יומי רגוע 60',
      description: 'צברו 60 דקות למידה מאומתות היום בקצב האישי שלכם.',
    },
    ka: {
      title: 'დღის მშვიდი ფოკუსი 60',
      description: 'დააგროვეთ 60 დამოწმებული სასწავლო წუთი დღეს თქვენს ტემპში.',
    },
  },
  'chg-sch-weekly': {
    he: {
      title: 'רצף למידה של 5 ימים',
      description: 'השלימו לפחות מקטע למידה מכוון אחד ב-5 ימים במהלך השבוע.',
    },
    ka: {
      title: '5-დღიანი სწავლის სერია',
      description: 'დაასრულეთ მინიმუმ ერთი გააზრებული სასწავლო სესია 5 დღის განმავლობაში.',
    },
  },
  'chg-wrk-daily': {
    he: {
      title: 'ספרינט עבודה עמוקה ללא הפרעות',
      description: 'הגנו על 90 דקות עבודה ממוקדת ללא פגישות עם הפסקות מנוחה.',
    },
    ka: {
      title: 'უწყვეტი ღრმა მუშაობის სპრინტი',
      description: 'დაიცავით 90 წუთიანი ღრმა მუშაობა შეხვედრების გარეშე ჯანსაღი შესვენებებით.',
    },
  },
  'chg-wrk-loyalty': {
    he: {
      title: 'צ׳ק-אין בוקר בבית הקלייה',
      description: 'בצעו 3 הפסקות קפה מאוזנות או ביקורי לקוח השבוע.',
    },
    ka: {
      title: 'დილის კაფეს ჩექ-ინი',
      description: 'გააკეთეთ 3 მშვიდი ყავის შესვენება ან ვიზიტი ამ კვირაში.',
    },
  },
};

export function localizeChallenge(chg: ChallengeRecord, locale: LocaleCode): ChallengeRecord {
  if (locale === 'en') return chg;
  const mapped = CHALLENGE_COPY[chg.id]?.[locale];
  return mapped ? { ...chg, ...mapped } : chg;
}

export function localizeChallengeCadence(cadence: ChallengeRecord['cadence'], locale: LocaleCode): string {
  if (locale === 'he') {
    if (cadence === 'daily') return 'יומי';
    if (cadence === 'weekly') return 'שבועי';
    return 'מיוחד';
  }
  if (locale === 'ka') {
    if (cadence === 'daily') return 'დღიური';
    if (cadence === 'weekly') return 'კვირის';
    return 'სპეციალური';
  }
  if (cadence === 'daily') return 'Daily';
  if (cadence === 'weekly') return 'Weekly';
  return 'Special';
}

export function localizeChallengeUnit(unit: ChallengeRecord['unit'], locale: LocaleCode): string {
  if (locale === 'he') {
    if (unit === 'minutes') return 'דק׳';
    if (unit === 'sessions') return 'מפגשים';
    return 'הפסקות';
  }
  if (locale === 'ka') {
    if (unit === 'minutes') return 'წთ';
    if (unit === 'sessions') return 'სესია';
    return 'შესვენება';
  }
  if (unit === 'minutes') return 'm';
  if (unit === 'sessions') return 'sessions';
  return 'breaks';
}

const STRUCTURE_NAME_MAP: Record<string, { he: string; ka: string }> = {
  'branch-north-campus': { he: 'קמפוס צפון — תיכון אורורה', ka: 'ჩრდილოეთ კამპუსი' },
  'cls-7a': { he: 'שכבה ז׳ · כיתה 1', ka: 'მე-7 კლასი · 1-ლი კლასი' },
  'cls-7b': { he: 'שכבה ז׳ · כיתה 2', ka: 'მე-7 კლასი · მე-2 კლასი' },
  'cls-8a': { he: 'שכבה ח׳ · כיתה 1', ka: 'მე-8 კლასი · 1-ლი კლასი' },
  'cls-8b': { he: 'שכבה ח׳ · כיתה 2', ka: 'მე-8 კლასი · მე-2 კლასი' },
  'cls-10a': { he: 'שכבה י׳-א׳ · מדעי הרוח', ka: 'მე-10 კლასი ა · ჰუმანიტარული' },
  'cls-11b': { he: 'שכבה י״א-ב׳ · מסלול STEM', ka: 'მე-11 კლასი ბ · STEM მიმართულება' },
  'cls-12c': { he: 'שכבה י״ב-ג׳ · סמינר מצוינות', ka: 'მე-12 კლასი გ · კვლევითი სემინარი' },
  'branch-tlv': { he: 'סניף מרכז תל אביב — קפה וטכנולוגיה', ka: 'თელ-ავივის ჰაბი' },
  'team-eng': { he: 'הנדסת ליבה', ka: 'ძირითადი ინჟინერია' },
  'team-design': { he: 'סטודיו מוצר ועיצוב', ka: 'პროდუქტისა და დიზაინის სტუდია' },
  'store-flagship': { he: 'סניף הדגל וטרקלין לקוחות', ka: 'ფლაგმანური კაფე და ლაუნჯი' },
};

export function localizeStructureName(unit: StructureUnitRecord, locale: LocaleCode): string {
  if (locale === 'en') return unit.name;
  return STRUCTURE_NAME_MAP[unit.id]?.[locale] ?? unit.name;
}

export function localizeStructureType(type: StructureUnitRecord['structureType'], locale: LocaleCode): string {
  if (locale === 'he') {
    const map: Record<StructureUnitRecord['structureType'], string> = {
      branch: 'סניף',
      classroom: 'צוות',
      grade: 'חטיבה',
      department: 'מחלקה',
      team: 'צוות',
      storefront: 'סניף לקוחות',
    };
    return map[type];
  }
  if (locale === 'ka') {
    const map: Record<StructureUnitRecord['structureType'], string> = {
      branch: 'ფილიალი',
      classroom: 'გუნდი',
      grade: 'განყოფილება',
      department: 'დეპარტამენტი',
      team: 'გუნდი',
      storefront: 'ფილიალი',
    };
    return map[type];
  }
  const map: Record<StructureUnitRecord['structureType'], string> = {
    branch: 'Branch',
    classroom: 'Team',
    grade: 'Division',
    department: 'Department',
    team: 'Team',
    storefront: 'Storefront',
  };
  return map[type];
}

const ORG_MAP: Record<string, { he: { name: string; tagline: string; plan: string }; ka: { name: string; tagline: string; plan: string } }> = {
  'school-aurora': {
    he: {
      name: 'האקדמיה הבינלאומית אורורה',
      tagline: 'הרגלי למידה רגועים, רווחת תלמידים והוקרה חיובית',
      plan: 'VANTA מוסדי',
    },
    ka: {
      name: 'Aurora საერთაშორისო აკადემია',
      tagline: 'მშვიდი სწავლის ჩვევები, კეთილდღეობა და პოზიტიური აღიარება',
      plan: 'VANTA ინსტიტუციური',
    },
  },
  'work-meridian': {
    he: {
      name: 'קבוצת מרידיאן קפה וטכנולוגיה',
      tagline: 'תרבות עבודה עמוקה, תמריצי עובדים ומועדון לקוחות',
      plan: 'VANTA ארגוני',
    },
    ka: {
      name: 'Meridian Coffee & Tech ჯგუფი',
      tagline: 'ღრმა მუშაობის კულტურა, გუნდური სტიმულები და ლოიალობა',
      plan: 'VANTA კორპორაციული',
    },
  },
};

export function localizeOrganization(
  org: Pick<OrganizationRecord, 'id' | 'name' | 'tagline' | 'subscriptionPlan'>,
  locale: LocaleCode
): { name: string; tagline: string; subscriptionPlan: string } {
  if (locale === 'en') {
    return { name: org.name, tagline: org.tagline, subscriptionPlan: org.subscriptionPlan };
  }
  const mapped = ORG_MAP[org.id]?.[locale];
  if (!mapped) {
    return { name: org.name, tagline: org.tagline, subscriptionPlan: org.subscriptionPlan };
  }
  return { name: mapped.name, tagline: mapped.tagline, subscriptionPlan: mapped.plan };
}

export function localizeStatus(status: string, locale: LocaleCode): string {
  const s = status.toLowerCase();
  if (locale === 'he') {
    const map: Record<string, string> = {
      requested: 'ממתין לאישור',
      approved: 'מאושר',
      ready: 'מוכן לאיסוף',
      fulfilled: 'נמסר והושלם',
      rejected: 'נדחה (הוחזר)',
      active: 'פעיל',
      invited: 'ממתין להזמנה',
      suspended: 'מושעה',
      trialing: 'תקופת ניסיון',
      expired: 'פג תוקף',
      pending_payment: 'ממתין לתשלום',
      grace_period: 'תקופת חסד',
      paid: 'שולם',
      pending: 'ממתין',
      overdue: 'באיחור לתשלום',
      refunded: 'זוכה',
      failed: 'נכשל',
      superseded: 'הוחלף בחדש',
      extended: 'הוארך',
      renewed: 'חודש',
      idle: 'מוכן',
      paused: 'מושהה',
      completed: 'הושלם ואומת',
      cancelled: 'מבוטל',
      hidden: 'מוסתר',
      archived: 'בארכיון',
      todo: 'לביצוע',
      in_progress: 'בתהליך',
      pending_approval: 'ממתין לאישור',
    };
    return map[s] ?? status;
  }
  if (locale === 'ka') {
    const map: Record<string, string> = {
      requested: 'მოთხოვნილია',
      approved: 'დამტკიცებულია',
      ready: 'მზადაა ასაღებად',
      fulfilled: 'შესრულებულია',
      rejected: 'უარყოფილია',
      active: 'აქტიური',
      invited: 'მოწვეული',
      suspended: 'შეჩერებული',
      trialing: 'საცდელი',
      expired: 'ვადაგასული',
      pending_payment: 'გადახდის მოლოდინში',
      grace_period: 'საშეღავათო პერიოდი',
      paid: 'გადახდილი',
      pending: 'მოლოდინში',
      overdue: 'ვადაგადაცილებული',
      refunded: 'დაბრუნებული',
      failed: 'წარუმატებელი',
      superseded: 'ჩანაცვლებული',
      extended: 'გაგრძელებული',
      renewed: 'განახლებული',
      idle: 'მზად',
      paused: 'დაპაუზებული',
      completed: 'დასრულებული',
      cancelled: 'გაუქმებული',
      hidden: 'დამალული',
      archived: 'არქივში',
      todo: 'შესასრულებელი',
      in_progress: 'პროცესშია',
      pending_approval: 'ელოდება დამტკიცებას',
    };
    return map[s] ?? status;
  }
  const map: Record<string, string> = {
    requested: 'Pending',
    approved: 'Approved',
    ready: 'Ready for Pickup',
    fulfilled: 'Fulfilled',
    rejected: 'Rejected',
    active: 'Active',
    invited: 'Invited',
    suspended: 'Suspended',
    trialing: 'Trialing',
    expired: 'Expired',
    pending_payment: 'Pending Payment',
    grace_period: 'Grace Period',
    paid: 'Paid',
    pending: 'Pending',
    overdue: 'Overdue',
    refunded: 'Refunded',
    failed: 'Failed',
    superseded: 'Superseded',
    extended: 'Extended',
    renewed: 'Renewed',
    idle: 'Ready',
    paused: 'Paused',
    completed: 'Completed',
    cancelled: 'Cancelled',
    hidden: 'Hidden',
    archived: 'Archived',
    todo: 'To Do',
    in_progress: 'In Progress',
    pending_approval: 'Pending Approval',
  };
  return map[s] ?? status;
}

export function localizeSubscriptionHistoryAction(action: string, locale: LocaleCode): string {
  if (locale === 'he') {
    const map: Record<string, string> = {
      created: 'הקמת מנוי',
      activated: 'הפעלת מנוי',
      suspended: 'השעיית עסק',
      access_blocked: 'חסימת גישה',
      access_unblocked: 'שחרור גישה',
      cancelled: 'ביטול מנוי',
      scheduled_cancellation: 'תזמון ביטול עתידי',
      auto_renew_disabled: 'כיבוי חידוש אוטומטי',
      auto_renew_enabled: 'הפעלת חידוש אוטומטי',
      contract_ended: 'סיום חוזה',
      renewed: 'חידוש מנוי',
      plan_changed: 'שינוי תוכנית / מדיניות',
      price_changed: 'עדכון מחיר',
      contract_extended: 'הארכת חוזה',
      grace_period_granted: 'הענקת תקופת חסד',
      reactivated: 'הפעלה מחדש',
      auto_expired: 'פקיעת תוקף אוטומטית',
      payment_recorded: 'רישום תשלום',
      payment_marked_unpaid: 'סימון חוב פתוח',
      expiration_notice_sent: 'נשלחה התראת תפוגה',
      permanently_deleted: 'מחיקת עסק לצמיתות',
    };
    return map[action] ?? action;
  }
  if (locale === 'ka') {
    const map: Record<string, string> = {
      created: 'გამოწერა შეიქმნა',
      activated: 'გააქტიურდა',
      suspended: 'შეჩერდა',
      access_blocked: 'წვდომა დაიბლოკა',
      access_unblocked: 'წვდომა აღდგა',
      cancelled: 'გაუქმდა',
      scheduled_cancellation: 'დაგეგმილი გაუქმება',
      auto_renew_disabled: 'ავტო-განახლება გამოირთო',
      auto_renew_enabled: 'ავტო-განახლება ჩაირთო',
      contract_ended: 'კონტრაქტი დასრულდა',
      renewed: 'განახლდა',
      plan_changed: 'გეგმა შეიცვალა',
      price_changed: 'ფასი შეიცვალა',
      contract_extended: 'კონტრაქტი გაგრძელდა',
      grace_period_granted: 'საშეღავათო პერიოდი',
      reactivated: 'ხელახლა გააქტიურდა',
      auto_expired: 'ავტომატურად ამოიწურა',
      payment_recorded: 'გადახდა დადასტურდა',
      payment_marked_unpaid: 'მონიშნულია გადაუხდელად',
      expiration_notice_sent: 'ვადის შეხსენება გაიგზავნა',
      permanently_deleted: 'ბიზნესი წაიშალა',
    };
    return map[action] ?? action;
  }
  const map: Record<string, string> = {
    created: 'Subscription Created',
    activated: 'Activated',
    suspended: 'Suspended',
    access_blocked: 'Access Blocked',
    access_unblocked: 'Access Restored',
    cancelled: 'Cancelled',
    scheduled_cancellation: 'Scheduled Cancellation',
    auto_renew_disabled: 'Auto-Renew Disabled',
    auto_renew_enabled: 'Auto-Renew Enabled',
    contract_ended: 'Contract Ended',
    renewed: 'Renewed',
    plan_changed: 'Plan / Policy Updated',
    price_changed: 'Price Updated',
    contract_extended: 'Contract Extended',
    grace_period_granted: 'Grace Period Granted',
    reactivated: 'Reactivated',
    auto_expired: 'Auto-Expired',
    payment_recorded: 'Payment Recorded',
    payment_marked_unpaid: 'Marked Unpaid',
    expiration_notice_sent: 'Expiration Notice Sent',
    permanently_deleted: 'Permanently Deleted',
  };
  return map[action] ?? action;
}

export function localizeLoyaltyTier(tier: 'Silver' | 'Gold' | 'Platinum' | undefined, locale: LocaleCode): string {
  const safe = tier ?? 'Silver';
  if (locale === 'he') {
    if (safe === 'Platinum') return 'פלטינום (Platinum)';
    if (safe === 'Gold') return 'זהב (Gold)';
    return 'כסף (Silver)';
  }
  if (locale === 'ka') {
    if (safe === 'Platinum') return 'პლატინუმი (Platinum)';
    if (safe === 'Gold') return 'ოქრო (Gold)';
    return 'ვერცხლი (Silver)';
  }
  return safe;
}

export function localizeRedemption(ord: RedemptionRecord, locale: LocaleCode): RedemptionRecord {
  return {
    ...ord,
    rewardTitle: localizeRewardTitle(ord.rewardId, ord.rewardTitle, locale),
    rewardImageUrl: resolveCorporateRewardImageUrl(ord.rewardImageUrl, ord.category),
  };
}

export function localizeLedgerReason(entry: CoinLedgerRecord, locale: LocaleCode): string {
  if (locale === 'en') return entry.reason;
  const r = entry.reason;

  if (entry.source === 'goal_performance' && entry.goalTitle) {
    return locale === 'he'
      ? `תגמול ביצועים ליעד: ${entry.goalTitle}`
      : `შესრულების ჯილდო მიზნისთვის: ${entry.goalTitle}`;
  }

  const focusMatch = /^Completed (\d+)m (focus block|focus session|deep work sprint)$/i.exec(r);
  if (focusMatch) {
    const mins = focusMatch[1];
    return locale === 'he'
      ? `השלמת בלוק מיקוד של ${mins} דקות`
      : `დასრულდა ${mins} წუთიანი ფოკუს ბლოკი`;
  }

  const taskMatch = /^Completed task: (.+)$/i.exec(r);
  if (taskMatch) {
    return locale === 'he'
      ? `השלמת משימה: ${taskMatch[1]}`
      : `დავალება შესრულდა: ${taskMatch[1]}`;
  }

  const redeemWithCode = /^Redeemed: (.+) \(([^)]+)\)$/.exec(r);
  if (redeemWithCode) {
    const title = localizeRewardTitle('', redeemWithCode[1], locale);
    const code = redeemWithCode[2];
    return locale === 'he'
      ? `מימוש הטבה: ${title} (${code})`
      : `გამოსყიდვა: ${title} (${code})`;
  }

  const redeemNoCode = /^Redeemed: (.+)$/.exec(r);
  if (redeemNoCode) {
    const title = localizeRewardTitle('', redeemNoCode[1], locale);
    return locale === 'he' ? `מימוש הטבה: ${title}` : `გამოსყიდვა: ${title}`;
  }

  const refundMatch = /^Refund: (.+) \(([^)]+)\)$/.exec(r);
  if (refundMatch) {
    const title = localizeRewardTitle('', refundMatch[1], locale);
    const code = refundMatch[2];
    return locale === 'he'
      ? `החזר מטבעות: ${title} (${code})`
      : `ქულების დაბრუნება: ${title} (${code})`;
  }

  if (r === 'Flagship Loyalty Visit Check-in') {
    return locale === 'he' ? 'צ׳ק-אין ביקור במועדון הלקוחות' : 'ლოიალობის კლუბში ვიზიტის ჩექ-ინი';
  }

  const welcomeMatch = /^Welcome gift at (.+)$/.exec(r);
  if (welcomeMatch) {
    return locale === 'he'
      ? `מתנת הצטרפות בארגון ${welcomeMatch[1]}`
      : `მისალმების ბონუსი: ${welcomeMatch[1]}`;
  }

  if (r === 'Constructive peer tutoring in Humanities seminar') {
    return locale === 'he' ? 'חונכות עמיתים בסמינר המקצועי' : 'თანატოლთა დახმარება სემინარზე';
  }
  if (r === 'Teacher positive recognition') {
    return locale === 'he' ? 'הוקרה חיובית ממנהל הצוות' : 'მენეჯერის პოზიტიური აღიარება';
  }
  if (r === 'Policy point adjustment') {
    return locale === 'he' ? 'התאמת נקודות לפי מדיניות' : 'ქულების კორექტირება პოლიტიკით';
  }
  return r;
}

export function localizeNotification(
  ntf: NotificationRecord,
  locale: LocaleCode
): { title: string; message: string } {
  if (locale === 'en') return { title: ntf.title, message: ntf.message };

  let title = ntf.title;
  let message = ntf.message;

  const awardTitle = /^\+(\d+) FocusCoins Awarded$/.exec(title);
  if (awardTitle) {
    title =
      locale === 'he'
        ? `+${awardTitle[1]} מטבעות FocusCoins הוענקו`
        : `+${awardTitle[1]} FocusCoins მინიჭებულია`;
  }
  const earnedTitle = /^\+(\d+) FocusCoins Earned$/.exec(title);
  if (earnedTitle) {
    title =
      locale === 'he'
        ? `+${earnedTitle[1]} מטבעות FocusCoins נצברו`
        : `+${earnedTitle[1]} FocusCoins დაგროვდა`;
  }
  const deductTitle = /^-(\d+) FocusCoins Adjusted$/.exec(title);
  if (deductTitle) {
    title =
      locale === 'he'
        ? `-${deductTitle[1]} מטבעות FocusCoins עודכנו`
        : `-${deductTitle[1]} FocusCoins კორექტირდა`;
  }
  const loyaltyTitle = /^\+(\d+) Loyalty Coins$/.exec(title);
  if (loyaltyTitle) {
    title =
      locale === 'he'
        ? `+${loyaltyTitle[1]} מטבעות מועדון`
        : `+${loyaltyTitle[1]} ლოიალობის მონეტა`;
  }

  if (title === 'Reward Ready' || title === 'Reward Ready for Pickup') {
    title = locale === 'he' ? 'ההטבה מוכנה לאיסוף' : 'ჯილდო მზადაა ასაღებად';
  } else if (title === 'Redemption Confirmed') {
    title = locale === 'he' ? 'המימוש אושר' : 'გამოსყიდვა დადასტურდა';
  } else if (title === 'Reward Fulfilled' || title === 'Reward Delivered') {
    title = locale === 'he' ? 'ההטבה נמסרה בהצלחה' : 'ჯილდო გაიცა';
  } else if (title === 'Reward Approved') {
    title = locale === 'he' ? 'ההטבה אושרה' : 'ჯილდო დამტკიცდა';
  } else if (title === 'Redemption Refunded') {
    title = locale === 'he' ? 'המימוש בוטל והמטבעות הוחזרו' : 'მონეტები დაბრუნდა';
  } else if (title === 'New Task Assigned') {
    title = locale === 'he' ? 'משימה חדשה הוקצתה לך' : 'ახალი დავალება მოგენიჭათ';
  } else if (title === 'Task Pending Approval') {
    title = locale === 'he' ? 'משימה ממתינה לאישורך' : 'დავალება ელოდება დამტკიცებას';
  } else if (title === 'Task Returned for Revision') {
    title = locale === 'he' ? 'משימה הוחזרה להשלמה' : 'დავალება დაბრუნდა შესწორებისთვის';
  } else if (title === 'Password Updated') {
    title = locale === 'he' ? 'הסיסמה עודכנה' : 'პაროლი განახლდა';
  } else if (title === 'Subscription Expiring Soon') {
    title = locale === 'he' ? 'המנוי עומד להסתיים בקרוב' : 'გამოწერის ვადა მალე იწურება';
  } else if (title === 'Subscription Renewal Reminder') {
    title = locale === 'he' ? 'תזכורת לחידוש מנוי' : 'გამოწერის განახლების შეხსენება';
  } else if (title === 'Subscription Status Updated') {
    title = locale === 'he' ? 'סטטוס המנוי עודכן' : 'გამოწერის სტატუსი განახლდა';
  } else if (title === 'Subscription Renewed') {
    title = locale === 'he' ? 'המנוי חודש בהצלחה' : 'გამოწერა განახლდა';
  } else if (title === 'Subscription Expired') {
    title = locale === 'he' ? 'תוקף המנוי פג' : 'გამოწერის ვადა ამოიწურა';
  } else if (title === 'Scheduled Cancellation Executed') {
    title = locale === 'he' ? 'ביטול המנוי המתוזמן הופעל' : 'დაგეგმილი გაუქმება შესრულდა';
  } else if (title === 'Class Timetable Updated') {
    title = locale === 'he' ? 'מערכת השעות הכיתתית עודכנה' : 'კლასის ცხრილი განახლდა';
  } else if (title === 'Study Session Disconnected') {
    title = locale === 'he' ? 'מפגש המיקוד נותק' : 'სასწავლო სესია გაითიშა';
  } else if (title.startsWith('Welcome to ')) {
    const orgName = title.replace('Welcome to ', '');
    title = locale === 'he' ? `ברוכים הבאים אל ${orgName}` : `კეთილი იყოს თქვენი მობრძანება ${orgName}-ში`;
  }

  const seedAwardMsg = /^(.+) awarded (\d+) points: (.+)\.$/.exec(message);
  if (seedAwardMsg) {
    const reasonText =
      seedAwardMsg[3] === 'Constructive peer tutoring in Humanities seminar'
        ? locale === 'he'
          ? 'חונכות עמיתים בסמינר מדעי הרוח'
          : 'თანატოლთა დახმარება სემინარზე'
        : seedAwardMsg[3];
    message =
      locale === 'he'
        ? `${seedAwardMsg[1]} העניק/ה ${seedAwardMsg[2]} נקודות: ${reasonText}.`
        : `${seedAwardMsg[1]} მიანიჭა ${seedAwardMsg[2]} ქულა: ${reasonText}.`;
  }

  const fulfilledSeedMsg = /^Your (.+) pass \(([^)]+)\) has been fulfilled\.$/.exec(message);
  if (fulfilledSeedMsg) {
    const rewardTitle = localizeRewardTitle('', fulfilledSeedMsg[1], locale);
    message =
      locale === 'he'
        ? `השובר שלך עבור "${rewardTitle}" (${fulfilledSeedMsg[2]}) הושלם ונמסר.`
        : `თქვენი ვაუჩერი "${rewardTitle}" (${fulfilledSeedMsg[2]}) შესრულდა.`;
  }

  const pendingMsg = /^Your voucher ([^ ]+) for "([^"]+)" is pending fulfillment\.$/.exec(message);
  if (pendingMsg) {
    const rewardTitle = localizeRewardTitle('', pendingMsg[2], locale);
    message =
      locale === 'he'
        ? `השובר ${pendingMsg[1]} עבור "${rewardTitle}" ממתין לאישור ומסירה.`
        : `თქვენი ვაუჩერი ${pendingMsg[1]} ("${rewardTitle}") ელოდება შესრულებას.`;
  }

  const statusMsg = /^Your voucher ([^ ]+) for "([^"]+)" is now (approved|ready|fulfilled)\.$/.exec(message);
  if (statusMsg) {
    const rewardTitle = localizeRewardTitle('', statusMsg[2], locale);
    const statusText = localizeStatus(statusMsg[3], locale);
    message =
      locale === 'he'
        ? `השובר ${statusMsg[1]} עבור "${rewardTitle}" עודכן לסטטוס: ${statusText}.`
        : `თქვენი ვაუჩერი ${statusMsg[1]} ("${rewardTitle}") განახლდა: ${statusText}.`;
  }

  const refundMsg = /^Your order ([^ ]+) was (declined|rejected|cancelled) and (\d+) FocusCoins were refunded\.$/.exec(message);
  if (refundMsg) {
    message =
      locale === 'he'
        ? `הבקשה ${refundMsg[1]} בוטלה ו-${refundMsg[3]} מטבעות הוחזרו ליתרה.`
        : `შეკვეთა ${refundMsg[1]} გაუქმდა და ${refundMsg[3]} FocusCoins დაბრუნდა.`;
  }

  const taskCompletedMsg = /^Task "([^"]+)" completed and verified\.$/.exec(message);
  if (taskCompletedMsg) {
    message =
      locale === 'he'
        ? `המשימה "${taskCompletedMsg[1]}" הושלמה ואומתה.`
        : `დავალება "${taskCompletedMsg[1]}" დასრულდა და დამოწმდა.`;
  }

  const taskPendingMsg = /^(.+) submitted "([^"]+)" for approval\.$/.exec(message);
  if (taskPendingMsg) {
    message =
      locale === 'he'
        ? `${taskPendingMsg[1]} שלח/ה את "${taskPendingMsg[2]}" לאישור.`
        : `${taskPendingMsg[1]} გაგზავნა "${taskPendingMsg[2]}" დასამტკიცებლად.`;
  }

  const validatedMsg = /^Validated (\d+)m focus session completed cleanly\.$/.exec(message);
  if (validatedMsg) {
    message =
      locale === 'he'
        ? `מפגש מיקוד מאומת של ${validatedMsg[1]} דקות הושלם בהצלחה.`
        : `${validatedMsg[1]}-წუთიანი ფოკუს სესია წარმატებით დასრულდა.`;
  }

  const visitMsg = /^Visit recorded! Current tier: (.+)\.$/.exec(message);
  if (visitMsg) {
    const tierName = localizeLoyaltyTier(visitMsg[1] as 'Silver' | 'Gold' | 'Platinum', locale);
    message =
      locale === 'he'
        ? `הביקור תועד! דרגת המועדון הנוכחית: ${tierName}.`
        : `ვიზიტი დაფიქსირდა! მიმდინარე დონე: ${tierName}.`;
  }

  const welcomeMsg = /^Your account is ready with \+(\d+) FocusCoins to explore the catalog\.$/.exec(message);
  if (welcomeMsg) {
    message =
      locale === 'he'
        ? `החשבון שלך מוכן עם +${welcomeMsg[1]} מטבעות FocusCoins לגילוי קטלוג התגמולים.`
        : `თქვენი ანგარიში მზადაა +${welcomeMsg[1]} FocusCoins ბონუსით.`;
  }

  if (message === 'Your FOCUS account password was successfully updated.' || message === 'Your VANTA account password was successfully updated.') {
    message =
      locale === 'he'
        ? 'סיסמת חשבון ה-VANTA שלך עודכנה בהצלחה.'
        : 'თქვენი VANTA პაროლი წარმატებით განახლდა.';
  }

  return { title, message };
}

const AUDIT_ACTION_MAP: Record<string, { he: string; ka: string; en: string }> = {
  POINTS_AWARD: { en: 'Points Awarded', he: 'הענקת נקודות', ka: 'ქულების მინიჭება' },
  POINTS_DEDUCT: { en: 'Points Adjusted', he: 'הפחתת נקודות', ka: 'ქულების გამოკლება' },
  ORG_CONFIG_UPDATE: { en: 'Organization Settings', he: 'עדכון הגדרות ארגון', ka: 'ორგანიზაციის პარამეტრები' },
  USER_REGISTERED: { en: 'Member Registered', he: 'הרשמת משתמש', ka: 'მომხმარებლის რეგისტრაცია' },
  STRUCTURE_CREATE: { en: 'Structure Created', he: 'יצירת יחידה ארגונית', ka: 'სტრუქტურის შექმნა' },
  CHALLENGE_CREATE: { en: 'Challenge Published', he: 'יצירת אתגר', ka: 'გამოწვევის შექმნა' },
  TASK_CREATE: { en: 'Task Created', he: 'יצירת משימה', ka: 'დავალების შექმნა' },
  TASK_APPROVED: { en: 'Task Approved', he: 'אישור משימה', ka: 'დავალების დამტკიცება' },
  TASK_RETURNED: { en: 'Task Returned', he: 'החזרת משימה לעדכון', ka: 'დავალების დაბრუნება' },
  TASK_DELETE: { en: 'Task Removed', he: 'הסרת משימה', ka: 'დავალების წაშლა' },
  GOAL_CREATE: { en: 'Goal Created', he: 'הגדרת יעד', ka: 'მიზნის შექმნა' },
  STORE_ITEM_CREATE: { en: 'Benefit Added', he: 'הוספת הטבה לקטלוג', ka: 'ჯილდოს დამატება' },
  STORE_ITEM_UPDATE: { en: 'Benefit Updated', he: 'עדכון הטבה בקטלוג', ka: 'ჯილდოს განახლება' },
  STORE_ITEM_REPLACE: { en: 'Benefit Replaced', he: 'החלפת הטבה בקטלוג', ka: 'ჯილდოს შეცვლა' },
  STORE_ITEM_DELETE: { en: 'Benefit Removed', he: 'הסרת הטבה מהקטלוג', ka: 'ჯილდოს წაშლა' },
  REDEMPTION_APPROVED: { en: 'Redemption Approved', he: 'אישור מימוש', ka: 'გამოსყიდვის დამტკიცება' },
  REDEMPTION_READY: { en: 'Benefit Ready for Pickup', he: 'ההטבה מוכנה לאיסוף', ka: 'ჯილდო მზადაა' },
  REDEMPTION_FULFILLED: { en: 'Redemption Fulfilled', he: 'השלמת מסירת הטבה', ka: 'ჯილდოს გაცემა' },
  REDEMPTION_REJECTED: { en: 'Redemption Rejected', he: 'דחיית מימוש והחזר', ka: 'გამოსყიდვის უარყოფა' },
  REDEMPTION_CANCELLED: { en: 'Redemption Cancelled', he: 'ביטול מימוש והחזר', ka: 'გამოსყიდვის გაუქმება' },
  ADMIN_USER_CREATE: { en: 'User Provisioned', he: 'הקמת משתמש חדש', ka: 'მომხმარებლის დამატება' },
  ADMIN_USER_UPDATE: { en: 'User Updated', he: 'עדכון הרשאות משתמש', ka: 'მომხმარებლის განახლება' },
  SUBSCRIPTION_CREATED: { en: 'Subscription Created', he: 'הקמת מנוי ארגוני', ka: 'გამოწერის შექმნა' },
  SUBSCRIPTION_ACTIVATED: { en: 'Subscription Activated', he: 'הפעלת מנוי ארגוני', ka: 'გამოწერის გააქტიურება' },
  SUBSCRIPTION_SUSPENDED: { en: 'Business Suspended', he: 'השעיית עסק ומנוי', ka: 'ბიზნესის შეჩერება' },
  SUBSCRIPTION_ACCESS_BLOCKED: { en: 'Access Blocked', he: 'חסימת גישת ארגון', ka: 'წვდომის ბლოკირება' },
  SUBSCRIPTION_ACCESS_UNBLOCKED: { en: 'Access Restored', he: 'הסרת חסימת גישה', ka: 'წვდომის აღდგენა' },
  SUBSCRIPTION_CANCELLED: { en: 'Subscription Cancelled', he: 'ביטול מנוי ארגוני', ka: 'გამოწერის გაუქმება' },
  SUBSCRIPTION_SCHEDULED_CANCELLATION: { en: 'Cancellation Scheduled', he: 'תזמון ביטול עתידי', ka: 'გაუქმების დაგეგმვა' },
  SUBSCRIPTION_AUTO_RENEW_DISABLED: { en: 'Auto-Renew Disabled', he: 'כיבוי חידוש אוטומטי', ka: 'ავტო-განახლება გამოირთო' },
  SUBSCRIPTION_AUTO_RENEW_ENABLED: { en: 'Auto-Renew Enabled', he: 'הפעלת חידוש אוטומטי', ka: 'ავტო-განახლება ჩაირთო' },
  SUBSCRIPTION_CONTRACT_ENDED: { en: 'Contract Ended', he: 'סיום חוזה ארגוני', ka: 'კონტრაქტის დასრულება' },
  SUBSCRIPTION_RENEWED: { en: 'Subscription Renewed', he: 'חידוש מנוי וחזרה לפעילות', ka: 'გამოწერის განახლება' },
  SUBSCRIPTION_PLAN_CHANGED: { en: 'Plan Updated', he: 'עדכון תוכנית מנוי', ka: 'გეგმის შეცვლა' },
  SUBSCRIPTION_PRICE_CHANGED: { en: 'Price Updated', he: 'עדכון תמחור מנוי', ka: 'ფასის შეცვლა' },
  SUBSCRIPTION_CONTRACT_EXTENDED: { en: 'Contract Extended', he: 'הארכת תקופת חוזה', ka: 'კონტრაქტის გაგრძელება' },
  SUBSCRIPTION_GRACE_PERIOD_GRANTED: { en: 'Grace Period Granted', he: 'הענקת תקופת חסד', ka: 'საშეღავათო პერიოდი' },
  SUBSCRIPTION_REACTIVATED: { en: 'Business Reactivated', he: 'הפעלת ארגון מחדש', ka: 'ბიზნესის გააქტიურება' },
  SUBSCRIPTION_PAYMENT_RECORDED: { en: 'Payment Confirmed', he: 'אישור קבלת תשלום', ka: 'გადახდის დადასტურება' },
  SUBSCRIPTION_PAYMENT_MARKED_UNPAID: { en: 'Marked Unpaid', he: 'סימון חוב תשלום', ka: 'გადაუხდელად მონიშვნა' },
  BUSINESS_PERMANENTLY_DELETED: { en: 'Business Permanently Deleted', he: 'מחיקת ארגון לצמיתות', ka: 'ბიზნესის წაშლა' },
  TIMETABLE_UPDATED: { en: 'Timetable Updated', he: 'עדכון מערכת שעות', ka: 'ცხრილი განახლდა' },
  TIMETABLE_CREATED: { en: 'Timetable Created', he: 'יצירת מערכת שעות', ka: 'ცხრილი შეიქმნა' },
  TIMETABLE_COPIED: { en: 'Timetable Copied', he: 'שכפול מערכת שעות', ka: 'ცხრილი დაკოპირდა' },
  STUDENT_CLASS_ASSIGNED: { en: 'Student Assigned to Class', he: 'שיוך תלמיד לכיתה', ka: 'მოსწავლე მიენიჭა კლასს' },
  GEOFENCE_UPDATED: { en: 'Campus GPS Updated', he: 'עדכון גבול GPS בית ספרי', ka: 'GPS ზონა განახლდა' },
  LIVE_LESSON_STARTED: { en: 'Live Lesson Started', he: 'פתיחת שיעור חי', ka: 'გაკვეთილი დაიწყო' },
  ATTENDANCE_VERIFIED: { en: 'Attendance Verified', he: 'עדכון נוכחות כיתה', ka: 'დასწრება შემოწმდა' },
  LIVE_LESSON_STOPPED: { en: 'Live Lesson Ended', he: 'סיום / ביטול שיעור חי', ka: 'გაკვეთილი დასრულდა' },
  TEACHER_SUSPICIOUS_REPORT: { en: 'Suspicious Activity Flagged', he: 'דיווח חריגת מורה', ka: 'საეჭვო შეტყობინება' },
};

export function localizeSchoolGpsEventType(eventType: string, locale: LocaleCode): string {
  if (locale === 'he') {
    const map: Record<string, string> = {
      verified_checkin: 'כניסה מאומתת לקמפוס',
      left_radius_disconnected: 'ניתוק אוטומטי ביציאה מהרדיוס',
      unauthorized_attempt_outside_radius: 'ניסיון מחוץ לתחום המאושר',
      unauthorized_attempt_break: 'ניסיון חסום בהפסקה / שעה חופשית',
      unauthorized_attempt_outside_schedule: 'ניסיון חסום מחוץ לשעות מערכת',
      unauthorized_attempt_teacher_auth: 'חוסם בהיעדר אישור מורה/נוכחות',
      permission_denied: 'הרשאת מיקום נדחתה',
      gps_unavailable: 'אות מיקום אינו זמין',
      suspicious_inconsistency: 'חריגת מיקום חשודה',
      teacher_stopped_lesson: 'המורה עצר/ה את השיעור',
      teacher_suspicious_report: 'דיווח מורה על חריגה',
    };
    return map[eventType] ?? eventType;
  }
  if (locale === 'ka') {
    const map: Record<string, string> = {
      verified_checkin: 'კამპუსში დამოწმებული შესვლა',
      left_radius_disconnected: 'ავტო-გათიშვა რადიუსიდან გასვლისას',
      unauthorized_attempt_outside_radius: 'მცდელობა ზონის გარეთ',
      unauthorized_attempt_break: 'დაბლოკილი მცდელობა დასვენებაზე',
      unauthorized_attempt_outside_schedule: 'მცდელობა ცხრილის გარეთ',
      unauthorized_attempt_teacher_auth: 'მასწავლებლის ავტორიზაცია აკლია',
      permission_denied: 'GPS ნებართვა უარყოფილია',
      gps_unavailable: 'GPS მიუწვდომელია',
      suspicious_inconsistency: 'საეჭვო GPS ნახტომი',
      teacher_stopped_lesson: 'მასწავლებელმა დაასრულა გაკვეთილი',
      teacher_suspicious_report: 'მასწავლებლის შეტყობინება',
    };
    return map[eventType] ?? eventType;
  }
  const map: Record<string, string> = {
    verified_checkin: 'Verified Campus Check-in',
    left_radius_disconnected: 'Auto-Disconnected (Left Radius)',
    unauthorized_attempt_outside_radius: 'Blocked Outside Campus Radius',
    unauthorized_attempt_break: 'Blocked During Break / Free Period',
    unauthorized_attempt_outside_schedule: 'Blocked Outside Timetable Hours',
    unauthorized_attempt_teacher_auth: 'Blocked (Teacher / Attendance)',
    permission_denied: 'GPS Permission Denied',
    gps_unavailable: 'GPS Signal Unavailable',
    suspicious_inconsistency: 'Suspicious Coordinate Jump',
    teacher_stopped_lesson: 'Teacher Stopped Lesson',
    teacher_suspicious_report: 'Teacher Flagged Activity',
  };
  return map[eventType] ?? eventType;
}

export function localizeAuditLog(log: AuditLogRecord, locale: LocaleCode): { action: string; summary: string } {
  const action = AUDIT_ACTION_MAP[log.action]?.[locale] ?? log.action;
  if (locale === 'en') return { action, summary: log.summary };

  let summary = log.summary;

  const seedPoints = /^Awarded \+(\d+) points to (.+) \(Peer tutoring\)$/.exec(summary);
  if (seedPoints) {
    summary =
      locale === 'he'
        ? `הוענקו +${seedPoints[1]} נקודות ל-${seedPoints[2]} (חונכות עמיתים)`
        : `მიენიჭა +${seedPoints[1]} ქულა: ${seedPoints[2]}`;
  } else if (summary.startsWith('Configured Meridian points multiplier to ')) {
    const coins = summary.replace('Configured Meridian points multiplier to ', '').replace(' coins/minute', '');
    summary =
      locale === 'he'
        ? `תעריף הצבירה של מרידיאן הוגדר ל-${coins} מטבעות לדקה`
        : `Meridian-ის კურსი განისაზღვრა: ${coins} მონეტა/წთ`;
  } else {
    const orderMark = /^Marked order ([^ ]+) \((.+)\) as (approved|ready|fulfilled|rejected|cancelled)$/.exec(summary);
    const addedRew = /^Added catalog reward "([^"]+)" \((\d+) coins(?:, stock=(\d+))?\)$/.exec(summary);
    const updatedRew = /^Updated catalog reward "([^"]+)" \((.+)\)$/.exec(summary);
    const replacedRew = /^Replaced reward "([^"]+)" with "([^"]+)" \((\d+) coins, stock=(\d+)\)$/.exec(summary);
    const removedRew = /^Removed catalog reward "([^"]+)"$/.exec(summary);
    const bulkToggleRew = /^Bulk (activated|deactivated) (\d+) catalog rewards$/.exec(summary);
    const bulkDelRew = /^Bulk removed (\d+) catalog rewards$/.exec(summary);

    if (orderMark) {
      const rewardTitle = localizeRewardTitle('', orderMark[2], locale);
      const st = localizeStatus(orderMark[3], locale);
      summary =
        locale === 'he'
          ? `שובר ${orderMark[1]} (${rewardTitle}) עודכן ל-${st}`
          : `ვაუჩერი ${orderMark[1]} (${rewardTitle}) -> ${st}`;
    } else if (addedRew) {
      const rewardTitle = localizeRewardTitle('', addedRew[1], locale);
      summary =
        locale === 'he'
          ? `נוספה הטבה חדשה "${rewardTitle}" (${addedRew[2]} מטבעות${addedRew[3] ? `, מלאי ${addedRew[3]}` : ''})`
          : `დაემატა "${rewardTitle}" (${addedRew[2]} მონეტა${addedRew[3] ? `, მარაგი ${addedRew[3]}` : ''})`;
    } else if (updatedRew) {
      const rewardTitle = localizeRewardTitle('', updatedRew[1], locale);
      summary =
        locale === 'he'
          ? `עודכנה הטבה "${rewardTitle}" (${updatedRew[2].replace('coins', 'מטבעות').replace('stock=', 'מלאי ').replace('price', 'מחיר').replace('stock', 'מלאי').replace('activated', 'הופעל').replace('disabled', 'הושבת')})`
          : `განახლდა "${rewardTitle}" (${updatedRew[2]})`;
    } else if (replacedRew) {
      summary =
        locale === 'he'
          ? `ההטבה "${replacedRew[1]}" הוחלפה בהטבה "${replacedRew[2]}" (${replacedRew[3]} מטבעות, מלאי ${replacedRew[4]})`
          : `"${replacedRew[1]}" შეიცვალა: "${replacedRew[2]}" (${replacedRew[3]} მონეტა)`;
    } else if (removedRew) {
      const rewardTitle = localizeRewardTitle('', removedRew[1], locale);
      summary =
        locale === 'he'
          ? `הוסרה הטבה מהקטלוג: "${rewardTitle}"`
          : `წაიშალა კატალოგიდან: "${rewardTitle}"`;
    } else if (bulkToggleRew) {
      const verb =
        bulkToggleRew[1] === 'activated'
          ? locale === 'he'
            ? 'הופעלו'
            : 'გააქტიურდა'
          : locale === 'he'
          ? 'הושבתו'
          : 'გამოირთო';
      summary =
        locale === 'he'
          ? `${verb} ${bulkToggleRew[2]} הטבות בפעולה מרוכזת`
          : `${verb} ${bulkToggleRew[2]} ჯილდო`;
    } else if (bulkDelRew) {
      summary =
        locale === 'he'
          ? `הוסרו ${bulkDelRew[1]} הטבות בפעולה מרוכזת`
          : `წაიშალა ${bulkDelRew[1]} ჯილდო`;
    } else if (log.action === 'GEOFENCE_UPDATED') {
      const translateParts = (text: string) =>
        locale === 'he'
          ? text
              .replace(/enabled=true/g, 'מצב=פעיל')
              .replace(/enabled=false/g, 'מצב=כבוי')
              .replace(/center=/g, 'מיקום=')
              .replace(/radius=(\d+)m/g, 'רדיוס=$1 מ׳')
              .replace(/campus=/g, 'קמפוס=')
              .replace(/address=/g, 'כתובת=')
          : text
              .replace(/enabled=true/g, 'სტატუსი=ჩართული')
              .replace(/enabled=false/g, 'სტატუსი=გამორთული')
              .replace(/center=/g, 'ცენტრი=')
              .replace(/radius=(\d+)m/g, 'რადიუსი=$1მ')
              .replace(/campus=/g, 'კამპუსი=')
              .replace(/address=/g, 'მისამართი=');
      const diffMatch = /^Updated GPS Settings for (.+) — Previous: \[([^\]]+)\] -> New: \[([^\]]+)\]$/.exec(
        summary
      );
      if (diffMatch) {
        summary =
          locale === 'he'
            ? `עודכנו הגדרות GPS עבור ${diffMatch[1]} — קודם: [${translateParts(diffMatch[2])}] -> חדש: [${translateParts(diffMatch[3])}]`
            : `განახლდა GPS პარამეტრები (${diffMatch[1]}) — წინა: [${translateParts(diffMatch[2])}] -> ახალი: [${translateParts(diffMatch[3])}]`;
      } else {
        summary = translateParts(summary);
      }
    }
  }

  return { action, summary };
}

export function localizeApiError(message: string, locale: LocaleCode): string {
  if (locale === 'en') return message;

  const exactMap: Record<string, { he: string; ka: string }> = {
    'Email and password are required.': {
      he: 'יש להזין כתובת דוא״ל וסיסמה.',
      ka: 'შეიყვანეთ ელფოსტა და პაროლი.',
    },
    'Invalid email or password.': {
      he: 'דוא״ל או סיסמה שגויים.',
      ka: 'არასწორი ელფოსტა ან პაროლი.',
    },
    'This account has been suspended by your administrator.': {
      he: 'חשבון זה הושעה על ידי מנהל הארגון.',
      ka: 'ანგარიში შეჩერებულია ადმინისტრატორის მიერ.',
    },
    'Display name must be at least 2 characters.': {
      he: 'שם התצוגה חייב להכיל לפחות 2 תווים.',
      ka: 'სახელი უნდა შეიცავდეს მინიმუმ 2 სიმბოლოს.',
    },
    'Please enter a valid email address.': {
      he: 'נא להזין כתובת דוא״ל תקינה.',
      ka: 'გთხოვთ შეიყვანოთ ვალიდური ელფოსტა.',
    },
    'Password must be at least 6 characters.': {
      he: 'הסיסמה חייבת להכיל לפחות 6 תווים.',
      ka: 'პაროლი უნდა შეიცავდეს მინიმუმ 6 სიმბოლოს.',
    },
    'New password must be at least 6 characters.': {
      he: 'הסיסמה החדשה חייבת להכיל לפחות 6 תווים.',
      ka: 'ახალი პაროლი უნდა შეიცავდეს მინიმუმ 6 სიმბოლოს.',
    },
    'An account with this email already exists.': {
      he: 'כבר קיים חשבון עם כתובת דוא״ל זו.',
      ka: 'ამ ელფოსტით ანგარიში უკვე არსებობს.',
    },
    'Invalid or expired recovery code.': {
      he: 'קוד השחזור שגוי או שפג תוקפו.',
      ka: 'აღდგენის კოდი არასწორია ან ვადაგასულია.',
    },
    'Account access requires completing your invitation setup first.': {
      he: 'יש להשלים תחילה את הגדרת הסיסמה דרך ההזמנה שנשלחה אליך.',
      ka: 'ანგარიშში შესასვლელად ჯერ დაასრულეთ მოწვევის გააქტიურება.',
    },
    'Invalid or expired invitation token.': {
      he: 'קוד ההזמנה אינו תקין או שפג תוקפו.',
      ka: 'მოწვევის ტოკენი არასწორია ან ვადაგასულია.',
    },
    'Password must be at least 8 characters long and include both letters and numbers.': {
      he: 'הסיסמה חייבת להכיל לפחות 8 תווים ולכלול אותיות ומספרים.',
      ka: 'პაროლი უნდა შეიცავდეს მინიმუმ 8 სიმბოლოს, ასოებსა და ციფრებს.',
    },
    'Too many failed login attempts. Please wait 15 minutes before trying again.': {
      he: 'בוצעו יותר מדי ניסיונות כניסה כושלים. נא להמתין 15 דקות ולנסות שוב.',
      ka: 'ძალიან ბევრი წარუმატებელი მცდელობა. სცადეთ 15 წუთში.',
    },
    'You already have an active or paused focus session.': {
      he: 'כבר יש לך מפגש מיקוד פעיל או מושהה פתוח במערכת.',
      ka: 'თქვენ უკვე გაქვთ აქტიური ან დაპაუზებული ფოკუს სესია.',
    },
    'Reward is not available in your catalog.': {
      he: 'הטבה זו אינה זמינה כעת בקטלוג שלך.',
      ka: 'ჯილდო ამჟამად მიუწვდომელია.',
    },
    'This reward offer has expired.': {
      he: 'תוקף הצעת הטבה זו פג.',
      ka: 'ჯილდოს შეთავაზების ვადა ამოიწურა.',
    },
    'This reward is restricted to a different member group.': {
      he: 'הטבה זו זמינה לקבוצת משתתפים אחרת בארגון.',
      ka: 'ჯილდო განკუთვნილია სხვა ჯგუფისთვის.',
    },
    'This reward is restricted to specific classrooms or cohorts.': {
      he: 'הטבה זו מוגבלת למחלקות או לצוותים ספציפיים בלבד.',
      ka: 'ჯილდო შეზღუდულია კონკრეტული გუნდებისთვის.',
    },
    'This reward is currently out of stock.': {
      he: 'הטבה זו אזלה מהמלאי כרגע.',
      ka: 'ჯილდო ამჟამად მარაგში არ არის.',
    },
    'This redemption request was already processed.': {
      he: 'בקשת המימוש הזו כבר טופלה במערכת.',
      ka: 'ეს გამოსყიდვა უკვე დამუშავებულია.',
    },
    'Please wait a moment before redeeming the same reward again.': {
      he: 'נא להמתין רגע לפני מימוש נוסף של אותה ההטבה.',
      ka: 'გთხოვთ დაიცადოთ რამდენიმე წამი ხელახლა გამოსყიდვამდე.',
    },
    'Reward title is required.': {
      he: 'יש להזין שם להטבה (לפחות 2 תווים).',
      ka: 'ჯილდოს სახელი სავალდებულოა.',
    },
    'Replacement reward title is required.': {
      he: 'יש להזין שם להטבה המחליפה.',
      ka: 'შემცვლელი ჯილდოს სახელი სავალდებულოა.',
    },
    'Reward point price must be at least 1 FocusCoin.': {
      he: 'מחיר ההטבה חייב להיות לפחות נקודת FocusCoins אחת.',
      ka: 'ჯილდოს ფასი უნდა იყოს მინიმუმ 1 FocusCoins.',
    },
    'Stock quantity cannot be negative.': {
      he: 'כמות המלאי אינה יכולה להיות שלילית.',
      ka: 'მარაგი ვერ იქნება უარყოფითი.',
    },
    'Uploaded image is too large. Please use a compressed photo under 2 MB.': {
      he: 'התמונה שהועלתה גדולה מדי. נא לבחור תמונה עד 2 מגה-בייט.',
      ka: 'ატვირთული სურათი ძალიან დიდია (მაქს. 2 MB).',
    },
    'Image must be a valid uploaded PNG/JPEG/WEBP/GIF file, HTTPS URL, or local asset path.': {
      he: 'יש להעלות קובץ תמונה תקין (PNG/JPEG/WEBP) או קישור HTTPS מאובטח.',
      ka: 'აირჩიეთ ვალიდური PNG/JPEG/WEBP ფაილი ან HTTPS ბმული.',
    },
    'Only organization administrators can manage catalog rewards.': {
      he: 'רק מנהלי הארגון מורשים לנהל ולהוסיף הטבות לקטלוג.',
      ka: 'მხოლოდ ორგანიზაციის ადმინისტრატორებს შეუძლიათ კატალოგის მართვა.',
    },
    'Only organization administrators can update catalog rewards.': {
      he: 'רק מנהלי הארגון מורשים לעדכן מחירים ופרטי הטבות בקטלוג.',
      ka: 'მხოლოდ ორგანიზაციის ადმინისტრატორებს შეუძლიათ ჯილდოების განახლება.',
    },
    'Only organization administrators can replace catalog rewards.': {
      he: 'רק מנהלי הארגון מורשים להחליף הטבות בקטלוג.',
      ka: 'მხოლოდ ორგანიზაციის ადმინისტრატორებს შეუძლიათ ჯილდოების შეცვლა.',
    },
    'Select at least one reward.': {
      he: 'יש לבחור לפחות הטבה אחת לביצוע הפעולה.',
      ka: 'აირჩიეთ მინიმუმ ერთი ჯილდო.',
    },
    'A clear written explanation (at least 3 characters) is required when deducting points.': {
      he: 'נדרשת סיבה כתובה (לפחות 3 תווים) בעת הפחתת נקודות.',
      ka: 'ქულების გამოკლებისას სავალდებულოა წერილობითი მიზეზი (მინ. 3 სიმბოლო).',
    },
    'Valid display name and email are required.': {
      he: 'יש להזין שם מלא וכתובת דוא״ל תקינה.',
      ka: 'შეიყვანეთ სწორი სახელი და ელფოსტა.',
    },
    'A user with that email already exists.': {
      he: 'כבר קיים משתמש עם כתובת דוא״ל זו.',
      ka: 'ამ ელფოსტით მომხმარებელი უკვე არსებობს.',
    },
    'Amount must be between 1 and 1000 FocusCoins.': {
      he: 'הכמות חייבת להיות בין 1 ל-1000 מטבעות.',
      ka: 'რაოდენობა უნდა იყოს 1-დან 1000-მდე.',
    },
    'Teachers can only adjust points for students enrolled in their assigned classrooms.': {
      he: 'מנהלי צוות מורשים לעדכן נקודות רק עבור עובדים המשויכים לצוותים שלהם.',
      ka: 'მენეჯერებს შეუძლიათ ქულების მართვა მხოლოდ თავიანთი გუნდის წევრებისთვის.',
    },
    'Teachers can only process redemptions for students in their assigned classrooms.': {
      he: 'מנהלי צוות מורשים לאשר מימושים רק עבור עובדים המשויכים לצוותים שלהם.',
      ka: 'მენეჯერებს შეუძლიათ გამოსყიდვების მართვა მხოლოდ თავიანთი გუნდის წევრებისთვის.',
    },
    'Rewards for this focus session have already been applied.': {
      he: 'התגמול עבור מפגש מיקוד זה כבר זוכה בחשבונך.',
      ka: 'ამ სესიის ჯილდო უკვე დარიცხულია.',
    },
    'This reward is scheduled for a future date.': {
      he: 'הטבה זו מתוזמנת לפרסום במועד עתידי.',
      ka: 'ეს ჯილდო დაგეგმილია მომავალი თარიღისთვის.',
    },
    'Group tasks are disabled in organization settings.': {
      he: 'משימות קבוצתיות מושבתות כרגע בהגדרות הארגון.',
      ka: 'ჯგუფური დავალებები გამორთულია ორგანიზაციის პარამეტრებში.',
    },
    'Completed tasks can only be reopened by staff or administrators.': {
      he: 'משימות שהושלמו ניתנות לפתיחה מחדש רק על ידי צוות או מנהלים.',
      ka: 'დასრულებული დავალების ხელახლა გახსნა შეუძლია მხოლოდ მენეჯერს ან ადმინს.',
    },
    'Only organization administrators or owners can manage catalog rewards.': {
      he: 'רק מנהלי הארגון או בעלי העסק מורשים לנהל הטבות בקטלוג.',
      ka: 'მხოლოდ ორგანიზაციის ადმინისტრატორებს ან მფლობელებს შეუძლიათ კატალოგის მართვა.',
    },
    'Only organization administrators or owners can update catalog rewards.': {
      he: 'רק מנהלי הארגון או בעלי העסק מורשים לעדכן הטבות בקטלוג.',
      ka: 'მხოლოდ ორგანიზაციის ადმინისტრატორებს ან მფლობელებს შეუძლიათ ჯილდოების განახლება.',
    },
    'Only organization administrators or owners can replace catalog rewards.': {
      he: 'רק מנהלי הארגון או בעלי העסק מורשים להחליף הטבות בקטלוג.',
      ka: 'მხოლოდ ორგანიზაციის ადმინისტრატორებს ან მფლობელებს შეუძლიათ ჯილდოების შეცვლა.',
    },
    'Managers and teachers can only adjust points for members in their assigned groups or branches.': {
      he: 'מנהלים מורשים לעדכן נקודות רק למשתתפים בסניף או בקבוצות המוקצות להם.',
      ka: 'მენეჯერებს შეუძლიათ ქულების მართვა მხოლოდ თავიანთ ჯგუფებსა და ფილიალებში.',
    },
    'Scoped leaders can only process redemptions for members in their assigned groups or branches.': {
      he: 'מובילי קבוצות מורשים לטפל במימושים רק של משתתפים בקבוצות או בסניפים שלהם.',
      ka: 'ჯგუფის ხელმძღვანელებს შეუძლიათ გამოსყიდვების მართვა მხოლოდ თავიანთ ჯგუფებში.',
    },
    'You cannot query analytics for a branch, team, or classroom outside your scope.': {
      he: 'אין לך הרשאה לצפות באנליטיקה של סניף, מחלקה או צוות מחוץ להיקף שלך.',
      ka: 'თქვენ არ გაქვთ სხვა ფილიალის ან გუნდის ანალიტიკის ნახვის უფლება.',
    },
    'Only the Main Company Owner can access or manage business subscriptions.': {
      he: 'רק בעל החברה הראשית מורשה לצפות או לנהל מנויים של ארגונים ועסקים.',
      ka: 'მხოლოდ კომპანიის მთავარ მფლობელს შეუძლია გამოწერების მართვა.',
    },
    'Subscription billing and access controls can only be modified by the Main Company Owner.': {
      he: 'הגדרות מנוי, חיוב וחסימת גישה ניתנות לשינוי רק על ידי בעל החברה הראשית.',
      ka: 'გამოწერისა და ბილინგის შეცვლა შეუძლია მხოლოდ მთავარ მფლობელს.',
    },
    'This organization subscription has been suspended. Please contact the platform owner.': {
      he: 'מנוי ארגון זה הושעה כעת. יש לפנות לבעל הפלטפורמה לצורך חידוש והפעלה מחדש.',
      ka: 'ორგანიზაციის გამოწერა შეჩერებულია. დაუკავშირდით პლატფორმის მფლობელს.',
    },
    'This organization subscription has been cancelled.': {
      he: 'מנוי ארגון זה בוטל. הנתונים נשמרו וניתנים לשחזור בעת חידוש המנוי.',
      ka: 'ორგანიზაციის გამოწერა გაუქმებულია.',
    },
    'This organization subscription has expired. Renew the contract to restore access.': {
      he: 'תוקף המנוי של ארגון זה פג. יש לחדש את החוזה כדי להחזיר את הגישה לכל המשתמשים.',
      ka: 'ორგანიზაციის გამოწერის ვადა ამოიწურა. განაახლეთ კონტრაქტი წვდომის აღსადგენად.',
    },
    'Organization access is paused pending subscription payment confirmation.': {
      he: 'הגישה לארגון זה חסומה זמנית עד לאישור הסדרת התשלום במנוי.',
      ka: 'ორგანიზაციის წვდომა შეჩერებულია გადახდის დადასტურებამდე.',
    },
    'Access for this organization is currently blocked by the platform owner.': {
      he: 'הגישה לסביבת ארגון זה נחסמה על ידי בעל הפלטפורמה.',
      ka: 'ორგანიზაციის წვდომა დაბლოკილია პლატფორმის მფლობელის მიერ.',
    },
    'A clear written explanation (at least 3 characters) is required for this subscription action.': {
      he: 'יש להזין נימוק כתוב (לפחות 3 תווים) לפני ביצוע פעולת מנוי זו.',
      ka: 'ამ მოქმედებისთვის სავალდებულოა წერილობითი მიზეზი (მინ. 3 სიმბოლო).',
    },
    'A detailed written reason (at least 5 characters) is required before permanently deleting a business.': {
      he: 'נדרש נימוק מפורט בכתב (לפחות 5 תווים) לפני מחיקה לצמיתות של ארגון.',
      ka: 'სამუდამო წაშლისთვის სავალდებულოა დეტალური მიზეზი (მინ. 5 სიმბოლო).',
    },
    'Typed confirmation business name must exactly match to permanently delete this organization.': {
      he: 'שם הארגון שהוקלד לאישור אינו תואם לשם הארגון המלא.',
      ka: 'დასადასტურებლად შეყვანილი ბიზნესის სახელი არ ემთხვევა.',
    },
    'Business or school name must be at least 2 characters.': {
      he: 'שם החברה חייב להכיל לפחות 2 תווים.',
      ka: 'კომპანიის სახელი უნდა შეიცავდეს მინიმუმ 2 სიმბოლოს.',
    },
    'Administrator display name must be at least 2 characters.': {
      he: 'שם המנהל חייב להכיל לפחות 2 תווים.',
      ka: 'ადმინისტრატორის სახელი უნდა შეიცავდეს მინიმუმ 2 სიმბოლოს.',
    },
    'Please enter a valid administrator email address.': {
      he: 'נא להזין כתובת דוא״ל תקינה עבור מנהל הארגון.',
      ka: 'შეიყვანეთ ადმინისტრატორის ვალიდური ელფოსტა.',
    },
    'An account with this administrator email already exists.': {
      he: 'כבר קיים חשבון משתמש עם כתובת דוא״ל זו.',
      ka: 'ამ ელფოსტით ანგარიში უკვე არსებობს.',
    },
    'Valid contract start and end dates are required.': {
      he: 'יש לבחור תאריכי התחלה וסיום תקינים לחוזה.',
      ka: 'მიუთითეთ კონტრაქტის სწორი თარიღები.',
    },
    'Contract end date must be after start date.': {
      he: 'תאריך סיום החוזה חייב להיות מאוחר מתאריך ההתחלה.',
      ka: 'კონტრაქტის დასრულების თარიღი უნდა იყოს დაწყების თარიღის შემდეგ.',
    },
    'A valid future cancellation date is required.': {
      he: 'יש לבחור תאריך תקין לתזמון הביטול.',
      ka: 'მიუთითეთ გაუქმების სწორი თარიღი.',
    },
    'Only school administrators can edit or configure class timetables.': {
      he: 'רק מנהלי בית ספר מורשים לערוך או להגדיר מערכות שעות כיתתיות.',
      ka: 'მხოლოდ სკოლის ადმინისტრატორებს შეუძლიათ ცხრილების შეცვლა.',
    },
    'Only school administrators can copy class timetables.': {
      he: 'רק מנהלי בית ספר מורשים לשכפל מערכות שעות.',
      ka: 'მხოლოდ სკოლის ადმინისტრატორებს შეუძლიათ ცხრილის კოპირება.',
    },
    'Students cannot alter class or timetable assignments.': {
      he: 'תלמידים אינם מורשים לשנות שיוך כיתה או מערכת שעות.',
      ka: 'მოსწავლეებს არ შეუძლიათ კლასის ან ცხრილის შეცვლა.',
    },
    'Only school administrators can modify campus GPS boundaries.': {
      he: 'רק מנהלי בית ספר מורשים לשנות את הגדרות הגבול הגאוגרפי.',
      ka: 'მხოლოდ სკოლის ადმინისტრატორს შეუძლია GPS საზღვრის შეცვლა.',
    },
    'Points can only be earned during an active scheduled class lesson.': {
      he: 'ניתן לצבור נקודות רק במהלך שיעור לימוד פעיל המופיע במערכת השעות הכיתתית.',
      ka: 'ქულების დაგროვება შესაძლებელია მხოლოდ ცხრილით გათვალისწინებულ გაკვეთილზე.',
    },
    'Point earning is blocked during breaks and free periods.': {
      he: 'צבירת נקודות חסומה בזמן הפסקות ושעות חופשיות במערכת השעות.',
      ka: 'დასვენებასა და თავისუფალ საათებში ქულების დაგროვება დაბლოკილია.',
    },
    'Waiting for your teacher to start and authorize the live lesson.': {
      he: 'ממתין לפתיחה ולאישור של השיעור הפעיל על ידי המורה.',
      ka: 'ელოდება მასწავლებლის მიერ გაკვეთილის დაწყებასა და დაშვებას.',
    },
    'Your teacher must verify your lesson attendance as present before earning points.': {
      he: 'המורה נדרש/ת לאמת את נוכחותך כנוכח/ת בשיעור לפני שניתן לצבור נקודות.',
      ka: 'ქულების მისაღებად მასწავლებელმა უნდა დაადასტუროს თქვენი დასწრება.',
    },
    'Location verification consent notice must be confirmed before starting a verified school session.': {
      he: 'יש לאשר את הודעת הפרטיות וההסכמה לבדיקת מיקום לפני פתיחת מפגש לימוד מאומת.',
      ka: 'დაწყებამდე დაადასტურეთ GPS მდებარეობის შეტყობინება.',
    },
    'Location permission is required to verify you are inside school boundaries.': {
      he: 'נדרשת הרשאת מיקום כדי לוודא נוכחות פיזית בתוך תחום בית הספר.',
      ka: 'სკოლის საზღვრებში ყოფნის დასადასტურებლად საჭიროა მდებარეობის ნებართვა.',
    },
    'Location permission is required to start a verified school session.': {
      he: 'יש לאשר גישה למיקום במכשיר כדי להתחיל מפגש לימוד מאומת.',
      ka: 'დაწყებამდე საჭიროა GPS ნებართვა.',
    },
    'GPS signal is unavailable. Please enable device location services.': {
      he: 'אות ה-GPS אינו זמין כרגע. יש להפעיל שירותי מיקום במכשיר ולנסות שנית.',
      ka: 'GPS სიგნალი მიუწვდომელია. ჩართეთ მდებარეობის სერვისი.',
    },
    'GPS signal is unavailable. Please enable location services.': {
      he: 'אות ה-GPS אינו זמין כרגע. יש להפעיל שירותי מיקום במכשיר ולנסות שנית.',
      ka: 'GPS სიგნალი მიუწვდომელია. ჩართეთ მდებარეობის სერვისი.',
    },
    'Location reading rejected due to suspicious coordinate jump.': {
      he: 'דיווח המיקום נדחה עקב קפיצה חריגה במרחק בין קריאות עוקבות.',
      ka: 'მდებარეობა უარყოფილია საეჭვო ნახტომის გამო.',
    },
    'Location update flagged as inconsistent. Please wait a moment and verify again.': {
      he: 'עדכון המיקום סומן כחריג. יש להמתין רגע ולבצע אימות מיקום מחדש.',
      ka: 'მდებარეობის განახლება საეჭვოდ ჩაითვალა. სცადეთ ხელახლა.',
    },
    'Please verify your GPS location inside the school boundary before starting.': {
      he: 'יש לבצע אימות מיקום בתוך גבול בית הספר לפני התחלת מפגש המיקוד.',
      ka: 'დაწყებამდე გაიარეთ GPS შემოწმება კამპუსში.',
    },
    'You must be physically inside the school boundary to earn points.': {
      he: 'יש להיות נוכחים פיזית בתוך הגבול הגאוגרפי המאושר של בית הספר כדי לצבור נקודות.',
      ka: 'ქულების მისაღებად უნდა იმყოფებოდეთ სკოლის ტერიტორიაზე.',
    },
    'Your GPS verification expired. Please re-verify inside the school boundary.': {
      he: 'תוקף אימות המיקום פג. יש לאמת מיקום מחדש בתוך שטח בית הספר.',
      ka: 'GPS შემოწმების ვადა ამოიწურა. გაიარეთ ხელახლა.',
    },
    'Fresh school GPS verification and active authorized lesson are required to resume.': {
      he: 'נדרש אימות מיקום עדכני בבית הספר ושיעור מאושר פעיל כדי לחדש את מפגש המיקוד.',
      ka: 'გასაგრძელებლად საჭიროა კამპუსის GPS და აქტიური გაკვეთილი.',
    },
    'This study session was disconnected because you moved outside the approved school area or lost authorization. Start a new verified session inside campus.': {
      he: 'מפגש הלימוד נותק כי יצאת מהתחום המאושר של בית הספר או שאישור השיעור הופסק. יש לפתוח מפגש מאומת חדש בתוך הקמפוס.',
      ka: 'სესია გაითიშა სკოლის ზონიდან გასვლის გამო. დაიწყეთ ახალი სესია კამპუსიდან.',
    },
    'Timetable period slot validation failed: ensure startTime < endTime in HH:MM format.': {
      he: 'טווח השעות במערכת אינו תקין: יש לוודא ששעת ההתחלה מוקדמת משעת הסיום בפורמט HH:MM.',
      ka: 'გაკვეთილის დროის ფორმატი არასწორია (HH:MM).',
    },
    'Override date must use YYYY-MM-DD format.': {
      he: 'תאריך השינוי הזמני חייב להיות בפורמט YYYY-MM-DD.',
      ka: 'თარიღი უნდა იყოს YYYY-MM-DD ფორმატში.',
    },
    'Latitude must be between -90 and 90.': {
      he: 'קו רוחב חייב להיות בין ‎-90 ל-90.',
      ka: 'განედი უნდა იყოს -90-დან 90-მდე.',
    },
    'Longitude must be between -180 and 180.': {
      he: 'קו אורך חייב להיות בין ‎-180 ל-180.',
      ka: 'გრძედი უნდა იყოს -180-დან 180-მდე.',
    },
    'Geofence radius must be between 15 and 5,000 meters.': {
      he: 'רדיוס הגבול הגאוגרפי חייב להיות בין 15 ל-5,000 מטרים.',
      ka: 'რადიუსი უნდა იყოს 15-დან 5,000 მეტრამდე.',
    },
    'Please provide details about the suspicious activity.': {
      he: 'יש לפרט את מהות הפעילות החשודה לפני שליחת הדיווח.',
      ka: 'გთხოვთ მიუთითოთ საეჭვო აქტივობის დეტალები.',
    },
    'Class name is required when creating a new class.': {
      he: 'יש להזין שם לכיתה בעת יצירת כיתה חדשה.',
      ka: 'ახალი კლასის შექმნისას სახელი სავალდებულოა.',
    },
    'Select a destination class or enter a valid new class name.': {
      he: 'יש לבחור כיתת יעד או להזין שם לכיתה חדשה.',
      ka: 'აირჩიეთ სამიზნე კლასი ან შეიყვანეთ სახელი.',
    },
    'Super Admin access required.': {
      he: 'נדרשת גישת מנהל-על (Super Admin).',
      ka: 'საჭიროა სუპერ ადმინის წვდომა.',
    },
    'Incorrect administrator password.': {
      he: 'סיסמת המנהל שגויה.',
      ka: 'ადმინისტრატორის პაროლი არასწორია.',
    },
    'Step-up password verification failed.': {
      he: 'אימות הסיסמה הנוסף נכשל.',
      ka: 'დამატებითი პაროლის დადასტურება ვერ მოხერხდა.',
    },
    'Additional administrator password verification is required for this sensitive platform operation.': {
      he: 'נדרש אימות סיסמה נוסף של מנהל-על לפני ביצוע פעולה רגישה זו.',
      ka: 'ამ მგრძნობიარე მოქმედებისთვის საჭიროა ადმინისტრატორის პაროლით დამატებითი დადასტურება.',
    },
    'Platform Control Center is restricted to authorized Super Administrators.': {
      he: 'מרכז הבקרה הגלובלי מוגבל למנהלי-על מורשים בלבד.',
      ka: 'პლატფორმის მართვის ცენტრი ხელმისაწვდომია მხოლოდ სუპერ ადმინებისთვის.',
    },
    'Only the original Root Super Admin can create secondary Super Admin accounts.': {
      he: 'רק מנהל-העל הראשי (Root Super Admin) רשאי ליצור חשבונות מנהל-על משניים.',
      ka: 'მხოლოდ მთავარ სუპერ ადმინს შეუძლია მეორადი სუპერ ადმინების შექმნა.',
    },
    'Only the original Root Super Admin can provision Super Admins.': {
      he: 'רק מנהל-העל הראשי רשאי להקצות חשבונות מנהל-על.',
      ka: 'მხოლოდ მთავარ სუპერ ადმინს შეუძლია სუპერ ადმინების შექმნა.',
    },
    'Additional Super Admin creation is disabled in Platform Settings.': {
      he: 'יצירת מנהלי-על נוספים מושבתת בהגדרות הפלטפורמה.',
      ka: 'დამატებითი სუპერ ადმინების შექმნა გამორთულია პლატფორმის პარამეტრებში.',
    },
    'The original Root Super Admin account is permanently protected and cannot be suspended, revoked, or demoted.': {
      he: 'חשבון מנהל-העל הראשי (Root) מוגן לצמיתות ואינו ניתן להשעיה, ביטול או הורדה בדרגה.',
      ka: 'მთავარი სუპერ ადმინის ანგარიში მუდმივად დაცულია შეჩერებისა და გაუქმებისგან.',
    },
    'Only the original Root Super Admin can suspend, reactivate, or revoke secondary Super Admins.': {
      he: 'רק מנהל-העל הראשי רשאי להשעות, להפעיל מחדש או לבטל מנהלי-על משניים.',
      ka: 'მხოლოდ მთავარ სუპერ ადმინს შეუძლია მეორადი სუპერ ადმინების მართვა.',
    },
    'Root Super Admin cannot be modified.': {
      he: 'חשבון מנהל-העל הראשי מוגן ואינו ניתן לשינוי.',
      ka: 'მთავარი სუპერ ადმინის შეცვლა აკრძალულია.',
    },
    'Cannot revoke Super Admin privileges from this endpoint.': {
      he: 'לא ניתן לבטל הרשאות מנהל-על דרך נקודה זו.',
      ka: 'სუპერ ადმინის უფლებების გაუქმება აქედან შეუძლებელია.',
    },
    'Only Super Admins can revoke organization administrator privileges.': {
      he: 'רק מנהלי-על מורשים לבטל הרשאות מנהל בארגון.',
      ka: 'მხოლოდ სუპერ ადმინებს შეუძლიათ ორგანიზაციის ადმინის უფლებების გაუქმება.',
    },
    'Only the original Root Super Admin can update global platform settings.': {
      he: 'רק מנהל-העל הראשי רשאי לעדכן הגדרות פלטפורמה גלובליות.',
      ka: 'მხოლოდ მთავარ სუპერ ადმინს შეუძლია პლატფორმის გლობალური პარამეტრების შეცვლა.',
    },
    'Platform Super Admin privileges required to configure subscription plans.': {
      he: 'נדרשות הרשאות מנהל-על לניהול תוכניות המנוי של הפלטפורמה.',
      ka: 'სააბონენტო გეგმების სამართავად საჭიროა სუპერ ადმინის უფლება.',
    },
    'Only the Root Super Admin can modify or assign Super Admin accounts.': {
      he: 'רק מנהל-העל הראשי רשאי לשנות או לשייך חשבונות מנהל-על.',
      ka: 'მხოლოდ მთავარ სუპერ ადმინს შეუძლია სუპერ ადმინის ანგარიშების შეცვლა.',
    },
    'Cross-organization invitation revocation denied.': {
      he: 'גישה נדחתה: לא ניתן לבטל הזמנות של ארגון אחר.',
      ka: 'სხვა ორგანიზაციის მოწვევის გაუქმება აკრძალულია.',
    },
    'Cross-organization user actions denied.': {
      he: 'גישה נדחתה: לא ניתן לבצע פעולות על משתמש מארגון אחר.',
      ka: 'სხვა ორგანიზაციის მომხმარებელზე მოქმედება აკრძალულია.',
    },
    'Cross-organization user edits denied.': {
      he: 'גישה נדחתה: לא ניתן לערוך משתמש מארגון אחר.',
      ka: 'სხვა ორგანიზაციის მომხმარებლის რედაქტირება აკრძალულია.',
    },
    'Cross-organization user deletion denied.': {
      he: 'גישה נדחתה: לא ניתן למחוק משתמש מארגון אחר.',
      ka: 'სხვა ორგანიზაციის მომხმარებლის წაშლა აკრძალულია.',
    },
    'Cross-organization team edit denied.': {
      he: 'גישה נדחתה: לא ניתן לערוך צוות של ארגון אחר.',
      ka: 'სხვა ორგანიზაციის გუნდის რედაქტირება აკრძალულია.',
    },
    'Cross-organization deletion denied.': {
      he: 'גישה נדחתה: לא ניתן למחוק פריט מארגון אחר.',
      ka: 'სხვა ორგანიზაციის ობიექტის წაშლა აკრძალულია.',
    },
    'Cross-organization mutation denied.': {
      he: 'גישה נדחתה: פעולה חוצת-ארגונים נחסמה.',
      ka: 'ორგანიზაციათაშორისი ცვლილება აკრძალულია.',
    },
    'Cross-organization task mutation denied.': {
      he: 'גישה נדחתה: לא ניתן לשנות משימה של ארגון אחר.',
      ka: 'სხვა ორგანიზაციის დავალების შეცვლა აკრძალულია.',
    },
    'This invitation has been revoked by an administrator.': {
      he: 'הזמנה זו בוטלה על ידי מנהל הארגון ואינה תקפה עוד.',
      ka: 'ეს მოწვევა გაუქმებულია ადმინისტრატორის მიერ.',
    },
    'This invitation link has been revoked by an administrator.': {
      he: 'קישור הזמנה זה בוטל על ידי מנהל הארגון ואינו תקף עוד.',
      ka: 'მოწვევის ეს ბმული გაუქმებულია ადმინისტრატორის მიერ.',
    },
    'User and invitation management permission is required.': {
      he: 'נדרשת הרשאה מתאימה לניהול משתמשים והזמנות.',
      ka: 'საჭიროა მომხმარებლებისა და მოწვევების მართვის უფლება.',
    },
    'Task management permission is required to review tasks.': {
      he: 'נדרשת הרשאת ניהול משימות כדי לאשר או להחזיר משימות.',
      ka: 'დავალებების განსახილველად საჭიროა შესაბამისი უფლება.',
    },
    'Organization seat limit reached. Upgrade your subscription or revoke an existing seat before inviting new members.': {
      he: 'מכסת המושבים בארגון מלאה. יש לשדרג את המנוי או לפנות מושב קיים לפני הזמנת משתמשים חדשים.',
      ka: 'ორგანიზაციის ადგილების ლიმიტი ამოწურულია. განაახლეთ გეგმა ან გაათავისუფლეთ ადგილი.',
    },
    'This custom workspace subdomain is already assigned to another organization.': {
      he: 'שם התת-דומיין המותאם כבר משויך לארגון אחר.',
      ka: 'ეს ქვედომენი უკვე დაკავებულია სხვა ორგანიზაციის მიერ.',
    },
    'Focus coin earning is currently restricted to your organization work schedule hours.': {
      he: 'צבירת FocusCoins מופעלת כעת רק בשעות העבודה המוגדרות של הארגון.',
      ka: 'FocusCoins-ის დაგროვება ამჟამად შეზღუდულია ორგანიზაციის სამუშაო საათებით.',
    },
    'Billing and subscription changes are restricted to the Business Owner.': {
      he: 'ניהול חיוב ומנוי ארגוני מוגבל לבעל העסק (Business Owner) בלבד.',
      ka: 'ბილინგისა და გამოწერის მართვა მხოლოდ ბიზნესის მფლობელისთვისაა დაშვებული.',
    },
    'Company name must be at least 2 characters.': {
      he: 'שם החברה חייב להכיל לפחות 2 תווים.',
      ka: 'კომპანიის სახელი უნდა შეიცავდეს მინიმუმ 2 სიმბოლოს.',
    },
    'Owner full name must be at least 2 characters.': {
      he: 'שם בעל העסק חייב להכיל לפחות 2 תווים.',
      ka: 'მფლობელის სახელი უნდა შეიცავდეს მინიმუმ 2 სიმბოლოს.',
    },
    'Please enter a valid work email address.': {
      he: 'יש להזין כתובת דוא״ל ארגונית תקינה.',
      ka: 'შეიყვანეთ ვალიდური სამუშაო ელფოსტა.',
    },
    'Free trial onboarding is currently paused by platform governance.': {
      he: 'פתיחת תקופות ניסיון חינם מושהית כעת על ידי מדיניות הפלטפורמה.',
      ka: 'უფასო საცდელი რეგისტრაცია დროებით შეჩერებულია პლატფორმის პოლიტიკით.',
    },
    'A free trial workspace already exists for this company name.': {
      he: 'כבר קיימת סביבת ניסיון חינם עבור שם חברה זה.',
      ka: 'ამ კომპანიის სახელით საცდელი სივრცე უკვე არსებობს.',
    },
    'Billing checkout confirmation is required to activate a paid business subscription.': {
      he: 'יש לאשר את פרטי החיוב כדי להפעיל מנוי עסקי בתשלום.',
      ka: 'ფასიანი ბიზნეს გამოწერის გასააქტიურებლად საჭიროა გადახდის დადასტურება.',
    },
    'A valid business invitation code or link is required.': {
      he: 'נדרש קוד הזמנת עסק או קישור תקף.',
      ka: 'საჭიროა ბიზნეს მოწვევის ვალიდური კოდი ან ბმული.',
    },
    'Business onboarding invitation not found.': {
      he: 'הזמנת ההצטרפות לעסק לא נמצאה.',
      ka: 'ბიზნეს მოწვევა ვერ მოიძებნა.',
    },
    'This business onboarding invitation has been revoked.': {
      he: 'הזמנת הצטרפות זו לעסק בוטלה ואינה פעילה עוד.',
      ka: 'ეს ბიზნეს მოწვევა გაუქმებულია.',
    },
    'This business onboarding invitation has expired.': {
      he: 'תוקפה של הזמנת הצטרפות זו לעסק פג.',
      ka: 'ბიზნეს მოწვევის ვადა ამოიწურა.',
    },
    'This business onboarding invitation has reached its maximum usage limit.': {
      he: 'הזמנת הצטרפות זו לעסק הגיעה למכסת השימושים המקסימלית שלה.',
      ka: 'ამ ბიზნეს მოწვევის გამოყენების ლიმიტი ამოიწურა.',
    },
    'Please enter a valid organization invitation code.': {
      he: 'נא להזין קוד הזמנה ארגוני תקין.',
      ka: 'შეიყვანეთ ორგანიზაციის მოწვევის ვალიდური კოდი.',
    },
    'Invitation code not found.': {
      he: 'קוד ההזמנה לא נמצא במערכת.',
      ka: 'მოწვევის კოდი ვერ მოიძებნა.',
    },
    'This organization invitation code has been revoked.': {
      he: 'קוד הזמנה ארגוני זה בוטל על ידי מנהל הארגון.',
      ka: 'ეს ორგანიზაციული კოდი გაუქმებულია.',
    },
    'This organization invitation code has expired.': {
      he: 'תוקפו של קוד ההזמנה הארגוני פג.',
      ka: 'ორგანიზაციული კოდის ვადა ამოიწურა.',
    },
    'This organization invitation code has reached its usage limit.': {
      he: 'קוד ההזמנה הארגוני הגיע למגבלת השימושים שלו.',
      ka: 'ორგანიზაციული კოდის ლიმიტი ამოიწურა.',
    },
    'Organization onboarding is unavailable while the company subscription is inactive.': {
      he: 'לא ניתן להצטרף לארגון כאשר מנוי החברה אינו פעיל.',
      ka: 'კომპანიაში გაწევრიანება მიუწვდომელია, სანამ გამოწერა არააქტიურია.',
    },
    'Only Business Owners or Platform Super Admins can promote members to Company Admin.': {
      he: 'רק בעלי עסקים או מנהלי-על בפלטפורמה יכולים לקדם עובד לתפקיד מנהל חברה.',
      ka: 'მხოლოდ ბიზნესის მფლობელს ან სუპერ ადმინს შეუძლია კომპანიის ადმინზე დაწინაურება.',
    },
    'Promotions to Company Admin are currently disabled by platform governance policy.': {
      he: 'קידום לתפקיד מנהל חברה (Admin) מושבת כעת לפי מדיניות הפלטפורמה.',
      ka: 'კომპანიის ადმინზე დაწინაურება დროებით გამორთულია პლატფორმის პოლიტიკით.',
    },
    'Users cannot promote or demote their own account.': {
      he: 'משתמשים אינם יכולים לשנות או לקדם את התפקיד של עצמם.',
      ka: 'მომხმარებელს არ შეუძლია საკუთარი როლის შეცვლა.',
    },
    'You cannot modify your own permission matrix.': {
      he: 'לא ניתן לערוך את מטריצת ההרשאות של חשבונך האישי.',
      ka: 'საკუთარი უფლებების შეცვლა დაუშვებელია.',
    },
    'Delegated managers cannot promote members outside their assigned teams.': {
      he: 'מנהלים מואצלים אינם יכולים לקדם חברים מחוץ לצוותים המשויכים להם.',
      ka: 'დელეგირებულ მენეჯერს არ შეუძლია თავისი გუნდის გარეთ წევრის დაწინაურება.',
    },
    'Delegated managers can only customize permissions for employees in their assigned teams.': {
      he: 'מנהלים מואצלים יכולים להתאים הרשאות רק עבור עובדים בצוותים שלהם.',
      ka: 'დელეგირებულ მენეჯერს შეუძლია უფლებების შეცვლა მხოლოდ თავისი გუნდის თანამშრომლებისთვის.',
    },
    'Managers can only create access codes for their own assigned teams.': {
      he: 'מנהלים יכולים ליצור קודי הצטרפות אך ורק לצוותים המשויכים אליהם.',
      ka: 'მენეჯერებს შეუძლიათ კოდების შექმნა მხოლოდ საკუთარი გუნდებისთვის.',
    },
    'This employer-funded or HR benefit requires explicit Business Owner approval before employees can claim it.': {
      he: 'הטבה זו (במימון מעסיק או משאבי אנוש) דורשת אישור מפורש של בעל העסק לפני שעובדים יוכלו לממש אותה.',
      ka: 'ეს დამსაქმებლის ან HR ბენეფიტი საჭიროებს ბიზნესის მფლობელის დადასტურებას მოთხოვნამდე.',
    },
    'This benefit is restricted to specific eligible employees.': {
      he: 'הטבה זו מוגבלת לעובדים זכאים ספציפיים בארגון.',
      ka: 'ეს ბენეფიტი ხელმისაწვდომია მხოლოდ კონკრეტული უფლებამოსილი თანამშრომლებისთვის.',
    },
    'Only the Business Owner can approve or revoke financial and employment-related benefits.': {
      he: 'רק בעל העסק (Business Owner) רשאי לאשר או לבטל הטבות כספיות והטבות תעסוקה.',
      ka: 'მხოლოდ ბიზნესის მფლობელს შეუძლია ფინანსური და დასაქმების ბენეფიტების დამტკიცება.',
    },
    'Your session has expired. Please sign in again.': {
      he: 'תוקף החיבור שלך פג. יש להתחבר מחדש כדי להמשיך.',
      ka: 'თქვენი სესიის ვადა ამოიწურა. გთხოვთ შეხვიდეთ ხელახლა.',
    },
  };

  if (exactMap[message]) {
    return exactMap[message][locale];
  }

  const outsideMatch = /^You are outside the school approved GPS area \((\d+)m away, limit (\d+)m\)\.$/.exec(
    message
  );
  if (outsideMatch) {
    return locale === 'he'
      ? `אתם נמצאים מחוץ לתחום ה-GPS המאושר של בית הספר (מרחק ${outsideMatch[1]} מ׳, מגבלה ${outsideMatch[2]} מ׳).`
      : `თქვენ სკოლის დაშვებული GPS ზონის გარეთ ხართ (${outsideMatch[1]}მ, ლიმიტი ${outsideMatch[2]}მ).`;
  }

  const coinsMatch = /^You need (\d+) FocusCoins \(balance: (\d+)\)\.$/.exec(message);
  if (coinsMatch) {
    return locale === 'he'
      ? `נדרשים ${coinsMatch[1]} מטבעות למימוש (יתרה נוכחית: ${coinsMatch[2]}).`
      : `საჭიროა ${coinsMatch[1]} FocusCoins (ბალანსი: ${coinsMatch[2]}).`;
  }

  const limitMatch = /^Per-member redemption limit \((\d+)\) reached for this reward\.$/.exec(message);
  if (limitMatch) {
    return locale === 'he'
      ? `הגעת למגבלת המימושים (${limitMatch[1]}) למשתמש עבור הטבה זו.`
      : `ამ ჯილდოზე მიღწეულია წევრის ლიმიტი (${limitMatch[1]}).`;
  }

  return message;
}
