import { useEffect, useState } from 'react';
import { Check, ExternalLink, PlayCircle, ShieldCheck, Sparkles, Users, X } from 'lucide-react';
import { PLAN_TIERS, SPECS_LAST_VERIFIED, TIER_ORDER } from '../data/plans';
import type { PlanTierId } from '../types/dashboard';
import { formatUsdCompact, getTierTotalMonthlyApiCeiling } from '../utils/apiValueEstimator';
import { formatGb } from '../utils/resetTimers';
import { ACCENT_STYLES } from './ui/AccentStyles';

interface OnboardingModalProps {
  open: boolean;
  canClose: boolean;
  initialTier: PlanTierId;
  initialBillingDay: number;
  initialFamilySharing: boolean;
  onConfirm: (config: {
    tierId: PlanTierId;
    billingDayOfMonth: number;
    familySharingEnabled: boolean;
    preserveUsage: boolean;
  }) => void;
  onLoadDemo: () => void;
  onClose: () => void;
}

export function OnboardingModal({
  open,
  canClose,
  initialTier,
  initialBillingDay,
  initialFamilySharing,
  onConfirm,
  onLoadDemo,
  onClose,
}: OnboardingModalProps) {
  const [selectedTier, setSelectedTier] = useState<PlanTierId>(initialTier);
  const [billingDay, setBillingDay] = useState<number>(initialBillingDay);
  const [familySharing, setFamilySharing] = useState<boolean>(initialFamilySharing);
  const [preserveUsage, setPreserveUsage] = useState<boolean>(canClose);

  useEffect(() => {
    if (open) {
      setSelectedTier(initialTier);
      setBillingDay(initialBillingDay);
      setFamilySharing(initialFamilySharing);
      setPreserveUsage(canClose);
    }
  }, [open, initialTier, initialBillingDay, initialFamilySharing, canClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Choose your Google AI plan"
      onClick={(e) => {
        if (canClose && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="surface-card w-full max-w-4xl rounded-3xl p-5 sm:p-7 shadow-2xl my-auto">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400">
                <Sparkles className="h-3.5 w-3.5" />
                PoolDeck · Personal AI Command Center
              </div>
              <a
                href="https://github.com/fulcrumstudios/pooldeck/releases/latest/download/pooldeck-explainer-1080p.mp4"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                Watch 70s Overview
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
              {canClose ? 'Switch Your Google AI Plan' : 'Choose Your Google AI Plan'}
            </h2>
            <p className="text-sm text-ink-secondary mt-1">
              See all 11 pools included in your plan — up to{' '}
              <strong className="text-amber-600 dark:text-amber-300">
                $15,579/mo in API-equivalent value (78x)
              </strong>{' '}
              across Gemini 4 Neon, Claude/GPT, Flow Veo, 12-month Cloud credits &amp; 30 TB storage.
            </p>
          </div>
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close plan modal"
              className="rounded-xl p-2 text-ink-muted hover:text-ink surface-elevated cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Tier Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 mb-5">
          {TIER_ORDER.map((tierId) => {
            const spec = PLAN_TIERS[tierId];
            const active = selectedTier === tierId;
            const accent = ACCENT_STYLES[spec.badgeColor];
            return (
              <button
                key={tierId}
                type="button"
                onClick={() => setSelectedTier(tierId)}
                className={`text-left rounded-2xl p-3.5 border transition flex flex-col justify-between cursor-pointer ${
                  active
                    ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/40'
                    : 'border-hairline surface-elevated hover:border-strong'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span
                      className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-bold ${accent.badge}`}
                    >
                      {spec.shortName}
                    </span>
                    {active && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>

                  <div className="font-mono-tabular text-lg font-extrabold text-ink">
                    {spec.monthlyPriceUsd === 0 ? '$0' : `$${spec.monthlyPriceUsd.toFixed(2)}`}
                    <span className="text-xs font-normal text-ink-muted">/mo</span>
                  </div>
                  {(() => {
                    const ceiling = getTierTotalMonthlyApiCeiling(tierId);
                    const mult =
                      spec.monthlyPriceUsd > 0
                        ? Math.round(ceiling / spec.monthlyPriceUsd)
                        : 0;
                    return (
                      <div className="mt-1 inline-flex items-center rounded-md bg-amber-500/12 border border-amber-500/25 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        ~{formatUsdCompact(ceiling)}/mo value{mult > 0 ? ` · ${mult}x` : ''}
                      </div>
                    );
                  })()}

                  <ul className="mt-2.5 space-y-1 text-[11px] text-ink-secondary">
                    <li>• {spec.geminiMultiplierLabel}</li>
                    <li>• {formatGb(spec.storageGb)} storage</li>
                    <li>
                      •{' '}
                      {spec.flowMonthlyCredits > 0
                        ? `${spec.flowMonthlyCredits.toLocaleString()} Flow cr/mo`
                        : 'Trial Flow'}
                    </li>
                    <li>
                      •{' '}
                      {spec.cloudMonthlyCreditUsd > 0
                        ? `$${spec.cloudMonthlyCreditUsd}/mo Cloud cr`
                        : 'No Cloud credit'}
                    </li>
                    <li>
                      •{' '}
                      {spec.antigravityCadence === 'rolling_5h_weekly'
                        ? 'Antigravity 5h + Wk'
                        : 'Antigravity Weekly'}
                    </li>
                  </ul>
                </div>
              </button>
            );
          })}
        </div>

        {/* Billing & Family Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
          <div className="rounded-2xl surface-elevated p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-ink">Monthly Billing Renewal Day</div>
              <div className="text-[11px] text-ink-muted">
                Anchors Flow credit resets & monthly Cloud grants
              </div>
            </div>
            <input
              id="onboarding-billing-day"
              name="billingDayOfMonth"
              type="number"
              min={1}
              max={31}
              value={billingDay}
              onChange={(e) =>
                setBillingDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))
              }
              aria-label="Billing renewal day of month"
              className="w-18 rounded-xl border border-hairline bg-transparent px-3 py-1.5 text-center font-mono-tabular text-sm font-bold text-ink focus:border-blue-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setFamilySharing((v) => !v)}
            className={`rounded-2xl p-3.5 border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
              familySharing
                ? 'border-amber-500/40 bg-amber-500/8'
                : 'border-hairline surface-elevated'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Users className="h-4 w-4 text-amber-500 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-ink">Google One Family Sharing</div>
                <div className="text-[11px] text-ink-muted">
                  Highlight pools shared with family (Antigravity, Flow, Storage)
                </div>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                familySharing
                  ? 'bg-amber-500 text-slate-950'
                  : 'surface-subtle text-ink-muted'
              }`}
            >
              {familySharing ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        {canClose && (
          <label
            htmlFor="onboarding-preserve-usage"
            className="mb-4 flex items-center gap-2 text-xs text-ink-secondary cursor-pointer"
          >
            <input
              id="onboarding-preserve-usage"
              name="preserveUsage"
              type="checkbox"
              checked={preserveUsage}
              onChange={(e) => setPreserveUsage(e.target.checked)}
              className="rounded border-hairline accent-blue-600"
            />
            Preserve my logged usage, storage figures, and Cloud credit tranches when switching tiers
          </label>
        )}

        {/* Footer Actions */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-4 border-t border-hairline">
          <div className="flex items-center gap-2 text-xs text-ink-muted min-w-0">
            <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>
              100% browser-local · Specs verified {SPECS_LAST_VERIFIED} (all limits customizable)
            </span>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onLoadDemo}
              className="whitespace-nowrap rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition cursor-pointer"
            >
              Explore Sample Ultra 20x Demo
            </button>
            <button
              type="button"
              onClick={() =>
                onConfirm({
                  tierId: selectedTier,
                  billingDayOfMonth: billingDay,
                  familySharingEnabled: familySharing,
                  preserveUsage,
                })
              }
              className="whitespace-nowrap rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-blue-600/25 hover:bg-blue-500 transition cursor-pointer"
            >
              {canClose
                ? `Switch to ${PLAN_TIERS[selectedTier].shortName}`
                : `Launch with ${PLAN_TIERS[selectedTier].shortName}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
