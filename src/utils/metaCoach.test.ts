import { describe, expect, it } from 'vitest';
import type { PromptOutcomeEvent } from '../types/dashboard';
import {
  applyBoundedPolicyPatch,
  createDefaultPlaybookPolicy,
  runBrowserMetaCoachAnalysis,
} from './metaCoach';

describe('metaCoach (Skill #2 pooldeck-prompt-meta)', () => {
  const now = new Date('2026-12-11T18:00:00Z');

  it('distinguishes copies from completions, caps weight shifts at ±10%, and preserves >=20% exploration floor', () => {
    const basePolicy = createDefaultPlaybookPolicy(now.toISOString());
    const makeEvt = (
      idx: number,
      event: PromptOutcomeEvent['event'],
      archetype: PromptOutcomeEvent['archetype'],
      targetAgent: PromptOutcomeEvent['targetAgent'],
      reason?: PromptOutcomeEvent['reason']
    ): PromptOutcomeEvent => ({
      v: 1,
      eventId: `e-${idx}`,
      cardId: `c-${idx}`,
      fingerprint: `fp-${idx}`,
      projectId: 'prj_1',
      projectName: 'PoolDeck',
      at: new Date(now.getTime() - idx * 3600 * 1000).toISOString(),
      event,
      reason,
      archetype,
      targetAgent,
      targetPoolId: targetAgent === 'codex_astra' ? 'openai-codex' : 'google-flow',
      policyVersion: 1,
      rank: 1,
      exploration: false,
    });

    const events: PromptOutcomeEvent[] = [
      makeEvt(1, 'copied', 'regression_tests', 'codex_astra'),
      makeEvt(2, 'completed', 'regression_tests', 'codex_astra'),
      makeEvt(3, 'copied', 'regression_tests', 'codex_astra'),
      makeEvt(4, 'completed', 'regression_tests', 'codex_astra'),
      makeEvt(5, 'dismissed', 'docs_launch_polish', 'antigravity_gemini', 'too_generic'),
      makeEvt(6, 'dismissed', 'docs_launch_polish', 'antigravity_gemini', 'too_generic'),
      makeEvt(7, 'dismissed', 'scoped_cleanup', 'claude_code', 'wrong_agent'),
      makeEvt(8, 'dismissed', 'scoped_cleanup', 'claude_code', 'wrong_agent'),
    ];

    const report = runBrowserMetaCoachAnalysis(events, basePolicy, now);
    expect(report.completedLast7d).toBe(2);
    expect(report.copyToDoneRatePct).toBe(100);
    expect(report.expiringPoolMovesCompleted).toBe(2);
    expect(report.dismissReasonCounts.too_generic).toBe(2);
    expect(report.dismissReasonCounts.wrong_agent).toBe(2);

    const boostProp = report.proposals.find((p) => p.key === 'regression_tests');
    const penaltyProp = report.proposals.find((p) => p.key === 'docs_launch_polish');
    const wrongAgentProp = report.proposals.find((p) => p.key === 'claude_code');

    expect(boostProp?.toValue).toBe(1.1);
    expect(penaltyProp?.toValue).toBe(0.9);
    expect(wrongAgentProp?.toValue).toBe(0.9);

    // Applying a huge exaggerated synthetic patch MUST still be clamped to <= +0.10!
    const patched = applyBoundedPolicyPatch(
      { ...basePolicy, explorationRate: 0.05 },
      { ...boostProp!, toValue: 2.5 },
      now
    );
    expect(patched.version).toBe(2);
    expect(patched.archetypeWeights.regression_tests).toBe(1.1);
    expect(patched.explorationRate).toBe(0.2);
  });
});
