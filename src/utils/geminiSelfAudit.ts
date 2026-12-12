import { PLAN_TIERS, getMonthString, isTierAtLeast } from '../data/plans';
import type { DashboardState, PlanTierId } from '../types/dashboard';
import { formatGb } from './resetTimers';

export type AuditGapCategory = 'plan_billing' | 'cloud_credits' | 'perks' | 'pools';

export interface UnverifiedDashboardGap {
  id: string;
  category: AuditGapCategory;
  label: string;
  detail: string;
  canVerifyViaGmail: boolean;
  requiresTabOrScreenshot: boolean;
}

export type SelfAuditPatch =
  | { kind: 'plan_tier'; tierId: PlanTierId }
  | { kind: 'billing_day'; billingDayOfMonth: number }
  | { kind: 'monthly_price'; customMonthlyPriceUsd: number }
  | {
      kind: 'cloud_credit_claim';
      grantMonth: string;
      grantedUsd: number;
      claimed: boolean;
    }
  | { kind: 'perk_status'; perkId: string; active: boolean }
  | {
      kind: 'pool_numeric';
      poolId: string;
      remaining?: number;
      used?: number;
      limit?: number;
    }
  | {
      kind: 'pool_percent';
      poolId: string;
      primaryRemainingPct: number;
      weeklyRemainingPct?: number;
    };

export interface SelfAuditProposalItem {
  id: string;
  category: AuditGapCategory;
  fieldLabel: string;
  currentDisplay: string;
  proposedDisplay: string;
  evidence: string;
  patch: SelfAuditPatch;
}

export interface ParsedSelfAuditResult {
  proposals: SelfAuditProposalItem[];
  warnings: string[];
  evidenceNotes: string[];
}

const VALID_TIER_IDS = new Set<PlanTierId>([
  'free',
  'ai_plus',
  'ai_pro',
  'ai_ultra_5x',
  'ai_ultra_20x',
]);

function isRecentlyLiveVerified(
  verifiedSource: string | null | undefined,
  lastVerifiedAt: string | null | undefined,
  now: Date
): boolean {
  if (!verifiedSource || !lastVerifiedAt) return false;
  if (
    verifiedSource !== 'agy_cli_live' &&
    verifiedSource !== 'google_oauth' &&
    verifiedSource !== 'extension_live'
  ) {
    return false;
  }
  const ms = Date.parse(lastVerifiedAt);
  if (Number.isNaN(ms)) return false;
  return now.getTime() - ms <= 24 * 3600 * 1000;
}

/**
 * Inspects current DashboardState and identifies ONLY unverified, stale, or missing fields
 * so personal Gemini isn't asked to re-fetch pools already verified live by CLI/OAuth/Extension.
 */
