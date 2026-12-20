import { useCallback, useEffect, useState } from 'react';
import { PlatformSection, WorkShellSection } from '../../types/navigation';
import { AppRoute, buildPath, parseRoute } from './routes';

const SECTION_TITLES: Record<AppRoute['section'], string> = {
  overview: 'FOCUS Rewards — Enterprise Workplace Focus & Rewards Platform',
  home: 'Dashboard — FOCUS Rewards',
  focus: 'Focus Timer — FOCUS Rewards',
  tasks: 'Activity & Execution — FOCUS Rewards',
  goals: 'Competitive Goals — FOCUS Rewards',
  activity: 'Activity & Execution — FOCUS Rewards',
  rewards: 'Corporate Perks — FOCUS Rewards',
  profile: 'Profile & Preferences — FOCUS Rewards',
  teams: 'Team Operations — FOCUS Rewards',
  teacher: 'Team Operations — FOCUS Rewards',
  loyalty: 'Customer Loyalty — FOCUS Rewards',
  admin: 'Admin Portal — FOCUS Rewards',
  bonus: 'Bonus Management — FOCUS Rewards',
  roi: 'Business ROI Dashboard — FOCUS Rewards',
  notifications: 'Smart Notifications — FOCUS Rewards',
  forecast: 'Business Performance Forecast — FOCUS Rewards',
  'super-admin': 'Platform Owner — FOCUS Rewards',
  subscriptions: 'Subscription Management — FOCUS Rewards',
  pricing: 'Plans & Enterprise Pricing — FOCUS Rewards',
  work: 'Workspace — FOCUS Rewards',
  not_found: 'Page Not Found — FOCUS Rewards',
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
