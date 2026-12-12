import { PLAN_TIERS, isTierAtLeast } from '../data/plans';
import type {
  AccentTone,
  ClaudeSubscriptionTier,
  CodexSubscriptionTier,
  DashboardState,
  PlanTierId,
  PoolState,
} from '../types/dashboard';
import { computeCreditSummary, roundUsd } from './creditLedger';

const WEEKS_PER_MONTH = 4.33;

/**
 * Sourced external provider reference benchmarks (SemiAnalysis 2026 "What $200 a Month Buys"
 * + transparent conservative sub-tier scaling for Plus/Pro/Max).
 * Kept strictly opt-in — only included when the user enables Claude Code or OpenAI Codex.
 */
export const EXTERNAL_PROVIDER_BENCHMARKS: {
  claude: Record<ClaudeSubscriptionTier, { label: string; monthlyPriceUsd: number; monthlyCeilingUsd: number; basisNote: string }>;
  codex: Record<CodexSubscriptionTier, { label: string; monthlyPriceUsd: number; monthlyCeilingUsd: number; basisNote: string }>;
} = {
  claude: {
    pro: {
      label: 'Claude Pro ($20/mo)',
      monthlyPriceUsd: 20,
      monthlyCeilingUsd: 586,
      basisNote: 'Reference estimate (~1/20 of SemiAnalysis 2026 Claude Ultra $11,726/mo Opus 5.5 benchmark)',
    },
    max_5x: {
      label: 'Claude Max 5x ($100/mo)',
      monthlyPriceUsd: 100,
      monthlyCeilingUsd: 2930,
      basisNote: 'Reference estimate (~1/4 of SemiAnalysis 2026 Claude Ultra $11,726/mo benchmark)',
    },
    max_20x: {
      label: 'Claude Max 20x / Ultra ($200/mo)',
      monthlyPriceUsd: 200,
      monthlyCeilingUsd: 11726,
      basisNote: 'SemiAnalysis 2026 benchmark: $11,726/mo (58.6x) Claude Opus 5.5 API list value',
    },
  },
  codex: {
    plus: {
      label: 'ChatGPT Plus / Codex ($20/mo)',
      monthlyPriceUsd: 20,
      monthlyCeilingUsd: 448,
      basisNote: 'Reference estimate (~1/10 of SemiAnalysis 2026 ChatGPT Pro $4,484/mo benchmark)',
    },
    pro: {
      label: 'ChatGPT Pro / Codex ($200/mo)',
      monthlyPriceUsd: 200,
      monthlyCeilingUsd: 4484,
      basisNote: 'SemiAnalysis 2026 benchmark: $4,484/mo (22.4x) GPT-6.2 Sol / GPT-6.3 Astra API list value',
    },
  },
};

export interface TierApiBenchmarkSpec {
  /** Combined Gemini 4 Neon / frontier compute monthly API ceiling (SemiAnalysis 2026 anchor: $10,436/mo on Ultra 20x). */
  geminiComputeTotalUsd: number;
  agyGeminiUsd: number;
  geminiAppUsd: number;
  agyPartnerUsd: number;
  flowMonthlyUsd: number;
  geminiCliUsd: number;
  julesUsd: number;
  notebookLmUsd: number;
  storageRetailUsd: number;
  cloudCreditsUsd: number;
  perksAndLabsUsd: number;
}

/**
 * Transparent monthly API-list-price ceilings per Google AI subscription tier.
 *
 * Anchor: SemiAnalysis 2026 "What $200 a Month Buys" benchmark measures Google AI Ultra (20x)
 * Gemini 4 Neon usage limit at $10,436/mo (52.2x the $200 plan price) at API list prices.
 * We split that $10,436 ceiling cleanly 60/40 across Antigravity Gemini ($6,260) and Gemini App
 * ($4,176) so Gemini compute is NEVER double-counted, then add the other independent bundled
 * pools (Antigravity Claude/GPT, Flow Veo/Nano Banana, $100 Cloud API credits, 30 TB storage,
 * Gemini CLI, Jules, NotebookLM, and ecosystem perks).
 */
