import { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  HardDrive,
  Info,
  KeyRound,
  LogOut,
  Radio,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  DashboardState,
  GoogleLiveSyncConfig,
  LiveCloudMonitoringSnapshot,
} from '../types/dashboard';
import {
  buildSampleMonitoringJson,
  parseGcloudMonitoringJson,
} from '../utils/cloudMonitoringParser';
import {
  disconnectGoogleSession,
  fetchAccessibleGcpProjects,
  fetchDriveStorageQuotaWithToken,
  fetchLiveCloudMonitoringUsage,
  getActiveGoogleSession,
  GOOGLE_SCOPES,
  hasPublicCloudSyncOAuth,
  signInWithGoogleOAuth,
  syncStateWithDriveAppData,
  type AccessibleGcpProject,
} from '../utils/googleOAuth';
import { parseDriveQuotaJson, type ParsedDriveQuota } from '../utils/importers';
import { formatGb, formatRelativeTime } from '../utils/resetTimers';

const SAMPLE_DRIVE_JSON = JSON.stringify(
  {
    user: { emailAddress: 'example@gmail.com', displayName: 'Google AI Subscriber' },
    storageQuota: {
      limit: String(30 * 1024 * 1024 * 1024 * 1024),
      usage: String(Math.round(8.4 * 1024 * 1024 * 1024 * 1024)),
      usageInDrive: String(Math.round(4.6 * 1024 * 1024 * 1024 * 1024)),
      usageInDriveTrash: String(Math.round(0.15 * 1024 * 1024 * 1024 * 1024)),
    },
  },
  null,
  2
);

interface LiveGoogleConnectCardProps {
  state: DashboardState;
  config: GoogleLiveSyncConfig;
  now: Date;
  onUpdateConfig: (patch: { oauthClientId?: string; gcpProjectId?: string; connectedEmail?: string | null }) => void;
  onApplyDriveQuota: (quota: ParsedDriveQuota) => void;
  onApplyMonitoringSnapshot: (snapshot: LiveCloudMonitoringSnapshot) => void;
  onApplyCloudState: (remote: Partial<DashboardState>, syncedAt: string) => void;
  onSetCloudSyncTimestamp: (syncedAt: string) => void;
  onSessionChanged?: () => void;
  onNotify: (msg: string) => void;
}

