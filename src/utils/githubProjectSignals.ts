import type {
  DashboardState,
  GitHubRepoSummary,
  ProjectSignalBundle,
  ProjectSignalItem,
} from '../types/dashboard';

const DAY_MS = 24 * 3600 * 1000;

function makeGitHubProjectId(fullName: string): string {
  const clean = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return `gh_${clean.slice(0, 32)}`;
}

const DEMO_FALLBACK_PROJECTS: ProjectSignalBundle[] = [
  {
    projectId: 'demo_pooldeck',
    name: 'PoolDeck',
    source: 'github',
    language: 'TypeScript',
    homepage: 'https://pooldeck.fulcrumstudios.dev/',
    htmlUrl: 'https://github.com/fulcrumstudios/pooldeck',
    isPublicFacing: true,
    lastCommitAt: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
    lastActiveAgent: 'antigravity',
    recentCommitCount7d: 9,
    signals: [
      {
        kind: 'subsystem_concentration',
        summary: 'Recent commits concentrated in src/components/ and src/utils/ (6 files updated) — high leverage for an independent cross-lab architecture review.',
        confidence: 'high',
        files: ['src/App.tsx', 'src/components/PoolCard.tsx', 'src/utils/apiValueEstimator.ts'],
        metricValue: 6,
      },
      {
        kind: 'visual_flow_opportunity',
        summary: 'Public web app with fresh UI features & live demo URL — ready for a Veo 3.1 release clip or Nano Banana 3 visual refresh.',
        confidence: 'high',
        files: ['src/components/ApiValueShowcaseCard.tsx', 'docs/screenshots/01-pool-deck-api-value.png'],
        metricValue: 3,
      },
    ],
    handoffBrief: {
      whereLeftOff:
        'Shipped multi-provider usage pools (Google AI + Codex + Claude) and Next Moves predictive prompt cards; UI and tests are green on main.',
      activeBranch: 'main',
      lastCommitSubject: 'feat: PoolDeck multi-provider pools, Next Moves & Meta Coach Council',
      recentCommits: [
        { subject: 'feat: multi-provider Codex & Claude telemetry adapters', ageLabel: '8h ago' },
        { subject: 'fix: v6->v7 store migration & 360px mobile overflow', ageLabel: '14h ago' },
        { subject: 'feat: SemiAnalysis API list-price Value Mode', ageLabel: '1d ago' },
      ],
      keyPoints: [
        '100% client-side React 19 + Vite 6 app with optional local bridge and 11-tool stdio MCP server.',
        'API Value Mode highlights $16.6k+/mo combined multi-lab compute ceilings.',
        '25,000+ monthly Google Flow credits remain mostly open for showcase media.',
      ],
      openDecisions: [
        {
          id: 'pooldeck-ext-v22',
          question: 'Ship Chrome Extension v2.2 passive claude.ai & chatgpt.com observers next, or polish mobile PWA first?',
          optionsHint: 'Extension v2.2 next / Mobile PWA polish / Both sequentially',
        },
        {
          id: 'pooldeck-council-cadence',
          question: 'Should the High-Effort Multi-Lab Council run purely on-demand or nudge after every 5 completed moves?',
          optionsHint: 'On-demand + 5-move nudge / Weekly digest / Manual only',
        },
      ],
    },
    scannedAt: new Date().toISOString(),
  },
  {
    projectId: 'demo_tactics',
    name: 'Tactics Arena',
    source: 'github',
    language: 'TypeScript',
    homepage: null,
    htmlUrl: null,
    isPublicFacing: true,
    lastCommitAt: new Date(Date.now() - 18 * DAY_MS).toISOString(),
    lastActiveAgent: 'claude',
    recentCommitCount7d: 0,
    signals: [
      {
        kind: 'code_without_tests',
        summary: 'Core turn-resolution engine files changed in the last sprint with 0 regression tests added alongside them.',
        confidence: 'high',
        files: ['src/engine/combatResolver.ts', 'src/engine/aiTurnPlanner.ts'],
        metricValue: 3,
      },
      {
        kind: 'recent_release_polish',
        summary: 'Project has been quiet for 18 days — strong candidate to revisit with a fresh perspective or generate promo visuals.',
        confidence: 'medium',
        daysSinceChange: 18,
      },
    ],
    handoffBrief: {
      whereLeftOff:
        'Paused 18 days ago right after refactoring combat turn resolution and flanking multipliers; unit tests for edge-case status effects are still missing.',
      activeBranch: 'feat/turn-resolver-v2',
      lastCommitSubject: 'refactor: deterministic combat turn order & terrain buffs',
      recentCommits: [
        { subject: 'refactor: deterministic combat turn order & terrain buffs', ageLabel: '18d ago' },
        { subject: 'feat: basic AI flanking heuristic', ageLabel: '21d ago' },
      ],
      keyPoints: [
        'Pure TypeScript deterministic turn engine designed for multiplayer replay sync.',
        '0 automated tests cover `combatResolver.ts` edge cases (ties, knockback, DoT ticks).',
        'Visual trailer / key art not yet produced for the Steam / web landing page.',
      ],
      openDecisions: [
        {
          id: 'tactics-rng',
          question: 'Lock combat damage to 100% deterministic math or keep bounded +/-10% seeded variance?',
          optionsHint: '100% deterministic (Into the Breach style) / Seeded variance',
        },
        {
          id: 'tactics-ai-budget',
          question: 'Cap AI turn search depth to <80ms on mobile browsers or offload planner to a Web Worker?',
          optionsHint: 'Web Worker planner / Tight 2-ply heuristic on main thread',
        },
      ],
    },
    scannedAt: new Date().toISOString(),
  },
  {
    projectId: 'demo_worker_api',
    name: 'Local Pulse Worker',
    source: 'github',
    language: 'TypeScript',
    homepage: null,
    htmlUrl: null,
    isPublicFacing: true,
    lastCommitAt: new Date(Date.now() - 2 * DAY_MS).toISOString(),
    lastActiveAgent: 'codex',
    recentCommitCount7d: 4,
    signals: [
      {
        kind: 'interface_docs_drift',
        summary: '4 worker endpoint & schema files changed recently while README setup docs stayed untouched.',
        confidence: 'medium',
        files: ['src/index.ts', 'src/routes/feed.ts'],
        metricValue: 4,
      },
      {
        kind: 'todo_hotspot',
        summary: '3 TODO/FIXME markers in recently modified route handlers waiting for scoped cleanup.',
        confidence: 'medium',
        files: ['src/routes/feed.ts', 'src/lib/cache.ts'],
        metricValue: 3,
      },
    ],
    handoffBrief: {
      whereLeftOff:
        'Added new paginated `/feed` endpoint and edge KV caching 2 days ago; 3 TODO markers remain around stale-while-revalidate headers and README endpoints are behind.',
      activeBranch: 'main',
      lastCommitSubject: 'feat(feed): add cursor pagination and KV cache warmers',
      recentCommits: [
        { subject: 'feat(feed): add cursor pagination and KV cache warmers', ageLabel: '2d ago' },
        { subject: 'fix(cache): handle empty region fallback', ageLabel: '3d ago' },
      ],
      keyPoints: [
        'Cloudflare Worker TypeScript API with edge caching and lightweight feed aggregation.',
        'README still documents the legacy offset pagination query parameters.',
        '3 TODO/FIXME notes left inside `src/routes/feed.ts` and `src/lib/cache.ts`.',
      ],
      openDecisions: [
        {
          id: 'pulse-cache-ttl',
          question: 'Set public feed edge cache TTL to 60s (fresher) or 5m (lower Worker/KV reads)?',
          optionsHint: '60s + stale-while-revalidate / 5m hard TTL',
        },
        {
          id: 'pulse-v1-compat',
          question: 'Keep legacy `?page=` fallback for 30 days or break cleanly to cursor pagination now?',
          optionsHint: 'Keep 30d shim / Clean break before public launch',
        },
      ],
    },
    scannedAt: new Date().toISOString(),
  },
];

