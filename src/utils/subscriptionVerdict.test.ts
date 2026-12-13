import { describe, expect, it } from 'vitest';
import { buildDemoUltraState, buildFreshState } from '../data/plans';
import { evaluateSubscriptionVerdict } from './subscriptionVerdict';
import { formatVerdictMarkdownSummary } from './verdictCanvasExport';

describe('30-day subscription verdict engine', () => {
  const fixedNow = new Date('2026-12-10T18:00:00.000Z');

  it('detects overpaying on AI Ultra 20x with light peaks and computes exact annual savings', () => {
    const state = buildFreshState('ai_ultra_20x', 15, false);
    state.pools['google-one-storage'].used = 120; // fits easily in AI Plus / Pro
    state.pools['google-flow'].used = 40;
    state.pools['antigravity'].weeklyRemainingPct = 92;
    state.pools['antigravity'].primaryRemainingPct = 90;
    state.creditTranches = [];
    // Mark all perks uncompleted to keep unclaimed value low and isolate pure overpaying
    state.perks = state.perks.map((p) => ({ ...p, completed: false, estimatedMonthlyValueUsd: 0 }));

    // Add 8 distinct days of light history -> grounded_30d confidence
    state.usageHistory = Array.from({ length: 8 }, (_, idx) => ({
      timestamp: new Date(fixedNow.getTime() - idx * 24 * 3600 * 1000).toISOString(),
      agyGemini5h: 92,
      agyGeminiWk: 90,
      agyPartnerWk: 100,
      geminiApp5h: 95,
      flowRemaining: 24960,
      cloudBalanceUsd: 0,
      flowUsed: 40,
      storageUsedGb: 120,
    }));

    const verdict = evaluateSubscriptionVerdict(state, fixedNow);
    expect(verdict.confidence).toBe('grounded_30d');
    expect(verdict.observedDays).toBe(8);
    expect(verdict.kind).toBe('overpaying');
    expect(verdict.recommendedTierId).not.toBe('ai_ultra_20x');
    expect(verdict.annualSavingsUsd).toBeGreaterThan(2000);
  });

  it('respects storage & Flow hard capacity guardrails (never suggests downgrading below 8.4 TB storage)', () => {
    const demo = buildDemoUltraState(fixedNow);
    demo.pools['google-one-storage'].used = 8600; // 8.4 TB -> requires at least Ultra 5x (30 TB)
    demo.pools['antigravity'].weeklyRemainingPct = 18; // heavy 82% weekly burn -> needs Ultra 20x

    const verdict = evaluateSubscriptionVerdict(demo, fixedNow);
    expect(verdict.recommendedTierId).toBe('ai_ultra_20x');
    expect(verdict.blockersKeepingCurrentTier.length).toBeGreaterThanOrEqual(2);
    expect(verdict.confidence).toBe('trending');
  });

  it('flags underprovisioned AI Pro users who repeatedly hit 5h/weekly ceilings', () => {
    const pro = buildFreshState('ai_pro', 15, false);
    pro.pools['antigravity'].weeklyRemainingPct = 8;
    pro.pools['antigravity'].primaryRemainingPct = 5;
    pro.usageHistory = [
      {
        timestamp: new Date(fixedNow.getTime() - 2 * 24 * 3600 * 1000).toISOString(),
        agyGemini5h: 5,
        agyGeminiWk: 10,
        agyPartnerWk: 100,
        geminiApp5h: 90,
        flowRemaining: 500,
        cloudBalanceUsd: 10,
      },
      {
        timestamp: new Date(fixedNow.getTime() - 1 * 24 * 3600 * 1000).toISOString(),
        agyGemini5h: 0,
        agyGeminiWk: 8,
        agyPartnerWk: 100,
        geminiApp5h: 90,
        flowRemaining: 500,
        cloudBalanceUsd: 10,
      },
    ];

    const verdict = evaluateSubscriptionVerdict(pro, fixedNow);
    expect(verdict.kind).toBe('underprovisioned');
    expect(verdict.recommendedTierId).toBe('ai_ultra_5x');
    expect(formatVerdictMarkdownSummary(verdict)).toContain('PoolDeck AI Subscription Verdict');
  });
});
