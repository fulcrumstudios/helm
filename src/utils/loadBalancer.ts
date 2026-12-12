import { PLAN_TIERS } from '../data/plans';
import type { DashboardState, PoolPressure, PoolState } from '../types/dashboard';
import { computeCreditSummary } from './creditLedger';
import { computeNextBillingReset, formatCountdown, getPoolResetInfo } from './resetTimers';

export interface PoolUtilizationStatus {
  poolId: string;
  poolName: string;
  shortName: string;
  usedPct: number; // 0..100
  remainingPct: number; // 0..100
  pressure: PoolPressure;
  summaryText: string;
  resetLabel: string;
}

export interface OffloadRecommendation {
  id: string;
  severity: 'critical' | 'warning' | 'opportunity';
  fromPoolId: string;
  fromPoolName: string;
  toPoolId: string;
  toPoolName: string;
  title: string;
  reason: string;
  suggestedTasks: string[];
  presetPrompt: string;
}

export interface PoolBalanceAnalysis {
  balanceScore: number; // 0..100
  scoreLabel: 'Well Balanced' | 'Mild Imbalance' | 'Bottleneck Detected';
  hotPools: PoolUtilizationStatus[];
  healthyPools: PoolUtilizationStatus[];
  coldPools: PoolUtilizationStatus[];
  allPoolStatuses: PoolUtilizationStatus[];
  offloadRecommendations: OffloadRecommendation[];
  summarySentence: string;
}

export interface WorkflowSplitStep {
  stepNumber: number;
  phase: string;
  poolId: string;
  poolName: string;
  tools: string;
  whyHere: string;
}

export interface WorkflowSplitBlueprint {
  id: string;
  title: string;
  tagline: string;
  idealFor: string;
  steps: WorkflowSplitStep[];
}

const CORE_LOAD_BALANCE_POOL_IDS = [
  'gemini-app',
  'antigravity',
  'antigravity-partner',
  'google-flow',
  'cloud-credits',
  'jules',
  'notebooklm',
  'gemini-cli',
];

function classifyPressure(usedPct: number, active: boolean): PoolPressure {
  if (!active) return 'inactive';
  if (usedPct >= 65) return 'hot';
  if (usedPct >= 20) return 'healthy';
  return 'cold';
}

function evaluatePoolStatus(
  pool: PoolState,
  state: DashboardState,
  now: Date
): PoolUtilizationStatus {
  const reset = getPoolResetInfo(pool, state.billingDayOfMonth, now);
  const resetLabel = reset.primaryResetAt
    ? formatCountdown(reset.primaryResetAt.getTime() - now.getTime(), true)
    : reset.primaryLabel;

  if (pool.metering === 'dual_percent') {
    const remainingPct = Math.min(100, Math.max(0, pool.primaryRemainingPct));
    const usedPct = 100 - remainingPct;
    return {
      poolId: pool.id,
      poolName: pool.name,
      shortName: pool.shortName,
      usedPct,
      remainingPct,
      pressure: classifyPressure(usedPct, true),
      summaryText: `${remainingPct}% left (5h) · ${pool.weeklyRemainingPct}% wk`,
      resetLabel,
    };
  }

  if (pool.metering === 'cloud_vault') {
    const vault = computeCreditSummary(state.creditTranches, now);
    const spec = PLAN_TIERS[state.selectedTier];
    const active = spec.cloudMonthlyCreditUsd > 0 || vault.activeBalanceUsd > 0 || vault.unclaimedUsd > 0;
    const totalAvail = vault.activeBalanceUsd + vault.totalSpentUsd;
    const usedPct =
      totalAvail > 0 ? Math.min(100, Math.round((vault.totalSpentUsd / totalAvail) * 100)) : 0;
    const remainingPct = 100 - usedPct;
    return {
      poolId: pool.id,
      poolName: pool.name,
      shortName: pool.shortName,
      usedPct,
      remainingPct,
      pressure: classifyPressure(usedPct, active),
      summaryText: `$${vault.activeBalanceUsd.toFixed(0)} stacked${
        vault.unclaimedUsd > 0 ? ` (+$${vault.unclaimedUsd.toFixed(0)} unclaimed)` : ''
      }`,
      resetLabel: vault.expiringSoonUsd > 0 ? `$${vault.expiringSoonUsd.toFixed(0)} <60d` : '12-mo FIFO',
    };
  }

  const active = pool.limit > 0;
  const usedPct = active ? Math.min(100, Math.round((pool.used / pool.limit) * 100)) : 0;
  const remainingPct = active ? Math.max(0, 100 - usedPct) : 100;
  const left = Math.max(0, Math.round(pool.limit - pool.used));

  return {
    poolId: pool.id,
    poolName: pool.name,
    shortName: pool.shortName,
    usedPct,
    remainingPct,
    pressure: classifyPressure(usedPct, active),
    summaryText: active
      ? `${left.toLocaleString()} / ${pool.limit.toLocaleString()} ${pool.unit} left`
      : 'Not included on tier',
    resetLabel,
  };
}

