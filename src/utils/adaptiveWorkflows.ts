import type {
  CouncilSeatId,
  CouncilSeatTake,
  CouncilSessionRecord,
  CouncilWorkflowProposal,
  DashboardState,
  EmergingToolEntry,
  ExecutionTargetId,
  LivingWorkflowBlueprint,
  LivingWorkflowStep,
  PoolProvider,
} from '../types/dashboard';
import { buildMergedProjectSignalBundles } from './githubProjectSignals';
import { EXECUTION_TARGETS, evaluatePoolForPromptRouting } from './nextMovesEngine';

export interface CouncilSeatPreview {
  seatId: CouncilSeatId;
  provider: PoolProvider;
  modelName: string;
  roleLabel: string;
  poolId: string;
  eligible: boolean;
  defaultSelected: boolean;
  headroomSummary: string;
  quotaCostNote: string;
  reasonIfUnavailable?: string;
}

export interface ResolvedLivingStep extends LivingWorkflowStep {
  activeAgent: ExecutionTargetId;
  activeAgentLabel: string;
  activePoolId: string;
  poolStatusBadge: string;
  rerouted: boolean;
  rerouteReason?: string;
}

export function createDefaultLivingWorkflows(
  nowIso: string = new Date().toISOString()
): LivingWorkflowBlueprint[] {
  return [
    {
      id: 'wf-cross-lab-ship',
      title: 'Cross-Lab Feature Ship & Verification',
      version: 2,
      updatedAt: nowIso,
      origin: 'council_designed',
      goal: 'Ship features fast without single-model blind spots or weekly quota walls by dynamically inverting roles when any pool drops below 30% weekly.',
      whenToUse: 'Multi-file features, refactors, or milestones touching state, billing, or UX.',
      targetProjectTypes: ['web', 'app', 'worker', 'cli'],
      steps: [
        {
          id: 'step-plan-build',
          phase: '1. Plan & Implement (Quota-Adaptive)',
          preferredAgent: 'antigravity_gemini',
          preferredModel: 'Gemini 4 Neon / Hydrogen (flips to Codex if <30% wk)',
          fallbackAgent: 'codex_astra',
          action: 'Explore repo, lock a 1-page plan with acceptance tests, and implement changes using whichever lab has the most weekly headroom.',
          expectedOutput: 'Working feature diff + passing build',
        },
        {
          id: 'step-adversarial-audit',
          phase: '2. Fresh-Perspective Audit & Tests',
          preferredAgent: 'codex_astra',
          preferredModel: 'GPT-6.3-Astra (High)',
          fallbackAgent: 'claude_code',
          action: 'Review changed subsystem from a separate lab for race conditions, edge cases, and golden regression tests.',
          expectedOutput: 'Edge-case unit tests + bug list',
        },
        {
          id: 'step-ux-cohesion',
          phase: '3. Product Taste & Simplification',
          preferredAgent: 'claude_code',
          preferredModel: 'Claude Opus 5.5 (3P first -> Claude Pro)',
          fallbackAgent: 'antigravity_claude',
          action: 'Tighten copy, UX edge states, accessibility, and architectural simplicity before release.',
          expectedOutput: 'Polished final commit + release notes',
        },
      ],
      learnedNotes: [
        'Council v2 (Gemini 4 Neon + Claude Opus 5.5): Whenever any pool drops below 30% weekly with >2 days until reset, flip it from implementer to planner/reviewer and route heavy coding & tests to the most-open weekly pool.',
        'Splits heavy coding across Google AI, OpenAI Codex, and Anthropic Claude so no single 5-hour or weekly window hits a wall.',
      ],
      changelog: [
        {
          version: 2,
          at: nowIso,
          summary: 'Council consensus: added dynamic <30% weekly quota-inversion rule & native Claude Pro failover.',
        },
        { version: 1, at: nowIso, summary: 'Initial cross-lab ship workflow.' },
      ],
    },
    {
      id: 'wf-stale-revival',
      title: 'Stale Project Revival & Decision Unblock',
      version: 1,
      updatedAt: nowIso,
      origin: 'core',
      goal: 'Pick up a paused project in <10 minutes by locking open decisions before editing code.',
      whenToUse: 'Repos quiet for 10+ days or with unmerged WIP branches and uncommitted edits.',
      targetProjectTypes: ['all'],
      steps: [
        {
          id: 'step-brief-decisions',
          phase: '1. Lock Open Decisions',
          preferredAgent: 'gemini_app',
          preferredModel: 'Gemini 4 Neon (1M Context)',
          fallbackAgent: 'notebooklm',
          action: 'Review Where-Left-Off brief, unresolved TODOs, and pick 1 clear next milestone.',
          expectedOutput: '1-paragraph locked decision brief',
        },
        {
          id: 'step-branch-rescue',
          phase: '2. Resuscitate WIP & Lock Tests',
          preferredAgent: 'codex_astra',
          preferredModel: 'GPT-6.3-Astra',
          fallbackAgent: 'claude_code',
          action: 'Audit stale WIP branch or dirty tree, discard dead code, and add a safety net test.',
          expectedOutput: 'Clean mergeable branch with green tests',
        },
      ],
      learnedNotes: [
        'Eliminates cold-start thrashing by forcing 1 concrete decision before opening the editor.',
      ],
      changelog: [{ version: 1, at: nowIso, summary: 'Initial revival workflow.' }],
    },
    {
      id: 'wf-flow-launch-media',
      title: 'Zero-Waste Multi-Repo Flow Showcase Batch',
      version: 2,
      updatedAt: nowIso,
      origin: 'council_designed',
      goal: 'Batch 3–4 flagship public repos in one monthly cooldown sprint to turn expiring Google Flow credits into real launch reels & portfolio assets at 0% AGY weekly burn.',
      whenToUse: 'Whenever monthly Flow credits sit >50% unused or during coding-quota cooldowns.',
      targetProjectTypes: ['web', 'game', 'public'],
      steps: [
        {
          id: 'step-storyboard',
          phase: '1. Capture Real Footage & Cohesive Storyboard',
          preferredAgent: 'gemini_app',
          preferredModel: 'Gemini 4 Neon (Web App)',
          fallbackAgent: 'claude_code',
          action: 'Capture clean live screenshots/clips across 3–4 flagship public repos and draft a unified 20–35s brand shot list.',
          expectedOutput: 'Real UI captures + 4 cohesive shot lists',
        },
        {
          id: 'step-flow-render',
          phase: '2. Veo 3.1 + Nano Banana 3 + Omni Flash Edits',
          preferredAgent: 'google_flow',
          preferredModel: 'Google Flow (Veo 3.1 + Nano Banana 3) / Omni 1.2 Flash',
          fallbackAgent: 'gemini_app',
          action: 'Turn captured UI frames into 1080p motion cuts, hero thumbnails, and clean audio reels using monthly Flow credits.',
          expectedOutput: '1080p launch reels + hero PNG assets',
        },
        {
          id: 'step-ship-docs',
          phase: '3. Embed in READMEs & Portfolio Site (Zero AGY Burn)',
          preferredAgent: 'codex_astra',
          preferredModel: 'Codex GPT-6.3-Astra / Claude Code',
          fallbackAgent: 'claude_code',
          action: 'Wire finished clips and thumbnails into each repo README, GitHub Releases, and studio portfolio without touching Antigravity weekly quota.',
          expectedOutput: 'Updated READMEs, releases & portfolio cards',
        },
      ],
      learnedNotes: [
        'Council v2 (Claude Opus 5.5 + Gemini 4 Neon): Batch 3–4 public repos per monthly Flow sprint and route Step 3 README embedding to Codex/Claude Code so personal CLI calls never drain protected Antigravity weekly quota.',
        'Prevents monthly Flow credit forfeiture while zeroing out AI Studio API cash spend.',
      ],
      changelog: [
        {
          version: 2,
          at: nowIso,
          summary: 'Council consensus: upgraded to 4-repo portfolio batch and moved Step 3 off Gemini CLI to protect AGY weekly quota.',
        },
        { version: 1, at: nowIso, summary: 'Initial Flow creative pipeline.' },
      ],
    },
    {
      id: 'wf-high-stakes-audit',
      title: 'High-Stakes Security, Auth & Migration Council',
      version: 1,
      updatedAt: nowIso,
      origin: 'core',
      goal: 'Pressure-test hard-to-undo changes (auth, billing, migrations, privacy boundaries) across multiple labs.',
      whenToUse: 'Before merging OAuth, payment flows, local file scanners, or public schema changes.',
      targetProjectTypes: ['security', 'backend', 'web'],
      steps: [
        {
          id: 'step-threat-codex',
          phase: '1. Systems & Security Invariants',
          preferredAgent: 'codex_astra',
          preferredModel: 'GPT-6.3-Astra (High)',
          fallbackAgent: 'antigravity_claude',
          action: 'Inspect path canonicalization, input validation, shell safety, and rollback paths.',
          expectedOutput: 'Prioritized vulnerability & edge-case checklist',
        },
        {
          id: 'step-arch-claude',
          phase: '2. Failure Modes & User Trust',
          preferredAgent: 'claude_code',
          preferredModel: 'Claude Opus 5.5 (High)',
          fallbackAgent: 'antigravity_claude',
          action: 'Challenge silent assumptions, error states, and privacy guarantees.',
          expectedOutput: 'Hardening recommendations',
        },
        {
          id: 'step-fix-verify',
          phase: '3. Patch & Automated Regression Suite',
          preferredAgent: 'antigravity_gemini',
          preferredModel: 'Gemini 4 Neon High',
          fallbackAgent: 'gemini_cli',
          action: 'Implement agreed fixes and lock every security invariant behind automated tests.',
          expectedOutput: 'Verified patch + regression test suite',
        },
      ],
      learnedNotes: [
        'Cross-lab scrutiny catches subtle migration & sandbox assumptions that single-model reviews miss.',
      ],
      changelog: [{ version: 1, at: nowIso, summary: 'Initial high-stakes council workflow.' }],
    },
  ];
}

