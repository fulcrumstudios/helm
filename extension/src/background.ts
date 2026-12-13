const OBS_STORAGE_KEY = 'pooldeck_ext_observations';
const SUMMARY_STORAGE_KEY = 'pooldeck_web_summary';
const ALARM_NAME = 'pooldeck-badge-refresh';

interface StoredSummary {
  agyGemini5h?: number | null;
  agyGeminiWk?: number | null;
  flowRemaining?: number | null;
  tierName?: string;
  updatedAt?: string;
}

interface StoredObservation {
  poolId: string;
  primaryRemainingPct?: number;
  remaining?: number;
  summary?: string;
}

const OPTIONAL_OBSERVERS: Array<{ id: string; origin: string }> = [
  { id: 'pooldeck-claude-observer', origin: 'https://claude.ai/*' },
  { id: 'pooldeck-chatgpt-observer', origin: 'https://chatgpt.com/*' },
];

async function syncOptionalContentScripts(): Promise<void> {
  if (!chrome.permissions?.contains || !chrome.scripting?.registerContentScripts) return;
  try {
    const existing = await chrome.scripting.getRegisteredContentScripts();
    const existingIds = new Set(existing.map((s) => s.id));

    for (const item of OPTIONAL_OBSERVERS) {
      const granted = await chrome.permissions.contains({ origins: [item.origin] });
      if (granted && !existingIds.has(item.id)) {
        await chrome.scripting.registerContentScripts([
          {
            id: item.id,
            matches: [item.origin],
            js: ['content-observer.js'],
            runAt: 'document_idle',
            persistAcrossSessions: true,
          },
        ]);
      } else if (!granted && existingIds.has(item.id)) {
        await chrome.scripting.unregisterContentScripts({ ids: [item.id] });
      }
    }
  } catch {
    // Ignore transient registration races
  }
}

function updateBadge(): void {
  chrome.storage.local.get([SUMMARY_STORAGE_KEY, OBS_STORAGE_KEY], (res) => {
    const summary = (res?.[SUMMARY_STORAGE_KEY] || {}) as StoredSummary;
    const obs = (res?.[OBS_STORAGE_KEY] || {}) as Record<string, StoredObservation>;

    const candidates: number[] = [];
    if (typeof summary.agyGemini5h === 'number') candidates.push(summary.agyGemini5h);
    if (typeof obs['gemini-app']?.primaryRemainingPct === 'number') {
      candidates.push(obs['gemini-app'].primaryRemainingPct);
    }

    if (candidates.length > 0) {
      const lowest = Math.min(...candidates);
      const text = lowest >= 100 ? '100' : `${lowest}%`;
      const color = lowest <= 20 ? '#e11d48' : lowest <= 50 ? '#d97706' : '#059669';
      chrome.action.setBadgeText({ text });
      chrome.action.setBadgeBackgroundColor({ color });
      chrome.action.setTitle({
        title: `PoolDeck · Lowest 5h pool: ${lowest}%${
          typeof summary.flowRemaining === 'number'
            ? ` · Flow: ${summary.flowRemaining.toLocaleString()} cr`
            : ''
        }`,
      });
      return;
    }

    const flowRem = obs['google-flow']?.remaining ?? summary.flowRemaining;
    if (typeof flowRem === 'number') {
      const shortFlow = flowRem >= 1000 ? `${Math.round(flowRem / 1000)}k` : String(flowRem);
      chrome.action.setBadgeText({ text: shortFlow });
      chrome.action.setBadgeBackgroundColor({ color: '#2563eb' });
      chrome.action.setTitle({ title: `PoolDeck · Flow: ${flowRem.toLocaleString()} credits` });
      return;
    }

    chrome.action.setBadgeText({ text: '' });
    chrome.action.setTitle({ title: 'PoolDeck — Open a supported AI surface or PoolDeck to sync' });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  void syncOptionalContentScripts();
  updateBadge();
});

chrome.runtime.onStartup?.addListener(() => {
  void syncOptionalContentScripts();
  updateBadge();
});

chrome.permissions?.onAdded?.addListener(() => {
  void syncOptionalContentScripts();
});

chrome.permissions?.onRemoved?.addListener(() => {
  void syncOptionalContentScripts();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    updateBadge();
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes[OBS_STORAGE_KEY] || changes[SUMMARY_STORAGE_KEY]) {
    updateBadge();
  }
});

void syncOptionalContentScripts();
updateBadge();
