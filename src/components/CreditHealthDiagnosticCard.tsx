import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { ApiBillingMode, DashboardState } from '../types/dashboard';
import { diagnoseCreditBillingHealth } from '../utils/creditDiagnostic';

interface CreditHealthDiagnosticCardProps {
  state: DashboardState;
  now: Date;
  onUpdateBillingDiagnostic: (patch: {
    apiBillingMode?: ApiBillingMode;
    prepayBalanceUsd?: number | null;
  }) => void;
  onClearDepletedFlag: () => void;
  onNotify?: (msg: string) => void;
}

export function CreditHealthDiagnosticCard({
  state,
  now,
  onUpdateBillingDiagnostic,
  onClearDepletedFlag,
  onNotify,
}: CreditHealthDiagnosticCardProps) {
  const diag = diagnoseCreditBillingHealth(state, now);
  const [showFixGuide, setShowFixGuide] = useState(diag.status === 'prepay_blocking_promo');
  const [prepayDraft, setPrepayDraft] = useState(
    diag.prepayBalanceUsd !== null ? String(diag.prepayBalanceUsd) : ''
  );

  useEffect(() => {
    setPrepayDraft(diag.prepayBalanceUsd !== null ? String(diag.prepayBalanceUsd) : '');
  }, [diag.prepayBalanceUsd]);

  const toneClass =
    diag.status === 'prepay_blocking_promo'
      ? 'border-rose-500/35 bg-rose-500/8'
      : diag.status === 'prepay_watch' || diag.status === 'unclaimed_grant'
        ? 'border-amber-500/30 bg-amber-500/8'
        : 'border-emerald-500/25 bg-emerald-500/6';

  const handleSavePrepay = () => {
    const trimmed = prepayDraft.trim();
    if (!trimmed) {
      onUpdateBillingDiagnostic({ prepayBalanceUsd: null });
      onNotify?.('Cleared optional AI Studio prepay balance field.');
      return;
    }
    const parsed = Number.parseFloat(trimmed);
    if (Number.isNaN(parsed)) return;
    onUpdateBillingDiagnostic({ prepayBalanceUsd: parsed });
    onNotify?.(
      parsed < 0
        ? `Logged prepay arrears (-$${Math.abs(parsed).toFixed(2)}) — check 402 Fix Checklist below.`
        : `Updated AI Studio prepay balance to $${parsed.toFixed(2)}.`
    );
  };

  return (
    <div className={`rounded-2xl border p-4 space-y-3 text-xs ${toneClass}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {diag.status === 'prepay_blocking_promo' ? (
            <AlertTriangle className="h-4.5 w-4.5 text-rose-500 shrink-0 mt-0.5" />
          ) : diag.status === 'healthy_promo' ? (
            <ShieldCheck className="h-4.5 w-4.5 text-emerald-500 shrink-0 mt-0.5" />
          ) : (
            <Wrench className="h-4.5 w-4.5 text-amber-500 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-ink">
                Prepay vs. Monthly Promo Credit Diagnostic
              </span>
              <span className="rounded-full surface-card border border-hairline px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                Promo Credits Burn First (Prepay Needs &gt;$0 Buffer)
              </span>
            </div>
            <div className="font-semibold text-ink">{diag.headline}</div>
            <p className="text-[11px] text-ink-secondary leading-relaxed">{diag.explanation}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowFixGuide((v) => !v)}
          className="inline-flex items-center gap-1 rounded-xl border border-hairline surface-card px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-strong cursor-pointer shrink-0"
        >
          {showFixGuide ? (
            <>
              Hide 402 Guide <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              402 Troubleshooter <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Compact Side-by-Side Bucket Controls */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <div className="rounded-xl surface-card p-3 space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
            12-Month Promo Credits (Eligible)
          </div>
          <div className="font-mono-tabular text-base font-extrabold text-emerald-600 dark:text-emerald-400">
            ${diag.activePromoUsd.toFixed(2)}
          </div>
          <div className="text-[10px] text-ink-muted">
            Consumed before your Prepay buffer
          </div>
        </div>

        <div className="rounded-xl surface-card p-3 space-y-1.5">
          <label
            htmlFor="api-billing-mode-select"
            className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
          >
            Billing Account Mode
          </label>
          <select
            id="api-billing-mode-select"
            value={diag.billingMode}
            onChange={(e) =>
              onUpdateBillingDiagnostic({
                apiBillingMode: e.target.value as ApiBillingMode,
              })
            }
            className="w-full rounded-lg border border-hairline surface-elevated px-2.5 py-1.5 text-xs font-semibold text-ink focus:border-blue-500 focus:outline-none cursor-pointer"
          >
            <option value="unknown">Not set yet</option>
            <option value="postpay_gcp">Postpaid GCP Billing (Recommended)</option>
            <option value="prepay_ai_studio">AI Studio Prepay Mode</option>
          </select>
        </div>

        <div className="rounded-xl surface-card p-3 space-y-1.5">
          <label
            htmlFor="api-prepay-balance-input"
            className="block text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
          >
            AI Studio Prepay Balance (Optional USD)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="api-prepay-balance-input"
              type="number"
              step="0.01"
              placeholder="e.g. -0.17 or 0"
              value={prepayDraft}
              onChange={(e) => setPrepayDraft(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-transparent px-2.5 py-1 font-mono-tabular text-xs text-ink focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSavePrepay}
              className="shrink-0 rounded-lg bg-slate-900 dark:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-white dark:text-slate-950 hover:opacity-90 cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>
      </div>

      {/* Active 402 Flag Notice */}
      {diag.hasDepletedFlag && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px]">
          <span className="text-rose-600 dark:text-rose-300 font-semibold">
            Active 402 / Depletion Flag: {diag.flagNote || 'API key returned HTTP 402'}
          </span>
          <button
            type="button"
            onClick={() => {
              onClearDepletedFlag();
              onNotify?.('Cleared Cloud Credits 402 flag.');
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-500 cursor-pointer"
          >
            <CheckCircle2 className="h-3 w-3" /> Mark Resolved
          </button>
        </div>
      )}

      {/* Expandable 402 Fix Checklist */}
      {showFixGuide && (
        <div className="rounded-xl surface-card border border-hairline p-3.5 space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            How to Fix HTTP 402 While Monthly Promo Credits Are Active
          </div>
          <ol className="space-y-2">
            {diag.fixSteps.map((s) => (
              <li key={s.step} className="flex items-start gap-2.5 text-[11px]">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 font-mono-tabular text-[10px] font-bold text-white">
                  {s.step}
                </span>
                <div className="space-y-0.5">
                  <div className="font-bold text-ink">
                    {s.title}{' '}
                    {s.url && (
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-blue-500 hover:underline font-semibold ml-1"
                      >
                        {s.urlLabel || 'Open'} <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                  <p className="text-ink-secondary leading-relaxed">{s.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
