import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import { buildMultiPoolChartModel, formatMonthlyDigestMarkdown } from './historyChart';

describe('historyChart', () => {
  const now = new Date('2026-12-10T18:00:00Z');

  it('filters snapshots cleanly by 7d, 30d, and all ranges and computes deltas', () => {
    const state = buildDemoUltraState(now);
    state.usageHistory = [
      {
        timestamp: '2026-10-15T12:00:00Z', // 56d ago (all only)
        agyGemini5h: 100,
        agyGeminiWk: 95,
        agyPartnerWk: 100,
        geminiApp5h: 100,
        flowRemaining: 25000,
        cloudBalanceUsd: 100,
      },
      {
        timestamp: '2026-11-25T12:00:00Z', // 15d ago (30d + all)
        agyGemini5h: 85,
        agyGeminiWk: 88,
        agyPartnerWk: 96,
        geminiApp5h: 90,
        flowRemaining: 22000,
        cloudBalanceUsd: 98.5,
      },
      {
        timestamp: '2026-12-06T12:00:00Z', // 4d ago (7d + 30d + all)
        agyGemini5h: 60,
        agyGeminiWk: 76,
        agyPartnerWk: 92,
        geminiApp5h: 75,
        flowRemaining: 19000,
        cloudBalanceUsd: 95.0,
      },
      {
        timestamp: '2026-12-10T17:55:00Z', // 5 min ago (within 15m so no extra live point appended)
        agyGemini5h: 34,
        agyGeminiWk: 62,
        agyPartnerWk: 100,
        geminiApp5h: 68,
        flowRemaining: 16550,
        cloudBalanceUsd: 90.0,
      },
    ];

    const m7 = buildMultiPoolChartModel(state, '7d', now);
    const m30 = buildMultiPoolChartModel(state, '30d', now);
    const mAll = buildMultiPoolChartModel(state, 'all', now);

    expect(m7.rawSnapshotCount).toBe(2);
    expect(m7.isSparseHistory).toBe(true);
    expect(m7.summary.agyGeminiDeltaPct).toBe(62 - 76);

    expect(m30.rawSnapshotCount).toBe(3);
    expect(m30.isSparseHistory).toBe(false);
    expect(m30.summary.flowDeltaCredits).toBe(16550 - 22000);
    expect(m30.summary.cloudDeltaUsd).toBe(-8.5);

    expect(mAll.rawSnapshotCount).toBe(4);
    expect(mAll.points[0].flowRemainingPct).toBe(100);
  });

  it('handles empty history honestly with 1 live baseline point and sparse flag', () => {
    const state = buildDemoUltraState(now);
    state.usageHistory = [];

    const model = buildMultiPoolChartModel(state, '30d', now);
    expect(model.rawSnapshotCount).toBe(0);
    expect(model.isSparseHistory).toBe(true);
    expect(model.points).toHaveLength(1);
    expect(model.summary.spanLabel).toBe('Live baseline');
  });

  it('formats a clean Markdown digest with Prepay status and zero secret leakage', () => {
    const state = buildDemoUltraState(now);
    state.apiBillingMode = 'prepay_ai_studio';
    state.prepayBalanceUsd = 4.83;
    state.advisorConfig.savedApiKey = 'AIzaSySECRET_DO_NOT_LEAK';
    state.googleLiveSync.connectedEmail = 'private@example.com';

    const md = formatMonthlyDigestMarkdown(state, now);

    expect(md).toContain('# PoolDeck Monthly AI Subscription Digest (2026-12-10)');
    expect(md).toContain('AI Studio Prepay ($4.83 buffer)');
    expect(md).toContain('Antigravity · Gemini Models');
    expect(md).toContain('Google Flow Credits');
    expect(md).not.toContain('AIzaSySECRET_DO_NOT_LEAK');
    expect(md).not.toContain('private@example.com');
  });
});
