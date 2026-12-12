import type { DashboardState, UsageSnapshotPoint } from '../types/dashboard';
import { computeCreditSummary } from './creditLedger';
import {
  computeMostRecentBillingAnchor,
  computeNextBillingReset,
  getPoolResetInfo,
} from './resetTimers';

const MAX_HISTORY_POINTS = 180;

export function buildSnapshotPoint(
  state: DashboardState,
  now: Date = new Date()
): UsageSnapshotPoint {
  const vault = computeCreditSummary(state.creditTranches, now);
  const flow = state.pools['google-flow'];
  const flowRemaining = flow ? Math.max(0, Math.round(flow.limit - flow.used)) : 0;

  return {
    timestamp: now.toISOString(),
    agyGemini5h: state.pools['antigravity']?.primaryRemainingPct ?? 100,
    agyGeminiWk: state.pools['antigravity']?.weeklyRemainingPct ?? 100,
    agyPartnerWk: state.pools['antigravity-partner']?.weeklyRemainingPct ?? 100,
    geminiApp5h: state.pools['gemini-app']?.primaryRemainingPct ?? 100,
    flowRemaining,
    cloudBalanceUsd: Math.round(vault.activeBalanceUsd * 100) / 100,
    julesUsed: state.pools['jules']?.used ?? 0,
    flowUsed: flow?.used ?? 0,
    storageUsedGb: Math.round((state.pools['google-one-storage']?.used ?? 0) * 10) / 10,
    cloudSpentUsd: Math.round(vault.totalSpentUsd * 100) / 100,
  };
}

export function appendSnapshotThrottled(
  history: UsageSnapshotPoint[] | undefined,
  nextPoint: UsageSnapshotPoint,
  minGapMinutes = 25
): UsageSnapshotPoint[] {
  const list = Array.isArray(history) ? history : [];
  if (list.length === 0) return [nextPoint];

  const last = list[list.length - 1];
  const elapsedMin = (Date.parse(nextPoint.timestamp) - Date.parse(last.timestamp)) / 60_000;
  const meaningfulDelta =
    Math.abs(nextPoint.agyGeminiWk - last.agyGeminiWk) >= 2 ||
    Math.abs(nextPoint.agyGemini5h - last.agyGemini5h) >= 5 ||
    Math.abs(nextPoint.agyPartnerWk - last.agyPartnerWk) >= 2 ||
    Math.abs(nextPoint.geminiApp5h - last.geminiApp5h) >= 5 ||
    Math.abs(nextPoint.flowRemaining - last.flowRemaining) >= 250 ||
    Math.abs(nextPoint.cloudBalanceUsd - last.cloudBalanceUsd) >= 5;

  if (!meaningfulDelta && elapsedMin < minGapMinutes) {
    return list;
  }

  return [...list, nextPoint].slice(-MAX_HISTORY_POINTS);
}

export interface BurnRateInsight {
  agyWeeklyStatus: 'on_track' | 'watch' | 'underused';
  agyWeeklyHeadline: string;
  agyWeeklyDetail: string;
  agyDailyBurnPct: number;
  agyDaysLeft: number;
  flowPaceHeadline: string;
  flowProjectedUnused: number;
  flowDaysLeft: number;
  sparklinePoints: UsageSnapshotPoint[];
}

