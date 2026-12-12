import type { ExtensionPoolId, ExtensionPoolObservation } from '../../extension/src/parsers';
import { PLAN_TIERS } from '../data/plans';
import type { DashboardState } from '../types/dashboard';
import { computeCreditSummary } from './creditLedger';
import { analyzePoolBalance } from './loadBalancer';

const VALID_EXT_POOL_IDS = new Set<ExtensionPoolId>([
  'google-flow',
  'gemini-app',
  'jules',
  'notebooklm',
  'cloud-credits',
  'claude-code',
  'openai-codex',
]);

export interface ValidatedExtensionTelemetry {
  version: string;
  sentAt: string;
  observations: ExtensionPoolObservation[];
}

export function validateExtensionTelemetryMessage(
  rawData: unknown
): ValidatedExtensionTelemetry | null {
  if (!rawData || typeof rawData !== 'object') return null;
  const msg = rawData as Record<string, unknown>;
  if (msg.type !== 'POOLDECK_EXT_TELEMETRY_V1') return null;
  if (!msg.observations || typeof msg.observations !== 'object') return null;

  const observations: ExtensionPoolObservation[] = [];
  for (const [key, raw] of Object.entries(msg.observations as Record<string, unknown>)) {
    if (!VALID_EXT_POOL_IDS.has(key as ExtensionPoolId)) continue;
    if (!raw || typeof raw !== 'object') continue;
    const obs = raw as Record<string, unknown>;
    if (obs.poolId !== key) continue;
    const capturedAt =
      typeof obs.capturedAt === 'string' && !Number.isNaN(Date.parse(obs.capturedAt))
        ? new Date(obs.capturedAt).toISOString()
        : null;
    if (!capturedAt) continue;

    const clean: ExtensionPoolObservation = {
      poolId: key as ExtensionPoolId,
      capturedAt,
      surfaceHost: typeof obs.surfaceHost === 'string' ? obs.surfaceHost.slice(0, 64) : '',
      confidence: obs.confidence === 'high' ? 'high' : 'medium',
      summary: typeof obs.summary === 'string' ? obs.summary.slice(0, 140) : key,
    };

    if (typeof obs.remaining === 'number' && Number.isFinite(obs.remaining) && obs.remaining >= 0 && obs.remaining <= 250_000) {
      clean.remaining = Math.round(obs.remaining);
    }
    if (typeof obs.used === 'number' && Number.isFinite(obs.used) && obs.used >= 0 && obs.used <= 250_000) {
      clean.used = Math.round(obs.used);
    }
    if (typeof obs.limit === 'number' && Number.isFinite(obs.limit) && obs.limit > 0 && obs.limit <= 250_000) {
      clean.limit = Math.round(obs.limit);
    }
    if (
      typeof obs.primaryRemainingPct === 'number' &&
      Number.isFinite(obs.primaryRemainingPct) &&
      obs.primaryRemainingPct >= 0 &&
      obs.primaryRemainingPct <= 100
    ) {
      clean.primaryRemainingPct = Math.round(obs.primaryRemainingPct);
    }
    if (
      typeof obs.weeklyRemainingPct === 'number' &&
      Number.isFinite(obs.weeklyRemainingPct) &&
      obs.weeklyRemainingPct >= 0 &&
      obs.weeklyRemainingPct <= 100
    ) {
      clean.weeklyRemainingPct = Math.round(obs.weeklyRemainingPct);
    }
    if (typeof obs.secondaryUsed === 'number' && Number.isFinite(obs.secondaryUsed) && obs.secondaryUsed >= 0 && obs.secondaryUsed <= 60) {
      clean.secondaryUsed = Math.round(obs.secondaryUsed);
    }
    if (typeof obs.exactPrimaryResetAt === 'string' && !Number.isNaN(Date.parse(obs.exactPrimaryResetAt))) {
      clean.exactPrimaryResetAt = new Date(obs.exactPrimaryResetAt).toISOString();
    }
    if (typeof obs.exactWeeklyResetAt === 'string' && !Number.isNaN(Date.parse(obs.exactWeeklyResetAt))) {
      clean.exactWeeklyResetAt = new Date(obs.exactWeeklyResetAt).toISOString();
    }
    if (typeof obs.resetHintText === 'string') {
      clean.resetHintText = obs.resetHintText.slice(0, 80);
    }
    if (
      typeof obs.activePromoUsd === 'number' &&
      Number.isFinite(obs.activePromoUsd) &&
      obs.activePromoUsd >= 0 &&
      obs.activePromoUsd <= 10_000
    ) {
      clean.activePromoUsd = Math.round(obs.activePromoUsd * 100) / 100;
    }
    if (
      obs.prepayBalanceUsd === null ||
      (typeof obs.prepayBalanceUsd === 'number' &&
        Number.isFinite(obs.prepayBalanceUsd) &&
        obs.prepayBalanceUsd >= -500 &&
        obs.prepayBalanceUsd <= 10_000)
    ) {
      clean.prepayBalanceUsd =
        obs.prepayBalanceUsd === null ? null : Math.round(obs.prepayBalanceUsd * 100) / 100;
    }
    if (obs.apiBillingMode === 'prepay_ai_studio' || obs.apiBillingMode === 'postpay_gcp') {
      clean.apiBillingMode = obs.apiBillingMode;
    }
    observations.push(clean);
  }

  return {
    version: typeof msg.version === 'string' ? msg.version.slice(0, 16) : '2.0.0',
    sentAt:
      typeof msg.sentAt === 'string' && !Number.isNaN(Date.parse(msg.sentAt))
        ? msg.sentAt
        : new Date().toISOString(),
    observations,
  };
}

/**
 * Posts a strictly non-sensitive summary back to the PoolDeck Chrome Extension content bridge
 * so the toolbar mini-HUD & icon badge stay synced with Antigravity, Cloud Vault, and Balance Score.
 */
export function broadcastSummaryToExtension(
  state: DashboardState,
  unverifiedGapCount = 0,
  now: Date = new Date()
): void {
  if (typeof window === 'undefined') return;
  const vault = computeCreditSummary(state.creditTranches, now);
  const balance = analyzePoolBalance(state, now);
  const flow = state.pools['google-flow'];
  const coolest = balance.coldPools[0]?.shortName ?? balance.healthyPools[0]?.shortName ?? null;

  window.postMessage(
    {
      type: 'POOLDECK_WEB_SUMMARY_V1',
      summary: {
        updatedAt: now.toISOString(),
        tierName: PLAN_TIERS[state.selectedTier]?.shortName ?? 'Google AI',
        agyGemini5h: state.pools['antigravity']?.primaryRemainingPct ?? null,
        agyGeminiWk: state.pools['antigravity']?.weeklyRemainingPct ?? null,
        agyPartnerWk: state.pools['antigravity-partner']?.weeklyRemainingPct ?? null,
        flowRemaining: flow ? Math.max(0, Math.round(flow.limit - flow.used)) : null,
        flowLimit: flow ? Math.round(flow.limit) : null,
        cloudBalanceUsd: Math.round(vault.activeBalanceUsd),
        balanceScore: balance.balanceScore,
        coolestPoolName: coolest,
        unverifiedGapCount,
      },
    },
    window.location.origin
  );
}

export function requestExtensionSyncNow(): void {
  if (typeof window === 'undefined') return;
  window.postMessage({ type: 'POOLDECK_REQUEST_EXT_SYNC' }, window.location.origin);
}
