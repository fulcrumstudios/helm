import { describe, expect, it } from 'vitest';
import { buildFreshState } from '../data/plans';
import { analyzeFamilyGroupValue } from './familyValue';

describe('Family Seat Value Tracker & Shared-Pool Coordinator', () => {
  it('computes open YouTube Family + 30 TB seat value accurately on Ultra 20x', () => {
    const state = buildFreshState('ai_ultra_20x', 7, true);
    state.familySeats = { totalSeats: 6, filledSeats: 2, youtubeSeatsFilled: 2 };

    const analysis = analyzeFamilyGroupValue(state);
    expect(analysis.supportsFamilySharing).toBe(true);
    expect(analysis.hasYoutubeFamily).toBe(true);
    expect(analysis.filledSeats).toBe(2);
    expect(analysis.openSeats).toBe(4);
    expect(analysis.perExtraSeatMonthlyValueUsd).toBe(23.98);
    expect(analysis.capturedExtraHouseholdValueUsd).toBe(23.98);
    expect(analysis.unclaimedOpenSeatValueUsd).toBe(95.92);
    expect(analysis.sharedPoolNames).toContain('AGY Gemini');
    expect(analysis.sharedPoolNames.some((n) => /flow/i.test(n))).toBe(true);
    expect(analysis.individualPoolNames).toContain('Gemini App');
  });

  it('returns $0 household seat value on Free tier', () => {
    const free = buildFreshState('free', 15, false);
    const analysis = analyzeFamilyGroupValue(free);
    expect(analysis.supportsFamilySharing).toBe(false);
    expect(analysis.unclaimedOpenSeatValueUsd).toBe(0);
  });
});
