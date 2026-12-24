import { useCallback, useEffect, useState } from 'react';
import { PlatformSection, WorkShellSection } from '../../types/navigation';
import { AppRoute, buildPath, parseRoute } from './routes';

const SECTION_TITLES: Record<AppRoute['section'], string> = {
  overview: 'VANTA — Reward What Matters.',
  home: 'Dashboard — VANTA',
  focus: 'Focus Timer — VANTA',
  tasks: 'Activity & Execution — VANTA',
  goals: 'Competitive Goals — VANTA',
  activity: 'Activity & Execution — VANTA',
  rewards: 'Corporate Perks — VANTA',
  profile: 'Profile & Preferences — VANTA',
  teams: 'Team Operations — VANTA',
  teacher: 'Team Operations — VANTA',
  loyalty: 'Customer Loyalty — VANTA',
  admin: 'Admin Portal — VANTA',
  bonus: 'Bonus Management — VANTA',
  roi: 'Business ROI Dashboard — VANTA',
  notifications: 'Smart Notifications — VANTA',
  forecast: 'Business Performance Forecast — VANTA',
  'super-admin': 'Platform Owner — VANTA',
  subscriptions: 'Subscription Management — VANTA',
  pricing: 'Plans & Enterprise Pricing — VANTA',
  work: 'Workspace — VANTA',
  not_found: 'Page Not Found — VANTA',
};

export function useBrowserRouter() {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(window.location.pathname)
  );

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    document.title = SECTION_TITLES[route.section];
  }, [route]);

  const navigateTo = useCallback(
    (section: PlatformSection, subPage?: WorkShellSection) => {
      const nextPath = buildPath(section, subPage);
      if (window.location.pathname !== nextPath) {
        window.history.pushState(null, '', nextPath);
      }
      setRoute(parseRoute(nextPath));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  return {
    route,
    navigateTo,
  };
}