export function createDefaultToolRadar(
  nowIso: string = new Date().toISOString()
): EmergingToolEntry[] {
  return [
    {
      id: 'radar-gemini-4-neon',
      name: 'Gemini 4 Neon High (Antigravity + API)',
      provider: 'google',
      category: 'model',
      status: 'adopted',
      summary: 'Frontier long-horizon reasoning & full-repo orchestration inside Google AI plans.',
      suggestedWorkflowImpact: 'Primary orchestrator for planning, UI verification, and multimodal project synthesis.',
      replacesOrUpgrades: 'Gemini 3.1 Pro',
      discoveredAt: nowIso,
      discoveredBy: 'built_in',
      sourceUrl: 'https://ai.google.dev/',
    },
    {
      id: 'radar-gpt-63-astra',
      name: 'GPT-6.3-Astra (OpenAI Codex CLI)',
      provider: 'openai',
      category: 'cli_agent',
      status: 'adopted',
      summary: 'High-effort systems architecture, adversarial code review, and deterministic test generation.',
      suggestedWorkflowImpact: 'Ideal independent second-lab auditor for Gemini/Claude-built subsystems.',
      replacesOrUpgrades: 'GPT-5.4 / Codex 5',
      discoveredAt: nowIso,
      discoveredBy: 'built_in',
      sourceUrl: 'https://openai.com/codex/',
    },
    {
      id: 'radar-claude-opus-55',
      name: 'Claude Opus 5.5 (AGY 3P -> Claude Pro)',
      provider: 'anthropic',
      category: 'model',
      status: 'adopted',
      summary: 'Deep architectural synthesis, nuanced product/UX taste, and complex state-machine design.',
      suggestedWorkflowImpact: 'Best spent via Google Antigravity 3P bucket first before touching standalone Claude Pro.',
      replacesOrUpgrades: 'Claude Opus 4.6',
      discoveredAt: nowIso,
      discoveredBy: 'built_in',
      sourceUrl: 'https://claude.ai/',
    },
    {
      id: 'radar-flow-veo-31',
      name: 'Google Flow Veo 3.1 + Nano Banana 3 Studio',
      provider: 'google',
      category: 'creative',
      status: 'adopted',
      summary: 'Frames-to-video 1080p cinema clips and consistent product/game art on monthly Flow credits.',
      suggestedWorkflowImpact: 'Auto-slot into public-facing web/game launch workflows whenever Flow headroom >50%.',
      discoveredAt: nowIso,
      discoveredBy: 'built_in',
      sourceUrl: 'https://flow.google.com/',
    },
    {
      id: 'radar-gemini-batch-api',
      name: 'Gemini Batch API (50%-Off Async via AI Studio Promo)',
      provider: 'google',
      category: 'workflow_pattern',
      status: 'testing',
      summary: 'Asynchronous 50%-discounted batch inference funded by monthly AI Studio promo credits at zero Antigravity quota burn.',
      suggestedWorkflowImpact: 'Default lane for bulk README/changelog catch-up, anatomy/screenshot Vision QA, and synthetic test-fixture generation.',
      discoveredAt: nowIso,
      discoveredBy: 'meta_council',
      sourceUrl: 'https://ai.google.dev/gemini-api/docs/batch-api',
    },
    {
      id: 'radar-gemini-omni-flash',
      name: 'Gemini Omni 1.2 Flash (Video Editing & Audio Regen)',
      provider: 'google',
      category: 'creative',
      status: 'testing',
      summary: 'Generative video editing supporting video-referenced edits, first/last-frame transitions, and full audio regeneration.',
      suggestedWorkflowImpact: 'Pair with Google Flow Veo 3.1 to turn raw screen captures of 3D viewers, Workers, and games into crisp 20–30s launch reels.',
      discoveredAt: nowIso,
      discoveredBy: 'meta_council',
      sourceUrl: 'https://ai.google.dev/gemini-api/docs',
    },
    {
      id: 'radar-claude-worktree-subagents',
      name: 'Claude Code Worktree-Isolated Subagents',
      provider: 'anthropic',
      category: 'workflow_pattern',
      status: 'testing',
      summary: 'Parallel Claude Code subagents running in isolated git worktrees so multi-repo sweeps and refactors never collide.',
      suggestedWorkflowImpact: 'Ideal for parallel shared-foundation extraction or multi-repo hygiene passes without stepping on uncommitted work.',
      discoveredAt: nowIso,
      discoveredBy: 'meta_council',
      sourceUrl: 'https://docs.claude.com/en/docs/claude-code/sub-agents',
    },
    {
      id: 'radar-genie-4-live',
      name: 'Genie 4 Interactive World + Gemini 3.8 Live',
      provider: 'google',
      category: 'creative',
      status: 'watching',
      summary: 'Real-time interactive 24fps world simulation and bidirectional live audio/video agents.',
      suggestedWorkflowImpact: 'Opportunity for interactive game prototypes, playable previews, and voice-driven studio companions.',
      discoveredAt: nowIso,
      discoveredBy: 'built_in',
      sourceUrl: 'https://ai.google.dev/',
    },
    {
      id: 'radar-mcp-swarms',
      name: 'Zero-Backend Local MCP + Skill Loops',
      provider: 'ecosystem',
      category: 'mcp_skill',
      status: 'testing',
      summary: 'Connecting local git signals, live multi-provider quotas, and self-improving skills via stdio MCP.',
      suggestedWorkflowImpact: 'Lets every coding agent (Antigravity, Codex, Claude Code) share one live subscription brain.',
      discoveredAt: nowIso,
      discoveredBy: 'built_in',
    },
  ];
}

