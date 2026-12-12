import { describe, expect, it } from 'vitest';
import { searchFeatures } from './featureMap';

describe('featureMap', () => {
  it('routes Nano Banana 3 across Gemini App, Google Flow Credits, and Cloud / AI Studio Credits', () => {
    const matches = searchFeatures('nano banana 3');
    expect(matches.length).toBeGreaterThan(0);
    const banana = matches[0];
    expect(banana.id).toBe('nano-banana-3');
    const poolIds = banana.routes.map((r) => r.poolId);
    expect(poolIds).toEqual(['gemini-app', 'google-flow', 'cloud-credits']);
  });

  it('matches aliases like Claude, Veo, Genie 4, and Deep Research', () => {
    expect(searchFeatures('claude')[0]?.routes[0]?.poolId).toBe('antigravity-partner');
    expect(searchFeatures('genie 4')[0]?.id).toBe('project-genie');
    expect(searchFeatures('deep research')[0]?.id).toBe('deep-research');
    expect(searchFeatures('veo')[0]?.id).toBe('veo-video');
  });
});
