/**
 * @fileoverview Unit tests for the FOCUS role and permission architecture.
 *
 * Run via: `npx tsx src/platform/access/__tests__/accessControl.test.ts`
 * (Also type-checked cleanly by `npm run lint` / `tsc --noEmit`.)
 */

import {
  ACCESS_DOMAINS,
  PLATFORM_PERMISSIONS,
  PLATFORM_ROLES,
  ROLE_PERMISSION_MATRIX,
  ROLE_REGISTRY,
  RoleAssignment,
  SCHOOL_PERMISSIONS,
  SCHOOL_ROLES,
  WORK_PERMISSIONS,
  WORK_ROLES,
  getEffectivePermissions,
  getPermissionDomain,
  getPermissionsForRole,
  getRoleDomain,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  isPlatformPermission,
  isPlatformRole,
  isSchoolPermission,
  isSchoolRole,
  isWorkPermission,
  isWorkRole,
  validateRoleAssignments,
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

// 1. Role definitions & strict domain partitioning
runTest('defines all 6 SCHOOL, 3 WORK, and 3 PLATFORM roles in their respective domains', () => {
  const schoolRoles = Object.values(SCHOOL_ROLES);
  const workRoles = Object.values(WORK_ROLES);
  const platformRoles = Object.values(PLATFORM_ROLES);

  assertEqual(schoolRoles.length, 6, 'Expected 6 SCHOOL roles');
  assertEqual(workRoles.length, 3, 'Expected 3 WORK roles');
  assertEqual(platformRoles.length, 3, 'Expected 3 PLATFORM roles');

  for (const role of schoolRoles) {
    assert(isSchoolRole(role), `${role} should be recognized as SCHOOL role`);
    assert(!isWorkRole(role), `${role} must not be recognized as WORK role`);
    assert(!isPlatformRole(role), `${role} must not be recognized as PLATFORM role`);
    assertEqual(getRoleDomain(role), ACCESS_DOMAINS.SCHOOL, `${role} domain`);
    assert(
      ROLE_REGISTRY[role].requiresOrganizationScope,
      `${role} must require organization scope`
    );
  }

  for (const role of workRoles) {
    assert(isWorkRole(role), `${role} should be recognized as WORK role`);
    assert(!isSchoolRole(role), `${role} must not be recognized as SCHOOL role`);
    assert(!isPlatformRole(role), `${role} must not be recognized as PLATFORM role`);
    assertEqual(getRoleDomain(role), ACCESS_DOMAINS.WORK, `${role} domain`);
    assert(
      ROLE_REGISTRY[role].requiresOrganizationScope,
      `${role} must require organization scope`
    );
  }

  for (const role of platformRoles) {
    assert(isPlatformRole(role), `${role} should be recognized as PLATFORM role`);
    assert(!isSchoolRole(role), `${role} must not be recognized as SCHOOL role`);
    assert(!isWorkRole(role), `${role} must not be recognized as WORK role`);
    assertEqual(getRoleDomain(role), ACCESS_DOMAINS.PLATFORM, `${role} domain`);
    assert(
      !ROLE_REGISTRY[role].requiresOrganizationScope,
      `${role} must not require tenant organization scope`
    );
  }
});

// 2. Permissions decoupled from roles & domain isolation in matrix
runTest('prevents SCHOOL roles from receiving WORK permissions and vice versa in matrix', () => {
  for (const role of Object.values(SCHOOL_ROLES)) {
    const perms = getPermissionsForRole(role);
    assert(perms.length > 0, `SCHOOL role ${role} should have mapped permissions`);
    for (const perm of perms) {
      assert(
        isSchoolPermission(perm),
        `SCHOOL role ${role} has non-school permission ${perm}`
      );
      assert(
        !isWorkPermission(perm),
        `SCHOOL role ${role} must never receive WORK permission ${perm}`
      );
      assertEqual(getPermissionDomain(perm), ACCESS_DOMAINS.SCHOOL, 'Permission domain');
    }
  }

  for (const role of Object.values(WORK_ROLES)) {
    const perms = getPermissionsForRole(role);
    assert(perms.length > 0, `WORK role ${role} should have mapped permissions`);
    for (const perm of perms) {
      assert(
        isWorkPermission(perm),
        `WORK role ${role} has non-work permission ${perm}`
      );
      assert(
        !isSchoolPermission(perm),
        `WORK role ${role} must never receive SCHOOL permission ${perm}`
      );
      assertEqual(getPermissionDomain(perm), ACCESS_DOMAINS.WORK, 'Permission domain');
    }
  }

  for (const role of Object.values(PLATFORM_ROLES)) {
    const perms = ROLE_PERMISSION_MATRIX[role];
    assert(perms.length > 0, `PLATFORM role ${role} should have mapped permissions`);
    for (const perm of perms) {
      assert(
        isPlatformPermission(perm),
        `PLATFORM role ${role} has non-platform permission ${perm}`
      );
      assertEqual(getPermissionDomain(perm), ACCESS_DOMAINS.PLATFORM, 'Permission domain');
    }
  }
});

// 3. Cross-domain evaluation blocks SCHOOL <-> WORK crossover
runTest('prevents SCHOOL assignments from granting WORK permissions and vice versa at runtime', () => {
  const schoolAdminAssignments: RoleAssignment[] = [
    {
      domain: ACCESS_DOMAINS.SCHOOL,
      organizationId: 'school-alpha',
      role: SCHOOL_ROLES.SCHOOL_ADMIN,
    },
  ];

  const workCheckInSchoolContext = hasPermission(
    schoolAdminAssignments,
    WORK_PERMISSIONS.DASHBOARD_VIEW,
    { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-alpha' }
  );
  assert(!workCheckInSchoolContext.allowed, 'WORK permission must be denied in SCHOOL scope');

  const workCheckInWorkContext = hasPermission(
    schoolAdminAssignments,
    WORK_PERMISSIONS.DASHBOARD_VIEW,
    { domain: ACCESS_DOMAINS.WORK, organizationId: 'school-alpha' }
  );
  assert(
    !workCheckInWorkContext.allowed,
    'SCHOOL role must grant zero permissions in WORK scope even with matching ID'
  );

  const companyAdminAssignments: RoleAssignment[] = [
    {
      domain: ACCESS_DOMAINS.WORK,
      organizationId: 'company-beta',
      role: WORK_ROLES.COMPANY_ADMIN,
    },
  ];

  const schoolCheck = hasPermission(
    companyAdminAssignments,
    SCHOOL_PERMISSIONS.DASHBOARD_VIEW,
    { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'company-beta' }
  );
  assert(!schoolCheck.allowed, 'WORK role must grant zero permissions in SCHOOL scope');
});

// 4. Organization-scoped isolation
runTest('enforces strict organization-scoped permissions within SCHOOL and WORK', () => {
  const assignments: RoleAssignment[] = [
    {
      domain: ACCESS_DOMAINS.SCHOOL,
      organizationId: 'school-1',
      role: SCHOOL_ROLES.TEACHER,
    },
    {
      domain: ACCESS_DOMAINS.WORK,
      organizationId: 'company-1',
      role: WORK_ROLES.MANAGER,
    },
  ];

  const sameSchool = hasPermission(assignments, SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE, {
    domain: ACCESS_DOMAINS.SCHOOL,
    organizationId: 'school-1',
  });
  assert(sameSchool.allowed, 'Teacher should manage classrooms in school-1');

  const otherSchool = hasPermission(assignments, SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE, {
    domain: ACCESS_DOMAINS.SCHOOL,
    organizationId: 'school-2',
  });
  assert(!otherSchool.allowed, 'Teacher in school-1 must not manage classrooms in school-2');

  const sameCompany = hasPermission(assignments, WORK_PERMISSIONS.TEAMS_MANAGE, {
    domain: ACCESS_DOMAINS.WORK,
    organizationId: 'company-1',
  });
  assert(sameCompany.allowed, 'Manager should manage teams in company-1');

  const otherCompany = hasPermission(assignments, WORK_PERMISSIONS.TEAMS_MANAGE, {
    domain: ACCESS_DOMAINS.WORK,
    organizationId: 'company-2',
  });
  assert(!otherCompany.allowed, 'Manager in company-1 must not manage teams in company-2');
});

// 5. Validation rejects mismatched domains and empty organizationId
runTest('rejects domain mismatches and missing organizationId during assignment validation', () => {
  const invalidDomainAssignment = [
    {
      domain: ACCESS_DOMAINS.WORK,
      organizationId: 'company-1',
      role: SCHOOL_ROLES.TEACHER,
    },
  ] as unknown as RoleAssignment[];

  const domainValidation = validateRoleAssignments(invalidDomainAssignment);
  assert(!domainValidation.valid, 'Mismatched domain/role must fail validation');

  const missingOrgAssignment: RoleAssignment[] = [
    {
      domain: ACCESS_DOMAINS.SCHOOL,
      organizationId: '   ',
      role: SCHOOL_ROLES.STUDENT,
    },
  ];
  const orgValidation = validateRoleAssignments(missingOrgAssignment);
  assert(!orgValidation.valid, 'Blank organizationId must fail validation');

  const effective = getEffectivePermissions(missingOrgAssignment, {
    domain: ACCESS_DOMAINS.SCHOOL,
    organizationId: '',
  });
  assertEqual(effective.size, 0, 'Invalid assignments must yield zero effective permissions');
});

// 6. Multiple roles only when explicitly authorized and compatible
runTest('supports multiple roles only when explicitly authorized and blocks incompatible pairs', () => {
  const teacherAndPsychologist: RoleAssignment[] = [
    {
      domain: ACCESS_DOMAINS.SCHOOL,
      organizationId: 'school-1',
      role: SCHOOL_ROLES.TEACHER,
    },
    {
      domain: ACCESS_DOMAINS.SCHOOL,
      organizationId: 'school-1',
      role: SCHOOL_ROLES.PSYCHOLOGIST,
    },
  ];

  // Without explicit allowMultipleRoles
  const defaultValidation = validateRoleAssignments(teacherAndPsychologist);
  assert(
    !defaultValidation.valid,
    'Multiple roles in same organization must fail unless explicitly authorized'
  );
  const deniedByDefault = hasPermission(
    teacherAndPsychologist,
    SCHOOL_PERMISSIONS.WELLBEING_SUPPORT,
    { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' }
  );
  assert(!deniedByDefault.allowed, 'Unauthorized multi-role assignment must grant zero permissions');

  // With explicit allowMultipleRoles: true
  const authorizedValidation = validateRoleAssignments(teacherAndPsychologist, {
    allowMultipleRoles: true,
  });
  assert(
    authorizedValidation.valid,
    'Compatible multi-role assignment should pass when explicitly authorized'
  );

  const combinedAllowed = hasAllPermissions(
    teacherAndPsychologist,
    [SCHOOL_PERMISSIONS.CLASSROOMS_MANAGE, SCHOOL_PERMISSIONS.WELLBEING_SUPPORT],
    { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' },
    { allowMultipleRoles: true }
  );
  assert(
    combinedAllowed,
    'Authorized multi-role subject should receive combined permissions within same school'
  );

  // Incompatible role pairing even with allowMultipleRoles: true
  const incompatibleRoles: RoleAssignment[] = [
    {
      domain: ACCESS_DOMAINS.SCHOOL,
      organizationId: 'school-1',
      role: SCHOOL_ROLES.STUDENT,
    },
    {
      domain: ACCESS_DOMAINS.SCHOOL,
      organizationId: 'school-1',
      role: SCHOOL_ROLES.SCHOOL_ADMIN,
    },
  ];
  const incompatibleValidation = validateRoleAssignments(incompatibleRoles, {
    allowMultipleRoles: true,
  });
  assert(
    !incompatibleValidation.valid,
    'Student + School Admin in the same organization must remain blocked'
  );
});

// 7. Platform roles and partner scoping
runTest('keeps PLATFORM roles isolated to platform scope and respects partnerId scoping', () => {
  const partnerOps: RoleAssignment[] = [
    {
      domain: ACCESS_DOMAINS.PLATFORM,
      partnerId: 'partner-eu',
      role: PLATFORM_ROLES.PARTNER_ADMIN,
    },
  ];

  assert(
    hasPermission(partnerOps, PLATFORM_PERMISSIONS.ORGANIZATIONS_MANAGE, {
      domain: ACCESS_DOMAINS.PLATFORM,
      partnerId: 'partner-eu',
    }).allowed,
    'Partner Admin should manage organizations in their partner scope'
  );

  assert(
    !hasPermission(partnerOps, PLATFORM_PERMISSIONS.ORGANIZATIONS_MANAGE, {
      domain: ACCESS_DOMAINS.PLATFORM,
      partnerId: 'partner-us',
    }).allowed,
    'Partner Admin must not cross into another partner scope'
  );

  assert(
    !hasAnyPermission(
      partnerOps,
      [SCHOOL_PERMISSIONS.DASHBOARD_VIEW, WORK_PERMISSIONS.DASHBOARD_VIEW],
      { domain: ACCESS_DOMAINS.SCHOOL, organizationId: 'school-1' }
    ),
    'Platform role must not automatically grant SCHOOL or WORK tenant permissions'
  );
});

const failed = results.filter((r) => !r.passed);
console.log(
  `\nCompleted ${results.length} tests: ${results.length - failed.length} passed, ${failed.length} failed.`
);

if (failed.length > 0) {
  throw new Error(
    `Access control unit tests failed (${failed.length}): ${failed
      .map((f) => f.name)
      .join(', ')}`
  );
}
