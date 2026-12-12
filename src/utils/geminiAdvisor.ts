import { PLAN_TIERS, isTierAtLeast } from '../data/plans';
import type {
  AdvisorModelId,
  AgyAdvisorModelId,
  AttachedProjectLink,
  DashboardState,
  GitHubRepoSummary,
} from '../types/dashboard';
import { DEFAULT_AGY_BRIDGE_URL, isAllowedLocalBridgeUrl } from './agyUsageParser';
import { calculatePlanRoi, computeCreditSummary } from './creditLedger';
import { buildProjectLinksContextBlock, extractUrlsFromText } from './projectLinks';
import {
  computeNextBillingReset,
  formatCountdown,
  formatGb,
  getPoolResetInfo,
} from './resetTimers';

export interface AdvisorModelOption {
  id: AdvisorModelId;
  label: string;
  tagline: string;
}

export interface AgyAdvisorModelOption {
  id: AgyAdvisorModelId;
  label: string;
  poolLabel: 'AGY Gemini' | 'AGY Claude/GPT';
}

export const AGY_ADVISOR_MODELS: AgyAdvisorModelOption[] = [
  {
    id: 'gemini-4-hydrogen-medium',
    label: 'Gemini 4 Hydrogen (Medium) · AGY Gemini',
    poolLabel: 'AGY Gemini',
  },
  {
    id: 'gemini-4-neon-high',
    label: 'Gemini 4 Neon (High) · AGY Gemini',
    poolLabel: 'AGY Gemini',
  },
  {
    id: 'gemini-4-carbon-medium',
    label: 'Gemini 4 Carbon (Medium) · AGY Gemini',
    poolLabel: 'AGY Gemini',
  },
  {
    id: 'claude-sonnet-5-5-medium',
    label: 'Claude Sonnet 5.5 (Medium) · AGY Claude/GPT',
    poolLabel: 'AGY Claude/GPT',
  },
  {
    id: 'claude-opus-5-5-medium',
    label: 'Claude Opus 5.5 (Medium) · AGY Claude/GPT',
    poolLabel: 'AGY Claude/GPT',
  },
];

export const ADVISOR_MODELS: AdvisorModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    tagline: 'Fast & balanced default',
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon',
    tagline: 'Efficient frontier coding & workflow',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    tagline: 'Frontier reasoning & planning',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    tagline: 'Deepest frontier analysis',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    tagline: 'Ultra-fast, lowest credit cost',
  },
];

// Session-only in-memory API key store (never written to localStorage unless user explicitly opts in)
let sessionGeminiApiKey = '';

export function getSessionGeminiApiKey(): string {
  return sessionGeminiApiKey;
}

export function setSessionGeminiApiKey(key: string): void {
  sessionGeminiApiKey = key.trim();
}

/**
 * Compiles a structured, accurate, token-efficient system context combining the user's live
 * PoolDeck subscription pools, underused credits/expirations, and selected GitHub repositories.
 */
