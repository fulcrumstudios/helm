import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import { generateNextMoveCards } from './nextMovesEngine';
import { applyPolishedOverlays, polishTopNextMoveCards } from './promptPolisher';

describe('promptPolisher (Opt-in LLM Prompt Polish for Next Moves)', () => {
  const now = new Date('2026-12-12T04:00:00Z');

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('polishes top cards via local Antigravity Bridge, ignores unknown IDs, and preserves fingerprints & routing', async () => {
    const state = buildDemoUltraState(now);
    const { topCards } = generateNextMoveCards(state, now);
    expect(topCards.length).toBeGreaterThanOrEqual(2);

    const mockFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          model: 'gemini-4-hydrogen-medium',
          response: JSON.stringify({
            cards: [
              {
                id: topCards[0].id,
                title: 'Sharpened Action Title',
                promptText: 'Context -> Crisp Polished Prompt -> Verify with vitest.',
                deliverable: 'Verified patch + tests',
              },
              {
                id: 'hallucinated-fake-id',
                title: 'Should be ignored',
                promptText: 'Ignore me',
                deliverable: 'None',
              },
            ],
          }),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await polishTopNextMoveCards(topCards, state);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(res.engineUsed).toBe('agy_bridge');
    expect(res.polishedCount).toBe(1);
    expect(res.overlays['hallucinated-fake-id']).toBeUndefined();

    const overlaid = applyPolishedOverlays(topCards, res.overlays);
    expect(overlaid[0].title).toBe('Sharpened Action Title');
    expect(overlaid[0].promptText).toContain('Crisp Polished Prompt');
    expect(overlaid[0].polishedBy).toContain('Antigravity');
    // Original safety invariants preserved untouched
    expect(overlaid[0].fingerprint).toBe(topCards[0].fingerprint);
    expect(overlaid[0].targetAgent).toBe(topCards[0].targetAgent);
    expect(overlaid[0].targetPoolId).toBe(topCards[0].targetPoolId);
    expect(overlaid[1].title).toBe(topCards[1].title);
  });

  it('returns an actionable error when both local bridge and Gemini API key are unavailable', async () => {
    const state = buildDemoUltraState(now);
    state.advisorConfig.savedApiKey = '';
    const { topCards } = generateNextMoveCards(state, now);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('ECONNREFUSED'));

    await expect(polishTopNextMoveCards(topCards, state)).rejects.toThrow(
      /npm run agy-bridge/i
    );
  });
});
