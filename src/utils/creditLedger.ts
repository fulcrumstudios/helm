import {
  PLAN_TIERS,
  TIER_ORDER,
  buildExpiryIsoForMonth,
  isTierAtLeast,
} from '../data/plans';
import type { CreditTranche, DashboardState, PlanTierId } from '../types/dashboard';

const DAY_MS = 24 * 60 * 60 * 1000;

export function roundUsd(value: number): number {
  return Math.round(value * 100) / 100;
}

export function createMonthlyTranche(
  grantMonth: string,
  grantedUsd: number,
  source: CreditTranche['source'] = 'monthly_grant',
  note?: string,
  claimed = true
): CreditTranche {
  return {
    id: `tranche-${grantMonth}-${Math.random().toString(36).slice(2, 7)}`,
    grantMonth,
    grantedUsd: roundUsd(grantedUsd),
    spentUsd: 0,
    expiresAt: buildExpiryIsoForMonth(grantMonth),
    claimed,
    source,
    note,
  };
}

export interface TrancheView extends CreditTranche {
  remainingUsd: number;
  daysUntilExpiry: number;
  status: 'unclaimed' | 'active' | 'expiring_soon' | 'depleted' | 'expired';
}

export interface CreditVaultSummary {
  activeBalanceUsd: number;
  unclaimedUsd: number;
  totalGrantedClaimedUsd: number;
  totalSpentUsd: number;
  totalExpiredUnusedUsd: number;
  expiringSoonUsd: number;
  expiringSoonCount: number;
  trancheViews: TrancheView[];
}

export function computeCreditSummary(
  tranches: CreditTranche[],
  now: Date = new Date(),
  expiringThresholdDays = 60
): CreditVaultSummary {
  const nowMs = now.getTime();
  let activeBalanceUsd = 0;
  let unclaimedUsd = 0;
  let totalGrantedClaimedUsd = 0;
  let totalSpentUsd = 0;
  let totalExpiredUnusedUsd = 0;
  let expiringSoonUsd = 0;
  let expiringSoonCount = 0;

  const sorted = [...tranches].sort(
    (a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt)
  );

  const trancheViews: TrancheView[] = sorted.map((t) => {
    const remainingUsd = roundUsd(Math.max(0, t.grantedUsd - t.spentUsd));
    const expiresMs = Date.parse(t.expiresAt);
    const daysUntilExpiry = Math.ceil((expiresMs - nowMs) / DAY_MS);
    const isExpired = expiresMs < nowMs;

    let status: TrancheView['status'];
    if (!t.claimed) {
      status = isExpired ? 'expired' : 'unclaimed';
      if (!isExpired) unclaimedUsd = roundUsd(unclaimedUsd + remainingUsd);
    } else if (remainingUsd <= 0) {
      status = 'depleted';
      totalGrantedClaimedUsd = roundUsd(totalGrantedClaimedUsd + t.grantedUsd);
      totalSpentUsd = roundUsd(totalSpentUsd + t.spentUsd);
    } else if (isExpired) {
      status = 'expired';
      totalGrantedClaimedUsd = roundUsd(totalGrantedClaimedUsd + t.grantedUsd);
      totalSpentUsd = roundUsd(totalSpentUsd + t.spentUsd);
      totalExpiredUnusedUsd = roundUsd(totalExpiredUnusedUsd + remainingUsd);
    } else {
      totalGrantedClaimedUsd = roundUsd(totalGrantedClaimedUsd + t.grantedUsd);
      totalSpentUsd = roundUsd(totalSpentUsd + t.spentUsd);
      activeBalanceUsd = roundUsd(activeBalanceUsd + remainingUsd);
      if (daysUntilExpiry <= expiringThresholdDays) {
        status = 'expiring_soon';
        expiringSoonUsd = roundUsd(expiringSoonUsd + remainingUsd);
        expiringSoonCount += 1;
      } else {
        status = 'active';
      }
    }

    return {
      ...t,
      remainingUsd,
      daysUntilExpiry,
      status,
    };
  });

  return {
    activeBalanceUsd,
    unclaimedUsd,
    totalGrantedClaimedUsd,
    totalSpentUsd,
    totalExpiredUnusedUsd,
    expiringSoonUsd,
    expiringSoonCount,
    trancheViews,
  };
}

export interface FifoSpendResult {
  tranches: CreditTranche[];
  appliedFromCreditsUsd: number;
  outOfPocketUsd: number;
}

