import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  Copy,
  Download,
  Scale,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { PlanApiValueSummary } from '../utils/apiValueEstimator';
import type { SubscriptionVerdict } from '../utils/subscriptionVerdict';
import {
  formatVerdictMarkdownSummary,
  renderVerdictCardDataUrl,
} from '../utils/verdictCanvasExport';

interface SubscriptionVerdictCardProps {
  verdict: SubscriptionVerdict;
  apiValueSummary?: PlanApiValueSummary;
  onOpenPlanSwitcher: () => void;
  onNotify?: (msg: string) => void;
}

const VERDICT_STYLES = {
  overpaying: {
    border: 'border-amber-500/35 bg-amber-500/8',
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    icon: TrendingDown,
    label: 'Savings Opportunity',
  },
  unclaimed_value: {
    border: 'border-blue-500/35 bg-blue-500/8',
    badge: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
    icon: Sparkles,
    label: 'Idle Value Available',
  },
  well_matched: {
    border: 'border-emerald-500/35 bg-emerald-500/8',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    icon: Award,
    label: 'Well Matched',
  },
  underprovisioned: {
    border: 'border-rose-500/35 bg-rose-500/8',
    badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    icon: TrendingUp,
    label: 'Hitting Ceilings',
  },
} as const;

const BAR_TONES = {
  emerald: 'bg-emerald-500',
  blue: 'bg-blue-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
} as const;

export function SubscriptionVerdictCard({
  verdict,
  apiValueSummary,
  onOpenPlanSwitcher,
  onNotify,
}: SubscriptionVerdictCardProps) {
  const [copied, setCopied] = useState(false);
  const [previewPng, setPreviewPng] = useState<string | null>(null);

  const style = VERDICT_STYLES[verdict.kind];
  const Icon = style.icon;

  const handleCopySummary = () => {
    const md = formatVerdictMarkdownSummary(verdict, apiValueSummary);
    navigator.clipboard?.writeText(md);
    setCopied(true);
    onNotify?.('Copied 30-day verdict summary to clipboard.');
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPng = () => {
    const dataUrl = renderVerdictCardDataUrl(verdict, apiValueSummary);
    if (!dataUrl) {
      onNotify?.('Unable to render share card in this browser.');
      return;
    }
    setPreviewPng(dataUrl);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `pooldeck-verdict-${verdict.currentTierId}-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    onNotify?.('Downloaded 1200×630 PoolDeck Verdict PNG (zero personal info included).');
  };

  return (
    <section className={`rounded-2xl border p-5 space-y-4 ${style.border}`}>
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${style.badge}`}
            >
              <Icon className="h-3 w-3" />
              Am I Overpaying? · {style.label}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full surface-card border border-hairline px-2.5 py-0.5 text-[10px] font-semibold text-ink-muted">
              <Scale className="h-3 w-3" />
              {verdict.confidenceLabel}
            </span>
          </div>

          <h2 className="text-base sm:text-lg font-extrabold text-ink leading-snug">
            {verdict.headline}
          </h2>
          <p className="text-xs text-ink-secondary max-w-3xl leading-relaxed">
            {verdict.subheadline}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 sm:shrink-0">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-bold text-white dark:text-slate-950 hover:opacity-90 transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Share Card (PNG)
          </button>
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-card px-3 py-1.5 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy Summary
              </>
            )}
          </button>
          {verdict.recommendedTierId !== verdict.currentTierId && (
            <button
              type="button"
              onClick={onOpenPlanSwitcher}
              className="inline-flex items-center gap-1 rounded-xl border border-hairline surface-card px-3 py-1.5 text-xs font-semibold text-blue-500 hover:border-blue-500/40 cursor-pointer"
            >
              Compare Tiers
            </button>
          )}
        </div>
      </div>

      {/* 4 Proof Metric Bars */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {verdict.proofMetrics.map((metric) => (
          <div key={metric.id} className="rounded-xl surface-card p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-ink-muted">{metric.label}</span>
              <span className="font-mono-tabular font-bold text-ink">{metric.valueText}</span>
            </div>
            <div className="h-1.5 w-full rounded-full surface-subtle overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${BAR_TONES[metric.tone]}`}
                style={{ width: `${Math.max(4, Math.min(100, metric.pct))}%` }}
              />
            </div>
            <div className="text-[10px] text-ink-muted truncate" title={metric.subText}>
              {metric.subText}
            </div>
          </div>
        ))}
      </div>

      {/* Capacity Guardrails / Notes */}
      {verdict.blockersKeepingCurrentTier.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-secondary">
          <span className="inline-flex items-center gap-1 font-bold text-ink">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
            Capacity factors detected:
          </span>
          {verdict.blockersKeepingCurrentTier.map((b) => (
            <span key={b}>• {b}</span>
          ))}
        </div>
      )}

      {previewPng && (
        <div className="pt-2 border-t border-hairline space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>Generated Share Card Preview (1200×630 PNG · Zero PII)</span>
            <button
              type="button"
              onClick={() => setPreviewPng(null)}
              className="font-semibold text-blue-500 hover:underline cursor-pointer"
            >
              Hide preview
            </button>
          </div>
          <img
            src={previewPng}
            alt="PoolDeck 30-Day Subscription Verdict Share Card"
            className="w-full max-w-xl rounded-xl border border-hairline shadow-md"
          />
        </div>
      )}
    </section>
  );
}
