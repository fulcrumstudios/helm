import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import { BUILTIN_SPECS_FEED } from '../data/planNotices';
import { getActivePlanNotices, getPoolSunsetNotice, isPoolSunsetPast } from './planRadar';
import { routeTaskIntent } from './taskRouter';
import { resolveLiveWorkflowRecipe } from './workflowRecipes';

describe('Plan Sunset & Spec Drift Radar', () => {
  it('detects Jules Dec 31, 2026 sunset countdown before cutoff and flips to sunset active after cutoff', () => {
    const before = new Date('2026-12-10T18:00:00.000Z');
    const after = new Date('2027-01-02T12:00:00.000Z');
    const state = buildDemoUltraState(before);

    const activeBefore = getActivePlanNotices(state, BUILTIN_SPECS_FEED.notices, before);
    expect(activeBefore.some((n) => n.id === 'notice-jules-sunset-2026')).toBe(true);
    const julesBefore = getPoolSunsetNotice('jules', BUILTIN_SPECS_FEED.notices, before);
    expect(julesBefore?.isPastEffective).toBe(false);
    expect(julesBefore?.daysUntilEffective).toBeGreaterThan(0);

    expect(isPoolSunsetPast('jules', BUILTIN_SPECS_FEED.notices, before)).toBe(false);
    expect(isPoolSunsetPast('jules', BUILTIN_SPECS_FEED.notices, after)).toBe(true);

    // Dismissing hides the notice from active banner list
    state.dismissedNoticeIds = ['notice-jules-sunset-2026'];
    expect(getActivePlanNotices(state, BUILTIN_SPECS_FEED.notices, before)).toHaveLength(0);
  });

  it('auto-reroutes Task Router and Live Workflow Recipes off Jules once sunset date passes', () => {
    const after = new Date('2027-01-02T12:00:00.000Z');
    const state = buildDemoUltraState(after);

    const routed = routeTaskIntent('write unit tests and bugfix PRs', state, after);
    expect(routed).not.toBeNull();
    expect(routed?.best.poolId).not.toBe('jules');

    const recipe = resolveLiveWorkflowRecipe('recipe-feature-ship', state, {
      customProjectName: 'PoolDeck',
      now: after,
    });
    const step4 = recipe.steps.find((s) => s.id === 'feat-4-tests');
    expect(step4?.poolId).not.toBe('jules');
    expect(step4?.reroutedFrom?.poolId).toBe('jules');
  });
});
