import { describe, expect, it, vi } from 'vitest';
import {
  loadPlatformOwnerDashboard,
  type PlatformAggregateRow,
} from '../pgPlatformAggregateRepository.ts';
import type {
  VerifiedContextClient,
  VerifiedContextPool,
} from '../pgVerifiedSessionContext.ts';

function createPool(identity: {
  userId: string;
  organizationId: string;
  role: string;
  domain: string;
  stepUpVerifiedUntil: null;
}) {
  const calls: Array<{ text: string; values?: unknown[] }> = [];
  const client: VerifiedContextClient = {
    query: vi.fn(async (text: string, values?: unknown[]) => {
      calls.push({ text, values });
      if (text === 'SELECT user_id, organization_id, role, domain, step_up_verified_until FROM public.auth_init_session_context($1)') {
        return { rows: [{
          user_id: identity.userId,
          organization_id: identity.organizationId,
          role: identity.role,
          domain: identity.domain,
          step_up_verified_until: identity.stepUpVerifiedUntil,
        }] } as never;
      }
      return { rows: [{ marker: text } as PlatformAggregateRow] } as never;
    }),
    release: vi.fn(),
  };
  const pool: VerifiedContextPool = { connect: vi.fn(async () => client) };
  return { pool, client, calls };
}

describe('loadPlatformOwnerDashboard', () => {
  it('loads only approved aggregate RPCs on the verified session transaction client', async () => {
    const { pool, client, calls } = createPool({
      userId: 'root-user',
      organizationId: 'org-platform-root',
      role: 'platform:platform_admin',
      domain: 'platform',
      stepUpVerifiedUntil: null,
    });

    const result = await loadPlatformOwnerDashboard(pool, 'a-valid-session-token-123');

    expect(result.organizationCommercialUsage).toHaveLength(1);
    expect(result.dashboardAggregates).toHaveLength(1);
    expect(result.entitlementUsageAggregates).toHaveLength(1);
    expect(result.readinessMetrics).toHaveLength(1);
    expect(calls.map((call) => call.text)).toEqual([
      'BEGIN',
      'SELECT user_id, organization_id, role, domain, step_up_verified_until FROM public.auth_init_session_context($1)',
      'SELECT * FROM public.platform_get_org_commercial_usage($1)',
      'SELECT * FROM public.platform_get_dashboard_aggregates($1)',
      'SELECT * FROM public.platform_get_entitlement_usage_aggregates()',
      'SELECT * FROM public.platform_get_readiness_metrics()',
      'COMMIT',
    ]);
    expect(pool.connect).toHaveBeenCalledTimes(1);
    expect(client.release).toHaveBeenCalledWith(false);
    expect(calls.some((call) => /FROM public\.(users|focus_sessions|focus_events|rewards|redemptions)\b/i.test(call.text))).toBe(false);
  });

  it('rejects a non-platform identity before issuing any aggregate query', async () => {
    const { pool, client, calls } = createPool({
      userId: 'business-owner',
      organizationId: 'org-a',
      role: 'work:owner',
      domain: 'work',
      stepUpVerifiedUntil: null,
    });

    await expect(loadPlatformOwnerDashboard(pool, 'a-valid-session-token-123'))
      .rejects.toThrow('Platform Owner role required.');

    expect(calls.map((call) => call.text)).toEqual([
      'BEGIN',
      'SELECT user_id, organization_id, role, domain, step_up_verified_until FROM public.auth_init_session_context($1)',
      'ROLLBACK',
    ]);
    expect(client.release).toHaveBeenCalledWith(false);
  });

  it('does not run aggregate SQL when verified session initialization fails', async () => {
    const client: VerifiedContextClient = {
      query: vi.fn(async (text: string) => {
        if (text === 'BEGIN') return { rows: [] } as never;
        throw new Error('INVALID_OR_EXPIRED_SESSION');
      }),
      release: vi.fn(),
    };
    const pool: VerifiedContextPool = { connect: vi.fn(async () => client) };

    await expect(loadPlatformOwnerDashboard(pool, 'a-valid-session-token-123'))
      .rejects.toThrow('INVALID_OR_EXPIRED_SESSION');

    expect(client.query).toHaveBeenCalledTimes(3);
    expect(client.query).toHaveBeenNthCalledWith(3, 'ROLLBACK');
    expect(client.release).toHaveBeenCalledWith(false);
  });
});
