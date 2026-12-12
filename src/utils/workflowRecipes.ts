import { BUILTIN_SPECS_FEED } from '../data/planNotices';
import type { DashboardState, GitHubRepoSummary, PoolState } from '../types/dashboard';
import { computeCreditSummary } from './creditLedger';
import { analyzePoolBalance } from './loadBalancer';
import { getPoolSunsetNotice } from './planRadar';

export type WorkflowRecipeId =
  | 'recipe-launch-video'
  | 'recipe-feature-ship'
  | 'recipe-game-assets'
  | 'recipe-research-hub'
  | 'recipe-emergency-failover';

interface RecipePoolOption {
  poolId: string;
  toolLabel: string;
  openUrl: string;
  promptTemplate: string;
  quickLogDelta?: number;
  quickLogLabel?: string;
}

interface RecipeStepTemplate {
  id: string;
  stepNumber: number;
  phase: string;
  whyHere: string;
  primary: RecipePoolOption;
  fallbacks: RecipePoolOption[];
}

export interface WorkflowRecipeTemplate {
  id: WorkflowRecipeId;
  title: string;
  shortTitle: string;
  tagline: string;
  idealFor: string;
  steps: RecipeStepTemplate[];
}

export interface ResolvedRecipeStep {
  id: string;
  stepNumber: number;
  phase: string;
  whyHere: string;
  poolId: string;
  poolName: string;
  toolLabel: string;
  openUrl: string;
  remainingPct: number;
  pressure: 'hot' | 'healthy' | 'cold' | 'inactive';
  liveStatusText: string;
  promptText: string;
  quickLogDelta?: number;
  quickLogLabel?: string;
  reroutedFrom: {
    poolId: string;
    poolName: string;
    reason: string;
  } | null;
}

export interface ResolvedWorkflowRecipe {
  id: WorkflowRecipeId;
  title: string;
  shortTitle: string;
  tagline: string;
  idealFor: string;
  targetProjectName: string;
  reroutedCount: number;
  steps: ResolvedRecipeStep[];
}

