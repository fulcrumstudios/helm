import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const SENSITIVE_KEY_RE = /(api[_-]?key|token|secret|password|authorization|cookie|credential)/i;
const MAX_STATE_BYTES = 128 * 1024;

export function getTelemetryStatePath() {
  const custom = process.env.POOLDECK_STATE_FILE?.trim();
  if (custom) return path.resolve(custom);
  return path.join(os.homedir(), '.pooldeck', 'live-state.json');
}

export function scrubSecretsDeep(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Strip obvious Google API key / GitHub PAT patterns even inside free-text notes
    return value
      .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
      .replace(/gh[pousr]_[0-9A-Za-z_]{20,}/g, '[REDACTED_GH_TOKEN]')
      .replace(/github_pat_[0-9A-Za-z_]{20,}/g, '[REDACTED_GH_TOKEN]')
      .slice(0, 2000);
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 80).map((item) => scrubSecretsDeep(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) continue;
      out[k] = scrubSecretsDeep(v, depth + 1);
    }
    return out;
  }
  return undefined;
}

function clamp(n, min, max) {
  if (typeof n !== 'number' || Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function createEmptyTelemetryState() {
  return {
    schemaVersion: 2,
    updatedAt: null,
    selectedTier: 'ai_ultra_20x',
    billingDayOfMonth: 15,
    pools: {},
    creditVault: {
      activeBalanceUsd: 0,
      unclaimedUsd: 0,
      expiringSoonUsd: 0,
      currentMonthClaimed: false,
    },
    poolFlags: {},
    agentLogs: [],
  };
}

export function sanitizePoolPatch(poolId, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const clean = { id: String(poolId) };
  if (typeof raw.name === 'string') clean.name = raw.name.slice(0, 80);
  if (typeof raw.shortName === 'string') clean.shortName = raw.shortName.slice(0, 48);
  if (typeof raw.metering === 'string') clean.metering = raw.metering.slice(0, 32);
  if (typeof raw.officialUrl === 'string' && /^https?:\/\//i.test(raw.officialUrl)) {
    clean.officialUrl = raw.officialUrl.slice(0, 256);
  }
  if (typeof raw.visible === 'boolean') clean.visible = raw.visible;
  if (typeof raw.unit === 'string') clean.unit = raw.unit.slice(0, 24);
  if (typeof raw.primaryRemainingPct === 'number') {
    clean.primaryRemainingPct = Math.round(clamp(raw.primaryRemainingPct, 0, 100));
  }
  if (typeof raw.weeklyRemainingPct === 'number') {
    clean.weeklyRemainingPct = Math.round(clamp(raw.weeklyRemainingPct, 0, 100));
  }
  if (typeof raw.used === 'number') {
    clean.used = Math.round(clamp(raw.used, 0, 1_000_000) * 100) / 100;
  }
  if (typeof raw.limit === 'number') {
    clean.limit = Math.round(clamp(raw.limit, 0, 1_000_000) * 100) / 100;
  }
  if (typeof raw.exactPrimaryResetAt === 'string' || raw.exactPrimaryResetAt === null) {
    clean.exactPrimaryResetAt = raw.exactPrimaryResetAt;
  }
  if (typeof raw.exactWeeklyResetAt === 'string' || raw.exactWeeklyResetAt === null) {
    clean.exactWeeklyResetAt = raw.exactWeeklyResetAt;
  }
  if (typeof raw.verifiedSource === 'string' || raw.verifiedSource === null) {
    clean.verifiedSource = raw.verifiedSource;
  }
  if (typeof raw.freshnessState === 'string') {
    clean.freshnessState = raw.freshnessState.slice(0, 24);
  }
  if (typeof raw.subscriptionLabel === 'string') {
    clean.subscriptionLabel = raw.subscriptionLabel.slice(0, 64);
  }
  if (typeof raw.observedApiActivityUsd7d === 'number') {
    clean.observedApiActivityUsd7d = Math.round(clamp(raw.observedApiActivityUsd7d, 0, 100_000) * 100) / 100;
  }
  if (typeof raw.recentSessions24h === 'number') {
    clean.recentSessions24h = Math.round(clamp(raw.recentSessions24h, 0, 1000));
  }
  if (typeof raw.lastVerifiedAt === 'string' || raw.lastVerifiedAt === null) {
    clean.lastVerifiedAt = raw.lastVerifiedAt;
  }
  clean.lastUpdatedAt =
    typeof raw.lastUpdatedAt === 'string' ? raw.lastUpdatedAt : new Date().toISOString();
  return clean;
}

export async function readTelemetryState(filePath = getTelemetryStatePath()) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyTelemetryState();
    return {
      ...createEmptyTelemetryState(),
      ...parsed,
      pools: parsed.pools && typeof parsed.pools === 'object' ? parsed.pools : {},
      poolFlags: parsed.poolFlags && typeof parsed.poolFlags === 'object' ? parsed.poolFlags : {},
      agentLogs: Array.isArray(parsed.agentLogs) ? parsed.agentLogs.slice(0, 40) : [],
    };
  } catch {
    return createEmptyTelemetryState();
  }
}