export function buildAdvisorSystemContext(
  state: DashboardState,
  now: Date = new Date(),
  attachedLinks: AttachedProjectLink[] = []
): string {
  const spec = PLAN_TIERS[state.selectedTier];
  const roi = calculatePlanRoi(state, now);
  const vault = computeCreditSummary(state.creditTranches, now);
  const nextBilling = computeNextBillingReset(state.billingDayOfMonth, now);
  const daysToRenewal = Math.max(
    0,
    Math.ceil((nextBilling.getTime() - now.getTime()) / (24 * 3600 * 1000))
  );

  const flow = state.pools['google-flow'];
  const flowRemaining = flow ? Math.max(0, flow.limit - flow.used) : 0;
  const flowUsedPct = flow && flow.limit > 0 ? Math.round((flow.used / flow.limit) * 100) : 0;

  const jules = state.pools['jules'];
  const geminiApp = state.pools['gemini-app'];
  const antigravity = state.pools['antigravity'];
  const antigravityPartner = state.pools['antigravity-partner'];
  const notebookLm = state.pools['notebooklm'];
  const storage = state.pools['google-one-storage'];

  const underusedHighlights: string[] = [];
  if (flow && flow.limit > 0 && flowUsedPct < 25) {
    underusedHighlights.push(
      `Google Flow Credits heavily underused: ${flowRemaining.toLocaleString()} of ${flow.limit.toLocaleString()} remaining (${flowUsedPct}% used) — resets in ${daysToRenewal} days (use-it-or-refresh).`
    );
  }
  if (vault.unclaimedUsd > 0) {
    underusedHighlights.push(
      `$${vault.unclaimedUsd.toFixed(2)} in monthly Cloud / AI Studio credits are UNCLAIMED.`
    );
  }
  if (vault.expiringSoonUsd > 0) {
    underusedHighlights.push(
      `$${vault.expiringSoonUsd.toFixed(2)} in stacked Cloud / AI Studio credits expire within 60 days — prioritize API / Vertex / Gemini eval runs.`
    );
  }
  if (jules && jules.used === 0 && jules.limit > 0) {
    underusedHighlights.push(
      `Jules autonomous coding agent is unused today (0 / ${jules.limit} daily tasks, ${jules.secondaryLimit ?? 0} concurrent slots available).`
    );
  }
  if (antigravityPartner && antigravityPartner.primaryRemainingPct >= 85 && antigravity && antigravity.weeklyRemainingPct <= 75) {
    underusedHighlights.push(
      `Antigravity Claude & GPT pool is ${antigravityPartner.primaryRemainingPct}% open (${antigravityPartner.weeklyRemainingPct}% weekly) while Antigravity Gemini Models is down to ${antigravity.weeklyRemainingPct}% weekly.`
    );
  }
  if (notebookLm && notebookLm.primaryRemainingPct >= 95) {
    underusedHighlights.push(
      `NotebookLM compute pool is nearly untouched (${notebookLm.primaryRemainingPct}% remaining${spec.notebookLmCinematicVideo ? ', including Veo Cinematic Video Overviews' : ''}).`
    );
  }

  const unclaimedPerks = state.perks
    .filter((p) => isTierAtLeast(state.selectedTier, p.minTier) && !p.completed)
    .map((p) => `- ${p.title}${p.estimatedMonthlyValueUsd > 0 ? ` (~$${p.estimatedMonthlyValueUsd}/mo)` : ''}`);

  const poolLines = state.poolOrder
    .map((id) => state.pools[id])
    .filter((p): p is NonNullable<typeof p> => Boolean(p && p.visible))
    .map((p) => {
      const reset = getPoolResetInfo(p, state.billingDayOfMonth, now);
      const resetStr = reset.primaryResetAt
        ? formatCountdown(reset.primaryResetAt.getTime() - now.getTime(), true)
        : reset.primaryLabel;

      if (p.metering === 'dual_percent') {
        return `- ${p.name} [${p.sharing}]: ${p.primaryRemainingPct}% left (5h), ${p.weeklyRemainingPct}% left (weekly) | next reset: ${resetStr} | tools: ${(p.includedModels ?? []).join(', ')}`;
      }
      if (p.metering === 'cloud_vault') {
        return `- ${p.name} [${p.sharing}]: $${vault.activeBalanceUsd.toFixed(2)} active stacked ($${vault.unclaimedUsd.toFixed(2)} unclaimed, $${vault.expiringSoonUsd.toFixed(2)} expiring <60d) | grant: $${spec.cloudMonthlyCreditUsd}/mo (12-mo FIFO)`;
      }
      if (p.metering === 'storage_gb') {
        return `- ${p.name} [${p.sharing}]: ${formatGb(p.used)} / ${formatGb(p.limit)} used`;
      }
      if (p.metering === 'entitlement') {
        const unlocked = (p.entitlements ?? [])
          .filter((e) => e.available)
          .map((e) => e.name)
          .join('; ');
        return `- ${p.name}: unlocked = ${unlocked || 'Standard Labs'}`;
      }
      const left = Math.max(0, p.limit - p.used);
      return `- ${p.name} [${p.sharing}]: ${left.toLocaleString()} left of ${p.limit.toLocaleString()} ${p.unit} (${p.used.toLocaleString()} used) | reset: ${resetStr} | tools: ${(p.includedModels ?? []).join(', ')}`;
    });

  const mon = state.googleLiveSync?.monitoringSnapshot;
  const monSection = mon
    ? `\n### Live Cloud Monitoring Telemetry (Project: ${mon.projectId})\n- Gemini API: ${mon.geminiApiRequests24h.toLocaleString()} reqs (24h), ${mon.geminiApiRequests7d.toLocaleString()} reqs (7d)\n- Vertex AI: ${mon.vertexApiRequests24h.toLocaleString()} reqs (24h), ${mon.vertexApiRequests7d.toLocaleString()} reqs (7d)\n${mon.quotaMetrics
        .slice(0, 6)
        .map((m) => `- ${m.label}${m.modelHint ? ` (${m.modelHint})` : ''}: ${m.last24hTotal.toLocaleString()} (24h) / ${m.last7dTotal.toLocaleString()} (7d)`)
        .join('\n')}`
    : '';

  const selectedRepos: GitHubRepoSummary[] = (state.githubContext?.repos ?? []).filter(
    (r) => r.includedInContext
  );

  const githubSection =
    selectedRepos.length > 0
      ? `\n### User's Active GitHub Repositories (Owner: ${state.githubContext.username || 'connected'})\n${selectedRepos
          .map((r) => {
            const meta = [
              r.language || 'Unknown lang',
              r.topics.length > 0 ? `topics: ${r.topics.join(', ')}` : null,
              `pushed: ${r.pushedAt.slice(0, 10)}`,
              r.isPrivate ? 'private' : 'public',
            ]
              .filter(Boolean)
              .join(' | ');
            return `- **${r.name}** (${meta})\n  Description: ${r.description || 'No description'}${
              r.readmeExcerpt ? `\n  README snippet: ${r.readmeExcerpt}` : ''
            }`;
          })
          .join('\n')}`
      : `\n### User's GitHub Repositories\nNo GitHub repositories loaded yet. Encourage the user to enter their GitHub username above if they want repo-specific ideas, while still giving sharp, concrete Google AI workflow advice.`;

  const linksSection = buildProjectLinksContextBlock(attachedLinks);

  return `You are **PoolDeck AI Advisor**, a pragmatic, deeply knowledgeable personal coach for Google AI subscriptions (2026 ecosystem: Gemini App, Nano Banana 3 / Nano Banana 2.1, Google Flow / Veo / Whisk, Google Antigravity IDE/CLI/Swarms with separate Gemini & Claude/GPT pools, Jules autonomous GitHub coding agent, NotebookLM Audio & Cinematic Video Overviews, Project Genie / Genie 4, Project Mariner, Workspace AI, and Google AI Studio / Cloud API credits).

### User's Current Subscription & Telemetry (${now.toISOString().slice(0, 10)})
- Active Plan: **${spec.name}** ($${roi.effectiveMonthlyCostUsd.toFixed(2)}/mo effective)
- Next Monthly Billing Reset: in **${daysToRenewal} days** (billing day ${state.billingDayOfMonth})
- Realized Monthly Value: **$${roi.totalRealizedMonthlyValueUsd.toFixed(2)}** (${roi.coveragePct}% of plan cost) | Advisor Tier Fit: ${PLAN_TIERS[roi.recommendedTier].shortName}
- Family Sharing: ${state.familySharingEnabled ? `ON (${state.familyMemberCount} members — remember Antigravity, Flow, Top-Up, and Storage are shared while Gemini App stays individual)` : 'OFF'}
- Quick Status: Gemini App ${geminiApp?.primaryRemainingPct ?? 100}% (5h), AGY Gemini ${antigravity?.primaryRemainingPct ?? 100}% (5h) / ${antigravity?.weeklyRemainingPct ?? 100}% (wk), AGY Claude/GPT ${antigravityPartner?.primaryRemainingPct ?? 100}% (5h) / ${antigravityPartner?.weeklyRemainingPct ?? 100}% (wk), Storage ${storage ? `${formatGb(storage.used)}/${formatGb(storage.limit)}` : 'N/A'}

### Underutilized Pools & Urgent Opportunities
${underusedHighlights.length > 0 ? underusedHighlights.map((h) => `- ${h}`).join('\n') : '- Pools are balanced right now.'}

### All Active Usage Pools
${poolLines.join('\n')}
${monSection}

### Unclaimed / Pending Perks
${unclaimedPerks.length > 0 ? unclaimedPerks.join('\n') : '- All eligible plan perks are checked off!'}
${githubSection}${linksSection}

### Coaching Guidelines
1. Always ground recommendations in the user's **actual numbers** (exact remaining Flow credits, days until reset, expiring Cloud credit dollars, and specific GitHub repositories or dropped project links by name/URL when provided).
2. Be concrete and immediately actionable: suggest exact workflows, asset types, prompts, or scripts that turn unused quotas into real output for their projects (e.g., Flow/Veo trailers or Nano Banana 3 layered UI/game assets for a game repo, Jules for test coverage/dependency PRs on a web app, NotebookLM Audio/Video Overviews for onboarding docs, expiring Cloud credits for Gemini 4 API batch evals or TTS/music generation, or shifting coding reviews to an untouched Antigravity Claude/GPT pool).
3. Respect pool separation: remind the user when switching surfaces saves quota (e.g., running Nano Banana 3 in Flow uses monthly Flow credits instead of draining the Gemini App 5-hour pool; running Jules doesn't drain Antigravity; Antigravity Claude/GPT is separate from Antigravity Gemini).
4. Keep answers crisp, scannable, and structured with clear headings and bullet points — avoid generic filler.`;
}

