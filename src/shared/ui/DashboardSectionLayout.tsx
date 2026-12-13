import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { PRODUCT_THEMES, type ProductLineId } from '../../platform/config/products';

export interface ProductNavItem<T extends string = string> {
  id: T;
  label: string;
  icon: LucideIcon;
}

interface DashboardSectionLayoutProps<T extends string> {
  productId: ProductLineId;
  sidebarLabel: string;
  navItems: ProductNavItem<T>[];
  activeItem: T;
  onSelectItem: (item: T) => void;
  children: React.ReactNode;
}

export function DashboardSectionLayout<T extends string>({
  productId,
  sidebarLabel,
  navItems,
  activeItem,
  onSelectItem,
  children,
}: DashboardSectionLayoutProps<T>) {
  const theme = PRODUCT_THEMES[productId];

  return (
    <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start">
      <aside aria-label={sidebarLabel} className="w-full shrink-0 lg:sticky lg:top-20 lg:w-60">
        <nav className="luxury-card flex gap-1.5 overflow-x-auto rounded-2xl p-2 lg:flex-col">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeItem === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm font-medium transition-colors duration-150 ${theme.focusOutlineClass} lg:w-full ${
                  isActive
                    ? theme.activeNavClass
                    : 'text-slate-600 hover:bg-[#F7F6F2] hover:text-slate-950 dark:text-[#A3A3A3] dark:hover:bg-white/[0.05] dark:hover:text-[#FFFFFF]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? theme.activeIconClass : 'text-slate-400 dark:text-[#A3A3A3]'
                  }`}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <div className="min-w-0 flex-1 space-y-6">{children}</div>
    </div>
  );
}
