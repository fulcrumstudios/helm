import { PLAN_TIERS } from '../data/plans';
import type { DashboardState, UsageSnapshotPoint } from '../types/dashboard';
import { diagnoseCreditBillingHealth } from './creditDiagnostic';
import { calculatePlanRoi, computeCreditSummary } from './creditLedger';
import { analyzeFamilyGroupValue } from './familyValue';
import { evaluateSubscriptionVerdict } from './subscriptionVerdict';
import { buildSnapshotPoint } from './usageHistory';

export type HistoryRange = '7d' | '30d' | 'all';

export type HistorySeriesId =
  | 'agyGeminiWk'
  | 'agyPartnerWk'
  | 'flowRemainingPct'
  | 'cloudBalancePct';

export interface HistoryChartPoint {
  timestamp: string;
  shortDateLabel: string;
  agyGeminiWk: number;
  agyPartnerWk: number;
  agyGemini5h: number;
  flowRemaining: number;
  flowRemainingPct: number;
  cloudBalanceUsd: number;
  cloudBalancePct: number;
}

export interface MultiPoolChartModel {
  range: HistoryRange;
  points: HistoryChartPoint[];
  rawSnapshotCount: number;
  isSparseHistory: boolean;
  cloudScaleMaxUsd: number;
  flowLimit: number;
  summary: {
    agyGeminiDeltaPct: number;
    agyPartnerDeltaPct: number;
    flowDeltaCredits: number;
    cloudDeltaUsd: number;
    spanLabel: string;
  };
}

export interface HistorySeriesMeta {
  id: HistorySeriesId;
  label: string;
  stroke: string;
  dotClass: string;
  dashed?: boolean;
}

export const HISTORY_SERIES_META: HistorySeriesMeta[] = [
  {
    id: 'agyGeminiWk',
    label: 'AGY Gemini wk %',
    stroke: '#3B82F6',
    dotClass: 'bg-blue-500',
  },
  {
    id: 'agyPartnerWk',
    label: 'AGY Claude/GPT wk %',
    stroke: '#A78BFA',
    dotClass: 'bg-violet-400',
    dashed: true,
  },
  {
    id: 'flowRemainingPct',
    label: 'Flow left %',
    stroke: '#F59E0B',
    dotClass: 'bg-amber-500',
  },
  {
    id: 'cloudBalancePct',
    label: 'Cloud Vault $',
    stroke: '#10B981',
    dotClass: 'bg-emerald-500',
  },
];

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(5, 10);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function buildMultiPoolChartModel(
  state: DashboardState,
  range: HistoryRange = '30d',
  now: Date = new Date()
): MultiPoolChartModel {
  const history = Array.isArray(state.usageHistory) ? state.usageHistory : [];
  const nowMs = now.getTime();
  const rangeDays = range === '7d' ? 7 : range === '30d' ? 30 : null;
  const cutoffMs = rangeDays !== null ? nowMs - rangeDays * 24 * 3600 * 1000 : -Infinity;

  const filtered: UsageSnapshotPoint[] = history
    .filter((pt) => {
      const ts = Date.parse(pt.timestamp);
      return Number.isFinite(ts) && ts >= cutoffMs && ts <= nowMs + 60_000;
    })
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const rawSnapshotCount = filtered.length;
  const liveNowPoint = buildSnapshotPoint(state, now);

  // Append a live anchor if there are no points or latest recorded snapshot is older than 15 minutes
  const combined: UsageSnapshotPoint[] = [...filtered];
  if (combined.length === 0) {
    combined.push(liveNowPoint);
  } else {
    const lastTs = Date.parse(combined[combined.length - 1].timestamp);
    if (nowMs - lastTs > 15 * 60_000) {
      combined.push(liveNowPoint);
    }
  }

  const spec = PLAN_TIERS[state.selectedTier];
  const flowPool = state.pools['google-flow'];
  const flowLimit = Math.max(
    1,
    flowPool?.limit || spec.flowMonthlyCredits || Math.max(...combined.map((p) => p.flowRemaining), 1)
  );
  const hasFlowPool = (flowPool?.limit ?? spec.flowMonthlyCredits) > 0;

  const maxObservedCloud = Math.max(
    ...combined.map((p) => p.cloudBalanceUsd),
    spec.cloudMonthlyCreditUsd || 0,
    10
  );
  // Round ceiling up to nearest $25 for clean visual scaling
  const cloudScaleMaxUsd = Math.max(25, Math.ceil(maxObservedCloud / 25) * 25);

  const points: HistoryChartPoint[] = combined.map((pt) => ({
    timestamp: pt.timestamp,
    shortDateLabel: formatShortDate(pt.timestamp),
    agyGeminiWk: clampPct(pt.agyGeminiWk),
    agyPartnerWk: clampPct(pt.agyPartnerWk),
    agyGemini5h: clampPct(pt.agyGemini5h),
    flowRemaining: Math.max(0, Math.round(pt.flowRemaining)),
    flowRemainingPct: hasFlowPool ? clampPct((pt.flowRemaining / flowLimit) * 100) : 0,
    cloudBalanceUsd: Math.round(pt.cloudBalanceUsd * 100) / 100,
    cloudBalancePct: clampPct((pt.cloudBalanceUsd / cloudScaleMaxUsd) * 100),
  }));

  const first = points[0];
  const last = points[points.length - 1];
  const spanDays =
    points.length >= 2
      ? Math.max(
          0,
          Math.round((Date.parse(last.timestamp) - Date.parse(first.timestamp)) / (24 * 3600 * 1000))
        )
      : 0;

  const spanLabel =
    rawSnapshotCount < 2
      ? 'Live baseline'
      : spanDays === 0
        ? 'Today'
        : `${first.shortDateLabel} – ${last.shortDateLabel} (${spanDays}d)`;

  return {
    range,
    points,
    rawSnapshotCount,
    isSparseHistory: rawSnapshotCount < 3,
    cloudScaleMaxUsd,
    flowLimit: hasFlowPool ? flowLimit : 0,
    summary: {
      agyGeminiDeltaPct: last.agyGeminiWk - first.agyGeminiWk,
      agyPartnerDeltaPct: last.agyPartnerWk - first.agyPartnerWk,
      flowDeltaCredits: last.flowRemaining - first.flowRemaining,
      cloudDeltaUsd: Math.round((last.cloudBalanceUsd - first.cloudBalanceUsd) * 100) / 100,
      spanLabel,
    },
  };
}

