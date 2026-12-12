import { PLAN_TIERS } from '../data/plans';
import type {
  AdvisorEngine,
  AdvisorModelId,
  AgyAdvisorModelId,
  AttachedProjectLink,
  DashboardState,
  OptimizerPresetId,
  StructuredOptimizationReport,
} from '../types/dashboard';
import { DEFAULT_AGY_BRIDGE_URL, isAllowedLocalBridgeUrl } from './agyUsageParser';
import { buildAdvisorSystemContext } from './geminiAdvisor';
import { analyzePoolBalance } from './loadBalancer';
import { extractUrlsFromText } from './projectLinks';

export interface OptimizerPresetMeta {
  id: OptimizerPresetId;
  title: string;
  shortLabel: string;
  tagline: string;
  accent: 'blue' | 'emerald' | 'amber' | 'violet' | 'rose';
  instruction: string;
}

export const OPTIMIZER_PRESETS: OptimizerPresetMeta[] = [
  {
    id: 'load_balance',
    title: 'Auto Load-Balance Bottlenecks',
    shortLabel: 'Load-Balance Pools',
    tagline: 'Shift work off your hottest pools onto idle sibling pools so you stop hitting 100% walls.',
    accent: 'blue',
    instruction:
      'Analyze the user’s Hot vs. Cold pool imbalances right now. Produce 3–4 concrete From-Pool -> To-Pool rebalance moves tied to their actual GitHub repos (if loaded), a 4-step split workflow that spreads load across separate pools, and a 4-item weekly action checklist.',
  },
  {
    id: 'coding_split',
    title: 'Split Coding: Antigravity vs. Jules vs. Gemini',
    shortLabel: 'Coding Split',
    tagline: 'Stop draining 100% of Antigravity on tasks Jules, Gemini App, or AI Studio API can handle.',
    accent: 'emerald',
    instruction:
      'Design a developer task-splitting rubric across Google Antigravity, Jules Coding Agent, Gemini App, Gemini CLI, and Cloud/AI Studio API tailored to the user’s GitHub repositories and tech stack. Show exactly which tasks belong in each pool to prevent 5-hour coding bottlenecks and family-pool contention.',
  },
  {
    id: 'flow_creative',
    title: 'Unlock Unused Flow, Veo & Nano Banana 3',
    shortLabel: 'Unused Flow Credits',
    tagline: 'Turn idle monthly Flow credits into concrete trailers, banners, and visual assets before reset.',
    accent: 'amber',
    instruction:
      'Focus on the user’s remaining monthly Google Flow credits and billing reset countdown. Propose specific visual, UI, storyboard, Nano Banana 3 studio, and Veo video deliverables for their GitHub repositories (with estimated Flow credit budgets) plus how to offload media work from Gemini App into Flow.',
  },
  {
    id: 'cloud_burn',
    title: 'Put Stacking / Expiring AI Studio Credits to Work',
    shortLabel: 'Burn Cloud Credits',
    tagline: 'High-ROI API scripts (Gemini 4, TTS, Lyria music, Nano Banana API) for stacking $ credits.',
    accent: 'violet',
    instruction:
      'Focus on the user’s 12-month stacking Cloud / AI Studio credit balance and any tranches expiring within 60 days. Propose concrete, low-effort API workflows/scripts using current models (gemini-4-hydrogen, gemini-3.5-flash-lite, gemini-3.8-flash-tts, lyria-3.5, gemini-nano-banana-2.1, gemini-decision-1) that directly improve their GitHub repos and relieve consumer 5h caps.',
  },
  {
    id: 'tier_audit',
    title: 'Full Plan ROI & Right-Sizing Audit',
    shortLabel: 'Plan ROI Audit',
    tagline: 'Find underused perks, fix wasted monthly value, and verify if your plan tier is optimal.',
    accent: 'rose',
    instruction:
      'Audit the user’s entire Google AI subscription (every pool, unclaimed perks, storage, Flow credits, Cloud credits, and Labs access). Identify the biggest missed value opportunities, rebalance moves to hit >100% realized monthly value, and candidly advise whether their current tier is optimal or if switching tiers makes sense.',
  },
];

