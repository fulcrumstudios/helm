import type { ExtensionPoolId, ExtensionPoolObservation } from './parsers';

const OBS_STORAGE_KEY = 'pooldeck_ext_observations';
const SUMMARY_STORAGE_KEY = 'pooldeck_web_summary';

interface StoredSummary {
  updatedAt?: string;
  tierName?: string;
  agyGemini5h?: number | null;
  agyGeminiWk?: number | null;
  agyPartnerWk?: number | null;
  flowRemaining?: number | null;
  flowLimit?: number | null;
  cloudBalanceUsd?: number | null;
  balanceScore?: number | null;
  coolestPoolName?: string | null;
  unverifiedGapCount?: number;
}

const SURFACES: Array<{ id: ExtensionPoolId; label: string; url: string }> = [
  { id: 'google-flow', label: 'Google Flow', url: 'https://flow.google.com/' },
  { id: 'cloud-credits', label: 'AI Studio Billing', url: 'https://aistudio.google.com/billing' },
  { id: 'gemini-app', label: 'Gemini App', url: 'https://gemini.google.com/app' },
  { id: 'jules', label: 'Jules Agent', url: 'https://jules.google.com/' },
  { id: 'notebooklm', label: 'NotebookLM', url: 'https://notebooklm.google.com/' },
];

const OPTIONAL_SURFACES: Array<{
  id: ExtensionPoolId;
  label: string;
  origin: string;
  url: string;
}> = [
  {
    id: 'claude-code',
    label: 'Claude.ai Usage',
    origin: 'https://claude.ai/*',
    url: 'https://claude.ai/settings/usage',
  },
  {
    id: 'openai-codex',
    label: 'ChatGPT / Codex',
    origin: 'https://chatgpt.com/*',
    url: 'https://chatgpt.com/codex/settings/usage',
  },
];

function formatAge(iso?: string): string {
  if (!iso) return 'Not visited yet';
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (diffMin < 1) return 'Captured just now';
  if (diffMin < 60) return `Captured ${diffMin}m ago`;
  const hrs = Math.round(diffMin / 60);
  return `Captured ${hrs}h ago`;
}