/**
 * Applies API / GCP spend in strict FIFO order (earliest expiring claimed & unexpired tranche first).
 */
export function applySpendFifo(
  tranches: CreditTranche[],
  spendUsd: number,
  now: Date = new Date()
): FifoSpendResult {
  const cleanSpend = roundUsd(Math.max(0, spendUsd));
  if (cleanSpend === 0) {
    return { tranches, appliedFromCreditsUsd: 0, outOfPocketUsd: 0 };
  }

  const nowMs = now.getTime();
  const indexed = tranches.map((t, idx) => ({ t: { ...t }, idx }));

  const eligible = indexed
    .filter(
      ({ t }) =>
        t.claimed &&
        Date.parse(t.expiresAt) >= nowMs &&
        roundUsd(t.grantedUsd - t.spentUsd) > 0
    )
    .sort((a, b) => Date.parse(a.t.expiresAt) - Date.parse(b.t.expiresAt));

  let remainingToCharge = cleanSpend;
  let appliedFromCreditsUsd = 0;

  for (const item of eligible) {
    if (remainingToCharge <= 0) break;
    const avail = roundUsd(item.t.grantedUsd - item.t.spentUsd);
    const take = roundUsd(Math.min(avail, remainingToCharge));
    item.t.spentUsd = roundUsd(item.t.spentUsd + take);
    remainingToCharge = roundUsd(remainingToCharge - take);
    appliedFromCreditsUsd = roundUsd(appliedFromCreditsUsd + take);
  }

  const updated = new Array<CreditTranche>(tranches.length);
  for (const item of indexed) {
    updated[item.idx] = item.t;
  }

  return {
    tranches: updated,
    appliedFromCreditsUsd,
    outOfPocketUsd: roundUsd(remainingToCharge),
  };
}

export interface PlanRoiBreakdown {
  effectiveMonthlyCostUsd: number;
  cloudCreditsMonthlyValueUsd: number;
  activatedPerksValueUsd: number;
  unclaimedPerksValueUsd: number;
  storageEquivalentValueUsd: number;
  flowCreditsValueUsd: number;
  totalRealizedMonthlyValueUsd: number;
  coveragePct: number;
  netMonthlyDeltaUsd: number;
  recommendedTier: PlanTierId;
  recommendationReason: string;
}

function estimateStorageRetailMonthlyUsd(usedGb: number): number {
  if (usedGb <= 15) return 0;
  if (usedGb <= 200) return 2.99;
  if (usedGb <= 2048) return 9.99;
  if (usedGb <= 5120) return 24.99;
  if (usedGb <= 10240) return 49.99;
  if (usedGb <= 20480) return 99.99;
  return 149.99;
}