export interface SmartPromptChip {
  id: string;
  label: string;
  prompt: string;
}

export function buildSmartPromptSuggestions(
  state: DashboardState,
  now: Date = new Date()
): SmartPromptChip[] {
  const chips: SmartPromptChip[] = [];
  const flow = state.pools['google-flow'];
  const flowLeft = flow ? Math.max(0, flow.limit - flow.used) : 0;
  const vault = computeCreditSummary(state.creditTranches, now);
  const jules = state.pools['jules'];
  const hasRepos = (state.githubContext?.repos ?? []).some((r) => r.includedInContext);
  const repoPhrase = hasRepos ? 'my GitHub projects' : 'my workflow';

  chips.push({
    id: 'prompt-flow',
    label:
      flow && flow.used === 0 && flow.limit > 0
        ? `Unused Flow credits (${flowLeft.toLocaleString()})`
        : 'Where to use Google Flow?',
    prompt: `I see that I still have ${flowLeft.toLocaleString()} Google Flow credits left before my monthly reset. Where in ${repoPhrase} could I incorporate Google Flow, Veo, or Nano Banana 3 studio workflows? Give me concrete ideas with estimated credit costs.`,
  });

  if (vault.expiringSoonUsd > 0 || vault.activeBalanceUsd >= 20) {
    chips.push({
      id: 'prompt-cloud',
      label:
        vault.expiringSoonUsd > 0
          ? `Burn $${vault.expiringSoonUsd.toFixed(0)} expiring Cloud credits`
          : `Use $${vault.activeBalanceUsd.toFixed(0)} AI Studio stack`,
      prompt: `I have $${vault.activeBalanceUsd.toFixed(2)} in stacked Cloud / AI Studio credits${
        vault.expiringSoonUsd > 0
          ? ` ($${vault.expiringSoonUsd.toFixed(2)} expiring within 60 days!)`
          : ''
      }. Suggest 3 high-leverage Gemini API / Vertex scripts or automations I can build for ${repoPhrase} to put those credits to work.`,
    });
  }

  if (jules && jules.limit > 0) {
    chips.push({
      id: 'prompt-jules',
      label: 'Best tasks for Jules vs Antigravity',
      prompt: `Looking at ${repoPhrase} and my current Antigravity (${state.pools['antigravity']?.primaryRemainingPct ?? 100}% 5h left) vs Jules (${jules.used}/${jules.limit} daily tasks), which tasks should I offload to Jules instead of burning Antigravity quota?`,
    });
  }

  chips.push({
    id: 'prompt-audit',
    label: 'Full plan ROI & workflow audit',
    prompt: `Audit my entire ${PLAN_TIERS[state.selectedTier].name} plan against ${repoPhrase}: which pools or perks am I leaving value on the table for, what should I do this week before resets hit, and am I on the optimal tier?`,
  });

  return chips;
}

