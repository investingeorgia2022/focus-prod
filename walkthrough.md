# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 10

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Production Demo Auth Exposure | `server.ts`, `src/server/seedData.ts`, `src/server/focusBackend.ts` | 405, 593, 2232 | `/api/auth/switch-preview` and seeded demo personas were accessible without a strict production off-switch. | Critical | Fixed | Gated preview auth and seeded accounts behind `isDevPreviewAuthEnabled()` (`NODE_ENV !== 'production' && ENABLE_DEV_PREVIEW_AUTH === 'true'`) and hid all role-switcher UI when disabled. |
| Recovery Code Leakage & Weak Handling | `src/server/focusBackend.ts`, `src/components/focus-ui/AuthPortalModal.tsx` | 2540, 2594 | Password reset responses returned a plaintext recovery code preview and lacked strict attempt lockouts. | Critical | Fixed | Removed `recoveryCodePreview` from responses/UI, generated codes via CSPRNG stored as SHA-256 hashes, added per-account/IP rate limits, 15-minute expiration, and a 5-attempt lockout cap. |
| Stateless Non-Revocable Tokens | `src/server/focusBackend.ts`, `server.ts`, `src/server/authCrypto.ts` | 1853, 277, 167 | Signed auth tokens remained valid until expiration even after logout, password reset, suspension, or role changes. | High | Fixed | Implemented persisted server-side sessions (`db.sessions`) keyed by `sid` with immediate revocation on logout, password reset, user suspension/deletion, role change, and org suspension/cancellation. |
| Missing/Predictable Signing Secret | `src/server/authCrypto.ts` | 25, 56 | Tokens could rely on fallback or weak signing secrets in production deployments. | Critical | Fixed | Added `validateAuthSessionSecret` and `assertAuthConfiguration` to fail startup in `NODE_ENV=production` unless `AUTH_SESSION_SECRET` is configured with 32+ high-entropy non-placeholder characters. |
| Hardcoded Default Passwords | `src/server/focusBackend.ts`, `src/components/views/SubscriptionManagementView.tsx`, `src/components/views/AdminControlCenterView.tsx` | 2452, 5451 | Newly provisioned admins and employees received a hardcoded shared password (`FocusDemo2026!`). | Critical | Fixed | Eliminated all hardcoded passwords; added single-use SHA-256-hashed invitation tokens (72h TTL) via `/api/auth/invitations/*` plus one-time first-run platform setup (`/api/auth/bootstrap-admin`). |
| Missing Brute-Force, Header & CSRF Protections | `server.ts`, `src/server/focusBackend.ts`, `src/services/focusApiClient.ts` | 96, 144, 190 | Auth endpoints lacked IP/account lockouts, security headers, and strict cross-origin CSRF validation. | High | Fixed | Added IP rate limiters, 5-failure account lockout, iframe-compatible security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`), and strict Origin/Referer/`X-Requested-With` CSRF validation. |
| Suspended Org Self-Reactivation | `src/server/focusBackend.ts` | 8897 | Organization owners could invoke self-service reactivation paths after suspension or cancellation without platform-owner approval. | High | Fixed | Blocked non-platform admins from reactivating or mutating suspended/cancelled organizations (`ORG_SUSPENDED_PLATFORM_APPROVAL_REQUIRED`). |
| CSV Formula Injection | `src/server/focusBackend.ts`, `server.ts` | 106, 7232, 959 | Exported team, user, and organization fields beginning with `=`, `+`, `-`, `@`, tab, or CR could execute spreadsheet formulas. | Medium | Fixed | Neutralized formula-prefixed CSV cells with a leading apostrophe via `sanitizeCsvCell` and sanitized export `Content-Disposition` filenames. |
| Endpoint RBAC, Privilege Escalation & Org Isolation | `src/server/focusBackend.ts` | 5480, 5690, 4569 | Privileged role assignment and cross-organization lookups required consistent enforcement across all admin/teacher/owner routes. | High | Fixed | Enforced `PRIVILEGE_ESCALATION_DENIED` on elevated role assignment/modification and strict `CROSS_ORG_DENIED` scoping across users, structures, tasks, analytics, redemptions, and exports. |
| Public Admin & Credential Shortcuts | `src/components/focus-ui/AuthPortalModal.tsx`, `src/context/FocusAppContext.tsx`, `src/App.tsx` | — | Unauthenticated screens exposed demo credentials, prefilled admin emails, and automatic employee auto-login. | High | Fixed | Removed demo autofills and automatic demo login; added `UnauthenticatedWorkspaceGate` directing first-run deployments to Initial Setup and invited users to Sign In or Accept Invite. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Signing Key & Entropy Enforcement | `src/server/authCrypto.ts` | Validates secret length (>= 32 chars), distinct character count, and rejects predictable placeholder fragments before starting Express in production. |
| Password & Token Hashing | `src/server/authCrypto.ts` | User passwords use `crypto.scryptSync` with random 16-byte salts and `timingSafeEqual`; invite tokens and recovery codes are CSPRNG-generated and stored as SHA-256 hashes verified in constant time. |
| Server-Side Session Validation | `server.ts`, `src/server/focusBackend.ts` | `requireAuth` checks HMAC signature, expiration, persisted `sid` session status, user status, and active org subscription state on every authenticated request. |
| Cross-Origin Mutation Guard | `server.ts` | Rejects cross-origin `POST`/`PATCH`/`DELETE` requests to `/api/*` (`CSRF_ORIGIN_DENIED`) and requires `Origin`/Referer match or explicit `X-Requested-With` header for cookie-backed mutations. |
| Security Dependency Note | `package.json` (`bun.lock`) | `bun audit` found 3 advisories solely in build-time dev dependency chain `vite-plugin-pwa > workbox-build > glob` (`cross-spawn`, `glob`, `minimatch`); none affect runtime production request handling. |

## PoC Verification

### Unauthenticated Preview Switch Bypass Blocked in Production
#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Development Auth Bypass |
| Impact | Critical |
| Affected File | `server.ts:405`, `src/server/focusBackend.ts:2232` |
| Test Scenario | `POST /api/auth/switch-preview` with `{ "role": "platform:platform_admin" }` when `ENABLE_DEV_PREVIEW_AUTH=false` or `NODE_ENV=production` |

#### How It Was Fixed
Preview switching and demo database seeding are gated behind `isDevPreviewAuthEnabled()`, which explicitly requires `NODE_ENV !== 'production'` and `ENABLE_DEV_PREVIEW_AUTH === 'true'`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client sends `POST /api/auth/switch-preview` to `server.ts:405`. | Request enters route handler |
| 2 | Handler evaluates `if (!isDevPreviewAuthEnabled())` (`server.ts:407`, `authCrypto.ts:82`). | Returns `false` when disabled or in production |
| 3 | Throws `ApiHttpError(403, 'DEMO_AUTH_DISABLED', ...)` (`server.ts:408`). | **Handled Safely (`403 Forbidden`)** |

#### Conclusion
**Fix Verified** - Verified in automated HTTP test (`securityLockdown.test.ts`), confirming empty user store and `403 DEMO_AUTH_DISABLED` when preview auth is off.

---

### Password Recovery Enumeration, Code Leakage & Brute-Force Protection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Token Exposure & Missing Rate/Attempt Limits |
| Impact | Critical |
| Affected File | `src/server/focusBackend.ts:2540`, `src/server/focusBackend.ts:2594` |
| Test Scenario | Request reset for existing & non-existent emails via `/api/auth/forgot-password`, then replay 6 invalid recovery codes at `/api/auth/reset-password`, followed by a valid reset while an active session exists |

#### How It Was Fixed
Recovery codes are generated with `crypto.randomInt`, stored only as SHA-256 digests (`hashOpaqueSecret`), omitted from all HTTP responses, uniform across existing/missing accounts, capped at 5 wrong guesses, and revoke all prior user sessions upon reset.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `/api/auth/forgot-password` hits `recoveryRateLimiter` (`server.ts:197`) and `requestPasswordReset` (`focusBackend.ts:2540`). | Identical generic response returned with no `recoveryCodePreview` field |
| 2 | 5 wrong codes at `/api/auth/reset-password` increment `record.attempts` (`focusBackend.ts:2632`). | Returns `400 INVALID_RESET_CODE` |
| 3 | 6th attempt reaches `record.attempts >= record.maxAttempts` (`focusBackend.ts:2621`). | Returns `429 RESET_ATTEMPTS_EXCEEDED` |
| 4 | Valid code reset completes (`focusBackend.ts:2653`) and calls `revokeUserSessionsInDb`, then a prior session token requests `/api/workspace`. | **Handled Safely (`401 SESSION_REVOKED`)** |

#### Conclusion
**Fix Verified** - Verified in `securityLockdown.test.ts` including across a full server restart against the persisted JSON store.

---

### Suspended Organization Self-Reactivation & Cross-Org Escalation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Access Control & Tenant Isolation |
| Impact | High |
| Affected File | `src/server/focusBackend.ts:8897`, `src/server/focusBackend.ts:5480`, `src/server/focusBackend.ts:5690` |
| Test Scenario | Org A owner attempts self-reactivation via `POST /api/business/subscription/action`; Org B owner calls `PATCH /api/admin/users/:empId` targeting an Org A employee; Org A admin attempts to create a `platform:platform_admin` account |

#### How It Was Fixed
`performBusinessSubscriptionAction` blocks non-platform admins from reactivating or mutating suspended/cancelled organizations, `adminCreateUser`/`adminUpdateUser` reject privilege escalation, and cross-organization IDs are rejected with `CROSS_ORG_DENIED`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Org A owner posts `{ action: "reactivate" }` to `/api/business/subscription/action` (`server.ts:1092`). | Enters `performBusinessSubscriptionAction` (`focusBackend.ts:8897`) |
| 2 | `!isPlatformAdmin(actor.role)` check fails on `reactivate` and suspended/cancelled state (`focusBackend.ts:8933`, `8972`). | Rejects with `403 ORG_SUSPENDED_PLATFORM_APPROVAL_REQUIRED` |
| 3 | Org B owner patches Org A user; Org A admin requests `platform:platform_admin`. | **Handled Safely (`403 CROSS_ORG_DENIED` / `403 PRIVILEGE_ESCALATION_DENIED`)** |

#### Conclusion
**Fix Verified** - Verified end-to-end in `securityLockdown.test.ts` across active session revocation, suspended login refusal, and platform-owner approval restoration.

---

### CSV Formula Injection & Cross-Origin Request Forgery
#### Summary
| Field | Value |
|---|---|
| Issue Type | Formula Injection & Missing CSRF Origin Check |
| Impact | Medium / High |
| Affected File | `src/server/focusBackend.ts:106`, `server.ts:144` |
| Test Scenario | Create team named `=CMD("calc")` and export `/api/admin/export?format=csv`; send state-changing `POST /api/auth/login` with spoofed `Origin: https://attacker.example.com` |

#### How It Was Fixed
`sanitizeCsvCell` prefixes dangerous leading characters (`=`, `+`, `-`, `@`, tab, CR, including after leading whitespace/BOM) with `'`, and `/api` middleware verifies `Origin`/`Referer` host headers on all mutating routes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Cross-origin `POST` hits `/api` CSRF middleware (`server.ts:144`). | Host mismatch triggers `403 CSRF_ORIGIN_DENIED` |
| 2 | Authenticated CSV export passes `s.name` (`=CMD("calc")`) through `sanitizeCsvCell` (`focusBackend.ts:106`, `7279`). | **Handled Safely (`"'=CMD(""calc"")"` emitted in CSV)** |

#### Conclusion
**Fix Verified** - Verified via HTTP assertions in `securityLockdown.test.ts` confirming formula neutralization and `CSRF_ORIGIN_DENIED`.
