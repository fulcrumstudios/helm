import { describe, expect, it } from 'vitest';
import {
  parseAiStudioBillingPageText,
  parseChatGptUsagePageText,
  parseClaudeUsagePageText,
  parseFlowPageText,
  parseGeminiAppPageText,
  parseJulesPageText,
  parseNotebookLmPageText,
  parseSurfaceText,
} from '../../extension/src/parsers';
import { validateExtensionTelemetryMessage } from './extensionBridge';

describe('Chrome Extension read-only parsers & bridge validator', () => {
  const fixedNow = new Date('2026-12-10T18:00:00.000Z');

  it('extracts Google Flow remaining credits from both flow.google.com and labs.google', () => {
    const flowReal = parseSurfaceText(
      'flow.google.com',
      'ULTRA · 25,040 Google Flow credits · resets Jan 7 at 2:44 PM',
      fixedNow
    );
    expect(flowReal).not.toBeNull();
    expect(flowReal?.poolId).toBe('google-flow');
    expect(flowReal?.surfaceHost).toBe('flow.google.com');
    expect(flowReal?.remaining).toBe(25040);
    expect(flowReal?.resetHintText).toContain('Jan 7');

    const ratio = parseFlowPageText(
      'Flow Studio · 25,040 / 25,050 AI credits · Renews Jan 15 · Veo 3.1',
      fixedNow
    );
    expect(ratio?.remaining).toBe(25040);
    expect(ratio?.limit).toBe(25050);
    expect(ratio?.used).toBe(10);

    // Out-of-bounds nonsense is ignored
    const bogus = parseFlowPageText('9,999,999 credits remaining', fixedNow);
    expect(bogus).toBeNull();
  });

  it('extracts AI Studio Billing eligible monthly GCP promo credits & Prepay balance', () => {
    const unlocked = parseSurfaceText(
      'aistudio.google.com',
      'Prepay - AI Studio · Credit balance: $4.83 · Buy credits · Auto-reload: Off · Google Developer Program premium benefit - CREDIT_TYPE_MONTHLY · $99.45 of $100.00 available · $99.46 eligible GCP credits',
      fixedNow
    );
    expect(unlocked).not.toBeNull();
    expect(unlocked?.poolId).toBe('cloud-credits');
    expect(unlocked?.activePromoUsd).toBe(99.45);
    expect(unlocked?.limit).toBe(100);
    expect(unlocked?.prepayBalanceUsd).toBe(4.83);
    expect(unlocked?.apiBillingMode).toBe('prepay_ai_studio');

    const blocked = parseAiStudioBillingPageText(
      'Credit balance: -$0.17 · Buy credits · $99.46 eligible GCP credits',
      fixedNow
    );
    expect(blocked?.prepayBalanceUsd).toBe(-0.17);
    expect(blocked?.activePromoUsd).toBe(99.46);
  });

  it('extracts Gemini App rate-limit cooldown banners and explicit remaining %', () => {
    const wall = parseGeminiAppPageText(
      "You've reached your usage limit for Gemini 4 Neon. Limit resets in 2 hours 15 minutes.",
      fixedNow
    );
    expect(wall).not.toBeNull();
    expect(wall?.primaryRemainingPct).toBe(0);
    expect(wall?.exactPrimaryResetAt).toBe('2026-12-10T20:15:00.000Z');

    const pct = parseGeminiAppPageText(
      'Google AI Ultra · Five Hour Limit Remaining: 64%',
      fixedNow
    );
    expect(pct?.primaryRemainingPct).toBe(64);
    expect(pct?.tierHint).toBe('Google AI Ultra');
  });

  it('extracts Jules Daily session limit (0/300) and active concurrent slots', () => {
    const realJules = parseSurfaceText(
      'jules.google.com',
      'ULTRA · Daily session limit (0/300) · Jules will wind down on December 31, 2026.',
      fixedNow
    );
    expect(realJules).not.toBeNull();
    expect(realJules?.used).toBe(0);
    expect(realJules?.limit).toBe(300);
    expect(realJules?.remaining).toBe(300);

    const jules = parseJulesPageText(
      'Jules Dashboard · 14 / 300 daily tasks · 3 running tasks',
      fixedNow
    );
    expect(jules?.used).toBe(14);
    expect(jules?.limit).toBe(300);
    expect(jules?.remaining).toBe(286);
    expect(jules?.secondaryUsed).toBe(3);
  });

  it('extracts NotebookLM Audio/Video Overview usage and routes via parseSurfaceText', () => {
    const nlm = parseSurfaceText(
      'notebooklm.google.com',
      'NotebookLM Ultra · 4 / 20 Audio Overviews used today',
      fixedNow
    );
    expect(nlm?.used).toBe(4);
    expect(nlm?.limit).toBe(20);
    expect(nlm?.tierHint).toBe('NotebookLM Ultra');

    const directNlm = parseNotebookLmPageText('12 audio overviews remaining today', fixedNow);
    expect(directNlm?.remaining).toBe(12);
  });

  it('extracts optional Claude.ai and ChatGPT/Codex 5h & weekly usage percentages', () => {
    const claude = parseSurfaceText(
      'claude.ai',
      'Claude Pro · Plan usage limits · Current session 38% used · Resets in 3 hr 15 min · All models 22% used · Resets Thu 10:00 AM',
      fixedNow
    );
    expect(claude).not.toBeNull();
    expect(claude?.poolId).toBe('claude-code');
    expect(claude?.primaryRemainingPct).toBe(62);
    expect(claude?.weeklyRemainingPct).toBe(78);
    expect(claude?.tierHint).toBe('Claude Pro');
    expect(claude?.exactPrimaryResetAt).toBe('2026-12-10T21:15:00.000Z');

    const claudeWall = parseClaudeUsagePageText(
      "You've reached your usage limit. Resets in 1 hour 30 minutes.",
      fixedNow
    );
    expect(claudeWall?.primaryRemainingPct).toBe(0);

    const codex = parseSurfaceText(
      'chatgpt.com',
      'ChatGPT Plus · Codex Usage limits · 5-hour usage limit: 61% remaining · Resets in 2 hours 40 minutes · Weekly usage limit: 78% remaining',
      fixedNow
    );
    expect(codex).not.toBeNull();
    expect(codex?.poolId).toBe('openai-codex');
    expect(codex?.primaryRemainingPct).toBe(61);
    expect(codex?.weeklyRemainingPct).toBe(78);
    expect(codex?.tierHint).toBe('ChatGPT Plus');

    const codexUsed = parseChatGptUsagePageText(
      'Codex Usage limits · 5-hour limit 45% used · Weekly limit 25% used',
      fixedNow
    );
    expect(codexUsed?.primaryRemainingPct).toBe(55);
    expect(codexUsed?.weeklyRemainingPct).toBe(75);
  });

  it('validates and rejects malformed POOLDECK_EXT_TELEMETRY_V1 bridge payloads including cloud-credits and optional Claude/Codex', () => {
    const valid = validateExtensionTelemetryMessage({
      type: 'POOLDECK_EXT_TELEMETRY_V1',
      version: '2.2.0',
      sentAt: fixedNow.toISOString(),
      observations: {
        'google-flow': {
          poolId: 'google-flow',
          capturedAt: fixedNow.toISOString(),
          surfaceHost: 'flow.google.com',
          confidence: 'high',
          remaining: 25040,
          limit: 25050,
          used: 10,
          summary: '25,040 / 25,050 Flow credits left',
        },
        'cloud-credits': {
          poolId: 'cloud-credits',
          capturedAt: fixedNow.toISOString(),
          surfaceHost: 'aistudio.google.com',
          confidence: 'high',
          activePromoUsd: 99.46,
          prepayBalanceUsd: 4.83,
          apiBillingMode: 'prepay_ai_studio',
          summary: 'AI Studio Billing: $99.46 promo credits · Prepay $4.83',
        },
        'claude-code': {
          poolId: 'claude-code',
          capturedAt: fixedNow.toISOString(),
          surfaceHost: 'claude.ai',
          confidence: 'high',
          primaryRemainingPct: 62,
          weeklyRemainingPct: 78,
          summary: 'Claude.ai: 62% 5h left · 78% wk left',
        },
        'unknown-pool': {
          poolId: 'unknown-pool',
          capturedAt: fixedNow.toISOString(),
        },
      },
    });
    expect(valid).not.toBeNull();
    expect(valid?.observations).toHaveLength(3);
    expect(valid?.observations.map((o) => o.poolId)).toEqual([
      'google-flow',
      'cloud-credits',
      'claude-code',
    ]);
    expect(valid?.observations[2].weeklyRemainingPct).toBe(78);

    expect(validateExtensionTelemetryMessage({ type: 'WRONG_TYPE' })).toBeNull();
  });
});
