import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import { generateNextMoveCards } from './nextMovesEngine';

describe('nextMovesEngine (Skill #1 pooldeck-prompt-agent)', () => {
  const now = new Date('2026-12-11T18:00:00Z');

  it('generates 3 diverse, grounded prompt cards with an exploration slot and respects opt-in Codex routing', () => {
    const state = buildDemoUltraState(now);
    // Codex OFF initially -> must NOT assign codex_astra
    const withoutCodex = generateNextMoveCards(state, now);
    expect(withoutCodex.topCards).toHaveLength(3);
    expect(withoutCodex.cards.every((c) => c.targetAgent !== 'codex_astra')).toBe(true);
    expect(withoutCodex.topCards.some((c) => c.exploration)).toBe(true);

    // Enable Codex with high open capacity -> routes independent reviews/tests to Codex GPT-6.3-Astra!
    state.externalSubscriptions = {
      claudeEnabled: true,
      claudeTier: 'pro',
      codexEnabled: true,
      codexTier: 'plus',
    };
    state.pools['openai-codex'].visible = true;
    state.pools['openai-codex'].primaryRemainingPct = 85;
    state.pools['openai-codex'].weeklyRemainingPct = 90;

    const withCodex = generateNextMoveCards(state, now);
    expect(withCodex.cards.some((c) => c.targetAgent === 'codex_astra')).toBe(true);
    // Safe launch command must be a fixed executable template with zero raw prompt interpolation
    const codexCard = withCodex.cards.find((c) => c.targetAgent === 'codex_astra');
    expect(codexCard?.safeLaunchCommand).toBe('codex -m gpt-6.3-astra');
  });

  it('filters out dismissed fingerprints inside cooldown and excludes depleted pools', () => {
    const state = buildDemoUltraState(now);
    const firstRun = generateNextMoveCards(state, now);
    const firstCard = firstRun.topCards[0];

    state.playbookPolicy = {
      version: 2,
      updatedAt: now.toISOString(),
      explorationRate: 0.2,
      archetypeWeights: {},
      agentWeights: {},
      projectArchetypeMultipliers: {},
      mutedProjectIds: [],
      cooldownUntilByFingerprint: {
        [firstCard.fingerprint]: new Date(now.getTime() + 5 * 24 * 3600 * 1000).toISOString(),
      },
      activeMetaRules: [],
    };
    state.poolFlags = {
      'google-flow': {
        depleted: true,
        note: 'Flow empty',
        flaggedAt: now.toISOString(),
        source: 'manual',
      },
    };

    const nextRun = generateNextMoveCards(state, now);
    expect(nextRun.cards.some((c) => c.fingerprint === firstCard.fingerprint)).toBe(false);
    expect(nextRun.cards.some((c) => c.targetPoolId === 'google-flow')).toBe(false);
  });
});
