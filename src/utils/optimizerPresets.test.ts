import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import { buildSampleGitHubRepos } from './githubContext';
import {
  buildPresetCopyPrompt,
  buildSampleOptimizationReport,
  parseStructuredReportJson,
} from './optimizerPresets';

describe('optimizerPresets', () => {
  const now = new Date('2026-12-09T18:00:00Z');

  it('builds preset copy prompts containing live Hot/Cold diagnostics and GitHub repos', () => {
    const state = buildDemoUltraState(now);
    state.githubContext = {
      username: 'fulcrumstudios',
      lastSyncedAt: now.toISOString(),
      repos: buildSampleGitHubRepos(now),
    };

    const prompt = buildPresetCopyPrompt(
      'coding_split',
      state,
      'Ship v2 of tactics-autobattler without hitting 5h cap',
      now
    );
    expect(prompt).toContain('Deterministic Pool Load-Balance Diagnostics');
    expect(prompt).toContain('tactics-autobattler');
    expect(prompt).toContain('Ship v2 of tactics-autobattler without hitting 5h cap');
    expect(prompt).toContain('Split Coding: Antigravity vs. Jules vs. Gemini');
  });

  it('defensively parses fenced JSON responses into StructuredOptimizationReport', () => {
    const fenced = `\`\`\`json
{
  "headlineDiagnosis": "Antigravity is hot while Jules is untouched.",
  "balanceSummary": "Shift async tests to Jules to free 40% of your 5h window.",
  "rebalanceMoves": [
    {
      "fromPool": "Google Antigravity",
      "toPool": "Jules Coding Agent",
      "taskToShift": "Unit test expansion",
      "repoTarget": "pooldeck",
      "whyItUnblocks": "Jules has a separate 24h pool.",
      "estimatedSavingsOrImpact": "Saves 40% of 5h quota"
    }
  ],
  "splitWorkflow": [
    {
      "stepNumber": 1,
      "phaseName": "Spec",
      "assignedPool": "Gemini App & Web",
      "toolOrModel": "Gemini 4 Carbon",
      "concreteAction": "Draft design doc"
    }
  ],
  "weeklyActionPlan": [
    {
      "text": "Queue 3 Jules PRs",
      "targetPool": "Jules Coding Agent"
    }
  ]
}
\`\`\``;

    const report = parseStructuredReportJson(fenced, {
      presetId: 'load_balance',
      presetTitle: 'Auto Load-Balance Bottlenecks',
      model: 'gemini-4-hydrogen',
      totalTokens: 980,
      now,
    });

    expect(report.headlineDiagnosis).toContain('Antigravity is hot');
    expect(report.rebalanceMoves).toHaveLength(1);
    expect(report.splitWorkflow).toHaveLength(1);
    expect(report.weeklyActionPlan).toHaveLength(1);
    expect(report.weeklyActionPlan[0].completed).toBe(false);
    expect(report.totalTokens).toBe(980);
  });

  it('rejects malformed JSON cleanly', () => {
    expect(() =>
      parseStructuredReportJson('not json', {
        presetId: 'load_balance',
        presetTitle: 'Test',
        model: 'gemini-4-hydrogen',
      })
    ).toThrow(/malformed JSON/);
  });

  it('generates a complete sample report referencing active repos', () => {
    const state = buildDemoUltraState(now);
    state.githubContext = {
      username: 'fulcrumstudios',
      lastSyncedAt: now.toISOString(),
      repos: buildSampleGitHubRepos(now),
    };
    const sample = buildSampleOptimizationReport(state, 'load_balance', now);
    expect(sample.rebalanceMoves.length).toBeGreaterThanOrEqual(3);
    expect(sample.splitWorkflow.length).toBeGreaterThanOrEqual(4);
    expect(sample.weeklyActionPlan.length).toBeGreaterThanOrEqual(3);
    expect(sample.rebalanceMoves[0].repoTarget).toBe('pooldeck');
  });
});