export function resolveLivingWorkflowForSubscriptions(
  workflow: LivingWorkflowBlueprint,
  state: DashboardState,
  now: Date = new Date()
): {
  workflow: LivingWorkflowBlueprint;
  steps: ResolvedLivingStep[];
  reroutedCount: number;
} {
  let reroutedCount = 0;
  const steps: ResolvedLivingStep[] = workflow.steps.map((step) => {
    const prefSpec = EXECUTION_TARGETS[step.preferredAgent];
    const prefEval = evaluatePoolForPromptRouting(prefSpec.poolId, state, now);
    const prefPool = state.pools[prefSpec.poolId];
    const weeklyConserveTriggered =
      prefPool?.metering === 'dual_percent' &&
      typeof prefPool.weeklyRemainingPct === 'number' &&
      prefPool.weeklyRemainingPct < 30;

    if (prefEval.eligible && prefEval.capacityScore >= 0.2 && !weeklyConserveTriggered) {
      return {
        ...step,
        activeAgent: step.preferredAgent,
        activeAgentLabel: prefSpec.label,
        activePoolId: prefSpec.poolId,
        poolStatusBadge: prefEval.statusBadge,
        rerouted: false,
      };
    }

    // Try declared fallback, then secondary cross-lab fallbacks if needed
    const fallbackChain: ExecutionTargetId[] = [
      ...(step.fallbackAgent ? [step.fallbackAgent] : []),
      'codex_astra',
      'claude_code',
      'antigravity_claude',
      'antigravity_gemini',
    ];
    let fbId: ExecutionTargetId = step.fallbackAgent ?? 'antigravity_gemini';
    let fbSpec = EXECUTION_TARGETS[fbId];
    let fbEval = evaluatePoolForPromptRouting(fbSpec.poolId, state, now);
    for (const candidate of fallbackChain) {
      if (candidate === step.preferredAgent) continue;
      const cSpec = EXECUTION_TARGETS[candidate];
      const cEval = evaluatePoolForPromptRouting(cSpec.poolId, state, now);
      if (cEval.eligible && cEval.capacityScore >= 0.25) {
        fbId = candidate;
        fbSpec = cSpec;
        fbEval = cEval;
        break;
      }
    }

    reroutedCount += 1;

    return {
      ...step,
      activeAgent: fbId,
      activeAgentLabel: fbSpec.label,
      activePoolId: fbSpec.poolId,
      poolStatusBadge: fbEval.eligible ? fbEval.statusBadge : 'Manual / Alternate Pool',
      rerouted: true,
      rerouteReason: weeklyConserveTriggered
        ? `${prefSpec.label} is under 30% weekly (${prefPool.weeklyRemainingPct}% left) — Council quota-inversion rule routed step to ${fbSpec.label}.`
        : !prefEval.eligible
          ? `${prefSpec.label} pool not enabled or depleted — auto-routed to ${fbSpec.label}.`
          : `${prefSpec.label} pool running hot — auto-routed to cooler ${fbSpec.label}.`,
    };
  });

  return { workflow, steps, reroutedCount };
}

