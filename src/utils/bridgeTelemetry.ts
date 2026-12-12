import { getMonthString } from '../data/plans';
import type { DashboardState, PoolDepletionFlag } from '../types/dashboard';
import { DEFAULT_AGY_BRIDGE_URL, isAllowedLocalBridgeUrl } from './agyUsageParser';
import { computeCreditSummary } from './creditLedger';

export interface LocalBridgeTelemetryState {
  schemaVersion: number;
  updatedAt: string | null;
  selectedTier: string;
  billingDayOfMonth: number;
  pools: Record<
    string,
    {
      id?: string;
      name?: string;
      shortName?: string;
      metering?: string;
      officialUrl?: string;
      visible?: boolean;
      unit?: string;
      primaryRemainingPct?: number;
      weeklyRemainingPct?: number;
      used?: number;
      limit?: number;
      exactPrimaryResetAt?: string | null;
      exactWeeklyResetAt?: string | null;
      verifiedSource?: string | null;
      lastVerifiedAt?: string | null;
      lastUpdatedAt?: string;
    }
  >;
  creditVault?: {
    activeBalanceUsd: number;
    unclaimedUsd: number;
    expiringSoonUsd: number;
    currentMonthClaimed: boolean;
  };
  poolFlags?: Record<string, PoolDepletionFlag>;
  agentLogs?: Array<{
    id: string;
    timestamp: string;
    poolId: string;
    label: string;
    delta: number;
    source: string;
  }>;
}

/**
 * Builds a compact, strictly secret-free telemetry snapshot from DashboardState
 * suitable for syncing to the optional local loopback bridge (`~/.pooldeck/live-state.json`).
 */
export function buildSanitizedBridgeSnapshot(
  state: DashboardState,
  now: Date = new Date()
): LocalBridgeTelemetryState {
  const vault = computeCreditSummary(state.creditTranches, now);
  const currentMonth = getMonthString(now);
  const currentMonthClaimed = state.creditTranches.some(
    (t) => t.grantMonth === currentMonth && t.source === 'monthly_grant' && t.claimed
  );

  const pools: LocalBridgeTelemetryState['pools'] = {};
  for (const [id, p] of Object.entries(state.pools)) {
    pools[id] = {
      id: p.id,
      name: p.name,
      shortName: p.shortName,
      metering: p.metering,
      officialUrl: p.officialUrl,
      visible: p.visible,
      unit: p.unit,
      primaryRemainingPct: p.primaryRemainingPct,
      weeklyRemainingPct: p.weeklyRemainingPct,
      used: p.used,
      limit: p.limit,
      exactPrimaryResetAt: p.exactPrimaryResetAt ?? null,
      exactWeeklyResetAt: p.exactWeeklyResetAt ?? null,
      verifiedSource: p.verifiedSource ?? null,
      lastVerifiedAt: p.lastVerifiedAt ?? null,
      lastUpdatedAt: p.lastUpdatedAt,
    };
  }

  return {
    schemaVersion: 2,
    updatedAt: now.toISOString(),
    selectedTier: state.selectedTier,
    billingDayOfMonth: state.billingDayOfMonth,
    pools,
    creditVault: {
      activeBalanceUsd: vault.activeBalanceUsd,
      unclaimedUsd: vault.unclaimedUsd,
      expiringSoonUsd: vault.expiringSoonUsd,
      currentMonthClaimed,
    },
    poolFlags: state.poolFlags ?? {},
  };
}

/**
 * Best-effort loopback sync with `agy-bridge.mjs` v2 (`/pool-telemetry`).
 * Never throws on offline bridge; returns merged bridge state when reachable.
 */
export async function syncLocalBridgeTelemetry(
  state: DashboardState,
  bridgeUrl: string = DEFAULT_AGY_BRIDGE_URL
): Promise<LocalBridgeTelemetryState | null> {
  const cleanUrl = (bridgeUrl || DEFAULT_AGY_BRIDGE_URL).trim().replace(/\/+$/, '');
  if (!isAllowedLocalBridgeUrl(cleanUrl)) return null;

  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), 1400);
  try {
    // First pull any fresh MCP agent flags/logs before pushing our web view
    const getResp = await fetch(`${cleanUrl}/pool-telemetry`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: ctrl.signal,
    });
    if (!getResp.ok) return null;
    const remote = (await getResp.json()) as LocalBridgeTelemetryState;

    const payload = buildSanitizedBridgeSnapshot(state);
    // Preserve remote MCP depletion flags so pushing web state never erases an agent's 402 alert
    payload.poolFlags = {
      ...(state.poolFlags ?? {}),
      ...(remote.poolFlags ?? {}),
    };

    const postResp = await fetch(`${cleanUrl}/pool-telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!postResp.ok) return remote;
    const saved = (await postResp.json()) as { state?: LocalBridgeTelemetryState };
    return saved.state ?? remote;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}
