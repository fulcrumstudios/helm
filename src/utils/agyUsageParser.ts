export const DEFAULT_AGY_BRIDGE_URL = 'http://127.0.0.1:47321';

export interface ParsedAgyGroupUsage {
  poolId: 'antigravity' | 'antigravity-partner';
  groupName: string;
  models: string[];
  fiveHourRemainingPct: number;
  weeklyRemainingPct: number;
  fiveHourResetAt: string | null;
  weeklyResetAt: string | null;
  fiveHourDescription?: string;
  weeklyDescription?: string;
}

export interface ParsedAgyUsageSnapshot {
  syncedAt: string;
  description?: string;
  groups: ParsedAgyGroupUsage[];
  rawSummary: string;
}

interface RawAgyBucket {
  id?: string;
  name?: string;
  description?: string;
  window?: string;
  remaining_fraction?: number;
  reset_time?: string;
}

interface RawAgyGroup {
  name?: string;
  description?: string;
  buckets?: RawAgyBucket[];
}

function clampPct(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function parseIsoOrNull(val: unknown): string | null {
  if (typeof val !== 'string' || !val.trim()) return null;
  const ms = Date.parse(val.trim());
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

function classifyPoolId(groupName: string, buckets?: RawAgyBucket[]): 'antigravity' | 'antigravity-partner' | null {
  const lower = groupName.toLowerCase();
  const bucketIds = (buckets ?? []).map((b) => (b.id ?? '').toLowerCase());
  if (
    lower.includes('claude') ||
    lower.includes('gpt') ||
    lower.includes('partner') ||
    bucketIds.some((id) => id.startsWith('3p-'))
  ) {
    return 'antigravity-partner';
  }
  if (lower.includes('gemini') || bucketIds.some((id) => id.startsWith('gemini-'))) {
    return 'antigravity';
  }
  return null;
}

function extractModelsFromDescription(description?: string): string[] {
  if (!description) return [];
  const idx = description.indexOf(':');
  const listPart = idx >= 0 ? description.slice(idx + 1) : description;
  return listPart
    .split(',')
    .map((m) => m.trim())
    .filter((m) => m.length > 0 && m.length <= 42)
    .slice(0, 6);
}

function buildSummaryLine(groups: ParsedAgyGroupUsage[]): string {
  return groups
    .map((g) => {
      const label = g.poolId === 'antigravity' ? 'AGY Gemini' : 'AGY Claude/GPT';
      return `${label}: ${g.fiveHourRemainingPct}% (5h) · ${g.weeklyRemainingPct}% (wk)`;
    })
    .join(' | ');
}

function parsePlainTextAgyUsage(raw: string, now: Date): ParsedAgyUsageSnapshot {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const map = new Map<'antigravity' | 'antigravity-partner', ParsedAgyGroupUsage>();

  for (const line of lines) {
    // Format from `agy usage`:
    // Gemini Models\tWeekly Limit Remaining\t71%\t2026-12-15T00:46:50Z
    const match = line.match(
      /^(.+?)(?:\t+|\s{2,})(Weekly Limit Remaining|Five Hour Limit Remaining)(?:\t+|\s+)(\d{1,3})%(?:(?:\t+|\s+)(\d{4}-\d{2}-\d{2}T[^\s]+))?$/i
    );
    if (!match) continue;

    const groupName = match[1].trim();
    const bucketLabel = match[2].toLowerCase();
    const pct = clampPct(Number(match[3]));
    const resetIso = parseIsoOrNull(match[4]);
    const poolId = classifyPoolId(groupName);
    if (!poolId) continue;

    const existing = map.get(poolId) ?? {
      poolId,
      groupName,
      models: [],
      fiveHourRemainingPct: 100,
      weeklyRemainingPct: 100,
      fiveHourResetAt: null,
      weeklyResetAt: null,
    };

    if (bucketLabel.includes('weekly')) {
      existing.weeklyRemainingPct = pct;
      existing.weeklyResetAt = resetIso;
    } else {
      existing.fiveHourRemainingPct = pct;
      existing.fiveHourResetAt = resetIso;
    }

    map.set(poolId, existing);
  }

  const groups = Array.from(map.values());
  if (groups.length === 0) {
    throw new Error(
      'Could not find Antigravity quota groups. Paste the output of `agy usage --json` or `agy usage`.'
    );
  }

  return {
    syncedAt: now.toISOString(),
    groups,
    rawSummary: buildSummaryLine(groups),
  };
}

/**
 * Parses either `agy usage --json` JSON output or plain-text `agy usage` tab-separated output
 * into deterministic Antigravity pool updates (Gemini Models + Claude & GPT models).
 */
export function parseAgyUsageOutput(raw: string, now: Date = new Date()): ParsedAgyUsageSnapshot {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Paste output from `agy usage --json` or `agy usage` first.');
  }

  if (!trimmed.startsWith('{')) {
    return parsePlainTextAgyUsage(trimmed, now);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('Invalid JSON. Run `agy usage --json` and paste the complete JSON output.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Unexpected `agy usage --json` payload.');
  }

  const root = parsed as Record<string, unknown>;
  const commandObj = (root.command as Record<string, unknown> | undefined) ?? undefined;
  const dataObj = (commandObj?.data as Record<string, unknown> | undefined) ?? root;
  const rawGroups = Array.isArray(dataObj.groups) ? (dataObj.groups as RawAgyGroup[]) : null;

  if (!rawGroups || rawGroups.length === 0) {
    if (typeof root.response === 'string' && root.response.trim()) {
      return parsePlainTextAgyUsage(root.response, now);
    }
    throw new Error('JSON did not contain `command.data.groups` from `agy usage --json`.');
  }

  const groups: ParsedAgyGroupUsage[] = [];

  for (const grp of rawGroups) {
    const groupName = typeof grp.name === 'string' ? grp.name.trim() : '';
    const buckets = Array.isArray(grp.buckets) ? grp.buckets : [];
    const poolId = classifyPoolId(groupName, buckets);
    if (!poolId) continue;

    let fiveHourRemainingPct = 100;
    let weeklyRemainingPct = 100;
    let fiveHourResetAt: string | null = null;
    let weeklyResetAt: string | null = null;
    let fiveHourDescription: string | undefined;
    let weeklyDescription: string | undefined;

    for (const bucket of buckets) {
      const fraction =
        typeof bucket.remaining_fraction === 'number' && !Number.isNaN(bucket.remaining_fraction)
          ? bucket.remaining_fraction
          : 1;
      const pct = clampPct(fraction <= 1 ? fraction * 100 : fraction);
      const resetIso = parseIsoOrNull(bucket.reset_time);
      const win = (bucket.window ?? bucket.name ?? bucket.id ?? '').toLowerCase();

      if (win.includes('week')) {
        weeklyRemainingPct = pct;
        weeklyResetAt = resetIso;
        if (typeof bucket.description === 'string') weeklyDescription = bucket.description;
      } else if (win.includes('5h') || win.includes('five')) {
        fiveHourRemainingPct = pct;
        fiveHourResetAt = resetIso;
        if (typeof bucket.description === 'string') fiveHourDescription = bucket.description;
      }
    }

    groups.push({
      poolId,
      groupName,
      models: extractModelsFromDescription(grp.description),
      fiveHourRemainingPct,
      weeklyRemainingPct,
      fiveHourResetAt,
      weeklyResetAt,
      fiveHourDescription,
      weeklyDescription,
    });
  }

  if (groups.length === 0) {
    throw new Error('No recognized Antigravity model groups found in `agy usage --json`.');
  }

  return {
    syncedAt: now.toISOString(),
    description: typeof dataObj.description === 'string' ? dataObj.description : undefined,
    groups,
    rawSummary: buildSummaryLine(groups),
  };
}

export function isAllowedLocalBridgeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

/**
 * Fetches live official `agy usage --json` telemetry from the optional local PoolDeck bridge
 * (`npm run agy-bridge` listening on 127.0.0.1:47321). Strictly loopback-only.
 */
export async function fetchLiveAgyUsageFromBridge(
  bridgeUrl: string = DEFAULT_AGY_BRIDGE_URL,
  timeoutMs = 12_000
): Promise<ParsedAgyUsageSnapshot> {
  const cleanUrl = (bridgeUrl || DEFAULT_AGY_BRIDGE_URL).trim().replace(/\/+$/, '');
  if (!isAllowedLocalBridgeUrl(cleanUrl)) {
    throw new Error('Local agy bridge URL must point to http://127.0.0.1 or http://localhost.');
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${cleanUrl}/agy-usage`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const text = await resp.text();
    if (!resp.ok) {
      let msg = `Bridge error (${resp.status})`;
      try {
        const errJson = JSON.parse(text) as { error?: string };
        if (errJson.error) msg = errJson.error;
      } catch {
        // Use status message
      }
      throw new Error(msg);
    }
    return parseAgyUsageOutput(text, new Date());
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Local agy bridge timed out. Make sure `npm run agy-bridge` is running.');
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Fast 2-phase bridge fetch for Top Bar Refresh:
 * 1. Quick 700ms loopback `/health` probe (fails instantaneously when bridge isn't running)
 * 2. Only when bridge is online, calls `/agy-usage` with a generous 12s timeout so cold `agy` CLI runs never abort.
 */
export async function probeAndFetchLiveAgyUsage(
  bridgeUrl: string = DEFAULT_AGY_BRIDGE_URL
): Promise<ParsedAgyUsageSnapshot | null> {
  const cleanUrl = (bridgeUrl || DEFAULT_AGY_BRIDGE_URL).trim().replace(/\/+$/, '');
  if (!isAllowedLocalBridgeUrl(cleanUrl)) return null;

  const probeCtrl = new AbortController();
  const probeTimer = globalThis.setTimeout(() => probeCtrl.abort(), 700);
  try {
    const healthResp = await fetch(`${cleanUrl}/health`, {
      method: 'GET',
      signal: probeCtrl.signal,
    });
    if (!healthResp.ok) return null;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(probeTimer);
  }

  return fetchLiveAgyUsageFromBridge(cleanUrl, 12_000);
}
