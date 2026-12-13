# FOCUS Multi-Organization & Tenant Architecture

## 1. Organization Types

FOCUS uses a shared base organization model (`BaseOrganization<TType>`) partitioned into three explicit types:

1. **Schools (`type: 'school'`)** — `SchoolOrganization`, mapped to access domain `'school'` (FOCUS SCHOOL).
2. **Companies (`type: 'company'`)** — `CompanyOrganization`, mapped to access domain `'work'` (FOCUS WORK).
3. **Platform Administration (`type: 'platform'`)** — `PlatformOrganization`, mapped to access domain `'platform'` (FOCUS PLATFORM).

Every organization entity includes:
- `id`: Unique organization identifier.
- `type`: `'school' | 'company' | 'platform'`.
- `name`: Organization display name.
- `countryCode`: Uppercase ISO 3166-1 alpha-2 code (e.g., `'IL'`, `'GE'`, `'US'`).
- `status`: `'active' | 'inactive' | 'pending' | 'archived'`.
- `settings`: `OrganizationSettings` (`defaultLocale`, `supportedLocales`, `timezone`, `rtlEnabled`).
- `createdAt`: ISO 8601 timestamp with timezone.

## 2. Organization-Scoped Data Access Principles

Every tenant-owned record implements `OrganizationScopedResource`, carrying `organizationId`, `organizationType`, and `domain`.

Three non-negotiable isolation boundaries are enforced by `src/platform/organizations/isolation.ts` and `src/platform/access/evaluator.ts`:

1. **School-to-School Isolation**: A `SchoolOrganization` with ID `school-a` can never read or write resources owned by `school-b`.
2. **Company-to-Company Isolation**: A `CompanyOrganization` with ID `company-a` can never read or write resources owned by `company-b`.
3. **Product Line Separation (SCHOOL vs WORK)**: A `school` organization can never access `company` / `work` resources, and a `company` organization can never access `school` resources — even if IDs collide.
4. **Platform Governance Boundary**: `platform` administration entities operate strictly in the `platform` domain and do not implicitly receive tenant `school` or `work` data access.

## 3. Future Backend Integration

`src/platform/organizations/contracts.ts` defines `OrganizationRepository` and `TenantDataGateway<TRecord>`. Every `TenantDataGateway` operation requires an explicit `AccessScopeContext` (`toAccessScopeContext(org)`), ensuring future database/API adapters enforce tenant scoping at the query boundary.
