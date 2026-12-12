import { PLAN_TIERS } from '../data/plans';
import type { AccentTone, DashboardState } from '../types/dashboard';
import { diagnoseCreditBillingHealth } from './creditDiagnostic';
import { computeCreditSummary } from './creditLedger';

export type WorkloadPresetId =
  | 'veo-clips'
  | 'nano-banana-images'
  | 'batch-api-tokens'
  | 'audio-tts-music'
  | 'coding-sprint'
  | 'deep-research';

export type WorkloadQuality = 'standard' | 'hq';

export interface WorkloadPresetDefinition {
  id: WorkloadPresetId;
  label: string;
  shortLabel: string;
  description: string;
  unitLabel: string;
  defaultQty: number;
  minQty: number;
  maxQty: number;
  stepQty: number;
  standardLabel: string;
  hqLabel: string;
}

export type SimulatedOptionStatus = 'recommended' | 'viable' | 'tight' | 'blocked';

export interface SimulatedPoolOption {
  poolId: string;
  poolName: string;
  shortName: string;
  accent: AccentTone;
  toolLabel: string;
  officialUrl: string;
  costDisplay: string;
  beforeDisplay: string;
  afterDisplay: string;
  remainingConsumptionPct: number; // % of currently remaining pool capacity consumed (can exceed 100)
  outOfPocketUsd: number;
  status: SimulatedOptionStatus;
  statusBadge: string;
  reason: string;
  isBest: boolean;
  quickLogDelta?: number; // Optional delta for quick-log if user runs it
}

export interface WorkloadSimulationResult {
  preset: WorkloadPresetDefinition;
  qty: number;
  quality: WorkloadQuality;
  winner: SimulatedPoolOption | null;
  options: SimulatedPoolOption[];
  headline: string;
  disclaimer: string;
}

export const WORKLOAD_PRESETS: WorkloadPresetDefinition[] = [
  {
    id: 'veo-clips',
    label: 'Veo 3.1 Video Clips',
    shortLabel: 'Veo Clips',
    description: 'Compare burning monthly Flow credits vs. Vertex/AI Studio promo $ vs. Gemini App 5h pool.',
    unitLabel: '8s clips',
    defaultQty: 5,
    minQty: 1,
    maxQty: 30,
    stepQty: 1,
    standardLabel: 'Fast (Standard)',
    hqLabel: 'Cinema HQ (1080p+)',
  },
  {
    id: 'nano-banana-images',
    label: 'Nano Banana 3 Images & Icons',
    shortLabel: 'Nano Banana 3',
    description: 'App icons, UI mockups, or storyboard sets across Flow/Whisk, Gemini Image API, or Gemini App.',
    unitLabel: 'images',
    defaultQty: 20,
    minQty: 2,
    maxQty: 100,
    stepQty: 2,
    standardLabel: 'Standard (1K)',
    hqLabel: 'Studio HQ (2K/4K)',
  },
  {
    id: 'batch-api-tokens',
    label: 'Batch Gemini 4 Eval / Scripts',
    shortLabel: 'Batch API',
    description: 'High-volume summarization, evals, or repo sweeps across Cloud promo credits, Gemini CLI, or AGY.',
    unitLabel: 'M tokens',
    defaultQty: 10,
    minQty: 1,
    maxQty: 100,
    stepQty: 1,
    standardLabel: 'Hydrogen / Flash',
    hqLabel: 'Neon / Frontier',
  },
  {
    id: 'audio-tts-music',
    label: 'Voiceover TTS + Lyria Music',
    shortLabel: 'TTS & Lyria',
    description: 'Narration, soundtracks, or explainer podcasts across AI Studio API, Flow Studio, or NotebookLM.',
    unitLabel: 'min audio',
    defaultQty: 5,
    minQty: 1,
    maxQty: 30,
    stepQty: 1,
    standardLabel: 'Flash TTS',
    hqLabel: 'Pro TTS + Lyria',
  },
  {
    id: 'coding-sprint',
    label: 'Multi-File Agent Coding Sprint',
    shortLabel: 'Coding Sprint',
    description: 'Balance heavy coding runs across Antigravity Gemini, Antigravity Claude/GPT, and Gemini CLI.',
    unitLabel: 'agent turns',
    defaultQty: 25,
    minQty: 5,
    maxQty: 100,
    stepQty: 5,
    standardLabel: 'Medium / Balanced',
    hqLabel: 'Deep / Frontier',
  },
  {
    id: 'deep-research',
    label: 'Deep Research & Synthesis',
    shortLabel: 'Deep Research',
    description: 'Compare Gemini App 5h compute vs. NotebookLM daily budget vs. Deep Research API promo credits.',
    unitLabel: 'reports',
    defaultQty: 3,
    minQty: 1,
    maxQty: 12,
    stepQty: 1,
    standardLabel: 'Standard Scope',
    hqLabel: 'Max Sources / Deep',
  },
];

