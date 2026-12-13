import { useMemo, useState } from 'react';
import { Check, Copy, Download, LineChart } from 'lucide-react';
import type { DashboardState } from '../types/dashboard';
import {
  HISTORY_SERIES_META,
  buildMultiPoolChartModel,
  downloadMarkdownDigest,
  formatMonthlyDigestMarkdown,
  type HistoryRange,
  type HistorySeriesId,
} from '../utils/historyChart';

interface MultiPoolHistoryChartProps {
  state: DashboardState;
  now: Date;
  onNotify?: (message: string) => void;
}

const RANGE_OPTIONS: Array<{ id: HistoryRange; label: string }> = [
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: 'all', label: 'All' },
];

export function MultiPoolHistoryChart({
  state,
  now,
  onNotify,
}: MultiPoolHistoryChartProps) {
  const [range, setRange] = useState<HistoryRange>('30d');
  const [visibleSeries, setVisibleSeries] = useState<Record<HistorySeriesId, boolean>>({
    agyGeminiWk: true,
    agyPartnerWk: true,
    flowRemainingPct: true,
    cloudBalancePct: true,
  });
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [copiedDigest, setCopiedDigest] = useState(false);

  const model = useMemo(
    () => buildMultiPoolChartModel(state, range, now),
    [state, range, now]
  );

  const toggleSeries = (id: HistorySeriesId) => {
    setVisibleSeries((prev) => {
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (prev[id] && activeCount <= 1) return prev; // Keep at least 1 line visible
      return { ...prev, [id]: !prev[id] };
    });
  };

  const handleCopyDigest = () => {
    const md = formatMonthlyDigestMarkdown(state, now);
    navigator.clipboard?.writeText(md);
    setCopiedDigest(true);
    onNotify?.('Copied monthly PoolDeck Markdown digest to clipboard.');
    window.setTimeout(() => setCopiedDigest(false), 1800);
  };

  const handleDownloadDigest = () => {
    const md = formatMonthlyDigestMarkdown(state, now);
    downloadMarkdownDigest(md, now);
    onNotify?.('Downloaded monthly PoolDeck digest (.md).');
  };

  // Pure SVG geometry (wide 4:1 viewBox fills desktop cards cleanly while scaling on mobile)
  const width = 840;
  const height = 210;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const pts = model.points;
  const safeActiveIdx =
    activeIndex !== null && activeIndex >= 0 && activeIndex < pts.length
      ? activeIndex
      : pts.length - 1;
  const inspected = pts[safeActiveIdx];

  const getX = (idx: number): number => {
    if (pts.length <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (pts.length - 1)) * plotW;
  };

  const getY = (pct: number): number =>
    padTop + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

  const buildPath = (seriesId: HistorySeriesId): string => {
    if (pts.length === 1) {
      const y = getY(pts[0][seriesId]);
      return `M ${padLeft} ${y.toFixed(1)} L ${(width - padRight).toFixed(1)} ${y.toFixed(1)}`;
    }
    return pts
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(pt[seriesId]).toFixed(1)}`)
      .join(' ');
  };

  const xLabelIndices =
    pts.length <= 1
      ? [0]
      : pts.length === 2
        ? [0, 1]
        : [0, Math.floor((pts.length - 1) / 2), pts.length - 1];

  return (
    <section
      className="surface-card rounded-2xl p-5 space-y-4"
      aria-label="30-Day Multi-Pool History and Monthly Digest"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/12 border border-blue-500/25 text-blue-500">
            <LineChart className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-ink">
                Multi-Pool Burn &amp; Credit History
              </h2>
              <span className="rounded-full surface-elevated border border-hairline px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-ink-muted">
                {model.rawSnapshotCount} {model.rawSnapshotCount === 1 ? 'snapshot' : 'snapshots'} · {model.summary.spanLabel}
              </span>
            </div>
            <p className="text-xs text-ink-secondary mt-0.5">
              Tracks Antigravity weekly caps, Flow monthly remaining %, and Cloud promo stack over time (local zero-dep SVG).
            </p>
          </div>
        </div>

        {/* Range Switcher + Digest Export */}
        <div className="flex flex-wrap items-center gap-2 min-w-0 sm:shrink-0">
          <div
            className="inline-flex rounded-xl border border-hairline surface-elevated p-0.5"
            role="group"
            aria-label="History timeframe"
          >
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setRange(opt.id);
                  setActiveIndex(null);
                }}
                aria-pressed={range === opt.id}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  range === opt.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopyDigest}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
          >
            {copiedDigest ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-blue-500" />
                Copy Digest (.md)
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadDigest}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export .md
          </button>
        </div>
      </div>

      {/* Series Toggle Pills + Inspected Point Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {HISTORY_SERIES_META.map((series) => {
            const on = visibleSeries[series.id];
            return (
              <button
                key={series.id}
                type="button"
                onClick={() => toggleSeries(series.id)}
                aria-pressed={on}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  on
                    ? 'border-hairline surface-elevated text-ink'
                    : 'border-hairline surface-subtle text-ink-muted opacity-50'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${series.dotClass}`} />
                {series.label}
              </button>
            );
          })}
        </div>

        {inspected && (
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl surface-elevated border border-hairline px-3 py-1 text-[11px] font-mono-tabular">
            <span className="font-bold text-ink">{inspected.shortDateLabel}</span>
            <span className="text-blue-500">AGY {inspected.agyGeminiWk}%</span>
            <span className="text-violet-400">3P {inspected.agyPartnerWk}%</span>
            <span className="text-amber-500">Flow {inspected.flowRemaining.toLocaleString()}</span>
            <span className="text-emerald-500">${inspected.cloudBalanceUsd.toFixed(2)}</span>
          </div>
        )}
      </div>

      {/* Responsive Zero-Dependency SVG Chart */}
      <div className="rounded-2xl surface-elevated border border-hairline p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-48 sm:h-52 select-none"
          role="img"
          aria-label="Multi-pool utilization history chart"
          onMouseLeave={() => setActiveIndex(null)}
        >
          {/* Horizontal percentage gridlines */}
          {[0, 25, 50, 75, 100].map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-300/60 dark:text-slate-700/60"
                  strokeWidth="1"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono-tabular"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {/* Vertical inspection guide line */}
          {inspected && (
            <line
              x1={getX(safeActiveIdx)}
              y1={padTop}
              x2={getX(safeActiveIdx)}
              y2={height - padBottom}
              stroke="currentColor"
              className="text-blue-500/40"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
          )}

          {/* Series Paths */}
          {HISTORY_SERIES_META.map((series) => {
            if (!visibleSeries[series.id]) return null;
            return (
              <path
                key={series.id}
                d={buildPath(series.id)}
                fill="none"
                stroke={series.stroke}
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={series.dashed ? '5 3' : undefined}
              />
            );
          })}

          {/* Active Point Dots */}
          {inspected &&
            HISTORY_SERIES_META.map((series) => {
              if (!visibleSeries[series.id]) return null;
              return (
                <circle
                  key={`dot-${series.id}`}
                  cx={getX(safeActiveIdx)}
                  cy={getY(inspected[series.id])}
                  r="4"
                  fill={series.stroke}
                  stroke="var(--surface-card, #0f172a)"
                  strokeWidth="1.5"
                />
              );
            })}

          {/* X-axis labels */}
          {xLabelIndices.map((idx) => (
            <text
              key={`xlab-${idx}`}
              x={getX(idx)}
              y={height - 8}
              textAnchor={
                idx === 0 && pts.length > 1
                  ? 'start'
                  : idx === pts.length - 1 && pts.length > 1
                    ? 'end'
                    : 'middle'
              }
              className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono-tabular"
            >
              {pts[idx].shortDateLabel}
            </text>
          ))}

          {/* Interactive hover / click bands */}
          {pts.map((pt, idx) => {
            const x = getX(idx);
            const bandW = pts.length > 1 ? plotW / (pts.length - 1) : plotW;
            return (
              <rect
                key={`hit-${pt.timestamp}-${idx}`}
                x={Math.max(padLeft, x - bandW / 2)}
                y={padTop}
                width={bandW}
                height={plotH}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => setActiveIndex(idx)}
              />
            );
          })}
        </svg>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>
            Cloud Vault $ line normalized against ${model.cloudScaleMaxUsd} ceiling (exact dollar figure shown in readout above).
          </span>
          {model.isSparseHistory && (
            <span className="text-blue-500 font-medium">
              Syncing automatically builds your 30-day curve ({model.rawSnapshotCount}/3 baseline points so far).
            </span>
          )}
        </div>
      </div>

      {/* Period Delta Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl surface-elevated p-2.5">
          <div className="text-[10px] text-ink-muted">AGY Gemini wk ({range.toUpperCase()})</div>
          <div className="font-mono-tabular text-sm font-bold text-blue-500 mt-0.5">
            {model.summary.agyGeminiDeltaPct >= 0 ? '+' : ''}
            {model.summary.agyGeminiDeltaPct}%
          </div>
        </div>
        <div className="rounded-xl surface-elevated p-2.5">
          <div className="text-[10px] text-ink-muted">AGY Claude/GPT wk</div>
          <div className="font-mono-tabular text-sm font-bold text-violet-400 mt-0.5">
            {model.summary.agyPartnerDeltaPct >= 0 ? '+' : ''}
            {model.summary.agyPartnerDeltaPct}%
          </div>
        </div>
        <div className="rounded-xl surface-elevated p-2.5">
          <div className="text-[10px] text-ink-muted">Flow Credits Delta</div>
          <div className="font-mono-tabular text-sm font-bold text-amber-500 mt-0.5">
            {model.summary.flowDeltaCredits >= 0 ? '+' : ''}
            {model.summary.flowDeltaCredits.toLocaleString()} cr
          </div>
        </div>
        <div className="rounded-xl surface-elevated p-2.5">
          <div className="text-[10px] text-ink-muted">Cloud Vault Delta</div>
          <div className="font-mono-tabular text-sm font-bold text-emerald-500 mt-0.5">
            {model.summary.cloudDeltaUsd >= 0 ? '+' : '-'}$
            {Math.abs(model.summary.cloudDeltaUsd).toFixed(2)}
          </div>
        </div>
      </div>
    </section>
  );
}
