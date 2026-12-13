import {
  Building2,
  Gift,
  HeartHandshake,
  LayoutDashboard,
  LineChart,
  Settings,
} from 'lucide-react';
import { TranslationDictionary } from '../../i18n/types';
import { ProductNavItem } from '../../shared/ui';
import { WorkShellSection } from '../../types/navigation';

export function getWorkNavItems(
  t: TranslationDictionary
): ProductNavItem<WorkShellSection>[] {
  return [
    {
      id: 'overview',
      label: t.workShell.navItems.overview,
      icon: LayoutDashboard,
    },
    {
      id: 'teams',
      label: t.workShell.navItems.teams,
      icon: Building2,
    },
    {
      id: 'wellbeing',
      label: t.workShell.navItems.wellbeing,
      icon: HeartHandshake,
    },
    {
      id: 'rewards',
      label: t.workShell.navItems.rewards,
      icon: Gift,
    },
    {
      id: 'insights',
      label: t.workShell.navItems.insights,
      icon: LineChart,
    },
    {
      id: 'admin',
      label: t.workShell.navItems.admin,
      icon: Settings,
    },
  ];
}
