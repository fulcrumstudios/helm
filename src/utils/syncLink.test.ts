import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import { sanitizeStateForCloudSync } from './googleOAuth';
import {
  buildOAuthPhoneSetupUrl,
  buildZeroLoginSnapshotUrl,
  decodeSnapshotFromHashValue,
} from './syncLink';

describe('syncLink & Drive cloud sanitization', () => {
  it('builds an OAuth phone setup URL carrying client ID, project ID, and open_sync flag', () => {
    const url = buildOAuthPhoneSetupUrl(
      'https://pooldeck.fulcrumstudios.dev/#old',
      '12345.apps.googleusercontent.com',
      'my-gcp-project'
    );
    expect(url).toContain('https://pooldeck.fulcrumstudios.dev/#');
    expect(url).toContain('oauth_client_id=12345.apps.googleusercontent.com');
    expect(url).toContain('gcp_project_id=my-gcp-project');
    expect(url).toContain('open_sync=1');
  });

  it('roundtrips a live dashboard state through buildZeroLoginSnapshotUrl without leaking API keys', async () => {
    const state = buildDemoUltraState(new Date('2026-12-10T10:00:00Z'));
    state.pools['antigravity'].primaryRemainingPct = 78;
    state.pools['antigravity'].weeklyRemainingPct = 71;
    state.pools['antigravity-partner'].primaryRemainingPct = 100;
    state.pools['google-flow'].used = 4200;
    state.advisorConfig.savedApiKey = 'AIza-SUPER-SECRET-KEY';
    state.advisorConfig.rememberApiKeyLocally = true;

    const url = await buildZeroLoginSnapshotUrl(
      'https://pooldeck.fulcrumstudios.dev/',
      state
    );
    expect(url).toContain('#snapshot=');
    expect(url).not.toContain('AIza-SUPER-SECRET-KEY');

    const rawHashValue = url.split('#snapshot=')[1];
    const restored = await decodeSnapshotFromHashValue(rawHashValue);

    expect(restored.selectedTier).toBe('ai_ultra_20x');
    expect(restored.pools['antigravity'].primaryRemainingPct).toBe(78);
    expect(restored.pools['antigravity'].weeklyRemainingPct).toBe(71);
    expect(restored.pools['antigravity-partner'].primaryRemainingPct).toBe(100);
    expect(restored.pools['google-flow'].used).toBe(4200);
    expect(restored.advisorConfig.savedApiKey).toBe('');
    expect(restored.advisorConfig.rememberApiKeyLocally).toBe(false);
  });

  it('strips savedApiKey before uploading state to Google Drive appDataFolder', () => {
    const state = buildDemoUltraState(new Date('2026-12-10T10:00:00Z'));
    state.advisorConfig.savedApiKey = 'AIza-DO-NOT-SYNC';
    state.advisorConfig.rememberApiKeyLocally = true;

    const sanitized = sanitizeStateForCloudSync(state);
    expect(sanitized.advisorConfig.savedApiKey).toBe('');
    expect(sanitized.advisorConfig.rememberApiKeyLocally).toBe(false);
  });
});
