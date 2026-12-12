import { ArrowRight, Scale, Sparkles, X } from 'lucide-react';
import type { DashboardState } from '../types/dashboard';
import { analyzePoolBalance } from '../utils/loadBalancer';

interface LoadBalanceSummaryBannerProps {
  state: DashboardState;
  now: Date;
  onOpenOptimizer: () => void;
  onDismiss: () => void;
}

export function LoadBalanceSummaryBanner({
  state,
  now,
  onOpenOptimizer,
  onDismiss,
}: LoadBalanceSummaryBannerProps) {
  const analysis = analyzePoolBalance(state, now);
  if (analysis.offloadRecommendations.length === 0) return null;

  const top = analysis.offloadRecommendations[0];
  const extraCount = analysis.offloadRecommendations.length - 1;

  const scoreTone =
    analysis.balanceScore >= 78
      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
      : analysis.balanceScore >= 52
        ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
        : 'border-rose-500/40 bg-rose-500/12 text-rose-600 dark:text-rose-400';

  return (
    <section
      aria-label="Subscription load balance alert"
      className="surface-card rounded-2xl px-3.5 py-2 border-l-4 border-l-amber-500 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold font-mono-tabular ${scoreTone}`}
        >
          <Scale className="h-3 w-3" />
          {analysis.balanceScore}/100
        </div>

        <div className="flex items-center gap-2 min-w-0 text-xs">
          <span className="font-semibold text-ink truncate">{top.title}</span>
          {extraCount > 0 && (
            <span className="hidden md:inline shrink-0 text-[11px] text-ink-muted">
              +{extraCount} more
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenOptimizer}
          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-500 transition cursor-pointer"
        >
          <Sparkles className="h-3 w-3" />
          Open Optimizer
          <ArrowRight className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss load balance alert"
          className="rounded-lg p-1 text-ink-muted hover:text-ink cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
}
