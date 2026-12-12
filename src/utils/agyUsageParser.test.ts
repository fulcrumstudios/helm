import { describe, expect, it } from 'vitest';
import {
  isAllowedLocalBridgeUrl,
  parseAgyUsageOutput,
} from './agyUsageParser';
import { parseScreenshotExtractionJson } from './screenshotSync';
import { evaluatePoolAutoResets, getPoolResetInfo } from './resetTimers';
import { buildInitialPoolsForTier } from '../data/plans';

const REAL_AGY_JSON = JSON.stringify({
  conversation_id: '',
  status: 'SUCCESS',
  response:
    'Gemini Models\tWeekly Limit Remaining\t71%\t2026-12-15T00:46:50Z\nGemini Models\tFive Hour Limit Remaining\t78%\t2026-12-10T00:35:11Z\nClaude and GPT models\tWeekly Limit Remaining\t100%\t\nClaude and GPT models\tFive Hour Limit Remaining\t100%\t\n',
  command: {
    name: 'usage',
    data: {
      description: 'Within each group, models share a weekly limit and a 5-hour limit.',
      groups: [
        {
          name: 'Gemini Models',
          description:
            'Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Hydrogen, Orchestrator (Neon)',
          buckets: [
            {
              id: 'gemini-weekly',
              name: 'Weekly Limit Remaining',
              window: 'weekly',
              remaining_fraction: 0.7075999975204468,
              reset_time: '2026-12-15T00:46:50Z',
            },
            {
              id: 'gemini-5h',
              name: 'Five Hour Limit Remaining',
              window: '5h',
              remaining_fraction: 0.7812,
              reset_time: '2026-12-10T00:35:11Z',
            },
          ],
        },
        {
          name: 'Claude and GPT models',
          description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5',
          buckets: [
            {
              id: '3p-weekly',
              name: 'Weekly Limit Remaining',
              window: 'weekly',
              remaining_fraction: 1,
            },
            {
              id: '3p-5h',
              name: 'Five Hour Limit Remaining',
              window: '5h',
              remaining_fraction: 1,
            },
          ],
        },
      ],
    },
  },
});

const REAL_AGY_TEXT = `Gemini Models\tWeekly Limit Remaining\t71%\t2026-12-15T00:46:50Z
Gemini Models\tFive Hour Limit Remaining\t100%\t2026-12-10T05:35:11Z
Claude and GPT models\tWeekly Limit Remaining\t100%\t
Claude and GPT models\tFive Hour Limit Remaining\t100%\t`;

describe('agyUsageParser & screenshotSync', () => {
  it('parses official `agy usage --json` output into Gemini and Claude/GPT pools with exact ISO resets', () => {
    const now = new Date('2026-12-10T00:34:00Z');
    const parsed = parseAgyUsageOutput(REAL_AGY_JSON, now);

    expect(parsed.groups).toHaveLength(2);
    const gemini = parsed.groups.find((g) => g.poolId === 'antigravity');
    const partner = parsed.groups.find((g) => g.poolId === 'antigravity-partner');

    expect(gemini).toBeDefined();
    expect(gemini?.weeklyRemainingPct).toBe(71);
    expect(gemini?.fiveHourRemainingPct).toBe(78);
    expect(gemini?.weeklyResetAt).toBe('2026-12-15T00:46:50.000Z');
    expect(gemini?.fiveHourResetAt).toBe('2026-12-10T00:35:11.000Z');
    expect(gemini?.models).toContain('Gemini 4 Neon');

    expect(partner).toBeDefined();
    expect(partner?.weeklyRemainingPct).toBe(100);
    expect(partner?.fiveHourRemainingPct).toBe(100);
    expect(partner?.fiveHourResetAt).toBeNull();
    expect(partner?.models).toContain('Claude Opus 5.5');
  });

  it('parses plain-text tab-separated `agy usage` output', () => {
    const parsed = parseAgyUsageOutput(REAL_AGY_TEXT, new Date('2026-12-10T00:36:00Z'));
    expect(parsed.groups).toHaveLength(2);
    const gemini = parsed.groups.find((g) => g.poolId === 'antigravity');
    expect(gemini?.weeklyRemainingPct).toBe(71);
    expect(gemini?.fiveHourRemainingPct).toBe(100);
    expect(gemini?.fiveHourResetAt).toBe('2026-12-10T05:35:11.000Z');
  });

  it('restricts local bridge URL strictly to loopback hosts', () => {
    expect(isAllowedLocalBridgeUrl('http://127.0.0.1:47321')).toBe(true);
    expect(isAllowedLocalBridgeUrl('http://localhost:47321')).toBe(true);
    expect(isAllowedLocalBridgeUrl('https://evil.example.com')).toBe(false);
    expect(isAllowedLocalBridgeUrl('http://192.168.1.50:47321')).toBe(false);
  });

  it('uses exact ISO reset timestamps from agy sync and refills 5h to 100% while weekly headroom remains', () => {
    const beforeReset = new Date('2026-12-10T00:34:00Z');
    const pools = buildInitialPoolsForTier('ai_ultra_20x', beforeReset);
    pools['antigravity'] = {
      ...pools['antigravity'],
      primaryRemainingPct: 78,
      weeklyRemainingPct: 71,
      exactPrimaryResetAt: '2026-12-10T00:35:11.000Z',
      exactWeeklyResetAt: '2026-12-15T00:46:50.000Z',
      verifiedSource: 'agy_cli_live',
    };

    const info = getPoolResetInfo(pools['antigravity'], 18, beforeReset);
    expect(info.primaryResetAt?.toISOString()).toBe('2026-12-10T00:35:11.000Z');
    expect(info.secondaryResetAt?.toISOString()).toBe('2026-12-15T00:46:50.000Z');

    const after5hReset = new Date('2026-12-10T00:36:00Z');
    const res = evaluatePoolAutoResets(pools, 18, after5hReset);
    expect(res.changed).toBe(true);
    expect(res.pools['antigravity'].primaryRemainingPct).toBe(100);
    expect(res.pools['antigravity'].weeklyRemainingPct).toBe(71);
    expect(res.pools['antigravity'].exactPrimaryResetAt).toBeNull();
  });

  it('parses multimodal Gemini screenshot extraction JSON cleanly', () => {
    const raw = JSON.stringify({
      detectedScreen: 'Antigravity Mobile Settings',
      summary: 'Gemini Models 71% weekly / 78% 5h; Claude and GPT 100% / 100%.',
      updates: [
        {
          poolId: 'antigravity',
          primaryRemainingPct: 78,
          weeklyRemainingPct: 71,
          primaryResetMinutes: 1,
          weeklyResetHours: 120,
        },
        {
          poolId: 'antigravity-partner',
          primaryRemainingPct: 100,
          weeklyRemainingPct: 100,
        },
      ],
    });
    const parsed = parseScreenshotExtractionJson(raw, new Date('2026-12-10T00:34:00Z'));
    expect(parsed.detectedScreen).toBe('Antigravity Mobile Settings');
    expect(parsed.updates).toHaveLength(2);
    expect(parsed.updates[0].primaryRemainingPct).toBe(78);
    expect(parsed.updates[0].weeklyRemainingPct).toBe(71);
    expect(parsed.updates[1].poolId).toBe('antigravity-partner');
  });
});
