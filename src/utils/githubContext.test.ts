import { describe, expect, it } from 'vitest';
import {
  buildGitHubReadOnlyTokenUrl,
  buildSampleGitHubRepos,
  cleanReadmeExcerpt,
  createManualPrivateProject,
} from './githubContext';

describe('githubContext', () => {
  it('builds a pre-filled read-only fine-grained GitHub token URL', () => {
    const url = buildGitHubReadOnlyTokenUrl('fulcrumstudios');
    expect(url).toContain('https://github.com/settings/personal-access-tokens/new?');
    expect(url).toContain('contents=read');
    expect(url).toContain('expires_in=90');
    expect(url).toContain('target_name=fulcrumstudios');
  });

  it('creates a manual private project entry without requiring a token', () => {
    const proj = createManualPrivateProject({
      name: 'secret-game',
      language: 'TypeScript',
      description: 'Tactical autobattler with hero portraits',
      username: 'fulcrumstudios',
    });
    expect(proj.id).toBeLessThan(0);
    expect(proj.isPrivate).toBe(true);
    expect(proj.includedInContext).toBe(true);
    expect(proj.fullName).toBe('fulcrumstudios/secret-game');
  });
  it('cleans badge markdown, HTML tags, and code fences from README excerpts', () => {
    const raw = `[![Build](https://img.shields.io/badge/build-pass-green)](https://example.com)
# My Project
<p align="center">A <b>fast</b> game engine.</p>
\`\`\`ts
const x = 1;
\`\`\`
Works great on WebGL.`;

    const cleaned = cleanReadmeExcerpt(raw, 200);
    expect(cleaned).not.toContain('img.shields.io');
    expect(cleaned).not.toContain('<p');
    expect(cleaned).toContain('My Project');
    expect(cleaned).toContain('Works great on WebGL.');
  });

  it('provides realistic sample GitHub repos enabled in context by default', () => {
    const repos = buildSampleGitHubRepos(new Date('2026-12-09T12:00:00Z'));
    expect(repos.length).toBeGreaterThanOrEqual(3);
    expect(repos.every((r) => r.includedInContext)).toBe(true);
    expect(repos.every((r) => Boolean(r.readmeExcerpt))).toBe(true);
  });
});