export function buildCouncilQuotaPreview(
  state: DashboardState,
  now: Date = new Date()
): CouncilSeatPreview[] {
  const agyEval = evaluatePoolForPromptRouting('antigravity', state, now);
  const partnerEval = evaluatePoolForPromptRouting('antigravity-partner', state, now);
  const codexEval = evaluatePoolForPromptRouting('openai-codex', state, now);
  const claudeEval = evaluatePoolForPromptRouting('claude-code', state, now);
  const codexOn = Boolean(state.externalSubscriptions?.codexEnabled);
  const claudeOn = Boolean(state.externalSubscriptions?.claudeEnabled);

  const claudeVia3p = partnerEval.eligible && partnerEval.capacityScore >= 0.25;
  const claudeEligible = claudeVia3p || (claudeOn && claudeEval.eligible);

  return [
    {
      seatId: 'gemini_neon',
      provider: 'google',
      modelName: 'Gemini 4 Neon High',
      roleLabel: 'Ecosystem, Multimodal & Momentum Architect',
      poolId: 'antigravity',
      eligible: agyEval.eligible || true,
      defaultSelected: true,
      headroomSummary: agyEval.statusBadge,
      quotaCostNote: '~1-2% of Google Antigravity 5h pool (or 1 Gemini API call)',
    },
    {
      seatId: 'codex_astra',
      provider: 'openai',
      modelName: 'GPT-6.3-Astra (High)',
      roleLabel: 'Systems Rigor, Edge Cases & Verification Architect',
      poolId: 'openai-codex',
      eligible: codexOn && codexEval.eligible,
      defaultSelected: codexOn && codexEval.eligible && codexEval.capacityScore >= 0.25,
      headroomSummary: codexOn ? codexEval.statusBadge : 'Subscription off',
      quotaCostNote: '~2-4% of OpenAI Codex 5h window via read-only `codex exec`',
      reasonIfUnavailable: !codexOn
        ? 'Enable OpenAI Codex in Connected Subscriptions to seat GPT-6.3-Astra.'
        : !codexEval.eligible
          ? 'Codex pool currently depleted or cooling down.'
          : undefined,
    },
    {
      seatId: 'claude_opus',
      provider: 'anthropic',
      modelName: 'Claude Opus 5.5 (High)',
      roleLabel: 'Product Clarity, Architecture & Decision Framing',
      poolId: claudeVia3p ? 'antigravity-partner' : 'claude-code',
      eligible: claudeEligible,
      defaultSelected: claudeEligible,
      headroomSummary: claudeVia3p
        ? `AGY 3P: ${partnerEval.statusBadge}`
        : claudeOn
          ? claudeEval.statusBadge
          : 'Subscription off',
      quotaCostNote: claudeVia3p
        ? 'Uses Google Antigravity 3P Claude bucket first (saves Claude Pro quota!)'
        : 'Uses standalone Claude Pro/Max via `claude -p` fallback',
      reasonIfUnavailable: !claudeEligible
        ? 'Enable Claude Code or keep Antigravity 3P pool open to seat Claude Opus 5.5.'
        : undefined,
    },
  ];
}