export const TIER_API_VALUE_BENCHMARKS: Record<PlanTierId, TierApiBenchmarkSpec> = {
  free: {
    geminiComputeTotalUsd: 40,
    agyGeminiUsd: 15,
    geminiAppUsd: 25,
    agyPartnerUsd: 0,
    flowMonthlyUsd: 0,
    geminiCliUsd: 14,
    julesUsd: 8,
    notebookLmUsd: 8,
    storageRetailUsd: 0,
    cloudCreditsUsd: 0,
    perksAndLabsUsd: 0,
  },
  ai_plus: {
    geminiComputeTotalUsd: 130,
    agyGeminiUsd: 65,
    geminiAppUsd: 65,
    agyPartnerUsd: 25,
    flowMonthlyUsd: 12,
    geminiCliUsd: 68,
    julesUsd: 15,
    notebookLmUsd: 15,
    storageRetailUsd: 2.99,
    cloudCreditsUsd: 0,
    perksAndLabsUsd: 0,
  },
  ai_pro: {
    geminiComputeTotalUsd: 522,
    agyGeminiUsd: 313,
    geminiAppUsd: 209,
    agyPartnerUsd: 150,
    flowMonthlyUsd: 60,
    geminiCliUsd: 225,
    julesUsd: 50,
    notebookLmUsd: 45,
    storageRetailUsd: 24.99,
    cloudCreditsUsd: 10,
    perksAndLabsUsd: 27.99,
  },
  ai_ultra_5x: {
    geminiComputeTotalUsd: 2609,
    agyGeminiUsd: 1565,
    geminiAppUsd: 1044,
    agyPartnerUsd: 600,
    flowMonthlyUsd: 600,
    geminiCliUsd: 338,
    julesUsd: 100,
    notebookLmUsd: 90,
    storageRetailUsd: 49.99,
    cloudCreditsUsd: 40,
    perksAndLabsUsd: 62.99,
  },
  ai_ultra_20x: {
    geminiComputeTotalUsd: 10436,
    agyGeminiUsd: 6260,
    geminiAppUsd: 4176,
    agyPartnerUsd: 2400,
    flowMonthlyUsd: 1500,
    geminiCliUsd: 450,
    julesUsd: 300,
    notebookLmUsd: 180,
    storageRetailUsd: 149.99,
    cloudCreditsUsd: 100,
    perksAndLabsUsd: 62.99,
  },
};

export interface PoolApiValueBreakdown {
  poolId: string;
  poolName: string;
  shortName: string;
  accent: AccentTone;
  monthlyCeilingUsd: number;
  cycleCeilingUsd: number;
  cycleLabel: 'wk' | 'mo' | 'day' | 'stack';
  usedCycleUsd: number;
  remainingCycleUsd: number;
  monthlyRunRateUsedUsd: number;
  untappedMonthlyUsd: number;
  utilizationPct: number;
  cardHeadline: string;
  cardSubline: string;
  basisNote: string;
}

export interface PlanApiValueSummary {
  tierId: PlanTierId;
  tierName: string;
  tierShortName: string;
  monthlyPlanPriceUsd: number;
  semiAnalysisGeminiComputeUsd: number;
  semiAnalysisMultiplier: number;
  otherPoolsMonthlyCeilingUsd: number;
  totalIncludedMonthlyCeilingUsd: number;
  totalCeilingMultiplier: number;
  realizedMonthlyPaceUsd: number;
  realizedMultiplier: number;
  untappedMonthlyValueUsd: number;
  activePoolCount: number;
  poolBreakdowns: PoolApiValueBreakdown[];
  methodologyCitation: string;
}

export function formatUsdWhole(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (safe >= 100) return `$${Math.round(safe).toLocaleString()}`;
  if (safe >= 10) return `$${safe.toFixed(0)}`;
  return `$${safe.toFixed(2)}`;
}

export function formatUsdCompact(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (safe >= 10000) return `$${(safe / 1000).toFixed(1)}k`;
  if (safe >= 1000) return `$${Math.round(safe).toLocaleString()}`;
  if (safe >= 100) return `$${Math.round(safe)}`;
  return `$${safe.toFixed(0)}`;
}

