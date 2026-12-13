/**
 * @fileoverview Unit tests for FOCUS multi-organization validation and tenant isolation.
 *
 * Run via: `npx tsx src/platform/organizations/__tests__/organization.test.ts`
 * (Also type-checked cleanly by `npm run lint` / `tsc --noEmit`.)
 */

import { ACCESS_DOMAINS, SCHOOL_PERMISSIONS, SCHOOL_ROLES, hasPermission } from '../../access';
import {
  CompanyOrganization,
  ORGANIZATION_STATUSES,
  ORGANIZATION_TYPES,
  OrganizationScopedResource,
  PlatformOrganization,
  SchoolOrganization,
  assertOrganizationAccess,
  assertSameOrganizationScope,
  canOrganizationAccessResource,
  getOrganizationAccessDomain,
  isValidCountryCode,
  isValidIsoTimestamp,
  isValidOrganizationStatus,
  isValidOrganizationType,
  toAccessScopeContext,
  validateOrganization,
} from '../index';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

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

const schoolOrgA: SchoolOrganization = {
  id: 'org-school-a',
  type: ORGANIZATION_TYPES.SCHOOL,
  name: 'Test School A',
  countryCode: 'IL',
  status: ORGANIZATION_STATUSES.ACTIVE,
  settings: {
    defaultLocale: 'he',
    supportedLocales: ['he', 'en'],
    timezone: 'Asia/Jerusalem',
    rtlEnabled: true,
  },
  createdAt: '2026-11-24T12:00:00Z',
};

const schoolOrgB: SchoolOrganization = {
  id: 'org-school-b',
  type: ORGANIZATION_TYPES.SCHOOL,
  name: 'Test School B',
  countryCode: 'GE',
  status: ORGANIZATION_STATUSES.ACTIVE,
  settings: {
    defaultLocale: 'ka',
    supportedLocales: ['ka', 'en'],
    timezone: 'Asia/Tbilisi',
    rtlEnabled: false,
  },
  createdAt: '2026-11-24T12:00:00Z',
};

const companyOrgA: CompanyOrganization = {
  id: 'org-company-a',
  type: ORGANIZATION_TYPES.COMPANY,
  name: 'Test Company A',
  countryCode: 'US',
  status: ORGANIZATION_STATUSES.ACTIVE,
  settings: {
    defaultLocale: 'en',
    supportedLocales: ['en', 'he'],
    timezone: 'America/New_York',
    rtlEnabled: true,
  },
  createdAt: '2026-11-24T12:00:00Z',
};

const companyOrgB: CompanyOrganization = {
  id: 'org-company-b',
  type: ORGANIZATION_TYPES.COMPANY,
  name: 'Test Company B',
  countryCode: 'IL',
  status: ORGANIZATION_STATUSES.ACTIVE,
  settings: {
    defaultLocale: 'he',
    supportedLocales: ['he', 'en'],
    timezone: 'Asia/Jerusalem',
    rtlEnabled: true,
  },
  createdAt: '2026-11-24T12:00:00Z',
};

const platformOrg: PlatformOrganization = {
  id: 'org-platform-root',
  type: ORGANIZATION_TYPES.PLATFORM,
  name: 'FOCUS Platform Administration',
  countryCode: 'US',
  status: ORGANIZATION_STATUSES.ACTIVE,
  settings: {
    defaultLocale: 'en',
    supportedLocales: ['en', 'he', 'ka'],
    timezone: 'UTC',
    rtlEnabled: true,
  },
  createdAt: '2026-11-24T12:00:00Z',
};

runTest('validates valid school, company, and platform organization models', () => {
  assert(validateOrganization(schoolOrgA).valid, 'School A should be valid');
  assert(validateOrganization(companyOrgA).valid, 'Company A should be valid');
  assert(validateOrganization(platformOrg).valid, 'Platform org should be valid');

  assertEqual(
    getOrganizationAccessDomain(ORGANIZATION_TYPES.SCHOOL),
    ACCESS_DOMAINS.SCHOOL,
    'School org maps to school domain'
  );
  assertEqual(
    getOrganizationAccessDomain(ORGANIZATION_TYPES.COMPANY),
    ACCESS_DOMAINS.WORK,
    'Company org maps to work domain'
  );
  assertEqual(
    getOrganizationAccessDomain(ORGANIZATION_TYPES.PLATFORM),
    ACCESS_DOMAINS.PLATFORM,
    'Platform org maps to platform domain'
  );
});

runTest('rejects invalid organization types, country codes, statuses, timestamps, and settings', () => {
  assert(isValidOrganizationType('school'), 'school is valid type');
  assert(isValidOrganizationType('company'), 'company is valid type');
  assert(isValidOrganizationType('platform'), 'platform is valid type');
  assert(!isValidOrganizationType('enterprise'), 'enterprise is invalid type');

  assert(isValidCountryCode('IL'), 'IL is valid ISO alpha-2');
  assert(isValidCountryCode('GE'), 'GE is valid ISO alpha-2');
  assert(!isValidCountryCode('il'), 'lowercase il must be rejected');
  assert(!isValidCountryCode('ISR'), '3-letter code must be rejected');

  assert(isValidOrganizationStatus('active'), 'active is valid status');
  assert(!isValidOrganizationStatus('deleted'), 'deleted is invalid status');

  assert(isValidIsoTimestamp('2026-11-24T12:00:00Z'), 'UTC ISO timestamp valid');
  assert(!isValidIsoTimestamp('2026-11-24'), 'date-only timestamp must be rejected');

  const invalidOrg = {
    ...schoolOrgA,
    id: '  ',
    countryCode: 'il',
    type: 'unknown' as unknown as SchoolOrganization['type'],
    settings: {
      ...schoolOrgA.settings,
      defaultLocale: 'ka' as const, // not in supportedLocales ['he', 'en']
    },
  };
  const result = validateOrganization(invalidOrg);
  assert(!result.valid, 'Invalid organization must fail validation');
  assert(result.errors.length >= 4, 'Should report multiple validation errors');
});

