/**
 * @fileoverview Browser URL route definitions and pure path parser/builder for FOCUS Rewards.
 */

import { PlatformSection, WorkShellSection } from '../../types/navigation';

export type AppRoute =
  | { readonly section: 'overview' }
  | { readonly section: 'home' }
  | { readonly section: 'focus' }
  | { readonly section: 'tasks' }
  | { readonly section: 'goals' }
  | { readonly section: 'activity' }
  | { readonly section: 'rewards' }
  | { readonly section: 'profile' }
  | { readonly section: 'teams' }
  | { readonly section: 'teacher' }
  | { readonly section: 'loyalty' }
  | { readonly section: 'admin' }
  | { readonly section: 'bonus' }
  | { readonly section: 'roi' }
  | { readonly section: 'notifications' }
  | { readonly section: 'forecast' }
  | { readonly section: 'super-admin' }
  | { readonly section: 'subscriptions' }
  | { readonly section: 'pricing' }
  | { readonly section: 'work'; readonly page: WorkShellSection }
  | { readonly section: 'not_found'; readonly pathname: string };

const WORK_PAGES: ReadonlySet<WorkShellSection> = new Set([
  'overview',
  'teams',
  'wellbeing',
  'rewards',
  'insights',
  'admin',
]);

const SINGLE_SEGMENT_SECTIONS: ReadonlySet<PlatformSection> = new Set([
  'home',
  'focus',
  'tasks',
  'goals',
  'activity',
  'rewards',
  'profile',
  'teams',
  'teacher',
  'loyalty',
  'admin',
  'bonus',
  'roi',
  'notifications',
  'forecast',
  'super-admin',
  'subscriptions',
  'pricing',
]);

function normalizePathname(rawPathname: string): string {
  const withoutQueryOrHash = rawPathname.split(/[?#]/)[0] ?? '/';
  if (withoutQueryOrHash.length > 1 && withoutQueryOrHash.endsWith('/')) {
    return withoutQueryOrHash.slice(0, -1);
  }
  return withoutQueryOrHash || '/';
}

export function parseRoute(rawPathname: string): AppRoute {
  const pathname = normalizePathname(rawPathname);

  if (pathname === '/') {
    return { section: 'overview' };
  }

  const segments = pathname.slice(1).split('/');
  const [root, sub] = segments;

  if (segments.length === 1 && SINGLE_SEGMENT_SECTIONS.has(root as PlatformSection)) {
    return {
      section: root as
        | 'home'
        | 'focus'
        | 'tasks'
        | 'goals'
        | 'activity'
        | 'rewards'
        | 'profile'
        | 'teams'
        | 'teacher'
        | 'loyalty'
        | 'admin'
        | 'bonus'
        | 'roi'
        | 'notifications'
        | 'forecast'
        | 'super-admin'
        | 'subscriptions'
        | 'pricing',
    };
  }

  if (root === 'work') {
    if (segments.length === 1) {
      return { section: 'work', page: 'overview' };
    }
    if (segments.length === 2 && WORK_PAGES.has(sub as WorkShellSection)) {
      return { section: 'work', page: sub as WorkShellSection };
    }
    return { section: 'not_found', pathname };
  }

  return { section: 'not_found', pathname };
}

export function buildPath(
  section: PlatformSection,
  subPage?: WorkShellSection
): string {
  if (section === 'overview') {
    return '/';
  }

  if (SINGLE_SEGMENT_SECTIONS.has(section)) {
    return `/${section}`;
  }

  if (!subPage || subPage === 'overview') {
    return '/work';
  }
  return `/work/${subPage}`;
}

export function getActivePlatformSection(route: AppRoute): PlatformSection {
  if (route.section === 'not_found') return 'overview';
  return route.section;
}