export function getTierTotalMonthlyApiCeiling(tierId: PlanTierId): number {
  const b = TIER_API_VALUE_BENCHMARKS[tierId];
  return roundUsd(
    b.agyGeminiUsd +
      b.geminiAppUsd +
      b.agyPartnerUsd +
      b.flowMonthlyUsd +
      b.geminiCliUsd +
      b.julesUsd +
      b.notebookLmUsd +
      b.storageRetailUsd +
      b.cloudCreditsUsd +
      b.perksAndLabsUsd
  );
}

function getPoolMonthlyCeiling(poolId: string, tierId: PlanTierId): number {
  const b = TIER_API_VALUE_BENCHMARKS[tierId];
  switch (poolId) {
    case 'antigravity':
      return b.agyGeminiUsd;
    case 'gemini-app':
      return b.geminiAppUsd;
    case 'antigravity-partner':
      return b.agyPartnerUsd;
    case 'google-flow':
      return b.flowMonthlyUsd;
    case 'gemini-cli':
      return b.geminiCliUsd;
    case 'jules':
      return b.julesUsd;
    case 'notebooklm':
      return b.notebookLmUsd;
    case 'google-one-storage':
      return b.storageRetailUsd;
    case 'cloud-credits':
      return b.cloudCreditsUsd;
    case 'labs-frontier':
      return b.perksAndLabsUsd;
    default:
      return 0;
  }
}