export const OPTIMIZER_REPORT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    headlineDiagnosis: {
      type: 'string',
      description: 'Crisp 1-sentence executive diagnosis referencing the user’s actual numbers.',
    },
    balanceSummary: {
      type: 'string',
      description: '2-sentence summary explaining the biggest bottleneck and biggest untapped pool.',
    },
    rebalanceMoves: {
      type: 'array',
      description: '3 to 4 concrete From Pool -> To Pool workload shifts.',
      items: {
        type: 'object',
        properties: {
          fromPool: { type: 'string' },
          toPool: { type: 'string' },
          taskToShift: { type: 'string' },
          repoTarget: { type: 'string' },
          whyItUnblocks: { type: 'string' },
          estimatedSavingsOrImpact: { type: 'string' },
        },
        required: ['fromPool', 'toPool', 'taskToShift', 'whyItUnblocks', 'estimatedSavingsOrImpact'],
      },
    },
    splitWorkflow: {
      type: 'array',
      description: '3 to 5 numbered workflow phases where each phase uses a distinct pool to avoid bottlenecks.',
      items: {
        type: 'object',
        properties: {
          stepNumber: { type: 'integer' },
          phaseName: { type: 'string' },
          assignedPool: { type: 'string' },
          toolOrModel: { type: 'string' },
          concreteAction: { type: 'string' },
        },
        required: ['stepNumber', 'phaseName', 'assignedPool', 'toolOrModel', 'concreteAction'],
      },
    },
    weeklyActionPlan: {
      type: 'array',
      description: '3 to 5 concrete checkable actions to execute this week.',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          targetPool: { type: 'string' },
        },
        required: ['text', 'targetPool'],
      },
    },
  },
  required: [
    'headlineDiagnosis',
    'balanceSummary',
    'rebalanceMoves',
    'splitWorkflow',
    'weeklyActionPlan',
  ],
};

function buildBalanceDiagnosticsBlock(state: DashboardState, now: Date): string {
  const analysis = analyzePoolBalance(state, now);
  const lines = [
    `### Deterministic Pool Load-Balance Diagnostics`,
    `- Subscription Balance Score: **${analysis.balanceScore}/100** (${analysis.scoreLabel})`,
    `- Hot Pools (bottlenecked): ${
      analysis.hotPools.length > 0
        ? analysis.hotPools.map((p) => `${p.poolName} (${p.summaryText})`).join('; ')
        : 'None'
    }`,
    `- Cold / Underutilized Pools: ${
      analysis.coldPools.length > 0
        ? analysis.coldPools.map((p) => `${p.poolName} (${p.summaryText})`).join('; ')
        : 'None'
    }`,
    `- Auto-Detected Offload Opportunities:`,
    ...(analysis.offloadRecommendations.length > 0
      ? analysis.offloadRecommendations.map(
          (r) => `  - [${r.severity.toUpperCase()}] ${r.fromPoolName} -> ${r.toPoolName}: ${r.title}`
        )
      : ['  - No severe bottlenecks detected right now.']),
  ];
  return lines.join('\n');
}

export function buildPresetCopyPrompt(
  presetId: OptimizerPresetId,
  state: DashboardState,
  customGoal?: string,
  now: Date = new Date(),
  attachedLinks: AttachedProjectLink[] = []
): string {
  const preset = OPTIMIZER_PRESETS.find((p) => p.id === presetId) ?? OPTIMIZER_PRESETS[0];
  const baseContext = buildAdvisorSystemContext(state, now, attachedLinks);
  const diag = buildBalanceDiagnosticsBlock(state, now);
  const goalBlock = customGoal?.trim()
    ? `\n### Specific User Goal / Workflow to Split\n${customGoal.trim()}\n`
    : '';

  return `${baseContext}\n\n${diag}\n${goalBlock}\n---\n\n### Requested Preset Analysis: ${preset.title}\n${preset.instruction}`;
}

/**
 * Defensively parses a JSON string returned by Gemini Structured Output (handles accidental code fences).
 */
