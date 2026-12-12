import { useMemo, useState } from 'react';
import { DollarSign, Layers, Sparkles } from 'lucide-react';
import { PLAN_TIERS } from '../data/plans';
import type { DashboardState, PlanTierId, ValueDisplayMode } from '../types/dashboard';
import {
  computePlanApiValueSummary,
  formatUsdWhole,
} from '../utils/apiValueEstimator';

interface ApiValueShowcaseCardProps {
  state: DashboardState;
  now: Date;
  valueDisplayMode: ValueDisplayMode;
  onToggleValueDisplayMode: () => void;
}

const COMPARE_TIERS: PlanTierId[] = ['ai_plus', 'ai_pro', 'ai_ultra_5x', 'ai_ultra_20x'];

const BAR_GRADIENTS: Record<string, { track: string; fill: string; text: string }> = {
  blue: {
    track: 'bg-blue-500/20 border-blue-500/30',
    fill: 'bg-blue-500',
    text: 'text-blue-500 dark:text-blue-400',
  },
  emerald: {
    track: 'bg-emerald-500/20 border-emerald-500/30',
    fill: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
  },
  violet: {
    track: 'bg-violet-500/20 border-violet-500/30',
    fill: 'bg-violet-500',
    text: 'text-violet-600 dark:text-violet-400',
  },
  amber: {
    track: 'bg-amber-500/20 border-amber-500/30',
    fill: 'bg-amber-500',
    text: 'text-amber-600 dark:text-amber-400',
  },
  rose: {
    track: 'bg-rose-500/20 border-rose-500/30',
    fill: 'bg-rose-500',
    text: 'text-rose-500 dark:text-rose-400',
  },
};