export function computePoolApiValue(
  pool: PoolState,
  state: DashboardState,
  now: Date = new Date(),
  overrideTier?: PlanTierId
): PoolApiValueBreakdown {
  const tierId = overrideTier ?? state.selectedTier;
  const isLiveState = !overrideTier || overrideTier === state.selectedTier;
  const monthlyCeilingUsd = getPoolMonthlyCeiling(pool.id, tierId);

  if (pool.id === 'openai-codex') {
    const ext = state.externalSubscriptions;
    if (!ext?.codexEnabled) {
      return {
        poolId: pool.id,
        poolName: pool.name,
        shortName: pool.shortName,
        accent: pool.accent,
        monthlyCeilingUsd: 0,
        cycleCeilingUsd: 0,
        cycleLabel: 'wk',
        usedCycleUsd: 0,
        remainingCycleUsd: 0,
        monthlyRunRateUsedUsd: 0,
        untappedMonthlyUsd: 0,
        utilizationPct: 0,
        cardHeadline: 'Enable Codex in Connected Subscriptions',
        cardSubline: 'Optional OpenAI Codex pool',
        basisNote: 'Disabled',
      };
    }
    const bench = EXTERNAL_PROVIDER_BENCHMARKS.codex[ext.codexTier ?? 'plus'];
    const weeklyCeiling = roundUsd(bench.monthlyCeilingUsd / WEEKS_PER_MONTH);
    const weeklyRemainingPct = isLiveState ? Math.max(0, Math.min(100, pool.weeklyRemainingPct)) : 100;
    const weeklyUsedPct = 100 - weeklyRemainingPct;
    const usedCycleUsd = roundUsd((weeklyUsedPct / 100) * weeklyCeiling);
    const remainingCycleUsd = roundUsd(Math.max(0, weeklyCeiling - usedCycleUsd));
    const monthlyRunRateUsedUsd = roundUsd(Math.min(bench.monthlyCeilingUsd, usedCycleUsd * WEEKS_PER_MONTH));
    return {
      poolId: pool.id,
      poolName: pool.name,
      shortName: pool.shortName,
      accent: pool.accent,
      monthlyCeilingUsd: bench.monthlyCeilingUsd,
      cycleCeilingUsd: weeklyCeiling,
      cycleLabel: 'wk',
      usedCycleUsd,
      remainingCycleUsd,
      monthlyRunRateUsedUsd,
      untappedMonthlyUsd: roundUsd(Math.max(0, bench.monthlyCeilingUsd - monthlyRunRateUsedUsd)),
      utilizationPct: Math.round(weeklyUsedPct),
      cardHeadline:
        usedCycleUsd > 0
          ? `~${formatUsdWhole(usedCycleUsd)} API used wk · ~${formatUsdWhole(remainingCycleUsd)} left`
          : `~${formatUsdWhole(remainingCycleUsd)}/wk Codex API equiv. open`,
      cardSubline: `${bench.label} · up to ${formatUsdWhole(bench.monthlyCeilingUsd)}/mo ref.`,
      basisNote: bench.basisNote,
    };
  }

  if (pool.id === 'claude-code') {
    const ext = state.externalSubscriptions;
    if (!ext?.claudeEnabled) {
      return {
        poolId: pool.id,
        poolName: pool.name,
        shortName: pool.shortName,
        accent: pool.accent,
        monthlyCeilingUsd: 0,
        cycleCeilingUsd: 0,
        cycleLabel: 'wk',
        usedCycleUsd: 0,
        remainingCycleUsd: 0,
        monthlyRunRateUsedUsd: 0,
        untappedMonthlyUsd: 0,
        utilizationPct: 0,
        cardHeadline: 'Enable Claude Code in Connected Subscriptions',
        cardSubline: 'Optional Anthropic Claude pool',
        basisNote: 'Disabled',
      };
    }
    const bench = EXTERNAL_PROVIDER_BENCHMARKS.claude[ext.claudeTier ?? 'pro'];
    const weeklyCeiling = roundUsd(bench.monthlyCeilingUsd / WEEKS_PER_MONTH);
    // Prefer observed local cost-state activity when present, never conflating it with quota %
    const observed7d = typeof pool.observedApiActivityUsd7d === 'number' ? pool.observedApiActivityUsd7d : 0;
    const weeklyRemainingPct = isLiveState ? Math.max(0, Math.min(100, pool.weeklyRemainingPct)) : 100;
    const weeklyUsedPct = 100 - weeklyRemainingPct;
    const usedCycleUsd = observed7d > 0 ? roundUsd(observed7d) : roundUsd((weeklyUsedPct / 100) * weeklyCeiling);
    const monthlyRunRateUsedUsd = roundUsd(Math.min(bench.monthlyCeilingUsd, usedCycleUsd * WEEKS_PER_MONTH));
    return {
      poolId: pool.id,
      poolName: pool.name,
      shortName: pool.shortName,
      accent: pool.accent,
      monthlyCeilingUsd: bench.monthlyCeilingUsd,
      cycleCeilingUsd: weeklyCeiling,
      cycleLabel: 'wk',
      usedCycleUsd,
      remainingCycleUsd: roundUsd(Math.max(0, weeklyCeiling - usedCycleUsd)),
      monthlyRunRateUsedUsd,
      untappedMonthlyUsd: roundUsd(Math.max(0, bench.monthlyCeilingUsd - monthlyRunRateUsedUsd)),
      utilizationPct: Math.round(weeklyUsedPct),
      cardHeadline:
        observed7d > 0
          ? `$${observed7d.toFixed(2)} observed API activity (7d) · ref. ${formatUsdWhole(bench.monthlyCeilingUsd)}/mo`
          : `~${formatUsdWhole(weeklyCeiling)}/wk Claude ref. ceiling`,
      cardSubline: `${bench.label} · separate from Antigravity 3P`,
      basisNote: bench.basisNote,
    };
  }

  if (pool.id === 'antigravity' || pool.id === 'gemini-app' || pool.id === 'antigravity-partner') {
    const weeklyCeiling = roundUsd(monthlyCeilingUsd / WEEKS_PER_MONTH);
    const weeklyRemainingPct = isLiveState ? Math.max(0, Math.min(100, pool.weeklyRemainingPct)) : 100;
    const weeklyUsedPct = 100 - weeklyRemainingPct;
    const usedCycleUsd = roundUsd((weeklyUsedPct / 100) * weeklyCeiling);
    const remainingCycleUsd = roundUsd(Math.max(0, weeklyCeiling - usedCycleUsd));
    const monthlyRunRateUsedUsd = roundUsd(Math.min(monthlyCeilingUsd, usedCycleUsd * WEEKS_PER_MONTH));
    const untappedMonthlyUsd = roundUsd(Math.max(0, monthlyCeilingUsd - monthlyRunRateUsedUsd));

    const basisNote =
      pool.id === 'antigravity-partner'
        ? 'Independent Claude Opus/Sonnet 5.5 + GPT partner pool at API list rates'
        : 'Anchored to SemiAnalysis 2026 Gemini 4 Neon API list-price ceiling ($10,436/mo combined on Ultra 20x)';

    return {
      poolId: pool.id,
      poolName: pool.name,
      shortName: pool.shortName,
      accent: pool.accent,
      monthlyCeilingUsd,
      cycleCeilingUsd: weeklyCeiling,
      cycleLabel: 'wk',
      usedCycleUsd,
      remainingCycleUsd,
      monthlyRunRateUsedUsd,
      untappedMonthlyUsd,
      utilizationPct: Math.round(weeklyUsedPct),
      cardHeadline:
        usedCycleUsd > 0
          ? `~${formatUsdWhole(usedCycleUsd)} API used wk · ~${formatUsdWhole(remainingCycleUsd)} left`
          : `~${formatUsdWhole(remainingCycleUsd)}/wk API compute open`,
      cardSubline: `Up to ${formatUsdWhole(monthlyCeilingUsd)}/mo at API list prices`,
      basisNote,
    };
  }

  if (pool.id === 'google-flow') {
    const limit = isLiveState ? pool.limit : PLAN_TIERS[tierId].flowMonthlyCredits;
    const used = isLiveState ? Math.min(limit, pool.used) : 0;
    const usedFrac = limit > 0 ? used / limit : 0;
    const usedCycleUsd = roundUsd(usedFrac * monthlyCeilingUsd);
    const remainingCycleUsd = roundUsd(Math.max(0, monthlyCeilingUsd - usedCycleUsd));

    return {
      poolId: pool.id,
      poolName: pool.name,
      shortName: pool.shortName,
      accent: pool.accent,
      monthlyCeilingUsd,
      cycleCeilingUsd: monthlyCeilingUsd,
      cycleLabel: 'mo',
      usedCycleUsd,
      remainingCycleUsd,
      monthlyRunRateUsedUsd: usedCycleUsd,
      untappedMonthlyUsd: remainingCycleUsd,
      utilizationPct: Math.round(usedFrac * 100),
      cardHeadline:
        usedCycleUsd >= 1
          ? `~${formatUsdWhole(usedCycleUsd)} used · ~${formatUsdWhole(remainingCycleUsd)} API equiv. left`
          : `~${formatUsdWhole(remainingCycleUsd)} in Veo / Nano Banana API equiv. ready`,
      cardSubline: `${limit.toLocaleString()} cr/mo (~$0.06/cr blended Veo 3.1 / Imagen list rate)`,
      basisNote: 'Blended Vertex Veo 3.1 Fast ($1.20 / 20 cr) & Nano Banana 3 API list rate',
    };
  }

  if (pool.id === 'cloud-credits') {
    const vault = computeCreditSummary(state.creditTranches, now);
    const activeUsd = isLiveState ? vault.activeBalanceUsd : monthlyCeilingUsd;
    const spentUsd = isLiveState ? vault.totalSpentUsd : 0;
    const claimedValueUsd =
      isLiveState && monthlyCeilingUsd > 0 && (vault.activeBalanceUsd > 0 || vault.totalSpentUsd > 0)
        ? monthlyCeilingUsd
        : 0;

    return {
      poolId: pool.id,
      poolName: pool.name,
      shortName: pool.shortName,
      accent: pool.accent,
      monthlyCeilingUsd,
      cycleCeilingUsd: Math.max(monthlyCeilingUsd, activeUsd),
      cycleLabel: 'stack',
      usedCycleUsd: spentUsd,
      remainingCycleUsd: activeUsd,
      monthlyRunRateUsedUsd: claimedValueUsd,
      untappedMonthlyUsd: roundUsd(Math.max(0, monthlyCeilingUsd - claimedValueUsd)),
      utilizationPct: monthlyCeilingUsd > 0 ? Math.min(100, Math.round((claimedValueUsd / monthlyCeilingUsd) * 100)) : 0,
      cardHeadline:
        activeUsd > 0
          ? `$${activeUsd.toFixed(2)} real 1:1 API cash credits ready`
          : monthlyCeilingUsd > 0
            ? `$${monthlyCeilingUsd}/mo real API cash credit grant`
            : 'No monthly Cloud credit on Free',
      cardSubline:
        monthlyCeilingUsd > 0
          ? `Stacks up to $${(monthlyCeilingUsd * 12).toLocaleString()}/yr (12-mo FIFO)`
          : 'Upgrade to Pro ($10/mo) or Ultra ($40–$100/mo)',
      basisNote: 'Exact 1:1 cash-equivalent GCP / Gemini Developer API promotional credits',
    };
  }

  if (pool.id === 'google-one-storage') {
    const spec = PLAN_TIERS[tierId];
    const usedGb = isLiveState ? pool.used : 0;
    // Storage included capacity is immediately provisioned & protects your account/family
    const realizedUsd = monthlyCeilingUsd;
    return {
      poolId: pool.id,
      poolName: pool.name,
      shortName: pool.shortName,
      accent: pool.accent,
      monthlyCeilingUsd,
      cycleCeilingUsd: monthlyCeilingUsd,
      cycleLabel: 'mo',
      usedCycleUsd: realizedUsd,
      remainingCycleUsd: 0,
      monthlyRunRateUsedUsd: realizedUsd,
      untappedMonthlyUsd: 0,
      utilizationPct: monthlyCeilingUsd > 0 ? 100 : 0,
      cardHeadline:
        monthlyCeilingUsd > 0
          ? `$${monthlyCeilingUsd.toFixed(2)}/mo standalone Google One retail value`
          : 'Free 15 GB base tier',
      cardSubline: `${Math.round(usedGb)} GB used of ${(spec.storageGb / 1024 >= 1 ? `${(spec.storageGb / 1024).toFixed(0)} TB` : `${spec.storageGb} GB`)} included`,
      basisNote: 'Google One standalone storage retail rate (e.g., 30 TB = $149.99/mo)',
    };
  }

  if (pool.id === 'labs-frontier') {
    const activatedPerksUsd = isLiveState
      ? state.perks
          .filter(
            (p) =>
              isTierAtLeast(tierId, p.minTier) &&
              p.completed &&
              p.id !== 'perk-claim-cloud' &&
              p.id !== 'perk-sweep-flow'
          )
          .reduce((acc, p) => acc + p.estimatedMonthlyValueUsd, 0)
      : 0;
    const realized = roundUsd(Math.min(monthlyCeilingUsd, activatedPerksUsd));
    const untapped = roundUsd(Math.max(0, monthlyCeilingUsd - realized));

    return {
      poolId: pool.id,
      poolName: 'Bundled Perks & Labs',
      shortName: 'Perks & Labs',
      accent: pool.accent,
      monthlyCeilingUsd,
      cycleCeilingUsd: monthlyCeilingUsd,
      cycleLabel: 'mo',
      usedCycleUsd: realized,
      remainingCycleUsd: untapped,
      monthlyRunRateUsedUsd: realized,
      untappedMonthlyUsd: untapped,
      utilizationPct: monthlyCeilingUsd > 0 ? Math.round((realized / monthlyCeilingUsd) * 100) : 0,
      cardHeadline:
        monthlyCeilingUsd > 0
          ? `$${realized.toFixed(2)}/mo active · $${untapped.toFixed(2)}/mo claimable`
          : 'Upgrade for YT Premium, Workspace AI & Labs',
      cardSubline: 'YouTube Premium Family, Home Premium, Workspace AI, Mariner & Genie 4',
      basisNote: 'Retail value of bundled subscriptions (excludes Cloud credits to avoid double-counting)',
    };
  }

  // Daily / compute numeric pools: gemini-cli, jules, notebooklm
  const dailyCeiling = roundUsd(monthlyCeilingUsd / 30);
  let usedFrac = 0;
  if (isLiveState) {
    if (pool.metering === 'dual_percent') {
      usedFrac = Math.max(0, Math.min(1, (100 - pool.weeklyRemainingPct) / 100));
    } else if (pool.limit > 0) {
      usedFrac = Math.max(0, Math.min(1, pool.used / pool.limit));
    }
  }
  const usedCycleUsd = roundUsd(
    pool.metering === 'dual_percent'
      ? usedFrac * (monthlyCeilingUsd / WEEKS_PER_MONTH)
      : usedFrac * dailyCeiling
  );
  const monthlyRunRateUsedUsd = roundUsd(usedFrac * monthlyCeilingUsd);
  const untappedMonthlyUsd = roundUsd(Math.max(0, monthlyCeilingUsd - monthlyRunRateUsedUsd));

  return {
    poolId: pool.id,
    poolName: pool.name,
    shortName: pool.shortName,
    accent: pool.accent,
    monthlyCeilingUsd,
    cycleCeilingUsd: pool.metering === 'dual_percent' ? roundUsd(monthlyCeilingUsd / WEEKS_PER_MONTH) : dailyCeiling,
    cycleLabel: pool.metering === 'dual_percent' ? 'wk' : 'day',
    usedCycleUsd,
    remainingCycleUsd: roundUsd(
      Math.max(
        0,
        (pool.metering === 'dual_percent' ? monthlyCeilingUsd / WEEKS_PER_MONTH : dailyCeiling) -
          usedCycleUsd
      )
    ),
    monthlyRunRateUsedUsd,
    untappedMonthlyUsd,
    utilizationPct: Math.round(usedFrac * 100),
    cardHeadline: `Up to ${formatUsdWhole(monthlyCeilingUsd)}/mo API value included`,
    cardSubline:
      usedCycleUsd > 0
        ? `~${formatUsdWhole(monthlyRunRateUsedUsd)}/mo pace active`
        : `${formatUsdWhole(monthlyCeilingUsd)}/mo headroom untouched`,
    basisNote: 'Estimated at standard Gemini Developer API token & TTS list rates',
  };
}

