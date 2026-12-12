import { describe, expect, it } from 'vitest';
import { buildInitialPoolsForTier } from '../data/plans';
import {
  computeMostRecentBillingAnchor,
  computeNextBillingReset,
  computeNextDailyUtcReset,
  evaluatePoolAutoResets,
  formatCountdown,
  formatGb,
} from './resetTimers';

describe('resetTimers', () => {
  it('clamps billing day 31 safely on short months including non-leap and leap Feb', () => {
    const febNonLeap = computeNextBillingReset(31, new Date(2026, 1, 10, 12, 0, 0));
    expect(febNonLeap.getFullYear()).toBe(2026);
    expect(febNonLeap.getMonth()).toBe(1);
    expect(febNonLeap.getDate()).toBe(28);

    const febLeap = computeNextBillingReset(31, new Date(2028, 1, 10, 12, 0, 0));
    expect(febLeap.getFullYear()).toBe(2028);
    expect(febLeap.getMonth()).toBe(1);
    expect(febLeap.getDate()).toBe(29);

    const apr = computeNextBillingReset(31, new Date(2026, 3, 5, 8, 0, 0));
    expect(apr.getMonth()).toBe(3);
    expect(apr.getDate()).toBe(30);
  });

  it('advances to next month when current month billing anchor has passed', () => {
    const now = new Date(2026, 11, 18, 9, 0, 0); // Dec 18
    const next = computeNextBillingReset(15, now);
    expect(next.getFullYear()).toBe(2027);
    expect(next.getMonth()).toBe(0); // Jan
    expect(next.getDate()).toBe(15);

    const recent = computeMostRecentBillingAnchor(15, now);
    expect(recent.getFullYear()).toBe(2026);
    expect(recent.getMonth()).toBe(11);
    expect(recent.getDate()).toBe(15);
  });

  it('computes next UTC midnight cleanly', () => {
    const now = new Date('2026-12-09T14:30:00Z');
    const next = computeNextDailyUtcReset(now);
    expect(next.toISOString()).toBe('2026-12-10T00:00:00.000Z');
  });

  it('auto-refills 5h window up to remaining weekly headroom and clears weekly on 7d boundary', () => {
    const start = new Date('2026-12-01T10:00:00Z');
    const pools = buildInitialPoolsForTier('ai_ultra_20x', start);
    pools['gemini-app'] = {
      ...pools['gemini-app'],
      primaryRemainingPct: 10,
      weeklyRemainingPct: 65,
      windowStartedAt: start.toISOString(),
      weeklyAnchorAt: start.toISOString(),
    };

    // After 5h 10m -> 5h window refills to 65% (respecting weekly headroom)
    const after5h = new Date('2026-12-01T15:10:00Z');
    const res1 = evaluatePoolAutoResets(pools, 15, after5h);
    expect(res1.changed).toBe(true);
    expect(res1.pools['gemini-app'].primaryRemainingPct).toBe(65);
    expect(res1.pools['gemini-app'].windowStartedAt).toBeNull();

    // After 7d 1h -> weekly ceiling resets fully to 100%
    const after7d = new Date('2026-12-08T11:00:00Z');
    const res2 = evaluatePoolAutoResets(res1.pools, 15, after7d);
    expect(res2.changed).toBe(true);
    expect(res2.pools['gemini-app'].primaryRemainingPct).toBe(100);
    expect(res2.pools['gemini-app'].weeklyRemainingPct).toBe(100);
  });

  it('auto-resets monthly Flow credits and rolling 24h Jules tasks when boundaries pass', () => {
    const dec10 = new Date(2026, 11, 10, 12, 0, 0);
    const pools = buildInitialPoolsForTier('ai_pro', dec10);
    pools['google-flow'] = {
      ...pools['google-flow'],
      used: 750,
      lastResetAt: dec10.toISOString(),
    };
    pools['jules'] = {
      ...pools['jules'],
      used: 45,
      windowStartedAt: dec10.toISOString(),
    };

    const dec16 = new Date(2026, 11, 16, 12, 0, 0);
    const res = evaluatePoolAutoResets(pools, 15, dec16);
    expect(res.changed).toBe(true);
    expect(res.pools['google-flow'].used).toBe(0);
    expect(res.pools['jules'].used).toBe(0);
    expect(res.pools['jules'].windowStartedAt).toBeNull();
  });

  it('formats countdowns and GB/TB values cleanly', () => {
    expect(formatCountdown(0)).toBe('Ready');
    expect(formatCountdown(3 * 3600_000 + 5 * 60_000 + 9_000)).toBe('03:05:09');
    expect(formatCountdown(2 * 86400_000 + 4 * 3600_000, true)).toBe('2d 4h');
    expect(formatGb(400)).toBe('400 GB');
    expect(formatGb(5120)).toBe('5.00 TB');
    expect(formatGb(30720)).toBe('30.0 TB');
  });
});
