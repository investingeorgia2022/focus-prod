# Stage 2B.9.12 — Legacy-to-Relational Authentication Bridge Assessment

Status: assessment complete; no runtime cutover.

## Scope inspected

Read-only inspection of the current branch implementation:
- `server.ts`: active `POST /api/auth/login`, `GET /api/auth/session`, `requireAuth`, logout routes.
- `src/server/focusBackend.ts`: legacy login, session permission checks, session restoration/renewal, logout, and workspace construction.
- `src/server/pgRelationalLogin.ts`: isolated relational login orchestration and production password/TOTP verifier.
- `src/server/pgRelationalAuthSession.ts`, `pgRelationalSessionLifecycle.ts`, `pgVerifiedSessionContext.ts`, and `pgPersistentStore.ts`.

## Confirmed current behavior

1. The active `POST /api/auth/login` still calls `FocusBackendService.login()`. It does not call `authenticateWithRelationalDatabase()`.
2. Legacy login reads the user/password/MFA data from the JSONB-backed snapshot, tracks lockout state in the process-local `loginFailures` Map, then creates a session and returns a workspace from that same snapshot store.
3. `requireAuth` verifies the signed token, then calls `service.assertSessionPermitted()`. That check reads the legacy `sessions` and `users` collections from the snapshot store.
4. `GET /api/auth/session` calls `service.restoreAndRenewSession()`; this updates the legacy session, may issue a renewed JWT, and builds the workspace from legacy state.
5. Logout and logout-all also mutate legacy session records.
6. The relational login adapter already reuses the application's password hash and encrypted TOTP secret formats. It verifies TOTP replay position and passes the matched TOTP step or consumed backup-code hash to the database session-creation function, where consumption is intended to be committed atomically.
7. The relational adapter accepts lockout callbacks, but no persistent PostgreSQL lockout implementation is currently wired. The active legacy lockout map is process-local and is not shared across multiple server instances.
8. PostgreSQL's existing snapshot store still hydrates and persists the whole `FocusDatabaseSchema` JSONB payload. It is not a relational workspace repository.

## Cutover blockers

A direct route switch now would create split-brain authentication:
- A relational session would be minted in PostgreSQL, while `requireAuth` would look for that session in the JSONB snapshot and reject it.
- Even if the session check were bypassed, workspace construction still reads JSONB users, organizations, subscriptions, entitlements, and operational collections.
- Session renewal and logout would update a different session store than the relational login path.
- The relational login's injected lockout hooks are not yet backed by durable, concurrency-safe PostgreSQL state.
- The active Express application currently exposes the snapshot-backed database object, not a dedicated relational auth pool to request handlers. Verified-claim functions must run on the exact same checked-out connection and transaction as every protected SQL operation; initializing a claim on another pooled connection is unsafe.

## Required implementation sequence

1. **Durable login throttling:** add PostgreSQL-backed, concurrency-safe account lockout/failure tracking with bounded retention, generic failure responses, and tests for concurrent attempts and lockout expiry. Wire it into the relational login adapter.
2. **Relational session authorization:** expose a narrowly scoped request-time auth repository/pool and implement one verified transaction that initializes the database claim, validates the session/user/org state, and returns the authoritative identity. Do not perform claim initialization on a separate connection.
3. **Relational session lifecycle:** route renew, logout, and logout-all through the verified relational session functions, with parity tests for normal sessions, Remember Me, ROOT limits, revoked sessions, and expired sessions.
4. **Workspace compatibility repository:** implement the minimum relational reads needed to construct the same workspace response and enforce tenant/role boundaries. Do not fall back to unrestricted JSONB data for authenticated operational records.
5. **HTTP integration behind an explicit feature flag:** run parity/integration tests for login, MFA, recovery codes, email verification, invitations, suspension, billing recovery, workspace, session restore, and logout. Keep the flag off by default until PostgreSQL 16 integration tests prove the complete path.
6. **Retire snapshot auth only after parity:** remove legacy auth reads/writes only after production migration and rollback strategy are independently reviewed.

## Acceptance criteria

- No route is switched in this assessment.
- No migration or production database was executed.
- No live server was accessed or deployed.
- The next implementation slice should be durable PostgreSQL login throttling, followed by verified request authorization; not a partial Express route cutover.