/**
 * Deterministic real-time analysis of subscription load balance, hot bottlenecks,
 * idle sibling pools, and concrete From -> To offload moves.
 */
export function analyzePoolBalance(
  state: DashboardState,
  now: Date = new Date()
): PoolBalanceAnalysis {
  const statuses: PoolUtilizationStatus[] = CORE_LOAD_BALANCE_POOL_IDS.map((id) => state.pools[id])
    .filter((p): p is PoolState => Boolean(p && p.visible))
    .map((p) => evaluatePoolStatus(p, state, now));

  const byId = new Map(statuses.map((s) => [s.poolId, s]));
  const hotPools = statuses.filter((s) => s.pressure === 'hot');
  const healthyPools = statuses.filter((s) => s.pressure === 'healthy');
  const coldPools = statuses.filter((s) => s.pressure === 'cold');

  const recommendations: OffloadRecommendation[] = [];

  const agy = byId.get('antigravity');
  const agyPartner = byId.get('antigravity-partner');
  const gem = byId.get('gemini-app');
  const flow = byId.get('google-flow');
  const jules = byId.get('jules');
  const nlm = byId.get('notebooklm');
  const cloud = byId.get('cloud-credits');

  const vault = computeCreditSummary(state.creditTranches, now);
  const nextBilling = computeNextBillingReset(state.billingDayOfMonth, now);
  const daysToBilling = Math.max(
    0,
    Math.ceil((nextBilling.getTime() - now.getTime()) / (24 * 3600 * 1000))
  );

  // Rule 0: Antigravity Gemini Models getting hot/worn while Antigravity Claude & GPT pool is wide open
  const agyPoolState = state.pools['antigravity'];
  if (
    agy &&
    agyPoolState &&
    (agy.remainingPct <= 45 || agyPoolState.weeklyRemainingPct <= 75) &&
    agyPartner &&
    agyPartner.remainingPct >= 80
  ) {
    recommendations.push({
      id: 'shift-agy-gemini-to-partner',
      severity: agy.remainingPct <= 25 ? 'critical' : 'opportunity',
      fromPoolId: 'antigravity',
      fromPoolName: 'Antigravity · Gemini Models',
      toPoolId: 'antigravity-partner',
      toPoolName: 'Antigravity · Claude & GPT',
      title: `Antigravity Claude & GPT pool is ${agyPartner.remainingPct}% open while Gemini Models is at ${agyPoolState.weeklyRemainingPct}% weekly`,
      reason:
        'Antigravity maintains a completely separate 5-hour + weekly limit for Claude Opus/Sonnet & GPT models. Shifting select coding or review turns there preserves your Gemini weekly ceiling.',
      suggestedTasks: [
        'Second-opinion architecture & PR code reviews with Claude Opus/Sonnet',
        'Complex state-machine or refactoring sprints while Gemini 5h/weekly cools down',
        'Split Orchestrator vs Executor model groups across pools',
      ],
      presetPrompt: `In Google Antigravity, my Gemini Models pool is at ${agy.remainingPct}% (5h) / ${agyPoolState.weeklyRemainingPct}% (weekly) while my separate Claude & GPT pool is ${agyPartner.remainingPct}% untouched. Look at my projects and recommend which coding/review tasks to run on Claude/GPT vs Gemini Models.`,
    });
  }

  // Rule 1: Antigravity hot -> offload async repo work to Jules
  if (agy && agy.remainingPct <= 40 && jules && jules.pressure !== 'inactive' && jules.usedPct < 45) {
    const julesPool = state.pools['jules'];
    const julesLeft = Math.max(0, (julesPool?.limit ?? 0) - (julesPool?.used ?? 0));
    recommendations.push({
      id: 'shift-agy-to-jules',
      severity: agy.remainingPct <= 20 ? 'critical' : 'warning',
      fromPoolId: 'antigravity',
      fromPoolName: 'Google Antigravity',
      toPoolId: 'jules',
      toPoolName: 'Jules Coding Agent',
      title: `Antigravity at ${agy.remainingPct}% left — shift async PRs & tests to Jules`,
      reason: `Jules runs on a completely separate rolling 24h pool (${julesLeft} tasks still open today) and doesn't touch your 5h Antigravity quota${
        state.familySharingEnabled ? ' (which is shared with your Google One family group!)' : '.'
      }`,
      suggestedTasks: [
        'Unit test coverage & edge-case test files',
        'Dependency bumps, lint/typecheck sweeps, and README updates',
        'Well-scoped GitHub issue bugfixes that can run asynchronously in parallel',
      ],
      presetPrompt: `My Google Antigravity 5h pool is down to ${agy.remainingPct}% remaining while Jules still has ${julesLeft} daily tasks available. Look at my GitHub repos and give me a concrete split of which tasks to run in Jules vs keep in Antigravity.`,
    });
  }

  // Rule 2: Antigravity hot -> offload planning, specs & doc reading to Gemini App
  if (agy && agy.remainingPct <= 40 && gem && gem.remainingPct >= 55) {
    recommendations.push({
      id: 'shift-agy-to-gemini',
      severity: 'warning',
      fromPoolId: 'antigravity',
      fromPoolName: 'Google Antigravity',
      toPoolId: 'gemini-app',
      toPoolName: 'Gemini App & Web',
      title: `Move architecture planning & Deep Research to Gemini App (${gem.remainingPct}% left)`,
      reason:
        'Gemini App has an independent 5-hour/weekly compute pool (and stays individual even in a Family Group). Reserve Antigravity strictly for multi-file IDE/CLI execution.',
      suggestedTasks: [
        'System architecture brainstorming & RFC drafts (1M token context)',
        'Deep Research library comparisons & API spec lookups',
        'Debugging conceptual questions before editing code',
      ],
      presetPrompt: `Antigravity is low (${agy.remainingPct}% left) while Gemini App still has ${gem.remainingPct}% left. Build a two-window coding workflow splitting planning/research in Gemini App from execution in Antigravity.`,
    });
  }

  // Rule 3: Gemini App hot -> offload Nano Banana 3 & Veo to Google Flow
  if (gem && gem.remainingPct <= 45 && flow && flow.pressure !== 'inactive' && flow.usedPct < 60) {
    const flowPool = state.pools['google-flow'];
    const flowLeft = Math.max(0, (flowPool?.limit ?? 0) - (flowPool?.used ?? 0));
    recommendations.push({
      id: 'shift-gemini-to-flow',
      severity: gem.remainingPct <= 20 ? 'critical' : 'warning',
      fromPoolId: 'gemini-app',
      fromPoolName: 'Gemini App & Web',
      toPoolId: 'google-flow',
      toPoolName: 'Google Flow Credits',
      title: `Move Nano Banana 3 & Veo work into Google Flow (${flowLeft.toLocaleString()} credits open)`,
      reason:
        'Image & video generation inside Gemini App burns through your 5h chat compute pool rapidly. Google Flow uses a separate monthly credit balance that resets on your billing date anyway.',
      suggestedTasks: [
        'Nano Banana 3 layered UI mockups, banners & visual assets',
        'Veo product demos, game trailers, and 4K upscales',
        'Whisk style explorations and storyboard iterations',
      ],
      presetPrompt: `My Gemini App pool is at ${gem.remainingPct}% while I still have ${flowLeft.toLocaleString()} unused Google Flow credits. Show me how to shift my image/video workflows to Flow for my GitHub projects.`,
    });
  }

  // Rule 4: Gemini App hot -> offload multi-doc Q&A to NotebookLM
  if (gem && gem.remainingPct <= 50 && nlm && nlm.remainingPct >= 70) {
    recommendations.push({
      id: 'shift-gemini-to-nlm',
      severity: 'opportunity',
      fromPoolId: 'gemini-app',
      fromPoolName: 'Gemini App & Web',
      toPoolId: 'notebooklm',
      toPoolName: 'NotebookLM',
      title: `Offload doc/codebase reading & digests to NotebookLM (${nlm.remainingPct}% left)`,
      reason:
        'NotebookLM uses its own separate 5h/weekly compute pool and handles 300–600 grounded sources per notebook plus Audio/Video Overviews without draining Gemini App.',
      suggestedTasks: [
        'Upload PDFs, design specs, or repo docs for grounded Q&A',
        'Generate Audio Overviews to review specs while away from the desk',
        'Create Cinematic Video Overviews (Ultra) for project onboarding',
      ],
      presetPrompt: `NotebookLM is sitting at ${nlm.remainingPct}% remaining while my other pools are busier. How should I incorporate NotebookLM notebooks and Audio/Video Overviews into my development workflow?`,
    });
  }

  // Rule 5: Consumer compute hot OR expiring Cloud credits -> shift batch workloads to AI Studio API
  if (
    cloud &&
    cloud.pressure !== 'inactive' &&
    (vault.expiringSoonUsd > 0 ||
      ((agy && agy.remainingPct <= 45) || (gem && gem.remainingPct <= 45)) &&
        vault.activeBalanceUsd >= 25)
  ) {
    recommendations.push({
      id: 'shift-to-cloud-api',
      severity: vault.expiringSoonUsd > 0 ? 'critical' : 'opportunity',
      fromPoolId: agy && agy.remainingPct <= 45 ? 'antigravity' : 'gemini-app',
      fromPoolName: agy && agy.remainingPct <= 45 ? 'Google Antigravity' : 'Gemini App & Web',
      toPoolId: 'cloud-credits',
      toPoolName: 'Cloud / AI Studio Credits',
      title:
        vault.expiringSoonUsd > 0
          ? `Burn $${vault.expiringSoonUsd.toFixed(2)} expiring Cloud credits on batch API tasks`
          : `Use $${vault.activeBalanceUsd.toFixed(0)} stacked AI Studio credits to bypass 5h walls`,
      reason:
        vault.expiringSoonUsd > 0
          ? 'Oldest 12-month Cloud credit tranches expire FIFO within 60 days — route scripted evaluations, bulk summarization, TTS, or image generation through Gemini API.'
          : 'Your monthly AI Studio credits stack independently of consumer 5-hour windows. Batch scripts and evals belong on the API.',
      suggestedTasks: [
        'Automated test/eval harnesses via gemini-4-hydrogen or gemini-3.5-flash-lite',
        'Voiceovers & audio cues via gemini-3.8-flash-tts or lyria-3.5 music',
        'Bulk asset generation via gemini-nano-banana-2.1 API scripts',
      ],
      presetPrompt: `I have $${vault.activeBalanceUsd.toFixed(2)} in stacked Cloud / AI Studio credits ($${vault.expiringSoonUsd.toFixed(2)} expiring within 60 days). Suggest 3 concrete API scripts tailored to my GitHub repos to use those credits productively.`,
    });
  }

  // Rule 6: Flow credits sitting heavily unused with <= 12 days to billing reset
  if (flow && flow.pressure !== 'inactive' && flow.remainingPct >= 50 && daysToBilling <= 12) {
    const flowPool = state.pools['google-flow'];
    const flowLeft = Math.max(0, (flowPool?.limit ?? 0) - (flowPool?.used ?? 0));
    const alreadyHasFlow = recommendations.some((r) => r.toPoolId === 'google-flow');
    if (!alreadyHasFlow) {
      recommendations.push({
        id: 'use-expiring-flow',
        severity: daysToBilling <= 5 ? 'critical' : 'opportunity',
        fromPoolId: 'google-flow',
        fromPoolName: 'Idle Monthly Pool',
        toPoolId: 'google-flow',
        toPoolName: 'Google Flow Credits',
        title: `${flowLeft.toLocaleString()} Flow credits reset in ${daysToBilling}d (~${Math.floor(
          flowLeft / 100
        )} HQ Veo clips unused)`,
        reason:
          'Monthly Google Flow credits reset on your billing renewal date instead of rolling over indefinitely — turn them into trailers, UI concepts, or Nano Banana 3 layered graphics.',
        suggestedTasks: [
          'Generate a 15-second launch teaser or gameplay clip with Veo',
          'Create README hero banners and social cards with Nano Banana 3 Studio',
          'Batch Whisk moodboards for upcoming projects',
        ],
        presetPrompt: `I still have ${flowLeft.toLocaleString()} unused Google Flow credits resetting in ${daysToBilling} days. Where in my GitHub projects could I incorporate Flow, Veo, or Nano Banana 3 right now?`,
      });
    }
  }

  // Rule 7: Unclaimed monthly Cloud credit grant
  if (vault.unclaimedUsd > 0) {
    recommendations.push({
      id: 'claim-cloud-grant',
      severity: 'warning',
      fromPoolId: 'cloud-credits',
      fromPoolName: 'Unclaimed Perk',
      toPoolId: 'cloud-credits',
      toPoolName: 'Cloud / AI Studio Credits',
      title: `Claim your $${vault.unclaimedUsd.toFixed(0)} monthly AI Studio credit grant`,
      reason:
        'Each claimed monthly grant stacks for 12 months in your Cloud Billing account — don’t leave recurring developer credits unclaimed.',
      suggestedTasks: [
        'Open AI Studio billing and verify your Google One plan link',
        'Mark the grant claimed in PoolDeck Credits & ROI tab',
      ],
      presetPrompt: `Walk me through getting maximum ROI from my $${vault.unclaimedUsd.toFixed(0)}/mo Cloud / AI Studio credits alongside my other pools.`,
    });
  }

  // Compute Balance Score (0..100)
  let score = 92;
  // Penalize severe imbalance: hot pools existing simultaneously with cold pools
  if (hotPools.length > 0 && coldPools.length > 0) {
    score -= Math.min(34, hotPools.length * 12 + coldPools.length * 4);
  }
  // Penalize critical recommendations
  for (const rec of recommendations) {
    if (rec.severity === 'critical') score -= 12;
    else if (rec.severity === 'warning') score -= 7;
    else score -= 3;
  }
  // Small bonus for active healthy pools
  score += Math.min(8, healthyPools.length * 2);

  const balanceScore = Math.max(15, Math.min(100, Math.round(score)));
  const scoreLabel: PoolBalanceAnalysis['scoreLabel'] =
    balanceScore >= 78
      ? 'Well Balanced'
      : balanceScore >= 52
        ? 'Mild Imbalance'
        : 'Bottleneck Detected';

  let summarySentence = 'Your usage is spread smoothly across your active Google AI pools.';
  if (recommendations.length > 0) {
    summarySentence = recommendations[0].title;
  }

  return {
    balanceScore,
    scoreLabel,
    hotPools,
    healthyPools,
    coldPools,
    allPoolStatuses: statuses,
    offloadRecommendations: recommendations,
    summarySentence,
  };
}

