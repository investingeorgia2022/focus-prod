import fs from 'node:fs';
import path from 'node:path';
import type { FocusDatabaseSchema } from './types.ts';

export interface MigrationIntegrityIssue {
  readonly severity: 'error' | 'warning';
  readonly category:
    | 'orphan_org_reference'
    | 'duplicate_id'
    | 'duplicate_email'
    | 'duplicate_payment_tx'
    | 'duplicate_invite_redemption'
    | 'missing_migration_file';
  readonly message: string;
}

export interface PostgresMigrationReadinessReport {
  readonly generatedAt: string;
  readonly readyForDryRunImport: boolean;
  readonly databaseUrlConfigured: boolean;
  readonly currentStorageEngine:
    | 'json_file_store'
    | 'postgresql_configured_not_switched'
    | 'postgresql_active';
  readonly migrationFilesFound: string[];
  readonly rowCounts: {
    organizations: number;
    users: number;
    sessions: number;
    subscriptions: number;
    subscriptionPayments: number;
    processedWebhookEvents: number;
    businessOnboardingInvites: number;
    orgAccessCodes: number;
    structures: number;
    focusSessions: number;
    rewards: number;
    redemptions: number;
    transactions: number;
    tasks: number;
    auditLogs: number;
  };
  readonly issues: MigrationIntegrityIssue[];
}

export function inspectPostgresMigrationReadiness(
  db: FocusDatabaseSchema,
  migrationsDir = path.resolve(process.cwd(), 'migrations'),
  options?: { activePostgresRuntime?: boolean }
): PostgresMigrationReadinessReport {
  const issues: MigrationIntegrityIssue[] = [];
  const migrationFilesFound: string[] = [];

  if (fs.existsSync(migrationsDir)) {
    const discovered = fs
      .readdirSync(migrationsDir)
      .filter((f) => /^\d+_.*\.sql$/i.test(f))
      .sort((a, b) => a.localeCompare(b));
    migrationFilesFound.push(...discovered);
  }

  for (const requiredFile of ['001_initial_enterprise_schema.sql', '002_row_level_security.sql']) {
    const full = path.join(migrationsDir, requiredFile);
    if (!fs.existsSync(full)) {
      issues.push({
        severity: 'error',
        category: 'missing_migration_file',
        message: `Required SQL migration file is missing: ${requiredFile}`,
      });
    }
  }

  const orgIds = new Set(db.organizations.map((o) => o.id));

  if (orgIds.size !== db.organizations.length) {
    issues.push({
      severity: 'error',
      category: 'duplicate_id',
      message: 'Duplicate organization IDs detected.',
    });
  }

  const seenEmails = new Set<string>();
  const seenUserIds = new Set<string>();
  for (const user of db.users) {
    if (seenUserIds.has(user.id)) {
      issues.push({
        severity: 'error',
        category: 'duplicate_id',
        message: `Duplicate user ID: ${user.id}`,
      });
    }
    seenUserIds.add(user.id);

    const lower = user.email.trim().toLowerCase();
    if (seenEmails.has(lower)) {
      issues.push({
        severity: 'error',
        category: 'duplicate_email',
        message: `Duplicate user email detected: ${lower}`,
      });
    }
    seenEmails.add(lower);

    if (!orgIds.has(user.organizationId)) {
      issues.push({
        severity: 'error',
        category: 'orphan_org_reference',
        message: `User ${user.id} references missing organizationId ${user.organizationId}`,
      });
    }
  }

  const seenProviderTx = new Set<string>();
  for (const pay of db.subscriptionPayments ?? []) {
    if (!orgIds.has(pay.organizationId)) {
      issues.push({
        severity: 'error',
        category: 'orphan_org_reference',
        message: `Payment ${pay.id} references missing organizationId ${pay.organizationId}`,
      });
    }
    if (pay.provider && pay.providerTransactionId) {
      const key = `${pay.provider}:${pay.providerTransactionId}`;
      if (seenProviderTx.has(key)) {
        issues.push({
          severity: 'error',
          category: 'duplicate_payment_tx',
          message: `Duplicate external payment transaction detected: ${key}`,
        });
      }
      seenProviderTx.add(key);
    }
  }

  for (const inv of db.businessOnboardingInvites ?? []) {
    const seenRedeemers = new Set<string>();
    for (const r of inv.redeemedRegistrations ?? []) {
      if (seenRedeemers.has(r.ownerUserId)) {
        issues.push({
          severity: 'error',
          category: 'duplicate_invite_redemption',
          message: `Duplicate redemption of business invite ${inv.id} by user ${r.ownerUserId}`,
        });
      }
      seenRedeemers.add(r.ownerUserId);
    }
  }

  for (const session of db.focusSessions ?? []) {
    if (!orgIds.has(session.organizationId)) {
      issues.push({
        severity: 'error',
        category: 'orphan_org_reference',
        message: `Focus session ${session.id} references missing organizationId ${session.organizationId}`,
      });
    }
  }
  for (const reward of db.storeItems ?? []) {
    if (!orgIds.has(reward.organizationId)) {
      issues.push({
        severity: 'error',
        category: 'orphan_org_reference',
        message: `Reward ${reward.id} references missing organizationId ${reward.organizationId}`,
      });
    }
  }

  const hasErrors = issues.some((i) => i.severity === 'error');
  const databaseUrlConfigured = Boolean(process.env.DATABASE_URL?.trim());
  const currentStorageEngine = options?.activePostgresRuntime
    ? 'postgresql_active'
    : databaseUrlConfigured
    ? 'postgresql_configured_not_switched'
    : 'json_file_store';

  return {
    generatedAt: new Date().toISOString(),
    readyForDryRunImport: !hasErrors,
    databaseUrlConfigured,
    currentStorageEngine,
    migrationFilesFound,
    rowCounts: {
      organizations: db.organizations.length,
      users: db.users.length,
      sessions: (db.sessions ?? []).length,
      subscriptions: (db.subscriptions ?? []).length,
      subscriptionPayments: (db.subscriptionPayments ?? []).length,
      processedWebhookEvents: (db.processedWebhookEvents ?? []).length,
      businessOnboardingInvites: (db.businessOnboardingInvites ?? []).length,
      orgAccessCodes: (db.orgAccessCodes ?? []).length,
      structures: (db.structures ?? []).length,
      focusSessions: (db.focusSessions ?? []).length,
      rewards: (db.storeItems ?? []).length,
      redemptions: (db.redemptions ?? []).length,
      transactions: (db.ledger ?? []).length,
      tasks: (db.tasks ?? []).length,
      auditLogs: (db.auditLogs ?? []).length,
    },
    issues,
  };
}
