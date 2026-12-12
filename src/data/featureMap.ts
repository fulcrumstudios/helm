import type { PlanTierId } from '../types/dashboard';
import { PLAN_TIERS, isTierAtLeast } from './plans';

export interface FeaturePoolRoute {
  surface: string;
  poolId: string;
  poolName: string;
  howMetered: string;
  whereToCheckLive: string;
  liveCheckUrl: string;
  liveSyncMode: 'official_api' | 'agy_cli' | 'manual_ui';
  tierLimitSummary: (tierId: PlanTierId) => string;
}

export interface FeatureRoutingEntry {
  id: string;
  name: string;
  aliases: string[];
  category: 'Image & Video' | 'Models & Chat' | 'Coding & Agents' | 'Research & Workspace' | 'Storage & Billing';
  featured?: boolean;
  summary: string;
  routes: FeaturePoolRoute[];
}

export const FEATURE_ROUTING_CATALOG: FeatureRoutingEntry[] = [
  {
    id: 'nano-banana-3',
    name: 'Nano Banana 3',
    aliases: ['nano banana', 'image gen', 'image generation', 'layer edit', 'google pics', 'imagen', 'banana'],
    category: 'Image & Video',
    featured: true,
    summary:
      'Google’s flagship native image generation and precision layer-editing model. It draws from up to THREE separate pools depending on which Google surface you use.',
    routes: [
      {
        surface: 'Gemini App, Google Pics, Docs & Slides',
        poolId: 'gemini-app',
        poolName: 'Gemini App & Web',
        howMetered: 'Shared 5-hour rolling compute window + weekly cap (higher-res & multi-layer edits burn faster than text).',
        whereToCheckLive: 'gemini.google.com → bottom-left Settings (⚙️) → Usage limits',
        liveCheckUrl: 'https://gemini.google.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) => {
          const spec = PLAN_TIERS[tier];
          if (tier === 'free') return '1x baseline pool · batch up to 4 images';
          if (tier === 'ai_plus') return '2x compute pool · batch up to 4 images';
          return `${spec.geminiMultiplierLabel} · batch up to 10 images + Pics/Docs/Slides native`;
        },
      },
      {
        surface: 'Google Flow Creative Studio',
        poolId: 'google-flow',
        poolName: 'Google Flow Credits',
        howMetered: 'Dedicated monthly credit pool separate from Gemini App 5h limits (storyboards, SVG layers, studio passes).',
        whereToCheckLive: 'labs.google/fx/tools/flow → top-right credit balance',
        liveCheckUrl: 'https://labs.google/fx/tools/flow',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) => {
          const cr = PLAN_TIERS[tier].flowMonthlyCredits;
          return cr > 0 ? `${cr.toLocaleString()} monthly Flow credits (resets on billing day)` : 'Limited trial on Free';
        },
      },
      {
        surface: 'Google AI Studio / Gemini API',
        poolId: 'cloud-credits',
        poolName: 'Cloud / AI Studio Credits',
        howMetered: 'Billed per image/token against your 12-month stacking monthly Cloud credits + GCP project RPM/RPD quotas.',
        whereToCheckLive: 'Connect Google OAuth in PoolDeck for live Cloud Monitoring counts, or open aistudio.google.com',
        liveCheckUrl: 'https://aistudio.google.com/',
        liveSyncMode: 'official_api',
        tierLimitSummary: (tier) => {
          const usd = PLAN_TIERS[tier].cloudMonthlyCreditUsd;
          return usd > 0 ? `$${usd}/mo stacking Cloud credits (live API telemetry supported)` : 'Free API tier or pay-as-you-go billing';
        },
      },
    ],
  },
  {
    id: 'veo-video',
    name: 'Veo Video Generation',
    aliases: ['veo', 'veo 3', 'veo 4', 'video generation', 'filmmaking', 'cinematic video', '4k upscale'],
    category: 'Image & Video',
    featured: true,
    summary:
      'High-compute AI video generation. Heavy clips burn fast in Gemini App, so using Google Flow Credits or AI Studio API keeps your chat pool intact.',
    routes: [
      {
        surface: 'Google Flow (Filmmaking & 4K Upscale)',
        poolId: 'google-flow',
        poolName: 'Google Flow Credits',
        howMetered: 'Draws directly from monthly Flow credits (~20 cr Fast clip, ~100 cr HQ cinema clip, ~50 cr 4K upscale).',
        whereToCheckLive: 'labs.google/fx/tools/flow → credit balance counter',
        liveCheckUrl: 'https://labs.google/fx/tools/flow',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) => {
          const cr = PLAN_TIERS[tier].flowMonthlyCredits;
          return cr > 0 ? `${cr.toLocaleString()} credits/mo (~${Math.floor(cr / 100)} HQ or ${Math.floor(cr / 20)} Fast clips)` : 'Trial only on Free';
        },
      },
      {
        surface: 'Gemini App (In-Chat Video Clips)',
        poolId: 'gemini-app',
        poolName: 'Gemini App & Web',
        howMetered: 'High-cost draw from your 5-hour rolling compute window + daily video cap.',
        whereToCheckLive: 'gemini.google.com → Settings (⚙️) → Usage limits',
        liveCheckUrl: 'https://gemini.google.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) => `${PLAN_TIERS[tier].geminiMultiplierLabel} compute pool`,
      },
      {
        surface: 'NotebookLM Cinematic Video Overviews',
        poolId: 'notebooklm',
        poolName: 'NotebookLM',
        howMetered: 'Powered by Veo inside NotebookLM’s rolling 5h/weekly compute pool (Ultra only).',
        whereToCheckLive: 'notebooklm.google.com',
        liveCheckUrl: 'https://notebooklm.google.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) =>
          PLAN_TIERS[tier].notebookLmCinematicVideo ? 'Unlocked on Ultra' : 'Requires Google AI Ultra',
      },
      {
        surface: 'Vertex AI / Gemini API',
        poolId: 'cloud-credits',
        poolName: 'Cloud / AI Studio Credits',
        howMetered: 'Metered per second of generated video against your GCP billing / monthly developer credits.',
        whereToCheckLive: 'PoolDeck Live Cloud Monitoring sync or console.cloud.google.com/billing',
        liveCheckUrl: 'https://console.cloud.google.com/billing',
        liveSyncMode: 'official_api',
        tierLimitSummary: (tier) =>
          PLAN_TIERS[tier].cloudMonthlyCreditUsd > 0
            ? `$${PLAN_TIERS[tier].cloudMonthlyCreditUsd}/mo stacking credits`
            : 'Pay-as-you-go GCP billing',
      },
    ],
  },
  {
    id: 'gemini-4-models',
    name: 'Gemini 4 Carbon / Neon / Hydrogen',
    aliases: ['gemini 4', 'carbon', 'neon', 'hydrogen', 'frontier', '1m context', 'thinking', 'chat'],
    category: 'Models & Chat',
    featured: true,
    summary:
      'Gemini App and Google Antigravity have SEPARATE 5-hour/weekly compute pools — using Carbon in Antigravity does not drain your Gemini web chat pool!',
    routes: [
      {
        surface: 'Gemini Web, Mobile & Chrome',
        poolId: 'gemini-app',
        poolName: 'Gemini App & Web',
        howMetered: '5-hour rolling compute pool + weekly cap. Individual per Google account (not shared with family).',
        whereToCheckLive: 'gemini.google.com → Settings (⚙️) → Usage limits',
        liveCheckUrl: 'https://gemini.google.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) => `${PLAN_TIERS[tier].geminiMultiplierLabel} · ${PLAN_TIERS[tier].contextWindowLabel}`,
      },
      {
        surface: 'Antigravity Desktop, Mobile, IDE & agy CLI (Gemini Models)',
        poolId: 'antigravity',
        poolName: 'Antigravity · Gemini Models',
        howMetered: 'Independent 5-hour + weekly Gemini pool (separate from Claude/GPT models in Antigravity!). Shared across Google One Family.',
        whereToCheckLive: 'Run `agy usage --json` in terminal or Antigravity Settings → Usage',
        liveCheckUrl: 'https://antigravity.google/',
        liveSyncMode: 'agy_cli',
        tierLimitSummary: (tier) => PLAN_TIERS[tier].antigravityLabel,
      },
      {
        surface: 'Gemini API / AI Studio',
        poolId: 'cloud-credits',
        poolName: 'Cloud / AI Studio Credits',
        howMetered: 'Per-token API billing offset by your stacking monthly Cloud credits + live Cloud Monitoring telemetry.',
        whereToCheckLive: 'Connect Google OAuth in PoolDeck (Cloud Monitoring) or aistudio.google.com',
        liveCheckUrl: 'https://aistudio.google.com/',
        liveSyncMode: 'official_api',
        tierLimitSummary: (tier) =>
          PLAN_TIERS[tier].cloudMonthlyCreditUsd > 0
            ? `$${PLAN_TIERS[tier].cloudMonthlyCreditUsd}/mo stacking credits`
            : 'Free API tier / pay-as-you-go',
      },
    ],
  },
  {
    id: 'deep-research',
    name: 'Deep Research',
    aliases: ['research', 'reports', 'multi-step search', 'synthesis'],
    category: 'Research & Workspace',
    featured: true,
    summary:
      'Recursive multi-step research sweeps no longer have a rigid static daily counter — they draw heavily from your rolling 5-hour compute pool.',
    routes: [
      {
        surface: 'Gemini App Deep Research',
        poolId: 'gemini-app',
        poolName: 'Gemini App & Web',
        howMetered: 'High-weight draw against your 5-hour rolling compute window + weekly cap.',
        whereToCheckLive: 'gemini.google.com → Settings (⚙️) → Usage limits',
        liveCheckUrl: 'https://gemini.google.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) => `${PLAN_TIERS[tier].geminiMultiplierLabel} compute pool`,
      },
      {
        surface: 'NotebookLM Multi-Source Research',
        poolId: 'notebooklm',
        poolName: 'NotebookLM',
        howMetered: 'Draws from NotebookLM’s separate 5-hour/weekly compute budget.',
        whereToCheckLive: 'notebooklm.google.com',
        liveCheckUrl: 'https://notebooklm.google.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) => `Up to ${PLAN_TIERS[tier].notebookLmMaxSources} sources per notebook`,
      },
    ],
  },
  {
    id: 'antigravity-partner-claude',
    name: 'Claude / GPT Partner Models in Antigravity',
    aliases: ['claude', 'gpt', 'sonnet', 'opus', 'agy', 'antigravity', 'swarm', 'subagent', 'ide'],
    category: 'Coding & Agents',
    featured: true,
    summary:
      'Partner models (Claude Opus 5.5, Claude Sonnet 5.5, GPT) inside Antigravity have their OWN separate 5-hour + weekly pool independent from Antigravity Gemini Models!',
    routes: [
      {
        surface: 'Google Antigravity — Claude & GPT Pool',
        poolId: 'antigravity-partner',
        poolName: 'Antigravity · Claude & GPT',
        howMetered: 'Dedicated 5-hour rolling + weekly partner pool (separate from Antigravity Gemini Models). Syncs live via `agy usage --json`.',
        whereToCheckLive: 'Run `agy usage --json` or Antigravity Settings → Usage → Claude and GPT models',
        liveCheckUrl: 'https://antigravity.google/',
        liveSyncMode: 'agy_cli',
        tierLimitSummary: (tier) => PLAN_TIERS[tier].antigravityLabel,
      },
      {
        surface: 'Google Antigravity — Gemini Models Pool',
        poolId: 'antigravity',
        poolName: 'Antigravity · Gemini Models',
        howMetered: 'Separate 5-hour rolling + weekly pool for Gemini 4 Neon/Carbon/Hydrogen & Orchestrator.',
        whereToCheckLive: 'Run `agy usage --json` or Antigravity Settings → Usage → Gemini Models',
        liveCheckUrl: 'https://antigravity.google/',
        liveSyncMode: 'agy_cli',
        tierLimitSummary: (tier) => PLAN_TIERS[tier].antigravityLabel,
      },
      {
        surface: 'Overflow when 5h/weekly cap is hit',
        poolId: 'topup-credits',
        poolName: 'Top-Up AI Credits',
        howMetered: 'Optional pay-as-you-go AI credits keep agent sessions running uninterrupted past your base cap.',
        whereToCheckLive: 'one.google.com → AI Credits',
        liveCheckUrl: 'https://one.google.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) =>
          isTierAtLeast(tier, 'ai_pro') ? 'Optional overflow enabled on Pro/Ultra' : 'Requires Pro or Ultra',
      },
    ],
  },
  {
    id: 'jules-agent',
    name: 'Jules Autonomous Coding Agent',
    aliases: ['jules', 'github agent', 'async coding', 'pr agent'],
    category: 'Coding & Agents',
    summary: 'Async GitHub coding agent with its own rolling 24-hour task pool and concurrent execution slots.',
    routes: [
      {
        surface: 'jules.google',
        poolId: 'jules',
        poolName: 'Jules Coding Agent',
        howMetered: 'Separate rolling 24-hour task cap + simultaneous active slot cap (does not drain Antigravity or Gemini App).',
        whereToCheckLive: 'jules.google',
        liveCheckUrl: 'https://jules.google/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) =>
          `${PLAN_TIERS[tier].julesDailyTasks} tasks/24h · ${PLAN_TIERS[tier].julesConcurrentTasks} concurrent slots`,
      },
    ],
  },
  {
    id: 'audio-overviews',
    name: 'NotebookLM Audio & Video Overviews',
    aliases: ['notebooklm', 'audio overview', 'podcast', 'video overview', 'sources'],
    category: 'Research & Workspace',
    featured: true,
    summary: 'Source-grounded notebooks with their own rolling 5h/weekly compute allowance and notebook/source caps.',
    routes: [
      {
        surface: 'notebooklm.google.com',
        poolId: 'notebooklm',
        poolName: 'NotebookLM',
        howMetered: 'Rolling 5-hour/weekly compute budget + notebook count (up to 500) and source-per-notebook caps.',
        whereToCheckLive: 'notebooklm.google.com',
        liveCheckUrl: 'https://notebooklm.google.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) =>
          `~${PLAN_TIERS[tier].notebookLmAudioDailyApprox} Audio/day · ${PLAN_TIERS[tier].notebookLmMaxSources} sources/NB${PLAN_TIERS[tier].notebookLmCinematicVideo ? ' · Cinematic Video' : ''}`,
      },
    ],
  },
  {
    id: 'project-genie',
    name: 'Project Genie (Genie 4 Worlds)',
    aliases: ['genie', 'genie 4', 'world model', '3d world', 'project genie'],
    category: 'Image & Video',
    featured: true,
    summary: 'Real-time interactive 3D world simulation via Google Labs (immediate access on Ultra) and live API.',
    routes: [
      {
        surface: 'Google Labs (labs.google/fx/projectgenie)',
        poolId: 'labs-frontier',
        poolName: 'Labs, Frontier & Workspace AI',
        howMetered: 'Tier-gated entitlement: instant access on Google AI Ultra; waitlist on AI Pro.',
        whereToCheckLive: 'labs.google/fx/projectgenie',
        liveCheckUrl: 'https://labs.google/fx/projectgenie',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) =>
          PLAN_TIERS[tier].projectGenie ? 'Immediate Genie 4 access on Ultra' : 'Waitlist on Pro / Ultra required',
      },
      {
        surface: 'Gemini Live Interactions API (models/genie-4)',
        poolId: 'cloud-credits',
        poolName: 'Cloud / AI Studio Credits',
        howMetered: 'Programmatic API sessions draw from your GCP project billing / stacking monthly Cloud credits.',
        whereToCheckLive: 'PoolDeck Live Cloud Monitoring sync or aistudio.google.com',
        liveCheckUrl: 'https://aistudio.google.com/',
        liveSyncMode: 'official_api',
        tierLimitSummary: (tier) =>
          PLAN_TIERS[tier].cloudMonthlyCreditUsd > 0
            ? `$${PLAN_TIERS[tier].cloudMonthlyCreditUsd}/mo stacking credits`
            : 'GCP billing required',
      },
    ],
  },
  {
    id: 'project-mariner',
    name: 'Project Mariner (Browser Agent)',
    aliases: ['mariner', 'browser agent', 'autonomous web'],
    category: 'Coding & Agents',
    summary: 'Autonomous browser-navigating web agent unlocked on Ultra tiers.',
    routes: [
      {
        surface: 'Google Labs / Chrome Mariner',
        poolId: 'labs-frontier',
        poolName: 'Labs, Frontier & Workspace AI',
        howMetered: 'Ultra entitlement backed by your rolling 5-hour compute budget and active safety loops.',
        whereToCheckLive: 'labs.google & gemini.google.com → Settings → Usage limits',
        liveCheckUrl: 'https://labs.google/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) =>
          PLAN_TIERS[tier].projectMariner ? 'Unlocked on Google AI Ultra' : 'Requires Google AI Ultra',
      },
    ],
  },
  {
    id: 'whisk-studio',
    name: 'Whisk (Visual Remixing)',
    aliases: ['whisk', 'remix', 'style transfer'],
    category: 'Image & Video',
    summary: 'Visual concept remixing studio drawing from your monthly Flow / creative credits.',
    routes: [
      {
        surface: 'Google Labs / Flow Ecosystem',
        poolId: 'google-flow',
        poolName: 'Google Flow Credits',
        howMetered: 'Consumes lightweight creative credits (~10 cr per batch) from your monthly Flow pool.',
        whereToCheckLive: 'labs.google/fx/tools/flow',
        liveCheckUrl: 'https://labs.google/fx/tools/flow',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) =>
          PLAN_TIERS[tier].flowMonthlyCredits > 0
            ? `${PLAN_TIERS[tier].flowMonthlyCredits.toLocaleString()} monthly Flow credits`
            : 'Trial only on Free',
      },
    ],
  },
  {
    id: 'workspace-ai',
    name: 'Gemini in Gmail, Docs, Sheets, Slides & Vids',
    aliases: ['workspace', 'gmail', 'docs', 'sheets', 'slides', 'vids', 'meet'],
    category: 'Research & Workspace',
    summary: 'Built-in Gemini side panel across personal Google Workspace apps (included with Pro & Ultra).',
    routes: [
      {
        surface: 'Gmail, Docs, Sheets, Slides, Drive & Vids',
        poolId: 'labs-frontier',
        poolName: 'Labs, Frontier & Workspace AI',
        howMetered: 'Included entitlement on Pro & Ultra; Nano Banana 3 image gens inside Docs/Slides draw from Gemini compute.',
        whereToCheckLive: 'workspace.google.com',
        liveCheckUrl: 'https://workspace.google.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) =>
          PLAN_TIERS[tier].workspaceAi ? 'Included on Pro & Ultra' : 'Requires Google AI Pro or Ultra',
      },
    ],
  },
  {
    id: 'gemini-cli',
    name: 'Gemini CLI & Code Assist',
    aliases: ['cli', 'code assist', 'terminal', 'rpd'],
    category: 'Coding & Agents',
    summary: 'Daily request-capped terminal/IDE assistant for Code Assist or API-key auth paths.',
    routes: [
      {
        surface: 'Gemini CLI / Code Assist',
        poolId: 'gemini-cli',
        poolName: 'Gemini CLI & Code Assist',
        howMetered: 'Daily UTC request cap based on auth pathway (note: personal subscribers often use Antigravity agy CLI instead).',
        whereToCheckLive: 'geminicli.com',
        liveCheckUrl: 'https://geminicli.com/',
        liveSyncMode: 'manual_ui',
        tierLimitSummary: (tier) => `${PLAN_TIERS[tier].geminiCliDailyRequests.toLocaleString()} requests/day`,
      },
    ],
  },
  {
    id: 'drive-photos-storage',
    name: 'Drive, Photos & Gmail Storage',
    aliases: ['storage', 'drive', 'photos', 'gmail', 'google one', 'tb', 'gb'],
    category: 'Storage & Billing',
    summary: 'Unified Google One cloud storage shared across up to 5 family members — supports real-time official Google OAuth sync!',
    routes: [
      {
        surface: 'Google One Storage (Live API Supported)',
        poolId: 'google-one-storage',
        poolName: 'Google One Cloud Storage',
        howMetered: 'Persistent GB/TB quota across Drive, Photos, and Gmail.',
        whereToCheckLive: 'Connect Google OAuth in PoolDeck for live sync, or open one.google.com/storage',
        liveCheckUrl: 'https://one.google.com/storage',
        liveSyncMode: 'official_api',
        tierLimitSummary: (tier) => {
          const gb = PLAN_TIERS[tier].storageGb;
          return gb >= 1024 ? `${Math.round(gb / 1024)} TB shared family storage` : `${gb} GB storage`;
        },
      },
    ],
  },
];

export function searchFeatures(query: string): FeatureRoutingEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return FEATURE_ROUTING_CATALOG;
  const scored: Array<{ entry: FeatureRoutingEntry; score: number }> = [];
  for (const entry of FEATURE_ROUTING_CATALOG) {
    let score = 0;
    if (entry.name.toLowerCase().includes(q)) score = Math.max(score, 4);
    if (entry.aliases.some((a) => a.toLowerCase() === q)) score = Math.max(score, 5);
    else if (entry.aliases.some((a) => a.toLowerCase().includes(q))) score = Math.max(score, 3);
    if (entry.summary.toLowerCase().includes(q)) score = Math.max(score, 2);
    if (
      entry.routes.some(
        (r) =>
          r.surface.toLowerCase().includes(q) ||
          r.poolName.toLowerCase().includes(q) ||
          r.howMetered.toLowerCase().includes(q)
      )
    ) {
      score = Math.max(score, 1);
    }
    if (score > 0) scored.push({ entry, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.entry);
}