export function formatMonthlyDigestMarkdown(
  state: DashboardState,
  now: Date = new Date()
): string {
  const spec = PLAN_TIERS[state.selectedTier];
  const vault = computeCreditSummary(state.creditTranches, now);
  const roi = calculatePlanRoi(state, now);
  const verdict = evaluateSubscriptionVerdict(state, now);
  const diag = diagnoseCreditBillingHealth(state, now);
  const family = analyzeFamilyGroupValue(state);
  const chart30 = buildMultiPoolChartModel(state, '30d', now);
  const perPersonCostUsd =
    family.filledSeats > 0 ? roi.effectiveMonthlyCostUsd / family.filledSeats : roi.effectiveMonthlyCostUsd;

  const dateStr = now.toISOString().slice(0, 10);
  const agy = state.pools['antigravity'];
  const partner = state.pools['antigravity-partner'];
  const gem = state.pools['gemini-app'];
  const flow = state.pools['google-flow'];
  const jules = state.pools['jules'];
  const storage = state.pools['google-one-storage'];

  const flowRemaining = flow ? Math.max(0, Math.round(flow.limit - flow.used)) : 0;
  const activePerks = state.perks.filter((p) => p.completed);

  const billingSummary =
    diag.billingMode === 'prepay_ai_studio'
      ? `AI Studio Prepay (${
          diag.prepayBalanceUsd !== null
            ? `${diag.prepayBalanceUsd < 0 ? '-' : ''}$${Math.abs(diag.prepayBalanceUsd).toFixed(2)} buffer`
            : 'balance unset'
        })`
      : diag.billingMode === 'postpay_gcp'
        ? 'Postpay GCP Billing'
        : 'Unspecified';

  const lines: string[] = [
    `# PoolDeck Monthly AI Subscription Digest (${dateStr})`,
    '',
    `- **Plan:** ${spec.name} ($${roi.effectiveMonthlyCostUsd.toFixed(2)}/mo · billing day ${state.billingDayOfMonth})`,
    `- **30-Day Verdict:** **${verdict.headline}** (${verdict.coveragePct}% realized coverage · $${verdict.realizedMonthlyValueUsd.toFixed(2)}/mo value)`,
    `- **Cloud Billing Health:** ${billingSummary} · $${vault.activeBalanceUsd.toFixed(2)} active promo credits${
      vault.unclaimedUsd > 0 ? ` (+$${vault.unclaimedUsd.toFixed(0)} unclaimed)` : ''
    }`,
    '',
    '## Live Pool Snapshot',
    '',
    '| Pool | Remaining | Cadence / Notes |',
    '| --- | --- | --- |',
    `| Antigravity · Gemini Models | ${agy?.primaryRemainingPct ?? 100}% 5h · ${agy?.weeklyRemainingPct ?? 100}% wk | Rolling 5h + weekly |`,
    `| Antigravity · Claude & GPT | ${partner?.primaryRemainingPct ?? 100}% 5h · ${partner?.weeklyRemainingPct ?? 100}% wk | Independent partner pool |`,
    `| Gemini App & Web | ${gem?.primaryRemainingPct ?? 100}% 5h · ${gem?.weeklyRemainingPct ?? 100}% wk | Consumer app & Deep Research |`,
    `| Google Flow Credits | ${flowRemaining.toLocaleString()} / ${(flow?.limit ?? 0).toLocaleString()} cr | Resets monthly on day ${state.billingDayOfMonth} |`,
    `| Cloud / AI Studio Vault | $${vault.activeBalanceUsd.toFixed(2)} active | 12-month FIFO stack ($${vault.expiringSoonUsd.toFixed(2)} expiring <60d) |`,
    `| Jules Async Coding | ${Math.max(0, (jules?.limit ?? 0) - (jules?.used ?? 0))} / ${jules?.limit ?? 0} tasks left | Winds down Dec 31, 2026 |`,
    `| Google One Storage | ${(storage?.used ?? 0).toFixed(1)} GB / ${((storage?.limit ?? 0) / 1024).toFixed(1)} TB | Persistent family storage |`,
    '',
    '## 30-Day History Summary',
    '',
    `- **Snapshots Recorded (30d):** ${chart30.rawSnapshotCount} (${chart30.summary.spanLabel})`,
    `- **AGY Gemini Weekly Change:** ${chart30.summary.agyGeminiDeltaPct >= 0 ? '+' : ''}${chart30.summary.agyGeminiDeltaPct}%`,
    `- **AGY Claude/GPT Weekly Change:** ${chart30.summary.agyPartnerDeltaPct >= 0 ? '+' : ''}${chart30.summary.agyPartnerDeltaPct}%`,
    `- **Flow Credits Net Change:** ${chart30.summary.flowDeltaCredits >= 0 ? '+' : ''}${chart30.summary.flowDeltaCredits.toLocaleString()} cr`,
    `- **Cloud Vault Net Change:** ${chart30.summary.cloudDeltaUsd >= 0 ? '+' : '-'}$${Math.abs(chart30.summary.cloudDeltaUsd).toFixed(2)}`,
    '',
    '## Perks & Family Value',
    '',
    `- **Activated Perks (${activePerks.length}/${state.perks.length}):** ${
      activePerks.length > 0 ? activePerks.map((p) => p.title).join(', ') : 'None verified yet'
    }`,
    `- **Family Seats:** ${family.filledSeats}/${family.totalSeats} filled ($${perPersonCostUsd.toFixed(2)}/person/mo${
      family.openSeats > 0 ? ` · ${family.openSeats} open seats` : ''
    })`,
    '',
    '_Generated locally by PoolDeck — zero API keys or private credentials included._',
  ];

  return lines.join('\n');
}

export function downloadMarkdownDigest(markdown: string, now: Date = new Date()): void {
  const ym = now.toISOString().slice(0, 7);
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pooldeck-digest-${ym}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
