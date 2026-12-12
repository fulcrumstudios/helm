import { parseSurfaceText, type ExtensionPoolObservation } from './parsers';

const STORAGE_KEY = 'pooldeck_ext_observations';

let lastSignature = '';
let debounceTimer: number | null = null;

function buildSignature(obs: ExtensionPoolObservation): string {
  return JSON.stringify({
    poolId: obs.poolId,
    remaining: obs.remaining,
    used: obs.used,
    limit: obs.limit,
    primaryRemainingPct: obs.primaryRemainingPct,
    weeklyRemainingPct: obs.weeklyRemainingPct,
    secondaryUsed: obs.secondaryUsed,
    activePromoUsd: obs.activePromoUsd,
    prepayBalanceUsd: obs.prepayBalanceUsd,
    apiBillingMode: obs.apiBillingMode,
    resetHintText: obs.resetHintText,
  });
}

function scanAndPersist(): void {
  if (document.hidden || !document.body) return;
  const text = (document.body.innerText || '').slice(0, 40_000);
  const observation = parseSurfaceText(window.location.hostname, text, new Date());
  if (!observation) return;

  const sig = buildSignature(observation);
  if (sig === lastSignature) return;
  lastSignature = sig;

  chrome.storage.local.get([STORAGE_KEY], (res) => {
    const existing =
      res && typeof res[STORAGE_KEY] === 'object' && res[STORAGE_KEY]
        ? (res[STORAGE_KEY] as Record<string, ExtensionPoolObservation>)
        : {};
    const next = {
      ...existing,
      [observation.poolId]: observation,
    };
    chrome.storage.local.set({ [STORAGE_KEY]: next });
  });
}

function scheduleScan(): void {
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
  }
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    scanAndPersist();
  }, 2500);
}

// Initial scan after page settles + read-only throttled MutationObserver
window.setTimeout(scanAndPersist, 1800);

const observer = new MutationObserver(() => {
  if (!document.hidden) {
    scheduleScan();
  }
});

if (document.body) {
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) scheduleScan();
});