export const WORKFLOW_RECIPE_TEMPLATES: WorkflowRecipeTemplate[] = [
  {
    id: 'recipe-launch-video',
    title: 'Ship a 60s Product Launch Video ($0 Extra Spend)',
    shortTitle: '60s Launch Video',
    tagline:
      'Dogfood your open creative, voice, music, and editing pools in sequence — auto-rerouting around empty API credits.',
    idealFor: 'Product launches, GitHub README demos, X/YouTube explainers',
    steps: [
      {
        id: 'vid-1-script',
        stepNumber: 1,
        phase: 'Script & 6-Beat Shot List',
        whyHere: 'Drafts crisp voiceover timing and visual beats without touching IDE quota.',
        primary: {
          poolId: 'gemini-app',
          toolLabel: 'Gemini App (1M Context)',
          openUrl: 'https://gemini.google.com/app',
          promptTemplate:
            'Write a tight 65-second explainer script (155 words max) for {{projectName}} ({{projectSummary}}). Break it into 6 timed visual beats with concrete on-screen UI captions and one clear takeaway per beat.',
          quickLogDelta: 4,
          quickLogLabel: 'Drafted launch video script',
        },
        fallbacks: [
          {
            poolId: 'antigravity-partner',
            toolLabel: 'Antigravity · Claude Sonnet 5.5',
            openUrl: 'https://antigravity.google/',
            promptTemplate:
              'Draft a concise 65-second explainer video script (6 beats, <=155 words) for {{projectName}} ({{projectSummary}}) with exact visual shot notes.',
          },
          {
            poolId: 'antigravity',
            toolLabel: 'Antigravity · Gemini 4 Hydrogen',
            openUrl: 'https://antigravity.google/',
            promptTemplate:
              'Draft a 65-second launch explainer script and 6-beat storyboard for {{projectName}} ({{projectSummary}}).',
          },
        ],
      },
      {
        id: 'vid-2-broll',
        stepNumber: 2,
        phase: 'Cinematic 1080p B-Roll Clips',
        whyHere: 'Uses monthly Flow credits that expire on billing day — zero 5-hour chat burn.',
        primary: {
          poolId: 'google-flow',
          toolLabel: 'Google Flow · Veo 3.1 (1080p)',
          openUrl: 'https://labs.google/fx/tools/flow',
          promptTemplate:
            'Cinematic dark-studio product showcase clip for {{projectName}}: sleek floating UI dashboard glowing with cobalt blue and emerald accents, gentle macro camera dolly, shallow depth of field, clean studio lighting, no garbled text. (Budget: {{liveBudget}})',
          quickLogDelta: 20,
          quickLogLabel: 'Generated Flow Veo launch clip',
        },
        fallbacks: [
          {
            poolId: 'notebooklm',
            toolLabel: 'NotebookLM Cinematic Video Overview',
            openUrl: 'https://notebooklm.google.com/',
            promptTemplate:
              'Upload the README and feature notes for {{projectName}} and generate a concise Cinematic Video Overview focused on the top 3 user benefits.',
            quickLogDelta: 1,
            quickLogLabel: 'Generated NotebookLM video overview',
          },
          {
            poolId: 'gemini-app',
            toolLabel: 'Gemini App In-Chat Veo',
            openUrl: 'https://gemini.google.com/app',
            promptTemplate:
              'Generate an 8-second sleek dark-mode hero animation clip showcasing {{projectName}} ({{projectSummary}}).',
          },
        ],
      },
      {
        id: 'vid-3-audio',
        stepNumber: 3,
        phase: 'Studio Voiceover & Background Track',
        whyHere:
          'Runs scripted TTS/music via Cloud credits when funded, or auto-swaps to $0 AI Studio Web Speech + Gemini App Lyria.',
        primary: {
          poolId: 'cloud-credits',
          toolLabel: 'Gemini 3.8 TTS + Lyria API',
          openUrl: 'https://aistudio.google.com/',
          promptTemplate:
            'Generate studio voiceover narration (voice: Puck, energetic clear pace) for the {{projectName}} script plus a subtle 94 BPM modern tech instrumental stem via API. (Vault: {{liveBudget}})',
          quickLogDelta: 2,
          quickLogLabel: 'Synthesized TTS + music via API',
        },
        fallbacks: [
          {
            poolId: 'gemini-app',
            toolLabel: 'AI Studio Web Speech + Gemini App Lyria ($0)',
            openUrl: 'https://aistudio.google.com/generate-speech',
            promptTemplate:
              '1) Open AI Studio Web Speech (aistudio.google.com/generate-speech) with voice "Puck" to render the {{projectName}} voiceover at $0 API cost. 2) In Gemini App, prompt Lyria: "94 BPM upbeat minimal tech-product instrumental underscore, clean modern synth pulse, no vocals, 75 seconds."',
            quickLogDelta: 5,
            quickLogLabel: 'Generated Web Speech + Lyria track ($0)',
          },
          {
            poolId: 'notebooklm',
            toolLabel: 'NotebookLM Audio Overview',
            openUrl: 'https://notebooklm.google.com/',
            promptTemplate:
              'Generate a focused 2-minute Audio Overview introducing {{projectName}} ({{projectSummary}}).',
          },
        ],
      },
      {
        id: 'vid-4-assemble',
        stepNumber: 4,
        phase: 'Assembly, -14 LUFS Mix & 1080p Render',
        whyHere: 'Saves interactive Antigravity budget strictly for code-driven video assembly & QA.',
        primary: {
          poolId: 'antigravity',
          toolLabel: 'Antigravity (Remotion + FFmpeg)',
          openUrl: 'https://antigravity.google/',
          promptTemplate:
            'Assemble the {{projectName}} explainer video in Remotion/FFmpeg: sync the voiceover beats with our recorded UI captures and Flow B-roll, duck the music track to -22 dB under narration, normalize final audio to -14 LUFS, and export 1080p MP4 with +faststart.',
          quickLogDelta: 10,
          quickLogLabel: 'Assembled & rendered launch video',
        },
        fallbacks: [
          {
            poolId: 'antigravity-partner',
            toolLabel: 'Antigravity · Claude Sonnet 5.5',
            openUrl: 'https://antigravity.google/',
            promptTemplate:
              'Assemble and export the final 1080p MP4 explainer for {{projectName}} using FFmpeg/Remotion with -14 LUFS loudness normalization.',
          },
          {
            poolId: 'gemini-cli',
            toolLabel: 'Gemini CLI (FFmpeg pipeline)',
            openUrl: 'https://github.com/google-gemini/gemini-cli',
            promptTemplate:
              'Generate an FFmpeg filtergraph script combining voiceover, ducked music, and 1080p clips for {{projectName}}.',
          },
        ],
      },
    ],
  },
  {
    id: 'recipe-feature-ship',
    title: 'Ship a Feature / Large Refactor (Zero 5h Walls)',
    shortTitle: 'Feature Ship',
    tagline:
      'Split planning, implementation, independent code review, and async test PRs across 4 completely separate pools.',
    idealFor: 'Major features, architecture refactors, multi-file migrations',
    steps: [
      {
        id: 'feat-1-spec',
        stepNumber: 1,
        phase: 'Architecture Spec & Edge Cases',
        whyHere: 'Uses Gemini App 1M context for design exploration before spending Antigravity quota.',
        primary: {
          poolId: 'gemini-app',
          toolLabel: 'Gemini App · 1M Context',
          openUrl: 'https://gemini.google.com/app',
          promptTemplate:
            'Design a clean implementation spec for {{projectName}} ({{projectSummary}}). List exact module boundaries, data contracts, failure edge cases, and a crisp verification checklist.',
          quickLogDelta: 5,
          quickLogLabel: 'Architecture spec in Gemini App',
        },
        fallbacks: [
          {
            poolId: 'notebooklm',
            toolLabel: 'NotebookLM Grounded Docs',
            openUrl: 'https://notebooklm.google.com/',
            promptTemplate:
              'Synthesize architectural requirements and risks for {{projectName}} from uploaded project docs.',
          },
        ],
      },
      {
        id: 'feat-2-build',
        stepNumber: 2,
        phase: 'Multi-File Build & Live Browser QA',
        whyHere: 'Focuses Antigravity Gemini quota on actual multi-file edits and visual verification.',
        primary: {
          poolId: 'antigravity',
          toolLabel: 'Antigravity · Gemini 4 Neon / Hydrogen',
          openUrl: 'https://antigravity.google/',
          promptTemplate:
            'Implement the approved feature spec in {{projectName}} ({{projectLanguage}}). Keep modules decoupled, run typecheck + unit tests, and visually verify desktop and mobile layouts.',
          quickLogDelta: 15,
          quickLogLabel: 'Built feature in Antigravity',
        },
        fallbacks: [
          {
            poolId: 'antigravity-partner',
            toolLabel: 'Antigravity · Claude Sonnet 5.5',
            openUrl: 'https://antigravity.google/',
            promptTemplate:
              'Implement the feature in {{projectName}} ({{projectLanguage}}) and verify typecheck + tests using our separate partner-model pool.',
          },
          {
            poolId: 'gemini-cli',
            toolLabel: 'Gemini CLI & Code Assist',
            openUrl: 'https://github.com/google-gemini/gemini-cli',
            promptTemplate:
              'Scaffold and implement the targeted module updates in {{projectName}} from the terminal.',
          },
        ],
      },
      {
        id: 'feat-3-audit',
        stepNumber: 3,
        phase: 'Independent Security & Diff Review',
        whyHere: 'Runs a second-opinion review on your separate Claude/GPT partner pool.',
        primary: {
          poolId: 'antigravity-partner',
          toolLabel: 'Antigravity · Claude Opus / Sonnet 5.5',
          openUrl: 'https://antigravity.google/',
          promptTemplate:
            'Review the latest git diff in {{projectName}} for race conditions, security leaks, missing edge cases, and unnecessary complexity. Return only concrete actionable findings with file/line refs.',
          quickLogDelta: 8,
          quickLogLabel: 'Partner diff review in Antigravity',
        },
        fallbacks: [
          {
            poolId: 'gemini-cli',
            toolLabel: 'Gemini CLI Diff Audit',
            openUrl: 'https://github.com/google-gemini/gemini-cli',
            promptTemplate:
              'Audit `git diff` in {{projectName}} for logic bugs, regressions, and security issues.',
          },
          {
            poolId: 'gemini-app',
            toolLabel: 'Gemini App Code Review',
            openUrl: 'https://gemini.google.com/app',
            promptTemplate:
              'Audit this diff from {{projectName}} for edge cases and clean architecture.',
          },
        ],
      },
      {
        id: 'feat-4-tests',
        stepNumber: 4,
        phase: 'Async Unit Tests & Cleanup PRs',
        whyHere: 'Queues parallel GitHub PRs on Jules separate 24-hour quota (0% Antigravity spent!).',
        primary: {
          poolId: 'jules',
          toolLabel: 'Jules Autonomous GitHub Agent',
          openUrl: 'https://jules.google.com/',
          promptTemplate:
            'In {{projectName}}, write comprehensive unit and edge-case tests covering the newly added modules, ensure CI passes green, and open a clean PR with a concise summary. (Pool: {{liveBudget}})',
          quickLogDelta: 1,
          quickLogLabel: 'Queued Jules test PR',
        },
        fallbacks: [
          {
            poolId: 'gemini-cli',
            toolLabel: 'Gemini CLI Test Generator',
            openUrl: 'https://github.com/google-gemini/gemini-cli',
            promptTemplate:
              'Generate Vitest/unit tests for the newly added utilities in {{projectName}}.',
          },
        ],
      },
    ],
  },
  {
    id: 'recipe-game-assets',
    title: 'Game Art, UI Icons & Soundtrack Pack',
    shortTitle: 'Art & Audio Pack',
    tagline:
      'Channel visual asset generation into expiring monthly Flow credits and audio stems into Lyria.',
    idealFor: 'Indie games, app icon sets, landing-page visuals, marketing packs',
    steps: [
      {
        id: 'art-1-bible',
        stepNumber: 1,
        phase: 'Style Bible & Palette Lock',
        whyHere: 'Defines reusable prompt tokens upfront so Flow credits never get wasted on drift.',
        primary: {
          poolId: 'gemini-app',
          toolLabel: 'Gemini App',
          openUrl: 'https://gemini.google.com/app',
          promptTemplate:
            'Create a concise visual style bible for {{projectName}} ({{projectSummary}}): exact color hex codes, lighting angle, icon silhouette rules, and 5 consistent Nano Banana 3 prompt templates.',
          quickLogDelta: 4,
          quickLogLabel: 'Created visual style bible',
        },
        fallbacks: [
          {
            poolId: 'antigravity',
            toolLabel: 'Antigravity',
            openUrl: 'https://antigravity.google/',
            promptTemplate:
              'Draft a reusable art direction and icon prompt spec for {{projectName}}.',
          },
        ],
      },
      {
        id: 'art-2-flow',
        stepNumber: 2,
        phase: 'Batch Icons, Sprites & Key Art',
        whyHere: 'Burns your dedicated monthly Flow pool before billing-day refresh.',
        primary: {
          poolId: 'google-flow',
          toolLabel: 'Google Flow · Nano Banana 3 & Whisk',
          openUrl: 'https://labs.google/fx/tools/flow',
          promptTemplate:
            'Using our style bible for {{projectName}}, generate crisp cohesive icon plates and key-art variants on clean dark backgrounds using Whisk style-locking. (Budget: {{liveBudget}})',
          quickLogDelta: 100,
          quickLogLabel: 'Generated Flow icon/art pack',
        },
        fallbacks: [
          {
            poolId: 'cloud-credits',
            toolLabel: 'Gemini Image API (12-mo Credits)',
            openUrl: 'https://aistudio.google.com/',
            promptTemplate:
              'Run a batch image generation script for {{projectName}} icons using stacking Cloud credits ({{liveBudget}}).',
          },
          {
            poolId: 'gemini-app',
            toolLabel: 'Gemini App · Nano Banana 3',
            openUrl: 'https://gemini.google.com/app',
            promptTemplate:
              'Generate 4 cohesive UI icon concepts for {{projectName}} matching our dark-glass palette.',
          },
        ],
      },
      {
        id: 'art-3-audio',
        stepNumber: 3,
        phase: 'Soundtrack Loop & UI Audio',
        whyHere: 'Produces royalty-free loopable tracks directly in Gemini App Lyria at $0 extra API cost.',
        primary: {
          poolId: 'gemini-app',
          toolLabel: 'Gemini App · Lyria Music',
          openUrl: 'https://gemini.google.com/app',
          promptTemplate:
            'Create a seamless, atmospheric instrumental music stem tailored for {{projectName}} ({{projectSummary}}) — balanced dynamics, no vocals, ready for background playback.',
          quickLogDelta: 5,
          quickLogLabel: 'Generated Lyria soundtrack stem',
        },
        fallbacks: [
          {
            poolId: 'cloud-credits',
            toolLabel: 'Cloud Audio / Lyria API',
            openUrl: 'https://aistudio.google.com/',
            promptTemplate:
              'Generate loopable soundtrack stems for {{projectName}} via API credits ({{liveBudget}}).',
          },
        ],
      },
      {
        id: 'art-4-wire',
        stepNumber: 4,
        phase: 'Optimize, Pack & Wire Assets',
        whyHere: 'Automates WebP/SVG resizing and asset manifest wiring inside your repo.',
        primary: {
          poolId: 'antigravity',
          toolLabel: 'Antigravity',
          openUrl: 'https://antigravity.google/',
          promptTemplate:
            'Optimize the generated assets for {{projectName}} (convert large PNGs to WebP, verify crisp retina sizing, and wire clean imports into the app).',
          quickLogDelta: 8,
          quickLogLabel: 'Optimized & wired asset pack',
        },
        fallbacks: [
          {
            poolId: 'gemini-cli',
            toolLabel: 'Gemini CLI',
            openUrl: 'https://github.com/google-gemini/gemini-cli',
            promptTemplate:
              'Write a Node/sharp script to resize and optimize assets in {{projectName}}.',
          },
        ],
      },
    ],
  },
  {
    id: 'recipe-research-hub',
    title: 'Deep Research → Executive Brief & Podcast',
    shortTitle: 'Research Hub',
    tagline:
      'Combine Gemini Deep Research, NotebookLM grounded synthesis, and Flow slide visuals.',
    idealFor: 'Competitor teardowns, architecture RFCs, learning new SDKs',
    steps: [
      {
        id: 'res-1-deep',
        stepNumber: 1,
        phase: 'Recursive Web Discovery',
        whyHere: 'Runs multi-source Deep Research cleanly on Gemini App.',
        primary: {
          poolId: 'gemini-app',
          toolLabel: 'Gemini App · Deep Research',
          openUrl: 'https://gemini.google.com/app',
          promptTemplate:
            'Run Deep Research comparing the top architectural patterns, competitors, and user pain points relevant to {{projectName}} ({{projectSummary}}). Export a cited source report.',
          quickLogDelta: 10,
          quickLogLabel: 'Ran Deep Research report',
        },
        fallbacks: [
          {
            poolId: 'antigravity',
            toolLabel: 'Antigravity Research Subagent',
            openUrl: 'https://antigravity.google/',
            promptTemplate:
              'Research current best practices and trade-offs for {{projectName}} and produce a cited markdown summary.',
          },
        ],
      },
      {
        id: 'res-2-nlm',
        stepNumber: 2,
        phase: 'Grounded Synthesis & Audio Podcast',
        whyHere: 'Uses NotebookLM separate compute pool for citation-locked Q&A and Audio Overviews.',
        primary: {
          poolId: 'notebooklm',
          toolLabel: 'NotebookLM Audio / Video Overview',
          openUrl: 'https://notebooklm.google.com/',
          promptTemplate:
            'Add the Deep Research report + {{projectName}} docs as NotebookLM sources, then generate a custom Audio Overview highlighting concrete decisions we should make this week.',
          quickLogDelta: 1,
          quickLogLabel: 'Generated NotebookLM Audio Overview',
        },
        fallbacks: [
          {
            poolId: 'gemini-app',
            toolLabel: 'Gemini App Executive Summary',
            openUrl: 'https://gemini.google.com/app',
            promptTemplate:
              'Distill our research findings for {{projectName}} into a 1-page executive decision brief.',
          },
        ],
      },
      {
        id: 'res-3-visuals',
        stepNumber: 3,
        phase: 'Slide Visuals & Hero Graphics',
        whyHere: 'Generates crisp presentation visuals from monthly Flow credits.',
        primary: {
          poolId: 'google-flow',
          toolLabel: 'Google Flow Studio',
          openUrl: 'https://labs.google/fx/tools/flow',
          promptTemplate:
            'Create clean editorial architecture illustrations for our {{projectName}} research deck. (Budget: {{liveBudget}})',
          quickLogDelta: 40,
          quickLogLabel: 'Created deck visuals in Flow',
        },
        fallbacks: [
          {
            poolId: 'gemini-app',
            toolLabel: 'Gemini App Nano Banana 3',
            openUrl: 'https://gemini.google.com/app',
            promptTemplate:
              'Generate 2 clean diagram visuals illustrating the architecture of {{projectName}}.',
          },
        ],
      },
      {
        id: 'res-4-docs',
        stepNumber: 4,
        phase: 'Commit Actionable Docs to Repo',
        whyHere: 'Uses daily UTC Gemini CLI requests to turn research into tracked repo markdown.',
        primary: {
          poolId: 'gemini-cli',
          toolLabel: 'Gemini CLI',
          openUrl: 'https://github.com/google-gemini/gemini-cli',
          promptTemplate:
            'Format our research takeaways into `docs/ARCHITECTURE_DECISIONS.md` inside {{projectName}} with crisp action items.',
          quickLogDelta: 5,
          quickLogLabel: 'Committed docs via Gemini CLI',
        },
        fallbacks: [
          {
            poolId: 'antigravity',
            toolLabel: 'Antigravity',
            openUrl: 'https://antigravity.google/',
            promptTemplate:
              'Add our concise architecture decision record into {{projectName}}.',
          },
        ],
      },
    ],
  },
  {
    id: 'recipe-emergency-failover',
    title: 'Emergency 5-Hour Cap Survival Mode',
    shortTitle: '5h Cap Failover',
    tagline:
      'Hit a 5-hour throttle mid-sprint? Immediately reroute work across your open independent pools.',
    idealFor: 'Staying unblocked during intense coding or launch deadlines',
    steps: [
      {
        id: 'fail-1-partner',
        stepNumber: 1,
        phase: 'Instant Coding Detour',
        whyHere: 'Switches straight to your separate Claude & GPT partner pool while Gemini resets.',
        primary: {
          poolId: 'antigravity-partner',
          toolLabel: 'Antigravity · Claude Sonnet / Opus 5.5',
          openUrl: 'https://antigravity.google/',
          promptTemplate:
            'Continue our active sprint on {{projectName}} ({{projectLanguage}}) using the separate partner-model quota. Focus only on the highest-priority blocker right now.',
          quickLogDelta: 10,
          quickLogLabel: 'Continued sprint on partner pool',
        },
        fallbacks: [
          {
            poolId: 'gemini-cli',
            toolLabel: 'Gemini CLI (Daily UTC Pool)',
            openUrl: 'https://github.com/google-gemini/gemini-cli',
            promptTemplate:
              'Handle focused terminal edits, build fixes, and git checks in {{projectName}} via Gemini CLI.',
          },
        ],
      },
      {
        id: 'fail-2-jules',
        stepNumber: 2,
        phase: 'Offload Tests & Cleanup Async',
        whyHere: 'Jules runs autonomously in GitHub on a completely separate 24-hour allowance.',
        primary: {
          poolId: 'jules',
          toolLabel: 'Jules GitHub Agent',
          openUrl: 'https://jules.google.com/',
          promptTemplate:
            'Take over writing unit tests, lint cleanup, and doc polish on {{projectName}} while our interactive 5-hour window cools down. (Pool: {{liveBudget}})',
          quickLogDelta: 1,
          quickLogLabel: 'Offloaded cleanup PR to Jules',
        },
        fallbacks: [
          {
            poolId: 'gemini-cli',
            toolLabel: 'Gemini CLI',
            openUrl: 'https://github.com/google-gemini/gemini-cli',
            promptTemplate:
              'Run test fixes and lint cleanups in {{projectName}} from the terminal.',
          },
        ],
      },
      {
        id: 'fail-3-nlm',
        stepNumber: 3,
        phase: 'Docs & Next-Sprint Planning',
        whyHere: 'Uses NotebookLM separate pool to organize specs so you hit the ground running at reset.',
        primary: {
          poolId: 'notebooklm',
          toolLabel: 'NotebookLM',
          openUrl: 'https://notebooklm.google.com/',
          promptTemplate:
            'Review uploaded {{projectName}} specs and list the exact 3 follow-up tasks to tackle once our 5-hour window refills.',
          quickLogDelta: 1,
          quickLogLabel: 'Planned next sprint in NotebookLM',
        },
        fallbacks: [
          {
            poolId: 'gemini-app',
            toolLabel: 'Gemini App',
            openUrl: 'https://gemini.google.com/app',
            promptTemplate:
              'Outline the next 3 implementation milestones for {{projectName}}.',
          },
        ],
      },
      {
        id: 'fail-4-flow',
        stepNumber: 4,
        phase: 'Knock Out Visual Assets',
        whyHere: 'Zero overlap with coding quotas — great time to ship icons, banners, or demo clips.',
        primary: {
          poolId: 'google-flow',
          toolLabel: 'Google Flow Studio',
          openUrl: 'https://labs.google/fx/tools/flow',
          promptTemplate:
            'Generate social preview banners and UI illustrations for {{projectName}} while coding quotas reset. (Budget: {{liveBudget}})',
          quickLogDelta: 40,
          quickLogLabel: 'Created visual assets during cooldown',
        },
        fallbacks: [
          {
            poolId: 'cloud-credits',
            toolLabel: 'AI Studio / Cloud API Credits',
            openUrl: 'https://aistudio.google.com/',
            promptTemplate:
              'Run non-interactive evaluation or asset generation scripts for {{projectName}} via stacking Cloud credits ({{liveBudget}}).',
          },
        ],
      },
    ],
  },
];

