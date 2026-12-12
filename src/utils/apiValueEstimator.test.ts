import { describe, expect, it } from 'vitest';
import { buildDemoUltraState, buildFreshState } from '../data/plans';
import {
  TIER_API_VALUE_BENCHMARKS,
  computePlanApiValueSummary,
  computePoolApiValue,
  getTierTotalMonthlyApiCeiling,
} from './apiValueEstimator';

describe('apiValueEstimator', () => {
  const now = new Date('2026-12-10T18:00:00Z');

  it('matches SemiAnalysis $10,436/mo (52.2x) Gemini 4 Neon benchmark on Ultra 20x without double-counting', () => {
    const state = buildDemoUltraState(now);
    const summary = computePlanApiValueSummary(state, now);

    expect(summary.semiAnalysisGeminiComputeUsd).toBe(10436);
    expect(summary.semiAnalysisMultiplier).toBe(52.2);
    expect(
      TIER_API_VALUE_BENCHMARKS.ai_ultra_20x.agyGeminiUsd +
        TIER_API_VALUE_BENCHMARKS.ai_ultra_20x.geminiAppUsd
    ).toBe(10436);

    // Total plan value includes Claude/GPT 3P, Flow, Cloud credits, 30 TB storage, CLI, Jules, NotebookLM & perks
    expect(summary.totalIncludedMonthlyCeilingUsd).toBeGreaterThan(15000);
    expect(summary.totalCeilingMultiplier).toBeGreaterThan(75);
  });

  it('calculates realistic live weekly API burn pace from Antigravity weekly remaining %', () => {
    const state = buildDemoUltraState(now);
    state.pools['antigravity'].weeklyRemainingPct = 40; // 60% used this week

    const agyVal = computePoolApiValue(state.pools['antigravity'], state, now);
    expect(agyVal.utilizationPct).toBe(60);
    // 60% of $6,260/mo = ~$3,756/mo annualized pace, ~$867/wk burned
    expect(agyVal.usedCycleUsd).toBeGreaterThan(800);
    expect(agyVal.monthlyRunRateUsedUsd).toBeGreaterThan(3500);
    expect(agyVal.cardHeadline).toContain('API used wk');
  });

  it('scales cleanly across all 5 tiers from Free to Ultra 20x', () => {
    const base = buildFreshState('ai_pro', 15, false, now);
    const proSummary = computePlanApiValueSummary(base, now);
    expect(proSummary.semiAnalysisGeminiComputeUsd).toBe(522);
    expect(proSummary.totalIncludedMonthlyCeilingUsd).toBeGreaterThan(1000);
    expect(proSummary.totalCeilingMultiplier).toBeGreaterThan(50);

    expect(getTierTotalMonthlyApiCeiling('free')).toBeLessThan(getTierTotalMonthlyApiCeiling('ai_plus'));
    expect(getTierTotalMonthlyApiCeiling('ai_plus')).toBeLessThan(getTierTotalMonthlyApiCeiling('ai_pro'));
    expect(getTierTotalMonthlyApiCeiling('ai_pro')).toBeLessThan(getTierTotalMonthlyApiCeiling('ai_ultra_5x'));
    expect(getTierTotalMonthlyApiCeiling('ai_ultra_5x')).toBeLessThan(
      getTierTotalMonthlyApiCeiling('ai_ultra_20x')
    );
  });
});