export function shouldNudgeCouncil(
  state: DashboardState,
  now: Date = new Date()
): { nudge: boolean; reason: string } {
  const sessions = state.councilSessions ?? [];
  const lastSession = sessions[0];
  const lastMs = lastSession ? Date.parse(lastSession.ranAt) || 0 : 0;
  const outcomesSince = (state.promptOutcomes ?? []).filter(
    (e) => (Date.parse(e.at) || 0) > lastMs
  ).length;
  const watchingTools = (state.toolRadar ?? []).filter((t) => t.status === 'watching').length;
  const daysSince = lastMs > 0 ? Math.floor((now.getTime() - lastMs) / (24 * 3600 * 1000)) : 999;

  if (outcomesSince >= 5) {
    return {
      nudge: true,
      reason: `${outcomesSince} new card outcomes logged since last Council review — ready to evolve your workflows.`,
    };
  }
  if (lastSession && daysSince >= 7 && watchingTools > 0) {
    return {
      nudge: true,
      reason: `${daysSince}d since last Council pass + ${watchingTools} watching tool${watchingTools === 1 ? '' : 's'} on your Radar.`,
    };
  }
  if (!lastSession && (state.localProjectSignals?.length || state.githubContext?.repos?.length)) {
    return {
      nudge: true,
      reason: 'Projects connected — convene your High-Effort Council to tailor custom cross-lab workflows.',
    };
  }
  return { nudge: false, reason: '' };
}

export function buildCopyableCouncilPrompt(
  state: DashboardState,
  focusTopic: string,
  now: Date = new Date()
): string {
  const projects = buildMergedProjectSignalBundles(state, now).slice(0, 6);
  const workflows = state.livingWorkflows ?? createDefaultLivingWorkflows(now.toISOString());
  const radar = state.toolRadar ?? createDefaultToolRadar(now.toISOString());
  const seats = buildCouncilQuotaPreview(state, now);

  const projectLines = projects.map((p) => {
    const decs = (p.handoffBrief?.openDecisions ?? []).map((d) => d.question).join(' | ');
    return `- ${p.name} (${p.language || 'mixed'}, ${p.recentCommitCount7d} commits/7d): ${
      p.handoffBrief?.whereLeftOff || p.signals[0]?.summary || 'Active'
    }${decs ? ` | Open decisions: ${decs}` : ''}`;
  });

  return [
    '# PoolDeck Meta Coach — High-Effort Multi-Lab Workflow & Tool Research Brief',
    '',
    `Focus Topic: ${focusTopic || 'Audit current projects, design adaptive cross-lab workflows, and recommend newly released tools/models worth adopting.'}`,
    '',
    '## Active Subscription Pools',
    ...seats.map((s) => `- ${s.modelName} (${s.provider}): ${s.headroomSummary}`),
    '',
    '## Active Projects & Open Decisions',
    ...(projectLines.length > 0 ? projectLines : ['- No projects synced yet — suggest general multi-lab starter workflows.']),
    '',
    '## Current Living Workflows',
    ...workflows.map((w) => `- [v${w.version}] ${w.title}: ${w.steps.map((st) => `${st.phase} (${st.preferredModel})`).join(' -> ')}`),
    '',
    '## Current Tool & Model Radar',
    ...radar.map((t) => `- [${t.status}] ${t.name}: ${t.suggestedWorkflowImpact}`),
    '',
    '## Requested Output',
    '1. Identify 1 blind spot in my current project/quota workflow.',
    '2. Propose 1-2 surgical updates to my Living Workflows (or a brand-new workflow) leveraging high-effort models from each enabled subscription.',
    '3. Suggest any newly released AI models, CLIs, MCP tools, or techniques worth adding to my Tool Radar right now.',
    '4. Give crisp advice on the top open decisions across my projects.',
  ].join('\n');
}

