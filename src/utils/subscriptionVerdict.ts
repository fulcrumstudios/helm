import { PLAN_TIERS, TIER_ORDER, isTierAtLeast } from '../data/plans';
import type { DashboardState, PlanTierId } from '../types/dashboard';
import { calculatePlanRoi, computeCreditSummary, roundUsd } from './creditLedger';
import { computeMostRecentBillingAnchor, computeNextBillingReset, formatGb } from './resetTimers';

export type VerdictConfidence = 'early_preview' | 'trending' | 'grounded_30d';

export type VerdictKind =
  | 'overpaying'
  | 'unclaimed_value'
  | 'well_matched'
  | 'underprovisioned';

export interface VerdictProofMetric {
  id: string;
  label: string;
  valueText: string;
  subText: string;
  pct: number; // 0..100 visual bar fill
  tone: 'emerald' | 'blue' | 'amber' | 'rose';
}

export interface SubscriptionVerdict {
  kind: VerdictKind;
  confidence: VerdictConfidence;
  confidenceLabel: string;
  observedDays: number;
  snapshotCount: number;
  currentTierId: PlanTierId;
  currentTierName: string;
  currentMonthlyCostUsd: number;
  recommendedTierId: PlanTierId;
  recommendedTierName: string;
  recommendedMonthlyCostUsd: number;
  annualSavingsUsd: number; // positive when downgrading saves money
  realizedMonthlyValueUsd: number;
  unclaimedMonthlyValueUsd: number;
  coveragePct: number;
  headline: string;
  subheadline: string;
  blockersKeepingCurrentTier: string[];
  proofMetrics: VerdictProofMetric[];
}

function getTierEffectiveMonthlyPrice(
  tierId: PlanTierId,
  billingCycle: 'monthly' | 'annual'
): number {
  const spec = PLAN_TIERS[tierId];
  if (billingCycle === 'annual' && spec.annualPriceUsd !== null) {
    return roundUsd(spec.annualPriceUsd / 12);
  }
  return spec.monthlyPriceUsd;
}

/**
 * Evaluates the user's real multi-day `usageHistory`, live pool telemetry,
 * claimed FIFO Cloud credits, storage, and active perks to deliver an honest
 * "Am I Overpaying?" verdict with hard capacity guardrails.
 */