runTest('prevents a school from accessing another school data', () => {
  const schoolBResource: OrganizationScopedResource<'school', 'school'> = {
    organizationId: schoolOrgB.id,
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
  };

  const crossSchoolDecision = canOrganizationAccessResource(schoolOrgA, schoolBResource);
  assert(!crossSchoolDecision.allowed, 'School A must never access School B data');

  const sameSchoolDecision = canOrganizationAccessResource(schoolOrgB, schoolBResource);
  assert(sameSchoolDecision.allowed, 'School B should access its own scoped data');

  let threw = false;
  try {
    assertOrganizationAccess(schoolOrgA, schoolBResource);
  } catch {
    threw = true;
  }
  assert(threw, 'assertOrganizationAccess must throw on cross-school access');
});

runTest('prevents a company from accessing another company data', () => {
  const companyBResource: OrganizationScopedResource<'company', 'work'> = {
    organizationId: companyOrgB.id,
    organizationType: ORGANIZATION_TYPES.COMPANY,
    domain: ACCESS_DOMAINS.WORK,
  };

  const crossCompanyDecision = canOrganizationAccessResource(
    companyOrgA,
    companyBResource
  );
  assert(!crossCompanyDecision.allowed, 'Company A must never access Company B data');

  const sameCompanyDecision = canOrganizationAccessResource(
    companyOrgB,
    companyBResource
  );
  assert(sameCompanyDecision.allowed, 'Company B should access its own scoped data');
});

runTest('strictly separates SCHOOL and WORK data even if organization IDs match', () => {
  const sharedId = 'shared-tenant-id';
  const schoolSameId: SchoolOrganization = { ...schoolOrgA, id: sharedId };
  const workResourceSameId: OrganizationScopedResource<'company', 'work'> = {
    organizationId: sharedId,
    organizationType: ORGANIZATION_TYPES.COMPANY,
    domain: ACCESS_DOMAINS.WORK,
  };

  const crossProductDecision = canOrganizationAccessResource(
    schoolSameId,
    workResourceSameId
  );
  assert(
    !crossProductDecision.allowed,
    'SCHOOL organization must never access WORK data even with identical ID'
  );

  let scopeThrew = false;
  try {
    assertSameOrganizationScope(sharedId, ORGANIZATION_TYPES.SCHOOL, workResourceSameId);
  } catch {
    scopeThrew = true;
  }
  assert(scopeThrew, 'assertSameOrganizationScope must throw on SCHOOL/WORK mismatch');
});

runTest('bridges organization context cleanly with RBAC permission evaluation', () => {
  const scopeA = toAccessScopeContext(schoolOrgA);
  const scopeB = toAccessScopeContext(schoolOrgB);

  const assignments = [
    {
      domain: ACCESS_DOMAINS.SCHOOL,
      organizationId: schoolOrgA.id,
      role: SCHOOL_ROLES.SCHOOL_ADMIN,
    },
  ];

  assert(
    hasPermission(assignments, SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE, scopeA).allowed,
    'School Admin should manage their own school'
  );
  assert(
    !hasPermission(assignments, SCHOOL_PERMISSIONS.ORGANIZATION_MANAGE, scopeB).allowed,
    'School Admin of School A must not manage School B'
  );
});

runTest('rejects inactive or archived organizations from accessing scoped resources', () => {
  const inactiveSchool: SchoolOrganization = {
    ...schoolOrgA,
    status: ORGANIZATION_STATUSES.INACTIVE,
  };
  const archivedCompany: CompanyOrganization = {
    ...companyOrgA,
    status: ORGANIZATION_STATUSES.ARCHIVED,
  };

  const ownSchoolResource: OrganizationScopedResource<'school', 'school'> = {
    organizationId: schoolOrgA.id,
    organizationType: ORGANIZATION_TYPES.SCHOOL,
    domain: ACCESS_DOMAINS.SCHOOL,
  };
  const ownCompanyResource: OrganizationScopedResource<'company', 'work'> = {
    organizationId: companyOrgA.id,
    organizationType: ORGANIZATION_TYPES.COMPANY,
    domain: ACCESS_DOMAINS.WORK,
  };

  assert(
    !canOrganizationAccessResource(inactiveSchool, ownSchoolResource).allowed,
    'Inactive school must be denied workspace/resource access'
  );
  assert(
    !canOrganizationAccessResource(archivedCompany, ownCompanyResource).allowed,
    'Archived company must be denied workspace/resource access'
  );
});

const failed = results.filter((r) => !r.passed);
console.log(
  `\nCompleted ${results.length} tests: ${results.length - failed.length} passed, ${failed.length} failed.`
);

if (failed.length > 0) {
  throw new Error(
    `Organization unit tests failed (${failed.length}): ${failed
      .map((f) => f.name)
      .join(', ')}`
  );
}