/**
 * Deterministic instant synthesis fallback when the local bridge / API is offline,
 * producing concrete, grounded workflow & tool adoption proposals from real project signals.
 */
export function buildLocalSynthesisCouncilSession(
  state: DashboardState,
  focusTopic: string,
  selectedSeats: CouncilSeatId[],
  now: Date = new Date()
): CouncilSessionRecord {
  const nowIso = now.toISOString();
  const projects = buildMergedProjectSignalBundles(state, now);
  const seatsPreview = buildCouncilQuotaPreview(state, now);
  const activeSeatIds = selectedSeats.length > 0 ? selectedSeats : (['gemini_neon'] as CouncilSeatId[]);

  const flowPool = state.pools['google-flow'];
  const flowOpenPct =
    flowPool && flowPool.limit > 0 ? Math.round(((flowPool.limit - flowPool.used) / flowPool.limit) * 100) : 0;
  const publicProjects = projects.filter((p) => p.isPublicFacing);
  const untestedProjects = projects.filter((p) => p.signals.some((s) => s.kind === 'code_without_tests'));
  const staleProjects = projects.filter((p) =>
    p.signals.some((s) => s.kind === 'stale_wip_branch' || s.kind === 'dirty_working_tree')
  );
  const watchingTools = (state.toolRadar ?? createDefaultToolRadar(nowIso)).filter(
    (t) => t.status === 'watching'
  );

  const seatTakes: CouncilSeatTake[] = seatsPreview
    .filter((sp) => activeSeatIds.includes(sp.seatId))
    .map((sp) => {
      if (sp.seatId === 'gemini_neon') {
        return {
          seatId: sp.seatId,
          provider: sp.provider,
          modelName: sp.modelName,
          roleLabel: sp.roleLabel,
          status: 'ok',
          quotaSourceNote: 'Local heuristic synthesis (start `npm run agy-bridge` for live high-effort CLI council)',
          headlineTake:
            flowOpenPct >= 60 && publicProjects.length > 0
              ? `${flowOpenPct}% of your monthly Google Flow credits are sitting idle while ${publicProjects[0].name} has public-facing UI momentum — wire a recurring Flow clip step into your release workflow.`
              : `Use Gemini 4 Neon + 1M context as your primary planning and visual QA driver, offloading focused reviews to secondary pools before hitting 5h caps.`,
          blindSpotAlert:
            watchingTools.length > 0
              ? `${watchingTools[0].name} is still sitting in "Watching" — run a 20-minute spike to test whether it unlocks a faster prototype loop.`
              : 'Track new model/CLI launches weekly in your Tool Radar so workflows never ossify.',
          projectDecisionAdvice: projects
            .slice(0, 2)
            .map((p) => {
              const firstDec = p.handoffBrief?.openDecisions?.[0]?.question;
              return firstDec
                ? `${p.name}: Lock "${firstDec}" inside the expanded card brief before kicking off the next coding sprint.`
                : `${p.name}: Pair recent UI commits with a 15s Flow showcase cut.`;
            }),
        };
      }
      if (sp.seatId === 'codex_astra') {
        return {
          seatId: sp.seatId,
          provider: sp.provider,
          modelName: sp.modelName,
          roleLabel: sp.roleLabel,
          status: sp.eligible ? 'ok' : 'skipped',
          quotaSourceNote: sp.quotaCostNote,
          headlineTake:
            untestedProjects.length > 0
              ? `${untestedProjects.map((p) => p.name).join(', ')} modified production source files without updating tests — route an autonomous GPT-6.3-Astra regression test pass before adding features.`
              : `Reserve GPT-6.3-Astra for adversarial diff reviews and state-machine invariants on code originally written by Gemini or Claude.`,
          blindSpotAlert:
            staleProjects.length > 0
              ? `${staleProjects[0].name} has uncommitted WIP or a stale branch — resolve or archive it so future agents don't build on drifted state.`
              : 'Enforce verification commands on every prompt card so completed moves are objectively verified.',
        };
      }
      return {
        seatId: sp.seatId,
        provider: sp.provider,
        modelName: sp.modelName,
        roleLabel: sp.roleLabel,
        status: sp.eligible ? 'ok' : 'skipped',
        quotaSourceNote: sp.quotaCostNote,
        headlineTake:
          projects.length > 0
            ? `Anchor every session in ${projects[0].name} around 1 clear user-facing decision first — spend Claude Opus 5.5 via Google 3P on architectural clarity and finishing touches.`
            : 'Keep workflows compact (2-3 steps max) and ruthlessly prune any step you repeatedly skip.',
        blindSpotAlert:
          'Avoid duplicating similar work across labs; give each frontier model a distinct responsibility (build vs. adversarial test vs. product taste).',
      };
    });

  const proposals: CouncilWorkflowProposal[] = [];

  if (untestedProjects.length > 0) {
    proposals.push({
      id: `prop-cross-lab-tests-${Date.now()}`,
      kind: 'update_workflow',
      targetWorkflowId: 'wf-cross-lab-ship',
      title: `Strengthen Step 2 verification gate for ${untestedProjects[0].name}`,
      rationale: `Detected recent production changes without matching tests on ${untestedProjects
        .map((p) => p.name)
        .slice(0, 2)
        .join(', ')}.`,
      proposedBy: activeSeatIds,
      learnedNote: `Always trigger an independent regression-test pass whenever >=2 source files change without test updates (observed on ${untestedProjects[0].name}).`,
    });
  }

  if (flowOpenPct >= 60 && publicProjects.length > 0) {
    proposals.push({
      id: `prop-flow-cadence-${Date.now() + 1}`,
      kind: 'update_workflow',
      targetWorkflowId: 'wf-flow-launch-media',
      title: `Pair ${publicProjects[0].name} releases with monthly Flow Veo cuts`,
      rationale: `${flowOpenPct}% of monthly Google Flow credits are still open — build a repeatable launch-media habit before billing reset.`,
      proposedBy: ['gemini_neon'],
      learnedNote: `Schedule a 15-minute Flow Veo + Nano Banana pass for ${publicProjects[0].name} whenever monthly Flow balance stays above 60%.`,
    });
  }

  if (watchingTools.length > 0) {
    proposals.push({
      id: `prop-adopt-${watchingTools[0].id}-${Date.now() + 2}`,
      kind: 'adopt_tool',
      title: `Graduate "${watchingTools[0].name}" to active testing`,
      rationale: watchingTools[0].suggestedWorkflowImpact,
      proposedBy: activeSeatIds,
      toolEntry: {
        name: watchingTools[0].name,
        provider: watchingTools[0].provider,
        category: watchingTools[0].category,
        summary: watchingTools[0].summary,
        suggestedWorkflowImpact: watchingTools[0].suggestedWorkflowImpact,
        sourceUrl: watchingTools[0].sourceUrl,
      },
    });
  }

  if (proposals.length === 0) {
    proposals.push({
      id: `prop-adaptive-weekly-${Date.now() + 3}`,
      kind: 'create_workflow',
      title: 'Weekly Emerging-Tool Discovery & Playbook Refresh',
      rationale:
        'New AI models, CLIs, and MCP workflows launch weekly — schedule a 15-minute cross-lab radar sweep to adopt winners early.',
      proposedBy: activeSeatIds,
      workflowDraft: {
        id: 'wf-weekly-tool-radar',
        title: 'Weekly Emerging-Tool Discovery & Playbook Refresh',
        origin: 'council_designed',
        goal: 'Scout newly released models, skills, and developer tools each week and fold winners into active workflows.',
        whenToUse: 'Once per week or whenever a major new model/CLI launches.',
        targetProjectTypes: ['all'],
        steps: [
          {
            id: 'step-scout',
            phase: '1. Research New Launches',
            preferredAgent: 'gemini_app',
            preferredModel: 'Gemini 4 Deep Research',
            fallbackAgent: 'antigravity_gemini',
            action: 'Survey newly released models, MCP servers, and CLI flags across Google, OpenAI, and Anthropic.',
            expectedOutput: 'Shortlist of 1-3 genuinely useful tools',
          },
          {
            id: 'step-spike',
            phase: '2. 15-Min Grounded Spike',
            preferredAgent: 'codex_astra',
            preferredModel: 'GPT-6.3-Astra',
            fallbackAgent: 'antigravity_gemini',
            action: 'Test the top candidate against one real project bottleneck and measure speed/quality gain.',
            expectedOutput: 'Adopt / Keep Watching / Dismiss verdict in PoolDeck Tool Radar',
          },
        ],
        learnedNotes: ['Keeps workflows adaptive as new AI tools drop every week.'],
      },
    });
  }

  return {
    id: `council-${Date.now()}`,
    ranAt: nowIso,
    focusTopic:
      focusTopic.trim() ||
      'Cross-lab workflow optimization, open project decisions & emerging tool adoption',
    mode: 'local_synthesis',
    includedWebResearch: false,
    seats: seatTakes,
    consensusSummary:
      'Local synthesis completed across your enabled subscriptions. Start npm run agy-bridge locally to execute live parallel high-effort reasoning across Gemini 4 Neon High, GPT-6.3-Astra, and Claude Opus 5.5.',
    proposals,
  };
}

