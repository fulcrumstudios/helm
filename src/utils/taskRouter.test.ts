import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import { routeTaskIntent } from './taskRouter';

describe('routeTaskIntent', () => {
  const now = new Date('2026-12-10T12:00:00Z');

  it('routes image/icon generation to Google Flow Credits over Gemini App', () => {
    const state = buildDemoUltraState(now);
    const decision = routeTaskIntent('generate game icons and banners', state, now);

    expect(decision).not.toBeNull();
    expect(decision!.best.poolId).toBe('google-flow');
    expect(decision!.alternatives.length).toBeGreaterThan(0);
  });

  it('routes unit tests & PR tasks to idle Jules Coding Agent', () => {
    const state = buildDemoUltraState(now);
    state.pools['jules'].used = 0;
    const decision = routeTaskIntent('write unit tests and bugfix PRs', state, now);

    expect(decision).not.toBeNull();
    expect(decision!.best.poolId).toBe('jules');
  });

  it('routes architecture/code review to 100%-open Antigravity Claude & GPT when AGY Gemini is depleted', () => {
    const state = buildDemoUltraState(now);
    state.pools['antigravity'].primaryRemainingPct = 15;
    state.pools['antigravity'].weeklyRemainingPct = 20;
    state.pools['antigravity-partner'].primaryRemainingPct = 100;
    state.pools['antigravity-partner'].weeklyRemainingPct = 100;

    const decision = routeTaskIntent('refactor architecture and code review', state, now);
    expect(decision).not.toBeNull();
    expect(decision!.best.poolId).toBe('antigravity-partner');
  });

  it('returns null for unrelated short strings', () => {
    const state = buildDemoUltraState(now);
    expect(routeTaskIntent('hi', state, now)).toBeNull();
  });
});
