import { beforeEach, describe, expect, it } from 'vitest';
import { buildFreshState } from '../data/plans';
import { useDashboardStore } from '../store/useDashboardStore';
import {
  buildGeminiSelfAuditPrompt,
  detectUnverifiedDashboardGaps,
  parseGeminiSelfAuditReply,
} from './geminiSelfAudit';

describe('Ask My Gemini missing-data auto-fill bridge', () => {
  const fixedNow = new Date('2026-12-10T18:00:00.000Z');

  beforeEach(() => {
    useDashboardStore.getState().resetAllData();
  });

  it('dynamically skips pools that are already live-verified within 24h', () => {
    const state = buildFreshState('ai_ultra_20x', 15, false);
    state.pools['antigravity'].verifiedSource = 'agy_cli_live';
    state.pools['antigravity'].lastVerifiedAt = fixedNow.toISOString();
    state.pools['google-one-storage'].verifiedSource = 'google_oauth';
    state.pools['google-one-storage'].lastVerifiedAt = fixedNow.toISOString();
    state.pools['google-flow'].verifiedSource = 'extension_live';
    state.pools['google-flow'].lastVerifiedAt = fixedNow.toISOString();

    const { gaps, skippedLiveLabels } = detectUnverifiedDashboardGaps(state, fixedNow);
    const gapIds = gaps.map((g) => g.id);

    expect(gapIds).not.toContain('pool:google-one-storage');
    expect(gapIds).not.toContain('pool:google-flow');
    expect(gapIds).toContain('plan_billing');
    expect(gapIds).toContain('cloud_credits');
    expect(skippedLiveLabels.length).toBeGreaterThanOrEqual(3);

    const prompt = buildGeminiSelfAuditPrompt(state, gapIds, { includeMarinerInstructions: true }, fixedNow);
    expect(prompt).toContain('NEVER guess');
    expect(prompt).toContain('Project Mariner');
    expect(prompt).not.toContain('"google-flow"');
  });

  it('parses markdown-wrapped Gemini JSON, ignores nulls, rejects out-of-range values, and applies cleanly to store', () => {
    useDashboardStore.getState().selectTier('ai_ultra_20x', { completeOnboarding: true });
    const state = useDashboardStore.getState();

    const reply = `Sure! I searched your Gmail and screenshots:
\`\`\`json
{
  "schema": "pooldeck_self_audit_v1",
  "plan": {
    "tierId": "ai_ultra_20x",
    "billingDayOfMonth": 22,
    "monthlyPriceUsd": 249.99,
    "evidence": "Gmail receipt Google One AI Ultra Nov 22"
  },
  "cloudCreditClaims": [
    {
      "grantMonth": "2026-12",
      "grantedUsd": 100,
      "claimed": true,
      "evidence": "Gmail email Cloud credit applied Dec 2"
    }
  ],
  "perks": {
    "perk-yt-premium": { "active": true, "evidence": "YouTube Premium Family receipt" }
  },
  "pools": {
    "google-flow": { "remaining": 24500, "limit": 25000, "evidence": "Attached Flow screenshot" },
    "jules": { "remaining": 999999, "evidence": "Bogus number should be rejected" },
    "gemini-app": { "primaryRemainingPct": null, "evidence": null }
  }
}
\`\`\`
Hope that helps!`;

    const parsed = parseGeminiSelfAuditReply(reply, state);
    expect(parsed.warnings.some((w) => w.includes('Jules'))).toBe(true);
    expect(parsed.proposals.some((p) => p.patch.kind === 'billing_day')).toBe(true);
    expect(parsed.proposals.some((p) => p.patch.kind === 'cloud_credit_claim')).toBe(true);
    expect(parsed.proposals.some((p) => p.patch.kind === 'perk_status')).toBe(true);
    expect(parsed.proposals.some((p) => p.patch.kind === 'pool_numeric')).toBe(true);
    // Null gemini-app should NOT create a proposal
    expect(parsed.proposals.some((p) => p.patch.kind === 'pool_percent')).toBe(false);

    const appliedCount = useDashboardStore.getState().applyGeminiSelfAuditProposals(parsed.proposals);
    expect(appliedCount).toBe(parsed.proposals.length);

    const next = useDashboardStore.getState();
    expect(next.billingDayOfMonth).toBe(22);
    expect(next.pools['google-flow'].used).toBe(500);
    expect(next.pools['google-flow'].verifiedSource).toBe('gemini_self_audit');
    expect(next.perks.find((p) => p.id === 'perk-yt-premium')?.verifiedVia).toBe('gemini_audit');
    expect(
      next.creditTranches.some((t) => t.grantMonth === '2026-12' && t.claimed)
    ).toBe(true);
  });
});
