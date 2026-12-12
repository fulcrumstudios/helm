export type PlanNoticeSeverity = 'sunset' | 'change' | 'info';

export interface PlanNotice {
  id: string;
  severity: PlanNoticeSeverity;
  affectedPoolId?: string;
  effectiveDate?: string; // YYYY-MM-DD
  title: string;
  summary: string;
  replacementPoolIds?: string[];
  officialUrl?: string;
  officialUrlLabel?: string;
}

export interface SpecsFeedPayload {
  specVersion: string;
  lastVerified: string;
  notices: PlanNotice[];
}

export const BUILTIN_SPECS_FEED: SpecsFeedPayload = {
  specVersion: '2026.12.2',
  lastVerified: '2026-12-10',
  notices: [
    {
      id: 'notice-jules-sunset-2026',
      severity: 'sunset',
      affectedPoolId: 'jules',
      effectiveDate: '2026-12-31',
      title: 'Jules Coding Agent winds down Dec 31, 2026',
      summary:
        'Google announced read-only access and wind-down for Jules on December 31, 2026. PoolDeck automatically shifts async PR & test recommendations to Antigravity Partner (Claude/GPT) and Gemini CLI.',
      replacementPoolIds: ['antigravity-partner', 'gemini-cli'],
      officialUrl: 'https://jules.google.com/',
      officialUrlLabel: 'Check Jules notice',
    },
  ],
};

/**
 * Best-effort static JSON fetch of `./specs-feed.json` so sunset notices and spec updates
 * can roll out cleanly on GitHub Pages without touching user state. Never throws.
 */
export async function fetchLatestSpecsFeed(): Promise<SpecsFeedPayload> {
  if (typeof fetch === 'undefined') return BUILTIN_SPECS_FEED;
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), 2500);
  try {
    const resp = await fetch('./specs-feed.json', {
      cache: 'no-cache',
      signal: ctrl.signal,
    });
    if (!resp.ok) return BUILTIN_SPECS_FEED;
    const data = (await resp.json()) as Partial<SpecsFeedPayload>;
    if (!data || !Array.isArray(data.notices)) return BUILTIN_SPECS_FEED;
    return {
      specVersion: typeof data.specVersion === 'string' ? data.specVersion : BUILTIN_SPECS_FEED.specVersion,
      lastVerified: typeof data.lastVerified === 'string' ? data.lastVerified : BUILTIN_SPECS_FEED.lastVerified,
      notices: data.notices.filter(
        (n): n is PlanNotice => Boolean(n && typeof n.id === 'string' && typeof n.title === 'string')
      ),
    };
  } catch {
    return BUILTIN_SPECS_FEED;
  } finally {
    globalThis.clearTimeout(timer);
  }
}
