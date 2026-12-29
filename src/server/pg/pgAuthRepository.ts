import crypto from 'node:crypto';
import {
  decryptOpaqueSecret,
  encryptOpaqueSecret,
  generateMfaBackupCodes,
  generateNumericCode,
  generateOpaqueToken,
  generateTotpSecret,
  buildTotpUri,
  hashOpaqueSecret,
  hashPassword,
  isDevPreviewAuthEnabled,
  normalizeAccessCode,
  signAuthToken,
  validatePasswordStrength,
  verifyOpaqueSecret,
  verifyPassword,
  verifyTotpCode,
} from '../authCrypto.ts';
import { buildDefaultPlatformPlans } from '../entitlementEngine.ts';
import {
  ApiHttpError,
  FocusBackendService,
  OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL,
  OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE,
  OFFICIAL_ROOT_PLATFORM_OWNER_NAME,
  ROOT_REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS,
  ROOT_REMEMBER_ME_SLIDING_TTL_SECONDS,
  REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS,
  REMEMBER_ME_SLIDING_TTL_SECONDS,
} from '../focusBackend.ts';
import type { TransactionalEmailType } from '../emailService.ts';
import type { AppDomain, AppRole, PlatformPlanConfigRecord } from '../types.ts';
import type { PgRelationalContext } from './pgContext.ts';
import {
  normalizeLegacyOrgName,
  normalizeLegacyPlanName,
  rowToOrganization,
  rowToPlatformPlan,
  rowToUser,
  toIso,
  toIsoOpt,
  toNum,
  type PgRow,
} from './pgMappers.ts';
import {
  createEphemeralRelationalStore,
  emptyFocusDb,
  hydratePlatformOwnerDb,
  hydrateTenantDb,
  policyRowToPlatformSettings,
  type EmailDispatcherFn,
} from './pgRelationalStoreSync.ts';

const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCK_MINUTES = 15;
const SESSION_RENEWAL_MIN_INTERVAL_MS = 15 * 60 * 1000;

export class PgAuthRepository {
  private readonly ctx: PgRelationalContext;
  private readonly emailDispatcher?: EmailDispatcherFn;

  constructor(ctx: PgRelationalContext, options?: { emailDispatcher?: EmailDispatcherFn }) {
    this.ctx = ctx;
    this.emailDispatcher = options?.emailDispatcher;
  }

  private async dispatchEmail(
    to: string,
    type: TransactionalEmailType,
    variables: Record<string, string>
  ) {
    if (this.emailDispatcher) {
      return this.emailDispatcher({ to, type, variables });
    }
    const { sendTransactionalEmail } = await import('../emailService.ts');
    return sendTransactionalEmail({ to, type, variables });
  }

  async syncRootPlatformOwner(): Promise<{
    provisioned: boolean;
    setupRequired: boolean;
    userId?: string;
    email: string;
  }> {
    const rawPassword = process.env.ROOT_PLATFORM_OWNER_PASSWORD?.trim();
    let pwHash: string | null = null;
    if (rawPassword) {
      const check = validatePasswordStrength(rawPassword);
      if (!check.valid) {
        console.warn(
          '[FOCUS Auth] ROOT_PLATFORM_OWNER_PASSWORD is set but does not meet minimum password strength requirements; root credential provisioning skipped.'
        );
      } else {
        pwHash = hashPassword(rawPassword);
      }
    }

    const res = await this.ctx.withPublicTx((client) =>
      client.query<{
        out_user_id: string | null;
        out_email: string;
        out_provisioned: boolean;
        out_setup_required: boolean;
      }>(
        'SELECT * FROM public.auth_provision_or_sync_root_owner($1, $2, $3, $4, $5, $6)',
        [
          OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL,
          OFFICIAL_ROOT_PLATFORM_OWNER_NAME,
          OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE,
          pwHash,
          true,
          false,
        ]
      )
    );
    const row = res.rows[0];
    return {
      provisioned: Boolean(row?.out_provisioned),
      setupRequired: Boolean(row?.out_setup_required),
      userId: row?.out_user_id ?? undefined,
      email: row?.out_email ?? OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL,
    };
  }

  async getPublicBootstrap(subdomainOrOrgSlug?: string) {
    return this.ctx.withPublicTx(async (client) => {
      const [policyRes, bootRes, plansRes] = await Promise.all([
        client.query('SELECT * FROM public.auth_get_runtime_policy()'),
        client.query('SELECT * FROM public.public_get_bootstrap_config($1)', [
          subdomainOrOrgSlug ?? null,
        ]),
        client.query('SELECT * FROM public.public_get_bootstrap_plans()'),
      ]);

      const policyRow = policyRes.rows[0] as PgRow | undefined;
      const settings = policyRowToPlatformSettings(policyRow);
      const setupRequired = policyRow ? Boolean(policyRow.setup_required) : true;
      const demoAuthEnabled = isDevPreviewAuthEnabled();
      const trialEnabled = settings.trialEnabled;

      const orgs = bootRes.rows.map((r) => ({
        id: String(r.organization_id),
        domain: (r.domain as AppDomain) || 'work',
        ageGroupTier: (typeof r.age_group_tier === 'string' ? r.age_group_tier : 'university_adult') as 'university_adult',
        name: normalizeLegacyOrgName(r.organization_name),
        tagline: typeof r.tagline === 'string' ? r.tagline : '',
        logoUrl: typeof r.logo_url === 'string' ? r.logo_url : undefined,
        customSubdomain: typeof r.custom_subdomain === 'string' ? r.custom_subdomain : undefined,
        currency: String(r.currency ?? 'USD'),
        timezone: String(r.timezone ?? 'Asia/Jerusalem'),
        brandAccent: typeof r.brand_accent === 'string' ? r.brand_accent : '#1E3A5F',
        subscriptionPlan: normalizeLegacyPlanName(r.subscription_plan, 'VANTA Growth'),
        matched: Boolean(r.matched),
      }));

      const matched = orgs.find((o) => o.matched);
      const db = emptyFocusDb(settings);
      db.platformPlans = plansRes.rows.map((r) =>
        rowToPlatformPlan({
          tier: r.tier,
          name: r.name,
          monthly_price_usd: r.monthly_price_usd,
          annual_price_usd: r.annual_price_usd,
          included_seats: r.included_seats,
          max_teams: r.max_teams,
          allows_additional_seats: r.allows_additional_seats,
          per_extra_seat_usd: r.per_extra_seat_usd,
          features: r.features,
          highlights: r.highlights,
          active: r.active,
        })
      );
      if (db.platformPlans.length === 0) {
        db.platformPlans = buildDefaultPlatformPlans() as PlatformPlanConfigRecord[];
      }

      return {
        setupRequired,
        demoAuthEnabled,
        matchedOrganizationId: matched?.id,
        trialEnabled,
        trialPolicy: {
          trialEnabled,
          defaultTrialDays: settings.defaultTrialDays,
          trialDefaultPlanTier: settings.trialDefaultPlanTier,
          trialSeatLimit: settings.trialSeatLimit,
        },
        plans: db.platformPlans.length > 0 ? db.platformPlans : buildDefaultPlatformPlans(),
        organizations: orgs.map(({ matched: _m, ...rest }) => rest),
        previewAccounts: [],
      };
    });
  }

