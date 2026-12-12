import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import {
  hasPublicCloudSyncOAuth,
  resolveOAuthClientForScopes,
  sanitizeStateForCloudSync,
} from './googleOAuth';

describe('Two-tier Google OAuth resolution & Cloud Sync sanitization', () => {
  it('uses built-in public OAuth Client ID for 1-Tap Cloud Sync when non-sensitive scopes only', () => {
    expect(hasPublicCloudSyncOAuth('12345-public.apps.googleusercontent.com')).toBe(true);
    expect(hasPublicCloudSyncOAuth('')).toBe(false);

    const res = resolveOAuthClientForScopes({
      userClientId: '',
      includeDrive: false,
      includeCloudMonitoring: false,
      publicClientIdOverride: '12345-public.apps.googleusercontent.com',
    });
    expect(res.mode).toBe('public_cloud_sync');
    expect(res.clientId).toBe('12345-public.apps.googleusercontent.com');
    expect(res.requiresCustomClientId).toBe(false);
  });

  it('requires a custom BYO GCP Client ID whenever sensitive Drive or Cloud Monitoring scopes are checked', () => {
    const blocked = resolveOAuthClientForScopes({
      userClientId: '',
      includeDrive: true,
      includeCloudMonitoring: false,
      publicClientIdOverride: '12345-public.apps.googleusercontent.com',
    });
    expect(blocked.mode).toBe('missing');
    expect(blocked.requiresCustomClientId).toBe(true);

    const allowed = resolveOAuthClientForScopes({
      userClientId: '99999-custom.apps.googleusercontent.com',
      includeDrive: true,
      includeCloudMonitoring: true,
      publicClientIdOverride: '12345-public.apps.googleusercontent.com',
    });
    expect(allowed.mode).toBe('custom_byo');
    expect(allowed.clientId).toBe('99999-custom.apps.googleusercontent.com');
  });

  it('always strips saved Gemini API keys before syncing to Google Drive appDataFolder', () => {
    const demo = buildDemoUltraState(new Date('2026-12-10T12:00:00Z'));
    demo.advisorConfig.rememberApiKeyLocally = true;
    demo.advisorConfig.savedApiKey = 'AIzaSySecretTestKey1234567890';

    const sanitized = sanitizeStateForCloudSync(demo);
    expect(sanitized.advisorConfig.rememberApiKeyLocally).toBe(false);
    expect(sanitized.advisorConfig.savedApiKey).toBe('');
  });
});
