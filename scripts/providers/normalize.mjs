/**
 * Shared multi-provider telemetry normalizer used by BOTH `agy-bridge.mjs` and `pooldeck-mcp.mjs`.
 * Combines live Google Antigravity (`agy usage --json`), OpenAI Codex (`~/.codex/sessions`),
 * and Anthropic Claude Code (`~/.claude/projects`) into PoolDeck's local telemetry schema.
 */
import os from 'node:os';
import { execFile } from 'node:child_process';
import { mergeTelemetryPatch, readTelemetryState } from '../lib/telemetryStore.mjs';
import { readCodexTelemetry } from './codex.mjs';
import { readClaudeTelemetry } from './claude.mjs';

const AGY_BIN = process.platform === 'win32' ? 'agy.exe' : 'agy';

export function parseAgyUsageJson(rawJson) {
  const parsed = JSON.parse(rawJson);
  const dataObj = parsed?.command?.data || parsed;
  const groups = Array.isArray(dataObj?.groups) ? dataObj.groups : [];
  const poolsPatch = {};

  for (const grp of groups) {
    const lowerName = String(grp?.name || '').toLowerCase();
    const buckets = Array.isArray(grp?.buckets) ? grp.buckets : [];
    const bucketIds = buckets.map((b) => String(b?.id || '').toLowerCase());
    const poolId =
      lowerName.includes('claude') ||
      lowerName.includes('gpt') ||
      lowerName.includes('partner') ||
      bucketIds.some((id) => id.startsWith('3p-'))
        ? 'antigravity-partner'
        : lowerName.includes('gemini') || bucketIds.some((id) => id.startsWith('gemini-'))
          ? 'antigravity'
          : null;
    if (!poolId) continue;

    let primaryRemainingPct = 100;
    let weeklyRemainingPct = 100;
    let exactPrimaryResetAt = null;
    let exactWeeklyResetAt = null;

    for (const b of buckets) {
      const frac = typeof b?.remaining_fraction === 'number' ? b.remaining_fraction : 1;
      const pct = Math.min(100, Math.max(0, Math.round(frac <= 1 ? frac * 100 : frac)));
      const win = String(b?.window || b?.name || b?.id || '').toLowerCase();
      const resetIso =
        typeof b?.reset_time === 'string' && !Number.isNaN(Date.parse(b.reset_time))
          ? new Date(b.reset_time).toISOString()
          : null;
      if (win.includes('week')) {
        weeklyRemainingPct = pct;
        exactWeeklyResetAt = resetIso;
      } else if (win.includes('5h') || win.includes('five')) {
        primaryRemainingPct = pct;
        exactPrimaryResetAt = resetIso;
      }
    }

    const nowIso = new Date().toISOString();
    poolsPatch[poolId] = {
      primaryRemainingPct,
      weeklyRemainingPct,
      exactPrimaryResetAt,
      exactWeeklyResetAt,
      verifiedSource: 'agy_cli_live',
      freshnessState: 'live',
      lastVerifiedAt: nowIso,
      lastUpdatedAt: nowIso,
    };
  }

  return poolsPatch;
}

export function tryFetchLiveAgyPools() {
  if (process.env.POOLDECK_DISABLE_LIVE_AGY === '1') {
    return Promise.resolve({ live: false, poolsPatch: null, note: 'Disabled via POOLDECK_DISABLE_LIVE_AGY=1' });
  }
  return new Promise((resolve) => {
    execFile(
      AGY_BIN,
      ['usage', '--json'],
      { timeout: 10_000, windowsHide: true, maxBuffer: 512 * 1024, cwd: os.tmpdir() },
      (err, stdout) => {
        if (err || !stdout) {
          resolve({ live: false, poolsPatch: null, note: 'agy CLI unavailable; using cached state' });
          return;
        }
        try {
          const poolsPatch = parseAgyUsageJson(stdout.trim());
          resolve({ live: Object.keys(poolsPatch).length > 0, poolsPatch, note: 'Live agy usage --json' });
        } catch {
          resolve({ live: false, poolsPatch: null, note: 'Could not parse agy output' });
        }
      }
    );
  });
}

export async function collectMultiProviderTelemetry({
  refreshAgy = true,
  persist = true,
  codexHome,
  claudeHome,
} = {}) {
  const [agyRes, codex, claude] = await Promise.all([
    refreshAgy ? tryFetchLiveAgyPools() : Promise.resolve({ live: false, poolsPatch: null, note: 'cached' }),
    readCodexTelemetry({ codexHome }),
    readClaudeTelemetry({ claudeHome }),
  ]);

  const poolsPatch = {
    ...(agyRes.live && agyRes.poolsPatch ? agyRes.poolsPatch : {}),
  };

  const nowIso = new Date().toISOString();

  if (codex?.available) {
    poolsPatch['openai-codex'] = {
      name: 'OpenAI Codex · GPT-6.3-Astra',
      shortName: 'Codex Astra',
      metering: 'dual_percent',
      primaryRemainingPct: codex.primaryRemainingPct,
      weeklyRemainingPct: codex.weeklyRemainingPct,
      exactPrimaryResetAt: codex.exactPrimaryResetAt,
      exactWeeklyResetAt: codex.exactWeeklyResetAt,
      verifiedSource: 'codex_local_live',
      freshnessState: codex.freshnessState,
      subscriptionLabel: codex.subscriptionLabel,
      lastVerifiedAt: codex.observedAt,
      lastUpdatedAt: nowIso,
    };
  }

  if (claude?.available) {
    poolsPatch['claude-code'] = {
      name: 'Claude Code · Anthropic Direct',
      shortName: 'Claude Code',
      metering: 'dual_percent',
      observedApiActivityUsd7d: claude.observedApiActivityUsd7d,
      recentSessions24h: claude.recentSessions24h,
      verifiedSource: 'claude_local_activity',
      lastVerifiedAt: claude.lastActivityAt,
      lastUpdatedAt: nowIso,
    };
  }

  let state;
  if (persist && Object.keys(poolsPatch).length > 0) {
    state = await mergeTelemetryPatch({ pools: poolsPatch });
  } else {
    state = await readTelemetryState();
  }

  return {
    collectedAt: nowIso,
    agyStatus: agyRes.live ? 'live_agy_cli' : agyRes.note,
    codex,
    claude,
    poolsPatch,
    state,
  };
}