  async bootstrapInitialAdmin(input: {
    organizationName: string;
    displayName: string;
    email: string;
    password: string;
  }) {
    const orgName = (input.organizationName ?? '').trim();
    const displayName = (input.displayName ?? '').trim();
    const email = (input.email ?? '').trim().toLowerCase();
    const passwordCheck = validatePasswordStrength(input.password);

    if (orgName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_ORG_NAME', 'Company name must be at least 2 characters.');
    }
    if (displayName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Administrator name must be at least 2 characters.');
    }
    if (!email.includes('@') || email.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid administrator email.');
    }

    const allowCustom = Boolean(
      process.env.NODE_ENV === 'test' || process.env.ALLOW_CUSTOM_ROOT_BOOTSTRAP_EMAIL
    );
    if (!allowCustom && email !== OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL) {
      throw new ApiHttpError(
        403,
        'UNAUTHORIZED_ROOT_OWNER_EMAIL',
        `Initial Root Platform Owner setup is restricted strictly to the official platform owner identity (${OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL}).`
      );
    }
    if (!passwordCheck.valid) {
      throw new ApiHttpError(400, 'WEAK_PASSWORD', passwordCheck.message ?? 'Password is too weak.');
    }

    const sid = generateOpaqueToken(24);
    const orgId = 'org-platform-root';
    const userId = 'usr-root-platform-owner';
    const ttlSeconds = 7 * 86400;
    const token = signAuthToken(
      {
        sid,
        userId,
        organizationId: orgId,
        domain: 'platform',
        role: 'platform:platform_admin',
      },
      ttlSeconds
    );
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

    await this.ctx.withPublicTx((client) =>
      client.query(
        'SELECT * FROM public.auth_bootstrap_initial_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [
          orgId,
          orgName,
          userId,
          email,
          displayName,
          hashPassword(input.password),
          hashOpaqueSecret(token),
          expiresAt,
          email === OFFICIAL_ROOT_PLATFORM_OWNER_EMAIL
            ? OFFICIAL_ROOT_PLATFORM_OWNER_IDENTIFICATION_CODE
            : null,
          allowCustom,
        ]
      )
    );

