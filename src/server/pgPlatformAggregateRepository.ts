import type { QueryResultRow } from 'pg';
import {
  withVerifiedSessionTransaction,
  type VerifiedContextPool,
} from './pgVerifiedSessionContext.ts';

export type PlatformAggregateRow = QueryResultRow & Record<string, unknown>;

export interface PlatformOwnerDashboardData {
  organizationCommercialUsage: PlatformAggregateRow[];
  dashboardAggregates: PlatformAggregateRow[];
  entitlementUsageAggregates: PlatformAggregateRow[];
  readinessMetrics: PlatformAggregateRow[];
}

/**
 * Read-only ROOT dashboard repository.
 *
 * All data comes from the narrowly scoped SECURITY DEFINER aggregate RPCs.
 * It deliberately does not query employee, focus-session, reward, or other
 * tenant-operational tables directly. The verified session claim and every
 * RPC execute on the same checked-out client and transaction.
 */
export async function loadPlatformOwnerDashboard(
  pool: VerifiedContextPool,
  rawSessionToken: string,
): Promise<PlatformOwnerDashboardData> {
  return withVerifiedSessionTransaction(pool, rawSessionToken, async (client, identity) => {
    if (identity.role !== 'platform:platform_admin' || identity.domain !== 'platform') {
      throw new Error('Platform Owner role required.');
    }

    const commercial = await client.query<PlatformAggregateRow>(
      'SELECT * FROM public.platform_get_org_commercial_usage($1)',
      [15],
    );
    const dashboard = await client.query<PlatformAggregateRow>(
      'SELECT * FROM public.platform_get_dashboard_aggregates($1)',
      [15],
    );
    const entitlements = await client.query<PlatformAggregateRow>(
      'SELECT * FROM public.platform_get_entitlement_usage_aggregates()',
    );
    const readiness = await client.query<PlatformAggregateRow>(
      'SELECT * FROM public.platform_get_readiness_metrics()',
    );

    return {
      organizationCommercialUsage: commercial.rows,
      dashboardAggregates: dashboard.rows,
      entitlementUsageAggregates: entitlements.rows,
      readinessMetrics: readiness.rows,
    };
  });
}
