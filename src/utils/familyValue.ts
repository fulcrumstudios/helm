import { PLAN_TIERS } from '../data/plans';
import type { DashboardState } from '../types/dashboard';
import { roundUsd } from './creditLedger';

export interface FamilyGroupValueAnalysis {
  supportsFamilySharing: boolean;
  hasYoutubeFamily: boolean;
  totalSeats: number;
  filledSeats: number;
  openSeats: number;
  extraMembersCount: number;
  perExtraSeatMonthlyValueUsd: number;
  capturedExtraHouseholdValueUsd: number;
  unclaimedOpenSeatValueUsd: number;
  sharedPoolNames: string[];
  individualPoolNames: string[];
  headlineTip: string;
}

/**
 * Evaluates household value across Google One Family seats (max 6 members including manager)
 * and separates shared-quota pools (Antigravity, Flow, Storage) from per-member individual pools
 * (Gemini App 5h, NotebookLM, Gemini CLI).
 */
export function analyzeFamilyGroupValue(state: DashboardState): FamilyGroupValueAnalysis {
  const spec = PLAN_TIERS[state.selectedTier];
  const supportsFamilySharing = state.selectedTier !== 'free';
  const hasYoutubeFamily = spec.youtubePerk === 'family';

  const totalSeats = state.familySeats?.totalSeats ?? 6;
  const filledSeats = Math.min(
    totalSeats,
    Math.max(1, state.familySeats?.filledSeats ?? (state.familySharingEnabled ? state.familyMemberCount : 1))
  );
  const openSeats = Math.max(0, totalSeats - filledSeats);
  const extraMembersCount = Math.max(0, filledSeats - 1);

  // Conservative retail value per additional household member:
  // - Individual YouTube Premium avoided ($13.99/mo) on Ultra plans with YT Family
  // - Individual Google One storage tier avoided ($9.99 on 30 TB Ultra, $2.99 on 5 TB Pro, $1.99 on Plus)
  const ytPerExtraSeat = hasYoutubeFamily ? 13.99 : 0;
  const storagePerExtraSeat =
    spec.storageGb >= 20480 ? 9.99 : spec.storageGb >= 2048 ? 2.99 : spec.storageGb >= 200 ? 1.99 : 0;
  const perExtraSeatMonthlyValueUsd = supportsFamilySharing
    ? roundUsd(ytPerExtraSeat + storagePerExtraSeat)
    : 0;

  const capturedExtraHouseholdValueUsd = roundUsd(extraMembersCount * perExtraSeatMonthlyValueUsd);
  const unclaimedOpenSeatValueUsd = roundUsd(openSeats * perExtraSeatMonthlyValueUsd);

  const sharedPoolNames: string[] = [];
  const individualPoolNames: string[] = [];
  for (const pool of Object.values(state.pools)) {
    if (!pool.visible || pool.metering === 'entitlement') continue;
    if (pool.sharing === 'family_shared') {
      sharedPoolNames.push(pool.shortName);
    } else {
      individualPoolNames.push(pool.shortName);
    }
  }

  let headlineTip =
    'Upgrade to AI Plus, Pro, or Ultra to share storage and perks across a Google One Family Group.';
  if (supportsFamilySharing) {
    if (openSeats > 0) {
      headlineTip = `${openSeats} open family seat${openSeats === 1 ? '' : 's'} left (~$${Math.round(unclaimedOpenSeatValueUsd)}/mo household value available). Remember: Antigravity & Flow are shared across the group, while everyone gets their own individual Gemini App 5h pool!`;
    } else {
      headlineTip = `All ${totalSeats} family seats filled — unlocking ~$${Math.round(capturedExtraHouseholdValueUsd)}/mo in household value across YouTube & storage. Keep family casual chat on individual Gemini App pools to preserve shared Antigravity headroom.`;
    }
  }

  return {
    supportsFamilySharing,
    hasYoutubeFamily,
    totalSeats,
    filledSeats,
    openSeats,
    extraMembersCount,
    perExtraSeatMonthlyValueUsd,
    capturedExtraHouseholdValueUsd,
    unclaimedOpenSeatValueUsd,
    sharedPoolNames,
    individualPoolNames,
    headlineTip,
  };
}