export function evaluateSubscriptionVerdict(
  state: DashboardState,
  now: Date = new Date()
): SubscriptionVerdict {
  const spec = PLAN_TIERS[state.selectedTier];
  const roi = calculatePlanRoi(state, now);
  const vault = computeCreditSummary(state.creditTranches, now);
  const history = state.usageHistory ?? [];

  // Count distinct calendar days inside the last 30 days
  const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 3600 * 1000;
  const recentHistory = history.filter((pt) => {
    const ms = Date.parse(pt.timestamp);
    return !Number.isNaN(ms) && ms >= thirtyDaysAgoMs;
  });
  const distinctDays = new Set(recentHistory.map((pt) => pt.timestamp.slice(0, 10)));
  const observedDays = distinctDays.size;

  const confidence: VerdictConfidence =
    observedDays >= 7 ? 'grounded_30d' : observedDays >= 3 ? 'trending' : 'early_preview';
  const confidenceLabel =
    confidence === 'grounded_30d'
      ? `Grounded (${observedDays}d observed)`
      : confidence === 'trending'
        ? `Trending (${observedDays}d of 7d+)`
        : `Early Estimate (${Math.max(1, observedDays)}d observed — sync 7d+ to lock in)`;

  // Peak Antigravity weekly & 5h burn across live + 30d history
  const liveAgyWkBurn = Math.max(0, 100 - (state.pools['antigravity']?.weeklyRemainingPct ?? 100));
  const liveAgy5hBurn = Math.max(0, 100 - (state.pools['antigravity']?.primaryRemainingPct ?? 100));
  const livePartnerWkBurn = Math.max(
    0,
    100 - (state.pools['antigravity-partner']?.weeklyRemainingPct ?? 100)
  );

  const peakAgyWkBurn = Math.max(
    liveAgyWkBurn,
    ...recentHistory.map((pt) => Math.max(0, 100 - pt.agyGeminiWk))
  );
  const peakAgy5hBurn = Math.max(
    liveAgy5hBurn,
    ...recentHistory.map((pt) => Math.max(0, 100 - pt.agyGemini5h))
  );
  const peakPartnerWkBurn = Math.max(
    livePartnerWkBurn,
    ...recentHistory.map((pt) => Math.max(0, 100 - pt.agyPartnerWk))
  );
  const throttleHits = recentHistory.filter(
    (pt) => pt.agyGemini5h <= 10 || pt.agyGeminiWk <= 10 || pt.geminiApp5h <= 10
  ).length;

  // Projected monthly Flow burn
  const flowPool = state.pools['google-flow'];
  const flowUsed = Math.max(
    flowPool?.used ?? 0,
    ...recentHistory.map((pt) => pt.flowUsed ?? 0)
  );
  const flowLimit = flowPool?.limit ?? spec.flowMonthlyCredits;
  const lastBilling = computeMostRecentBillingAnchor(state.billingDayOfMonth, now);
  const nextBilling = computeNextBillingReset(state.billingDayOfMonth, now);
  const cycleDays = Math.max(1, (nextBilling.getTime() - lastBilling.getTime()) / (24 * 3600 * 1000));
  const elapsedDays = Math.max(3, (now.getTime() - lastBilling.getTime()) / (24 * 3600 * 1000));
  const projectedMonthlyFlow = Math.round((flowUsed / elapsedDays) * cycleDays);

  // Peak storage GB
  const storageUsedGb = Math.max(
    state.pools['google-one-storage']?.used ?? 0,
    ...recentHistory.map((pt) => pt.storageUsedGb ?? 0)
  );

  // Actual Cloud monthly demand (claimed/spent)
  const monthlyCloudDemandUsd = Math.max(
    vault.totalSpentUsd,
    roi.cloudCreditsMonthlyValueUsd > 0 && vault.totalSpentUsd > 0 ? vault.totalSpentUsd : 0
  );

  // Active YouTube Family perk check (Ultra only)
  const ytFamilyActive = state.perks.some(
    (p) => p.id === 'perk-yt-premium' && p.completed && spec.youtubePerk === 'family'
  );

  // Conservative compute utilization value (only counts actual burn, never idle quota)
  const computeUtilizationRatio = Math.min(
    1,
    Math.max(peakAgyWkBurn, peakPartnerWkBurn, peakAgy5hBurn * 0.6) / 100
  );
  const maxComputeAnchor =
    state.selectedTier === 'ai_ultra_20x'
      ? 110
      : state.selectedTier === 'ai_ultra_5x'
        ? 65
        : state.selectedTier === 'ai_pro'
          ? 18
          : 4;
  const conservativeComputeValueUsd = roundUsd(computeUtilizationRatio * maxComputeAnchor);

  const realizedMonthlyValueUsd = roundUsd(
    roi.totalRealizedMonthlyValueUsd + conservativeComputeValueUsd
  );
  const coveragePct =
    roi.effectiveMonthlyCostUsd <= 0
      ? 100
      : Math.min(300, Math.round((realizedMonthlyValueUsd / roi.effectiveMonthlyCostUsd) * 100));

  // Simulate every tier to find the lowest tier that comfortably covers real observed peaks
  const blockersKeepingCurrentTier: string[] = [];
  let bestFitTierId: PlanTierId = 'free';

  for (const candidateId of TIER_ORDER) {
    const cand = PLAN_TIERS[candidateId];
    const storageFits = storageUsedGb <= cand.storageGb * 0.92;
    const flowFits = projectedMonthlyFlow <= Math.max(cand.flowMonthlyCredits, 50) * 1.1;
    const cloudFits = monthlyCloudDemandUsd <= cand.cloudMonthlyCreditUsd * 1.25;
    const needsFiveHourAgy = peakAgyWkBurn >= 25 || peakAgy5hBurn >= 30;
    const agyFits = !needsFiveHourAgy || cand.antigravityCadence === 'rolling_5h_weekly';
    const heavyUltraCompute =
      state.selectedTier === 'ai_ultra_20x' &&
      (peakAgyWkBurn >= 70 || peakPartnerWkBurn >= 60);
    const heavy5xCompute =
      (state.selectedTier === 'ai_ultra_5x' || state.selectedTier === 'ai_ultra_20x') &&
      (peakAgyWkBurn >= 45 || peakPartnerWkBurn >= 40);

    const computeTierFits = heavyUltraCompute
      ? candidateId === 'ai_ultra_20x'
      : heavy5xCompute
        ? isTierAtLeast(candidateId, 'ai_ultra_5x')
        : true;
    const ytFits = !ytFamilyActive || cand.youtubePerk === 'family';

    if (storageFits && flowFits && cloudFits && agyFits && computeTierFits && ytFits) {
      bestFitTierId = candidateId;
      break;
    }
  }

  // Record human-readable capacity blockers explaining why higher capacity is needed
  const proSpec = PLAN_TIERS.ai_pro;
  if (storageUsedGb > proSpec.storageGb * 0.92) {
    blockersKeepingCurrentTier.push(
      `Storage usage (${formatGb(storageUsedGb)}) exceeds AI Pro's ${formatGb(proSpec.storageGb)} cap.`
    );
  }
  if (projectedMonthlyFlow > proSpec.flowMonthlyCredits * 1.1) {
    blockersKeepingCurrentTier.push(
      `Projected Flow burn (~${projectedMonthlyFlow.toLocaleString()} cr/mo) exceeds AI Pro's ${proSpec.flowMonthlyCredits.toLocaleString()} allowance.`
    );
  }
  if (peakAgyWkBurn >= 70 || peakPartnerWkBurn >= 60) {
    blockersKeepingCurrentTier.push(
      `Peak weekly Antigravity burn (${Math.max(peakAgyWkBurn, peakPartnerWkBurn)}%) requires high-headroom Ultra limits.`
    );
  }
  if (ytFamilyActive) {
    blockersKeepingCurrentTier.push('Active YouTube Premium Family perk (~$22.99/mo retail) is included.');
  }

  // Check if user is repeatedly throttling on a lower tier (upgrade candidate)
  const currentIdx = TIER_ORDER.indexOf(state.selectedTier);
  const nextHigherTierId =
    currentIdx >= 0 && currentIdx < TIER_ORDER.length - 1 ? TIER_ORDER[currentIdx + 1] : null;
  const isThrottlingHard =
    nextHigherTierId !== null &&
    (throttleHits >= 2 ||
      liveAgyWkBurn >= 85 ||
      (flowLimit > 0 && flowUsed >= flowLimit * 0.92) ||
      storageUsedGb > spec.storageGb * 0.92);

  let recommendedTierId: PlanTierId = bestFitTierId;
  if (isThrottlingHard && nextHigherTierId) {
    recommendedTierId = nextHigherTierId;
  }

  const currentCost = roi.effectiveMonthlyCostUsd;
  const recommendedCost =
    recommendedTierId === state.selectedTier
      ? currentCost
      : getTierEffectiveMonthlyPrice(recommendedTierId, state.billingCycle);
  const monthlySavings = roundUsd(Math.max(0, currentCost - recommendedCost));
  const annualSavingsUsd = Math.round(monthlySavings * 12);

  // Unclaimed monthly value (unclaimed Cloud credits + unclaimed perks + big idle Flow pool)
  const unclaimedFlowUsd =
    flowLimit >= 1000 && flowUsed < flowLimit * 0.1
      ? roundUsd(Math.min(40, (flowLimit - flowUsed) * 0.0015))
      : 0;
  const unclaimedMonthlyValueUsd = roundUsd(
    roi.unclaimedPerksValueUsd + vault.unclaimedUsd + unclaimedFlowUsd
  );

  let kind: VerdictKind = 'well_matched';
  let headline = `${spec.shortName} matches your observed workload well`;
  let subheadline = `Capturing ~\$${realizedMonthlyValueUsd.toFixed(0)}/mo in realized value (${coveragePct}% of your \$${currentCost.toFixed(2)}/mo plan).`.replace(/\\\$/g, '$');

  if (isThrottlingHard && nextHigherTierId) {
    kind = 'underprovisioned';
    headline = `You're hitting ceilings on ${spec.shortName} — ${PLAN_TIERS[nextHigherTierId].shortName} removes the bottleneck`;
    subheadline = `Peak burn (${peakAgyWkBurn}% AGY wk, ${formatGb(storageUsedGb)} storage) is pushing past comfortable headroom.`;
  } else if (monthlySavings >= 10) {
    if (unclaimedMonthlyValueUsd >= monthlySavings * 0.65 && roi.unclaimedPerksValueUsd + vault.unclaimedUsd >= 20) {
      kind = 'unclaimed_value';
      headline = `Claim ~$${Math.round(unclaimedMonthlyValueUsd)}/mo sitting idle — or save $${annualSavingsUsd.toLocaleString()}/yr on ${PLAN_TIERS[recommendedTierId].shortName}`;
      subheadline = `Your logged peaks fit inside ${PLAN_TIERS[recommendedTierId].shortName} ($${recommendedCost.toFixed(2)}/mo), but you also have unclaimed credits/perks you already pay for.`;
    } else {
      kind = 'overpaying';
      headline = `You could save ~$${annualSavingsUsd.toLocaleString()}/yr stepping down to ${PLAN_TIERS[recommendedTierId].shortName}`;
      subheadline = `Your observed peaks (${peakAgyWkBurn}% AGY wk, ~${projectedMonthlyFlow.toLocaleString()} Flow cr/mo, ${formatGb(storageUsedGb)}) fit comfortably inside ${PLAN_TIERS[recommendedTierId].shortName} ($${recommendedCost.toFixed(2)}/mo).`;
    }
  } else if (unclaimedMonthlyValueUsd >= 25 && coveragePct < 90) {
    kind = 'unclaimed_value';
    headline = `Keep ${spec.shortName}, but you're leaving ~$${Math.round(unclaimedMonthlyValueUsd)}/mo unused`;
    subheadline = `Activate your unclaimed perks/credits or sweep idle Flow credits to push ROI above 100%.`;
  }

  const flowPct = flowLimit > 0 ? Math.min(100, Math.round((flowUsed / flowLimit) * 100)) : 0;
  const storagePct =
    spec.storageGb > 0 ? Math.min(100, Math.round((storageUsedGb / spec.storageGb) * 100)) : 0;
  const cloudPct =
    spec.cloudMonthlyCreditUsd > 0
      ? Math.min(100, Math.round((roi.cloudCreditsMonthlyValueUsd / spec.cloudMonthlyCreditUsd) * 100))
      : 0;

  const proofMetrics: VerdictProofMetric[] = [
    {
      id: 'agy-peak',
      label: 'Peak AGY Weekly Burn',
      valueText: `${peakAgyWkBurn}%`,
      subText: `Partner peak ${peakPartnerWkBurn}% · 5h spike ${peakAgy5hBurn}%`,
      pct: peakAgyWkBurn,
      tone: peakAgyWkBurn >= 75 ? 'rose' : peakAgyWkBurn >= 35 ? 'emerald' : 'amber',
    },
    {
      id: 'flow-pace',
      label: 'Flow Monthly Burn',
      valueText:
        flowLimit > 0 ? `${flowUsed.toLocaleString()} / ${flowLimit.toLocaleString()}` : 'N/A',
      subText:
        flowLimit > 0
          ? `On pace for ~${projectedMonthlyFlow.toLocaleString()} cr/mo`
          : 'No monthly Flow pool on this tier',
      pct: flowPct,
      tone: flowPct >= 50 ? 'emerald' : flowPct >= 15 ? 'blue' : 'amber',
    },
    {
      id: 'cloud-vault',
      label: 'Cloud Credit Capture',
      valueText: `$${vault.activeBalanceUsd.toFixed(0)} stacked`,
      subText:
        vault.unclaimedUsd > 0
          ? `$${vault.unclaimedUsd.toFixed(0)} still unclaimed this month`
          : `$${vault.totalSpentUsd.toFixed(0)} burned via FIFO`,
      pct: cloudPct,
      tone: vault.unclaimedUsd > 0 ? 'amber' : 'emerald',
    },
    {
      id: 'storage-fit',
      label: 'Storage Footprint',
      valueText: formatGb(storageUsedGb),
      subText: `of ${formatGb(spec.storageGb)} included (${storagePct}%)`,
      pct: storagePct,
      tone: storagePct >= 85 ? 'rose' : storagePct >= 25 ? 'blue' : 'emerald',
    },
  ];

  return {
    kind,
    confidence,
    confidenceLabel,
    observedDays,
    snapshotCount: recentHistory.length,
    currentTierId: state.selectedTier,
    currentTierName: spec.name,
    currentMonthlyCostUsd: currentCost,
    recommendedTierId,
    recommendedTierName: PLAN_TIERS[recommendedTierId].name,
    recommendedMonthlyCostUsd: recommendedCost,
    annualSavingsUsd,
    realizedMonthlyValueUsd,
    unclaimedMonthlyValueUsd,
    coveragePct,
    headline,
    subheadline,
    blockersKeepingCurrentTier,
    proofMetrics,
  };
}
