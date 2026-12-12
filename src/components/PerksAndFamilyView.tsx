import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Gift,
  HelpCircle,
  Info,
  Lock,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import {
  GOOGLE_CLAIM_CREDITS_URL,
  PLAN_TIERS,
  getMonthString,
  isTierAtLeast,
} from '../data/plans';
import type { DashboardState, FamilySeatTracker, PerkItem } from '../types/dashboard';
import { formatGb } from '../utils/resetTimers';
import { FamilySeatCoordinatorCard } from './FamilySeatCoordinatorCard';

interface PerksAndFamilyViewProps {
  state: DashboardState;
  onTogglePerk: (perkId: string) => void;
  onToggleFamilySharing: () => void;
  onSetFamilyCount: (count: number) => void;
  onUpdateFamilySeats?: (patch: Partial<FamilySeatTracker>) => void;
  onOpenGeminiAudit?: () => void;
}

type PerkVerificationState =
  | { kind: 'auto_verified'; label: string; detail: string }
  | { kind: 'self_confirmed'; label: string; detail: string }
  | { kind: 'unknown'; label: string; detail: string };

function getPerkVerificationState(
  perk: PerkItem,
  state: DashboardState
): PerkVerificationState {
  // Auto-verify Cloud Credits if verified via GCP Billing CSV import or live Cloud Monitoring with active API calls
  if (perk.id === 'perk-claim-cloud') {
    if (perk.verifiedVia === 'billing_csv') {
      return {
        kind: 'auto_verified',
        label: 'Verified via GCP Billing CSV',
        detail: 'Promotional credits confirmed in your imported Google Cloud billing export.',
      };
    }
    const mon = state.googleLiveSync?.monitoringSnapshot;
    if (mon && mon.source === 'oauth_live' && mon.geminiApiRequests7d > 0) {
      return {
        kind: 'auto_verified',
        label: 'API Active via Cloud Monitoring',
        detail: `${mon.geminiApiRequests7d.toLocaleString()} live Gemini API requests detected on ${mon.projectId}.`,
      };
    }
    const curMonth = getMonthString(new Date());
    const hasClaimedThisMonth = state.creditTranches.some(
      (t) => t.grantMonth === curMonth && t.source === 'monthly_grant' && t.claimed
    );
    if (hasClaimedThisMonth) {
      return {
        kind: 'auto_verified',
        label: `Claimed for ${curMonth}`,
        detail: `Your ${curMonth} monthly AI Studio / GCP developer credit grant is already claimed in your Credit Vault.`,
      };
    }
  }

  if (perk.completed && perk.verifiedVia === 'gemini_audit') {
    return {
      kind: 'auto_verified',
      label: 'Verified via My Gemini',
      detail: 'Confirmed from your personal Gemini account / @Gmail receipt audit.',
    };
  }

  if (perk.completed) {
    return {
      kind: 'self_confirmed',
      label: 'Confirmed by You',
      detail: perk.lastCompletedMonth
        ? `Confirmed for ${perk.lastCompletedMonth} (Google offers no API to auto-check this perk)`
        : 'Marked claimed by you (Google offers no API to auto-check this perk)',
    };
  }

  return {
    kind: 'unknown',
    label: 'Status Unknown (No Google API)',
    detail: 'Click Check / Claim on Google to verify your real status, then mark Confirmed.',
  };
}