export function analyzeBurnRatePace(
  state: DashboardState,
  now: Date = new Date()
): BurnRateInsight {
  const agy = state.pools['antigravity'];
  const agyPartner = state.pools['antigravity-partner'];
  const flow = state.pools['google-flow'];
  const history = state.usageHistory ?? [];

  // Antigravity weekly pace calculation
  const agyWkLeft = agy?.weeklyRemainingPct ?? 100;
  const agyWkUsed = Math.max(0, 100 - agyWkLeft);
  const resetInfo = agy ? getPoolResetInfo(agy, state.billingDayOfMonth, now) : null;
  const weeklyResetAt = resetInfo?.secondaryResetAt;
  const daysLeft = weeklyResetAt
    ? Math.max(0.25, (weeklyResetAt.getTime() - now.getTime()) / (24 * 3600 * 1000))
    : 5;
  const daysElapsed = Math.max(0.5, Math.min(7, 7 - daysLeft));
  const dailyBurnPct = Math.round((agyWkUsed / daysElapsed) * 10) / 10;
  const projectedAdditionalBurn = dailyBurnPct * daysLeft;
  const projectedRemainingAtReset = Math.round(agyWkLeft - projectedAdditionalBurn);

  let agyWeeklyStatus: BurnRateInsight['agyWeeklyStatus'] = 'on_track';
  let agyWeeklyHeadline = `Antigravity Gemini weekly pace looks steady (~${Math.max(0, projectedRemainingAtReset)}% left at reset)`;
  let agyWeeklyDetail = `Burning ~${dailyBurnPct}%/day with ${daysLeft.toFixed(1)}d until weekly reset.`;

  if (agyWkUsed === 0) {
    agyWeeklyStatus = 'underused';
    agyWeeklyHeadline = 'Antigravity Gemini weekly pool is 100% open';
    agyWeeklyDetail = 'Zero weekly depletion recorded so far in this cycle.';
  } else if (projectedRemainingAtReset < 0 && dailyBurnPct > 0) {
    const daysUntilZero = agyWkLeft / dailyBurnPct;
    const daysShort = Math.max(0.3, daysLeft - daysUntilZero);
    agyWeeklyStatus = 'watch';
    agyWeeklyHeadline = `At ~${dailyBurnPct}%/day, AGY Gemini may hit 0% ~${daysShort.toFixed(1)}d early`;
    agyWeeklyDetail =
      agyPartner && agyPartner.weeklyRemainingPct >= 80
        ? `Your separate Claude & GPT pool is ${agyPartner.weeklyRemainingPct}% open — shift code reviews or heavy turns there to stay ahead of the weekly cap.`
        : 'Offload async tests/PRs to Jules or research to Gemini App so you stay clear until reset.';
  } else if (projectedRemainingAtReset >= 45) {
    agyWeeklyStatus = 'underused';
    agyWeeklyHeadline = `Healthy headroom: ~${projectedRemainingAtReset}% AGY Gemini left by reset`;
    agyWeeklyDetail = `Averaging ~${dailyBurnPct}%/day over the last ${daysElapsed.toFixed(1)}d (${daysLeft.toFixed(1)}d remaining).`;
  }

  // Google Flow monthly pace calculation
  const lastBilling = computeMostRecentBillingAnchor(state.billingDayOfMonth, now);
  const nextBilling = computeNextBillingReset(state.billingDayOfMonth, now);
  const totalCycleDays = Math.max(
    1,
    (nextBilling.getTime() - lastBilling.getTime()) / (24 * 3600 * 1000)
  );
  const flowDaysElapsed = Math.max(
    1,
    (now.getTime() - lastBilling.getTime()) / (24 * 3600 * 1000)
  );
  const flowDaysLeft = Math.max(
    0,
    Math.ceil((nextBilling.getTime() - now.getTime()) / (24 * 3600 * 1000))
  );
  const flowUsed = flow?.used ?? 0;
  const flowLimit = flow?.limit ?? 0;
  const projectedTotalFlow = Math.round((flowUsed / flowDaysElapsed) * totalCycleDays);
  const flowProjectedUnused = Math.max(0, flowLimit - projectedTotalFlow);

  const flowPaceHeadline =
    flowLimit === 0
      ? 'No monthly Flow credit pool on this tier'
      : flowProjectedUnused > flowLimit * 0.35
        ? `On pace to leave ~${flowProjectedUnused.toLocaleString()} Flow credits unused (${flowDaysLeft}d left)`
        : flowUsed >= flowLimit * 0.9
          ? `Nearly finished with this month's Flow pool (${Math.max(0, flowLimit - flowUsed).toLocaleString()} left)`
          : `Balanced Flow burn (~${Math.round(flowUsed / flowDaysElapsed).toLocaleString()} cr/day · ${flowDaysLeft}d left)`;

  const sparklinePoints =
    history.length >= 2
      ? history.slice(-14)
      : [buildSnapshotPoint(state, now)];

  return {
    agyWeeklyStatus,
    agyWeeklyHeadline,
    agyWeeklyDetail,
    agyDailyBurnPct: dailyBurnPct,
    agyDaysLeft: Math.round(daysLeft * 10) / 10,
    flowPaceHeadline,
    flowProjectedUnused,
    flowDaysLeft,
    sparklinePoints,
  };
}
