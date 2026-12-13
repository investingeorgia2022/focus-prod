/**
 * @fileoverview Unit tests for browser URL route parsing and path construction.
 *
 * Run via: `npx tsx src/platform/routing/__tests__/routes.test.ts`
 */

import { buildPath, getActivePlatformSection, parseRoute } from '../routes';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `${message} (expected: ${String(expected)}, actual: ${String(actual)})`
    );
  }
}

function runTest(name: string, fn: () => void): void {
  try {
    fn();
    results.push({ name, passed: true });
    console.log(`PASS: ${name}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, error: message });
    console.error(`FAIL: ${name} -> ${message}`);
  }
}

runTest('parses root and product shell URLs including trailing slashes', () => {
  assertEqual(parseRoute('/').section, 'overview', 'Root path maps to overview');

  const workRoot = parseRoute('/work/');
  assertEqual(workRoot.section, 'work', '/work/ maps to work');
  if (workRoot.section === 'work') {
    assertEqual(workRoot.page, 'overview', '/work/ defaults to overview');
  }

  const workSub = parseRoute('/work/insights');
  assertEqual(workSub.section, 'work', '/work/insights maps to work');
  if (workSub.section === 'work') {
    assertEqual(workSub.page, 'insights', 'Sub-route resolves to insights');
  }
});

runTest('parses application product routes and admin sub-pages cleanly', () => {
  assertEqual(parseRoute('/home').section, 'home', '/home maps to home');
  assertEqual(parseRoute('/focus/').section, 'focus', '/focus/ maps to focus');
  assertEqual(parseRoute('/activity').section, 'activity', '/activity maps to activity');
  assertEqual(parseRoute('/tasks').section, 'tasks', '/tasks maps to tasks');
  assertEqual(parseRoute('/rewards').section, 'rewards', '/rewards maps to rewards');
  assertEqual(parseRoute('/profile').section, 'profile', '/profile maps to profile');
  assertEqual(parseRoute('/teams').section, 'teams', '/teams maps to teams');
  assertEqual(parseRoute('/teacher').section, 'teacher', '/teacher maps to teacher');
  assertEqual(parseRoute('/loyalty').section, 'loyalty', '/loyalty maps to loyalty');
  assertEqual(parseRoute('/admin').section, 'admin', '/admin maps to admin');
  assertEqual(parseRoute('/super-admin').section, 'super-admin', '/super-admin maps to super-admin');
  assertEqual(parseRoute('/subscriptions').section, 'subscriptions', '/subscriptions maps to subscriptions');
  assertEqual(parseRoute('/pricing').section, 'pricing', '/pricing maps to pricing');

  const workAdmin = parseRoute('/work/admin');
  assertEqual(workAdmin.section, 'work', '/work/admin maps to work');
  if (workAdmin.section === 'work') {
    assertEqual(workAdmin.page, 'admin', '/work/admin resolves to admin');
  }

  assertEqual(buildPath('home'), '/home', 'Home path');
  assertEqual(buildPath('focus'), '/focus', 'Focus path');
  assertEqual(buildPath('activity'), '/activity', 'Activity path');
  assertEqual(buildPath('rewards'), '/rewards', 'Rewards path');
  assertEqual(buildPath('profile'), '/profile', 'Profile path');
  assertEqual(buildPath('teams'), '/teams', 'Teams path');
  assertEqual(buildPath('loyalty'), '/loyalty', 'Loyalty path');
  assertEqual(buildPath('admin'), '/admin', 'Admin path');
  assertEqual(buildPath('super-admin'), '/super-admin', 'Super Admin path');
  assertEqual(buildPath('subscriptions'), '/subscriptions', 'Subscriptions path');
  assertEqual(buildPath('pricing'), '/pricing', 'Pricing path');
  assertEqual(buildPath('work', 'admin'), '/work/admin', 'Work admin path');
});

runTest('returns not_found for unknown routes and builds canonical paths', () => {
  const unknown = parseRoute('/non-existent/path');
  assertEqual(unknown.section, 'not_found', 'Unknown URL maps to not_found');
  assertEqual(
    getActivePlatformSection(unknown),
    'overview',
    'Unknown route falls back top nav highlight safely'
  );

  assertEqual(buildPath('overview'), '/', 'Overview path');
  assertEqual(buildPath('work'), '/work', 'Work root path');
  assertEqual(buildPath('work', 'teams'), '/work/teams', 'Work teams path');
});

const failed = results.filter((r) => !r.passed);
console.log(
  `\nCompleted ${results.length} tests: ${results.length - failed.length} passed, ${failed.length} failed.`
);

if (failed.length > 0) {
  throw new Error(
    `Routing unit tests failed (${failed.length}): ${failed
      .map((f) => f.name)
      .join(', ')}`
  );
}
