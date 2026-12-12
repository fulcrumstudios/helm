import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { DashboardState } from '../types/dashboard';
import {
  WORKLOAD_PRESETS,
  getWorkloadPreset,
  simulateWorkloadCost,
  type WorkloadPresetId,
  type WorkloadQuality,
} from '../utils/workloadSimulator';

interface WorkloadSimulatorCardProps {
  state: DashboardState;
  now: Date;
  onAskInChat: (prompt: string) => void;
}

export function WorkloadSimulatorCard({
  state,
  now,
  onAskInChat,
}: WorkloadSimulatorCardProps) {
  const [presetId, setPresetId] = useState<WorkloadPresetId>('veo-clips');
  const [qty, setQty] = useState<number>(() => getWorkloadPreset('veo-clips').defaultQty);
  const [quality, setQuality] = useState<WorkloadQuality>('standard');

  const handleSelectPreset = (nextId: WorkloadPresetId) => {
    setPresetId(nextId);
    setQty(getWorkloadPreset(nextId).defaultQty);
  };

  const result = useMemo(
    () => simulateWorkloadCost(state, presetId, qty, quality, now),
    [state, presetId, qty, quality, now]
  );

  const handleAskGemini = () => {
    const winnerText = result.winner
      ? `PoolDeck's simulator recommends ${result.winner.poolName} (${result.winner.costDisplay}: ${result.winner.beforeDisplay} -> ${result.winner.afterDisplay}).`
      : 'All candidate pools look tight or blocked right now.';
    onAskInChat(
      `Before I run ${result.qty} ${result.preset.unitLabel} of "${result.preset.label}" (${
        result.quality === 'hq' ? result.preset.hqLabel : result.preset.standardLabel
      }), ${winnerText} Give me the fastest exact workflow steps or CLI flags to run this cleanly without hitting quota walls.`
    );
  };

  return (
    <section
      className="surface-card rounded-2xl p-5 space-y-4"
      aria-label="Before You Run Workload Cost Simulator"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 border border-amber-500/25 text-amber-500">
            <Calculator className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-ink">
                &ldquo;Before You Run&rdquo; Workload Cost Simulator
              </h2>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                Live Pool Math
              </span>
            </div>
            <p className="text-xs text-ink-secondary mt-0.5">
              Compare Flow credits, your 12-month Cloud promo stack, and 5h/daily quotas side-by-side before kicking off a heavy run.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 sm:shrink-0">
          {result.winner && (
            <a
              href={result.winner.officialUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-500 transition"
            >
              Open {result.winner.shortName}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={handleAskGemini}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5 text-blue-500" />
            Ask Gemini
          </button>
        </div>
      </div>

      {/* Workload Preset Pills */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Workload presets">
        {WORKLOAD_PRESETS.map((preset) => {
          const active = preset.id === presetId;
          return (
            <button
              key={preset.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectPreset(preset.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer border ${
                active
                  ? 'border-blue-500 bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                  : 'border-hairline surface-elevated text-ink-secondary hover:text-ink hover:border-strong'
              }`}
            >
              {preset.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Controls Bar: Slider + Quality Switch */}
      <div className="rounded-2xl surface-elevated border border-hairline p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center">
        <div className="lg:col-span-7 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="workload-sim-qty" className="font-semibold text-ink">
              {result.preset.label}
            </label>
            <span className="rounded-lg surface-card border border-hairline px-2.5 py-0.5 font-mono-tabular font-bold text-blue-600 dark:text-blue-400">
              {result.qty} {result.preset.unitLabel}
            </span>
          </div>
          <input
            id="workload-sim-qty"
            name="workloadSimQty"
            type="range"
            min={result.preset.minQty}
            max={result.preset.maxQty}
            step={result.preset.stepQty}
            value={result.qty}
            onChange={(e) => setQty(Number(e.target.value))}
            className="w-full accent-blue-600 cursor-pointer"
          />
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-ink-muted">
            <span className="shrink-0 whitespace-nowrap">
              {result.preset.minQty} {result.preset.unitLabel}
            </span>
            <span className="truncate px-2">{result.preset.description}</span>
            <span className="shrink-0 whitespace-nowrap">
              {result.preset.maxQty} {result.preset.unitLabel}
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col sm:flex-row lg:justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setQuality('standard')}
            aria-pressed={quality === 'standard'}
            className={`rounded-xl px-3 py-2 text-xs font-semibold border transition cursor-pointer ${
              quality === 'standard'
                ? 'border-blue-500 bg-blue-500/12 text-blue-600 dark:text-blue-300'
                : 'border-hairline surface-card text-ink-secondary hover:text-ink'
            }`}
          >
            {result.preset.standardLabel}
          </button>
          <button
            type="button"
            onClick={() => setQuality('hq')}
            aria-pressed={quality === 'hq'}
            className={`rounded-xl px-3 py-2 text-xs font-semibold border transition cursor-pointer ${
              quality === 'hq'
                ? 'border-violet-500 bg-violet-500/12 text-violet-600 dark:text-violet-300'
                : 'border-hairline surface-card text-ink-secondary hover:text-ink'
            }`}
          >
            {result.preset.hqLabel}
          </button>
        </div>
      </div>

      {/* Recommended Winner Strip */}
      <div
        className={`rounded-xl border px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold ${
          result.winner
            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            : 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300'
        }`}
      >
        {result.winner ? (
          <Sparkles className="h-4 w-4 shrink-0 text-emerald-500" />
        ) : (
          <ShieldAlert className="h-4 w-4 shrink-0 text-rose-500" />
        )}
        <span>{result.headline}</span>
      </div>

      {/* 3-Column Live Pool Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {result.options.map((opt) => {
          const cardTone =
            opt.status === 'recommended'
              ? 'border-emerald-500/45 bg-emerald-500/8 ring-1 ring-emerald-500/25'
              : opt.status === 'blocked'
                ? 'border-rose-500/35 bg-rose-500/6 opacity-85'
                : opt.status === 'tight'
                  ? 'border-amber-500/35 bg-amber-500/6'
                  : 'border-hairline surface-elevated';

          const badgeTone =
            opt.status === 'recommended'
              ? 'bg-emerald-600 text-white'
              : opt.status === 'blocked'
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30'
                : opt.status === 'tight'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                  : 'bg-blue-500/12 text-blue-600 dark:text-blue-300 border border-blue-500/25';

          const barPct = Math.min(100, Math.max(2, opt.remainingConsumptionPct));
          const barColor =
            opt.status === 'blocked'
              ? 'bg-rose-500'
              : opt.status === 'recommended'
                ? 'bg-emerald-500'
                : opt.status === 'tight'
                  ? 'bg-amber-500'
                  : 'bg-blue-500';

          return (
            <div
              key={opt.poolId}
              className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition ${cardTone}`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-ink truncate">{opt.poolName}</div>
                    <div className="text-[10px] font-mono-tabular text-ink-muted truncate">
                      {opt.toolLabel}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeTone}`}
                  >
                    {opt.status === 'recommended' && <CheckCircle2 className="h-2.5 w-2.5" />}
                    {opt.statusBadge}
                  </span>
                </div>

                {/* Estimated Cost */}
                <div className="rounded-xl surface-card border border-hairline px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-ink-muted font-semibold">
                    Estimated Cost
                  </div>
                  <div className="font-mono-tabular text-sm font-extrabold text-ink mt-0.5">
                    {opt.costDisplay}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-ink-secondary mt-1">
                    <span>{opt.beforeDisplay}</span>
                    <ArrowRight className="h-3 w-3 text-ink-muted shrink-0" />
                    <span
                      className={
                        opt.status === 'blocked'
                          ? 'font-bold text-rose-500'
                          : opt.status === 'recommended'
                            ? 'font-bold text-emerald-600 dark:text-emerald-400'
                            : 'font-semibold text-ink'
                      }
                    >
                      {opt.afterDisplay}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mt-2">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${barColor}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-ink-secondary leading-relaxed">{opt.reason}</p>
              </div>

              <div className="pt-1.5 border-t border-hairline flex items-center justify-between text-[11px]">
                <span className="font-mono-tabular text-ink-muted">
                  {opt.status === 'blocked'
                    ? 'Unavailable right now'
                    : opt.outOfPocketUsd > 0
                      ? `+$${opt.outOfPocketUsd.toFixed(2)} cash`
                      : '$0 out-of-pocket'}
                </span>
                <a
                  href={opt.officialUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-blue-500 hover:underline"
                >
                  Open <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[10px] text-ink-muted">{result.disclaimer}</p>
    </section>
  );
}