function renderPopup(
  observations: Record<string, ExtensionPoolObservation>,
  summary: StoredSummary
): void {
  const tierEl = document.getElementById('tier-pill');
  const subEl = document.getElementById('sync-subtitle');
  const kpiAgy = document.getElementById('kpi-agy');
  const kpiFlow = document.getElementById('kpi-flow');
  const kpiCloud = document.getElementById('kpi-cloud');
  const listEl = document.getElementById('surface-list');
  const routerEl = document.getElementById('router-grid');
  const auditCta = document.getElementById('audit-cta');

  if (tierEl) tierEl.textContent = summary.tierName || 'Google AI';
  if (subEl) {
    subEl.textContent =
      typeof summary.balanceScore === 'number'
        ? `Balance ${summary.balanceScore}/100 · Coolest: ${summary.coolestPoolName || 'Flow'}`
        : 'Read-only companion · Zero backend';
  }

  if (kpiAgy) {
    if (typeof summary.agyGemini5h === 'number') {
      kpiAgy.textContent = `${summary.agyGemini5h}%`;
      kpiAgy.className = `kpi-val ${
        summary.agyGemini5h <= 20
          ? 'badge-hot'
          : summary.agyGemini5h <= 50
            ? 'badge-warn'
            : 'badge-ok'
      }`;
    } else {
      kpiAgy.textContent = '--';
    }
  }

  const flowRemaining = observations['google-flow']?.remaining ?? summary.flowRemaining;
  if (kpiFlow) {
    kpiFlow.textContent =
      typeof flowRemaining === 'number' ? flowRemaining.toLocaleString() : '--';
  }

  const cloudPromo = observations['cloud-credits']?.activePromoUsd ?? summary.cloudBalanceUsd;
  if (kpiCloud) {
    kpiCloud.textContent =
      typeof cloudPromo === 'number' ? `$${Math.round(cloudPromo)}` : '--';
  }

  if (auditCta && typeof summary.unverifiedGapCount === 'number' && summary.unverifiedGapCount > 0) {
    auditCta.textContent = `Fill ${summary.unverifiedGapCount} Gaps`;
  }

  if (listEl) {
    listEl.innerHTML = '';
    for (const surf of SURFACES) {
      const obs = observations[surf.id];
      const row = document.createElement('div');
      row.className = 'row';

      const left = document.createElement('div');
      const nameDiv = document.createElement('div');
      nameDiv.className = 'row-name';
      nameDiv.textContent = surf.label;

      const metaDiv = document.createElement('div');
      metaDiv.className = 'row-meta';
      metaDiv.textContent = obs
        ? `${obs.summary} · ${formatAge(obs.capturedAt)}`
        : 'Open tab once to auto-capture';

      left.appendChild(nameDiv);
      left.appendChild(metaDiv);

      const link = document.createElement('a');
      link.className = 'row-link';
      link.href = surf.url;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = obs ? 'Open ↗' : 'Visit ↗';

      row.appendChild(left);
      row.appendChild(link);
      listEl.appendChild(row);
    }
  }

  const optListEl = document.getElementById('optional-surface-list');
  if (optListEl) {
    optListEl.innerHTML = '';
    for (const surf of OPTIONAL_SURFACES) {
      const obs = observations[surf.id];
      const row = document.createElement('div');
      row.className = 'row';

      const left = document.createElement('div');
      const nameDiv = document.createElement('div');
      nameDiv.className = 'row-name';
      nameDiv.textContent = surf.label;

      const metaDiv = document.createElement('div');
      metaDiv.className = 'row-meta';
      metaDiv.textContent = obs
        ? `${obs.summary} · ${formatAge(obs.capturedAt)}`
        : 'Disabled by default · 1-click opt-in';

      left.appendChild(nameDiv);
      left.appendChild(metaDiv);

      const actionWrap = document.createElement('div');
      actionWrap.style.display = 'flex';
      actionWrap.style.alignItems = 'center';
      actionWrap.style.gap = '8px';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.style.background = 'rgba(59, 130, 246, 0.14)';
      toggleBtn.style.border = '1px solid rgba(59, 130, 246, 0.35)';
      toggleBtn.style.color = '#93c5fd';
      toggleBtn.style.borderRadius = '8px';
      toggleBtn.style.padding = '3px 8px';
      toggleBtn.style.fontSize = '10px';
      toggleBtn.style.fontWeight = '700';
      toggleBtn.style.cursor = 'pointer';
      toggleBtn.textContent = 'Enable';

      const refreshPermUi = (granted: boolean) => {
        toggleBtn.textContent = granted ? 'Enabled ✓' : 'Enable';
        toggleBtn.style.background = granted
          ? 'rgba(16, 185, 129, 0.14)'
          : 'rgba(59, 130, 246, 0.14)';
        toggleBtn.style.borderColor = granted
          ? 'rgba(16, 185, 129, 0.35)'
          : 'rgba(59, 130, 246, 0.35)';
        toggleBtn.style.color = granted ? '#6ee7b7' : '#93c5fd';
        if (!obs) {
          metaDiv.textContent = granted
            ? 'Open usage page once to capture %'
            : 'Disabled by default · 1-click opt-in';
        }
      };

      chrome.permissions?.contains({ origins: [surf.origin] }, (granted) => {
        refreshPermUi(Boolean(granted));
      });

      toggleBtn.addEventListener('click', () => {
        chrome.permissions?.contains({ origins: [surf.origin] }, (hasPerm) => {
          if (hasPerm) {
            chrome.permissions.remove({ origins: [surf.origin] }, () => refreshPermUi(false));
          } else {
            chrome.permissions.request({ origins: [surf.origin] }, (granted) => {
              refreshPermUi(Boolean(granted));
            });
          }
        });
      });

      const link = document.createElement('a');
      link.className = 'row-link';
      link.href = surf.url;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = 'Open ↗';

      actionWrap.appendChild(toggleBtn);
      actionWrap.appendChild(link);
      row.appendChild(left);
      row.appendChild(actionWrap);
      optListEl.appendChild(row);
    }
  }

  if (routerEl) {
    routerEl.innerHTML = '';
    const hasFlow = typeof flowRemaining !== 'number' || flowRemaining > 20;
    const agyHot = typeof summary.agyGemini5h === 'number' && summary.agyGemini5h <= 20;

    const routes = [
      {
        title: 'Icons / Images',
        target: hasFlow ? 'Google Flow (Nano Banana)' : 'Gemini App',
        url: hasFlow ? 'https://labs.google/fx/tools/flow' : 'https://gemini.google.com/app',
      },
      {
        title: 'Video / Trailer',
        target: hasFlow ? 'Google Flow (Veo 3.1)' : 'NotebookLM Video',
        url: hasFlow ? 'https://labs.google/fx/tools/flow' : 'https://notebooklm.google.com/',
      },
      {
        title: 'Tests & Bugfix PRs',
        target: 'Jules (24h Agent Pool)',
        url: 'https://jules.google.com/',
      },
      {
        title: 'Code Review',
        target: agyHot ? 'AGY Claude/GPT Partner' : 'Antigravity / Gemini App',
        url: 'https://gemini.google.com/app',
      },
    ];

    for (const r of routes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'route-btn';
      btn.addEventListener('click', () => {
        window.open(r.url, '_blank', 'noopener,noreferrer');
      });

      const t = document.createElement('div');
      t.className = 'route-title';
      t.textContent = r.title;

      const sub = document.createElement('div');
      sub.className = 'route-target';
      sub.textContent = `→ ${r.target}`;

      btn.appendChild(t);
      btn.appendChild(sub);
      routerEl.appendChild(btn);
    }
  }
}

chrome.storage.local.get([OBS_STORAGE_KEY, SUMMARY_STORAGE_KEY], (res) => {
  const obs =
    res && typeof res[OBS_STORAGE_KEY] === 'object' && res[OBS_STORAGE_KEY]
      ? (res[OBS_STORAGE_KEY] as Record<string, ExtensionPoolObservation>)
      : {};
  const summary =
    res && typeof res[SUMMARY_STORAGE_KEY] === 'object' && res[SUMMARY_STORAGE_KEY]
      ? (res[SUMMARY_STORAGE_KEY] as StoredSummary)
      : {};
  renderPopup(obs, summary);
});
