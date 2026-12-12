import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarPlus,
  CheckCircle2,
  Coins,
  FileSpreadsheet,
  Film,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  GOOGLE_CLAIM_CREDITS_URL,
  GOOGLE_DEV_PROGRAM_URL,
  PLAN_TIERS,
  TIER_ORDER,
  getMonthString,
} from '../data/plans';
import type { ApiBillingMode, DashboardState, ValueDisplayMode } from '../types/dashboard';
import { computePlanApiValueSummary } from '../utils/apiValueEstimator';
import { calculatePlanRoi, computeCreditSummary } from '../utils/creditLedger';
import { buildPoolDeckIcsCalendar, downloadIcsFile } from '../utils/calendarExport';
import { evaluateSubscriptionVerdict } from '../utils/subscriptionVerdict';
import { ApiValueShowcaseCard } from './ApiValueShowcaseCard';
import { CreditHealthDiagnosticCard } from './CreditHealthDiagnosticCard';
import { MultiPoolHistoryChart } from './MultiPoolHistoryChart';
import { SubscriptionVerdictCard } from './SubscriptionVerdictCard';
import {
  computeMostRecentBillingAnchor,
  computeNextBillingReset,
  formatCountdown,
  formatGb,
} from '../utils/resetTimers';

interface CreditsAndRoiViewProps {
  state: DashboardState;
  now: Date;
  valueDisplayMode?: ValueDisplayMode;
  onToggleValueDisplayMode?: () => void;
  onClaimMonthlyCredit: (trancheId?: string) => void;
  onAddTranche: (input: {
    grantMonth: string;
    grantedUsd: number;
    source: 'monthly_grant' | 'promo' | 'manual';
    note: string;
  }) => void;
  onLogCloudSpend: (spendUsd: number, label: string) => {
    appliedFromCreditsUsd: number;
    outOfPocketUsd: number;
  };
  onDeleteTranche: (trancheId: string) => void;
  onUpdateTopUpLimit: (balance: number) => void;
  onOpenCsvImport: () => void;
  onOpenPlanSwitcher: () => void;
  onOpenGeminiAudit?: () => void;
  onUpdateBillingDiagnostic?: (patch: {
    apiBillingMode?: ApiBillingMode;
    prepayBalanceUsd?: number | null;
  }) => void;
  onClearCloudDepletedFlag?: () => void;
  onNotify?: (message: string) => void;
}

