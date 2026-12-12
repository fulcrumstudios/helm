import routingRulesJson from '../data/routingRules.json';
import { BUILTIN_SPECS_FEED } from '../data/planNotices';
import type { DashboardState, PoolState } from '../types/dashboard';
import { computeCreditSummary } from './creditLedger';
import { getPoolSunsetNotice } from './planRadar';
import { computeNextBillingReset, formatCountdown, getPoolResetInfo } from './resetTimers';

export interface RankedPoolRecommendation {
  poolId: string;
  poolName: string;
  shortName: string;
  toolHint: string;
  liveStatus: string;
  whyRecommended: string;
  openUrl: string;
  score: number;
}

export interface TaskRouteDecision {
  taskLabel: string;
  query: string;
  best: RankedPoolRecommendation;
  alternatives: RankedPoolRecommendation[];
}

interface JsonCandidate {
  poolId: string;
  toolHint: string;
  basePriority: number;
  reasonPattern: string;
}

interface TaskIntentRule {
  id: string;
  label: string;
  keywords: string[];
  candidates: JsonCandidate[];
}

export const QUICK_TASK_INTENTS: Array<{ id: string; label: string; query: string }> =
  routingRulesJson.quickIntents;

const TASK_INTENT_RULES: TaskIntentRule[] = routingRulesJson.rules;

function formatReason(pattern: string, status: string, extra?: string): string {
  return pattern
    .replaceAll('{{status}}', status)
    .replaceAll('{{extraComma}}', extra ? `, ${extra}` : '')
    .replaceAll('{{extraDot}}', extra ? ` · ${extra}` : '');
}

function scorePoolAvailability(
  pool: PoolState,
  state: DashboardState,
  now: Date
): { availabilityBonus: number; statusText: string; extraHint?: string; usable: boolean } {
  const sunset = getPoolSunsetNotice(pool.id, BUILTIN_SPECS_FEED.notices, now);
  if (sunset?.isPastEffective) {
    return {
      usable: false,
      availabilityBonus: -120,
      statusText: `Wound down (${sunset.effectiveDate})`,
    };
  }

  const flag = state.poolFlags?.[pool.id];
  if (flag?.depleted) {
    return {
      usable: false,
      availabilityBonus: -100,
      statusText: `Flagged depleted (${flag.note || 'recent 402/429'})`,
    };
  }

  const vault = computeCreditSummary(state.creditTranches, now);
  const nextBilling = computeNextBillingReset(state.billingDayOfMonth, now);
  const daysToBilling = Math.max(
    0,
    Math.ceil((nextBilling.getTime() - now.getTime()) / (24 * 3600 * 1000))
  );

  if (pool.metering === 'dual_percent') {
    const pct = pool.primaryRemainingPct;
    const wk = pool.weeklyRemainingPct;
    const effective = Math.min(pct, wk);
    const reset = getPoolResetInfo(pool, state.billingDayOfMonth, now);
    const resetStr = reset.primaryResetAt
      ? `resets in ${formatCountdown(reset.primaryResetAt.getTime() - now.getTime(), true)}`
      : '5h ready';
    return {
      usable: effective > 0,
      availabilityBonus:
        Math.round((pct * 0.45 + wk * 0.55) * 0.28) - (effective <= 20 ? 35 : 0),
      statusText: `${pct}% 5h · ${wk}% wk (${resetStr})`,
    };
  }

  if (pool.metering === 'cloud_vault') {
    const hasCredits = vault.activeBalanceUsd > 0 || vault.unclaimedUsd > 0;
    const expiryUrgency = vault.expiringSoonUsd > 0 ? 18 : 0;
    return {
      usable: hasCredits,
      availabilityBonus: hasCredits ? 14 + expiryUrgency : -40,
      statusText: `$${vault.activeBalanceUsd.toFixed(0)} stacked`,
      extraHint:
        vault.expiringSoonUsd > 0 ? `$${vault.expiringSoonUsd.toFixed(0)} expiring <60d` : undefined,
    };
  }

  const left = Math.max(0, Math.round(pool.limit - pool.used));
  const remPct = pool.limit > 0 ? Math.round((left / pool.limit) * 100) : 0;
  const urgency = pool.id === 'google-flow' && remPct >= 40 && daysToBilling <= 12 ? 12 : 0;

  return {
    usable: left > 0,
    availabilityBonus: Math.round(remPct * 0.25) + urgency - (remPct <= 10 ? 35 : 0),
    statusText: `${left.toLocaleString()} / ${pool.limit.toLocaleString()} ${pool.unit} left`,
    extraHint: pool.id === 'google-flow' ? `resets in ${daysToBilling}d` : undefined,
  };
}

/**
 * Matches a natural-language task intent (e.g. "generate game icons", "write unit tests",
 * "refactor auth") and ranks the best Google AI pool to use RIGHT NOW based on live remaining balances.
 */
export function routeTaskIntent(
  rawQuery: string,
  state: DashboardState,
  now: Date = new Date()
): TaskRouteDecision | null {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 3) return null;

  let bestRule: TaskIntentRule | null = null;
  let bestHitCount = 0;

  for (const rule of TASK_INTENT_RULES) {
    let hits = 0;
    for (const kw of rule.keywords) {
      if (q.includes(kw)) {
        hits += kw.includes(' ') ? 2 : 1;
      }
    }
    if (hits > bestHitCount) {
      bestHitCount = hits;
      bestRule = rule;
    }
  }

  if (!bestRule || bestHitCount === 0) return null;

  const ranked: RankedPoolRecommendation[] = [];
  for (const cand of bestRule.candidates) {
    const pool = state.pools[cand.poolId];
    if (!pool || !pool.visible) continue;
    const avail = scorePoolAvailability(pool, state, now);
    if (!avail.usable) continue;

    ranked.push({
      poolId: pool.id,
      poolName: pool.name,
      shortName: pool.shortName,
      toolHint: cand.toolHint,
      liveStatus: avail.statusText,
      whyRecommended: formatReason(cand.reasonPattern, avail.statusText, avail.extraHint),
      openUrl: pool.officialUrl,
      score: cand.basePriority + avail.availabilityBonus,
    });
  }

  if (ranked.length === 0) return null;
  ranked.sort((a, b) => b.score - a.score);

  return {
    taskLabel: bestRule.label,
    query: rawQuery.trim(),
    best: ranked[0],
    alternatives: ranked.slice(1, 3),
  };
}
