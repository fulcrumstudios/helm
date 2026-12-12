import type {
  CouncilSeatId,
  CouncilSessionRecord,
  EmergingToolEntry,
  LivingWorkflowBlueprint,
  MetaCoachPatchProposal,
  ProjectSignalBundle,
  PromptOutcomeEvent,
} from '../types/dashboard';
import { DEFAULT_AGY_BRIDGE_URL } from './agyUsageParser';

export interface MultiProviderBridgeResponse {
  collectedAt: string;
  agyStatus: string;
  codex?: {
    available: boolean;
    planType?: 'plus' | 'pro';
    subscriptionLabel?: string;
    primaryRemainingPct?: number;
    weeklyRemainingPct?: number;
    exactPrimaryResetAt?: string | null;
    exactWeeklyResetAt?: string | null;
    observedAt?: string;
    freshnessState?: 'live' | 'reset_expected' | 'stale' | 'manual';
  };
  claude?: {
    available: boolean;
    observedApiActivityUsd5h?: number;
    observedApiActivityUsd7d?: number;
    recentSessions24h?: number;
    recentSessions7d?: number;
    modelsObserved?: string[];
    lastActivityAt?: string | null;
  };
  poolsPatch?: Record<string, Record<string, unknown>>;
}

function cleanBase(bridgeUrl?: string): string {
  return (bridgeUrl?.trim() || DEFAULT_AGY_BRIDGE_URL).replace(/\/+$/, '');
}

async function fetchBridgeJson<T>(url: string, init?: RequestInit, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchMultiProviderUsageFromBridge(
  bridgeUrl?: string,
  refreshAgy = true
): Promise<MultiProviderBridgeResponse | null> {
  const base = cleanBase(bridgeUrl);
  return fetchBridgeJson<MultiProviderBridgeResponse>(
    `${base}/multi-provider-usage?refreshAgy=${refreshAgy ? '1' : '0'}`,
    { headers: { Accept: 'application/json' } },
    refreshAgy ? 12_000 : 3_000
  );
}

export async function fetchLocalProjectSignalsFromBridge(
  bridgeUrl?: string
): Promise<{ configuredCount: number; projects: ProjectSignalBundle[] } | null> {
  const base = cleanBase(bridgeUrl);
  return fetchBridgeJson<{ configuredCount: number; projects: ProjectSignalBundle[] }>(
    `${base}/project-signals`,
    { headers: { Accept: 'application/json' } },
    8_000
  );
}

export async function postOutcomeEventToBridge(
  event: PromptOutcomeEvent,
  bridgeUrl?: string
): Promise<boolean> {
  const base = cleanBase(bridgeUrl);
  const res = await fetchBridgeJson<{ ok?: boolean }>(
    `${base}/prompt-outcomes`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    },
    2_500
  );
  return Boolean(res?.ok);
}

export async function postMetaPatchToBridge(
  proposal: MetaCoachPatchProposal,
  bridgeUrl?: string
): Promise<boolean> {
  const base = cleanBase(bridgeUrl);
  const res = await fetchBridgeJson<{ ok?: boolean }>(
    `${base}/meta-review/apply`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposal }),
    },
    3_000
  );
  return Boolean(res?.ok);
}

export async function postMetaRollbackToBridge(
  version: number | undefined,
  bridgeUrl?: string
): Promise<boolean> {
  const base = cleanBase(bridgeUrl);
  const res = await fetchBridgeJson<{ ok?: boolean }>(
    `${base}/meta-review/rollback`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version }),
    },
    3_000
  );
  return Boolean(res?.ok);
}

export interface BridgeCouncilAvailability {
  checkedAt: string;
  seats: Record<
    CouncilSeatId,
    { available: boolean; modelName: string; route: string }
  >;
}

export async function fetchCouncilAvailabilityFromBridge(
  bridgeUrl?: string
): Promise<BridgeCouncilAvailability | null> {
  const base = cleanBase(bridgeUrl);
  return fetchBridgeJson<BridgeCouncilAvailability>(
    `${base}/meta-council/status`,
    { headers: { Accept: 'application/json' } },
    4_000
  );
}

export async function runHighEffortCouncilViaBridge(
  payload: {
    focusTopic: string;
    includeWebResearch: boolean;
    seats: CouncilSeatId[];
    contextSummary: string;
  },
  bridgeUrl?: string
): Promise<CouncilSessionRecord | null> {
  const base = cleanBase(bridgeUrl);
  return fetchBridgeJson<CouncilSessionRecord>(
    `${base}/meta-council/run`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    130_000
  );
}

export async function syncLivingWorkflowsToBridge(
  payload: {
    workflows: LivingWorkflowBlueprint[];
    toolRadar: EmergingToolEntry[];
    summary?: string;
  },
  bridgeUrl?: string
): Promise<boolean> {
  const base = cleanBase(bridgeUrl);
  const res = await fetchBridgeJson<{ ok?: boolean }>(
    `${base}/workflows/sync`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    3_500
  );
  return Boolean(res?.ok);
}
