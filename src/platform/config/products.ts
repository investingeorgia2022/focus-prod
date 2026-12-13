import { Briefcase, LucideIcon } from 'lucide-react';

export type ProductLineId = 'work';

export interface ProductThemeConfig {
  id: ProductLineId;
  icon: LucideIcon;
  iconContainerClass: string;
  envLabelClass: string;
  activeNavClass: string;
  activeIconClass: string;
  focusOutlineClass: string;
  primaryButtonClass: string;
  indexNumberClass: string;
  indicatorBarClass: string;
}

export const PRODUCT_THEMES: Record<ProductLineId, ProductThemeConfig> = {
  work: {
    id: 'work',
    icon: Briefcase,
    iconContainerClass:
      'border border-[#D4AF37]/45 bg-[#F5C518]/12 text-[#8B6D1B] dark:border-[#F5C518]/40 dark:bg-gradient-to-br dark:from-[#261E0D] dark:to-[#121212] dark:text-[#F5C518]',
    envLabelClass: 'text-[#8B6D1B] dark:text-[#FFE26A]',
    activeNavClass:
      'bg-[#F5C518]/14 text-[#8B6D1B] border border-[#D4AF37]/40 dark:bg-gradient-to-r dark:from-[#261F0E] dark:to-[#161616] dark:text-[#FFE26A] dark:border-[#F5C518]/40',
    activeIconClass: 'text-[#8B6D1B] dark:text-[#F5C518]',
    focusOutlineClass: 'focus-visible:outline-[#F5C518]',
    primaryButtonClass:
      'btn-gold-luxury focus-visible:outline-[#F5C518]',
    indexNumberClass: 'text-[#8B6D1B] dark:text-[#F5C518]',
    indicatorBarClass: 'bg-gradient-to-r from-[#FFE26A] via-[#F5C518] to-[#D4AF37]',
  },
};