export function getWorkloadPreset(id: WorkloadPresetId): WorkloadPresetDefinition {
  return WORKLOAD_PRESETS.find((p) => p.id === id) ?? WORKLOAD_PRESETS[0];
}

interface RawCandidate {
  option: Omit<SimulatedPoolOption, 'status' | 'statusBadge' | 'isBest'>;
  blockedReason?: string;
  tightThresholdPct?: number;
  priorityBonus: number; // Higher wins ties (e.g. expiring monthly Flow > Cloud promo > 5h consumer)
}

function buildFlowCandidate(
  state: DashboardState,
  creditsPerUnit: number,
  qty: number,
  toolLabel: string
): RawCandidate {
  const pool = state.pools['google-flow'];
  const limit = pool?.limit ?? PLAN_TIERS[state.selectedTier].flowMonthlyCredits;
  const used = pool?.used ?? 0;
  const remaining = Math.max(0, limit - used);
  const cost = Math.round(creditsPerUnit * qty);
  const after = Math.max(0, remaining - cost);
  const pct = remaining > 0 ? Math.round((cost / remaining) * 100) : 999;

  const blockedReason =
    limit <= 0
      ? 'Not included on Free tier (trial only).'
      : cost > remaining
        ? `Needs ${cost.toLocaleString()} cr, but only ${remaining.toLocaleString()} Flow credits remain this cycle.`
        : undefined;

  return {
    option: {
      poolId: 'google-flow',
      poolName: pool?.name ?? 'Google Flow Credits',
      shortName: 'Flow Credits',
      accent: 'amber',
      toolLabel,
      officialUrl: 'https://flow.google.com/',
      costDisplay: `${cost.toLocaleString()} credits`,
      beforeDisplay: `${remaining.toLocaleString()} cr`,
      afterDisplay: blockedReason ? 'Insufficient' : `${after.toLocaleString()} cr`,
      remainingConsumptionPct: pct,
      outOfPocketUsd: 0,
      reason:
        blockedReason ??
        `Uses ${pct}% of your remaining monthly Flow pool (resets on day ${state.billingDayOfMonth} — use-it-or-refresh, $0 extra).`,
      quickLogDelta: cost,
    },
    blockedReason,
    tightThresholdPct: 75,
    // Prioritize burning use-it-or-lose-it Flow credits when comfortably available
    priorityBonus: 35,
  };
}