export function PerksAndFamilyView({
  state,
  onTogglePerk,
  onToggleFamilySharing,
  onSetFamilyCount,
  onUpdateFamilySeats,
  onOpenGeminiAudit,
}: PerksAndFamilyViewProps) {
  const tierSpec = PLAN_TIERS[state.selectedTier];
  const eligiblePerks = state.perks.filter((p) => isTierAtLeast(state.selectedTier, p.minTier));
  const lockedPerks = state.perks.filter((p) => !isTierAtLeast(state.selectedTier, p.minTier));

  const monthlyClaims = eligiblePerks.filter((p) => p.category === 'monthly_claim');
  const activations = eligiblePerks.filter((p) => p.category !== 'monthly_claim');

  const resolvedStates = new Map(
    eligiblePerks.map((p) => [p.id, getPerkVerificationState(p, state)])
  );

  const verifiedOrConfirmedCount = eligiblePerks.filter(
    (p) => resolvedStates.get(p.id)?.kind !== 'unknown'
  ).length;
  const autoVerifiedCount = eligiblePerks.filter(
    (p) => resolvedStates.get(p.id)?.kind === 'auto_verified'
  ).length;
  const cloudCreditAlreadyClaimed =
    resolvedStates.get('perk-claim-cloud')?.kind !== 'unknown';

  const driveSynced = Boolean(state.googleLiveSync?.lastDriveSyncAt);
  const storagePool = state.pools['google-one-storage'];
  const pools = Object.values(state.pools);
  const individualPools = pools.filter((p) => p.sharing === 'individual');
  const sharedPools = pools.filter((p) => p.sharing === 'family_shared');

  const renderPerkRow = (perk: PerkItem) => {
    const status = resolvedStates.get(perk.id) ?? getPerkVerificationState(perk, state);
    const isClaimCredit = perk.id === 'perk-claim-cloud';
    const actionUrl = isClaimCredit ? GOOGLE_CLAIM_CREDITS_URL : perk.url;

    const cardBorder =
      status.kind === 'auto_verified'
        ? 'border-emerald-500/35 bg-emerald-500/8'
        : status.kind === 'self_confirmed'
          ? 'border-blue-500/25 bg-blue-500/5'
          : 'border-hairline surface-elevated';

    return (
      <div
        key={perk.id}
        className={`rounded-2xl p-4 border transition flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${cardBorder}`}
      >
        <div className="space-y-1.5 min-w-0">
          {/* Status Pill + Value Pill */}
          <div className="flex flex-wrap items-center gap-2">
            {status.kind === 'auto_verified' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {status.label}
              </span>
            )}
            {status.kind === 'self_confirmed' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-500/35 bg-blue-500/12 px-2.5 py-0.5 text-[11px] font-bold text-blue-600 dark:text-blue-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {status.label}
              </span>
            )}
            {status.kind === 'unknown' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                <HelpCircle className="h-3.5 w-3.5" />
                {status.label}
              </span>
            )}

            {perk.estimatedMonthlyValueUsd > 0 && (
              <span className="rounded-full surface-card border border-hairline px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                ~${perk.estimatedMonthlyValueUsd.toFixed(2)}/mo value
              </span>
            )}
          </div>

          <div className="text-sm font-bold text-ink">{perk.title}</div>
          <p className="text-xs text-ink-secondary">{perk.description}</p>
          <p className="text-[11px] text-ink-muted">{status.detail}</p>
          {perk.proTip && (
            <p className="text-[11px] text-amber-600 dark:text-amber-300">
              Tip: {perk.proTip}
            </p>
          )}
        </div>

        {/* Clear Explicit Actions (Checkmark when claimed, or Check/Claim link when unclaimed) */}
        <div className="flex flex-wrap sm:flex-col items-stretch sm:items-end gap-2 shrink-0">
          {status.kind !== 'unknown' ? (
            <span className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Claimed
            </span>
          ) : (
            <a
              href={actionUrl}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition whitespace-nowrap ${
                isClaimCredit
                  ? 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm shadow-emerald-600/20'
                  : 'bg-blue-600 text-white hover:bg-blue-500 shadow-sm shadow-blue-600/20'
              }`}
            >
              {isClaimCredit ? (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Claim Credits on Google
                </>
              ) : (
                <>Check / Claim on Google</>
              )}
              <ExternalLink className="h-3 w-3" />
            </a>
          )}

          {status.kind !== 'auto_verified' && (
            <button
              type="button"
              onClick={() => onTogglePerk(perk.id)}
              aria-label={
                perk.completed
                  ? `Reset ${perk.title} to unknown`
                  : `Confirm ${perk.title} claimed`
              }
              className={`rounded-xl border px-3 py-1 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                perk.completed
                  ? 'border-hairline surface-card text-ink-muted hover:text-ink'
                  : 'border-hairline surface-card text-ink hover:border-blue-500/50'
              }`}
            >
              {perk.completed ? 'Mark Not Claimed' : "I've Claimed This"}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Honest Verification Explanation Banner */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet-500/12 border border-violet-500/25 text-violet-500">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                {tierSpec.name} Perks & Claim Status
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                {verifiedOrConfirmedCount} of {eligiblePerks.length} perks verified or confirmed
                {autoVerifiedCount > 0 ? ` (${autoVerifiedCount} auto-verified via sync)` : ''}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenGeminiAudit && (
              <button
                type="button"
                onClick={onOpenGeminiAudit}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/35 bg-blue-500/10 px-3 py-2 text-xs font-bold text-blue-600 dark:text-blue-300 hover:bg-blue-500/20 transition cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Verify Perks with My Gemini
              </button>
            )}
            {tierSpec.cloudMonthlyCreditUsd > 0 &&
              (cloudCreditAlreadyClaimed ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  ${tierSpec.cloudMonthlyCreditUsd}/mo Credits Claimed
                </span>
              ) : (
                <a
                  href={GOOGLE_CLAIM_CREDITS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-600/25 hover:bg-emerald-500 transition"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  One-Click: Claim ${tierSpec.cloudMonthlyCreditUsd}/mo Credits on Google
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ))}
          </div>
        </div>

        {/* Transparent API reality callout */}
        <div className="rounded-xl border border-blue-500/25 bg-blue-500/6 p-3.5 flex items-start gap-2.5 text-xs">
          <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
          <div className="space-y-1 text-ink-secondary">
            <div>
              <strong className="text-ink">Why most perks show &ldquo;Status Unknown&rdquo; until you check:</strong>{' '}
              Google does not expose a public API to read whether YouTube Premium, Health Premium, Home Premium, or Workspace AI are activated on your consumer account. PoolDeck will never guess — click{' '}
              <strong className="text-ink">Check / Claim on Google ↗</strong> to verify directly on Google&apos;s official page, then mark <strong className="text-ink">I&apos;ve Claimed This</strong> for your own tracking.
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                Auto-Verifiable:{' '}
                {driveSynced && storagePool
                  ? `Storage Tier Verified (${formatGb(storagePool.limit)})`
                  : 'Connect Drive OAuth (Storage) or import GCP Billing CSV (Cloud Credits)'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Monthly Claims */}
      <section className="surface-card rounded-2xl p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-ink">Recurring Monthly Claims & Sweeps</h3>
          <p className="text-xs text-ink-muted">
            Auto-resets to &ldquo;Status Unknown&rdquo; at the start of each calendar month so you remember to claim stacking AI Studio credits and spend expiring Flow credits.
          </p>
        </div>
        {monthlyClaims.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">
            No recurring monthly credit claims on the {tierSpec.shortName} tier.
          </p>
        ) : (
          <div className="space-y-2.5">{monthlyClaims.map(renderPerkRow)}</div>
        )}
      </section>

      {/* One-Time Activations */}
      <section className="surface-card rounded-2xl p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-ink">Bundled Subscriptions & Activations</h3>
          <p className="text-xs text-ink-muted">
            Verify each bundled membership directly on Google and cancel any duplicate standalone YouTube, Health, or Home plans.
          </p>
        </div>
        {activations.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">
            Upgrade to Google AI Pro or Ultra to unlock YouTube Premium, Health, Home, Workspace AI, and Labs perks.
          </p>
        ) : (
          <div className="space-y-2.5">{activations.map(renderPerkRow)}</div>
        )}

        {lockedPerks.length > 0 && (
          <div className="pt-3 border-t border-hairline">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-2">
              Available on Higher Tiers
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {lockedPerks.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl surface-elevated px-3 py-2.5 flex items-center justify-between gap-2 opacity-70"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                    <span className="truncate text-xs font-medium text-ink-secondary">
                      {p.title}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-md surface-subtle px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                    {PLAN_TIERS[p.minTier].shortName}+
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Family Seat Value Tracker & Coordinator */}
      {onUpdateFamilySeats && (
        <FamilySeatCoordinatorCard state={state} onUpdateSeats={onUpdateFamilySeats} />
      )}

      {/* Family Sharing Architecture Map */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-ink">Google One Family Sharing Map</h3>
            <p className="text-xs text-ink-secondary">
              Not all pools share the same way — Antigravity shares across your family group while Gemini App stays individual.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {state.familySharingEnabled && (
              <div className="flex items-center gap-1.5 rounded-xl surface-elevated px-2.5 py-1 text-xs">
                <label htmlFor="family-member-count" className="text-ink-muted">
                  Members:
                </label>
                <input
                  id="family-member-count"
                  name="familyMemberCount"
                  type="number"
                  min={1}
                  max={6}
                  value={state.familyMemberCount}
                  onChange={(e) => onSetFamilyCount(Number(e.target.value) || 1)}
                  aria-label="Family group member count"
                  className="w-10 bg-transparent text-center font-mono-tabular font-bold text-ink focus:outline-none"
                />
              </div>
            )}
            <button
              type="button"
              onClick={onToggleFamilySharing}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                state.familySharingEnabled
                  ? 'bg-amber-500 text-slate-950'
                  : 'surface-elevated border border-hairline text-ink'
              }`}
            >
              Family Sharing: {state.familySharingEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
          <span>
            <strong>Key Nuance:</strong> Gemini App and Antigravity have <strong>separate</strong> 5-hour/weekly pools on your own account, but in a Google One Family Group, <strong>Antigravity, Flow Credits, Top-Up Credits, and Storage are pooled</strong> across all members while Gemini App limits stay per-person.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl surface-elevated p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400">
              <User className="h-4 w-4" />
              Individual Pools (Per Account)
            </div>
            {individualPools.map((p) => (
              <div key={p.id} className="rounded-xl surface-card p-3">
                <div className="text-xs font-semibold text-ink">{p.name}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">{p.sharingNote}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl surface-elevated p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400">
              <Users className="h-4 w-4" />
              Shared Across Family Group
            </div>
            {sharedPools.map((p) => (
              <div key={p.id} className="rounded-xl surface-card p-3">
                <div className="text-xs font-semibold text-ink">{p.name}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">{p.sharingNote}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
