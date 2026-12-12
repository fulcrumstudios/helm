import { BUILTIN_SPECS_FEED } from '../data/planNotices';
import type {
  AccentTone,
  DashboardState,
  ExecutionTargetId,
  NextMoveCard,
  PlaybookPolicyState,
  ProjectHandoffBrief,
  ProjectSignalBundle,
  ProjectSignalItem,
  PromptArchetypeId,
} from '../types/dashboard';
import { diagnoseCreditBillingHealth } from './creditDiagnostic';
import { computeCreditSummary } from './creditLedger';
import { buildMergedProjectSignalBundles } from './githubProjectSignals';
import { createDefaultPlaybookPolicy } from './metaCoach';
import { getPoolSunsetNotice } from './planRadar';
import { computeNextBillingReset, formatCountdown, getPoolResetInfo } from './resetTimers';

interface ExecutionTargetSpec {
  id: ExecutionTargetId;
  label: string;
  poolId: string;
  accent: AccentTone;
  launchUrl?: string;
  launchUrlLabel?: string;
  safeCliTemplate?: string;
}

export const EXECUTION_TARGETS: Record<ExecutionTargetId, ExecutionTargetSpec> = {
  codex_astra: {
    id: 'codex_astra',
    label: 'Codex · GPT-6.3-Astra',
    poolId: 'openai-codex',
    accent: 'emerald',
    launchUrl: 'https://chatgpt.com/codex/settings/usage',
    launchUrlLabel: 'Codex',
    safeCliTemplate: 'codex -m gpt-6.3-astra',
  },
  antigravity_claude: {
    id: 'antigravity_claude',
    label: 'Antigravity · Claude 5.5 (3P)',
    poolId: 'antigravity-partner',
    accent: 'violet',
    launchUrl: 'https://antigravity.google/',
    launchUrlLabel: 'Antigravity',
    safeCliTemplate: 'agy --model claude-sonnet-5-5-high',
  },
  antigravity_gemini: {
    id: 'antigravity_gemini',
    label: 'Antigravity · Gemini 4 Neon',
    poolId: 'antigravity',
    accent: 'blue',
    launchUrl: 'https://antigravity.google/',
    launchUrlLabel: 'Antigravity',
    safeCliTemplate: 'agy --model gemini-4-neon-high',
  },
  claude_code: {
    id: 'claude_code',
    label: 'Claude Code · Anthropic Direct',
    poolId: 'claude-code',
    accent: 'rose',
    launchUrl: 'https://claude.ai/settings/usage',
    launchUrlLabel: 'Claude',
    safeCliTemplate: 'claude --model sonnet',
  },
  google_flow: {
    id: 'google_flow',
    label: 'Google Flow · Veo 3.1 / Nano Banana',
    poolId: 'google-flow',
    accent: 'amber',
    launchUrl: 'https://flow.google.com/',
    launchUrlLabel: 'Open Flow',
  },
  cloud_api: {
    id: 'cloud_api',
    label: 'AI Studio / Gemini Batch API',
    poolId: 'cloud-credits',
    accent: 'emerald',
    launchUrl: 'https://aistudio.google.com/',
    launchUrlLabel: 'Open AI Studio',
  },
  gemini_cli: {
    id: 'gemini_cli',
    label: 'Gemini CLI · Daily Terminal Pool',
    poolId: 'gemini-cli',
    accent: 'emerald',
    launchUrl: 'https://github.com/google-gemini/gemini-cli',
    launchUrlLabel: 'Gemini CLI',
    safeCliTemplate: 'gemini',
  },
  notebooklm: {
    id: 'notebooklm',
    label: 'NotebookLM · Audio & Repo Brief',
    poolId: 'notebooklm',
    accent: 'violet',
    launchUrl: 'https://notebooklm.google.com/',
    launchUrlLabel: 'Open NotebookLM',
  },
  gemini_app: {
    id: 'gemini_app',
    label: 'Gemini App · Deep Research / 1M',
    poolId: 'gemini-app',
    accent: 'blue',
    launchUrl: 'https://gemini.google.com/',
    launchUrlLabel: 'Open Gemini',
  },
};