export function detectUnverifiedDashboardGaps(
  state: DashboardState,
  now: Date = new Date()
): { gaps: UnverifiedDashboardGap[]; skippedLiveLabels: string[] } {
  const gaps: UnverifiedDashboardGap[] = [];
  const skippedLiveLabels: string[] = [];
  const spec = PLAN_TIERS[state.selectedTier];
  const currentMonth = getMonthString(now);

  // 1. Plan & Billing (Gmail receipts)
  gaps.push({
    id: 'plan_billing',
    category: 'plan_billing',
    label: 'Plan Tier, Renewal Day & Price',
    detail: `Currently ${spec.shortName} · day ${state.billingDayOfMonth} (verify from Google One Gmail receipt)`,
    canVerifyViaGmail: true,
    requiresTabOrScreenshot: false,
  });

  // 2. Monthly Cloud / AI Studio Credit Claims (Gmail receipts)
  if (spec.cloudMonthlyCreditUsd > 0) {
    const currentClaimed = state.creditTranches.some(
      (t) => t.grantMonth === currentMonth && t.source === 'monthly_grant' && t.claimed
    );
    const verifiedByCsv = state.perks.some(
      (p) => p.id === 'perk-claim-cloud' && p.verifiedVia === 'billing_csv'
    );
    if (!currentClaimed || !verifiedByCsv) {
      gaps.push({
        id: 'cloud_credits',
        category: 'cloud_credits',
        label: `Cloud Credit Claims (${currentMonth} & past 12m)`,
        detail: currentClaimed
          ? 'Verify past monthly grant receipts & claim dates in Gmail'
          : `Unconfirmed whether ${currentMonth}'s $${spec.cloudMonthlyCreditUsd} credit was claimed`,
        canVerifyViaGmail: true,
        requiresTabOrScreenshot: false,
      });
    } else {
      skippedLiveLabels.push('Cloud Credit Claim (Billing CSV)');
    }
  }

  // 3. Unverified Bundled Perks (Gmail welcome/renewal emails)
  const unverifiedPerks = state.perks.filter(
    (p) =>
      isTierAtLeast(state.selectedTier, p.minTier) &&
      p.id !== 'perk-claim-cloud' &&
      p.id !== 'perk-sweep-flow' &&
      (!p.completed || (p.verifiedVia !== 'gemini_audit' && p.verifiedVia !== 'billing_csv'))
  );
  if (unverifiedPerks.length > 0) {
    gaps.push({
      id: 'perks',
      category: 'perks',
      label: `Bundled Perks (${unverifiedPerks.length} unverified)`,
      detail: unverifiedPerks.map((p) => p.title.replace(/^Activate\s+/i, '')).slice(0, 3).join(', '),
      canVerifyViaGmail: true,
      requiresTabOrScreenshot: false,
    });
  }

  // 4. Individual Pools — skip anything already live-verified within 24h!
  const candidatePoolIds: Array<{
    id: string;
    label: string;
    canGmail: boolean;
  }> = [
    { id: 'google-one-storage', label: 'Google One Storage GB', canGmail: false },
    { id: 'google-flow', label: 'Google Flow Credits', canGmail: false },
    { id: 'jules', label: 'Jules Daily Tasks', canGmail: false },
    { id: 'gemini-app', label: 'Gemini App 5h / Weekly %', canGmail: false },
    { id: 'notebooklm', label: 'NotebookLM Overviews', canGmail: false },
  ];

  // Track already-live Antigravity pools for transparent skipped chip list
  for (const agyId of ['antigravity', 'antigravity-partner']) {
    const p = state.pools[agyId];
    if (p && isRecentlyLiveVerified(p.verifiedSource, p.lastVerifiedAt, now)) {
      skippedLiveLabels.push(`${p.shortName} (Live CLI)`);
    }
  }

  for (const item of candidatePoolIds) {
    const pool = state.pools[item.id];
    if (!pool || !pool.visible) continue;
    if (pool.limit === 0 && pool.metering !== 'dual_percent') continue;

    if (isRecentlyLiveVerified(pool.verifiedSource, pool.lastVerifiedAt, now)) {
      const srcLabel =
        pool.verifiedSource === 'google_oauth'
          ? 'Drive API'
          : pool.verifiedSource === 'extension_live'
            ? 'Extension'
            : 'Live';
      skippedLiveLabels.push(`${pool.shortName} (${srcLabel})`);
      continue;
    }

    gaps.push({
      id: `pool:${pool.id}`,
      category: 'pools',
      label: item.label,
      detail: `Manual estimate — verify via Chrome/Mariner tab or attached screenshot`,
      canVerifyViaGmail: item.canGmail,
      requiresTabOrScreenshot: true,
    });
  }

  return { gaps, skippedLiveLabels };
}

/**
 * Generates a tightly scoped, anti-hallucination prompt for the user's personal Gemini
 * (`gemini.google.com`) covering ONLY the selected missing dashboard gaps.
 */