const VALUE_POOL_IDS = [
  'antigravity',
  'gemini-app',
  'antigravity-partner',
  'google-flow',
  'gemini-cli',
  'jules',
  'notebooklm',
  'google-one-storage',
  'cloud-credits',
  'labs-frontier',
] as const;

export function computePlanApiValueSummary(
  state: DashboardState,
  now: Date = new Date(),
  overrideTier?: PlanTierId
): PlanApiValueSummary {
  const tierId = overrideTier ?? state.selectedTier;
  const spec = PLAN_TIERS[tierId];
  const bench = TIER_API_VALUE_BENCHMARKS[tierId];

  const monthlyPlanPriceUsd =
    !overrideTier && state.customMonthlyPriceUsd !== null
      ? state.customMonthlyPriceUsd
      : state.billingCycle === 'annual' && spec.annualPriceUsd !== null
        ? roundUsd(spec.annualPriceUsd / 12)
        : spec.monthlyPriceUsd;

  const externalPoolsToInclude: string[] = [];
  let externalMonthlyPriceUsd = 0;
  let externalMonthlyCeilingUsd = 0;
  if (!overrideTier && state.externalSubscriptions?.codexEnabled) {
    externalPoolsToInclude.push('openai-codex');
    const cBench = EXTERNAL_PROVIDER_BENCHMARKS.codex[state.externalSubscriptions.codexTier ?? 'plus'];
    externalMonthlyPriceUsd += cBench.monthlyPriceUsd;
    externalMonthlyCeilingUsd += cBench.monthlyCeilingUsd;
  }
  if (!overrideTier && state.externalSubscriptions?.claudeEnabled) {
    externalPoolsToInclude.push('claude-code');
    const aBench = EXTERNAL_PROVIDER_BENCHMARKS.claude[state.externalSubscriptions.claudeTier ?? 'pro'];
    externalMonthlyPriceUsd += aBench.monthlyPriceUsd;
    externalMonthlyCeilingUsd += aBench.monthlyCeilingUsd;
  }

  const combinedMonthlyPlanPriceUsd = roundUsd(monthlyPlanPriceUsd + externalMonthlyPriceUsd);

  const poolBreakdowns: PoolApiValueBreakdown[] = [...VALUE_POOL_IDS, ...externalPoolsToInclude]
    .map((poolId) => {
    const pool = state.pools[poolId];
    if (pool) {
      return computePoolApiValue(pool, state, now, overrideTier);
    }
    const ceiling = getPoolMonthlyCeiling(poolId, tierId);
    return {
      poolId,
      poolName: poolId,
      shortName: poolId,
      accent: 'blue' as AccentTone,
      monthlyCeilingUsd: ceiling,
      cycleCeilingUsd: ceiling,
      cycleLabel: 'mo' as const,
      usedCycleUsd: 0,
      remainingCycleUsd: ceiling,
      monthlyRunRateUsedUsd: 0,
      untappedMonthlyUsd: ceiling,
      utilizationPct: 0,
      cardHeadline: `Up to ${formatUsdWhole(ceiling)}/mo`,
      cardSubline: 'Included with plan',
      basisNote: 'Published API list-price estimate',
    };
  })
    .filter((b) => b.monthlyCeilingUsd > 0)
    .sort((a, b) => b.monthlyCeilingUsd - a.monthlyCeilingUsd);

  const totalIncludedMonthlyCeilingUsd = roundUsd(
    getTierTotalMonthlyApiCeiling(tierId) + externalMonthlyCeilingUsd
  );
  const semiAnalysisGeminiComputeUsd = bench.geminiComputeTotalUsd;
  const otherPoolsMonthlyCeilingUsd = roundUsd(
    Math.max(0, totalIncludedMonthlyCeilingUsd - semiAnalysisGeminiComputeUsd)
  );
  const realizedMonthlyPaceUsd = roundUsd(
    poolBreakdowns.reduce((acc, b) => acc + b.monthlyRunRateUsedUsd, 0)
  );
  const untappedMonthlyValueUsd = roundUsd(
    Math.max(0, totalIncludedMonthlyCeilingUsd - realizedMonthlyPaceUsd)
  );

  const denom = combinedMonthlyPlanPriceUsd > 0 ? combinedMonthlyPlanPriceUsd : 1;
  const semiAnalysisMultiplier =
    monthlyPlanPriceUsd > 0
      ? Math.round((semiAnalysisGeminiComputeUsd / monthlyPlanPriceUsd) * 10) / 10
      : 0;
  const totalCeilingMultiplier =
    combinedMonthlyPlanPriceUsd > 0
      ? Math.round((totalIncludedMonthlyCeilingUsd / denom) * 10) / 10
      : 0;
  const realizedMultiplier =
    combinedMonthlyPlanPriceUsd > 0
      ? Math.round((realizedMonthlyPaceUsd / denom) * 10) / 10
      : 0;

  return {
    tierId,
    tierName: spec.name,
    tierShortName: spec.shortName,
    monthlyPlanPriceUsd: combinedMonthlyPlanPriceUsd,
    semiAnalysisGeminiComputeUsd,
    semiAnalysisMultiplier,
    otherPoolsMonthlyCeilingUsd,
    totalIncludedMonthlyCeilingUsd,
    totalCeilingMultiplier,
    realizedMonthlyPaceUsd,
    realizedMultiplier,
    untappedMonthlyValueUsd,
    activePoolCount: poolBreakdowns.length,
    poolBreakdowns,
    methodologyCitation:
      'Gemini 4 Neon compute ceiling ($10,436/mo · 52.2x on Ultra 20x) anchored to SemiAnalysis 2026 API list-price benchmarks, split cleanly across Antigravity Gemini & Gemini App with zero double-counting, plus Flow Veo/Nano Banana, separate Claude/GPT 3P compute, $100 Cloud API credits, 30 TB storage, CLI/Jules/NotebookLM & bundled perks.',
  };
}
