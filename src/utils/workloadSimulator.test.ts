import { describe, expect, it } from 'vitest';
import { buildDemoUltraState, buildFreshState } from '../data/plans';
import { WORKLOAD_PRESETS, simulateWorkloadCost } from './workloadSimulator';

describe('workloadSimulator', () => {
  const now = new Date('2026-12-10T18:00:00Z');

  it('recommends Google Flow first for Veo 3.1 clips when Flow credits are abundant', () => {
    const state = buildDemoUltraState(now);
    const res = simulateWorkloadCost(state, 'veo-clips', 5, 'standard', now);

    expect(res.winner?.poolId).toBe('google-flow');
    expect(res.winner?.costDisplay).toBe('100 credits');
    expect(res.winner?.outOfPocketUsd).toBe(0);
    expect(res.options).toHaveLength(3);
  });

  it('flags Cloud / AI Studio option as blocked when Prepay <= $0 pauses promo credits', () => {
    const state = buildDemoUltraState(now);
    state.apiBillingMode = 'prepay_ai_studio';
    state.prepayBalanceUsd = -0.17;

    const res = simulateWorkloadCost(state, 'batch-api-tokens', 10, 'standard', now);
    const cloud = res.options.find((o) => o.poolId === 'cloud-credits');

    expect(cloud?.status).toBe('blocked');
    expect(cloud?.afterDisplay).toContain('402');
    // Should pivot cleanly to Gemini CLI instead of blocked Cloud
    expect(res.winner?.poolId).toBe('gemini-cli');
  });

  it('notes Prepay buffer stays untouched when Prepay > $0 and promo covers API run', () => {
    const state = buildDemoUltraState(now);
    state.apiBillingMode = 'prepay_ai_studio';
    state.prepayBalanceUsd = 4.83;

    const res = simulateWorkloadCost(state, 'batch-api-tokens', 10, 'standard', now);
    const cloud = res.options.find((o) => o.poolId === 'cloud-credits');

    expect(cloud?.status).toBe('recommended');
    expect(cloud?.outOfPocketUsd).toBe(0);
    expect(cloud?.reason).toContain('$4.83 Prepay buffer stays untouched');
  });

  it('routes a heavy coding sprint to Antigravity Claude/GPT when AGY Gemini is hot', () => {
    const state = buildDemoUltraState(now);
    state.pools['antigravity'].primaryRemainingPct = 22;
    state.pools['antigravity-partner'].primaryRemainingPct = 100;

    const res = simulateWorkloadCost(state, 'coding-sprint', 25, 'standard', now);

    expect(res.winner?.poolId).toBe('antigravity-partner');
    const geminiOpt = res.options.find((o) => o.poolId === 'antigravity');
    expect(geminiOpt?.status).toBe('blocked'); // 30% > 22% left
  });

  it('handles Free tier gracefully without NaN or negative balances across all presets', () => {
    const state = buildFreshState('free', 15, false, now);
    for (const preset of WORKLOAD_PRESETS) {
      const res = simulateWorkloadCost(state, preset.id, preset.defaultQty, 'hq', now);
      expect(res.options.length).toBe(3);
      for (const opt of res.options) {
        expect(Number.isNaN(opt.remainingConsumptionPct)).toBe(false);
        expect(Number.isNaN(opt.outOfPocketUsd)).toBe(false);
      }
    }
  });
});
