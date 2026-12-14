import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { QueryResult, QueryResultRow } from 'pg';
import {
  loadPlatformOwnerDashboard,
  type PlatformAggregateRow,
} from '../pgPlatformAggregateRepository.ts';
import type {
  VerifiedContextClient,
  VerifiedContextPool,
} from '../pgVerifiedSessionContext.ts';

const contextSql = 'SELECT user_id, organization_id, role, domain, step_up_verified_until FROM public.auth_init_session_context($1)';

function createPool(identity: {
  userId: string;
  organizationId: string;
  role: string;
  domain: string;
  stepUpVerifiedUntil: null;
}) {
  const calls: Array<{ text: string; values?: unknown[] }> = [];
  const client: VerifiedContextClient = {
    async query<T extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]) {
      calls.push({ text, values });
      const rows = text === contextSql
        ? [{
            user_id: identity.userId,
            organization_id: identity.organizationId,
            role: identity.role,
            domain: identity.domain,
            step_up_verified_until: identity.stepUpVerifiedUntil,
          }]
        : [{ marker: text }];
      return { rows, rowCount: rows.length } as unknown as QueryResult<T>;
    },
    release() {},
  };
  const pool: VerifiedContextPool = { async connect() { return client; } };
  return { pool, client, calls };
}

describe('Stage 2B.9.5 — platform aggregate repository', () => {
  it('loads only approved aggregate RPCs on the verified session transaction client', async () => {
    const fixture = createPool({
      userId: 'root-user',
      organizationId: 'org-platform-root',
      role: 'platform:platform_admin',
      domain: 'platform',
      stepUpVerifiedUntil: null,
    });

    const result = await loadPlatformOwnerDashboard(fixture.pool, 'a-valid-session-token-123');

    assert.equal(result.organizationCommercialUsage.length, 1);
    assert.equal(result.dashboardAggregates.length, 1);
    assert.equal(result.entitlementUsageAggregates.length, 1);
    assert.equal(result.readinessMetrics.length, 1);
    assert.deepEqual(fixture.calls.map((call) => call.text), [
      'BEGIN',
      contextSql,
      'SELECT * FROM public.platform_get_org_commercial_usage($1)',
      'SELECT * FROM public.platform_get_dashboard_aggregates($1)',
      'SELECT * FROM public.platform_get_entitlement_usage_aggregates()',
      'SELECT * FROM public.platform_get_readiness_metrics()',
      'COMMIT',
    ]);
    assert.deepEqual(fixture.calls[1]?.values, ['a-valid-session-token-123']);
    assert.equal(fixture.calls.some((call) => /FROM public\\.(users|focus_sessions|focus_events|rewards|redemptions)\\b/i.test(call.text)), false);
  });

  it('rejects a non-platform identity before issuing any aggregate query', async () => {
    const fixture = createPool({
      userId: 'business-owner',
      organizationId: 'org-a',
      role: 'work:owner',
      domain: 'work',
      stepUpVerifiedUntil: null,
    });

    await assert.rejects(
      loadPlatformOwnerDashboard(fixture.pool, 'a-valid-session-token-123'),
      /Platform Owner role required/,
    );
    assert.deepEqual(fixture.calls.map((call) => call.text), [
      'BEGIN',
      contextSql,
      'ROLLBACK',
    ]);
  });

  it('rolls back and issues no aggregate SQL when session initialization fails', async () => {
    const calls: string[] = [];
    const client: VerifiedContextClient = {
      async query<T extends QueryResultRow = QueryResultRow>(text: string) {
        calls.push(text);
        if (text === contextSql) throw new Error('INVALID_OR_EXPIRED_SESSION');
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      },
      release() {},
    };
    const pool: VerifiedContextPool = { async connect() { return client; } };

    await assert.rejects(
      loadPlatformOwnerDashboard(pool, 'a-valid-session-token-123'),
      /INVALID_OR_EXPIRED_SESSION/,
    );
    assert.deepEqual(calls, ['BEGIN', contextSql, 'ROLLBACK']);
  });
});