function buildCloudCandidate(
  state: DashboardState,
  now: Date,
  usdPerUnit: number,
  qty: number,
  toolLabel: string,
  extraNote?: string
): RawCandidate {
  const vault = computeCreditSummary(state.creditTranches, now);
  const diag = diagnoseCreditBillingHealth(state, now);
  const pool = state.pools['cloud-credits'];
  const activeUsd = vault.activeBalanceUsd;
  const costUsd = Math.round(usdPerUnit * qty * 100) / 100;

  const prepayBlocked = diag.status === 'prepay_blocking_promo';
  const coveredByPromo = prepayBlocked ? 0 : Math.min(activeUsd, costUsd);
  const outOfPocket = Math.max(0, Math.round((costUsd - coveredByPromo) * 100) / 100);
  const afterUsd = Math.max(0, Math.round((activeUsd - coveredByPromo) * 100) / 100);
  const pct = activeUsd > 0 ? Math.round((costUsd / activeUsd) * 100) : costUsd > 0 ? 999 : 0;

  let blockedReason: string | undefined;
  let reason: string;

  if (prepayBlocked) {
    blockedReason = `AI Studio Prepay is <= $0, pausing your $${activeUsd.toFixed(2)} promo credits (HTTP 402). Top up $5 or use Vertex Postpay.`;
    reason = blockedReason;
  } else if (activeUsd <= 0) {
    reason =
      vault.unclaimedUsd > 0
        ? `Claim your $${vault.unclaimedUsd.toFixed(0)} monthly grant first — otherwise ~$${costUsd.toFixed(2)} bills out-of-pocket.`
        : `No active Cloud promo credits logged — estimated ~$${costUsd.toFixed(2)} out-of-pocket.`;
  } else if (outOfPocket > 0) {
    reason = `Drains remaining $${activeUsd.toFixed(2)} promo stack + ~$${outOfPocket.toFixed(2)} out-of-pocket.`;
  } else if (
    diag.billingMode === 'prepay_ai_studio' &&
    diag.prepayBalanceUsd !== null &&
    diag.prepayBalanceUsd > 0
  ) {
    reason = `$0 out-of-pocket — burns oldest promo tranche first (your $${diag.prepayBalanceUsd.toFixed(2)} Prepay buffer stays untouched).${extraNote ? ` ${extraNote}` : ''}`;
  } else {
    reason = `$0 out-of-pocket — covered 100% by your 12-month FIFO promo stack (${pct}% of stack).${extraNote ? ` ${extraNote}` : ''}`;
  }

  return {
    option: {
      poolId: 'cloud-credits',
      poolName: pool?.name ?? 'Cloud / AI Studio Credits',
      shortName: 'AI Studio $',
      accent: 'emerald',
      toolLabel,
      officialUrl: 'https://aistudio.google.com/',
      costDisplay:
        outOfPocket === 0 && !prepayBlocked && activeUsd > 0
          ? `~$${costUsd.toFixed(2)} promo ($0 cash)`
          : `~$${costUsd.toFixed(2)} API`,
      beforeDisplay: `$${activeUsd.toFixed(2)} stack`,
      afterDisplay: prepayBlocked
        ? 'Paused (402)'
        : outOfPocket > 0
          ? `$0 (+$${outOfPocket.toFixed(2)} cash)`
          : `$${afterUsd.toFixed(2)} stack`,
      remainingConsumptionPct: prepayBlocked ? 999 : pct,
      outOfPocketUsd: prepayBlocked ? costUsd : outOfPocket,
      reason,
    },
    blockedReason,
    tightThresholdPct: 70,
    // Cloud credits stack 12 months so slightly behind use-it-or-lose-it Flow, ahead of 5h caps
    priorityBonus: outOfPocket === 0 && activeUsd > 0 ? 25 : -10,
  };
}

function buildPercentPoolCandidate(
  state: DashboardState,
  poolId: 'gemini-app' | 'antigravity' | 'antigravity-partner' | 'notebooklm',
  pctPerUnit: number,
  qty: number,
  toolLabel: string,
  priorityBonus: number
): RawCandidate {
  const pool = state.pools[poolId];
  const remaining = pool?.primaryRemainingPct ?? 100;
  const weeklyRemaining = pool?.weeklyRemainingPct ?? 100;
  const costPct = Math.round(pctPerUnit * qty);
  const after = Math.max(0, remaining - costPct);
  const consumptionOfRemaining =
    remaining > 0 ? Math.round((costPct / remaining) * 100) : costPct > 0 ? 999 : 0;

  const flagDepleted = Boolean(state.poolFlags?.[poolId]?.depleted);
  const blockedReason =
    flagDepleted || remaining <= 0
      ? `${pool?.shortName ?? poolId} window is currently at 0% — wait for refill or route elsewhere.`
      : costPct > remaining
        ? `Estimated ~${costPct}% exceeds your ${remaining}% remaining window (would trigger rate limits mid-run).`
        : weeklyRemaining < 15 && costPct > 15
          ? `Weekly ceiling is tight (${weeklyRemaining}% left) — avoid heavy bursts here.`
          : undefined;

  const windowLabel = poolId === 'notebooklm' ? 'daily budget' : '5h window';

  return {
    option: {
      poolId,
      poolName: pool?.name ?? poolId,
      shortName: pool?.shortName ?? poolId,
      accent: pool?.accent ?? 'blue',
      toolLabel,
      officialUrl: pool?.officialUrl ?? 'https://gemini.google.com/',
      costDisplay: `~${costPct}% of ${windowLabel}`,
      beforeDisplay: `${remaining}% left`,
      afterDisplay: blockedReason ? 'Hits cap' : `${after}% left`,
      remainingConsumptionPct: consumptionOfRemaining,
      outOfPocketUsd: 0,
      reason:
        blockedReason ??
        `Fits cleanly in ${pool?.shortName ?? poolId} (${remaining}% → ${after}% remaining; weekly at ${weeklyRemaining}%).`,
      quickLogDelta: costPct,
    },
    blockedReason,
    tightThresholdPct: 65,
    priorityBonus: priorityBonus + (remaining >= 75 ? 10 : remaining <= 30 ? -15 : 0),
  };
}