export function ApiValueShowcaseCard({
  state,
  now,
  valueDisplayMode,
  onToggleValueDisplayMode,
}: ApiValueShowcaseCardProps) {
  const [inspectTier, setInspectTier] = useState<PlanTierId | null>(null);
  const activeTier = inspectTier ?? state.selectedTier;
  const isViewingOwnTier = activeTier === state.selectedTier;

  const summary = useMemo(
    () =>
      computePlanApiValueSummary(
        state,
        now,
        isViewingOwnTier ? undefined : activeTier
      ),
    [state, now, isViewingOwnTier, activeTier]
  );

  const maxPoolCeiling = Math.max(
    1,
    ...summary.poolBreakdowns.map((b) => b.monthlyCeilingUsd)
  );

  const priceDisplay =
    summary.monthlyPlanPriceUsd > 0
      ? `$${summary.monthlyPlanPriceUsd.toFixed(2)}/mo`
      : '$0/mo';

  return (
    <section
      className="surface-card rounded-2xl p-5 space-y-4 border border-amber-500/25"
      aria-label="What Your Subscription Buys at API List Prices"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-500">
            <DollarSign className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-ink">
                What {priceDisplay} Actually Buys at API List Prices
              </h2>
              {summary.totalCeilingMultiplier > 0 && (
                <span className="rounded-full bg-amber-500/15 border border-amber-500/35 px-2.5 py-0.5 font-mono-tabular text-[11px] font-extrabold text-amber-600 dark:text-amber-300">
                  {summary.totalCeilingMultiplier.toFixed(1)}x Value Ceiling
                </span>
              )}
            </div>
            <p className="text-xs text-ink-secondary mt-0.5">
              Benchmarked to SemiAnalysis&apos;s 2026 API-list-price compute ceiling (
              <strong className="text-ink">
                {formatUsdWhole(summary.semiAnalysisGeminiComputeUsd)}/mo
              </strong>
              {summary.semiAnalysisMultiplier > 0
                ? ` · ${summary.semiAnalysisMultiplier.toFixed(1)}x`
                : ''}{' '}
              for Gemini 4 Neon compute alone) — plus your separate Claude/GPT, Flow, Cloud $, storage &amp; perk pools.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 sm:shrink-0">
          <button
            type="button"
            onClick={onToggleValueDisplayMode}
            aria-pressed={valueDisplayMode === 'api_value'}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              valueDisplayMode === 'api_value'
                ? 'border-emerald-500/45 bg-emerald-600 text-white shadow-sm shadow-emerald-600/25 hover:bg-emerald-500'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {valueDisplayMode === 'api_value'
              ? 'API $ Badges ON (Deck)'
              : 'Show API $ on Pool Deck'}
          </button>
        </div>
      </div>

      {/* Interactive Tier Comparison Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Compare Google AI plan API value ceilings"
        >
          {COMPARE_TIERS.map((tid) => {
            const spec = PLAN_TIERS[tid];
            const active = activeTier === tid;
            const isMine = tid === state.selectedTier;
            return (
              <button
                key={tid}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setInspectTier(tid === state.selectedTier ? null : tid)}
                className={`rounded-xl px-2.5 py-1 text-[11px] font-bold transition cursor-pointer border ${
                  active
                    ? 'border-blue-500 bg-blue-600 text-white shadow-sm'
                    : 'border-hairline surface-elevated text-ink-secondary hover:text-ink hover:border-strong'
                }`}
              >
                {spec.shortName} (${spec.monthlyPriceUsd.toFixed(0)})
                {isMine && (
                  <span
                    className={`ml-1 rounded px-1 py-0.2 text-[9px] ${
                      active ? 'bg-white/20 text-white' : 'bg-blue-500/15 text-blue-500'
                    }`}
                  >
                    Yours
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <span className="text-[11px] text-ink-muted inline-flex items-center gap-1">
          <Layers className="h-3.5 w-3.5" />
          {summary.activePoolCount} value pools bundled
        </span>
      </div>

      {/* 3 Headline Value Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            Total Included Monthly Value
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono-tabular text-2xl font-extrabold text-ink">
              {formatUsdWhole(summary.totalIncludedMonthlyCeilingUsd)}
            </span>
            <span className="text-xs text-ink-muted">/mo</span>
          </div>
          <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 mt-1">
            {summary.totalCeilingMultiplier > 0
              ? `${summary.totalCeilingMultiplier.toFixed(1)}x your ${priceDisplay} subscription`
              : 'Free tier included capacity'}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            {isViewingOwnTier ? 'Your Live API Value Pace' : 'Gemini 4 Neon Compute Anchor'}
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono-tabular text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
              {isViewingOwnTier
                ? `~${formatUsdWhole(summary.realizedMonthlyPaceUsd)}`
                : formatUsdWhole(summary.semiAnalysisGeminiComputeUsd)}
            </span>
            <span className="text-xs text-ink-muted">/mo</span>
          </div>
          <div className="text-[11px] text-ink-secondary mt-1">
            {isViewingOwnTier
              ? summary.realizedMultiplier > 0
                ? `${summary.realizedMultiplier.toFixed(1)}x plan price realized at current burn`
                : 'Log or sync usage to track your realized multiplier'
              : `${summary.semiAnalysisMultiplier.toFixed(1)}x price in Gemini compute alone (SemiAnalysis)`}
          </div>
        </div>

        <div className="rounded-2xl surface-elevated border border-hairline p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            {isViewingOwnTier ? 'Untapped Value Still Ready' : 'Non-Gemini Bundled Extras'}
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono-tabular text-2xl font-extrabold text-blue-600 dark:text-blue-400">
              {isViewingOwnTier
                ? formatUsdWhole(summary.untappedMonthlyValueUsd)
                : formatUsdWhole(summary.otherPoolsMonthlyCeilingUsd)}
            </span>
            <span className="text-xs text-ink-muted">/mo</span>
          </div>
          <div className="text-[11px] text-ink-secondary mt-1">
            {isViewingOwnTier
              ? 'Open headroom across Claude/GPT, Flow, Gemini App & tools'
              : 'Claude/GPT 3P, Flow Veo, Cloud $, Storage, CLI & Perks'}
          </div>
        </div>
      </div>

      {/* SemiAnalysis-Style Horizontal Pool Value Bars */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
          <span>Pool-by-Pool Monthly Value at API List Prices</span>
          {isViewingOwnTier && (
            <span className="inline-flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-500 inline-block" />
                Live Pace Used
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-500/25 border border-amber-500/40 inline-block" />
                Included Ceiling Ready
              </span>
            </span>
          )}
        </div>

        <div className="space-y-2">
          {summary.poolBreakdowns.map((item) => {
            const tone = BAR_GRADIENTS[item.accent] ?? BAR_GRADIENTS.blue;
            // Log-smoothed visual scale so $100 Cloud credits & $150 30TB storage remain legible alongside $6,260 AGY!
            const ceilingPct = Math.max(
              6,
              Math.round((Math.sqrt(item.monthlyCeilingUsd) / Math.sqrt(maxPoolCeiling)) * 100)
            );
            const usedInnerPct =
              item.monthlyCeilingUsd > 0
                ? Math.min(100, Math.round((item.monthlyRunRateUsedUsd / item.monthlyCeilingUsd) * 100))
                : 0;

            return (
              <div
                key={item.poolId}
                className="rounded-xl surface-elevated border border-hairline px-3 py-2.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-ink">{item.poolName}</span>
                    <span className="ml-2 text-[11px] text-ink-muted hidden sm:inline">
                      {item.cardHeadline}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 shrink-0 font-mono-tabular">
                    {isViewingOwnTier && item.monthlyRunRateUsedUsd > 0 && (
                      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        ~{formatUsdWhole(item.monthlyRunRateUsedUsd)}/mo pace
                      </span>
                    )}
                    <span className={`text-xs font-extrabold ${tone.text}`}>
                      {formatUsdWhole(item.monthlyCeilingUsd)}/mo
                    </span>
                  </div>
                </div>

                {/* Proportional Ceiling Bar with Live Used Fill inside */}
                <div className="h-2.5 w-full rounded-full surface-subtle overflow-hidden">
                  <div
                    className={`h-full rounded-full border relative overflow-hidden transition-all duration-300 ${tone.track}`}
                    style={{ width: `${ceilingPct}%` }}
                    title={`${item.poolName}: ${formatUsdWhole(item.monthlyCeilingUsd)}/mo included ceiling (${item.basisNote})`}
                  >
                    {isViewingOwnTier && usedInnerPct > 0 && (
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${tone.fill}`}
                        style={{ width: `${Math.max(4, usedInnerPct)}%` }}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-[10px] text-ink-muted leading-relaxed">
        <strong>Methodology:</strong> {summary.methodologyCitation} Actual realized savings depend on how much of each rolling pool you actively use.
      </p>
    </section>
  );
}
