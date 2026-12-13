import { ArrowRight } from 'lucide-react';
import { PRODUCT_THEMES, ProductLineId } from '../../platform/config/products';

interface ProductOverviewCardProps {
  productId: ProductLineId;
  title: string;
  audience: string;
  summary: string;
  modulesLabel: string;
  modules: string[];
  placeholderBadgeText: string;
  ctaLabel: string;
  onEnterProduct: () => void;
}

export function ProductOverviewCard({
  productId,
  title,
  audience,
  summary,
  modulesLabel,
  modules,
  placeholderBadgeText,
  ctaLabel,
  onEnterProduct,
}: ProductOverviewCardProps) {
  const theme = PRODUCT_THEMES[productId];
  const ProductIcon = theme.icon;

  return (
    <article className="luxury-card flex flex-col justify-between rounded-xl p-6 sm:p-8">
      <div>
        <div className="flex items-center justify-between gap-4 border-b border-[#E2DED5] pb-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-lg ${theme.iconContainerClass}`}
            >
              <ProductIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
                {title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#A3A3A3]">{audience}</p>
            </div>
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3]">{summary}</p>

        <div className="mt-6">
          <p className="text-xs font-medium text-slate-500 dark:text-[#A3A3A3]">{modulesLabel}</p>
          <ul className="mt-3 divide-y divide-[#E2DED5] border-y border-[#E2DED5] dark:divide-white/[0.08] dark:border-white/[0.08]">
            {modules.map((moduleName, idx) => (
              <li
                key={moduleName}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-sm text-slate-700 dark:text-[#FFFFFF]"
              >
                <span>
                  <span
                    className={`me-2 font-mono text-xs tabular-nums ${theme.indexNumberClass}`}
                  >
                    0{idx + 1}.
                  </span>
                  {moduleName}
                </span>
                <span className="text-xs text-slate-400 dark:text-[#A3A3A3]">
                  {placeholderBadgeText}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-7">
        <button
          type="button"
          onClick={onEnterProduct}
          className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto ${theme.primaryButtonClass}`}
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
