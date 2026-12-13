import type { AttachedProjectLink } from '../types/dashboard';
import { cleanReadmeExcerpt } from './githubContext';

export function normalizeDroppedUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/^[<("']+|[>)"'.,;!?]+$/g, '');
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    // Allow bare domain/path pastes like "github.com/fulcrumstudios/pooldeck" or "myapp.vercel.app"
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>()]+/gi) ?? [];
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const m of matches) {
    const clean = normalizeDroppedUrl(m);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      urls.push(clean);
    }
  }
  return urls;
}

export function parseGitHubRepoUrl(url: string): { owner: string; repo: string } | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') return null;
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    if (!owner || !repo) return null;
    // Skip non-repo top-level GitHub paths
    const reserved = new Set([
      'settings',
      'notifications',
      'explore',
      'marketplace',
      'topics',
      'trending',
      'orgs',
      'login',
      'signup',
      'issues',
      'pulls',
    ]);
    if (reserved.has(owner.toLowerCase())) return null;
    return { owner, repo };
  } catch {
    return null;
  }
}

function makeShortWebTitle(url: string): { hostname: string; title: string } {
  const parsed = new URL(url);
  const hostname = parsed.hostname.replace(/^www\./i, '');
  const path = parsed.pathname.replace(/\/+$/, '');
  if (!path || path === '/') {
    return { hostname, title: hostname };
  }
  const compactPath = path.length > 36 ? `${path.slice(0, 33)}…` : path;
  return { hostname, title: `${hostname}${compactPath}` };
}

/**
 * Resolves a dropped or pasted project URL.
 * - GitHub repository URLs are enriched directly via GitHub's REST API (metadata + README excerpt).
 * - Other public web URLs (live demos, docs, itch.io, portfolios, Steam, npm) are attached cleanly so
 *   Gemini API (`url_context` tool) or Antigravity (`agy`) can inspect them directly.
 */
export async function resolveProjectLink(
  rawUrl: string,
  githubPat?: string
): Promise<AttachedProjectLink> {
  const normalized = normalizeDroppedUrl(rawUrl);
  if (!normalized) {
    throw new Error('Please drop or paste a valid http(s) URL (e.g. https://github.com/user/repo or https://myapp.com).');
  }

  const gh = parseGitHubRepoUrl(normalized);
  const id = `link-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  if (gh) {
    const fullName = `${gh.owner}/${gh.repo}`;
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
    if (githubPat?.trim()) {
      headers.Authorization = `Bearer ${githubPat.trim()}`;
    }

    try {
      const [repoResp, readmeResp] = await Promise.all([
        fetch(`https://api.github.com/repos/${fullName}`, { headers }),
        fetch(`https://api.github.com/repos/${fullName}/readme`, {
          headers: { ...headers, Accept: 'application/vnd.github.raw+json' },
        }),
      ]);

      let description = '';
      let language: string | null = null;
      let topics: string[] = [];
      if (repoResp.ok) {
        const meta = (await repoResp.json()) as {
          description?: string | null;
          language?: string | null;
          topics?: string[];
        };
        description = meta.description ?? '';
        language = meta.language ?? null;
        topics = meta.topics ?? [];
      }

      let readmeExcerpt = '';
      if (readmeResp.ok) {
        readmeExcerpt = cleanReadmeExcerpt(await readmeResp.text(), 650);
      }

      const summaryParts = [
        description || null,
        topics.length > 0 ? `Topics: ${topics.join(', ')}` : null,
        readmeExcerpt ? `README: ${readmeExcerpt}` : null,
      ].filter(Boolean);

      return {
        id,
        url: normalized,
        hostname: 'github.com',
        kind: 'github_repo',
        title: fullName,
        language,
        summary:
          summaryParts.join(' | ') ||
          'GitHub repository linked (inspect URL directly for project details).',
        status: 'ready',
      };
    } catch {
      return {
        id,
        url: normalized,
        hostname: 'github.com',
        kind: 'github_repo',
        title: fullName,
        summary: 'GitHub repository linked (metadata could not be pre-fetched; inspect URL directly).',
        status: 'ready',
      };
    }
  }

  const { hostname, title } = makeShortWebTitle(normalized);
  return {
    id,
    url: normalized,
    hostname,
    kind: 'web',
    title,
    summary: 'Live webpage URL attached — inspect via URL context / web fetch to tailor suggestions.',
    status: 'ready',
  };
}

export function buildProjectLinksContextBlock(links: AttachedProjectLink[]): string {
  if (!links.length) return '';
  const lines = links.map((link) => {
    const kindLabel = link.kind === 'github_repo' ? 'GitHub Repo' : 'Project Link';
    const langTag = link.language ? ` [${link.language}]` : '';
    return `- **${link.title}** (${kindLabel}${langTag}): ${link.url}${
      link.summary ? `\n  Context: ${link.summary}` : ''
    }`;
  });
  return `\n### Dropped / Attached Project Links\nInspect these linked projects carefully (use URL context when available) and tie your recommendations directly to them:\n${lines.join('\n')}`;
}

export function buildImproveLinkedProjectsPrompt(links: AttachedProjectLink[]): string {
  if (links.length === 0) {
    return 'Look at my unused Google AI subscription pools and suggest concrete ways to improve my active projects right now.';
  }
  const urlList = links.map((l) => l.url).join(', ');
  if (links.length === 1) {
    return `Look at my project at ${urlList} and review my currently available / unused Google AI usage pools (Flow credits, Antigravity Gemini vs Claude/GPT, Jules daily tasks, NotebookLM, and Cloud/AI Studio credits). Give me 4–5 concrete, high-impact improvements I can ship for this project using the capacity I already pay for — naming the exact pool and tool for each.`;
  }
  return `Look at these linked projects (${urlList}) and my currently available / unused Google AI usage pools. Give me a prioritized action plan showing how to put my idle pools (Flow/Veo/Nano Banana 3, Antigravity Claude/GPT, Jules, NotebookLM, and Cloud credits) to work improving these projects right now.`;
}