    const workspace = await this.buildWorkspaceForAuthenticatedToken(token, {
      allowBillingRecovery: true,
    });
    return { token, workspace };
  }

  private computeLoginMintMac(params: {
    nonce: string;
    userId: string;
    organizationId: string;
    role: string;
    sessionHash: string;
  }): string | null {
    const secret = process.env.AUTH_DB_MINT_SECRET?.trim();
    if (!secret) return null;
    const payload = `${params.nonce}|${params.userId}|${params.organizationId}|${params.role}|${params.sessionHash}`;
    return crypto.createHmac('sha256', Buffer.from(secret, 'utf8')).update(payload, 'utf8').digest('hex');
  }

  async login(
    emailRaw: string,
    password: string,
    mfaInput?: { totpCode?: string; recoveryCode?: string; rememberMe?: boolean }
  ) {
    const email = emailRaw.trim().toLowerCase();
    if (!email || !password) {
      throw new ApiHttpError(400, 'INVALID_INPUT', 'Email and password are required.');
    }

    const beginRow = await this.ctx.withPublicTx(async (client) => {
      const res = await client.query<PgRow>(
        'SELECT * FROM public.auth_begin_login_verification_v2($1)',
        [email]
      );
      return res.rows[0] ?? null;
    });

    if (!beginRow) {
      throw new ApiHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const nowMs = Date.now();
    const lockedUntilIso = toIsoOpt(beginRow.login_locked_until);
    if (lockedUntilIso && Date.parse(lockedUntilIso) > nowMs) {
      throw new ApiHttpError(
        429,
        'ACCOUNT_LOCKED',
        'Too many failed sign-in attempts. Please wait 15 minutes or reset your password.'
      );
    }

    const status = String(beginRow.status ?? 'active');
    const mustSetPassword = Boolean(beginRow.must_set_password);
    const passwordHash = String(beginRow.password_hash ?? '');
    const passwordMatches =
      status !== 'invited' && !mustSetPassword && Boolean(passwordHash) && verifyPassword(password, passwordHash);

    if (!passwordMatches) {
      await this.ctx.withPublicTx((client) =>
        client.query('SELECT * FROM public.auth_record_login_failure($1, $2, $3)', [
          email,
          LOGIN_MAX_FAILURES,
          LOGIN_LOCK_MINUTES,
        ])
      );
      if (status === 'invited' || mustSetPassword) {
        throw new ApiHttpError(
          403,
          'PASSWORD_SETUP_REQUIRED',
          'This account has not completed invitation password setup yet.'
        );
      }
      throw new ApiHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    if (status === 'suspended') {
      throw new ApiHttpError(
        403,
        'ACCOUNT_SUSPENDED',
        'This account has been suspended by your administrator.'
      );
    }

    const role = String(beginRow.role) as AppRole;
    const domain = (String(beginRow.domain) || 'work') as AppDomain;
    const isRootSuperAdmin = Boolean(beginRow.is_root_super_admin);
    const emailVerified = Boolean(beginRow.email_verified);
    const requireEmailVerification = Boolean(beginRow.require_email_verification);
    const orgSubStatus = String(beginRow.org_subscription_status ?? 'active');
    const orgAccessBlocked = Boolean(beginRow.org_access_blocked);

    if (role !== 'platform:platform_admin') {
      if (orgAccessBlocked || orgSubStatus === 'suspended' || orgSubStatus === 'cancelled' || orgSubStatus === 'expired') {
        if (role !== 'work:owner' && role !== 'school:admin') {
          throw new ApiHttpError(
            403,
            'ORG_ACCESS_BLOCKED',
            'Your organization workspace subscription is currently restricted.'
          );
        }
      }
    }

    if (requireEmailVerification && !emailVerified && !isRootSuperAdmin) {
      throw new ApiHttpError(
        403,
        'EMAIL_VERIFICATION_REQUIRED',
        'Email verification is required before signing in. Please verify your email address.'
      );
    }

    let matchedTotpStep: number | undefined;
    let consumedBackupHash: string | undefined;
    if (Boolean(beginRow.mfa_enabled)) {
      const totpCandidate = (mfaInput?.totpCode ?? '').trim();
      const recoveryCandidate = (mfaInput?.recoveryCode ?? '').trim();
      if (!totpCandidate && !recoveryCandidate) {
        throw new ApiHttpError(
          403,
          'MFA_REQUIRED',
          'Multi-factor authentication code is required to complete sign-in.'
        );
      }

      let mfaValid = false;
      if (totpCandidate && typeof beginRow.mfa_secret_encrypted === 'string') {
        const decrypted = decryptOpaqueSecret(beginRow.mfa_secret_encrypted);
        if (decrypted) {
          const check = verifyTotpCode(decrypted, totpCandidate, {
            lastUsedStep:
              beginRow.mfa_last_used_step !== null && beginRow.mfa_last_used_step !== undefined
                ? Number(beginRow.mfa_last_used_step)
                : undefined,
          });
          if (check.valid && typeof check.matchedStep === 'number') {
            mfaValid = true;
            matchedTotpStep = check.matchedStep;
          }
        }
      } else if (recoveryCandidate) {
        const normalizedRecovery = normalizeAccessCode(recoveryCandidate);
        const hashes = Array.isArray(beginRow.mfa_backup_code_hashes)
          ? (beginRow.mfa_backup_code_hashes as string[])
          : [];
        const match = hashes.find((h) => verifyOpaqueSecret(normalizedRecovery, h));
        if (match) {
          mfaValid = true;
          consumedBackupHash = match;
        }
      }

      if (!mfaValid) {
        await this.ctx.withPublicTx((client) =>
          client.query('SELECT * FROM public.auth_record_login_failure($1, $2, $3)', [
            email,
            LOGIN_MAX_FAILURES,
            LOGIN_LOCK_MINUTES,
          ])
        );
        throw new ApiHttpError(
          401,
          'INVALID_MFA_CODE',
          'Invalid or already-used multi-factor authentication code.'
        );
      }
    }

    const rememberMe = Boolean(mfaInput?.rememberMe);
    const isRootPlatform = role === 'platform:platform_admin';
    const ttlSeconds = rememberMe
      ? isRootPlatform
        ? ROOT_REMEMBER_ME_SLIDING_TTL_SECONDS
        : REMEMBER_ME_SLIDING_TTL_SECONDS
      : 8 * 3600;
    const absSeconds = rememberMe
      ? isRootPlatform
        ? ROOT_REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS
        : REMEMBER_ME_MAX_ABSOLUTE_TTL_SECONDS
      : ttlSeconds;

    const sid = generateOpaqueToken(24);
    const userId = String(beginRow.user_id);
    const organizationId = String(beginRow.organization_id);
    const token = signAuthToken(
      {
        sid,
        userId,
        organizationId,
        domain,
        role,
      },
      ttlSeconds
    );
    const sessionHash = hashOpaqueSecret(token);
    const expiresAt = new Date(nowMs + ttlSeconds * 1000).toISOString();
    const absoluteExpiresAt = new Date(nowMs + absSeconds * 1000).toISOString();

    let mintMac: string | null = null;
    if (Boolean(beginRow.has_login_mint_key)) {
      mintMac = this.computeLoginMintMac({
        nonce: String(beginRow.challenge_nonce),
        userId,
        organizationId,
        role,
        sessionHash,
      });
      if (!mintMac) {
        throw new ApiHttpError(
          500,
          'AUTH_MINT_CONFIG_MISSING',
          'AUTH_DB_MINT_SECRET must be configured when login_mint keys are active in PostgreSQL.'
        );
      }
    }

    await this.ctx.withPublicTx((client) =>
      client.query(
        'SELECT * FROM public.auth_complete_login_session($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [
          String(beginRow.challenge_nonce),
          userId,
          sessionHash,
          mintMac,
          rememberMe,
          expiresAt,
          absoluteExpiresAt,
          matchedTotpStep ?? null,
          consumedBackupHash ?? null,
        ]
      )
    );

    const workspace = await this.buildWorkspaceForAuthenticatedToken(token, {
      allowBillingRecovery: true,
    });

    return {
      token,
      rememberMe,
      expiresAt,
      cookieMaxAgeSeconds: rememberMe ? ttlSeconds : undefined,
      workspace,
    };
  }

  async assertSessionPermitted(
    rawToken: string,
    userId: string,
    options?: { allowBillingRecovery?: boolean }
  ): Promise<void> {
    await this.ctx.withSessionTx(rawToken, async (client, sessionCtx) => {
      if (sessionCtx.userId !== userId) {
        throw new ApiHttpError(401, 'SESSION_MISMATCH', 'Session does not match token user.');
      }
      await client.query('SELECT public.auth_touch_session_activity($1)', [sessionCtx.sessionHash]);

      if (sessionCtx.role !== 'platform:platform_admin') {
        const orgRes = await client.query<{
          access_blocked: boolean;
          subscription_status: string;
        }>('SELECT access_blocked, subscription_status FROM public.organizations WHERE id = $1', [
          sessionCtx.organizationId,
        ]);
        const org = orgRes.rows[0];
        if (!org) {
          throw new ApiHttpError(401, 'ORG_MISSING', 'Organization not found.');
        }
        const blocked =
          org.access_blocked ||
          org.subscription_status === 'suspended' ||
          org.subscription_status === 'cancelled' ||
          org.subscription_status === 'expired';
        if (
          blocked &&
          !(
            options?.allowBillingRecovery &&
            (sessionCtx.role === 'work:owner' || sessionCtx.role === 'school:admin')
          )
        ) {
          throw new ApiHttpError(
            403,
            'ORG_ACCESS_BLOCKED',
            'Your organization workspace subscription is currently restricted.'
          );
        }
      }
    });
  }

  async restoreAndRenewSession(userId: string, _sid: string, currentToken: string) {
    return this.ctx.withSessionTx(currentToken, async (client, sessionCtx) => {
      if (sessionCtx.userId !== userId) {
        throw new ApiHttpError(401, 'SESSION_MISMATCH', 'Session mismatch.');
      }
      await client.query('SELECT public.auth_touch_session_activity($1)', [sessionCtx.sessionHash]);
      const workspace = await this.buildWorkspaceInTx(client, sessionCtx, {
        allowBillingRecovery: true,
      });

      const actor = workspace.currentUser;
      const rememberMe = false;
      const expiresAt = new Date(Date.now() + 8 * 3600 * 1000).toISOString();

      if (actor.role === 'platform:platform_admin' && !actor.isRootSuperAdmin) {
        // Non-root platform admin remains governed normally
      }

      return {
        token: currentToken,
        renewed: false,
        rememberMe,
        expiresAt,
        cookieMaxAgeSeconds: undefined,
        workspace,
      };
    });
  }

  async logoutSession(rawToken: string): Promise<void> {
    await this.ctx.withPublicTx((client) =>
      client.query('SELECT public.auth_revoke_session($1, $2)', [rawToken, 'user_logout'])
    );
  }

  async logoutAllSessions(rawToken: string): Promise<{ revokedCount: number }> {
    const res = await this.ctx.withSessionTx(rawToken, (client) =>
      client.query<{ auth_revoke_own_sessions: number }>(
        'SELECT public.auth_revoke_own_sessions($1)',
        ['user_logout_all']
      )
    );
    return { revokedCount: Number(res.rows[0]?.auth_revoke_own_sessions ?? 0) };
  }

  async beginMfaSetup(rawToken: string) {
    return this.ctx.withSessionTx(rawToken, async (client, sessionCtx) => {
      const userRes = await client.query<PgRow>(
        'SELECT email FROM public.users WHERE id = $1',
        [sessionCtx.userId]
      );
      const email = String(userRes.rows[0]?.email ?? 'user@focus.local');
      const secret = generateTotpSecret();
      const encrypted = encryptOpaqueSecret(secret);
      await client.query('SELECT public.auth_update_own_mfa($1, $2, NULL, NULL, NULL)', [
        'initiate',
        encrypted,
      ]);
      const otpauthUri = buildTotpUri({
        issuer: 'VANTA',
        accountEmail: email,
        secret,
      });
      return { secret, otpauthUri };
    });
  }

  async confirmMfaSetup(rawToken: string, totpCode: string) {
    return this.ctx.withSessionTx(rawToken, async (client, sessionCtx) => {
      const userRes = await client.query<PgRow>(
        'SELECT mfa_pending_secret_encrypted FROM public.users WHERE id = $1',
        [sessionCtx.userId]
      );
      const pendingEnc = userRes.rows[0]?.mfa_pending_secret_encrypted;
      if (typeof pendingEnc !== 'string') {
        throw new ApiHttpError(400, 'MFA_NOT_INITIATED', 'Begin MFA setup before confirming.');
      }
      const secret = decryptOpaqueSecret(pendingEnc);
      if (!secret) {
        throw new ApiHttpError(400, 'MFA_SECRET_INVALID', 'Pending MFA secret is corrupted.');
      }
      const check = verifyTotpCode(secret, totpCode);
      if (!check.valid || typeof check.matchedStep !== 'number') {
        throw new ApiHttpError(401, 'INVALID_MFA_CODE', 'Invalid authenticator verification code.');
      }
      const backup = generateMfaBackupCodes(8);
      await client.query(
        'SELECT public.auth_update_own_mfa($1, NULL, $2, $3::jsonb, $4)',
        ['enable', pendingEnc, JSON.stringify(backup.codeHashes), check.matchedStep]
      );
      return { enabled: true, backupCodes: backup.plaintextCodes };
    });
  }

  async disableMfa(rawToken: string, password: string, code: string) {
    return this.ctx.withSessionTx(rawToken, async (client, sessionCtx) => {
      const userRes = await client.query<PgRow>(
        'SELECT password_hash, mfa_enabled, mfa_secret_encrypted, mfa_backup_code_hashes, mfa_last_used_step FROM public.users WHERE id = $1',
        [sessionCtx.userId]
      );
      const row = userRes.rows[0];
      if (!row || !verifyPassword(password, String(row.password_hash ?? ''))) {
        throw new ApiHttpError(401, 'INVALID_PASSWORD', 'Current password verification failed.');
      }
      if (!Boolean(row.mfa_enabled)) {
        return { disabled: true };
      }
      const secret =
        typeof row.mfa_secret_encrypted === 'string'
          ? decryptOpaqueSecret(row.mfa_secret_encrypted)
          : null;
      const totpOk = secret
        ? verifyTotpCode(secret, code, {
            lastUsedStep:
              row.mfa_last_used_step !== null && row.mfa_last_used_step !== undefined
                ? Number(row.mfa_last_used_step)
                : undefined,
          }).valid
        : false;
      const hashes = Array.isArray(row.mfa_backup_code_hashes)
        ? (row.mfa_backup_code_hashes as string[])
        : [];
      const backupOk = hashes.some((h) => verifyOpaqueSecret(normalizeAccessCode(code), h));
      if (!totpOk && !backupOk) {
        throw new ApiHttpError(401, 'INVALID_MFA_CODE', 'Invalid MFA or backup code.');
      }
      await client.query('SELECT public.auth_update_own_mfa($1, NULL, NULL, NULL, NULL)', [
        'disable',
      ]);
      return { disabled: true };
    });
  }

  async requestEmailVerification(rawToken: string) {
    const verificationToken = generateOpaqueToken(24);
    const verId = `ev-${crypto.randomBytes(6).toString('hex')}`;
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const email = await this.ctx.withSessionTx(rawToken, async (client, sessionCtx) => {
      const userRes = await client.query<{ email: string; display_name: string }>(
        'SELECT email, display_name FROM public.users WHERE id = $1',
        [sessionCtx.userId]
      );
      const targetEmail = userRes.rows[0]?.email;
      if (!targetEmail) {
        throw new ApiHttpError(404, 'USER_NOT_FOUND', 'Account not found.');
      }
      await client.query('SELECT public.auth_issue_email_verification($1,$2,$3,$4)', [
        sessionCtx.userId,
        verId,
        hashOpaqueSecret(verificationToken),
        expiresAt,
      ]);
      return { email: targetEmail, displayName: userRes.rows[0]?.display_name ?? targetEmail };
    });
    const appPublicUrl = process.env.APP_PUBLIC_URL?.trim() || 'https://focus-rewards.local';
    const delivery = await this.dispatchEmail(email.email, 'email_verification', {
      displayName: email.displayName,
      verificationToken,
      verificationUrl: `${appPublicUrl}/verify-email?token=${encodeURIComponent(verificationToken)}`,
    });
    return {
      sent: true,
      deliveryMode: delivery.status,
      ...(process.env.NODE_ENV !== 'production' ? { verificationToken } : {}),
    };
  }

  async verifyEmailToken(rawVerificationToken: string): Promise<{ verified: true; email: string }> {
    const clean = rawVerificationToken.trim();
    if (!clean) {
      throw new ApiHttpError(400, 'INVALID_TOKEN', 'Verification token is required.');
    }
    const res = await this.ctx.withPublicTx((client) =>
      client.query<{ email: string }>(
        'SELECT * FROM public.auth_verify_and_consume_email_verification($1)',
        [hashOpaqueSecret(clean)]
      )
    );
    const email = res.rows[0]?.email;
    if (!email) {
      throw new ApiHttpError(400, 'INVALID_OR_EXPIRED_TOKEN', 'Email verification token is invalid or expired.');
    }
    return { verified: true, email };
  }

  async requestPasswordReset(emailRaw: string) {
    const email = emailRaw.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please provide a valid email address.');
    }
    const recoveryCode = generateNumericCode();
    const resetId = `pr-${crypto.randomBytes(6).toString('hex')}`;
    const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();

    const res = await this.ctx.withPublicTx((client) =>
      client.query<{ out_issued: boolean }>(
        'SELECT * FROM public.auth_issue_password_reset($1,$2,$3,$4,$5)',
        [email, resetId, hashOpaqueSecret(recoveryCode), expiresAt, 5]
      )
    );

    let deliveryMode: string = 'disabled';
    if (res.rows[0]?.out_issued) {
      const delivery = await this.dispatchEmail(email, 'password_recovery', {
        recoveryCode,
        expiresMinutes: '20',
      });
      deliveryMode = delivery.status;
    }

    return {
      accepted: true,
      deliveryMode,
      ...(process.env.NODE_ENV !== 'production' && res.rows[0]?.out_issued
        ? { recoveryCode }
        : {}),
    };
  }

  async resetPassword(emailRaw: string, recoveryCode: string, newPassword: string) {
    const email = emailRaw.trim().toLowerCase();
    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.valid) {
      throw new ApiHttpError(400, 'WEAK_PASSWORD', pwCheck.message ?? 'Password is too weak.');
    }
    const res = await this.ctx.withPublicTx((client) =>
      client.query<{ out_user_id: string }>(
        'SELECT * FROM public.auth_verify_and_consume_password_reset($1,$2,$3)',
        [email, hashOpaqueSecret(recoveryCode.trim()), hashPassword(newPassword)]
      )
    );
    if (!res.rows[0]?.out_user_id) {
      throw new ApiHttpError(400, 'INVALID_RECOVERY_CODE', 'Recovery code is invalid or expired.');
    }
    return { ok: true };
  }

  async register(input: {
    displayName: string;
    email: string;
    password: string;
    domain: 'school' | 'work';
    role: AppRole;
    organizationId?: string;
  }) {
    const displayName = (input.displayName ?? '').trim();
    const email = (input.email ?? '').trim().toLowerCase();
    const pwCheck = validatePasswordStrength(input.password);
    if (displayName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Full name must be at least 2 characters.');
    }
    if (!email.includes('@') || email.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
    }
    if (!pwCheck.valid) {
      throw new ApiHttpError(400, 'WEAK_PASSWORD', pwCheck.message ?? 'Password is too weak.');
    }
    const allowedRoles: AppRole[] = ['school:student', 'work:employee', 'work:customer'];
    if (!allowedRoles.includes(input.role)) {
      throw new ApiHttpError(403, 'PRIVILEGE_ESCALATION_BLOCKED', 'Self-registration is restricted to standard member roles.');
    }
    if (!input.organizationId?.trim()) {
      throw new ApiHttpError(400, 'ORG_REQUIRED', 'Organization selection is required.');
    }

    const userId = `usr-${crypto.randomBytes(6).toString('hex')}`;
    const sid = generateOpaqueToken(24);
    const token = signAuthToken(
      {
        sid,
        userId,
        organizationId: input.organizationId.trim(),
        domain: input.domain,
        role: input.role,
      },
      7 * 86400
    );
    const expiresAt = new Date(Date.now() + 7 * 86400 * 1000).toISOString();

    await this.ctx.withPublicTx((client) =>
      client.query(
        'SELECT * FROM public.auth_register_member_atomic($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
        [
          input.organizationId!.trim(),
          userId,
          email,
          displayName,
          input.role,
          hashPassword(input.password),
          hashOpaqueSecret(token),
          expiresAt,
          input.role === 'work:customer' ? 50 : 80,
          true,
          null,
          null,
          null,
        ]
      )
    );

    const workspace = await this.buildWorkspaceForAuthenticatedToken(token, {
      allowBillingRecovery: true,
    });
    return { token, workspace };
  }

  private async registerBusinessOrTrial(
    input: Record<string, unknown>,
    options: { isTrial: boolean; businessInviteSecret?: string }
  ) {
    const companyName = String(input.companyName ?? input.organizationName ?? '').trim();
    const ownerName = String(input.ownerName ?? input.displayName ?? '').trim();
    const ownerEmail = String(input.ownerEmail ?? input.email ?? '').trim().toLowerCase();
    const password = String(input.password ?? '');
    const domain = input.domain === 'school' ? 'school' : 'work';

    if (companyName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_ORG_NAME', 'Company or organization name is required.');
    }
    if (ownerName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Owner full name is required.');
    }
    if (!ownerEmail.includes('@') || ownerEmail.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'A valid work email is required.');
    }
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      throw new ApiHttpError(400, 'WEAK_PASSWORD', pwCheck.message ?? 'Password is too weak.');
    }

    let orgId = `${domain === 'school' ? 'sch' : 'wrk'}-${crypto.randomBytes(6).toString('hex')}`;
    const secretHash = options.businessInviteSecret
      ? hashOpaqueSecret(normalizeAccessCode(options.businessInviteSecret))
      : null;
    if (secretHash) {
      const invRes = await this.ctx.withPublicTx((client) =>
        client.query<PgRow>('SELECT * FROM public.auth_resolve_business_invite_by_hash($1)', [
          secretHash,
        ])
      );
      const targetOrgId = invRes.rows[0]?.target_organization_id;
      if (typeof targetOrgId === 'string' && targetOrgId.trim()) {
        orgId = targetOrgId.trim();
      }
    }

    const userId = `usr-${crypto.randomBytes(6).toString('hex')}`;
    const sid = generateOpaqueToken(24);
    const role: AppRole = domain === 'school' ? 'school:admin' : 'work:owner';
    const token = signAuthToken(
      { sid, userId, organizationId: orgId, domain, role },
      7 * 86400
    );
    const expiresAt = new Date(Date.now() + 7 * 86400 * 1000).toISOString();

    const regRes = await this.ctx.withPublicTx((client) =>
      client.query<{
        out_organization_id: string;
        out_user_id: string;
        out_subscription_id: string;
        out_role: string;
      }>(
        `SELECT * FROM public.auth_register_business_owner_atomic(
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25
        )`,
        [
          orgId,
          companyName,
          domain,
          String(input.countryCode ?? 'IL'),
          String(input.currency ?? 'USD'),
          String(input.timezone ?? 'Asia/Jerusalem'),
          userId,
          ownerName,
          ownerEmail,
          typeof input.phoneNumber === 'string' ? input.phoneNumber : null,
          hashPassword(password),
          options.isTrial,
          String(input.planTier ?? 'growth'),
          String(input.billingCycle ?? 'monthly'),
          typeof input.seatLimit === 'number' ? input.seatLimit : null,
          hashOpaqueSecret(token),
          expiresAt,
          true,
          null,
          null,
          null,
          secretHash,
          secretHash ? `bir-${crypto.randomBytes(6).toString('hex')}` : null,
          typeof input.paymentProvider === 'string' ? input.paymentProvider : null,
          typeof input.providerTransactionId === 'string' ? input.providerTransactionId : null,
        ]
      )
    );

    const actualOrgId = regRes.rows[0]?.out_organization_id ?? orgId;
    const workspace = await this.buildWorkspaceForAuthenticatedToken(token, {
      allowBillingRecovery: true,
    });
    return { token, workspace, organizationId: actualOrgId };
  }

  async registerBusinessOwner(input: Record<string, unknown>) {
    return this.registerBusinessOrTrial(input, { isTrial: false });
  }

  async startFreeTrial(input: Record<string, unknown>) {
    return this.registerBusinessOrTrial(input, { isTrial: true });
  }

  async previewInvitation(rawToken: string) {
    const clean = rawToken.trim();
    if (!clean) {
      throw new ApiHttpError(400, 'INVALID_INVITE_TOKEN', 'Invitation token is required.');
    }
    const res = await this.ctx.withPublicTx((client) =>
      client.query<PgRow>('SELECT * FROM public.auth_resolve_invitation_by_hash($1)', [
        hashOpaqueSecret(clean),
      ])
    );
    const row = res.rows[0];
    if (!row) {
      throw new ApiHttpError(404, 'INVITATION_NOT_FOUND', 'Invitation link is invalid or expired.');
    }
    const role = String(row.role) as AppRole;
    return {
      invitationId: String(row.invitation_id),
      userId: String(row.user_id ?? ''),
      email: typeof row.email === 'string' ? row.email : '',
      role,
      organizationId: String(row.organization_id),
      organizationName: typeof row.organization_name === 'string' ? row.organization_name : '',
      domain: (role.startsWith('school:') ? 'school' : 'work') as AppDomain,
      status: String(row.status),
      expiresAt: toIso(row.expires_at),
    };
  }

  async acceptInvitation(rawToken: string, password: string) {
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      throw new ApiHttpError(400, 'WEAK_PASSWORD', pwCheck.message ?? 'Password is too weak.');
    }
    const preview = await this.previewInvitation(rawToken);
    if (!preview.userId) {
      throw new ApiHttpError(404, 'INVITATION_NOT_FOUND', 'Invitation link is invalid or expired.');
    }
    const sid = generateOpaqueToken(24);
    const token = signAuthToken(
      {
        sid,
        userId: preview.userId,
        organizationId: preview.organizationId,
        domain: preview.domain,
        role: preview.role,
      },
      7 * 86400
    );
    const expiresAt = new Date(Date.now() + 7 * 86400 * 1000).toISOString();

    const accepted = await this.ctx.withPublicTx((client) =>
      client.query<{
        out_user_id: string;
        out_organization_id: string;
        out_role: string;
        out_domain: string;
      }>('SELECT * FROM public.auth_accept_invitation_with_session($1,$2,$3,$4)', [
        hashOpaqueSecret(rawToken.trim()),
        hashPassword(password),
        hashOpaqueSecret(token),
        expiresAt,
      ])
    );
    const row = accepted.rows[0];
    if (!row) {
      throw new ApiHttpError(400, 'INVITE_ACCEPT_FAILED', 'Failed to accept invitation.');
    }
    const workspace = await this.buildWorkspaceForAuthenticatedToken(token, {
      allowBillingRecovery: true,
    });
    return { token, workspace };
  }

  async previewBusinessOnboardingInvite(rawCodeOrToken: string) {
    const clean = rawCodeOrToken.trim();
    if (!clean) {
      throw new ApiHttpError(400, 'INVALID_INVITE_CODE', 'Business invitation code or token is required.');
    }
    const res = await this.ctx.withPublicTx((client) =>
      client.query<PgRow>('SELECT * FROM public.auth_resolve_business_invite_by_hash($1)', [
        hashOpaqueSecret(normalizeAccessCode(clean)),
      ])
    );
    const row = res.rows[0];
    if (!row) {
      throw new ApiHttpError(404, 'BUSINESS_INVITE_NOT_FOUND', 'Business onboarding invite not found.');
    }
    return {
      inviteId: String(row.invite_id),
      codePreview: String(row.code_preview ?? ''),
      intendedCompanyName: typeof row.intended_company_name === 'string' ? row.intended_company_name : undefined,
      intendedEmail: typeof row.intended_email === 'string' ? row.intended_email : undefined,
      targetOrganizationId: typeof row.target_organization_id === 'string' ? row.target_organization_id : undefined,
      targetOrganizationName: typeof row.target_organization_name === 'string' ? row.target_organization_name : undefined,
      planTier: typeof row.plan_tier === 'string' ? row.plan_tier : undefined,
      seatLimit: row.seat_limit !== null && row.seat_limit !== undefined ? toNum(row.seat_limit) : undefined,
      status: String(row.status),
      expiresAt: toIso(row.expires_at),
    };
  }

  async registerWithBusinessInvite(input: Record<string, unknown>) {
    const secret = String(input.inviteCode ?? input.code ?? input.token ?? '').trim();
    if (!secret) {
      throw new ApiHttpError(400, 'INVITE_CODE_REQUIRED', 'Business onboarding code or token is required.');
    }
    return this.registerBusinessOrTrial(input, {
      isTrial: false,
      businessInviteSecret: secret,
    });
  }

  async previewOrgAccessCode(rawCode: string) {
    const clean = normalizeAccessCode(rawCode);
    if (!clean) {
      throw new ApiHttpError(400, 'INVALID_ACCESS_CODE', 'Access code is required.');
    }
    const res = await this.ctx.withPublicTx((client) =>
      client.query<PgRow>('SELECT * FROM public.auth_resolve_org_access_code_by_hash($1)', [
        hashOpaqueSecret(clean),
      ])
    );
    const row = res.rows[0];
    if (!row) {
      throw new ApiHttpError(404, 'ACCESS_CODE_NOT_FOUND', 'Organization access code not found or expired.');
    }
    return {
      accessCodeId: String(row.access_code_id),
      organizationId: String(row.organization_id),
      organizationName: String(row.organization_name ?? ''),
      codePreview: String(row.code_preview ?? ''),
      label: String(row.label ?? ''),
      assignedRole: String(row.assigned_role) as AppRole,
      status: String(row.status),
      expiresAt: toIso(row.expires_at),
    };
  }

  async registerWithOrgAccessCode(input: Record<string, unknown>) {
    const rawCode = normalizeAccessCode(String(input.code ?? input.accessCode ?? ''));
    const displayName = String(input.displayName ?? '').trim();
    const email = String(input.email ?? '').trim().toLowerCase();
    const password = String(input.password ?? '');

    if (!rawCode) {
      throw new ApiHttpError(400, 'INVALID_ACCESS_CODE', 'Access code is required.');
    }
    if (displayName.length < 2) {
      throw new ApiHttpError(400, 'INVALID_NAME', 'Full name must be at least 2 characters.');
    }
    if (!email.includes('@') || email.length < 5) {
      throw new ApiHttpError(400, 'INVALID_EMAIL', 'Please provide a valid email address.');
    }
    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.valid) {
      throw new ApiHttpError(400, 'WEAK_PASSWORD', pwCheck.message ?? 'Password is too weak.');
    }

    const preview = await this.previewOrgAccessCode(rawCode);
    const userId = `usr-${crypto.randomBytes(6).toString('hex')}`;
    const sid = generateOpaqueToken(24);
    const token = signAuthToken(
      {
        sid,
        userId,
        organizationId: preview.organizationId,
        domain: 'work',
        role: preview.assignedRole,
      },
      7 * 86400
    );
    const expiresAt = new Date(Date.now() + 7 * 86400 * 1000).toISOString();

    await this.ctx.withPublicTx((client) =>
      client.query(
        'SELECT * FROM public.onboarding_redeem_org_access_code_with_session($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [
          hashOpaqueSecret(rawCode),
          `oacr-${crypto.randomBytes(6).toString('hex')}`,
          userId,
          email,
          displayName,
          hashPassword(password),
          hashOpaqueSecret(token),
          expiresAt,
          50,
        ]
      )
    );

    const workspace = await this.buildWorkspaceForAuthenticatedToken(token, {
      allowBillingRecovery: true,
    });
    return { token, workspace };
  }

  async verifySuperAdminStepUp(rawToken: string, actorId: string, password: string) {
    if (!password) {
      throw new ApiHttpError(400, 'PASSWORD_REQUIRED', 'Password is required for step-up verification.');
    }
    return this.ctx.withSessionTx(rawToken, async (client, sessionCtx) => {
      if (sessionCtx.role !== 'platform:platform_admin' || sessionCtx.userId !== actorId) {
        throw new ApiHttpError(403, 'PLATFORM_OWNER_REQUIRED', 'Platform Owner role required.');
      }
      const userRes = await client.query<PgRow>(
        'SELECT password_hash FROM public.users WHERE id = $1',
        [sessionCtx.userId]
      );
      const pwHash = String(userRes.rows[0]?.password_hash ?? '');
      if (!verifyPassword(password, pwHash)) {
        throw new ApiHttpError(401, 'STEP_UP_INVALID_PASSWORD', 'Step-up password verification failed.');
      }
      const stepUpUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      await client.query('SELECT * FROM public.auth_renew_or_step_up_session($1, NULL, $2)', [
        rawToken,
        stepUpUntil,
      ]);
      await client.query(
        'SELECT public.audit_append_authenticated_event($1, $2, $3, $4, $5, $6::jsonb, $7)',
        [
          'PLATFORM_STEP_UP_VERIFIED',
          sessionCtx.organizationId,
          sessionCtx.userId,
          'Verified Platform Owner step-up password authentication',
          'platform',
          null,
          `aud-${crypto.randomBytes(6).toString('hex')}`,
        ]
      );
      return { verified: true, stepUpVerifiedUntil: stepUpUntil };
    });
  }

  async switchPreviewRole(_role: AppRole) {
    if (!isDevPreviewAuthEnabled()) {
      throw new ApiHttpError(
        403,
        'DEMO_AUTH_DISABLED',
        'Preview role switching is disabled outside explicit development preview mode.'
      );
    }
    throw new ApiHttpError(
      403,
      'PREVIEW_SWITCH_DISABLED_IN_RELATIONAL_PG',
      'Preview role switching is disabled in hardened relational PostgreSQL mode; sign in with explicit credentials.'
    );
  }

  async buildWorkspaceForAuthenticatedToken(
    rawToken: string,
    options?: { requestedOrgId?: string; allowBillingRecovery?: boolean }
  ) {
    return this.ctx.withSessionTx(rawToken, (client, sessionCtx) =>
      this.buildWorkspaceInTx(client, sessionCtx, options)
    );
  }

  async buildWorkspaceInTx(
    client: Parameters<PgRelationalContext['withSessionTx']>[1] extends (
      c: infer C,
      ctx: infer _Ctx
    ) => unknown
      ? C
      : never,
    sessionCtx: {
      userId: string;
      organizationId: string;
      role: AppRole;
      domain: AppDomain;
      stepUpVerifiedUntil?: string;
      rawToken: string;
      sessionHash: string;
    },
    options?: { requestedOrgId?: string; allowBillingRecovery?: boolean }
  ) {
    const db =
      sessionCtx.role === 'platform:platform_admin'
        ? await hydratePlatformOwnerDb(client, sessionCtx)
        : await hydrateTenantDb(client, sessionCtx.organizationId, { sessionCtx });

    const service = new FocusBackendService(createEphemeralRelationalStore(db), {
      emailDispatcher: this.emailDispatcher,
      ephemeralRelationalMode: true,
    });
    return service.getWorkspaceForUser(sessionCtx.userId, options?.requestedOrgId, {
      allowBillingRecovery: options?.allowBillingRecovery ?? true,
    });
  }
}
