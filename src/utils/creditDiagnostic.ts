import { PLAN_TIERS } from '../data/plans';
import type { ApiBillingMode, DashboardState } from '../types/dashboard';
import { computeCreditSummary } from './creditLedger';

export type CreditDiagnosticStatus =
  | 'prepay_blocking_promo'
  | 'prepay_watch'
  | 'unclaimed_grant'
  | 'healthy_promo'
  | 'no_credits';

export interface CreditBillingDiagnostic {
  status: CreditDiagnosticStatus;
  billingMode: ApiBillingMode;
  prepayBalanceUsd: number | null;
  activePromoUsd: number;
  unclaimedPromoUsd: number;
  hasDepletedFlag: boolean;
  flagNote: string | null;
  headline: string;
  explanation: string;
  prepayBufferRequiredOnPrepay: boolean;
  fixSteps: Array<{
    step: number;
    title: string;
    detail: string;
    url?: string;
    urlLabel?: string;
  }>;
}

/**
 * Diagnoses the exact AI Studio "Prepay vs. 12-Month Monthly Promo Credits" trap where an API key
 * throws HTTP 402 (`Your prepayment credits are depleted`) even while eligible monthly GCP promo
 * credits ($10/$40/$100) are sitting active on the linked billing account.
 */
export function diagnoseCreditBillingHealth(
  state: DashboardState,
  now: Date = new Date()
): CreditBillingDiagnostic {
  const spec = PLAN_TIERS[state.selectedTier];
  const vault = computeCreditSummary(state.creditTranches, now);
  const billingMode: ApiBillingMode = state.apiBillingMode ?? 'unknown';
  const prepayBalanceUsd =
    typeof state.prepayBalanceUsd === 'number' ? state.prepayBalanceUsd : null;
  const flag = state.poolFlags?.['cloud-credits'];
  const hasDepletedFlag = Boolean(flag?.depleted);
  const flagNote = flag?.note ?? null;

  const isNegativePrepay = prepayBalanceUsd !== null && prepayBalanceUsd < 0;
  const isZeroPrepayMode =
    billingMode === 'prepay_ai_studio' && prepayBalanceUsd !== null && prepayBalanceUsd <= 0;

  const standardFixSteps: CreditBillingDiagnostic['fixSteps'] = [
    {
      step: 1,
      title: 'Option A (Unblock AI Studio Key): Keep Prepay balance > $0 ($5 minimum buffer)',
      detail:
        'Google AI Studio Prepay accounts cannot switch back to Postpay, and require a Prepay balance above $0.00 before monthly promo credits flow. Buying the $5.00 minimum clears small negative arrears (e.g. -$0.17 -> $4.83 buffer), after which Google consumes 100% of your $10–$100/mo promo credits FIRST before touching the buffer.',
      url: 'https://aistudio.google.com/billing',
      urlLabel: 'AI Studio Billing',
    },
    {
      step: 2,
      title: 'Option B ($0 Workaround): Call Gemini via Vertex AI on your Postpay GCP sub-account',
      detail:
        'Standard GCP services (including Vertex AI) remain on your Postpay sub-account and are NOT blocked by AI Studio Prepay — so Vertex AI draws directly from your eligible $10–$100/mo GCP promo credits at $0 out-of-pocket.',
      url: 'https://console.cloud.google.com/billing',
      urlLabel: 'GCP Cloud Billing',
    },
    {
      step: 3,
      title: 'Verify project linkage & clear the 402 flag in PoolDeck',
      detail:
        'Confirm your API key belongs to a project linked to the billing account holding your monthly grant, then clear the 402 flag in PoolDeck.',
      url: 'https://aistudio.google.com/apikey',
      urlLabel: 'AI Studio API Keys',
    },
  ];

  if (vault.activeBalanceUsd > 0 && (isNegativePrepay || isZeroPrepayMode || hasDepletedFlag)) {
    const prepayStr =
      prepayBalanceUsd !== null
        ? `${prepayBalanceUsd < 0 ? '-' : ''}$${Math.abs(prepayBalanceUsd).toFixed(2)}`
        : '$0 / depleted';
    return {
      status: 'prepay_blocking_promo',
      billingMode,
      prepayBalanceUsd,
      activePromoUsd: vault.activeBalanceUsd,
      unclaimedPromoUsd: vault.unclaimedUsd,
      hasDepletedFlag,
      flagNote,
      headline: `AI Studio Prepay (${prepayStr}) paused your $${vault.activeBalanceUsd.toFixed(2)} monthly promo credits`,
      explanation:
        'On Google AI Studio Prepay accounts (which cannot switch back to Postpay), promotional credits pause whenever Prepay hits <= $0. Adding the $5 minimum restores a >$0 buffer so Google burns your monthly promo credits first — OR use Vertex AI ($0) on your Postpay GCP sub-account.',
      prepayBufferRequiredOnPrepay: true,
      fixSteps: standardFixSteps,
    };
  }

  if (vault.unclaimedUsd > 0) {
    return {
      status: 'unclaimed_grant',
      billingMode,
      prepayBalanceUsd,
      activePromoUsd: vault.activeBalanceUsd,
      unclaimedPromoUsd: vault.unclaimedUsd,
      hasDepletedFlag,
      flagNote,
      headline: `$${vault.unclaimedUsd.toFixed(0)} monthly Cloud credit grant is waiting to be claimed`,
      explanation: `Claim your ${spec.shortName} monthly grant on AI Studio Billing first — each grant stacks for 12 months and spends oldest-first (Prepay accounts need a >$0 buffer to consume promo credits).`,
      prepayBufferRequiredOnPrepay: billingMode === 'prepay_ai_studio',
      fixSteps: [
        {
          step: 1,
          title: 'Claim monthly grant in AI Studio / Google Developer Program',
          detail: 'Visit AI Studio Billing to activate this month’s promotional credit tranche.',
          url: 'https://aistudio.google.com/billing',
          urlLabel: 'AI Studio Billing',
        },
        { ...standardFixSteps[0], step: 2 },
      ],
    };
  }

  if (billingMode === 'prepay_ai_studio' && vault.activeBalanceUsd > 0) {
    return {
      status: 'prepay_watch',
      billingMode,
      prepayBalanceUsd,
      activePromoUsd: vault.activeBalanceUsd,
      unclaimedPromoUsd: 0,
      hasDepletedFlag,
      flagNote,
      headline: `AI Studio Prepay active alongside $${vault.activeBalanceUsd.toFixed(2)} monthly promo credits`,
      explanation:
        'Keep your Prepay balance > $0 — eligible promo credits burn FIRST, so your Prepay buffer stays untouched as long as spend stays under your monthly grant. If Prepay ever hits $0, promo credits pause with HTTP 402.',
      prepayBufferRequiredOnPrepay: true,
      fixSteps: standardFixSteps.slice(0, 2),
    };
  }

  if (vault.activeBalanceUsd > 0) {
    return {
      status: 'healthy_promo',
      billingMode,
      prepayBalanceUsd,
      activePromoUsd: vault.activeBalanceUsd,
      unclaimedPromoUsd: 0,
      hasDepletedFlag,
      flagNote,
      headline: `$${vault.activeBalanceUsd.toFixed(2)} in 12-month promo credits ready`,
      explanation:
        'Eligible monthly GCP credits burn FIRST (oldest tranche first). Note: if your billing account uses AI Studio Prepay, keep a >$0 Prepay buffer ($5 min) so promo credits don’t pause with HTTP 402.',
      prepayBufferRequiredOnPrepay: billingMode !== 'postpay_gcp',
      fixSteps: standardFixSteps.slice(0, 2),
    };
  }

  return {
    status: 'no_credits',
    billingMode,
    prepayBalanceUsd,
    activePromoUsd: 0,
    unclaimedPromoUsd: 0,
    hasDepletedFlag,
    flagNote,
    headline: 'No stacked monthly Cloud credits logged yet',
    explanation:
      spec.cloudMonthlyCreditUsd > 0
        ? `Your ${spec.shortName} plan includes $${spec.cloudMonthlyCreditUsd}/mo in stacking 12-month AI Studio / GCP credits.`
        : 'Upgrade to AI Pro ($10/mo) or AI Ultra ($40–$100/mo) to receive recurring 12-month Cloud/AI Studio developer credits.',
    prepayBufferRequiredOnPrepay: billingMode === 'prepay_ai_studio',
    fixSteps: standardFixSteps.slice(0, 2),
  };
}
