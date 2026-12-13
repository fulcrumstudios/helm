import { describe, expect, it } from 'vitest';
import { buildDemoUltraState, buildFreshState } from '../data/plans';
import { resolveLiveWorkflowRecipe } from './workflowRecipes';

describe('Live Multi-Pool Workflow Launchers (Recipe Mode)', () => {
  const fixedNow = new Date('2026-12-10T18:00:00.000Z');

  it('auto-reroutes Launch Video Step 3 to AI Studio Web Speech + Lyria ($0) when Cloud credits are depleted', () => {
    const state = buildDemoUltraState(fixedNow);
    state.poolFlags = {
      'cloud-credits': {
        depleted: true,
        note: '402 prepayment credits depleted',
        flaggedAt: fixedNow.toISOString(),
        source: 'mcp_agent',
      },
    };

    const resolved = resolveLiveWorkflowRecipe('recipe-launch-video', state, {
      customProjectName: 'PoolDeck',
      now: fixedNow,
    });

    const step3 = resolved.steps.find((s) => s.id === 'vid-3-audio');
    expect(step3).toBeDefined();
    expect(step3?.poolId).toBe('gemini-app');
    expect(step3?.toolLabel).toContain('AI Studio Web Speech');
    expect(step3?.reroutedFrom?.poolId).toBe('cloud-credits');
    expect(step3?.promptText).toContain('PoolDeck');
    expect(resolved.reroutedCount).toBeGreaterThanOrEqual(1);
  });

  it('auto-reroutes Feature Ship Step 2 off Antigravity Gemini when 5h pool is hot (<20%)', () => {
    const state = buildDemoUltraState(fixedNow);
    state.pools['antigravity'].primaryRemainingPct = 8;
    state.pools['antigravity-partner'].primaryRemainingPct = 100;
    state.pools['antigravity-partner'].weeklyRemainingPct = 100;

    const resolved = resolveLiveWorkflowRecipe('recipe-feature-ship', state, {
      targetRepo: {
        id: 42,
        name: 'pooldeck',
        fullName: 'fulcrumstudios/pooldeck',
        description: 'PoolDeck dashboard',
        language: 'TypeScript',
        topics: [],
        stars: 10,
        isPrivate: false,
        pushedAt: fixedNow.toISOString(),
        htmlUrl: 'https://github.com/fulcrumstudios/pooldeck',
        homepage: null,
        includedInContext: true,
      },
      now: fixedNow,
    });

    const step2 = resolved.steps.find((s) => s.id === 'feat-2-build');
    expect(step2?.poolId).toBe('antigravity-partner');
    expect(step2?.reroutedFrom?.poolId).toBe('antigravity');
    expect(step2?.promptText).toContain('pooldeck');
    expect(step2?.promptText).toContain('TypeScript');
  });

  it('adapts Launch Video gracefully on Free tier where Flow credits are locked', () => {
    const freeState = buildFreshState('free', 15, false);
    const resolved = resolveLiveWorkflowRecipe('recipe-launch-video', freeState, {
      customProjectName: 'MyIndieApp',
      now: fixedNow,
    });
    const broll = resolved.steps.find((s) => s.id === 'vid-2-broll');
    expect(broll?.poolId).not.toBe('google-flow');
    expect(broll?.reroutedFrom?.poolId).toBe('google-flow');
  });
});