export function LiveGoogleConnectCard({
  state,
  config,
  now,
  onUpdateConfig,
  onApplyDriveQuota,
  onApplyMonitoringSnapshot,
  onApplyCloudState,
  onSetCloudSyncTimestamp,
  onSessionChanged,
  onNotify,
}: LiveGoogleConnectCardProps) {
  const builtInPublicOAuth = hasPublicCloudSyncOAuth();
  const [includeCloudSync, setIncludeCloudSync] = useState(true);
  const [includeDrive, setIncludeDrive] = useState(!builtInPublicOAuth || Boolean(config.oauthClientId.trim()));
  const [includeMonitoring, setIncludeMonitoring] = useState(
    !builtInPublicOAuth || Boolean(config.oauthClientId.trim())
  );
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [projects, setProjects] = useState<AccessibleGcpProject[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setLocalAuthTick] = useState(0);
  const hasLiveToken = Boolean(getActiveGoogleSession());

  // Paste fallbacks
  const [monitoringPaste, setMonitoringPaste] = useState('');
  const [drivePaste, setDrivePaste] = useState('');
  const [showManualFallbacks, setShowManualFallbacks] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://pooldeck.fulcrumstudios.dev';

  const handleSignInAndSync = async () => {
    setError(null);
    setLoading(true);
    try {
      const session = await signInWithGoogleOAuth({
        oauthClientId: config.oauthClientId,
        includeCloudSync,
        includeDrive,
        includeCloudMonitoring: includeMonitoring,
      });
      setLocalAuthTick((n) => n + 1);
      onUpdateConfig({ connectedEmail: session.email });
      onSessionChanged?.();

      const syncedParts: string[] = [];

      if (includeCloudSync) {
        const cloudRes = await syncStateWithDriveAppData(session.accessToken, state, 'smart');
        if (cloudRes.direction === 'pulled' && cloudRes.cloudState) {
          onApplyCloudState(cloudRes.cloudState, cloudRes.syncedAt);
          syncedParts.push('Pulled Drive Cloud Sync');
        } else if (cloudRes.direction === 'pushed') {
          onSetCloudSyncTimestamp(cloudRes.syncedAt);
          syncedParts.push('Saved Drive Cloud Sync');
        }
      }

      if (includeDrive) {
        const quota = await fetchDriveStorageQuotaWithToken(session.accessToken);
        onApplyDriveQuota(quota);
        syncedParts.push(`Drive storage (${formatGb(quota.usedGb)})`);
      }

      if (includeMonitoring) {
        const discovered = await fetchAccessibleGcpProjects(session.accessToken);
        setProjects(discovered);
        const targetProject =
          config.gcpProjectId.trim() || discovered[0]?.projectId || '';
        if (targetProject) {
          onUpdateConfig({ gcpProjectId: targetProject });
          const snap = await fetchLiveCloudMonitoringUsage(
            session.accessToken,
            targetProject
          );
          onApplyMonitoringSnapshot(snap);
          syncedParts.push(`Cloud Monitoring (${snap.geminiApiRequests24h} Gemini API reqs/24h)`);
        } else {
          syncedParts.push('Signed in — enter your GCP Project ID below to pull Gemini API telemetry');
        }
      }

      onNotify(`Live Google sync complete: ${syncedParts.join(' · ')}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in or sync failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshWithSession = async () => {
    const session = getActiveGoogleSession();
    if (!session) {
      await handleSignInAndSync();
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const parts: string[] = [];
      if (includeCloudSync && session.scopes.includes(GOOGLE_SCOPES.driveAppData)) {
        const cloudRes = await syncStateWithDriveAppData(session.accessToken, state, 'smart');
        if (cloudRes.direction === 'pulled' && cloudRes.cloudState) {
          onApplyCloudState(cloudRes.cloudState, cloudRes.syncedAt);
          parts.push('Pulled Cloud Sync');
        } else if (cloudRes.direction === 'pushed') {
          onSetCloudSyncTimestamp(cloudRes.syncedAt);
          parts.push('Saved Cloud Sync');
        }
      }
      if (includeDrive) {
        const quota = await fetchDriveStorageQuotaWithToken(session.accessToken);
        onApplyDriveQuota(quota);
        parts.push(`Drive (${formatGb(quota.usedGb)})`);
      }
      if (includeMonitoring && config.gcpProjectId.trim()) {
        const snap = await fetchLiveCloudMonitoringUsage(
          session.accessToken,
          config.gcpProjectId.trim()
        );
        onApplyMonitoringSnapshot(snap);
        parts.push(`API (${snap.geminiApiRequests24h} reqs/24h)`);
      }
      onNotify(`Refreshed live data: ${parts.join(' · ')}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refresh failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDisconnect = () => {
    disconnectGoogleSession();
    setLocalAuthTick((n) => n + 1);
    onUpdateConfig({ connectedEmail: null });
    onSessionChanged?.();
    onNotify('Disconnected Google OAuth session (in-memory token cleared).');
  };

  const handleApplyMonitoringPaste = () => {
    setError(null);
    try {
      const snap = parseGcloudMonitoringJson(
        monitoringPaste,
        config.gcpProjectId || 'pasted-gcp-project'
      );
      onApplyMonitoringSnapshot(snap);
      setMonitoringPaste('');
      onNotify(
        `Applied Cloud Monitoring snapshot (${snap.geminiApiRequests24h} Gemini API reqs in 24h).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse Monitoring JSON.');
    }
  };

  const handleApplyDrivePaste = () => {
    setError(null);
    try {
      const quota = parseDriveQuotaJson(drivePaste);
      onApplyDriveQuota(quota);
      setDrivePaste('');
      onNotify(`Applied Drive storage snapshot: ${formatGb(quota.usedGb)} used.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Drive JSON.');
    }
  };

  const snap = config.monitoringSnapshot;

  return (
    <section className="surface-card rounded-2xl p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/12 border border-blue-500/25 text-blue-500">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-ink">
                Official Google Sign-In OAuth Live Sync
              </h2>
              {hasLiveToken && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Connected {config.connectedEmail ? `(${config.connectedEmail})` : ''}
                </span>
              )}
            </div>
            <p className="text-xs text-ink-secondary mt-0.5">
              Connect directly from your browser to official Google REST APIs (tokens stay in memory only — zero backend, zero credentials committed).{' '}
              <a
                href="./privacy.html"
                target="_blank"
                rel="noreferrer"
                className="text-blue-500 font-semibold hover:underline"
              >
                Privacy Policy
              </a>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowSetupGuide((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-blue-500 hover:border-blue-500/40 cursor-pointer"
        >
          <KeyRound className="h-3.5 w-3.5" />
          {showSetupGuide ? 'Hide OAuth Setup' : '2-Min OAuth Setup Guide'}
        </button>
      </div>

      {/* Honest Scope Capabilities Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/6 p-3.5 space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Live via Official Google OAuth APIs
          </div>
          <ul className="space-y-1 text-[11px] text-ink-secondary">
            <li>
              • <strong>PC ↔ Phone Cloud Sync:</strong> Private, hidden <code className="font-mono-tabular">pooldeck-state.json</code> inside Google Drive AppData (<code className="font-mono-tabular">drive.appdata</code> — non-sensitive scope, API keys stripped)
            </li>
            <li>
              • <strong>Google One / Drive Storage:</strong> Exact live GB/TB across Drive, Photos, Gmail &amp; Trash (<code className="font-mono-tabular">drive.metadata.readonly</code>)
            </li>
            <li>
              • <strong>Gemini API / AI Studio &amp; Vertex AI:</strong> Live 24h &amp; 7d requests + per-model quota metrics including Nano Banana 3 &amp; Veo API calls (<code className="font-mono-tabular">monitoring.read</code>)
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-hairline surface-elevated p-3.5 space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-ink">
            <Info className="h-4 w-4 shrink-0 text-blue-500" />
            Consumer Pools (No Public Google API Yet)
          </div>
          <p className="text-[11px] text-ink-secondary leading-relaxed">
            Google does not publish browser OAuth APIs for consumer <strong>Gemini App 5h/weekly %</strong>, <strong>Flow credits</strong>, <strong>NotebookLM</strong>, or <strong>Jules</strong> (Antigravity syncs live via the official <code className="font-mono-tabular">agy usage --json</code> card above). Check live consumer balances directly at{' '}
            <a
              href="https://gemini.google.com/"
              target="_blank"
              rel="noreferrer"
              className="text-blue-500 font-semibold hover:underline inline-flex items-center gap-0.5"
            >
              gemini.google.com → Settings ⚙️ → Usage limits
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
            .
          </p>
        </div>
      </div>

      {/* Collapsible OAuth Setup Guide */}
      {showSetupGuide && (
        <div className="rounded-2xl surface-elevated p-4 space-y-2.5 text-xs">
          <div className="font-bold text-ink">
            Create Your Free Personal Google Cloud OAuth Client ID (2 Minutes)
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-ink-secondary">
            <li>
              In{' '}
              <a
                href="https://console.cloud.google.com/apis/library"
                target="_blank"
                rel="noreferrer"
                className="text-blue-500 underline"
              >
                Google Cloud Console → APIs & Services
              </a>
              , enable <strong>Google Drive API</strong> and <strong>Cloud Monitoring API</strong> (and optionally Cloud Resource Manager API to auto-list projects).
            </li>
            <li>
              Go to <strong>Credentials → Create Credentials → OAuth client ID → Web application</strong>.
            </li>
            <li>
              Under <strong>Authorized JavaScript origins</strong>, add this exact origin:
              <div className="mt-1 inline-flex items-center gap-2 rounded-lg surface-card px-2.5 py-1 font-mono-tabular text-[11px] text-ink ml-2">
                <span>{origin}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(origin);
                    onNotify(`Copied ${origin} to clipboard.`);
                  }}
                  className="text-blue-500 hover:text-blue-400 cursor-pointer"
                  aria-label="Copy page origin"
                >
                  <Copy className="h-3 w-3" />
                </button>
              </div>
            </li>
            <li>
              Add your own Gmail under <strong>OAuth consent screen → Test users</strong>, then paste the Client ID below.
            </li>
          </ol>
        </div>
      )}

      {/* OAuth Form Controls */}
      <div className="rounded-2xl surface-elevated p-4 space-y-3.5">
        {config.oauthClientId.trim() && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-500/20 bg-blue-500/8 px-3 py-2 text-[11px]">
            <span className="text-ink-secondary">
              Saved locally in this browser. Want one-click setup on another browser or phone?
            </span>
            <button
              type="button"
              onClick={() => {
                const params = new URLSearchParams();
                if (config.oauthClientId.trim()) params.set('oauth_client_id', config.oauthClientId.trim());
                if (config.gcpProjectId.trim()) params.set('gcp_project_id', config.gcpProjectId.trim());
                const url = `${window.location.origin}${window.location.pathname}#${params.toString()}`;
                navigator.clipboard?.writeText(url);
                onNotify('Copied personal quick-setup bookmark link to clipboard.');
              }}
              className="inline-flex items-center gap-1 font-bold text-blue-500 hover:underline cursor-pointer shrink-0"
            >
              <Copy className="h-3 w-3" /> Copy Quick-Setup Link
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="google-oauth-client-id"
              className="block text-[11px] font-semibold text-ink-muted mb-1"
            >
              Google Cloud OAuth 2.0 Web Client ID
            </label>
            <input
              id="google-oauth-client-id"
              name="googleOAuthClientId"
              type="text"
              placeholder="xxxxxxxxxxxx-xxxx.apps.googleusercontent.com"
              value={config.oauthClientId}
              onChange={(e) => onUpdateConfig({ oauthClientId: e.target.value })}
              className="w-full rounded-xl border border-hairline bg-transparent px-3 py-2 font-mono-tabular text-xs text-ink focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="google-gcp-project-id"
              className="block text-[11px] font-semibold text-ink-muted mb-1"
            >
              GCP Project ID (for Gemini API / AI Studio Telemetry)
            </label>
            {projects.length > 0 ? (
              <select
                id="google-gcp-project-id"
                name="googleGcpProjectId"
                value={config.gcpProjectId}
                onChange={async (e) => {
                  const nextId = e.target.value;
                  onUpdateConfig({ gcpProjectId: nextId });
                  const session = getActiveGoogleSession();
                  if (session && nextId.trim() && includeMonitoring) {
                    setError(null);
                    setLoading(true);
                    try {
                      const snap = await fetchLiveCloudMonitoringUsage(session.accessToken, nextId);
                      onApplyMonitoringSnapshot(snap);
                      onNotify(`Switched live telemetry to ${nextId} (${snap.geminiApiRequests24h} Gemini API reqs/24h).`);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Failed to fetch project metrics.');
                    } finally {
                      setLoading(false);
                    }
                  }
                }}
                className="w-full rounded-xl border border-hairline surface-card px-3 py-2 font-mono-tabular text-xs text-ink focus:border-blue-500 focus:outline-none"
              >
                <option value="">Select GCP Project...</option>
                {projects.map((p) => (
                  <option key={p.projectId} value={p.projectId}>
                    {p.projectId} ({p.name})
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="google-gcp-project-id"
                name="googleGcpProjectId"
                type="text"
                placeholder="e.g., gen-lang-client-0123456789"
                value={config.gcpProjectId}
                onChange={(e) => onUpdateConfig({ gcpProjectId: e.target.value })}
                className="w-full rounded-xl border border-hairline bg-transparent px-3 py-2 font-mono-tabular text-xs text-ink focus:border-blue-500 focus:outline-none"
              />
            )}
          </div>
        </div>

        {/* Scope Toggles & Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label htmlFor="scope-cloud-sync" className="inline-flex items-center gap-2 cursor-pointer">
              <input
                id="scope-cloud-sync"
                name="scopeCloudSync"
                type="checkbox"
                checked={includeCloudSync}
                onChange={(e) => setIncludeCloudSync(e.target.checked)}
                className="accent-blue-600"
              />
              <Cloud className="h-3.5 w-3.5 text-blue-500" />
              <span className="font-medium text-ink">
                Drive AppData Sync (PC ↔ Phone)
              </span>
            </label>

            <label htmlFor="scope-drive" className="inline-flex items-center gap-2 cursor-pointer">
              <input
                id="scope-drive"
                name="scopeDrive"
                type="checkbox"
                checked={includeDrive}
                onChange={(e) => setIncludeDrive(e.target.checked)}
                className="accent-blue-600"
              />
              <HardDrive className="h-3.5 w-3.5 text-violet-500" />
              <span className="font-medium text-ink">Drive Storage Quota</span>
            </label>

            <label htmlFor="scope-monitoring" className="inline-flex items-center gap-2 cursor-pointer">
              <input
                id="scope-monitoring"
                name="scopeMonitoring"
                type="checkbox"
                checked={includeMonitoring}
                onChange={(e) => setIncludeMonitoring(e.target.checked)}
                className="accent-blue-600"
              />
              <Activity className="h-3.5 w-3.5 text-emerald-500" />
              <span className="font-medium text-ink">Cloud Monitoring (Gemini / Vertex API)</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasLiveToken ? (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleRefreshWithSession}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 transition cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  {loading ? 'Syncing...' : 'Refresh Live Data'}
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-card px-3 py-2 text-xs font-semibold text-ink-secondary hover:text-rose-400 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" /> Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={handleSignInAndSync}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-blue-600/25 hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                {loading ? 'Connecting to Google...' : 'Sign in with Google & Sync Live'}
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
          {error}
        </div>
      )}

      {/* Live Cloud Monitoring Telemetry Readout */}
      {snap && (
        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/6 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-500" />
              <span className="text-xs font-bold text-ink">
                Live Gemini API & Vertex Telemetry — Project{' '}
                <code className="font-mono-tabular text-emerald-600 dark:text-emerald-400">
                  {snap.projectId}
                </code>
              </span>
            </div>
            <span className="rounded-full surface-card px-2.5 py-0.5 text-[10px] font-semibold text-ink-muted">
              {snap.source === 'oauth_live'
                ? 'Live OAuth'
                : snap.source === 'gcloud_paste'
                  ? 'gcloud JSON'
                  : 'Sample Preview'}{' '}
              · {formatRelativeTime(snap.syncedAt, now)}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl surface-card p-3">
              <div className="text-[11px] text-ink-muted">Gemini API (24h)</div>
              <div className="font-mono-tabular text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                {snap.geminiApiRequests24h.toLocaleString()}
              </div>
              <div className="text-[10px] text-ink-muted">requests</div>
            </div>
            <div className="rounded-xl surface-card p-3">
              <div className="text-[11px] text-ink-muted">Gemini API (7d)</div>
              <div className="font-mono-tabular text-lg font-extrabold text-ink">
                {snap.geminiApiRequests7d.toLocaleString()}
              </div>
              <div className="text-[10px] text-ink-muted">requests</div>
            </div>
            <div className="rounded-xl surface-card p-3">
              <div className="text-[11px] text-ink-muted">Vertex AI (24h)</div>
              <div className="font-mono-tabular text-lg font-extrabold text-blue-600 dark:text-blue-400">
                {snap.vertexApiRequests24h.toLocaleString()}
              </div>
              <div className="text-[10px] text-ink-muted">requests</div>
            </div>
            <div className="rounded-xl surface-card p-3">
              <div className="text-[11px] text-ink-muted">Vertex AI (7d)</div>
              <div className="font-mono-tabular text-lg font-extrabold text-ink">
                {snap.vertexApiRequests7d.toLocaleString()}
              </div>
              <div className="text-[10px] text-ink-muted">requests</div>
            </div>
          </div>

          {snap.quotaMetrics.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Per-Model / Quota Metric Breakdown
              </div>
              {snap.quotaMetrics.map((m) => (
                <div
                  key={m.metricKey}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl surface-card px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-ink">{m.label}</span>
                    {m.modelHint && (
                      <span className="ml-2 rounded-md bg-blue-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                        {m.modelHint}
                      </span>
                    )}
                  </div>
                  <div className="font-mono-tabular text-ink-secondary">
                    <strong className="text-ink">{m.last24hTotal.toLocaleString()}</strong> (24h) ·{' '}
                    {m.last7dTotal.toLocaleString()} (7d)
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Zero-OAuth CLI / JSON Paste Fallbacks */}
      <div className="pt-2 border-t border-hairline">
        <button
          type="button"
          onClick={() => setShowManualFallbacks((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          {showManualFallbacks
            ? 'Hide Zero-OAuth JSON / gcloud Paste Tools'
            : 'No OAuth Client ID yet? Paste gcloud Monitoring JSON or Drive About JSON (includes sample preview)'}
        </button>

        {showManualFallbacks && (
          <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl surface-elevated p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">Paste Cloud Monitoring JSON</span>
                <button
                  type="button"
                  onClick={() => setMonitoringPaste(buildSampleMonitoringJson(now))}
                  className="text-[11px] font-semibold text-emerald-500 hover:underline cursor-pointer"
                >
                  Load sample JSON
                </button>
              </div>
              <textarea
                id="gcloud-monitoring-json"
                name="gcloudMonitoringJson"
                aria-label="Cloud Monitoring timeSeries JSON"
                rows={4}
                value={monitoringPaste}
                onChange={(e) => setMonitoringPaste(e.target.value)}
                placeholder='Paste output of: gcloud monitoring time-series list --project=YOUR_ID --filter="resource.labels.service=generativelanguage.googleapis.com" --format=json'
                className="w-full rounded-xl border border-hairline bg-transparent p-2.5 font-mono-tabular text-[11px] text-ink focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={!monitoringPaste.trim()}
                onClick={handleApplyMonitoringPaste}
                className="w-full rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
              >
                Apply Cloud Monitoring Telemetry
              </button>
            </div>

            <div className="rounded-2xl surface-elevated p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">Paste Drive About JSON</span>
                <button
                  type="button"
                  onClick={() => setDrivePaste(SAMPLE_DRIVE_JSON)}
                  className="text-[11px] font-semibold text-violet-500 hover:underline cursor-pointer"
                >
                  Load sample JSON
                </button>
              </div>
              <textarea
                id="drive-about-json"
                name="driveAboutJson"
                aria-label="Google Drive About API JSON"
                rows={4}
                value={drivePaste}
                onChange={(e) => setDrivePaste(e.target.value)}
                placeholder='Paste JSON from GET /drive/v3/about?fields=storageQuota,user ...'
                className="w-full rounded-xl border border-hairline bg-transparent p-2.5 font-mono-tabular text-[11px] text-ink focus:border-violet-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={!drivePaste.trim()}
                onClick={handleApplyDrivePaste}
                className="w-full rounded-xl border border-violet-500/35 bg-violet-500/12 px-3 py-1.5 text-xs font-bold text-violet-600 dark:text-violet-300 hover:bg-violet-500/20 disabled:opacity-40 cursor-pointer"
              >
                Apply Storage Snapshot
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
