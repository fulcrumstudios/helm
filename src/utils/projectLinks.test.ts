import { describe, expect, it } from 'vitest';
import {
  buildImproveLinkedProjectsPrompt,
  buildProjectLinksContextBlock,
  extractUrlsFromText,
  normalizeDroppedUrl,
  parseGitHubRepoUrl,
  resolveProjectLink,
} from './projectLinks';

describe('projectLinks', () => {
  it('normalizes bare domains, strips trailing punctuation, and extracts multiple URLs from chat text', () => {
    expect(normalizeDroppedUrl('github.com/fulcrumstudios/helm')).toBe(
      'https://github.com/fulcrumstudios/helm'
    );
    expect(normalizeDroppedUrl('(https://helm.fulcrumstudios.dev/demo/).')).toBe(
      'https://helm.fulcrumstudios.dev/demo/'
    );
    expect(normalizeDroppedUrl('not a url at all')).toBeNull();

    const extracted = extractUrlsFromText(
      'Check https://github.com/fulcrumstudios/helm, and https://fulcrumstudios.itch.io/tactics!'
    );
    expect(extracted).toEqual([
      'https://github.com/fulcrumstudios/helm',
      'https://fulcrumstudios.itch.io/tactics',
    ]);
  });

  it('parses GitHub repo URLs while ignoring reserved non-repo GitHub paths', () => {
    expect(parseGitHubRepoUrl('https://github.com/fulcrumstudios/helm/tree/main')).toEqual({
      owner: 'fulcrumstudios',
      repo: 'helm',
    });
    expect(parseGitHubRepoUrl('https://github.com/settings/tokens')).toBeNull();
    expect(parseGitHubRepoUrl('https://itch.io/games/free')).toBeNull();
  });

  it('resolves non-GitHub public web URLs into URL Context chips and builds tailored improvement prompts', async () => {
    const link = await resolveProjectLink('https://fulcrumstudios.itch.io/tactics-arena');
    expect(link.kind).toBe('web');
    expect(link.hostname).toBe('fulcrumstudios.itch.io');
    expect(link.url).toBe('https://fulcrumstudios.itch.io/tactics-arena');

    const block = buildProjectLinksContextBlock([link]);
    expect(block).toContain('Dropped / Attached Project Links');
    expect(block).toContain('https://fulcrumstudios.itch.io/tactics-arena');

    const prompt = buildImproveLinkedProjectsPrompt([link]);
    expect(prompt).toContain('https://fulcrumstudios.itch.io/tactics-arena');
    expect(prompt).toContain('Flow credits');
  });
});