export function buildGeminiSelfAuditPrompt(
  state: DashboardState,
  selectedGapIds: string[],
  options: { includeMarinerInstructions?: boolean } = {},
  now: Date = new Date()
): string {
  const selected = new Set(selectedGapIds);
  const currentMonth = getMonthString(now);
  const wantPlan = selected.has('plan_billing');
  const wantCredits = selected.has('cloud_credits');
  const wantPerks = selected.has('perks');
  const wantPools = selectedGapIds
    .filter((id) => id.startsWith('pool:'))
    .map((id) => id.replace(/^pool:/, ''));

  const eligiblePerks = state.perks
    .filter(
      (p) =>
        isTierAtLeast(state.selectedTier, p.minTier) &&
        p.id !== 'perk-claim-cloud' &&
        p.id !== 'perk-sweep-flow'
    )
    .map((p) => p.id);

  const schemaExample: Record<string, unknown> = {
    schema: 'pooldeck_self_audit_v1',
    verifiedAt: now.toISOString().slice(0, 10),
  };

  const instructions: string[] = [];

  if (wantPlan) {
    instructions.push(
      '- Search @Gmail for my latest "Google One" / "Google AI Pro" / "Google AI Ultra" billing receipt to confirm my exact plan tier (`free` | `ai_plus` | `ai_pro` | `ai_ultra_5x` | `ai_ultra_20x`), monthly price (USD), and renewal day of the month (1-31).'
    );
    schemaExample.plan = {
      tierId: null,
      billingDayOfMonth: null,
      monthlyPriceUsd: null,
      evidence: null,
    };
  }

  if (wantCredits) {
    instructions.push(
      `- Search @Gmail (last 12 months) for "Google Cloud" credits, "AI Studio" credits, or "Google Developer Program" benefit confirmation emails to check whether my ${currentMonth} monthly credit grant is claimed and list any confirmed grant months.`
    );
    schemaExample.cloudCreditClaims = [
      {
        grantMonth: currentMonth,
        grantedUsd: null,
        claimed: null,
        evidence: null,
      },
    ];
  }

  if (wantPerks && eligiblePerks.length > 0) {
    instructions.push(
      `- Search @Gmail for activation/renewal confirmations for these bundled perks (${eligiblePerks.join(', ')}): YouTube Premium, Google Home / Nest Aware, Fitbit / Health Premium, or Google One Family Sharing.`
    );
    const perksObj: Record<string, { active: null; evidence: null }> = {};
    for (const pid of eligiblePerks) {
      perksObj[pid] = { active: null, evidence: null };
    }
    schemaExample.perks = perksObj;
  }

  if (wantPools.length > 0) {
    const poolHints: Record<string, string> = {
      'google-one-storage': '`google-one-storage` (usedGb, limitGb from one.google.com/storage)',
      'google-flow': '`google-flow` (remaining, limit from labs.google/fx/tools/flow)',
      jules: '`jules` (used, limit daily tasks from jules.google.com)',
      'gemini-app': '`gemini-app` (primaryRemainingPct 0-100 if shown in Usage limits)',
      notebooklm: '`notebooklm` (used, limit daily overviews from notebooklm.google.com)',
    };
    const poolList = wantPools.map((id) => poolHints[id] || id).join('; ');
    if (options.includeMarinerInstructions) {
      instructions.push(
        `- If you can inspect my open tabs (Gemini in Chrome / Project Mariner) OR if I attach screenshots below, read these live balances: ${poolList}. Otherwise set them to null.`
      );
    } else {
      instructions.push(
        `- Only if I attach screenshots below (or you have direct verified account info), fill these pool balances: ${poolList}. Otherwise set every unknown pool field to null.`
      );
    }

    const poolsSchema: Record<string, unknown> = {};
    for (const pid of wantPools) {
      if (pid === 'gemini-app') {
        poolsSchema[pid] = { primaryRemainingPct: null, evidence: null };
      } else if (pid === 'google-one-storage') {
        poolsSchema[pid] = { usedGb: null, limitGb: null, evidence: null };
      } else {
        poolsSchema[pid] = { remaining: null, used: null, limit: null, evidence: null };
      }
    }
    schemaExample.pools = poolsSchema;
  }

  return [
    'Help me fill missing verified data in my local PoolDeck dashboard.',
    '',
    '### What to Check',
    ...instructions,
    '',
    '### STRICT ACCURACY RULES (IMPORTANT)',
    '1. NEVER guess, estimate, or invent any number, date, or claim status.',
    '2. If you cannot verify a field directly from my @Gmail receipts, @Google Drive, open tabs, or attached screenshots, output `null` for that field.',
    '3. For every non-null field, include a concise `evidence` string citing the exact source (e.g. `Gmail receipt "Google One" dated 2026-11-15` or `Attached Flow screenshot`).',
    '4. Return a single fenced ```json``` code block matching the exact schema below so I can paste it straight into PoolDeck:',
    '',
    '```json',
    JSON.stringify(schemaExample, null, 2),
    '```',
  ].join('\n');
}

