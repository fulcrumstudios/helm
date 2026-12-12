import type { ExtensionPoolObservation } from './parsers';

const OBS_STORAGE_KEY = 'pooldeck_ext_observations';
const SUMMARY_STORAGE_KEY = 'pooldeck_web_summary';
const EXT_VERSION = '2.2.0';

function postTelemetryToPage(observations: Record<string, ExtensionPoolObservation>): void {
  window.postMessage(
    {
      type: 'POOLDECK_EXT_TELEMETRY_V1',
      version: EXT_VERSION,
      sentAt: new Date().toISOString(),
      observations,
    },
    window.location.origin
  );
}

function pushStoredTelemetry(): void {
  chrome.storage.local.get([OBS_STORAGE_KEY], (res) => {
    const observations =
      res && typeof res[OBS_STORAGE_KEY] === 'object' && res[OBS_STORAGE_KEY]
        ? (res[OBS_STORAGE_KEY] as Record<string, ExtensionPoolObservation>)
        : {};
    postTelemetryToPage(observations);
  });
}

// Announce presence & send cached observations when PoolDeck loads
window.postMessage(
  { type: 'POOLDECK_EXT_HELLO_V1', version: EXT_VERSION },
  window.location.origin
);
pushStoredTelemetry();

// Listen for PoolDeck web requests and strictly sanitized web summary updates
window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'POOLDECK_REQUEST_EXT_SYNC') {
    pushStoredTelemetry();
    return;
  }

  if (data.type === 'POOLDECK_WEB_SUMMARY_V1' && data.summary && typeof data.summary === 'object') {
    const raw = data.summary as Record<string, unknown>;
    // Strictly allowlist non-sensitive summary fields only
    const cleanSummary = {
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      tierName: typeof raw.tierName === 'string' ? raw.tierName.slice(0, 48) : 'Google AI',
      agyGemini5h: typeof raw.agyGemini5h === 'number' ? Math.round(raw.agyGemini5h) : null,
      agyGeminiWk: typeof raw.agyGeminiWk === 'number' ? Math.round(raw.agyGeminiWk) : null,
      agyPartnerWk: typeof raw.agyPartnerWk === 'number' ? Math.round(raw.agyPartnerWk) : null,
      flowRemaining: typeof raw.flowRemaining === 'number' ? Math.round(raw.flowRemaining) : null,
      flowLimit: typeof raw.flowLimit === 'number' ? Math.round(raw.flowLimit) : null,
      cloudBalanceUsd: typeof raw.cloudBalanceUsd === 'number' ? Math.round(raw.cloudBalanceUsd) : null,
      balanceScore: typeof raw.balanceScore === 'number' ? Math.round(raw.balanceScore) : null,
      coolestPoolName: typeof raw.coolestPoolName === 'string' ? raw.coolestPoolName.slice(0, 48) : null,
      unverifiedGapCount: typeof raw.unverifiedGapCount === 'number' ? Math.round(raw.unverifiedGapCount) : 0,
    };
    chrome.storage.local.set({ [SUMMARY_STORAGE_KEY]: cleanSummary });
  }
});

// Relay live captures from other Google tabs immediately to open PoolDeck tab
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes[OBS_STORAGE_KEY]?.newValue) {
    postTelemetryToPage(
      changes[OBS_STORAGE_KEY].newValue as Record<string, ExtensionPoolObservation>
    );
  }
});
