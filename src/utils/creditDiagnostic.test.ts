import { describe, expect, it } from 'vitest';
import { buildDemoUltraState, buildFreshState } from '../data/plans';
import { diagnoseCreditBillingHealth } from './creditDiagnostic';

describe('Prepay vs Monthly Promo 402 credit diagnostic', () => {
  const fixedNow = new Date('2026-12-10T18:00:00.000Z');

  it('flags prepay_blocking_promo when negative prepay balance sits alongside active monthly promo credits', () => {
    const state = buildDemoUltraState(fixedNow);
    state.apiBillingMode = 'prepay_ai_studio';
    state.prepayBalanceUsd = -0.17;

    const diag = diagnoseCreditBillingHealth(state, fixedNow);
    expect(diag.status).toBe('prepay_blocking_promo');
    expect(diag.prepayBufferRequiredOnPrepay).toBe(true);
    expect(diag.activePromoUsd).toBeGreaterThan(0);
    expect(diag.headline).toContain('-$0.17');
    expect(diag.fixSteps.length).toBeGreaterThanOrEqual(2);
  });

  it('flags prepay_blocking_promo when MCP logged a 402 depletion flag despite active credits', () => {
    const state = buildDemoUltraState(fixedNow);
    state.poolFlags = {
      'cloud-credits': {
        depleted: true,
        note: '402 Your prepayment credits are depleted',
        flaggedAt: fixedNow.toISOString(),
        source: 'mcp_agent',
      },
    };

    const diag = diagnoseCreditBillingHealth(state, fixedNow);
    expect(diag.status).toBe('prepay_blocking_promo');
    expect(diag.hasDepletedFlag).toBe(true);
  });

  it('reports healthy_promo on postpaid GCP billing when promo credits are claimed and no 402 flag exists', () => {
    const state = buildFreshState('ai_ultra_20x', 7, false, fixedNow);
    state.creditTranches = state.creditTranches.map((t) => ({ ...t, claimed: true }));
    state.apiBillingMode = 'postpay_gcp';
    state.prepayBalanceUsd = null;

    const diag = diagnoseCreditBillingHealth(state, fixedNow);
    expect(diag.status).toBe('healthy_promo');
    expect(diag.prepayBufferRequiredOnPrepay).toBe(false);
  });
});
