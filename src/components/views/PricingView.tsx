import { useState } from 'react';
import { Building2, Check, CheckCircle2, Users } from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useI18n } from '../../i18n/I18nContext';
import type { SubscriptionPlanTier } from '../../server/types';

export function PricingView() {
  const { t, locale } = useI18n();
  const isHe = locale === 'he';
  const isKa = locale === 'ka';
  const { formatMoney, openAuthModal, publicBootstrap, effectivePlanCatalog } = useFocusApp();

  const [selectedTier, setSelectedTier] = useState<SubscriptionPlanTier>('growth');
  const [billing, setBilling] = useState<'monthly' | 'annual'>('annual');
  const [seatCount, setSeatCount] = useState(100);
  const [quoteSubmitted, setQuoteSubmitted] = useState(false);

  const selectedPlan =
    effectivePlanCatalog.find((p) => p.tier === selectedTier) ?? effectivePlanCatalog[1];

  const maxSeatsForTier = selectedPlan.allowsAdditionalSeats ? 2000 : selectedPlan.includedSeats;
  const effectiveSeats = Math.max(1, Math.min(seatCount, maxSeatsForTier));
  const extraSeats = selectedPlan.allowsAdditionalSeats
    ? Math.max(0, effectiveSeats - selectedPlan.includedSeats)
    : 0;
  const discount = billing === 'annual' ? 0.9 : 1;
  const baseAnnualUsd = selectedPlan.annualPriceUsd;
  const monthlyWithExtra =
    selectedPlan.monthlyPriceUsd + extraSeats * selectedPlan.extraSeatUsd;
  const displayPriceUsd =
    billing === 'annual'
      ? Math.round(
          extraSeats === 0
            ? baseAnnualUsd
            : monthlyWithExtra * 12 * 0.9
        )
      : Math.round(monthlyWithExtra);
  const monthlyEquivalentDisp =
    billing === 'annual'
      ? Math.round(displayPriceUsd / 12)
      : displayPriceUsd;
  const extraSeatCostAfterDiscount = Number((selectedPlan.extraSeatUsd * discount).toFixed(2));

  const comparisonRows = isHe
    ? [
        {
          feature: 'מושבי עובדים כלולים בבסיס',
          starter: 'עד 25 מושבים (קבוע)',
          growth: 'עד 100 מושבים (קבוע)',
          enterprise: '350 מושבים כלולים (+$4 למושב נוסף)',
        },
        {
          feature: 'צוותים, מחלקות והיררכיה',
          starter: 'עד 5 צוותים',
          growth: 'צוותים ומחלקות ללא הגבלה',
          enterprise: 'היררכיה רב-סניפית + מחלקות ללא הגבלה',
        },
        {
          feature: 'טיימר מיקוד, רצפים ו-FocusCoins',
          starter: 'כלול',
          growth: 'כלול',
          enterprise: 'כלול',
        },
        {
          feature: 'ניהול משימות, יעדים ולוח מובילים',
          starter: 'כלול',
          growth: 'כלול',
          enterprise: 'כלול',
        },
        {
          feature: 'קטלוג הטבות ארגוניות',
          starter: 'קטלוג תקני של המערכת',
          growth: 'קטלוג מותאם אישית לארגון',
          enterprise: 'קטלוג מותאם + תורי אישורים והוצאה',
        },
        {
          feature: 'תקציבי FocusCoins ומגבלות',
          starter: '—',
          growth: 'תקציב חודשי ומגבלת עובד',
          enterprise: 'תקציבים רב-מחלקתיים + תור אישורים',
        },
        {
          feature: 'מרכז אנליטיקה וייצוא CSV/JSON',
          starter: 'דוח בסיסי בלבד',
          growth: 'אנליטיקה מלאה + ייצוא CSV/JSON',
          enterprise: 'אנליטיקה ארגונית, השוואת סניפים ו-CSV/JSON',
        },
        {
          feature: 'ביקורת, SLA ותמיכה',
          starter: 'תמיכה רגילה',
          growth: 'תמיכת דוא״ל בעדיפות',
          enterprise: 'יומן ביקורת מלא + SLA מותאם + מנהל לקוח',
        },
      ]
    : isKa
    ? [
        {
          feature: 'თანამშრომელთა ადგილები',
          starter: '25-მდე ადგილი (ფიქსირებული)',
          growth: '100-მდე ადგილი (ფიქსირებული)',
          enterprise: '350 ადგილი (+$4/თვე დამატებითზე)',
        },
        {
          feature: 'გუნდები, დეპარტამენტები და იერარქია',
          starter: '5-მდე გუნდი',
          growth: 'ულიმიტო გუნდები და დეპარტამენტები',
          enterprise: 'მრავალფილიალიანი იერარქია და დეპარტამენტები',
        },
        {
          feature: 'ფოკუს ტაიმერი, სტრიქები და FocusCoins',
          starter: 'ჩართულია',
          growth: 'ჩართულია',
          enterprise: 'ჩართულია',
        },
        {
          feature: 'ამოცანები, მიზნები და ლიდერბორდი',
          starter: 'ჩართულია',
          growth: 'ჩართულია',
          enterprise: 'ჩართულია',
        },
        {
          feature: 'კორპორაციული ჯილდოების კატალოგი',
          starter: 'სტანდარტული კატალოგი',
          growth: 'მორგებული კომპანიის კატალოგი',
          enterprise: 'მორგებული კატალოგი + დამტკიცების რიგი',
        },
        {
          feature: 'FocusCoins ბიუჯეტი და კონტროლი',
          starter: '—',
          growth: 'თვიური ბიუჯეტი და ლიმიტები',
          enterprise: 'დეპარტამენტების ბიუჯეტი + დამტკიცების წესები',
        },
        {
          feature: 'ანალიტიკა და CSV/JSON ექსპორტი',
          starter: 'საბაზისო რეპორტინგი',
          growth: 'სრული ანალიტიკა + CSV/JSON ექსპორტი',
          enterprise: 'კორპორაციული ანალიტიკა, ფილიალები + ექსპორტი',
        },
        {
          feature: 'აუდიტი, SLA და მხარდაჭერა',
          starter: 'სტანდარტული მხარდაჭერა',
          growth: 'პრიორიტეტული ელ-ფოსტა',
          enterprise: 'სრული აუდიტის ჟურნალი + SLA + პერსონალური მენეჯერი',
        },
      ]
    : [
        {
          feature: 'Included Employee Seats',
          starter: 'Up to 25 seats (fixed)',
          growth: 'Up to 100 seats (fixed)',
          enterprise: '350 included (+$4/mo per extra seat)',
        },
        {
          feature: 'Teams, Departments & Branches',
          starter: 'Up to 5 teams',
          growth: 'Unlimited teams & departments',
          enterprise: 'Multi-branch hierarchy & unlimited departments',
        },
        {
          feature: 'Focus Timer, Streaks & FocusCoins',
          starter: 'Included',
          growth: 'Included',
          enterprise: 'Included',
        },
        {
          feature: 'Tasks, Goals & Team Leaderboard',
          starter: 'Included',
          growth: 'Included',
          enterprise: 'Included',
        },
        {
          feature: 'Rewards & Perks Catalog',
          starter: 'Standard rewards catalog',
          growth: 'Customized company rewards catalog',
          enterprise: 'Customized catalog + multi-tier approvals',
        },
        {
          feature: 'FocusCoin Budgets & Governance',
          starter: '—',
          growth: 'Monthly coin budgets & caps',
          enterprise: 'Departmental budgets & approval workflows',
        },
        {
          feature: 'Analytics Center & Exports',
          starter: 'Basic reporting dashboard',
          growth: 'Full analytics center + CSV/JSON exports',
          enterprise: 'Enterprise cross-branch intelligence + exports',
        },
        {
          feature: 'Audit Trail, SLA & Support',
          starter: 'Standard support',
          growth: 'Priority email support',
          enterprise: 'Full audit log trail + custom SLA + dedicated manager',
        },
      ];

  const localizePlanName = (name: string) =>
    name.replace(/^FOCUS\s+(?:WORK|Rewards)?\s*/i, '');

  const localizedPlanFeatures = (tier: SubscriptionPlanTier, defaultFeatures: readonly string[]) => {
    if (isHe) {
      if (tier === 'starter') {
        return [
          'עד 25 מושבי עובדים',
          'עד 5 צוותים',
          'טיימר מיקוד, רצפים ו-FocusCoins מאומתים',
          'קטלוג הטבות תקני',
          'לוח בקרה ודוח בסיסי',
        ];
      }
      if (tier === 'growth') {
        return [
          'עד 100 מושבי עובדים',
          'צוותים ומחלקות ללא הגבלה',
          'קטלוג הטבות ארגוני מותאם אישית',
          'תקציבי FocusCoins חודשיים ומגבלות',
          'מרכז אנליטיקה מלא וייצוא CSV/JSON',
        ];
      }
      return [
        '350 מושבים כלולים (+$4/חודש למושב נוסף)',
        'היררכיה רב-סניפית ומחלקות ללא הגבלה',
        'תקציבים רב-מחלקתיים ותור אישורים',
        'אנליטיקה ארגונית ויומן ביקורת מלא',
        'SLA מותאם אישית ומנהל לקוח ייעודי',
      ];
    }
    if (isKa) {
      if (tier === 'starter') {
        return [
          '25-მდე თანამშრომლის ადგილი',
          '5-მდე გუნდი',
          'ფოკუს ტაიმერი, სტრიქები და დამოწმებული FocusCoins',
          'სტანდარტული ჯილდოების კატალოგი',
          'საბაზისო ანგარიშგების დაფა',
        ];
      }
      if (tier === 'growth') {
        return [
          '100-მდე თანამშრომლის ადგილი',
          'ულიმიტო გუნდები და დეპარტამენტები',
          'მორგებული კომპანიის ჯილდოების კატალოგი',
          'ყოველთვიური FocusCoin ბიუჯეტები და ლიმიტები',
          'სრული ანალიტიკის ცენტრი და CSV/JSON ექსპორტი',
        ];
      }
      return [
        '350 ჩართული ადგილი (+$4/თვე დამატებით ადგილზე)',
        'მრავალფილიალიანი იერარქია და ულიმიტო დეპარტამენტები',
        'დეპარტამენტების ბიუჯეტი და დამტკიცების რიგები',
        'კორპორაციული ანალიტიკა და სრული აუდიტის ჟურნალი',
        'მორგებული SLA და პერსონალური მხარდაჭერა',
      ];
    }
    return defaultFeatures;
  };

  return (
    <div className="pb-16">
      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-10 sm:px-6 lg:px-8">
        {/* Header */}
        <section className="luxury-card flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-end sm:p-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#8B6D1B] dark:text-[#FFE26A]">
              {isHe
                ? 'FOCUS Rewards · רישוי ארגוני B2B'
                : isKa
                ? 'FOCUS Rewards · B2B კორპორაციული ლიცენზირება'
                : 'FOCUS Rewards · B2B Enterprise Licensing'}
            </p>
            <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance] dark:text-[#FFFFFF] sm:text-4xl">
              {isHe
                ? 'תוכניות תמחור לחברות וארגונים'
                : isKa
                ? 'კორპორაციული გეგმები და ლიცენზირება'
                : 'Enterprise Plans & Seat Licensing'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3] sm:text-base">
              {isHe
                ? 'בחרו חבילת בסיס והתאימו את מספר מושבי העובדים. חסכו 10% במעבר לחיוב שנתי.'
                : isKa
                ? 'აირჩიეთ კომპანიის გეგმა (25-დან 350+ ადგილამდე) და დაზოგეთ 10% წლიურ ანგარიშსწორებაზე.'
                : 'Select a company tier from 25 to 350+ employees and save 10% on annual agreements.'}
            </p>
          </div>

          <div className="inline-flex shrink-0 rounded-xl border border-[#E2DED5] bg-[#F7F6F2] p-1 dark:border-white/[0.08] dark:bg-[#0A0A0A]">
            <button
              type="button"
              onClick={() => setBilling('monthly')}
              className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors ${
                billing === 'monthly'
                  ? 'btn-gold-luxury'
                  : 'text-slate-600 dark:text-[#A3A3A3]'
              }`}
            >
              {t.ui.pricingPage.monthlyLabel}
            </button>
            <button
              type="button"
              onClick={() => setBilling('annual')}
              className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition-colors ${
                billing === 'annual'
                  ? 'btn-gold-luxury'
                  : 'text-slate-600 dark:text-[#A3A3A3]'
              }`}
            >
              {t.ui.pricingPage.annualLabel} (-10%)
            </button>
          </div>
        </section>

        {/* 3 Tier Cards */}
        <section className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {effectivePlanCatalog.map((plan) => {
            const isSelected = selectedTier === plan.tier;
            const monthlyDisp =
              billing === 'annual'
                ? Math.round(plan.annualPriceUsd / 12)
                : plan.monthlyPriceUsd;
            const planFeatures = localizedPlanFeatures(plan.tier, plan.features);
            return (
              <article
                key={plan.tier}
                className={`flex flex-col justify-between rounded-2xl p-6 transition-colors ${
                  isSelected ? 'luxury-card-gold' : 'luxury-card'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#8B6D1B] dark:text-[#FFE26A]">
                      {localizePlanName(plan.name)}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                      {plan.allowsAdditionalSeats
                        ? `${plan.includedSeats}+`
                        : plan.includedSeats}{' '}
                      {isHe ? 'מושבים' : isKa ? 'ადგილი' : 'seats'}
                    </span>
                  </div>

                  <p className="mt-4 font-mono text-3xl font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                    {formatMoney(billing === 'annual' ? plan.annualPriceUsd : plan.monthlyPriceUsd)}
                    <span className="font-sans text-xs font-normal text-slate-500 dark:text-[#A3A3A3]">
                      {' '}
                      {billing === 'annual'
                        ? isHe
                          ? '/ שנה'
                          : isKa
                          ? '/ წელი'
                          : '/ year'
                        : isHe
                        ? '/ חודש'
                        : isKa
                        ? '/ თვე'
                        : '/ month'}
                    </span>
                  </p>
                  <p className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-[#A3A3A3]">
                    {billing === 'annual'
                      ? `${formatMoney(monthlyDisp)} ${isHe ? '/ חודש בחישוב שנתי · ' : isKa ? '/ თვე წლიურად · ' : '/ mo eq. · '}`
                      : ''}
                    {plan.allowsAdditionalSeats
                      ? `+${formatMoney(Number((plan.extraSeatUsd * discount).toFixed(2)))} ${
                          isHe
                            ? 'למושב נוסף'
                            : isKa
                            ? 'დამატებით ადგილზე'
                            : 'per extra seat'
                        }`
                      : isHe
                      ? `כלול עד ${plan.includedSeats} מושבים`
                      : isKa
                      ? `ფიქსირებული ${plan.includedSeats} ადგილი`
                      : `Up to ${plan.includedSeats} seats included`}
                  </p>

                  <ul className="mt-5 space-y-2 border-t border-[#E2DED5] pt-4 text-xs text-slate-700 dark:border-white/[0.08] dark:text-[#FFFFFF]">
                    {planFeatures.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8B6D1B] dark:text-[#FFE26A]"
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedTier(plan.tier);
                    setSeatCount(plan.includedSeats);
                    setQuoteSubmitted(false);
                  }}
                  className={`mt-6 min-h-[42px] w-full rounded-xl px-4 text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'btn-gold-luxury'
                      : 'border border-[#E2DED5] bg-[#F7F6F2] text-slate-900 hover:border-[#F5C518]/60 dark:border-white/[0.1] dark:bg-[#0A0A0A] dark:text-[#FFFFFF]'
                  }`}
                >
                  {isSelected
                    ? isHe
                      ? 'תוכנית נבחרת'
                      : isKa
                      ? 'არჩეული გეგმა'
                      : 'Selected Plan'
                    : isHe
                    ? 'בחירת תוכנית זו'
                    : isKa
                    ? 'გეგმის არჩევა'
                    : 'Select Tier'}
                </button>
              </article>
            );
          })}
        </section>

        {/* Custom Seat Estimator */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="luxury-card rounded-2xl p-6 sm:p-7 lg:col-span-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
              <Building2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {isHe
                  ? 'מחשבון מושבים ארגוני'
                  : isKa
                  ? 'ადგილების და მოცულობის კალკულატორი'
                  : 'Custom Seat & Volume Estimator'}
              </span>
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="active-users-slider"
                  className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#FFFFFF]"
                >
                  <Users className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
                  <span>
                    {isHe
                      ? 'סה״כ עובדים בארגון'
                      : isKa
                      ? 'ლიცენზირებული ადგილების რაოდენობა'
                      : 'Total Licensed Company Seats'}
                  </span>
                </label>
                <span className="font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                  {effectiveSeats}
                </span>
              </div>
              <input
                id="active-users-slider"
                type="range"
                min={5}
                max={2000}
                step={5}
                value={seatCount}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setSeatCount(next);
                  if (next > 100 && selectedTier !== 'enterprise') {
                    setSelectedTier('enterprise');
                  } else if (next > 25 && selectedTier === 'starter') {
                    setSelectedTier('growth');
                  }
                  setQuoteSubmitted(false);
                }}
                className="mt-3 w-full accent-[#F5C518]"
              />
              <div className="mt-1 flex justify-between font-mono text-xs tabular-nums text-slate-400 dark:text-[#A3A3A3]">
                <span>25 (Starter)</span>
                <span>100 (Growth)</span>
                <span>350 (Enterprise)</span>
                <span>2,000+</span>
              </div>
            </div>

            <dl className="mt-8 grid grid-cols-1 gap-6 border-t border-[#E2DED5] pt-6 dark:border-white/[0.08] sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {isHe
                    ? 'מחיר חבילת בסיס'
                    : isKa
                    ? 'საბაზისო პაკეტის ფასი'
                    : 'Tier Base Fee'}{' '}
                  ({selectedPlan.includedSeats}{' '}
                  {isHe ? 'מושבים' : isKa ? 'ადგილი' : 'seats'})
                </dt>
                <dd className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                  {formatMoney(
                    billing === 'annual' ? selectedPlan.annualPriceUsd : selectedPlan.monthlyPriceUsd
                  )}{' '}
                  {billing === 'annual'
                    ? isHe
                      ? '/ שנה'
                      : isKa
                      ? '/ წელი'
                      : '/ yr'
                    : isHe
                    ? '/ חודש'
                    : isKa
                    ? '/ თვე'
                    : '/ mo'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-[#A3A3A3]">
                  {isHe
                    ? 'תוספת מושבים מעבר לבסיס'
                    : isKa
                    ? 'დამატებითი ადგილები'
                    : 'Additional Seats Above Base'}
                </dt>
                <dd className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-[#FFFFFF]">
                  {selectedPlan.allowsAdditionalSeats
                    ? extraSeats > 0
                      ? `${formatMoney(extraSeatCostAfterDiscount)} × ${extraSeats}`
                      : formatMoney(0)
                    : isHe
                    ? 'Enterprise בלבד'
                    : isKa
                    ? 'მხოლოდ Enterprise'
                    : 'Enterprise only'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="luxury-gold-glass flex flex-col justify-between overflow-hidden rounded-2xl p-6 sm:p-8 lg:col-span-5">
            <div>
              <p className="text-xs font-bold text-[#090909]/80">
                {selectedPlan.name} ·{' '}
                {billing === 'annual'
                  ? t.ui.pricingPage.annualLabel
                  : t.ui.pricingPage.monthlyLabel}
              </p>
              <p className="mt-4 text-xs font-medium text-[#090909]/70">
                {billing === 'annual'
                  ? isHe
                    ? 'סה״כ חיוב שנתי (-10%)'
                    : isKa
                    ? 'წლიური ჯამი (-10%)'
                    : 'Annual Contract Total (-10%)'
                  : t.ui.pricingPage.illustrativeEstimateLabel}
              </p>
              <p className="mt-2 font-mono text-5xl font-bold tracking-tight tabular-nums text-[#050505]">
                {formatMoney(displayPriceUsd)}
                <span className="font-sans text-base font-medium text-[#090909]/75">
                  {' '}
                  {billing === 'annual'
                    ? isHe
                      ? '/ שנה'
                      : isKa
                      ? '/ წელი'
                      : '/ yr'
                    : isHe
                    ? '/ חודש'
                    : isKa
                    ? '/ თვე'
                    : '/ mo'}
                </span>
              </p>
              {billing === 'annual' && (
                <p className="mt-2 text-xs font-bold text-[#090909]">
                  {t.ui.pricingPage.annualSavingsLabel} · ~{formatMoney(monthlyEquivalentDisp)}/mo
                </p>
              )}
            </div>

            <div className="mt-8 space-y-2.5 border-t border-[#090909]/15 pt-6">
              {quoteSubmitted ? (
                <div className="pt-2 text-xs text-[#050505]">
                  <div className="flex items-center gap-2 font-bold text-[#050505]">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{t.ui.pricingPage.proposalSentTitle}</span>
                  </div>
                  <p className="mt-1 leading-relaxed text-[#090909]/80">
                    {t.ui.pricingPage.proposalSentBody}
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setQuoteSubmitted(true)}
                  className="min-h-[46px] w-full rounded-xl bg-[#090909] px-5 py-3 text-sm font-semibold text-[#FFE26A] transition-colors hover:bg-[#171717]"
                >
                  {isHe
                    ? 'בקשת הצעת מחיר לארגון'
                    : isKa
                    ? 'ინდივიდუალური შეთავაზების მოთხოვნა'
                    : 'Request Custom Enterprise Quote'}
                </button>
              )}

              {!publicBootstrap?.demoAuthEnabled && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {publicBootstrap?.trialEnabled !== false && (
                    <button
                      type="button"
                      onClick={() => openAuthModal('trial')}
                      className="min-h-[42px] w-full rounded-xl bg-[#050505] px-4 text-xs font-bold text-[#FFE26A] transition-colors hover:bg-[#141414]"
                    >
                      {isHe
                        ? 'התחלת תקופת ניסיון'
                        : isKa
                        ? 'უფასო საცდელი პერიოდი'
                        : 'Start Free Trial'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openAuthModal('owner')}
                    className={`min-h-[42px] w-full rounded-xl border border-[#090909]/30 bg-white/45 px-4 text-xs font-bold text-[#050505] transition-colors hover:bg-white/65 ${
                      publicBootstrap?.trialEnabled === false ? 'sm:col-span-2' : ''
                    }`}
                  >
                    {isHe
                      ? 'פתיחת חשבון עסקי'
                      : isKa
                      ? 'ბიზნეს ანგარიშის შექმნა'
                      : 'Create Business Account'}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  openAuthModal(
                    publicBootstrap?.demoAuthEnabled
                      ? 'roles'
                      : publicBootstrap?.setupRequired
                      ? 'setup'
                      : 'signin'
                  )
                }
                className="min-h-[42px] w-full rounded-xl border border-[#090909]/25 bg-white/35 px-4 text-xs font-bold text-[#050505] transition-colors hover:bg-white/55"
              >
                {publicBootstrap?.demoAuthEnabled
                  ? isHe
                    ? 'כניסה לסביבת הדמו העסקית'
                    : isKa
                    ? 'ადმინის ბილინგის ნახვა'
                    : 'Preview Admin Billing Controls'
                  : isHe
                  ? 'כניסה לחשבון ארגוני'
                  : isKa
                  ? 'კომპანიის ანგარიშში შესვლა'
                  : 'Sign In to Company Account'}
              </button>
            </div>
          </div>
        </section>

        {/* B2B Feature Comparison Table */}
        <section className="luxury-card rounded-2xl p-6 sm:p-8">
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-[#FFFFFF]">
            {isHe
              ? 'השוואת יכולות בין חבילות החברה'
              : isKa
              ? 'ბიზნეს გეგმების შესაძლებლობების შედარება'
              : 'Business Plan Capability Comparison'}
          </h2>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-start text-sm">
              <thead>
                <tr className="border-b border-[#E2DED5] text-xs text-slate-500 dark:border-white/[0.08] dark:text-[#A3A3A3]">
                  <th className="py-3 pe-4 text-start font-medium">
                    {isHe ? 'יכולת ארגונית' : isKa ? 'შესაძლებლობა' : 'Capability'}
                  </th>
                  <th className="py-3 pe-4 text-start font-semibold text-slate-800 dark:text-[#FFFFFF]">
                    Starter ($199/mo)
                  </th>
                  <th className="py-3 pe-4 text-start font-semibold text-[#8B6D1B] dark:text-[#FFE26A]">
                    Growth ($449/mo)
                  </th>
                  <th className="py-3 text-start font-semibold text-slate-950 dark:text-[#FFFFFF]">
                    Enterprise ($899/mo)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DED5] dark:divide-white/[0.08]">
                {comparisonRows.map((row) => (
                  <tr
                    key={row.feature}
                    className="hover:bg-[#F7F6F2]/70 dark:hover:bg-white/[0.03]"
                  >
                    <td className="py-3.5 pe-4 font-medium text-slate-950 dark:text-[#FFFFFF]">
                      {row.feature}
                    </td>
                    <td className="py-3.5 pe-4 text-xs text-slate-600 dark:text-[#A3A3A3]">
                      {row.starter}
                    </td>
                    <td className="py-3.5 pe-4 text-xs font-medium text-[#8B6D1B] dark:text-[#FFE26A]">
                      {row.growth}
                    </td>
                    <td className="py-3.5 text-xs text-slate-600 dark:text-[#A3A3A3]">
                      {row.enterprise}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
