import React, { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Compass,
  Image as ImageIcon,
  ShieldCheck,
} from 'lucide-react';
import { useFocusApp } from '../../context/FocusAppContext';
import { useI18n } from '../../i18n/I18nContext';
import { PUBLIC_LANDING_COPY } from '../../i18n/landingCopy';
import type { PlatformSection } from '../../types/navigation';
import { LandingFaqSection } from '../landing/LandingFaqSection';

interface LandingOverviewProps {
  onSelectProduct: (section: PlatformSection) => void;
}

export function LandingOverview({ onSelectProduct }: LandingOverviewProps) {
  const { locale } = useI18n();
  const copy = PUBLIC_LANDING_COPY[locale];
  const { openAuthModal, isAuthenticated, publicBootstrap, workspace } = useFocusApp();

  const authCreateBusinessTab =
    publicBootstrap?.trialEnabled !== false ? 'trial' : 'owner';

  const currentRole = workspace?.currentUser.role;
  const isPlatformOwner = currentRole === 'platform:platform_admin';
  const canOpenBonusWorkspace = Boolean(
    workspace &&
      !isPlatformOwner &&
      ['work:owner', 'work:admin', 'work:branch_admin', 'work:manager'].includes(
        workspace.currentUser.role
      )
  );

  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const markImgFailed = (key: string) =>
    setImgErrors((prev) => ({ ...prev, [key]: true }));

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div id="top" className="luxury-canvas text-slate-900 dark:text-[#FFFFFF]">
      {/* =====================================================================
          1. HERO — Main Message
         ===================================================================== */}
      <section
        id="hero"
        className="relative overflow-hidden border-b border-white/[0.08] bg-[#050505] text-[#FFFFFF]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_0%,rgba(245,197,24,0.14),transparent_65%)]"
        />

        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8 lg:py-28">
          <div className="max-w-4xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#FFE26A]">
              VANTA · Reward What Matters.
            </p>

            <h1 className="font-display mt-5 whitespace-pre-line text-[clamp(2.25rem,4.4vw,3.75rem)] font-bold leading-[1.08] tracking-tight text-[#FFFFFF] [text-wrap:balance]">
              {copy.hero.headline}
            </h1>

            <p className="font-display mt-6 text-xl font-semibold leading-snug tracking-tight text-[#FFE26A] sm:text-2xl [text-wrap:balance]">
              {copy.hero.supportingHeadline}
            </p>

            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#C4C4C4] sm:text-lg">
              {copy.hero.subheadline}
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              {isAuthenticated ? (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectProduct(isPlatformOwner ? 'super-admin' : 'home')}
                    className="btn-gold-luxury inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-xl px-6 py-3 text-sm"
                  >
                    <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">
                      {isPlatformOwner
                        ? copy.hero.openPlatformControl
                        : copy.hero.openWorkspace}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
                  </button>
                  {canOpenBonusWorkspace && (
                    <button
                      type="button"
                      onClick={() => onSelectProduct('bonus')}
                      className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-xl border border-white/[0.16] bg-white/[0.04] px-5 py-3 text-sm font-semibold text-[#FFFFFF] transition-colors hover:border-[#F5C518]/50 hover:bg-white/[0.08]"
                    >
                      <Briefcase className="h-4 w-4 shrink-0 text-[#FFE26A]" aria-hidden="true" />
                      <span className="whitespace-nowrap">{copy.hero.openBonusWorkspace}</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => openAuthModal(authCreateBusinessTab)}
                    className="btn-gold-luxury inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-xl px-6 py-3 text-sm"
                  >
                    <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{copy.hero.primaryStartBusiness}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => scrollToSection('how-it-works')}
                    className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-xl border border-white/[0.16] bg-white/[0.04] px-5 py-3 text-sm font-semibold text-[#FFFFFF] transition-colors hover:border-[#F5C518]/50 hover:bg-white/[0.08]"
                  >
                    <span className="whitespace-nowrap">{copy.hero.secondaryHowItWorks}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectProduct('pricing')}
                    className="inline-flex min-h-[48px] shrink-0 items-center gap-1.5 px-2.5 py-3 text-sm font-medium text-[#FFE26A] transition-colors hover:text-[#FFFFFF]"
                  >
                    <span className="whitespace-nowrap">{copy.hero.tertiaryPricing}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-12 border-t border-white/[0.1] pt-6">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-medium tracking-wide text-[#A3A3A3] sm:text-sm">
              {copy.hero.trustLine.map((item, idx) => (
                <React.Fragment key={item}>
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-[#F5C518]/60">
                      ·
                    </span>
                  )}
                  <span>{item}</span>
                </React.Fragment>
              ))}
            </p>
          </div>
        </div>
      </section>

      {/* =====================================================================
          2. THE PROBLEM — Why Traditional Bonus Decisions Fail
         ===================================================================== */}
      <section
        id="the-problem"
        className="scroll-mt-20 border-b border-[#E2DED5] bg-[#F7F6F2] py-16 dark:border-white/[0.08] dark:bg-[#080808] sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8B6D1B] dark:text-[#FFE26A]">
              {copy.problem.eyebrow}
            </p>
            <h2 className="font-display mt-3 text-[clamp(1.85rem,3.2vw,2.65rem)] font-bold leading-[1.12] tracking-tight text-slate-950 dark:text-[#FFFFFF] [text-wrap:balance]">
              {copy.problem.headline}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-[#A3A3A3] sm:text-lg">
              {copy.problem.intro}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
            {copy.problem.points.map((point) => (
              <article
                key={point.num}
                className="flex flex-col justify-between rounded-2xl border border-[#E2DED5] bg-white p-6 dark:border-white/[0.08] dark:bg-[#0E0E0E]"
              >
                <div>
                  <span className="font-mono text-xs font-bold tracking-wider text-[#8B6D1B] tabular-nums dark:text-[#F5C518]">
                    {point.num}
                  </span>
                  <h3 className="font-display mt-2.5 text-lg font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
                    {point.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#A8A8A8]">
                    {point.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          3. THE VANTA SOLUTION — Three Simple Steps
         ===================================================================== */}
      <section
        id="how-it-works"
        className="scroll-mt-20 border-b border-[#E2DED5] bg-[#FFFFFF] py-16 dark:border-white/[0.08] dark:bg-[#050505] sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8B6D1B] dark:text-[#FFE26A]">
              {copy.solution.eyebrow}
            </p>
            <h2 className="font-display mt-3 text-[clamp(1.85rem,3.2vw,2.65rem)] font-bold leading-[1.12] tracking-tight text-slate-950 dark:text-[#FFFFFF] [text-wrap:balance]">
              {copy.solution.headline}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-[#A3A3A3] sm:text-lg">
              {copy.solution.subtitle}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-3">
            {copy.solution.steps.map((step, index) => (
              <article
                key={step.num}
                className="relative flex flex-col justify-between rounded-2xl border border-[#E2DED5] bg-[#F7F6F2] p-6 dark:border-white/[0.09] dark:bg-[#0E0E0E] sm:p-7"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-sm font-bold tracking-wider text-[#8B6D1B] tabular-nums dark:text-[#F5C518]">
                      {step.num}
                    </span>
                    {index < copy.solution.steps.length - 1 && (
                      <ArrowRight
                        aria-hidden="true"
                        className="hidden h-4 w-4 text-[#8B6D1B]/60 rtl:rotate-180 dark:text-[#F5C518]/60 lg:block"
                      />
                    )}
                  </div>
                  <h3 className="font-display mt-4 text-xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-[#A8A8A8] sm:text-[15px]">
                    {step.description}
                  </p>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-6 flex items-start gap-3.5 rounded-2xl border border-[#8B6D1B]/30 bg-[#FBF8EE] p-5 dark:border-[#F5C518]/25 dark:bg-[#100E08] sm:items-center sm:p-6">
            <ShieldCheck
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0 text-[#8B6D1B] dark:text-[#F5C518] sm:mt-0"
            />
            <div>
              <p className="text-sm font-semibold text-slate-950 dark:text-[#FFFFFF]">
                {copy.solution.governanceNoteTitle}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-[#C8C8C8]">
                {copy.solution.governanceNoteBody}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          4. VANTA IN ACTION — Visual Gallery
         ===================================================================== */}
      <section
        id="focus-gallery"
        className="scroll-mt-20 border-b border-white/[0.08] bg-[#0B0B0B] py-16 text-[#FFFFFF] sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFE26A]">
              {copy.gallery.eyebrow}
            </p>
            <h2 className="font-display mt-3 text-[clamp(1.85rem,3.2vw,2.65rem)] font-bold leading-[1.12] tracking-tight text-[#FFFFFF] [text-wrap:balance]">
              {copy.gallery.headline}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#B5B5B5] sm:text-lg">
              {copy.gallery.subtitle}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
            {copy.gallery.items.map((item) => (
              <figure
                key={item.id}
                className="group relative overflow-hidden rounded-2xl border border-white/[0.12] bg-[#141414] transition-colors duration-200 hover:border-[#F5C518]/55"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#141414]">
                  {!imgErrors[item.id] ? (
                    <img
                      src={item.imageUrl}
                      alt={item.alt}
                      referrerPolicy="no-referrer"
                      onError={() => markImgFailed(item.id)}
                      className="h-full w-full object-cover object-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-[#141414] p-6 text-center">
                      <ImageIcon className="h-8 w-8 text-[#F5C518]" aria-hidden="true" />
                      <span className="mt-2 text-sm font-semibold text-[#FFFFFF]">
                        {item.title}
                      </span>
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050505]/90 via-[#050505]/20 to-transparent"
                  />
                  <figcaption className="absolute inset-x-0 bottom-0 px-5 py-4">
                    <span className="font-display text-base font-semibold tracking-tight text-[#FFFFFF] sm:text-lg">
                      {item.title}
                    </span>
                  </figcaption>
                </div>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          5. FAQ — All 15 Questions Across Topic Filters
         ===================================================================== */}
      <LandingFaqSection />
    </div>
  );
}
