import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import { buildAdvisorSystemContext, buildSmartPromptSuggestions } from './geminiAdvisor';
import { buildSampleGitHubRepos } from './githubContext';

describe('geminiAdvisor', () => {
  it('compiles live PoolDeck balances, expiring credits, and only selected GitHub repos into system context', () => {
    const now = new Date('2026-12-09T18:00:00Z');
    const state = buildDemoUltraState(now);
    const sampleRepos = buildSampleGitHubRepos(now);
    // Exclude one repo to confirm filtering works
    sampleRepos[2].includedInContext = false;
    state.githubContext = {
      username: 'fulcrumstudios',
      lastSyncedAt: now.toISOString(),
      repos: sampleRepos,
    };
    // Make Flow 0% used to trigger underutilized callout
    state.pools['google-flow'].used = 0;

    const ctx = buildAdvisorSystemContext(state, now);
    expect(ctx).toContain('Google AI Ultra (20x)');
    expect(ctx).toContain('Google Flow Credits heavily underused: 25,000 of 25,000 remaining');
    expect(ctx).toContain('$35.50 in stacked Cloud / AI Studio credits expire within 60 days');
    expect(ctx).toContain('tactics-autobattler');
    expect(ctx).not.toContain('voice-lines-studio');
  });

  it('builds dynamic smart prompt chips referencing unused Flow credits and GitHub projects', () => {
    const now = new Date('2026-12-09T18:00:00Z');
    const state = buildDemoUltraState(now);
    state.pools['google-flow'].used = 0;
    state.githubContext = {
      username: 'fulcrumstudios',
      lastSyncedAt: now.toISOString(),
      repos: buildSampleGitHubRepos(now),
    };

    const chips = buildSmartPromptSuggestions(state, now);
    expect(chips.length).toBeGreaterThanOrEqual(3);
    expect(chips[0].label).toContain('25,000');
    expect(chips[0].prompt).toContain('my GitHub projects');
  });
});