export function parseStructuredReportJson(
  rawText: string,
  meta: {
    presetId: OptimizerPresetId;
    presetTitle: string;
    model: string;
    engine?: AdvisorEngine;
    totalTokens?: number;
    now?: Date;
  }
): StructuredOptimizationReport {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Gemini returned malformed JSON for the structured optimization report.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Structured optimization report must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const headlineDiagnosis =
    typeof obj.headlineDiagnosis === 'string' && obj.headlineDiagnosis.trim()
      ? obj.headlineDiagnosis.trim()
      : 'Optimization plan generated for your Google AI pools.';
  const balanceSummary =
    typeof obj.balanceSummary === 'string' ? obj.balanceSummary.trim() : '';

  const rawMoves = Array.isArray(obj.rebalanceMoves) ? obj.rebalanceMoves : [];
  const rebalanceMoves = rawMoves
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .map((m) => ({
      fromPool: String(m.fromPool ?? 'Hot Pool'),
      toPool: String(m.toPool ?? 'Idle Pool'),
      taskToShift: String(m.taskToShift ?? ''),
      repoTarget: m.repoTarget ? String(m.repoTarget) : undefined,
      whyItUnblocks: String(m.whyItUnblocks ?? ''),
      estimatedSavingsOrImpact: String(m.estimatedSavingsOrImpact ?? ''),
    }))
    .filter((m) => m.taskToShift.length > 0);

  const rawWorkflow = Array.isArray(obj.splitWorkflow) ? obj.splitWorkflow : [];
  const splitWorkflow = rawWorkflow
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
    .map((w, idx) => ({
      stepNumber: typeof w.stepNumber === 'number' ? w.stepNumber : idx + 1,
      phaseName: String(w.phaseName ?? `Phase ${idx + 1}`),
      assignedPool: String(w.assignedPool ?? 'Gemini App & Web'),
      toolOrModel: String(w.toolOrModel ?? ''),
      concreteAction: String(w.concreteAction ?? ''),
    }))
    .filter((w) => w.concreteAction.length > 0);

  const rawActions = Array.isArray(obj.weeklyActionPlan) ? obj.weeklyActionPlan : [];
  const weeklyActionPlan = rawActions
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a, idx) => ({
      id: `act-${Date.now()}-${idx}`,
      text: String(a.text ?? ''),
      targetPool: String(a.targetPool ?? 'Plan'),
      completed: false,
    }))
    .filter((a) => a.text.length > 0);

  return {
    id: `opt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    presetId: meta.presetId,
    presetTitle: meta.presetTitle,
    generatedAt: (meta.now ?? new Date()).toISOString(),
    model: meta.model,
    engine: meta.engine,
    totalTokens: meta.totalTokens,
    headlineDiagnosis,
    balanceSummary,
    rebalanceMoves,
    splitWorkflow,
    weeklyActionPlan,
  };
}

/**
 * Calls the official `@google/genai` GA `v1` Interactions API with JSON Schema `response_format`
 * (and native `url_context` when project links are attached) to generate a structured optimization report.
 */
export async function runStructuredGeminiAnalysis(options: {
  apiKey: string;
  model: AdvisorModelId;
  presetId: OptimizerPresetId;
  customGoal?: string;
  attachedLinks?: AttachedProjectLink[];
  state: DashboardState;
  now?: Date;
}): Promise<StructuredOptimizationReport> {
  const cleanKey = options.apiKey.trim();
  if (!cleanKey) {
    throw new Error(
      'Enter your Google AI Studio Gemini API key above — or switch the Advisor Engine to Antigravity CLI, or click "Preview Sample Report".'
    );
  }

  const now = options.now ?? new Date();
  const links = options.attachedLinks ?? [];
  const preset =
    OPTIMIZER_PRESETS.find((p) => p.id === options.presetId) ?? OPTIMIZER_PRESETS[0];
  const systemInstruction = `${buildAdvisorSystemContext(options.state, now, links)}\n\n${buildBalanceDiagnosticsBlock(
    options.state,
    now
  )}`;
  const linkHint =
    links.length > 0
      ? `\n\nIncorporate these linked projects directly into your plan: ${links.map((l) => l.url).join(', ')}`
      : '';
  const userInput = `${preset.instruction}${linkHint}${
    options.customGoal?.trim()
      ? `\n\nFocus specifically on helping the user split this workflow goal across pools: "${options.customGoal.trim()}"`
      : ''
  }\n\nReturn ONLY valid JSON matching the requested schema.`;

  const hasUrls = links.length > 0 || extractUrlsFromText(userInput).length > 0;

  const { GoogleGenAI } = await import('@google/genai');
  const client = new GoogleGenAI({ apiKey: cleanKey });

  try {
    const interaction = await client.interactions.create({
      model: options.model,
      input: userInput,
      system_instruction: systemInstruction,
      ...(hasUrls ? { tools: [{ type: 'url_context' as const }] } : {}),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: OPTIMIZER_REPORT_JSON_SCHEMA,
      },
      store: false,
    });

    const outputText = interaction.output_text ?? '';
    if (!outputText) {
      throw new Error('Gemini returned an empty response.');
    }

    return parseStructuredReportJson(outputText, {
      presetId: preset.id,
      presetTitle: preset.title,
      model: options.model,
      engine: 'gemini_api',
      totalTokens: interaction.usage?.total_tokens,
      now,
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    if (/api key|invalid_argument|401|403/i.test(raw)) {
      throw new Error(
        `Gemini API rejected the key or request (${raw.slice(0, 140)}). Verify your AI Studio API key.`
      );
    }
    if (/429|resource_exhausted|quota/i.test(raw)) {
      throw new Error(
        'Gemini API rate limit reached (429). Try switching to Gemini 3.5 Flash-Lite or switch to the Antigravity CLI engine.'
      );
    }
    throw new Error(raw.startsWith('Gemini') ? raw : `Optimizer error: ${raw.slice(0, 220)}`);
  }
}

/**
 * Generates a structured JSON optimization report using the user's own Antigravity subscription
 * via the optional local bridge (`npm run agy-bridge` -> `agy --print --json-schema`).
 * Uses ZERO Gemini API key and ZERO AI Studio credits.
 */
export async function runStructuredAntigravityAnalysis(options: {
  bridgeUrl?: string;
  agyModel: AgyAdvisorModelId;
  presetId: OptimizerPresetId;
  customGoal?: string;
  attachedLinks?: AttachedProjectLink[];
  state: DashboardState;
  now?: Date;
}): Promise<StructuredOptimizationReport> {
  const cleanUrl = (options.bridgeUrl || DEFAULT_AGY_BRIDGE_URL).trim().replace(/\/+$/, '');
  if (!isAllowedLocalBridgeUrl(cleanUrl)) {
    throw new Error('Local agy bridge URL must point to http://127.0.0.1 or http://localhost.');
  }

  const now = options.now ?? new Date();
  const links = options.attachedLinks ?? [];
  const preset =
    OPTIMIZER_PRESETS.find((p) => p.id === options.presetId) ?? OPTIMIZER_PRESETS[0];
  const systemInstruction = `${buildAdvisorSystemContext(options.state, now, links)}\n\n${buildBalanceDiagnosticsBlock(
    options.state,
    now
  )}`;
  const linkHint =
    links.length > 0
      ? `\n\nIncorporate these dropped project links into your recommendations: ${links.map((l) => l.url).join(', ')}`
      : '';
  const userInput = `${preset.instruction}${linkHint}${
    options.customGoal?.trim()
      ? `\n\nFocus specifically on helping the user split this workflow goal across pools: "${options.customGoal.trim()}"`
      : ''
  }\n\nReturn ONLY raw valid JSON matching the JSON Schema with keys: headlineDiagnosis, balanceSummary, rebalanceMoves, splitWorkflow, weeklyActionPlan.`;

  let resp: Response;
  try {
    resp = await fetch(`${cleanUrl}/agy-chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        prompt: userInput,
        systemInstruction,
        model: options.agyModel,
        jsonSchema: OPTIMIZER_REPORT_JSON_SCHEMA,
      }),
    });
  } catch {
    throw new Error(
      'Local Antigravity bridge is not running. Start `npm run agy-bridge` in your terminal to run Optimizer presets on your Antigravity subscription.'
    );
  }

  const rawText = await resp.text();
  if (!resp.ok) {
    let errMsg = `Antigravity bridge error (${resp.status})`;
    try {
      const errObj = JSON.parse(rawText) as { error?: string };
      if (errObj.error) errMsg = errObj.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const data = JSON.parse(rawText) as {
    response?: string;
    model?: string;
    totalTokens?: number;
  };
  if (!data.response?.trim()) {
    throw new Error('Antigravity CLI returned an empty response.');
  }

  return parseStructuredReportJson(data.response, {
    presetId: preset.id,
    presetTitle: preset.title,
    model: `Antigravity · ${data.model ?? options.agyModel}`,
    engine: 'antigravity_cli',
    totalTokens: data.totalTokens,
    now,
  });
}

/**
 * Generates an instant realistic structured report tailored to the user's actual current pools & repos
 * so visitors without an API key can preview the exact interactive Optimizer experience.
 */
export function buildSampleOptimizationReport(
  state: DashboardState,
  presetId: OptimizerPresetId = 'load_balance',
  now: Date = new Date()
): StructuredOptimizationReport {
  const preset = OPTIMIZER_PRESETS.find((p) => p.id === presetId) ?? OPTIMIZER_PRESETS[0];
  const spec = PLAN_TIERS[state.selectedTier];
  const analysis = analyzePoolBalance(state, now);
  const topRepo =
    state.githubContext?.repos.find((r) => r.includedInContext)?.name ||
    'your active GitHub repo';
  const flowLeft = Math.max(
    0,
    (state.pools['google-flow']?.limit ?? 0) - (state.pools['google-flow']?.used ?? 0)
  );
  const julesLeft = Math.max(
    0,
    (state.pools['jules']?.limit ?? 0) - (state.pools['jules']?.used ?? 0)
  );

  return {
    id: `sample-${presetId}-${Date.now()}`,
    presetId,
    presetTitle: `${preset.title} (Sample Preview)`,
    generatedAt: now.toISOString(),
    model: state.advisorConfig?.model ?? 'gemini-4-hydrogen',
    isSample: true,
    headlineDiagnosis: `Your ${spec.shortName} Balance Score is ${analysis.balanceScore}/100: ${analysis.summarySentence}.`,
    balanceSummary:
      'Splitting asynchronous test/PR sweeps into Jules, moving media into Flow, and reserving Antigravity strictly for interactive edits prevents hitting 5-hour ceilings while turning idle monthly credits into finished project deliverables.',
    rebalanceMoves: [
      {
        fromPool: 'Google Antigravity',
        toPool: 'Jules Coding Agent',
        taskToShift: 'Unit test suites, README polish, and dependency/lint PRs',
        repoTarget: topRepo,
        whyItUnblocks: `Jules has ${julesLeft} independent 24-hour tasks available and does not drain your shared family Antigravity 5h window.`,
        estimatedSavingsOrImpact: 'Frees ~35–45% of your 5h Antigravity coding budget',
      },
      {
        fromPool: 'Gemini App & Web',
        toPool: 'Google Flow Credits',
        taskToShift: 'Nano Banana 3 hero banners, UI mockups, and Veo demo clips',
        repoTarget: topRepo,
        whyItUnblocks: `Shifts heavy media compute off your 5h chat pool into ${flowLeft.toLocaleString()} monthly Flow credits that reset on your billing date anyway.`,
        estimatedSavingsOrImpact: `Utilizes ~1,500–3,000 idle Flow credits before reset`,
      },
      {
        fromPool: 'Google Antigravity',
        toPool: 'Cloud / AI Studio Credits',
        taskToShift: 'Batch prompt evaluations, audio/TTS pipelines, and scripted dataset runs',
        repoTarget: topRepo,
        whyItUnblocks:
          'Burns your oldest expiring 12-month FIFO Cloud credit tranche instead of interactive consumer rate limits.',
        estimatedSavingsOrImpact: 'Captures expiring developer credit value ($10–$100/mo)',
      },
    ],
    splitWorkflow: [
      {
        stepNumber: 1,
        phaseName: 'Design Spec & Architecture',
        assignedPool: 'Gemini App & Web',
        toolOrModel: 'Gemini 4 Carbon + Deep Research',
        concreteAction: `Draft the feature spec and edge-case matrix for ${topRepo} in your individual Gemini App pool.`,
      },
      {
        stepNumber: 2,
        phaseName: 'Interactive Build & Debug',
        assignedPool: 'Google Antigravity',
        toolOrModel: 'Antigravity IDE / agy CLI',
        concreteAction: `Implement core multi-file changes and live browser verification in ${topRepo} while keeping sessions focused.`,
      },
      {
        stepNumber: 3,
        phaseName: 'Parallel Tests & Cleanup PRs',
        assignedPool: 'Jules Coding Agent',
        toolOrModel: 'Jules (24h async tasks)',
        concreteAction: `Spin up 3–5 concurrent Jules tasks on ${topRepo} for Vitest coverage, accessibility checks, and docs updates.`,
      },
      {
        stepNumber: 4,
        phaseName: 'Visual Launch Assets & Demo Reel',
        assignedPool: 'Google Flow Credits',
        toolOrModel: 'Nano Banana 3 Studio + Veo',
        concreteAction: `Render a social preview banner and 10-second Veo showcase clip for ${topRepo} using monthly Flow credits.`,
      },
    ],
    weeklyActionPlan: [
      {
        id: 'samp-act-1',
        text: `Queue 3 test/docs cleanup tasks in Jules for ${topRepo} instead of running them in Antigravity`,
        targetPool: 'Jules Coding Agent',
        completed: false,
      },
      {
        id: 'samp-act-2',
        text: `Spend 1,000+ Flow credits on Nano Banana 3 visuals or a Veo teaser clip before billing day ${state.billingDayOfMonth}`,
        targetPool: 'Google Flow Credits',
        completed: false,
      },
      {
        id: 'samp-act-3',
        text: 'Claim this month’s AI Studio credit grant and run one scripted Gemini 4 Hydrogen batch eval to burn oldest FIFO credits',
        targetPool: 'Cloud / AI Studio Credits',
        completed: false,
      },
      {
        id: 'samp-act-4',
        text: 'Create a NotebookLM project notebook with your architecture docs and generate an Audio Overview',
        targetPool: 'NotebookLM',
        completed: false,
      },
    ],
  };
}