export async function writeTelemetryStateAtomic(state, filePath = getTelemetryStatePath()) {
  const scrubbed = scrubSecretsDeep(state);
  const serialized = JSON.stringify(scrubbed, null, 2);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_STATE_BYTES) {
    throw new Error('Telemetry snapshot exceeds 128 KB safety limit.');
  }
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, serialized, 'utf8');
  await fs.rename(tmpPath, filePath);
  return scrubbed;
}

export async function mergeTelemetryPatch(patch, filePath = getTelemetryStatePath()) {
  const current = await readTelemetryState(filePath);
  const scrubbedPatch = scrubSecretsDeep(patch) || {};
  const nowIso = new Date().toISOString();

  const nextPools = { ...current.pools };
  if (scrubbedPatch.pools && typeof scrubbedPatch.pools === 'object') {
    for (const [poolId, rawPool] of Object.entries(scrubbedPatch.pools)) {
      const sanitized = sanitizePoolPatch(poolId, rawPool);
      if (sanitized) {
        nextPools[poolId] = {
          ...(nextPools[poolId] || {}),
          ...sanitized,
        };
      }
    }
  }

  const nextFlags = { ...current.poolFlags };
  if (scrubbedPatch.poolFlags && typeof scrubbedPatch.poolFlags === 'object') {
    for (const [poolId, flag] of Object.entries(scrubbedPatch.poolFlags)) {
      if (flag === null) {
        delete nextFlags[poolId];
      } else if (flag && typeof flag === 'object') {
        nextFlags[poolId] = {
          depleted: Boolean(flag.depleted),
          note: typeof flag.note === 'string' ? flag.note.slice(0, 240) : '',
          flaggedAt: typeof flag.flaggedAt === 'string' ? flag.flaggedAt : nowIso,
          source: typeof flag.source === 'string' ? flag.source : 'mcp_agent',
        };
      }
    }
  }

  let nextAgentLogs = Array.isArray(current.agentLogs) ? [...current.agentLogs] : [];
  if (Array.isArray(scrubbedPatch.agentLogs) && scrubbedPatch.agentLogs.length > 0) {
    const existingIds = new Set(nextAgentLogs.map((l) => l.id));
    for (const entry of scrubbedPatch.agentLogs) {
      if (entry && typeof entry === 'object' && entry.id && !existingIds.has(entry.id)) {
        nextAgentLogs.unshift(entry);
        existingIds.add(entry.id);
      }
    }
    nextAgentLogs = nextAgentLogs.slice(0, 40);
  }

  const merged = {
    ...current,
    schemaVersion: 2,
    updatedAt: nowIso,
    selectedTier:
      typeof scrubbedPatch.selectedTier === 'string'
        ? scrubbedPatch.selectedTier
        : current.selectedTier,
    billingDayOfMonth:
      typeof scrubbedPatch.billingDayOfMonth === 'number'
        ? Math.round(clamp(scrubbedPatch.billingDayOfMonth, 1, 31))
        : current.billingDayOfMonth,
    creditVault:
      scrubbedPatch.creditVault && typeof scrubbedPatch.creditVault === 'object'
        ? {
            ...current.creditVault,
            activeBalanceUsd:
              typeof scrubbedPatch.creditVault.activeBalanceUsd === 'number'
                ? Math.round(clamp(scrubbedPatch.creditVault.activeBalanceUsd, 0, 100_000) * 100) / 100
                : current.creditVault.activeBalanceUsd,
            unclaimedUsd:
              typeof scrubbedPatch.creditVault.unclaimedUsd === 'number'
                ? Math.round(clamp(scrubbedPatch.creditVault.unclaimedUsd, 0, 100_000) * 100) / 100
                : current.creditVault.unclaimedUsd,
            expiringSoonUsd:
              typeof scrubbedPatch.creditVault.expiringSoonUsd === 'number'
                ? Math.round(clamp(scrubbedPatch.creditVault.expiringSoonUsd, 0, 100_000) * 100) / 100
                : current.creditVault.expiringSoonUsd,
            currentMonthClaimed:
              typeof scrubbedPatch.creditVault.currentMonthClaimed === 'boolean'
                ? scrubbedPatch.creditVault.currentMonthClaimed
                : current.creditVault.currentMonthClaimed,
          }
        : current.creditVault,
    pools: nextPools,
    poolFlags: nextFlags,
    agentLogs: nextAgentLogs,
  };

  return writeTelemetryStateAtomic(merged, filePath);
}