export const ARCHETYPE_LABELS: Record<PromptArchetypeId, string> = {
  regression_tests: 'Regression Tests',
  fresh_perspective_review: 'Fresh Perspective',
  ux_finishing_touches: 'Finishing Touches',
  scoped_cleanup: 'Scoped Cleanup',
  wip_branch_rescue: 'WIP Branch Rescue',
  docs_launch_polish: 'Docs & Launch',
  flow_video_visuals: 'Flow Video & Visuals',
  api_batch_or_eval: 'API Batch / Evals',
  notebooklm_briefing: 'Architecture Brief',
};

interface PoolEligibilityInfo {
  eligible: boolean;
  capacityScore: number; // 0..1
  timeSensitive: boolean;
  statusBadge: string;
  resetHint: string;
  surplusSummary: string;
}

export function evaluatePoolForPromptRouting(
  poolId: string,
  state: DashboardState,
  now: Date
): PoolEligibilityInfo {
  const pool = state.pools[poolId];
  if (!pool) {
    return {
      eligible: false,
      capacityScore: 0,
      timeSensitive: false,
      statusBadge: 'Unavailable',
      resetHint: '',
      surplusSummary: 'Pool not configured',
    };
  }

  // Respect opt-in External Subscriptions cleanly
  if (poolId === 'openai-codex' && !state.externalSubscriptions?.codexEnabled) {
    return {
      eligible: false,
      capacityScore: 0,
      timeSensitive: false,
      statusBadge: 'Opt-in off',
      resetHint: '',
      surplusSummary: 'Codex subscription not enabled',
    };
  }
  if (poolId === 'claude-code' && !state.externalSubscriptions?.claudeEnabled) {
    return {
      eligible: false,
      capacityScore: 0,
      timeSensitive: false,
      statusBadge: 'Opt-in off',
      resetHint: '',
      surplusSummary: 'Claude subscription not enabled',
    };
  }

  const sunset = getPoolSunsetNotice(poolId, BUILTIN_SPECS_FEED.notices, now);
  if (sunset?.isPastEffective) {
    return {
      eligible: false,
      capacityScore: 0,
      timeSensitive: false,
      statusBadge: 'Retired',
      resetHint: '',
      surplusSummary: `Wound down ${sunset.effectiveDate}`,
    };
  }

  if (state.poolFlags?.[poolId]?.depleted) {
    return {
      eligible: false,
      capacityScore: 0,
      timeSensitive: false,
      statusBadge: 'Depleted',
      resetHint: '',
      surplusSummary: state.poolFlags[poolId].note || 'Flagged depleted',
    };
  }

  if (pool.metering === 'cloud_vault') {
    const vault = computeCreditSummary(state.creditTranches, now);
    const diag = diagnoseCreditBillingHealth(state, now);
    if (diag.status === 'prepay_blocking_promo' || vault.activeBalanceUsd < 1) {
      return {
        eligible: false,
        capacityScore: 0,
        timeSensitive: false,
        statusBadge: diag.status === 'prepay_blocking_promo' ? '402 Paused' : '$0 active',
        resetHint: '',
        surplusSummary: 'Cloud credits unavailable',
      };
    }
    const urgencyBoost = vault.expiringSoonUsd > 0 ? 0.25 : 0;
    const capScore = Math.min(1, 0.55 + Math.min(0.25, vault.activeBalanceUsd / 200) + urgencyBoost);
    return {
      eligible: true,
      capacityScore: capScore,
      timeSensitive: vault.expiringSoonUsd > 0,
      statusBadge: `$${vault.activeBalanceUsd.toFixed(0)} promo ready`,
      resetHint: vault.expiringSoonUsd > 0 ? `$${vault.expiringSoonUsd.toFixed(0)} <60d` : '12-mo FIFO stack',
      surplusSummary: `$${vault.activeBalanceUsd.toFixed(2)} in active monthly promo credits ($0 cash)`,
    };
  }

  if (pool.metering === 'dual_percent') {
    // Treat 5h and weekly limits as joint constraints — never average them!
    const eff = Math.min(pool.primaryRemainingPct, pool.weeklyRemainingPct);
    if (eff <= 5) {
      return {
        eligible: false,
        capacityScore: 0,
        timeSensitive: false,
        statusBadge: `${eff}% left`,
        resetHint: 'Near cap',
        surplusSummary: 'Window nearly exhausted',
      };
    }
    const reset = getPoolResetInfo(pool, state.billingDayOfMonth, now);
    const ms5h = reset.primaryResetAt ? reset.primaryResetAt.getTime() - now.getTime() : null;
    const msWk = reset.secondaryResetAt ? reset.secondaryResetAt.getTime() - now.getTime() : null;
    const resetHint =
      pool.freshnessState === 'reset_expected'
        ? 'Reset expected'
        : ms5h !== null && ms5h > 0 && ms5h <= 6 * 3600 * 1000
          ? `5h resets ${formatCountdown(ms5h, true)}`
          : msWk !== null && msWk > 0
            ? `Wk resets ${formatCountdown(msWk, true)}`
            : 'Ready';

    const urgent5h = Boolean(ms5h !== null && ms5h > 0 && ms5h <= 4 * 3600 * 1000 && pool.primaryRemainingPct >= 50);
    const urgentWk = Boolean(msWk !== null && msWk > 0 && msWk <= 36 * 3600 * 1000 && pool.weeklyRemainingPct >= 45);
    const timeSensitive = urgent5h || urgentWk;
    const capScore = Math.min(1, (eff / 100) * 0.8 + (timeSensitive ? 0.2 : 0));

    return {
      eligible: true,
      capacityScore: capScore,
      timeSensitive,
      statusBadge: `${pool.primaryRemainingPct}% 5h · ${pool.weeklyRemainingPct}% wk`,
      resetHint,
      surplusSummary: `${pool.shortName} has ${pool.primaryRemainingPct}% 5h / ${pool.weeklyRemainingPct}% weekly headroom (${resetHint})`,
    };
  }

  if (pool.metering === 'numeric_credits' || pool.metering === 'daily_requests') {
    const remaining = Math.max(0, Math.round(pool.limit - pool.used));
    const remPct = pool.limit > 0 ? remaining / pool.limit : 0;
    if (pool.limit <= 0 || remPct < 0.08) {
      return {
        eligible: false,
        capacityScore: 0,
        timeSensitive: false,
        statusBadge: 'Low',
        resetHint: '',
        surplusSummary: 'Insufficient remaining credits',
      };
    }
    const nextBilling = computeNextBillingReset(state.billingDayOfMonth, now);
    const daysToReset = Math.max(0, Math.ceil((nextBilling.getTime() - now.getTime()) / (24 * 3600 * 1000)));
    const isFlow = poolId === 'google-flow';
    const timeSensitive = isFlow && remPct >= 0.5 && daysToReset <= 14;
    const capScore = Math.min(1, remPct * 0.8 + (isFlow && remPct >= 0.7 ? 0.2 : 0));

    return {
      eligible: true,
      capacityScore: capScore,
      timeSensitive,
      statusBadge: `${remaining.toLocaleString()} ${pool.unit} left`,
      resetHint: isFlow ? `Resets in ${daysToReset}d` : 'Resets 00:00 UTC',
      surplusSummary: isFlow
        ? `${remaining.toLocaleString()} monthly Flow credits sitting open (resets on day ${state.billingDayOfMonth})`
        : `${remaining.toLocaleString()} / ${pool.limit.toLocaleString()} daily ${pool.unit} open`,
    };
  }

  return {
    eligible: false,
    capacityScore: 0,
    timeSensitive: false,
    statusBadge: 'Passive',
    resetHint: '',
    surplusSummary: 'Not an active execution pool',
  };
}

