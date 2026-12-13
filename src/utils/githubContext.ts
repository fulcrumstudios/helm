import type { GitHubRepoSummary } from '../types/dashboard';

interface RawGitHubRepo {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  language: string | null;
  topics?: string[];
  stargazers_count: number;
  private: boolean;
  fork: boolean;
  archived: boolean;
  pushed_at: string;
  html_url: string;
  homepage: string | null;
}

/**
 * Strips badge markdown, HTML tags, and excessive whitespace to keep README snippets dense & token-efficient.
 */
export function cleanReadmeExcerpt(raw: string, maxChars = 550): string {
  const cleaned = raw
    .replace(/^\s*\[?!\[[^\]]*\]\([^\r\n]*$/gm, '') // drop entire badge/image lines (handles nested parens)
    .replace(/\[!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)\]\((?:[^()]|\([^()]*\))*\)/g, '') // linked badges
    .replace(/!\[[^\]]*\]\((?:[^()]|\([^()]*\))*\)/g, '') // standalone markdown images
    .replace(/\[\s*\]\([^)]*\)/g, '') // empty markdown links
    .replace(/<[^>]+>/g, ' ') // strip HTML tags
    .replace(/```[\s\S]*?```/g, '[code block]') // collapse code blocks
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars).trimEnd()}…`;
}

async function fetchReadmeExcerpt(
  fullName: string,
  headers: Record<string, string>
): Promise<string | undefined> {
  try {
    const resp = await fetch(`https://api.github.com/repos/${fullName}/readme`, {
      headers: {
        ...headers,
        Accept: 'application/vnd.github.raw+json',
      },
    });
    if (!resp.ok) return undefined;
    const text = await resp.text();
    const excerpt = cleanReadmeExcerpt(text);
    return excerpt || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Fetches recently active repositories from GitHub's public REST API (or authenticated `/user/repos`
 * if the user supplies an optional read-only Personal Access Token held in memory only).
 */