export function calculatePlanRoi(
  state: DashboardState,
  now: Date = new Date()
): PlanRoiBreakdown {
  const spec = PLAN_TIERS[state.selectedTier];
  const effectiveMonthlyCostUsd = roundUsd(
    state.customMonthlyPriceUsd !== null
      ? state.customMonthlyPriceUsd
      : state.billingCycle === 'annual' && spec.annualPriceUsd !== null
        ? spec.annualPriceUsd / 12
        : spec.monthlyPriceUsd
  );

  // Cloud credit monthly value (counts if claimed in current month or actively stacking)
  const vault = computeCreditSummary(state.creditTranches, now);
  const hasClaimedRecent = state.creditTranches.some((t) => t.claimed && t.grantedUsd > 0);
  const cloudCreditsMonthlyValueUsd =
    spec.cloudMonthlyCreditUsd > 0 && (hasClaimedRecent || vault.activeBalanceUsd > 0)
      ? spec.cloudMonthlyCreditUsd
      : 0;

  // Activated vs unclaimed perks (excluding cloud credit perk to avoid double-counting)
  let activatedPerksValueUsd = 0;
  let unclaimedPerksValueUsd = 0;
  for (const perk of state.perks) {
    if (!isTierAtLeast(state.selectedTier, perk.minTier)) continue;
    if (perk.id === 'perk-claim-cloud' || perk.id === 'perk-sweep-flow') continue;
    if (perk.completed) {
      activatedPerksValueUsd = roundUsd(activatedPerksValueUsd + perk.estimatedMonthlyValueUsd);
    } else {
      unclaimedPerksValueUsd = roundUsd(unclaimedPerksValueUsd + perk.estimatedMonthlyValueUsd);
    }
  }

  const storagePool = state.pools['google-one-storage'];
  const storageEquivalentValueUsd = estimateStorageRetailMonthlyUsd(storagePool?.used ?? 0);

  const flowPool = state.pools['google-flow'];
  const flowUsed = flowPool?.used ?? 0;
  // Conservative creative value estimate (~$0.0025 per Flow credit used, capped at $65/mo)
  const flowCreditsValueUsd = roundUsd(Math.min(65, flowUsed * 0.0025));

  const totalRealizedMonthlyValueUsd = roundUsd(
    cloudCreditsMonthlyValueUsd +
      activatedPerksValueUsd +
      storageEquivalentValueUsd +
      flowCreditsValueUsd
  );

  const coveragePct =
    effectiveMonthlyCostUsd <= 0
      ? 100
      : Math.min(250, Math.round((totalRealizedMonthlyValueUsd / effectiveMonthlyCostUsd) * 100));

  const netMonthlyDeltaUsd = roundUsd(totalRealizedMonthlyValueUsd - effectiveMonthlyCostUsd);

  // Tier Fit Advisor based on observed storage, Flow burn, heavy agent usage, and Cloud credit demand
  const usedStorageGb = storagePool?.used ?? 0;
  const heavyCompute =
    (state.pools['antigravity']?.weeklyRemainingPct ?? 100) < 50 ||
    (state.pools['gemini-app']?.weeklyRemainingPct ?? 100) < 50;

  let recommendedTier: PlanTierId = state.selectedTier;
  let recommendationReason = `Your ${spec.shortName} plan fits your current usage profile well.`;

  if (usedStorageGb > 20480 || flowUsed > 10000 || (heavyCompute && state.selectedTier === 'ai_ultra_20x')) {
    recommendedTier = 'ai_ultra_20x';
    recommendationReason =
      'High storage (>20 TB), heavy Flow creative burn (>10k credits), or intense weekly frontier compute justifies Ultra 20x.';
  } else if (usedStorageGb > 5120 || flowUsed > 1000 || state.pools['labs-frontier']?.entitlements?.some((e) => e.id === 'ent-genie' && e.available && state.selectedTier !== 'ai_pro')) {
    recommendedTier = usedStorageGb > 20480 ? 'ai_ultra_20x' : 'ai_ultra_5x';
    recommendationReason =
      state.selectedTier === 'ai_ultra_20x' && flowUsed <= 10000 && usedStorageGb <= 20480 && !heavyCompute
        ? 'Your logged Flow, storage, and weekly compute fit comfortably inside Ultra 5x — downgrading could save $100/mo unless you need 20x bursts or $100/mo API credits.'
        : 'Storage >5 TB, Flow burn >1,000 credits, or Ultra Labs perks point toward Ultra 5x as the sweet spot.';
  } else if (usedStorageGb > 400 || flowUsed > 200 || spec.cloudMonthlyCreditUsd > 0) {
    recommendedTier = 'ai_pro';
    recommendationReason =
      state.selectedTier === 'ai_pro'
        ? 'AI Pro hits the sweet spot: 5 TB storage, 5h Antigravity refills, $10/mo Cloud credits, and Workspace AI for $19.99/mo.'
        : 'Based on current logged volume, AI Pro ($19.99/mo) covers your storage, Flow, and 5h Antigravity cadence at much lower cost.';
  } else if (usedStorageGb > 15 || flowUsed > 0) {
    recommendedTier = 'ai_plus';
    recommendationReason = 'Light storage (<400 GB) and occasional Flow usage fit comfortably in Google AI Plus ($4.99/mo).';
  } else {
    recommendedTier = TIER_ORDER.includes(state.selectedTier) ? state.selectedTier : 'free';
    recommendationReason = 'Start logging a few days of usage (or activate perks) to sharpen your Tier Fit recommendation.';
  }

  return {
    effectiveMonthlyCostUsd,
    cloudCreditsMonthlyValueUsd,
    activatedPerksValueUsd,
    unclaimedPerksValueUsd,
    storageEquivalentValueUsd,
    flowCreditsValueUsd,
    totalRealizedMonthlyValueUsd,
    coveragePct,
    netMonthlyDeltaUsd,
    recommendedTier,
    recommendationReason,
  };
}