function makeFingerprint(projectId: string, archetype: PromptArchetypeId, sig: ProjectSignalItem): string {
  const keyFiles = (sig.files || []).slice(0, 2).join(',') || sig.branch || sig.kind;
  return `${projectId}::${archetype}::${keyFiles}`.toLowerCase().slice(0, 96);
}

interface CandidateSeed {
  archetype: PromptArchetypeId;
  signal: ProjectSignalItem;
  impactBase: number; // 0..1
  evidenceBase: number; // 0..1
  estMinutes: number;
  preferredTargets: ExecutionTargetId[];
  title: string;
  deliverable: string;
  verification: string;
  promptText: string;
  isExplorationCandidate?: boolean;
}

function buildCandidatesForProject(project: ProjectSignalBundle): CandidateSeed[] {
  const out: CandidateSeed[] = [];
  const fileList = (sig: ProjectSignalItem) =>
    sig.files && sig.files.length > 0 ? sig.files.slice(0, 4).join(', ') : project.name;

  for (const sig of project.signals) {
    const evScore = sig.confidence === 'high' ? 0.92 : sig.confidence === 'medium' ? 0.72 : 0.48;

    if (sig.kind === 'code_without_tests') {
      out.push({
        archetype: 'regression_tests',
        signal: sig,
        impactBase: 0.9,
        evidenceBase: evScore,
        estMinutes: 20,
        preferredTargets: ['codex_astra', 'antigravity_claude', 'antigravity_gemini', 'claude_code', 'gemini_cli'],
        title: `Lock down recent ${project.name} changes with regression tests`,
        deliverable: `Targeted unit/integration tests covering ${fileList(sig)} with zero behavior drift.`,
        verification: 'Run the test suite and confirm all new and existing assertions pass green.',
        promptText: [
          `Project: ${project.name} (${project.source === 'local_git' ? 'local repo' : 'GitHub repo'})`,
          `Evidence: ${sig.summary}`,
          `Focus files: ${fileList(sig)}`,
          '',
          `Task: Write focused regression tests for the recent logic changes in the files above, covering happy paths and top 2-3 edge cases. Keep changes strictly scoped to tests unless you expose a genuine bug.`,
          `Verification: Run the project test command and report exact pass/fail counts plus any edge-case bugs uncovered.`,
        ].join('\n'),
      });
    }

    if (sig.kind === 'subsystem_concentration') {
      // Cross-lab fresh perspective: pick a DIFFERENT model family from lastActiveAgent when available!
      const crossLabOrder: ExecutionTargetId[] =
        project.lastActiveAgent === 'codex'
          ? ['antigravity_claude', 'claude_code', 'antigravity_gemini', 'codex_astra']
          : ['codex_astra', 'antigravity_claude', 'claude_code', 'antigravity_gemini'];

      out.push({
        archetype: 'fresh_perspective_review',
        signal: sig,
        impactBase: 0.86,
        evidenceBase: evScore,
        estMinutes: 15,
        preferredTargets: crossLabOrder,
        title: `Fresh-perspective architecture review on ${project.name}`,
        deliverable: 'Prioritized diff audit (bugs, race conditions, dead code, simplification opportunities) + surgical fixes.',
        verification: 'Typecheck + existing tests stay 100% green after any accepted cleanup.',
        promptText: [
          `Project: ${project.name}`,
          `Evidence: ${sig.summary}`,
          `Hot files: ${fileList(sig)}`,
          '',
          `Task: Take a fresh outside perspective on the recent commits in these files. Identify the top 3 concrete risks (state bugs, subtle edge cases, UX rough edges, or unnecessary complexity) and propose minimal surgical fixes — skip generic style nitpicks.`,
          `Verification: Validate findings against real code paths; if applying fixes, run typecheck and tests and summarize exact diffs.`,
        ].join('\n'),
      });
    }

    if (sig.kind === 'visual_flow_opportunity' && project.isPublicFacing) {
      out.push({
        archetype: 'flow_video_visuals',
        signal: sig,
        impactBase: 0.78,
        evidenceBase: evScore,
        estMinutes: 20,
        preferredTargets: ['google_flow', 'cloud_api'],
        title: `Turn surplus Flow credits into a ${project.name} showcase video / visual pack`,
        deliverable: `2–3 short Veo 3.1 showcase clips (8s each) + Nano Banana 3 hero banner frames for ${project.name}.`,
        verification: 'Review generated 1080p clips/frames for clean typography, lighting, and brand fit before dropping into README or launch post.',
        isExplorationCandidate: true,
        promptText: [
          `Project: ${project.name}${project.homepage ? ` (${project.homepage})` : ''}`,
          `Evidence: ${sig.summary}`,
          '',
          `Creative Brief for Google Flow (Veo 3.1 Fast / Nano Banana 3):`,
          `1. Hero Loop (8s Veo Fast, 20 credits): Sleek dark-mode motion reveal showcasing ${project.name}'s core user experience with subtle camera push-in, crisp lighting, and zero garbled text.`,
          `2. Feature Highlight Clip (8s Veo Fast, 20 credits): Clean visual transition illustrating the latest improvements in ${fileList(sig)}.`,
          `3. Social Thumbnail / Hero Frame (Nano Banana 3, 15 credits): High-contrast 16:9 launch thumbnail matching ${project.name}'s palette.`,
        ].join('\n'),
      });

      out.push({
        archetype: 'ux_finishing_touches',
        signal: sig,
        impactBase: 0.84,
        evidenceBase: evScore,
        estMinutes: 20,
        preferredTargets: ['antigravity_gemini', 'codex_astra', 'antigravity_claude'],
        title: `Mobile & UX finishing touches on ${project.name}`,
        deliverable: 'Audit changed UI views at 360px mobile & 1440px desktop, fixing wrapping/overflow/contrast rough edges.',
        verification: 'Verify 0px horizontal overflow, 0 overlapping controls, and 0 console errors.',
        promptText: [
          `Project: ${project.name}`,
          `Evidence: ${sig.summary}`,
          `UI files: ${fileList(sig)}`,
          '',
          `Task: Inspect the recently changed UI components across narrow mobile (360px, 390px) and desktop (1440px). Check for overlapping headers, cramped toolbars, truncated labels, and keyboard/accessibility gaps. Fix reproducible polish issues cleanly without adding visual clutter.`,
          `Verification: Run build + tests and confirm 0 horizontal overflow and 0 console errors.`,
        ].join('\n'),
      });
    }

    if (sig.kind === 'dirty_working_tree' || sig.kind === 'todo_hotspot') {
      out.push({
        archetype: 'scoped_cleanup',
        signal: sig,
        impactBase: sig.kind === 'dirty_working_tree' ? 0.82 : 0.72,
        evidenceBase: evScore,
        estMinutes: 15,
        preferredTargets: ['codex_astra', 'antigravity_gemini', 'gemini_cli', 'claude_code'],
        title:
          sig.kind === 'dirty_working_tree'
            ? `Finish & cleanly commit local WIP in ${project.name}`
            : `Resolve scoped TODO/FIXME markers in ${project.name}`,
        deliverable:
          sig.kind === 'dirty_working_tree'
            ? 'Reviewed git diff, resolved loose ends, passing tests, and clean commit.'
            : `Resolved or cleanly triaged TODOs in ${fileList(sig)}.`,
        verification: 'Confirm `git status` is clean and tests/build pass.',
        promptText: [
          `Project: ${project.name}`,
          `Evidence: ${sig.summary}`,
          `Files: ${fileList(sig)}`,
          '',
          sig.kind === 'dirty_working_tree'
            ? `Task: Inspect current uncommitted changes in ${project.name}, catch any half-finished logic or leftover debug code, run tests/typecheck, and prepare a clean, focused commit.`
            : `Task: Inspect the TODO/FIXME markers in ${fileList(sig)}. Fix the small high-value ones now and remove obsolete comments; leave a brief note for anything intentionally deferred.`,
          `Verification: Run typecheck + tests and summarize what was cleaned up.`,
        ].join('\n'),
      });
    }

    if (sig.kind === 'stale_wip_branch') {
      out.push({
        archetype: 'wip_branch_rescue',
        signal: sig,
        impactBase: 0.74,
        evidenceBase: evScore,
        estMinutes: 15,
        preferredTargets: ['antigravity_claude', 'codex_astra', 'antigravity_gemini', 'claude_code'],
        title: `Triage idle branch "${sig.branch}" in ${project.name}`,
        deliverable: 'Clear merge / cherry-pick / archive recommendation with diff summary.',
        verification: 'No destructive branch deletion without explicit confirmation; main remains clean.',
        isExplorationCandidate: true,
        promptText: [
          `Project: ${project.name}`,
          `Evidence: ${sig.summary}`,
          '',
          `Task: Compare branch "${sig.branch}" against main (read-only first). List the meaningful changes still unmerged, flag any conflicts or superseded work, and recommend whether to finish/merge, cherry-pick specific commits, or safely delete the stale branch.`,
          `Verification: Present a concise diff table and wait for confirmation before merging or deleting.`,
        ].join('\n'),
      });
    }

    if (sig.kind === 'interface_docs_drift') {
      out.push({
        archetype: 'docs_launch_polish',
        signal: sig,
        impactBase: 0.7,
        evidenceBase: evScore,
        estMinutes: 15,
        preferredTargets: ['antigravity_gemini', 'gemini_cli', 'codex_astra', 'gemini_app'],
        title: `Catch up README & release notes for ${project.name}`,
        deliverable: 'Crisp, up-to-date README sections matching the latest code & CLI flags.',
        verification: 'Verify all documented commands and file links exist in the repo.',
        promptText: [
          `Project: ${project.name}`,
          `Evidence: ${sig.summary}`,
          `Recent files: ${fileList(sig)}`,
          '',
          `Task: Compare the recent changes in ${fileList(sig)} against README.md and docs. Update outdated examples, flags, or screenshots concisely so a new contributor or user sees the real current behavior.`,
          `Verification: Check every command/link mentioned and keep README crisp without bloat.`,
        ].join('\n'),
      });
    }

    if (sig.kind === 'recent_release_polish' || sig.kind === 'github_repo_momentum') {
      out.push({
        archetype: 'notebooklm_briefing',
        signal: sig,
        impactBase: 0.62,
        evidenceBase: evScore,
        estMinutes: 10,
        preferredTargets: ['notebooklm', 'gemini_app', 'cloud_api'],
        title: `Revisit ${project.name} with a fresh roadmap & NotebookLM brief`,
        deliverable: '3 concrete next milestones + optional Audio Overview script to re-enter context fast.',
        verification: 'Each milestone cites real existing modules/files in the repo.',
        isExplorationCandidate: true,
        promptText: [
          `Project: ${project.name}`,
          `Evidence: ${sig.summary}`,
          '',
          `Task: Revisit ${project.name} with fresh eyes. Summarize what is already working well, identify the 3 highest-leverage finishing touches or V2 upgrades that would make users love it, and rank them by effort-to-impact.`,
          `Verification: Tie each proposed upgrade to concrete files or user flows in ${project.name}.`,
        ].join('\n'),
      });
    }
  }

  return out;
}