function evaluateOptionHealth(
  pool: PoolState | undefined,
  state: DashboardState,
  now: Date
): {
  usable: boolean;
  isHot: boolean;
  remainingPct: number;
  pressure: 'hot' | 'healthy' | 'cold' | 'inactive';
  summaryText: string;
} {
  if (!pool || !pool.visible) {
    return {
      usable: false,
      isHot: true,
      remainingPct: 0,
      pressure: 'inactive',
      summaryText: 'Not included on current tier',
    };
  }

  const sunset = getPoolSunsetNotice(pool.id, BUILTIN_SPECS_FEED.notices, now);
  if (sunset?.isPastEffective) {
    return {
      usable: false,
      isHot: true,
      remainingPct: 0,
      pressure: 'inactive',
      summaryText: `Wound down (${sunset.effectiveDate})`,
    };
  }

  const flag = state.poolFlags?.[pool.id];
  if (flag?.depleted) {
    return {
      usable: false,
      isHot: true,
      remainingPct: 0,
      pressure: 'hot',
      summaryText: `Flagged depleted (${flag.note || '402/429'})`,
    };
  }

  if (pool.metering === 'cloud_vault') {
    const vault = computeCreditSummary(state.creditTranches, now);
    const active = vault.activeBalanceUsd;
    if (active <= 0) {
      return {
        usable: false,
        isHot: true,
        remainingPct: 0,
        pressure: 'hot',
        summaryText:
          vault.unclaimedUsd > 0
            ? `$0 active ($${vault.unclaimedUsd.toFixed(0)} unclaimed)`
            : '$0 Cloud credits available',
      };
    }
    return {
      usable: true,
      isHot: false,
      remainingPct: Math.min(100, Math.round((active / Math.max(10, pool.limit || 100)) * 100)),
      pressure: active >= 25 ? 'cold' : 'healthy',
      summaryText: `$${active.toFixed(0)} stacked`,
    };
  }

  if (pool.metering === 'dual_percent') {
    const eff = Math.min(pool.primaryRemainingPct, pool.weeklyRemainingPct);
    const pressure = eff <= 20 ? 'hot' : eff >= 75 ? 'cold' : 'healthy';
    return {
      usable: eff > 0,
      isHot: eff <= 20,
      remainingPct: eff,
      pressure,
      summaryText: `${pool.primaryRemainingPct}% 5h · ${pool.weeklyRemainingPct}% wk`,
    };
  }

  const left = Math.max(0, Math.round(pool.limit - pool.used));
  const remPct = pool.limit > 0 ? Math.round((left / pool.limit) * 100) : 0;
  const pressure =
    pool.limit <= 0 ? 'inactive' : remPct <= 15 ? 'hot' : remPct >= 75 ? 'cold' : 'healthy';
  return {
    usable: left > 0,
    isHot: left <= 0 || remPct <= 15,
    remainingPct: remPct,
    pressure,
    summaryText:
      pool.limit > 0
        ? `${left.toLocaleString()} / ${pool.limit.toLocaleString()} ${pool.unit} left`
        : 'Tier locked',
  };
}