/**
 * Builds the 4 multi-pool workflow split blueprints, with the 4th blueprint ("Emergency 5h Cap Failover")
 * dynamically ordering your currently coolest untouched pools first.
 */
export function buildWorkflowSplitBlueprints(
  state: DashboardState,
  now: Date = new Date()
): WorkflowSplitBlueprint[] {
  const analysis = analyzePoolBalance(state, now);
  const coolest = [...analysis.allPoolStatuses]
    .filter((s) => s.pressure !== 'inactive')
    .sort((a, b) => a.usedPct - b.usedPct)
    .slice(0, 4);

  const failoverSteps: WorkflowSplitStep[] = coolest.map((s, idx) => {
    const toolMap: Record<string, { tools: string; why: string; phase: string }> = {
      jules: {
        phase: 'Async Background PRs',
        tools: 'Jules Coding Agent (24h pool)',
        why: `Currently ${s.remainingPct}% open — queue tests, bugfixes, and refactors while your 5h window cools down.`,
      },
      'gemini-app': {
        phase: 'Planning & Deep Research',
        tools: 'Gemini App (1M context · Deep Research)',
        why: `Currently ${s.remainingPct}% left — independent individual pool for specs, docs, and architecture.`,
      },
      notebooklm: {
        phase: 'Grounded Doc Synthesis',
        tools: 'NotebookLM (Audio / Video Overviews)',
        why: `Currently ${s.remainingPct}% left — upload specs/code docs for Q&A without touching chat or IDE pools.`,
      },
      'google-flow': {
        phase: 'Visuals, UI & Trailers',
        tools: 'Google Flow · Veo · Nano Banana 3 Studio',
        why: `Currently ${s.remainingPct}% left — switch gears to creative assets using monthly Flow credits.`,
      },
      'cloud-credits': {
        phase: 'Scripted API & Evals',
        tools: 'AI Studio / Gemini API (12-mo credits)',
        why: `${s.summaryText} — run scripts, evals, TTS, or batch generations via API with zero 5h consumer cap.`,
      },
      'gemini-cli': {
        phase: 'Terminal Quick Tasks',
        tools: 'Gemini CLI / Code Assist (Daily UTC pool)',
        why: `Currently ${s.remainingPct}% left — handle lightweight terminal tasks on the daily request quota.`,
      },
      antigravity: {
        phase: 'Interactive Agent Coding (Gemini)',
        tools: 'Antigravity · Gemini Models (Neon / Carbon / Hydrogen)',
        why: `Currently ${s.remainingPct}% left — wide open for multi-file coding and browser verification.`,
      },
      'antigravity-partner': {
        phase: 'Partner Agent Coding (Claude / GPT)',
        tools: 'Antigravity · Claude & GPT (Separate 5h + Weekly Pool)',
        why: `Currently ${s.remainingPct}% open — independent Antigravity partner pool untouched by Gemini usage.`,
      },
    };
    const meta = toolMap[s.poolId] ?? {
      phase: s.shortName,
      tools: s.poolName,
      why: `Currently ${s.remainingPct}% available.`,
    };
    return {
      stepNumber: idx + 1,
      phase: meta.phase,
      poolId: s.poolId,
      poolName: s.poolName,
      tools: meta.tools,
      whyHere: meta.why,
    };
  });

  return [
    {
      id: 'bp-feature-ship',
      title: 'Ship a Feature / Large Refactor',
      tagline: 'Stop burning 100% of Antigravity on one sprint — split across 4 separate pools.',
      idealFor: 'Multi-file web/game features, migrations, and PR series',
      steps: [
        {
          stepNumber: 1,
          phase: 'Spec & Research',
          poolId: 'gemini-app',
          poolName: 'Gemini App & Web',
          tools: 'Deep Research · Gemini 4 Carbon (1M ctx)',
          whyHere: 'Independent individual 5h pool — keeps Antigravity 100% fresh for actual code edits.',
        },
        {
          stepNumber: 2,
          phase: 'Core Architecture & Live UI',
          poolId: 'antigravity',
          poolName: 'Google Antigravity',
          tools: 'Antigravity IDE / App · Browser Verification',
          whyHere: 'Spend your Antigravity 5h quota strictly on interactive multi-file edits and live debugging.',
        },
        {
          stepNumber: 3,
          phase: 'Tests, Docs & Follow-Up PRs',
          poolId: 'jules',
          poolName: 'Jules Coding Agent',
          tools: 'Jules Async GitHub Tasks (up to 60 concurrent)',
          whyHere: 'Separate 24h task pool — delegate unit test expansion, lint cleanup, and docs in parallel.',
        },
        {
          stepNumber: 4,
          phase: 'Automated Evals & Benchmarks',
          poolId: 'cloud-credits',
          poolName: 'Cloud / AI Studio Credits',
          tools: 'Gemini 4 Hydrogen / Flash-Lite API',
          whyHere: 'Burns stacking 12-month Cloud credits instead of consumer rate limits.',
        },
      ],
    },
    {
      id: 'bp-media-trailer',
      title: 'Game Assets, UI Pack & Launch Trailer',
      tagline: 'Keep Gemini chat wide open by routing creative renders through Flow & API credits.',
      idealFor: 'Indie games, product launches, README banners, and video promos',
      steps: [
        {
          stepNumber: 1,
          phase: 'Script & Shot List',
          poolId: 'gemini-app',
          poolName: 'Gemini App & Web',
          tools: 'Gemini 4 Neon · Canvas',
          whyHere: 'Lightweight text planning consumes almost zero of your 5h chat pool.',
        },
        {
          stepNumber: 2,
          phase: 'Hero Visuals & Trailer Clips',
          poolId: 'google-flow',
          poolName: 'Google Flow Credits',
          tools: 'Nano Banana 3 Studio · Veo · Whisk · 4K Upscale',
          whyHere: 'Uses expiring monthly Flow credits instead of draining your 5h Gemini App limit.',
        },
        {
          stepNumber: 3,
          phase: 'Voiceovers, SFX & Batch Sprites',
          poolId: 'cloud-credits',
          poolName: 'Cloud / AI Studio Credits',
          tools: 'gemini-3.8-flash-tts · lyria-3.5 · gemini-nano-banana-2.1',
          whyHere: 'Generates reproducible batch assets via script while spending expiring Cloud credit tranches.',
        },
      ],
    },
    {
      id: 'bp-research-deck',
      title: 'Deep Research & Knowledge Hub',
      tagline: 'Combine NotebookLM grounded notebooks with Gemini web sweeps and Workspace AI.',
      idealFor: 'Technical due diligence, learning new frameworks, and team onboarding',
      steps: [
        {
          stepNumber: 1,
          phase: 'Document Hub & Podcasts',
          poolId: 'notebooklm',
          poolName: 'NotebookLM',
          tools: '300–600 Sources · Audio & Cinematic Video Overviews',
          whyHere: 'Dedicated NotebookLM compute pool keeps heavy PDF/repo ingestion off Gemini App.',
        },
        {
          stepNumber: 2,
          phase: 'Live Web Synthesis',
          poolId: 'gemini-app',
          poolName: 'Gemini App & Web',
          tools: 'Deep Research · Gemini 4 Carbon',
          whyHere: 'Best for real-time web discovery that isn’t in your static source files yet.',
        },
        {
          stepNumber: 3,
          phase: 'Docs, Slides & Email Rollout',
          poolId: 'labs-frontier',
          poolName: 'Labs, Frontier & Workspace AI',
          tools: 'Gemini in Docs, Slides, Sheets & Gmail',
          whyHere: 'Included Pro/Ultra entitlement — polish deliverables directly inside Google Workspace.',
        },
      ],
    },
    {
      id: 'bp-emergency-failover',
      title: 'Emergency 5-Hour Cap Failover (Live)',
      tagline: 'Hit 0% mid-session? Ranked live from your coolest open pools right now.',
      idealFor: 'Staying productive without waiting for a 5-hour refill or buying Top-Up credits',
      steps: failoverSteps,
    },
  ];
}