export function CreditsAndRoiView({
  state,
  now,
  valueDisplayMode = 'usage',
  onToggleValueDisplayMode,
  onClaimMonthlyCredit,
  onAddTranche,
  onLogCloudSpend,
  onDeleteTranche,
  onUpdateTopUpLimit,
  onOpenCsvImport,
  onOpenPlanSwitcher,
  onOpenGeminiAudit,
  onUpdateBillingDiagnostic,
  onClearCloudDepletedFlag,
  onNotify,
}: CreditsAndRoiViewProps) {
  const [spendInput, setSpendInput] = useState('');
  const [spendLabel, setSpendLabel] = useState('');
  const [spendFeedback, setSpendFeedback] = useState<string | null>(null);

  const [showAddTranche, setShowAddTranche] = useState(false);
  const [trancheMonth, setTrancheMonth] = useState(getMonthString(now));
  const [trancheUsd, setTrancheUsd] = useState(
    String(PLAN_TIERS[state.selectedTier].cloudMonthlyCreditUsd || 10)
  );
  const [trancheNote, setTrancheNote] = useState('');
  const [confirmDeleteTrancheId, setConfirmDeleteTrancheId] = useState<string | null>(null);

  const topUpPool = state.pools['topup-credits'];
  const [topUpDraft, setTopUpDraft] = useState(String(topUpPool?.limit ?? 0));

  useEffect(() => {
    setTopUpDraft(String(topUpPool?.limit ?? 0));
  }, [topUpPool?.limit]);

  useEffect(() => {
    setTrancheUsd(String(PLAN_TIERS[state.selectedTier].cloudMonthlyCreditUsd || 10));
  }, [state.selectedTier]);

  const spec = PLAN_TIERS[state.selectedTier];
  const vault = computeCreditSummary(state.creditTranches, now);
  const roi = calculatePlanRoi(state, now);
  const verdict = evaluateSubscriptionVerdict(state, now);
  const apiValueSummary = computePlanApiValueSummary(state, now);
  const currentMonth = getMonthString(now);
  const currentMonthClaimed = state.creditTranches.some(
    (t) => t.grantMonth === currentMonth && t.source === 'monthly_grant' && t.claimed
  );

  // Flow burn rate projection
  const flowPool = state.pools['google-flow'];
  const lastBilling = computeMostRecentBillingAnchor(state.billingDayOfMonth, now);
  const nextBilling = computeNextBillingReset(state.billingDayOfMonth, now);
  const totalCycleDays = Math.max(
    1,
    (nextBilling.getTime() - lastBilling.getTime()) / (24 * 3600 * 1000)
  );
  const daysElapsed = Math.max(
    1,
    (now.getTime() - lastBilling.getTime()) / (24 * 3600 * 1000)
  );
  const daysRemaining = Math.max(
    0,
    (nextBilling.getTime() - now.getTime()) / (24 * 3600 * 1000)
  );
  const flowUsed = flowPool?.used ?? 0;
  const flowLimit = flowPool?.limit ?? 0;
  const flowRemaining = Math.max(0, flowLimit - flowUsed);
  const dailyFlowPace = flowUsed / daysElapsed;
  const projectedTotalFlow = Math.round(dailyFlowPace * totalCycleDays);
  const projectedUnusedAtReset = Math.max(0, flowLimit - projectedTotalFlow);

  const handleSpendSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number.parseFloat(spendInput);
    if (Number.isNaN(amount) || amount <= 0) return;
    const res = onLogCloudSpend(
      amount,
      spendLabel.trim() || `Gemini API / GCP spend ($${amount.toFixed(2)})`
    );
    setSpendFeedback(
      res.outOfPocketUsd > 0
        ? `Applied $${res.appliedFromCreditsUsd.toFixed(2)} from FIFO credits · $${res.outOfPocketUsd.toFixed(2)} out-of-pocket.`
        : `Covered 100% ($${res.appliedFromCreditsUsd.toFixed(2)}) by oldest active credit tranche.`
    );
    setSpendInput('');
    setSpendLabel('');
  };

  const handleAddTrancheSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number.parseFloat(trancheUsd);
    if (!trancheMonth || Number.isNaN(amount) || amount <= 0) return;
    onAddTranche({
      grantMonth: trancheMonth,
      grantedUsd: amount,
      source: 'manual',
      note: trancheNote.trim() || 'Added credit grant',
    });
    setShowAddTranche(false);
    setTrancheNote('');
  };

  return (
    <div className="space-y-6">
      {/* 30-Day "Am I Overpaying?" Subscription Verdict + Shareable PNG Card */}
      <SubscriptionVerdictCard
        verdict={verdict}
        apiValueSummary={apiValueSummary}
        onOpenPlanSwitcher={onOpenPlanSwitcher}
        onNotify={onNotify}
      />

      {/* SemiAnalysis-Benchmarked API List-Price Value Showcase */}
      <ApiValueShowcaseCard
        state={state}
        now={now}
        valueDisplayMode={valueDisplayMode}
        onToggleValueDisplayMode={() => onToggleValueDisplayMode?.()}
      />

      {/* Top KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs font-medium text-ink-muted">Active Cloud Credit Stack</div>
          <div className="font-mono-tabular text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
            ${vault.activeBalanceUsd.toFixed(2)}
          </div>
          <div className="text-[11px] text-ink-secondary mt-1">
            +${spec.cloudMonthlyCreditUsd}/mo grant · 12-month FIFO window
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs font-medium text-ink-muted">Expiring Within 60 Days</div>
          <div
            className={`font-mono-tabular text-2xl font-extrabold mt-1 ${
              vault.expiringSoonUsd > 0 ? 'text-amber-500' : 'text-ink'
            }`}
          >
            ${vault.expiringSoonUsd.toFixed(2)}
          </div>
          <div className="text-[11px] text-ink-secondary mt-1">
            {vault.expiringSoonCount > 0
              ? `${vault.expiringSoonCount} tranche(s) need priority API burn`
              : 'No urgent credit expirations'}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs font-medium text-ink-muted">Flow Credits Left This Cycle</div>
          <div className="font-mono-tabular text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">
            {flowRemaining.toLocaleString()}
          </div>
          <div className="text-[11px] text-ink-secondary mt-1">
            Resets in {formatCountdown(nextBilling.getTime() - now.getTime(), true)} (use-it-or-refresh)
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs font-medium text-ink-muted">Realized Monthly Plan Value</div>
          <div className="font-mono-tabular text-2xl font-extrabold text-blue-600 dark:text-blue-400 mt-1">
            ${roi.totalRealizedMonthlyValueUsd.toFixed(2)}
          </div>
          <div className="text-[11px] text-ink-secondary mt-1">
            {roi.coveragePct}% of ${roi.effectiveMonthlyCostUsd.toFixed(2)}/mo plan cost
          </div>
        </div>
      </div>

      {/* Cloud / AI Studio Credit Vault */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        {onUpdateBillingDiagnostic && (
          <CreditHealthDiagnosticCard
            state={state}
            now={now}
            onUpdateBillingDiagnostic={onUpdateBillingDiagnostic}
            onClearDepletedFlag={() => onClearCloudDepletedFlag?.()}
            onNotify={onNotify}
          />
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-500 shrink-0">
              <Coins className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                Cloud & AI Studio Credit Vault (12-Month FIFO)
              </h2>
              <p className="text-xs text-ink-secondary">
                Monthly developer credits accumulate for 12 months. Spend burns the oldest active tranche first.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {currentMonthClaimed && vault.unclaimedUsd === 0 ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400"
                title={`${currentMonth} monthly credit grant is claimed and active in your vault`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {currentMonth} Claimed
              </span>
            ) : (
              <>
                <a
                  href={GOOGLE_CLAIM_CREDITS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm shadow-emerald-600/25 hover:bg-emerald-500 transition"
                  title="Opens Google AI Studio Billing where you claim your monthly Google AI Pro/Ultra developer credits"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Claim Credits on Google
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => onClaimMonthlyCredit()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition cursor-pointer"
                >
                  Mark {currentMonth} Claimed
                </button>
              </>
            )}
            <a
              href={GOOGLE_DEV_PROGRAM_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-xl border border-hairline surface-elevated px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink hover:border-strong transition"
              title="Google Developer Program benefits portal"
            >
              Dev Program
              <ArrowUpRight className="h-3 w-3" />
            </a>
            {onOpenGeminiAudit && (
              <button
                type="button"
                onClick={onOpenGeminiAudit}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/35 bg-blue-500/10 px-3 py-1.5 text-xs font-bold text-blue-600 dark:text-blue-300 hover:bg-blue-500/20 transition cursor-pointer"
                title="Generate a strict anti-hallucination prompt for your personal Gemini to check @Gmail for past Cloud credit claim receipts"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Verify Claims via My Gemini
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const { icsContent, eventCount } = buildPoolDeckIcsCalendar(state, now);
                downloadIcsFile(icsContent);
                onNotify?.(
                  `Downloaded ${eventCount} calendar reminder(s) (.ics) — import into Google or Apple Calendar.`
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
              title="Download recurring monthly credit claim, Flow sweep, and 30-day tranche expiry reminders"
            >
              <CalendarPlus className="h-3.5 w-3.5 text-blue-500" />
              Reminders (.ics)
            </button>
            <button
              type="button"
              onClick={onOpenCsvImport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
              Import GCP CSV
            </button>
            <button
              type="button"
              onClick={() => setShowAddTranche((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Tranche
            </button>
          </div>
        </div>

        {/* Add Manual Tranche Form */}
        {showAddTranche && (
          <form
            onSubmit={handleAddTrancheSubmit}
            className="rounded-2xl surface-elevated p-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="sm:col-span-3">
              <label htmlFor="tranche-month" className="block text-[11px] text-ink-muted mb-1">
                Grant Month (YYYY-MM)
              </label>
              <input
                id="tranche-month"
                name="trancheMonth"
                type="month"
                value={trancheMonth}
                onChange={(e) => setTrancheMonth(e.target.value)}
                required
                className="w-full rounded-xl border border-hairline bg-transparent px-3 py-1.5 text-xs font-mono-tabular text-ink focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="tranche-usd" className="block text-[11px] text-ink-muted mb-1">
                Amount (USD)
              </label>
              <input
                id="tranche-usd"
                name="trancheUsd"
                type="number"
                step="0.01"
                min="0.01"
                value={trancheUsd}
                onChange={(e) => setTrancheUsd(e.target.value)}
                required
                className="w-full rounded-xl border border-hairline bg-transparent px-3 py-1.5 text-xs font-mono-tabular text-ink focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-5">
              <label htmlFor="tranche-note" className="block text-[11px] text-ink-muted mb-1">
                Note
              </label>
              <input
                id="tranche-note"
                name="trancheNote"
                type="text"
                placeholder="e.g., Promotional Cloud grant or earlier month"
                value={trancheNote}
                onChange={(e) => setTrancheNote(e.target.value)}
                className="w-full rounded-xl border border-hairline bg-transparent px-3 py-1.5 text-xs text-ink focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
              >
                Save Grant
              </button>
            </div>
          </form>
        )}

        {/* Log FIFO Spend Bar */}
        <form
          onSubmit={handleSpendSubmit}
          className="rounded-2xl surface-elevated p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
        >
          <div className="sm:col-span-3">
            <input
              id="fifo-spend-amount"
              name="fifoSpendAmount"
              aria-label="Log API spend in USD"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Log API spend ($)"
              value={spendInput}
              onChange={(e) => setSpendInput(e.target.value)}
              className="w-full rounded-xl border border-hairline bg-transparent px-3 py-1.5 text-xs font-mono-tabular text-ink focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-6">
            <input
              id="fifo-spend-label"
              name="fifoSpendLabel"
              aria-label="API spend description"
              type="text"
              placeholder="Description (e.g., Gemini 4 Neon batch eval, Vertex Veo job)"
              value={spendLabel}
              onChange={(e) => setSpendLabel(e.target.value)}
              className="w-full rounded-xl border border-hairline bg-transparent px-3 py-1.5 text-xs text-ink focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500 transition cursor-pointer"
            >
              Deduct FIFO Spend
            </button>
          </div>
          {spendFeedback && (
            <div className="sm:col-span-12 text-xs text-emerald-600 dark:text-emerald-400">
              {spendFeedback}
            </div>
          )}
        </form>

        {/* Tranches Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-hairline text-[11px] uppercase tracking-wider text-ink-muted">
                <th className="py-2 pr-3">Grant Month</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Granted</th>
                <th className="py-2 px-3 text-right">Spent</th>
                <th className="py-2 px-3 text-right">Remaining</th>
                <th className="py-2 px-3">Expires</th>
                <th className="py-2 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-500/10">
              {vault.trancheViews.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-ink-muted">
                    No Cloud / AI Studio credit tranches yet. Upgrade to Pro/Ultra or click &ldquo;Add Tranche&rdquo;.
                  </td>
                </tr>
              ) : (
                vault.trancheViews.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-500/5 transition">
                    <td className="py-2.5 pr-3">
                      <div className="font-mono-tabular font-semibold text-ink">{t.grantMonth}</div>
                      {t.note && <div className="text-[11px] text-ink-muted">{t.note}</div>}
                    </td>
                    <td className="py-2.5 px-3">
                      {t.status === 'unclaimed' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Unclaimed
                        </span>
                      )}
                      {t.status === 'active' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                          Active
                        </span>
                      )}
                      {t.status === 'expiring_soon' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                          <AlertTriangle className="h-3 w-3" /> Expiring Soon
                        </span>
                      )}
                      {t.status === 'depleted' && (
                        <span className="inline-flex items-center gap-1 rounded-full surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                          <CheckCircle2 className="h-3 w-3" /> Depleted
                        </span>
                      )}
                      {t.status === 'expired' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-500">
                          Expired
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-ink">
                      ${t.grantedUsd.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-ink-secondary">
                      ${t.spentUsd.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-ink">
                      ${t.remainingUsd.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-ink-secondary">
                      {t.expiresAt.slice(0, 10)}{' '}
                      <span className="text-[11px] text-ink-muted">
                        ({t.daysUntilExpiry >= 0 ? `${t.daysUntilExpiry}d` : 'past'})
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!t.claimed && (
                          <>
                            <a
                              href={GOOGLE_CLAIM_CREDITS_URL}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                            >
                              Claim on Google
                              <ArrowUpRight className="h-3 w-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => onClaimMonthlyCredit(t.id)}
                              className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                            >
                              Mark Claimed
                            </button>
                          </>
                        )}
                        {confirmDeleteTrancheId === t.id ? (
                          <div className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-1.5 py-0.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTrancheId(null)}
                              className="text-[10px] text-ink-secondary hover:text-ink px-1 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteTranche(t.id);
                                setConfirmDeleteTrancheId(null);
                              }}
                              className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-rose-500 cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTrancheId(t.id)}
                            aria-label="Delete tranche"
                            className="rounded-lg p-1 text-ink-muted hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Flow Burn Rate + Top-Up Overflow */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="surface-card rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Film className="h-4.5 w-4.5 text-amber-500" />
              <h3 className="text-sm font-bold text-ink">Flow Credit Burn Pace</h3>
            </div>
            <span className="font-mono-tabular text-xs text-ink-muted">
              Day {Math.round(daysElapsed)} of {Math.round(totalCycleDays)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[11px] text-ink-muted">Current Pace</div>
              <div className="font-mono-tabular text-base font-bold text-ink mt-0.5">
                {Math.round(dailyFlowPace).toLocaleString()}/d
              </div>
            </div>
            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[11px] text-ink-muted">Safe Daily Budget</div>
              <div className="font-mono-tabular text-base font-bold text-amber-500 mt-0.5">
                {daysRemaining > 0
                  ? Math.round(flowRemaining / Math.max(1, daysRemaining)).toLocaleString()
                  : flowRemaining.toLocaleString()}
                /d
              </div>
            </div>
            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[11px] text-ink-muted">Proj. Unused</div>
              <div className="font-mono-tabular text-base font-bold text-ink mt-0.5">
                {projectedUnusedAtReset.toLocaleString()}
              </div>
            </div>
          </div>

          <p className="text-xs text-ink-secondary">
            {flowLimit === 0
              ? 'Free accounts only receive trial Flow access. Upgrade to AI Plus, Pro, or Ultra for recurring monthly Flow credits.'
              : projectedUnusedAtReset > flowLimit * 0.25
                ? `At your current pace, ~${projectedUnusedAtReset.toLocaleString()} Flow credits will reset unused on billing day ${state.billingDayOfMonth}. Consider batching Veo clips or 4K upscales.`
                : 'Your Flow credit burn rate is tracking cleanly with your monthly billing reset.'}
          </p>
        </section>

        <section className="surface-card rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4.5 w-4.5 text-amber-500" />
              <h3 className="text-sm font-bold text-ink">Top-Up AI Credits (Pay-As-You-Go)</h3>
            </div>
            <a
              href="https://one.google.com/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-500 hover:underline"
            >
              Google One <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>

          <p className="text-xs text-ink-secondary">
            Purchased AI credit packs act as overflow protection across Gemini App, Antigravity, and Flow when base 5h/weekly or monthly pools run out.
          </p>

          <div className="flex items-center gap-2">
            <input
              id="topup-balance-input"
              name="topUpBalance"
              type="number"
              min="0"
              step="50"
              value={topUpDraft}
              onChange={(e) => setTopUpDraft(e.target.value)}
              aria-label="Top-Up AI Credits purchased balance"
              className="flex-1 rounded-xl border border-hairline bg-transparent px-3 py-2 font-mono-tabular text-xs text-ink focus:border-amber-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const n = Number.parseFloat(topUpDraft);
                if (!Number.isNaN(n) && n >= 0) onUpdateTopUpLimit(n);
              }}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition cursor-pointer"
            >
              Set Balance
            </button>
          </div>
        </section>
      </div>

      {/* 30-Day Multi-Pool Burn & Credit History Chart + Monthly Markdown Digest */}
      <MultiPoolHistoryChart state={state} now={now} onNotify={onNotify} />

      {/* Plan ROI & Tier Fit Advisor */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 border border-blue-500/25 text-blue-500 shrink-0">
              <TrendingUp className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                Plan Value Breakdown & Tier Fit Advisor
              </h2>
              <p className="text-xs text-ink-secondary">{roi.recommendationReason}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenPlanSwitcher}
            className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 transition cursor-pointer"
          >
            Recommended Fit: {PLAN_TIERS[roi.recommendedTier].shortName}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl surface-elevated p-3">
            <div className="text-[11px] text-ink-muted">Cloud Credits / mo</div>
            <div className="font-mono-tabular text-base font-bold text-emerald-500 mt-0.5">
              ${roi.cloudCreditsMonthlyValueUsd.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl surface-elevated p-3">
            <div className="text-[11px] text-ink-muted">Activated Perks</div>
            <div className="font-mono-tabular text-base font-bold text-blue-500 mt-0.5">
              ${roi.activatedPerksValueUsd.toFixed(2)}
            </div>
            {roi.unclaimedPerksValueUsd > 0 && (
              <div className="text-[10px] text-amber-500 mt-0.5">
                +${roi.unclaimedPerksValueUsd.toFixed(2)} unclaimed
              </div>
            )}
          </div>
          <div className="rounded-xl surface-elevated p-3">
            <div className="text-[11px] text-ink-muted">Storage Value Est.</div>
            <div className="font-mono-tabular text-base font-bold text-violet-500 mt-0.5">
              ${roi.storageEquivalentValueUsd.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl surface-elevated p-3">
            <div className="text-[11px] text-ink-muted">Flow Creative Est.</div>
            <div className="font-mono-tabular text-base font-bold text-amber-500 mt-0.5">
              ${roi.flowCreditsValueUsd.toFixed(2)}
            </div>
          </div>
        </div>

        {/* 5-Tier Side-by-Side Comparison */}
        <div className="overflow-x-auto pt-2">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-hairline text-[11px] uppercase tracking-wider text-ink-muted">
                <th className="py-2 pr-3">Tier</th>
                <th className="py-2 px-2 text-right">Price/mo</th>
                <th className="py-2 px-2">Gemini & Antigravity</th>
                <th className="py-2 px-2 text-right">Flow/mo</th>
                <th className="py-2 px-2 text-right">Cloud $/mo</th>
                <th className="py-2 px-2 text-right">Storage</th>
                <th className="py-2 pl-2">Key Extras</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-500/10">
              {TIER_ORDER.map((id) => {
                const t = PLAN_TIERS[id];
                const isCurrent = id === state.selectedTier;
                const isRec = id === roi.recommendedTier;
                return (
                  <tr
                    key={id}
                    className={isCurrent ? 'bg-blue-500/8' : 'hover:bg-slate-500/5'}
                  >
                    <td className="py-2.5 pr-3 font-semibold text-ink whitespace-nowrap">
                      {t.shortName}
                      {isCurrent && (
                        <span className="ml-1.5 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] text-white">
                          Active
                        </span>
                      )}
                      {isRec && !isCurrent && (
                        <span className="ml-1.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] text-white">
                          Fit
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular font-semibold text-ink">
                      ${t.monthlyPriceUsd.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-2 text-ink-secondary">{t.geminiMultiplierLabel}</td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular text-ink">
                      {t.flowMonthlyCredits.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular text-emerald-500">
                      ${t.cloudMonthlyCreditUsd}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-tabular text-ink">
                      {formatGb(t.storageGb)}
                    </td>
                    <td className="py-2.5 pl-2 text-ink-muted">
                      {t.projectGenie
                        ? 'YT Family · Mariner · Genie 4'
                        : t.workspaceAi
                          ? 'YT Lite · Workspace · Health/Home'
                          : 'Core Google One'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