export interface NextMovesGenerationResult {
  cards: NextMoveCard[];
  topCards: NextMoveCard[];
  moreCards: NextMoveCard[];
  projectCount: number;
  totalCandidatesEvaluated: number;
  surplusHighlights: Array<{ poolId: string; shortName: string; badge: string; accent: AccentTone }>;
}

/**
 * Deterministic Skill #1 (`pooldeck-prompt-agent`) opportunity scorer & card generator.
 * Exact Astra 6.3 weights:
 *   30% Project Impact · 25% Evidence Strength · 15% Agent Suitability ·
 *   15% Capacity & Reset Opportunity · 10% Learned User Preference · 5% Novelty
 * Plus >= 20% Exploration slot and project-level diversity across the Top 3 cards.
 */
export function generateNextMoveCards(
  state: DashboardState,
  now: Date = new Date()
): NextMovesGenerationResult {
  const policy: PlaybookPolicyState = {
    ...createDefaultPlaybookPolicy(now.toISOString()),
    ...(state.playbookPolicy || {}),
  };
  const muted = new Set(policy.mutedProjectIds || []);
  const nowMs = now.getTime();

  const projects = buildMergedProjectSignalBundles(state, now).filter(
    (p) => !muted.has(p.projectId)
  );

  // Pre-evaluate all execution pools once
  const poolEvalCache = new Map<string, PoolEligibilityInfo>();
  const evalPool = (poolId: string) => {
    let cached = poolEvalCache.get(poolId);
    if (!cached) {
      cached = evaluatePoolForPromptRouting(poolId, state, now);
      poolEvalCache.set(poolId, cached);
    }
    return cached;
  };

  // Compute surplus highlights strip (top 4 open active execution pools, excluding passive storage!)
  const highlightOrder = [
    'google-flow',
    'antigravity-partner',
    'openai-codex',
    'cloud-credits',
    'antigravity',
    'claude-code',
    'notebooklm',
  ];
  const surplusHighlights = highlightOrder
    .map((poolId) => {
      const info = evalPool(poolId);
      const pool = state.pools[poolId];
      if (!info.eligible || !pool) return null;
      return {
        poolId,
        shortName: pool.shortName,
        badge: info.statusBadge,
        accent: pool.accent,
        score: info.capacityScore,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ poolId, shortName, badge, accent }) => ({ poolId, shortName, badge, accent }));

  const scoredCards: NextMoveCard[] = [];
  let totalCandidatesEvaluated = 0;

  for (const project of projects) {
    const seeds = buildCandidatesForProject(project);
    for (const seed of seeds) {
      totalCandidatesEvaluated += 1;
      const fingerprint = makeFingerprint(project.projectId, seed.archetype, seed.signal);

      // Hard eligibility filter 1: dismissed / completed cooldown
      const cooldownIso = policy.cooldownUntilByFingerprint?.[fingerprint];
      if (cooldownIso && Date.parse(cooldownIso) > nowMs) {
        continue;
      }

      // Hard eligibility filter 2: pick highest-scoring eligible target from seed.preferredTargets
      let chosenTarget: ExecutionTargetSpec | null = null;
      let chosenPoolEval: PoolEligibilityInfo | null = null;
      let chosenSuitability = 0;

      for (let i = 0; i < seed.preferredTargets.length; i += 1) {
        const tSpec = EXECUTION_TARGETS[seed.preferredTargets[i]];
        const pEval = evalPool(tSpec.poolId);
        if (!pEval.eligible) continue;
        const baseSuit = Math.max(0.45, 1 - i * 0.14);
        const agentPref = policy.agentWeights?.[tSpec.id] ?? 1.0;
        const combined = baseSuit * 0.55 + pEval.capacityScore * 0.35 + ((agentPref - 0.5) / 1.0) * 0.1;
        const bestSoFar = chosenPoolEval
          ? chosenSuitability * 0.55 + chosenPoolEval.capacityScore * 0.35
          : -1;
        if (combined > bestSoFar) {
          chosenTarget = tSpec;
          chosenPoolEval = pEval;
          chosenSuitability = baseSuit;
        }
      }

      if (!chosenTarget || !chosenPoolEval) continue;

      const archWeight = policy.archetypeWeights?.[seed.archetype] ?? 1.0;
      const agentWeight = policy.agentWeights?.[chosenTarget.id] ?? 1.0;
      const projMult = policy.projectArchetypeMultipliers?.[project.projectId]?.[seed.archetype] ?? 1.0;
      const learnedNorm = Math.max(0, Math.min(1, ((archWeight * agentWeight * projMult) - 0.5) / 1.0));
      const noveltyNorm = seed.isExplorationCandidate ? 0.95 : project.recentCommitCount7d === 0 ? 0.78 : 0.5;

      const breakdown = {
        projectImpact: Math.round(seed.impactBase * 30),
        evidenceStrength: Math.round(seed.evidenceBase * 25),
        agentSuitability: Math.round(chosenSuitability * 15),
        capacityOpportunity: Math.round(chosenPoolEval.capacityScore * 15),
        learnedPreference: Math.round(learnedNorm * 10),
        novelty: Math.round(noveltyNorm * 5),
      };
      const totalScore =
        breakdown.projectImpact +
        breakdown.evidenceStrength +
        breakdown.agentSuitability +
        breakdown.capacityOpportunity +
        breakdown.learnedPreference +
        breakdown.novelty;

      const targetPool = state.pools[chosenTarget.poolId];
      const fallbackBrief: ProjectHandoffBrief = {
        whereLeftOff: `${project.name}: ${seed.signal.summary}`,
        activeBranch: seed.signal.branch ?? 'main',
        recentCommits: [],
        keyPoints: [
          ...(project.language ? [`Stack: ${project.language}`] : []),
          ...(project.homepage ? [`Live URL: ${project.homepage}`] : []),
          `Deliverable: ${seed.deliverable}`,
        ],
        openDecisions: [
          {
            id: `dec-${seed.archetype}`,
            question: `Should we prioritize "${seed.title}" now or defer it to the next sprint?`,
            optionsHint: 'Run now with surplus pool / Defer / Split scope',
          },
        ],
      };

      scoredCards.push({
        id: `move-${fingerprint.replace(/[^a-z0-9]/g, '').slice(0, 14)}-${chosenTarget.id}`,
        fingerprint,
        projectId: project.projectId,
        projectName: project.name,
        projectSource: project.source,
        archetype: seed.archetype,
        archetypeLabel: ARCHETYPE_LABELS[seed.archetype],
        title: seed.title,
        estMinutes: seed.estMinutes,
        targetAgent: chosenTarget.id,
        targetAgentLabel: chosenTarget.label,
        targetPoolId: chosenTarget.poolId,
        targetPoolName: targetPool?.name ?? chosenTarget.label,
        targetPoolAccent: chosenTarget.accent,
        poolStatusBadge: chosenPoolEval.statusBadge,
        resetHint: chosenPoolEval.resetHint,
        timeSensitive: chosenPoolEval.timeSensitive,
        evidenceSummary: seed.signal.summary,
        opportunityWhyNow: chosenPoolEval.surplusSummary,
        deliverable: seed.deliverable,
        verification: seed.verification,
        promptText: seed.promptText,
        handoffBrief: project.handoffBrief ?? fallbackBrief,
        safeLaunchCommand: chosenTarget.safeCliTemplate ?? null,
        launchUrl: chosenTarget.launchUrl ?? null,
        launchUrlLabel: chosenTarget.launchUrlLabel,
        score: totalScore,
        scoreBreakdown: breakdown,
        exploration: Boolean(seed.isExplorationCandidate),
        policyVersion: policy.version,
        generatedAt: now.toISOString(),
      });
    }
  }

  // Deduplicate by fingerprint keeping highest score
  const uniqueByFp = new Map<string, NextMoveCard>();
  for (const c of scoredCards) {
    const prev = uniqueByFp.get(c.fingerprint);
    if (!prev || c.score > prev.score) uniqueByFp.set(c.fingerprint, c);
  }
  const ranked = Array.from(uniqueByFp.values()).sort((a, b) => b.score - a.score);

  // Select Top 3 with project diversity + guaranteed >= 1 exploration/creative slot when available!
  const topCards: NextMoveCard[] = [];
  const usedProjects = new Set<string>();
  const usedIds = new Set<string>();

  // Pick top 2 highest-impact diverse cards first
  for (const card of ranked) {
    if (topCards.length >= 2) break;
    if (usedProjects.has(card.projectId) && projects.length >= 2) continue;
    topCards.push(card);
    usedProjects.add(card.projectId);
    usedIds.add(card.id);
  }

  // Slot 3: honor >=20% exploration floor (pick best exploration/fresh-angle card if none yet!)
  const hasExplorationAlready = topCards.some((c) => c.exploration);
  if (topCards.length < 3) {
    const explorationPick = !hasExplorationAlready
      ? ranked.find((c) => !usedIds.has(c.id) && c.exploration)
      : undefined;
    const diversePick = ranked.find((c) => !usedIds.has(c.id) && !usedProjects.has(c.projectId));
    const fallbackPick = ranked.find((c) => !usedIds.has(c.id));
    const slot3 = explorationPick ?? diversePick ?? fallbackPick;
    if (slot3) {
      topCards.push(slot3);
      usedIds.add(slot3.id);
    }
  }

  const moreCards = ranked.filter((c) => !usedIds.has(c.id)).slice(0, 9);

  return {
    cards: [...topCards, ...moreCards],
    topCards,
    moreCards,
    projectCount: projects.length,
    totalCandidatesEvaluated,
    surplusHighlights,
  };
}