function buildDailyRequestsCandidate(
  state: DashboardState,
  reqsPerUnit: number,
  qty: number,
  toolLabel: string,
  priorityBonus: number
): RawCandidate {
  const pool = state.pools['gemini-cli'];
  const limit = pool?.limit ?? PLAN_TIERS[state.selectedTier].geminiCliDailyRequests;
  const used = pool?.used ?? 0;
  const remaining = Math.max(0, limit - used);
  const costReqs = Math.round(reqsPerUnit * qty);
  const after = Math.max(0, remaining - costReqs);
  const pct = remaining > 0 ? Math.round((costReqs / remaining) * 100) : 999;

  const blockedReason =
    limit <= 0
      ? 'No daily Gemini CLI quota configured.'
      : costReqs > remaining
        ? `Needs ~${costReqs.toLocaleString()} reqs, exceeding ${remaining.toLocaleString()} remaining today.`
        : undefined;

  return {
    option: {
      poolId: 'gemini-cli',
      poolName: pool?.name ?? 'Gemini CLI / Code Assist',
      shortName: 'Gemini CLI',
      accent: 'emerald',
      toolLabel,
      officialUrl: pool?.officialUrl ?? 'https://github.com/google-gemini/gemini-cli',
      costDisplay: `~${costReqs.toLocaleString()} reqs`,
      beforeDisplay: `${remaining.toLocaleString()} / ${limit.toLocaleString()}`,
      afterDisplay: blockedReason ? 'Hits daily cap' : `${after.toLocaleString()} left`,
      remainingConsumptionPct: pct,
      outOfPocketUsd: 0,
      reason:
        blockedReason ??
        `Uses ${pct}% of today's ${limit.toLocaleString()} req/day Gemini CLI bucket (resets daily UTC, protects your 5h AGY pool).`,
      quickLogDelta: costReqs,
    },
    blockedReason,
    tightThresholdPct: 70,
    priorityBonus,
  };
}

function scoreCandidate(c: RawCandidate): number {
  if (c.blockedReason) return -10_000;
  // Penalize out-of-pocket spend heavily, prefer lower strain, add strategic bonus
  const cashPenalty = c.option.outOfPocketUsd * 40;
  const strainPenalty = Math.min(120, c.option.remainingConsumptionPct) * 0.65;
  return 100 + c.priorityBonus - cashPenalty - strainPenalty;
}