export async function fetchGitHubRepos(options: {
  username: string;
  personalAccessToken?: string;
  includeReadmesTopN?: number;
}): Promise<GitHubRepoSummary[]> {
  const username = options.username.trim().replace(/^@/, '');
  const pat = options.personalAccessToken?.trim() ?? '';

  if (!username && !pat) {
    throw new Error('Enter a GitHub username (e.g. fulcrumstudios) to load your public repositories.');
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (pat) {
    headers.Authorization = `Bearer ${pat}`;
  }

  const endpoint = pat
    ? 'https://api.github.com/user/repos?sort=pushed&direction=desc&per_page=15&affiliation=owner,collaborator'
    : `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=pushed&direction=desc&per_page=15&type=owner`;

  const response = await fetch(endpoint, { headers });
  if (response.status === 404) {
    throw new Error(`GitHub user "${username}" was not found.`);
  }
  if (response.status === 401) {
    throw new Error('GitHub Personal Access Token was rejected (401). Check that it is valid.');
  }
  if (response.status === 403 || response.status === 429) {
    throw new Error(
      'GitHub API rate limit reached (60 req/hr unauthenticated). Wait a few minutes or add an optional read-only PAT.'
    );
  }
  if (!response.ok) {
    throw new Error(`GitHub API error (${response.status}).`);
  }

  const rawRepos = (await response.json()) as RawGitHubRepo[];
  const activeRepos = rawRepos
    .filter((r) => !r.archived)
    .slice(0, 12);

  const mapped: GitHubRepoSummary[] = activeRepos.map((r, idx) => ({
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    description: r.description,
    language: r.language,
    topics: r.topics ?? [],
    stars: r.stargazers_count,
    isPrivate: r.private,
    pushedAt: r.pushed_at,
    htmlUrl: r.html_url,
    homepage: r.homepage || null,
    includedInContext: idx < 8,
  }));

  // Fetch README excerpts for top N most recently pushed repos so Gemini understands each project deeply
  const topN = options.includeReadmesTopN ?? 3;
  const readmeTargets = mapped.slice(0, topN);
  const excerpts = await Promise.all(
    readmeTargets.map((r) => fetchReadmeExcerpt(r.fullName, headers))
  );

  for (let i = 0; i < readmeTargets.length; i += 1) {
    if (excerpts[i]) {
      mapped[i].readmeExcerpt = excerpts[i];
    }
  }

  return mapped;
}

export function buildGitHubReadOnlyTokenUrl(username?: string): string {
  const params = new URLSearchParams({
    name: 'PoolDeck Read-Only',
    description: 'Read-only access to repository metadata and READMEs for PoolDeck AI Optimizer',
    expires_in: '90',
    contents: 'read',
  });
  const cleanUser = username?.trim().replace(/^@/, '');
  if (cleanUser) {
    params.set('target_name', cleanUser);
  }
  return `https://github.com/settings/personal-access-tokens/new?${params.toString()}`;
}

export function createManualPrivateProject(input: {
  name: string;
  language?: string;
  description: string;
  username?: string;
}): GitHubRepoSummary {
  const cleanName = input.name.trim();
  const owner = input.username?.trim().replace(/^@/, '') || 'private';
  return {
    id: -Date.now() - Math.floor(Math.random() * 1000),
    name: cleanName,
    fullName: `${owner}/${cleanName}`,
    description: input.description.trim(),
    language: input.language?.trim() || null,
    topics: ['manual'],
    stars: 0,
    isPrivate: true,
    pushedAt: new Date().toISOString(),
    htmlUrl: `https://github.com/${owner}/${cleanName}`,
    homepage: null,
    includedInContext: true,
  };
}

export function buildSampleGitHubRepos(now: Date = new Date()): GitHubRepoSummary[] {
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 3600 * 1000).toISOString();
  return [
    {
      id: 9001,
      name: 'pooldeck',
      fullName: 'demo/pooldeck',
      description: 'Personal dashboard to visualize and manage Google AI plan usage pools, rolling timers, and Cloud credit tranches.',
      language: 'TypeScript',
      topics: ['react', 'vite', 'gemini', 'dashboard'],
      stars: 42,
      isPrivate: false,
      pushedAt: daysAgo(0),
      htmlUrl: 'https://github.com/fulcrumstudios/pooldeck',
      homepage: 'https://pooldeck.fulcrumstudios.dev/',
      readmeExcerpt: 'PoolDeck is a 100% client-side React + Vite dashboard for Google AI Pro and Ultra plans with Cycle Radar, FIFO Cloud credits, and OAuth telemetry.',
      includedInContext: true,
    },
    {
      id: 9002,
      name: 'tactics-autobattler',
      fullName: 'demo/tactics-autobattler',
      description: 'Web-based tactical strategy game with custom hero portraits, unit animations, and arena maps.',
      language: 'TypeScript',
      topics: ['gamedev', 'webgl', 'canvas', 'strategy'],
      stars: 18,
      isPrivate: false,
      pushedAt: daysAgo(2),
      htmlUrl: 'https://github.com',
      homepage: null,
      readmeExcerpt: 'A browser-based tactical battler featuring hero classes, item synergies, animated ability VFX, and procedural campaign maps.',
      includedInContext: true,
    },
    {
      id: 9003,
      name: 'voice-lines-studio',
      fullName: 'demo/voice-lines-studio',
      description: 'Character dialogue generator and audio pipeline for indie games using Gemini API.',
      language: 'Python',
      topics: ['audio', 'tts', 'gemini-api', 'gamedev'],
      stars: 9,
      isPrivate: false,
      pushedAt: daysAgo(5),
      htmlUrl: 'https://github.com',
      homepage: null,
      readmeExcerpt: 'Generates multi-speaker character voice lines, sound cues, and branching dialogue trees exported as WAV + JSON manifests.',
      includedInContext: true,
    },
  ];
}