function extractJsonBlock(rawText: string): string {
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = rawText.indexOf('{');
  const lastBrace = rawText.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return rawText.slice(firstBrace, lastBrace + 1).trim();
  }
  return rawText.trim();
}

function cleanEvidence(raw: unknown, fallback = 'Reported by personal Gemini'): string {
  if (typeof raw === 'string' && raw.trim()) return raw.trim().slice(0, 160);
  return fallback;
}

/**
 * Parses and strictly bounds-checks a pasted reply from personal Gemini (`pooldeck_self_audit_v1`),
 * ignoring all `null` fields and flagging out-of-range/invalid fields cleanly as warnings.
 */
export function parseGeminiSelfAuditReply(
  rawText: string,
  state: DashboardState
): ParsedSelfAuditResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Paste your personal Gemini reply first.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJsonBlock(trimmed));
  } catch {
    throw new Error(
      'Could not find a valid JSON block in the pasted reply. Make sure Gemini returned the ```json``` block.'
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Expected a JSON object matching `pooldeck_self_audit_v1`.');
  }

  const root = parsed as Record<string, unknown>;
  const proposals: SelfAuditProposalItem[] = [];
  const warnings: string[] = [];
  const evidenceNotes: string[] = [];
  const spec = PLAN_TIERS[state.selectedTier];

  // 1. Plan & Billing
  if (root.plan && typeof root.plan === 'object') {
    const plan = root.plan as Record<string, unknown>;
    const ev = cleanEvidence(plan.evidence, 'Verified from Google One receipt');

    if (plan.tierId !== null && plan.tierId !== undefined) {
      if (typeof plan.tierId === 'string' && VALID_TIER_IDS.has(plan.tierId as PlanTierId)) {
        const tierId = plan.tierId as PlanTierId;
        if (tierId !== state.selectedTier) {
          proposals.push({
            id: 'prop-plan-tier',
            category: 'plan_billing',
            fieldLabel: 'Subscription Tier',
            currentDisplay: spec.name,
            proposedDisplay: PLAN_TIERS[tierId].name,
            evidence: ev,
            patch: { kind: 'plan_tier', tierId },
          });
        }
      } else {
        warnings.push(`Ignored unrecognized plan.tierId ("${String(plan.tierId)}").`);
      }
    }

    if (plan.billingDayOfMonth !== null && plan.billingDayOfMonth !== undefined) {
      const day = Number(plan.billingDayOfMonth);
      if (Number.isInteger(day) && day >= 1 && day <= 31) {
        if (day !== state.billingDayOfMonth) {
          proposals.push({
            id: 'prop-billing-day',
            category: 'plan_billing',
            fieldLabel: 'Billing Renewal Day',
            currentDisplay: `Day ${state.billingDayOfMonth}`,
            proposedDisplay: `Day ${day}`,
            evidence: ev,
            patch: { kind: 'billing_day', billingDayOfMonth: day },
          });
        }
      } else {
        warnings.push(`Ignored out-of-range billingDayOfMonth (${String(plan.billingDayOfMonth)}).`);
      }
    }

    if (plan.monthlyPriceUsd !== null && plan.monthlyPriceUsd !== undefined) {
      const price = Number(plan.monthlyPriceUsd);
      if (Number.isFinite(price) && price >= 0 && price <= 1000) {
        const rounded = Math.round(price * 100) / 100;
        proposals.push({
          id: 'prop-monthly-price',
          category: 'plan_billing',
          fieldLabel: 'Actual Monthly Price',
          currentDisplay:
            state.customMonthlyPriceUsd !== null
              ? `$${state.customMonthlyPriceUsd.toFixed(2)}/mo`
              : `$${spec.monthlyPriceUsd.toFixed(2)}/mo (default)`,
          proposedDisplay: `$${rounded.toFixed(2)}/mo`,
          evidence: ev,
          patch: { kind: 'monthly_price', customMonthlyPriceUsd: rounded },
        });
      } else {
        warnings.push(`Ignored invalid monthlyPriceUsd (${String(plan.monthlyPriceUsd)}).`);
      }
    }
  }

  // 2. Cloud Credit Claims
  if (Array.isArray(root.cloudCreditClaims)) {
    for (const rawItem of root.cloudCreditClaims) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as Record<string, unknown>;
      if (item.claimed === null || item.claimed === undefined) continue;
      if (typeof item.claimed !== 'boolean') {
        warnings.push(`Ignored non-boolean claimed value for ${String(item.grantMonth)}.`);
        continue;
      }
      const month = typeof item.grantMonth === 'string' ? item.grantMonth.trim() : '';
      if (!/^\d{4}-\d{2}$/.test(month)) {
        warnings.push(`Ignored invalid grantMonth "${month}".`);
        continue;
      }
      const grantedUsd =
        typeof item.grantedUsd === 'number' && Number.isFinite(item.grantedUsd) && item.grantedUsd > 0 && item.grantedUsd <= 2000
          ? Math.round(item.grantedUsd * 100) / 100
          : spec.cloudMonthlyCreditUsd || 10;

      const existing = state.creditTranches.find((t) => t.grantMonth === month && t.source === 'monthly_grant');
      const currentStatus = existing
        ? existing.claimed
          ? `Claimed ($${existing.grantedUsd})`
          : `Unclaimed ($${existing.grantedUsd})`
        : 'Not logged';

      proposals.push({
        id: `prop-credit-${month}`,
        category: 'cloud_credits',
        fieldLabel: `Cloud Credit Grant (${month})`,
        currentDisplay: currentStatus,
        proposedDisplay: item.claimed ? `Claimed ($${grantedUsd})` : `Unclaimed ($${grantedUsd})`,
        evidence: cleanEvidence(item.evidence, 'Verified from Gmail credit email'),
        patch: {
          kind: 'cloud_credit_claim',
          grantMonth: month,
          grantedUsd,
          claimed: item.claimed,
        },
      });
    }
  }

  // 3. Bundled Perks
  if (root.perks && typeof root.perks === 'object' && !Array.isArray(root.perks)) {
    const perkMap = new Map(state.perks.map((p) => [p.id, p]));
    for (const [perkId, rawVal] of Object.entries(root.perks as Record<string, unknown>)) {
      const perk = perkMap.get(perkId);
      if (!perk || !rawVal || typeof rawVal !== 'object') continue;
      const entry = rawVal as Record<string, unknown>;
      if (typeof entry.active !== 'boolean') continue;

      proposals.push({
        id: `prop-perk-${perkId}`,
        category: 'perks',
        fieldLabel: perk.title,
        currentDisplay: perk.completed ? 'Confirmed active' : 'Unverified / Inactive',
        proposedDisplay: entry.active ? 'Verified Active' : 'Confirmed Inactive',
        evidence: cleanEvidence(entry.evidence, 'Verified from Gmail perk email'),
        patch: { kind: 'perk_status', perkId, active: entry.active },
      });
    }
  }

  // 4. Pool Balances
  if (root.pools && typeof root.pools === 'object' && !Array.isArray(root.pools)) {
    for (const [poolId, rawVal] of Object.entries(root.pools as Record<string, unknown>)) {
      const pool = state.pools[poolId];
      if (!pool || !rawVal || typeof rawVal !== 'object') continue;
      const entry = rawVal as Record<string, unknown>;
      const ev = cleanEvidence(entry.evidence, 'Verified via Gemini account check');

      if (pool.metering === 'dual_percent') {
        if (entry.primaryRemainingPct === null || entry.primaryRemainingPct === undefined) continue;
        const pct = Number(entry.primaryRemainingPct);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
          warnings.push(`Ignored out-of-range percentage for ${pool.shortName} (${String(entry.primaryRemainingPct)}).`);
          continue;
        }
        const wkRaw = entry.weeklyRemainingPct;
        const wk =
          wkRaw !== null && wkRaw !== undefined && Number.isFinite(Number(wkRaw)) && Number(wkRaw) >= 0 && Number(wkRaw) <= 100
            ? Math.round(Number(wkRaw))
            : undefined;
        proposals.push({
          id: `prop-pool-${poolId}`,
          category: 'pools',
          fieldLabel: pool.name,
          currentDisplay: `${pool.primaryRemainingPct}% 5h`,
          proposedDisplay:
            wk !== undefined ? `${Math.round(pct)}% 5h · ${wk}% wk` : `${Math.round(pct)}% 5h`,
          evidence: ev,
          patch: {
            kind: 'pool_percent',
            poolId,
            primaryRemainingPct: Math.round(pct),
            weeklyRemainingPct: wk,
          },
        });
        continue;
      }

      if (pool.metering === 'storage_gb') {
        if (entry.usedGb === null || entry.usedGb === undefined) continue;
        const usedGb = Number(entry.usedGb);
        const limitGb =
          entry.limitGb !== null && entry.limitGb !== undefined ? Number(entry.limitGb) : undefined;
        if (!Number.isFinite(usedGb) || usedGb < 0 || usedGb > 100_000) {
          warnings.push(`Ignored out-of-range storage usedGb (${String(entry.usedGb)}).`);
          continue;
        }
        const validLimit =
          limitGb !== undefined && Number.isFinite(limitGb) && limitGb > 0 && limitGb <= 100_000
            ? Math.round(limitGb * 10) / 10
            : undefined;
        proposals.push({
          id: `prop-pool-${poolId}`,
          category: 'pools',
          fieldLabel: pool.name,
          currentDisplay: `${formatGb(pool.used)} / ${formatGb(pool.limit)}`,
          proposedDisplay: `${formatGb(usedGb)} / ${formatGb(validLimit ?? pool.limit)}`,
          evidence: ev,
          patch: {
            kind: 'pool_numeric',
            poolId,
            used: Math.round(usedGb * 10) / 10,
            limit: validLimit,
          },
        });
        continue;
      }

      // Numeric pools (Flow, Jules, NotebookLM)
      const rem = entry.remaining !== null && entry.remaining !== undefined ? Number(entry.remaining) : undefined;
      const used = entry.used !== null && entry.used !== undefined ? Number(entry.used) : undefined;
      const limit = entry.limit !== null && entry.limit !== undefined ? Number(entry.limit) : undefined;
      if (rem === undefined && used === undefined) continue;

      const maxBound = poolId === 'google-flow' ? 250_000 : 10_000;
      if ((rem !== undefined && (!Number.isFinite(rem) || rem < 0 || rem > maxBound)) ||
          (used !== undefined && (!Number.isFinite(used) || used < 0 || used > maxBound))) {
        warnings.push(`Ignored out-of-range value for ${pool.shortName}.`);
        continue;
      }
      const validLimit =
        limit !== undefined && Number.isFinite(limit) && limit > 0 && limit <= maxBound
          ? Math.round(limit)
          : undefined;
      const effLimit = validLimit ?? pool.limit;
      const resolvedUsed =
        used !== undefined ? Math.round(used) : Math.max(0, effLimit - Math.round(rem!));
      const resolvedRem = Math.max(0, effLimit - resolvedUsed);

      proposals.push({
        id: `prop-pool-${poolId}`,
        category: 'pools',
        fieldLabel: pool.name,
        currentDisplay: `${Math.max(0, Math.round(pool.limit - pool.used)).toLocaleString()} / ${pool.limit.toLocaleString()} ${pool.unit}`,
        proposedDisplay: `${resolvedRem.toLocaleString()} / ${effLimit.toLocaleString()} ${pool.unit} left`,
        evidence: ev,
        patch: {
          kind: 'pool_numeric',
          poolId,
          used: resolvedUsed,
          remaining: resolvedRem,
          limit: validLimit,
        },
      });
    }
  }

  if (Array.isArray(root.evidenceNotes)) {
    for (const note of root.evidenceNotes) {
      if (typeof note === 'string' && note.trim()) {
        evidenceNotes.push(note.trim().slice(0, 180));
      }
    }
  }

  return { proposals, warnings, evidenceNotes };
}
