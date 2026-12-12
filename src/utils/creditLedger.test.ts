import { describe, expect, it } from 'vitest';
import { buildDemoUltraState, buildExpiryIsoForMonth } from '../data/plans';
import type { CreditTranche } from '../types/dashboard';
import { applySpendFifo, calculatePlanRoi, computeCreditSummary } from './creditLedger';

describe('creditLedger', () => {
  it('computes 12-month UTC expiry date on exact last day of month regardless of local timezone', () => {
    expect(buildExpiryIsoForMonth('2026-01').slice(0, 10)).toBe('2027-01-31');
    expect(buildExpiryIsoForMonth('2026-02').slice(0, 10)).toBe('2027-02-28');
    expect(buildExpiryIsoForMonth('2026-12').slice(0, 10)).toBe('2027-12-31');
  });

  const now = new Date('2026-12-09T12:00:00Z');

  const sampleTranches: CreditTranche[] = [
    {
      id: 'expired-old',
      grantMonth: '2025-10',
      grantedUsd: 40,
      spentUsd: 10,
      expiresAt: '2026-10-31T23:59:59.000Z',
      claimed: true,
      source: 'monthly_grant',
    },
    {
      id: 'expiring-soon',
      grantMonth: '2026-01',
      grantedUsd: 40,
      spentUsd: 15,
      expiresAt: '2027-01-31T23:59:59.000Z',
      claimed: true,
      source: 'monthly_grant',
    },
    {
      id: 'active-later',
      grantMonth: '2026-11',
      grantedUsd: 100,
      spentUsd: 0,
      expiresAt: '2027-11-30T23:59:59.000Z',
      claimed: true,
      source: 'monthly_grant',
    },
    {
      id: 'unclaimed-dec',
      grantMonth: '2026-12',
      grantedUsd: 100,
      spentUsd: 0,
      expiresAt: '2027-12-31T23:59:59.000Z',
      claimed: false,
      source: 'monthly_grant',
    },
  ];

  it('summarizes active, unclaimed, expired, and expiring-soon balances accurately', () => {
    const summary = computeCreditSummary(sampleTranches, now);
    expect(summary.activeBalanceUsd).toBe(125); // 25 + 100
    expect(summary.unclaimedUsd).toBe(100);
    expect(summary.totalExpiredUnusedUsd).toBe(30);
    expect(summary.expiringSoonUsd).toBe(25);
    expect(summary.expiringSoonCount).toBe(1);
  });

  it('deducts spend strictly FIFO from earliest expiring claimed active tranches and tracks overflow', () => {
    // Spend $60: drains $25 from expiring-soon, then $35 from active-later (does NOT touch expired or unclaimed!)
    const res1 = applySpendFifo(sampleTranches, 60, now);
    expect(res1.appliedFromCreditsUsd).toBe(60);
    expect(res1.outOfPocketUsd).toBe(0);
    expect(res1.tranches.find((t) => t.id === 'expired-old')?.spentUsd).toBe(10);
    expect(res1.tranches.find((t) => t.id === 'expiring-soon')?.spentUsd).toBe(40);
    expect(res1.tranches.find((t) => t.id === 'active-later')?.spentUsd).toBe(35);
    expect(res1.tranches.find((t) => t.id === 'unclaimed-dec')?.spentUsd).toBe(0);

    // Spend $100 more: only $65 left active -> $35 out of pocket
    const res2 = applySpendFifo(res1.tranches, 100, now);
    expect(res2.appliedFromCreditsUsd).toBe(65);
    expect(res2.outOfPocketUsd).toBe(35);
  });

  it('computes monthly plan ROI breakdown on a populated demo workspace', () => {
    const demo = buildDemoUltraState(now);
    const roi = calculatePlanRoi(demo, now);
    expect(roi.effectiveMonthlyCostUsd).toBe(199.99);
    expect(roi.cloudCreditsMonthlyValueUsd).toBe(100);
    expect(roi.activatedPerksValueUsd).toBeGreaterThan(0);
    expect(roi.totalRealizedMonthlyValueUsd).toBeGreaterThan(150);
    expect(roi.coveragePct).toBeGreaterThan(75);
  });
});