export function deriveSignalsFromGitHubRepo(
  repo: GitHubRepoSummary,
  now: Date = new Date()
): ProjectSignalBundle {
  const nowMs = now.getTime();
  const pushedMs = Date.parse(repo.pushedAt || '');
  const ageDays = Number.isFinite(pushedMs) ? Math.max(0, Math.floor((nowMs - pushedMs) / DAY_MS)) : 30;
  const lang = (repo.language || '').toLowerCase();
  const topics = (repo.topics || []).map((t) => t.toLowerCase());
  const isWebOrVisual =
    Boolean(repo.homepage) ||
    /typescript|javascript|html|css|svelte|vue|gdscript|c#/.test(lang) ||
    topics.some((t) => /web|react|game|ui|dashboard|app|saas|cloudflare|vite|next/.test(t)) ||
    /site|studio|dashboard|app|game|tactics|pulse|web/i.test(repo.name);

  const signals: ProjectSignalItem[] = [];

  if (ageDays <= 14) {
    signals.push({
      kind: 'subsystem_concentration',
      summary: `Active GitHub commits within the last ${ageDays === 0 ? '24 hours' : `${ageDays} days`} (${repo.language || 'multi-language'}) — great moment for an independent fresh-perspective audit or regression tests.`,
      confidence: 'high',
      daysSinceChange: ageDays,
    });
  } else if (ageDays >= 21 && ageDays <= 180) {
    signals.push({
      kind: 'recent_release_polish',
      summary: `No pushes in ${ageDays} days — revisit ${repo.name} with fresh eyes for finishing touches, dependency cleanup, or a quick launch update.`,
      confidence: 'medium',
      daysSinceChange: ageDays,
    });
  }

  if (isWebOrVisual) {
    signals.push({
      kind: 'visual_flow_opportunity',
      summary: repo.homepage
        ? `Public web project (${repo.homepage.replace(/^https?:\/\//, '').slice(0, 42)}) — ideal match for a Google Flow Veo showcase trailer or Nano Banana 3 hero visuals.`
        : `Visual/web repository (${repo.language || 'UI'}) — strong candidate for a Flow promo clip, Nano Banana icon set, or responsive UX polish.`,
      confidence: repo.homepage ? 'high' : 'medium',
      daysSinceChange: ageDays,
    });
  }

  if (!repo.description || !repo.readmeExcerpt) {
    signals.push({
      kind: 'interface_docs_drift',
      summary: `Repository metadata/README overview is sparse — quick win to polish README positioning, architecture diagram, and quick-start commands.`,
      confidence: 'medium',
      files: ['README.md'],
    });
  }

  if (signals.length === 0) {
    signals.push({
      kind: 'github_repo_momentum',
      summary: `Synced GitHub project (${repo.fullName}) ready for test coverage, refactoring, or documentation briefing.`,
      confidence: 'low',
      daysSinceChange: ageDays,
    });
  }

  const whereLeftOff =
    ageDays === 0
      ? `Actively pushed to GitHub today (${repo.fullName}).${repo.description ? ` ${repo.description}` : ''}`
      : ageDays <= 14
        ? `Last pushed ${ageDays} day${ageDays === 1 ? '' : 's'} ago on GitHub (${repo.language || 'multi-language'}).${repo.description ? ` ${repo.description}` : ''}`
        : `Paused ${ageDays} days ago on GitHub — strong moment for a quick status check and decision on the next sprint.`;

  const keyPoints: string[] = [];
  if (repo.language) keyPoints.push(`Primary language: ${repo.language}${repo.stars > 0 ? ` · ${repo.stars} stars` : ''}.`);
  if (repo.homepage) keyPoints.push(`Live deployment: ${repo.homepage}`);
  if (repo.topics && repo.topics.length > 0) {
    keyPoints.push(`Topics: ${repo.topics.slice(0, 5).join(', ')}.`);
  }
  if (repo.readmeExcerpt) {
    const cleanReadme = repo.readmeExcerpt
      .replace(/\[!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)\]\((?:[^()]|\([^()]*\))*\)/g, '')
      .replace(/!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, '')
      .replace(/\[?-[0-9A-Fa-f]{3,8}\?style=[^\s)\]]+\)?(?:\]\([^)]*\))?/g, '')
      .replace(/\[\s*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '');
    const firstLine = cleanReadme
      .split(/\r?\n/)
      .map((l) => l.replace(/^[#>*\-\s]+/, '').replace(/\*\*|\*/g, '').replace(/\s{2,}/g, ' ').trim())
      .find((l) => l.length >= 20);
    if (firstLine) keyPoints.push(`README highlight: ${firstLine.slice(0, 140)}`);
  }

  const openDecisions = [
    ...(ageDays >= 14
      ? [
          {
            id: 'gh-revive-scope',
            question: `Revive ${repo.name} with a scoped 30-min polish pass or keep it archived for now?`,
            optionsHint: 'Scoped 30m revival / Archive / Delegate audit to Codex',
          },
        ]
      : [
          {
            id: 'gh-next-focus',
            question: `Next milestone for ${repo.name}: harden tests & edge cases, or ship user-facing polish?`,
            optionsHint: 'Cross-lab test audit / UX & docs polish / New feature',
          },
        ]),
    ...(isWebOrVisual
      ? [
          {
            id: 'gh-flow-media',
            question: `Use surplus Google Flow credits to cut a short demo clip or hero art for ${repo.name}?`,
            optionsHint: 'Generate Veo clip / Nano Banana visuals / Skip media for now',
          },
        ]
      : []),
  ];

  return {
    projectId: makeGitHubProjectId(repo.fullName),
    name: repo.name,
    source: 'github',
    language: repo.language,
    homepage: repo.homepage,
    htmlUrl: repo.htmlUrl,
    isPublicFacing: isWebOrVisual && !repo.isPrivate,
    lastCommitAt: repo.pushedAt || null,
    lastActiveAgent: 'unknown',
    recentCommitCount7d: ageDays <= 7 ? 2 : 0,
    signals,
    handoffBrief: {
      whereLeftOff,
      activeBranch: 'main',
      recentCommits: [
        {
          subject: repo.description || `Latest GitHub push on ${repo.name}`,
          ageLabel: ageDays === 0 ? 'today' : `${ageDays}d ago`,
        },
      ],
      keyPoints: keyPoints.slice(0, 4),
      openDecisions: openDecisions.slice(0, 3),
    },
    scannedAt: now.toISOString(),
  };
}

/**
 * Merges local allowlisted git repo signals with synced GitHub repos (preferring local_git
 * when names match), falling back cleanly to illustrative demo projects in Demo Mode.
 */
export function buildMergedProjectSignalBundles(
  state: DashboardState,
  now: Date = new Date()
): ProjectSignalBundle[] {
  const localBundles = Array.isArray(state.localProjectSignals) ? state.localProjectSignals : [];
  const localNames = new Set(localBundles.map((p) => p.name.toLowerCase()));

  const ghRepos = (state.githubContext?.repos ?? []).filter((r) => r.includedInContext);
  const ghBundles = ghRepos
    .filter((r) => !localNames.has(r.name.toLowerCase()))
    .slice(0, 12)
    .map((r) => deriveSignalsFromGitHubRepo(r, now));

  const merged = [...localBundles, ...ghBundles];
  if (merged.length > 0) {
    return merged.sort(
      (a, b) => (Date.parse(b.lastCommitAt || '') || 0) - (Date.parse(a.lastCommitAt || '') || 0)
    );
  }

  if (state.isDemoData) {
    return DEMO_FALLBACK_PROJECTS;
  }

  return [];
}