export function simulateWorkloadCost(
  state: DashboardState,
  presetId: WorkloadPresetId,
  rawQty: number,
  quality: WorkloadQuality = 'standard',
  now: Date = new Date()
): WorkloadSimulationResult {
  const preset = getWorkloadPreset(presetId);
  const qty = Math.max(preset.minQty, Math.min(preset.maxQty, Math.round(rawQty)));
  const isHq = quality === 'hq';

  let candidates: RawCandidate[] = [];

  switch (preset.id) {
    case 'veo-clips':
      candidates = [
        buildFlowCandidate(
          state,
          isHq ? 100 : 20,
          qty,
          isHq ? 'flow.google.com · Veo 3.1 HQ' : 'flow.google.com · Veo 3.1 Fast'
        ),
        buildCloudCandidate(
          state,
          now,
          isHq ? 3.2 : 1.2,
          qty,
          isHq ? 'Vertex / Gemini API · Veo 3.1 HQ' : 'Vertex / Gemini API · Veo 3.1 Fast'
        ),
        buildPercentPoolCandidate(
          state,
          'gemini-app',
          isHq ? 20 : 12,
          qty,
          'gemini.google.com · In-App Veo',
          5
        ),
      ];
      break;

    case 'nano-banana-images':
      candidates = [
        buildFlowCandidate(
          state,
          isHq ? 15 : 10,
          qty,
          isHq ? 'flow.google.com · Nano Banana 3 HQ' : 'flow.google.com · Whisk / Flow'
        ),
        buildCloudCandidate(
          state,
          now,
          isHq ? 0.12 : 0.04,
          qty,
          'Gemini Image API · Nano Banana 3'
        ),
        buildPercentPoolCandidate(
          state,
          'gemini-app',
          isHq ? 3 : 1.5,
          qty,
          'gemini.google.com · Nano Banana 3',
          10
        ),
      ];
      break;

    case 'batch-api-tokens':
      candidates = [
        buildCloudCandidate(
          state,
          now,
          isHq ? 2.0 : 0.35,
          qty,
          isHq ? 'Gemini Batch API · Neon (50% off)' : 'Gemini Batch API · Hydrogen (50% off)',
          'Batch API saves 50% vs. synchronous calls.'
        ),
        buildDailyRequestsCandidate(
          state,
          isHq ? 10 : 4,
          qty,
          'Gemini CLI · Headless Repo Script',
          22
        ),
        buildPercentPoolCandidate(
          state,
          'antigravity',
          isHq ? 6 : 2.5,
          qty,
          'Antigravity · Gemini Models (5h)',
          -5
        ),
      ];
      break;

    case 'audio-tts-music':
      candidates = [
        buildCloudCandidate(
          state,
          now,
          isHq ? 0.35 : 0.12,
          qty,
          isHq ? 'Gemini Pro TTS + Lyria 3 API' : 'Gemini Flash TTS API'
        ),
        buildFlowCandidate(
          state,
          isHq ? 40 : 15,
          qty,
          'flow.google.com · Audio + Scene Render'
        ),
        buildPercentPoolCandidate(
          state,
          'notebooklm',
          isHq ? 10 : 5,
          qty,
          'NotebookLM · Audio Overview',
          18
        ),
      ];
      break;

    case 'coding-sprint':
      candidates = [
        buildPercentPoolCandidate(
          state,
          'antigravity',
          isHq ? 2.6 : 1.2,
          qty,
          isHq ? 'Antigravity · Gemini 4 Neon High' : 'Antigravity · Gemini 4 Hydrogen',
          32
        ),
        buildPercentPoolCandidate(
          state,
          'antigravity-partner',
          isHq ? 3.0 : 1.4,
          qty,
          isHq ? 'Antigravity · Claude Opus 5.5' : 'Antigravity · Claude Sonnet 5.5',
          34
        ),
        buildDailyRequestsCandidate(
          state,
          isHq ? 4 : 2,
          qty,
          'Gemini CLI · Terminal Agent',
          8
        ),
      ];
      break;

    case 'deep-research':
      candidates = [
        buildPercentPoolCandidate(
          state,
          'notebooklm',
          isHq ? 12 : 6,
          qty,
          'NotebookLM · Multi-Source Synthesis',
          24
        ),
        buildPercentPoolCandidate(
          state,
          'gemini-app',
          isHq ? 25 : 15,
          qty,
          'gemini.google.com · Deep Research',
          18
        ),
        buildCloudCandidate(
          state,
          now,
          isHq ? 2.4 : 0.85,
          qty,
          'Gemini Interactions API · Deep Research'
        ),
      ];
      break;
  }

  // Score and select winner
  const scored = candidates.map((c) => ({ c, score: scoreCandidate(c) }));
  const nonBlocked = scored.filter((item) => !item.c.blockedReason);
  const bestItem =
    nonBlocked.length > 0
      ? [...nonBlocked].sort((a, b) => b.score - a.score)[0]
      : null;

  const options: SimulatedPoolOption[] = scored.map(({ c }) => {
    const isBest = Boolean(bestItem && bestItem.c === c);
    let status: SimulatedOptionStatus;
    let statusBadge: string;

    if (c.blockedReason) {
      status = 'blocked';
      statusBadge = 'Blocked';
    } else if (isBest) {
      status = 'recommended';
      statusBadge = 'Best Pool';
    } else if (
      c.option.outOfPocketUsd > 0 ||
      c.option.remainingConsumptionPct >= (c.tightThresholdPct ?? 70)
    ) {
      status = 'tight';
      statusBadge = c.option.outOfPocketUsd > 0 ? 'Cash Spend' : 'Tight Fit';
    } else {
      status = 'viable';
      statusBadge = 'Viable';
    }

    return {
      ...c.option,
      status,
      statusBadge,
      isBest,
    };
  });

  // Sort best first, then viable, then tight, then blocked
  const orderRank: Record<SimulatedOptionStatus, number> = {
    recommended: 0,
    viable: 1,
    tight: 2,
    blocked: 3,
  };
  options.sort((a, b) => orderRank[a.status] - orderRank[b.status]);

  const winner = options.find((o) => o.isBest) ?? null;

  const headline = winner
    ? `Run ${qty} ${preset.unitLabel} on ${winner.shortName} (${winner.costDisplay}) — ${winner.beforeDisplay} → ${winner.afterDisplay}.`
    : `All candidate pools are tight or blocked for ${qty} ${preset.unitLabel} — reduce batch size or wait for refill.`;

  return {
    preset,
    qty,
    quality,
    winner,
    options,
    headline,
    disclaimer:
      'Estimates reflect 2026 Google Flow credit schedules, published Gemini API rates, and typical 5h window weights — actual metering varies by prompt length & resolution.',
  };
}