function interpolatePrompt(
  template: string,
  targetRepo: GitHubRepoSummary | null,
  customProjectName: string,
  liveBudget: string
): string {
  const projectName =
    targetRepo?.name || customProjectName.trim() || 'my project';
  const projectSummary =
    targetRepo?.description ||
    (targetRepo?.language ? `${targetRepo.language} project` : 'my current app');
  const projectLanguage = targetRepo?.language || 'TypeScript / web';

  return template
    .replaceAll('{{projectName}}', projectName)
    .replaceAll('{{projectSummary}}', projectSummary)
    .replaceAll('{{projectLanguage}}', projectLanguage)
    .replaceAll('{{liveBudget}}', liveBudget);
}

/**
 * Resolves a live multi-pool workflow recipe against the user's real pool balances,
 * automatically swapping around hot, tier-locked, or 402-depleted pools and
 * pre-filling copy-ready prompts tailored to the selected repository.
 */
export function resolveLiveWorkflowRecipe(
  recipeId: WorkflowRecipeId,
  state: DashboardState,
  options: {
    targetRepo?: GitHubRepoSummary | null;
    customProjectName?: string;
    now?: Date;
  } = {}
): ResolvedWorkflowRecipe {
  const now = options.now ?? new Date();
  const template =
    WORKFLOW_RECIPE_TEMPLATES.find((r) => r.id === recipeId) ?? WORKFLOW_RECIPE_TEMPLATES[0];
  const balance = analyzePoolBalance(state, now);
  const statusMap = new Map(balance.allPoolStatuses.map((s) => [s.poolId, s]));

  let reroutedCount = 0;

  const steps: ResolvedRecipeStep[] = template.steps.map((step) => {
    const primaryPool = state.pools[step.primary.poolId];
    const primaryHealth = evaluateOptionHealth(primaryPool, state, now);

    let chosen = step.primary;
    let chosenPool = primaryPool;
    let chosenHealth = primaryHealth;
    let reroutedFrom: ResolvedRecipeStep['reroutedFrom'] = null;

    if (!primaryHealth.usable || primaryHealth.isHot) {
      // Find first healthy/cold fallback
      for (const fb of step.fallbacks) {
        const fbPool = state.pools[fb.poolId];
        const fbHealth = evaluateOptionHealth(fbPool, state, now);
        if (fbHealth.usable && !fbHealth.isHot) {
          chosen = fb;
          chosenPool = fbPool;
          chosenHealth = fbHealth;
          reroutedFrom = {
            poolId: step.primary.poolId,
            poolName: primaryPool?.shortName ?? step.primary.poolId,
            reason: primaryHealth.summaryText,
          };
          reroutedCount++;
          break;
        }
      }
      // If all fallbacks were also warm, still pick the first usable fallback when primary is unusable
      if (!reroutedFrom && !primaryHealth.usable) {
        for (const fb of step.fallbacks) {
          const fbPool = state.pools[fb.poolId];
          const fbHealth = evaluateOptionHealth(fbPool, state, now);
          if (fbHealth.usable) {
            chosen = fb;
            chosenPool = fbPool;
            chosenHealth = fbHealth;
            reroutedFrom = {
              poolId: step.primary.poolId,
              poolName: primaryPool?.shortName ?? step.primary.poolId,
              reason: primaryHealth.summaryText,
            };
            reroutedCount++;
            break;
          }
        }
      }
    }

    const balStatus = statusMap.get(chosen.poolId);
    const liveStatusText = chosenHealth.summaryText || balStatus?.summaryText || 'Ready';

    return {
      id: step.id,
      stepNumber: step.stepNumber,
      phase: step.phase,
      whyHere: step.whyHere,
      poolId: chosen.poolId,
      poolName: chosenPool?.name ?? chosen.poolId,
      toolLabel: chosen.toolLabel,
      openUrl: chosen.openUrl,
      remainingPct: chosenHealth.remainingPct,
      pressure: chosenHealth.pressure,
      liveStatusText,
      promptText: interpolatePrompt(
        chosen.promptTemplate,
        options.targetRepo ?? null,
        options.customProjectName ?? '',
        liveStatusText
      ),
      quickLogDelta: chosen.quickLogDelta,
      quickLogLabel: chosen.quickLogLabel,
      reroutedFrom,
    };
  });

  const targetProjectName =
    options.targetRepo?.name || options.customProjectName?.trim() || 'your project';

  return {
    id: template.id,
    title: template.title,
    shortTitle: template.shortTitle,
    tagline: template.tagline,
    idealFor: template.idealFor,
    targetProjectName,
    reroutedCount,
    steps,
  };
}
