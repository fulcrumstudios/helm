import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import {
  analyzeBurnRatePace,
  appendSnapshotThrottled,
  buildSnapshotPoint,
} from './usageHistory';

describe('usageHistory & burn-rate pace analyzer', () => {
  it('throttles unchanged snapshots within the minimum gap window but records meaningful deltas immediately', () => {
    const t0 = new Date('2026-12-10T10:00:00Z');
    const state = buildDemoUltraState(t0);
    const pt0 = buildSnapshotPoint(state, t0);

    const t1 = new Date('2026-12-10T10:05:00Z');
    const pt1Same = buildSnapshotPoint(state, t1);
    expect(appendSnapshotThrottled([pt0], pt1Same, 25)).toHaveLength(1);

    state.pools['antigravity'].weeklyRemainingPct = 60;
    const pt2Changed = buildSnapshotPoint(state, t1);
    expect(appendSnapshotThrottled([pt0], pt2Changed, 25)).toHaveLength(2);
  });

  it('flags watch status when Antigravity Gemini weekly burn projects hitting 0% before reset', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const state = buildDemoUltraState(now);
    // 5 days left in weekly cycle, already burned 75% (only 25% remaining!)
    state.pools['antigravity'].weeklyRemainingPct = 25;
    state.pools['antigravity'].exactWeeklyResetAt = new Date(
      now.getTime() + 5 * 24 * 3600 * 1000
    ).toISOString();
    state.pools['antigravity-partner'].weeklyRemainingPct = 100;

    const insight = analyzeBurnRatePace(state, now);
    expect(insight.agyWeeklyStatus).toBe('watch');
    expect(insight.agyWeeklyHeadline).toMatch(/may hit 0%/i);
    expect(insight.agyWeeklyDetail).toMatch(/Claude & GPT pool is 100% open/i);
  });

  it('reports healthy headroom when weekly burn is mild', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const state = buildDemoUltraState(now);
    state.pools['antigravity'].weeklyRemainingPct = 90;
    state.pools['antigravity'].exactWeeklyResetAt = new Date(
      now.getTime() + 2 * 24 * 3600 * 1000
    ).toISOString();

    const insight = analyzeBurnRatePace(state, now);
    expect(insight.agyWeeklyStatus).toBe('underused');
    expect(insight.agyWeeklyHeadline).toMatch(/Healthy headroom/i);
  });
});
