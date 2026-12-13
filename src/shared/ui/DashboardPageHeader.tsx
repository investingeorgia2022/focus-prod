import { ArrowLeft, ArrowRight } from 'lucide-react';
import { PRODUCT_THEMES, type ProductLineId } from '../../platform/config/products';

interface DashboardPageHeaderProps {
  productId: ProductLineId;
  productTitle: string;
  environmentLabel: string;
  placeholderNotice: string;
  backLabel: string;
  onBackToOverview: () => void;
  switchProductLabel?: string;
  onSwitchProduct?: () => void;
}

export function DashboardPageHeader({
  productId,
  productTitle,
  environmentLabel,
  placeholderNotice,
  backLabel,
  onBackToOverview,
  switchProductLabel,
  onSwitchProduct,
}: DashboardPageHeaderProps) {
  const theme = PRODUCT_THEMES[productId];
  const ProductIcon = theme.icon;

  return (
    <div className="flex flex-col gap-4 border-b border-[#E2DED5] pb-6 dark:border-white/[0.08] md:flex-row md:items-center md:justify-between">
      <div className="flex items-center gap-3.5">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${theme.iconContainerClass}`}
        >
          <ProductIcon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-950 dark:text-[#FFFFFF]">
              {productTitle}
            </h1>
            <span aria-hidden="true" className="text-slate-300 dark:text-white/20">
              /
            </span>
            <span className={`text-xs font-semibold ${theme.envLabelClass}`}>
              {environmentLabel}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#A3A3A3]">
            {placeholderNotice}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
        {switchProductLabel && onSwitchProduct && (
          <button
            type="button"
            onClick={onSwitchProduct}
            className="luxury-card inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-[#F7F6F2] dark:text-[#FFFFFF] dark:hover:border-[#F5C518]/30"
          >
            <span className="whitespace-nowrap">{switchProductLabel}</span>
            <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={onBackToOverview}
          className="luxury-card inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-[#F7F6F2] dark:text-[#FFFFFF] dark:hover:border-[#F5C518]/30"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          <span className="whitespace-nowrap">{backLabel}</span>
        </button>
      </div>
    </div>
  );
}