export function applyCouncilProposalToState(
  currentWorkflows: LivingWorkflowBlueprint[],
  currentRadar: EmergingToolEntry[],
  proposal: CouncilWorkflowProposal,
  now: Date = new Date()
): {
  nextWorkflows: LivingWorkflowBlueprint[];
  nextRadar: EmergingToolEntry[];
  summary: string;
} {
  const nowIso = now.toISOString();
  let nextWorkflows = [...currentWorkflows];
  let nextRadar = [...currentRadar];

  if (proposal.kind === 'create_workflow' && proposal.workflowDraft) {
    const exists = nextWorkflows.some((w) => w.id === proposal.workflowDraft!.id);
    const id = exists ? `${proposal.workflowDraft.id}-${Date.now().toString(36)}` : proposal.workflowDraft.id;
    const created: LivingWorkflowBlueprint = {
      ...proposal.workflowDraft,
      id,
      version: 1,
      updatedAt: nowIso,
      changelog: [{ version: 1, at: nowIso, summary: `Designed by Meta Coach Council: ${proposal.title}` }],
    };
    nextWorkflows = [created, ...nextWorkflows].slice(0, 12);
    return {
      nextWorkflows,
      nextRadar,
      summary: `Added Living Workflow "${created.title}" (v1).`,
    };
  }

  if (proposal.kind === 'update_workflow' && proposal.targetWorkflowId) {
    nextWorkflows = nextWorkflows.map((w) => {
      if (w.id !== proposal.targetWorkflowId) return w;
      const nextVer = w.version + 1;
      const nextSteps = proposal.stepPatch
        ? (() => {
            const idx = proposal.stepPatch!.stepId
              ? w.steps.findIndex((s) => s.id === proposal.stepPatch!.stepId)
              : -1;
            const patchedStep: LivingWorkflowStep = {
              id: proposal.stepPatch!.stepId || `step-${Date.now().toString(36)}`,
              phase: proposal.stepPatch!.phase,
              preferredAgent: proposal.stepPatch!.preferredAgent,
              preferredModel: proposal.stepPatch!.preferredModel,
              action: proposal.stepPatch!.action,
              expectedOutput: proposal.stepPatch!.expectedOutput,
            };
            if (idx >= 0) {
              const copy = [...w.steps];
              copy[idx] = { ...copy[idx], ...patchedStep };
              return copy;
            }
            return [...w.steps, patchedStep];
          })()
        : w.steps;

      const nextNotes =
        proposal.learnedNote && !w.learnedNotes.includes(proposal.learnedNote)
          ? [proposal.learnedNote, ...w.learnedNotes].slice(0, 6)
          : w.learnedNotes;

      return {
        ...w,
        version: nextVer,
        updatedAt: nowIso,
        origin: 'council_designed',
        steps: nextSteps,
        learnedNotes: nextNotes,
        changelog: [
          { version: nextVer, at: nowIso, summary: proposal.title.slice(0, 120) },
          ...w.changelog,
        ].slice(0, 10),
      };
    });
    return {
      nextWorkflows,
      nextRadar,
      summary: `Updated workflow with "${proposal.title}".`,
    };
  }

  if (proposal.kind === 'adopt_tool' && proposal.toolEntry) {
    const existingIdx = nextRadar.findIndex(
      (t) => t.name.toLowerCase() === proposal.toolEntry!.name.toLowerCase()
    );
    if (existingIdx >= 0) {
      nextRadar = nextRadar.map((t, idx) =>
        idx === existingIdx
          ? {
              ...t,
              status: t.status === 'watching' ? 'testing' : 'adopted',
              suggestedWorkflowImpact: proposal.toolEntry!.suggestedWorkflowImpact || t.suggestedWorkflowImpact,
            }
          : t
      );
    } else {
      nextRadar = [
        {
          id: `radar-${Date.now().toString(36)}`,
          ...proposal.toolEntry,
          status: 'testing' as const,
          discoveredAt: nowIso,
          discoveredBy: 'meta_council' as const,
        },
        ...nextRadar,
      ].slice(0, 20);
    }
    return {
      nextWorkflows,
      nextRadar,
      summary: `Updated Tool Radar for "${proposal.toolEntry.name}".`,
    };
  }

  return { nextWorkflows, nextRadar, summary: 'No changes applied.' };
}