export interface StreamAdvisorResult {
  interactionId: string | null;
  fullText: string;
  totalTokens?: number;
}

/**
 * Streams a real multi-turn response from Gemini using the official `@google/genai` SDK
 * GA `v1` Interactions API (`client.interactions.create` with `stream: true`).
 */
export async function streamGeminiAdvisorTurn(options: {
  apiKey: string;
  model: AdvisorModelId;
  userMessage: string;
  systemInstruction: string;
  previousInteractionId?: string | null;
  enableUrlContext?: boolean;
  onDelta: (chunk: string) => void;
}): Promise<StreamAdvisorResult> {
  const cleanKey = options.apiKey.trim();
  if (!cleanKey) {
    throw new Error(
      'Enter your Google AI Studio Gemini API key first (or switch the Advisor Engine to Antigravity CLI, or click "Copy for Gemini App").'
    );
  }

  const { GoogleGenAI } = await import('@google/genai');
  const client = new GoogleGenAI({ apiKey: cleanKey });
  const shouldUseUrlContext =
    Boolean(options.enableUrlContext) || extractUrlsFromText(options.userMessage).length > 0;

  try {
    const stream = await client.interactions.create({
      model: options.model,
      input: options.userMessage,
      system_instruction: options.systemInstruction,
      previous_interaction_id: options.previousInteractionId ?? undefined,
      ...(shouldUseUrlContext ? { tools: [{ type: 'url_context' as const }] } : {}),
      stream: true,
      store: true,
    });

    let interactionId: string | null = null;
    let fullText = '';
    let totalTokens: number | undefined;

    for await (const event of stream) {
      if (event.event_type === 'interaction.created') {
        interactionId = event.interaction?.id ?? interactionId;
      } else if (event.event_type === 'step.delta') {
        if (event.delta?.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          options.onDelta(event.delta.text);
        }
      } else if (event.event_type === 'interaction.completed') {
        interactionId = event.interaction?.id ?? interactionId;
        totalTokens = event.interaction?.usage?.total_tokens;
      }
    }

    return {
      interactionId,
      fullText,
      totalTokens,
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    if (/api key|invalid_argument|401|403/i.test(raw)) {
      throw new Error(
        `Gemini API rejected the key or request (${raw.slice(0, 140)}). Verify your AI Studio API key at aistudio.google.com/apikey.`
      );
    }
    if (/429|resource_exhausted|quota/i.test(raw)) {
      throw new Error(
        'Gemini API rate limit reached (429). Try switching to Gemini 3.5 Flash-Lite or wait a minute.'
      );
    }
    throw new Error(`Gemini Advisor error: ${raw.slice(0, 220)}`);
  }
}

export interface AgyBridgeHealth {
  online: boolean;
  supportsChat: boolean;
}

export async function checkAgyBridgeHealth(
  bridgeUrl: string = DEFAULT_AGY_BRIDGE_URL
): Promise<AgyBridgeHealth> {
  const cleanUrl = (bridgeUrl || DEFAULT_AGY_BRIDGE_URL).trim().replace(/\/+$/, '');
  if (!isAllowedLocalBridgeUrl(cleanUrl)) {
    return { online: false, supportsChat: false };
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 2200);
  try {
    const resp = await fetch(`${cleanUrl}/health`, { signal: controller.signal });
    if (!resp.ok) return { online: false, supportsChat: false };
    const data = (await resp.json()) as { ok?: boolean; features?: string[] };
    return {
      online: Boolean(data.ok),
      supportsChat: Array.isArray(data.features) && data.features.includes('agy-chat'),
    };
  } catch {
    return { online: false, supportsChat: false };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export interface AntigravityChatTurnResult {
  conversationId: string | null;
  fullText: string;
  model: string;
  totalTokens?: number;
}

/**
 * Runs a PoolDeck Advisor chat turn through the user's own Antigravity subscription quota
 * via the local loopback bridge (`npm run agy-bridge` -> official `agy --print --sandbox`).
 * Requires ZERO Gemini API key and draws ZERO AI Studio billing credits.
 */
export async function runAntigravityAdvisorTurn(options: {
  bridgeUrl?: string;
  model: AgyAdvisorModelId;
  userMessage: string;
  systemInstruction: string;
  conversationId?: string | null;
}): Promise<AntigravityChatTurnResult> {
  const cleanUrl = (options.bridgeUrl || DEFAULT_AGY_BRIDGE_URL).trim().replace(/\/+$/, '');
  if (!isAllowedLocalBridgeUrl(cleanUrl)) {
    throw new Error('Local agy bridge URL must point to http://127.0.0.1 or http://localhost.');
  }

  let resp: Response;
  try {
    resp = await fetch(`${cleanUrl}/agy-chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        prompt: options.userMessage,
        systemInstruction: options.conversationId ? undefined : options.systemInstruction,
        model: options.model,
        conversationId: options.conversationId ?? undefined,
      }),
    });
  } catch {
    throw new Error(
      'Local Antigravity bridge is not running. Start it in your repo terminal with `npm run agy-bridge` (binds strictly to 127.0.0.1:47321), then try again.'
    );
  }

  const rawText = await resp.text();
  if (!resp.ok) {
    let errMsg = `Antigravity bridge error (${resp.status})`;
    try {
      const parsedErr = JSON.parse(rawText) as { error?: string };
      if (parsedErr.error) errMsg = parsedErr.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const data = JSON.parse(rawText) as {
    conversationId?: string | null;
    response?: string;
    model?: string;
    totalTokens?: number;
  };

  return {
    conversationId: data.conversationId ?? options.conversationId ?? null,
    fullText: (data.response ?? '').trim(),
    model: data.model ?? options.model,
    totalTokens: data.totalTokens,
  };
}
