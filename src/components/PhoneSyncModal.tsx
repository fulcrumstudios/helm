import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  KeyRound,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  DashboardState,
  LiveCloudMonitoringSnapshot,
} from '../types/dashboard';
import {
  disconnectGoogleSession,
  fetchAccessibleGcpProjects,
  fetchDriveStorageQuotaWithToken,
  fetchLiveCloudMonitoringUsage,
  getActiveGoogleSession,
  GOOGLE_SCOPES,
  hasPublicCloudSyncOAuth,
  resolveOAuthClientForScopes,
  signInWithGoogleOAuth,
  syncStateWithDriveAppData,
} from '../utils/googleOAuth';
import type { ParsedDriveQuota } from '../utils/importers';
import { formatGb, formatRelativeTime } from '../utils/resetTimers';
import {
  buildOAuthPhoneSetupUrl,
  buildZeroLoginSnapshotUrl,
} from '../utils/syncLink';

const PUBLIC_HOSTED_URL = 'https://pooldeck.fulcrumstudios.dev/';

interface PhoneSyncModalProps {
  open: boolean;
  state: DashboardState;
  now: Date;
  onClose: () => void;
  onUpdateGoogleConfig: (patch: {
    oauthClientId?: string;
    gcpProjectId?: string;
    connectedEmail?: string | null;
  }) => void;
  onApplyDriveQuota: (quota: ParsedDriveQuota) => void;
  onApplyMonitoringSnapshot: (snapshot: LiveCloudMonitoringSnapshot) => void;
  onApplyCloudState: (remote: Partial<DashboardState>, syncedAt: string) => void;
  onSetCloudSyncTimestamp: (syncedAt: string) => void;
  onSessionChanged: () => void;
  onOpenIntegrations: () => void;
  onNotify: (msg: string) => void;
}

type ModalTab = 'cloud' | 'qr';

function getShareableBaseUrl(): { url: string; usingHostedFallback: boolean } {
  if (typeof window === 'undefined') {
    return { url: PUBLIC_HOSTED_URL, usingHostedFallback: true };
  }
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
    return { url: PUBLIC_HOSTED_URL, usingHostedFallback: true };
  }
  return {
    url: `${window.location.origin}${window.location.pathname}`,
    usingHostedFallback: false,
  };
}

export function PhoneSyncModal({
  open,
  state,
  now,
  onClose,
  onUpdateGoogleConfig,
  onApplyDriveQuota,
  onApplyMonitoringSnapshot,
  onApplyCloudState,
  onSetCloudSyncTimestamp,
  onSessionChanged,
  onOpenIntegrations,
  onNotify,
}: PhoneSyncModalProps) {
  const [tab, setTab] = useState<ModalTab>('cloud');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const builtInPublicOAuth = hasPublicCloudSyncOAuth();
  const hasCustomClientId = Boolean(state.googleLiveSync.oauthClientId.trim());
  const [editingClientId, setEditingClientId] = useState(false);
  const [showAdvancedByo, setShowAdvancedByo] = useState(
    !builtInPublicOAuth || hasCustomClientId
  );
  const [includeDriveQuota, setIncludeDriveQuota] = useState(hasCustomClientId);
  const [includeMonitoring, setIncludeMonitoring] = useState(
    hasCustomClientId && Boolean(state.googleLiveSync.gcpProjectId.trim())
  );

  const [phoneSetupQr, setPhoneSetupQr] = useState<string | null>(null);
  const [snapshotUrl, setSnapshotUrl] = useState<string>('');
  const [snapshotQr, setSnapshotQr] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'setup' | 'snapshot' | null>(null);

  const session = getActiveGoogleSession();
  const hasAppDataScope = Boolean(session?.scopes.includes(GOOGLE_SCOPES.driveAppData));
  const { url: shareBaseUrl, usingHostedFallback } = useMemo(
    () => getShareableBaseUrl(),
    []
  );

  const oauthPhoneUrl = useMemo(() => {
    if (state.googleLiveSync.oauthClientId.trim()) {
      return buildOAuthPhoneSetupUrl(
        shareBaseUrl,
        state.googleLiveSync.oauthClientId,
        state.googleLiveSync.gcpProjectId
      );
    }
    if (builtInPublicOAuth) {
      return `${shareBaseUrl}#open_sync=1`;
    }
    return '';
  }, [
    shareBaseUrl,
    builtInPublicOAuth,
    state.googleLiveSync.oauthClientId,
    state.googleLiveSync.gcpProjectId,
  ]);

  const effectiveClient = resolveOAuthClientForScopes({
    userClientId: state.googleLiveSync.oauthClientId,
    includeDrive: hasCustomClientId ? includeDriveQuota : false,
    includeCloudMonitoring: hasCustomClientId ? includeMonitoring : false,
  });

  // Generate QR code for OAuth phone setup link
  useEffect(() => {
    if (!open || !oauthPhoneUrl) {
      setPhoneSetupQr(null);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(oauthPhoneUrl, {
      width: 192,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((dataUrl) => {
        if (!cancelled) setPhoneSetupQr(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setPhoneSetupQr(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, oauthPhoneUrl]);

  // Generate compressed Zero-Login Snapshot URL + QR when opening QR tab
  useEffect(() => {
    if (!open || tab !== 'qr') return;
    let cancelled = false;
    void (async () => {
      try {
        const url = await buildZeroLoginSnapshotUrl(shareBaseUrl, state);
        if (cancelled) return;
        setSnapshotUrl(url);
        const qr = await QRCode.toDataURL(url, {
          width: 220,
          margin: 2,
          errorCorrectionLevel: 'L',
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        if (!cancelled) setSnapshotQr(qr);
      } catch {
        if (!cancelled) setSnapshotQr(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, tab, shareBaseUrl, state]);

  if (!open) return null;

  const copyText = (value: string, key: 'setup' | 'snapshot', toastMsg: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    onNotify(toastMsg);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const runCloudSync = async (
    accessToken: string,
    mode: 'smart' | 'push' | 'pull'
  ): Promise<string> => {
    const result = await syncStateWithDriveAppData(accessToken, state, mode);
    if (result.direction === 'pulled' && result.cloudState) {
      onApplyCloudState(result.cloudState, result.syncedAt);
      return 'Pulled latest dashboard from Google Drive';
    }
    if (result.direction === 'pushed') {
      onSetCloudSyncTimestamp(result.syncedAt);
      return 'Saved dashboard snapshot to Google Drive';
    }
    return 'No cloud backup found in Google Drive yet';
  };

  const handleSignInAndSync = async () => {
    setError(null);
    setLoading(true);
    try {
      const nextSession = await signInWithGoogleOAuth({
        oauthClientId: state.googleLiveSync.oauthClientId,
        includeCloudSync: true,
        includeDrive: hasCustomClientId ? includeDriveQuota : false,
        includeCloudMonitoring: hasCustomClientId ? includeMonitoring : false,
      });
      onUpdateGoogleConfig({ connectedEmail: nextSession.email });
      onSessionChanged();

      const notes: string[] = [];
      notes.push(await runCloudSync(nextSession.accessToken, 'smart'));

      if (includeDriveQuota) {
        try {
          const quota = await fetchDriveStorageQuotaWithToken(nextSession.accessToken);
          onApplyDriveQuota(quota);
          notes.push(`Drive ${formatGb(quota.usedGb)}`);
        } catch {
          // Non-fatal
        }
      }

      if (includeMonitoring) {
        try {
          const projId =
            state.googleLiveSync.gcpProjectId.trim() ||
            (await fetchAccessibleGcpProjects(nextSession.accessToken))[0]?.projectId ||
            '';
          if (projId) {
            onUpdateGoogleConfig({ gcpProjectId: projId });
            const snap = await fetchLiveCloudMonitoringUsage(nextSession.accessToken, projId);
            onApplyMonitoringSnapshot(snap);
            notes.push(`API ${snap.geminiApiRequests24h}/24h`);
          }
        } catch {
          // Non-fatal
        }
      }

      onNotify(notes.join(' · '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in or cloud sync failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualCloudSync = async (mode: 'smart' | 'push' | 'pull') => {
    const active = getActiveGoogleSession();
    if (!active || !active.scopes.includes(GOOGLE_SCOPES.driveAppData)) {
      await handleSignInAndSync();
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const summary = await runCloudSync(active.accessToken, mode);
      onNotify(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Drive cloud sync failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = () => {
    disconnectGoogleSession();
    onUpdateGoogleConfig({ connectedEmail: null });
    onSessionChanged();
    onNotify('Signed out of Google (in-memory session cleared).');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="phone-sync-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="surface-card w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-strong shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-hairline bg-[var(--bg-surface)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 border border-blue-500/25 text-blue-500">
              <Smartphone className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id="phone-sync-modal-title" className="text-sm font-bold text-ink">
                Sync PC &amp; Phone
              </h2>
              <p className="text-[11px] text-ink-muted">
                Carry your live quotas, credits, and perks across devices — zero backend.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sync modal"
            className="rounded-lg p-1.5 text-ink-muted hover:text-ink hover:surface-elevated cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl surface-elevated p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setTab('cloud');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-semibold transition cursor-pointer ${
                tab === 'cloud'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              Google Drive Sync
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('qr');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-semibold transition cursor-pointer ${
                tab === 'qr'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              Instant QR (No Login)
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {tab === 'cloud' && (
            <>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3 flex items-start gap-2.5 text-[11px]">
                <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <div className="text-ink-secondary leading-relaxed">
                  Saves <code className="font-mono-tabular text-ink">pooldeck-state.json</code> in
                  your private Google Drive <code className="font-mono-tabular text-ink">appDataFolder</code>{' '}
                  (hidden from regular Drive files, non-sensitive scope). Gemini API keys are always
                  stripped before syncing.
                </div>
              </div>

              {/* Active Session Panel */}
              {session ? (
                <div className="rounded-2xl surface-elevated p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="font-bold text-ink">
                        {state.googleLiveSync.connectedEmail || session.email || 'Signed in with Google'}
                      </span>
                    </div>
                    <span className="text-[11px] text-ink-muted">
                      {state.googleLiveSync.lastCloudSyncAt
                        ? `Cloud synced ${formatRelativeTime(state.googleLiveSync.lastCloudSyncAt, now)}`
                        : 'Not pushed to Drive yet'}
                    </span>
                  </div>

                  {!hasAppDataScope && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                      Current Google session doesn&apos;t include Drive AppData yet — click Sync Now to grant it.
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleManualCloudSync('smart')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-bold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                      {loading ? 'Syncing...' : 'Sync Now (Smart)'}
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleManualCloudSync('push')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-card px-3 py-2 font-semibold text-ink hover:border-strong disabled:opacity-50 cursor-pointer"
                    >
                      <CloudUpload className="h-3.5 w-3.5 text-emerald-500" />
                      Push PC → Drive
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleManualCloudSync('pull')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-card px-3 py-2 font-semibold text-ink hover:border-strong disabled:opacity-50 cursor-pointer"
                    >
                      <CloudDownload className="h-3.5 w-3.5 text-blue-500" />
                      Pull Drive → Here
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="ml-auto inline-flex items-center gap-1 rounded-xl border border-hairline surface-card px-2.5 py-2 text-[11px] font-semibold text-ink-secondary hover:text-rose-500 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl surface-elevated p-4 space-y-3">
                  {builtInPublicOAuth && !hasCustomClientId && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                          <Cloud className="h-3.5 w-3.5 text-blue-500" />
                          1-Tap PC ↔ Phone Cloud Sync Ready
                        </span>
                        <span className="rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                          Zero GCP Setup
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-secondary">
                        Sign in directly with Google to sync your dashboard via your private Drive{' '}
                        <code className="font-mono-tabular text-ink">appDataFolder</code>.
                      </p>
                    </div>
                  )}

                  {builtInPublicOAuth && !hasCustomClientId && (
                    <button
                      type="button"
                      onClick={() => setShowAdvancedByo((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <KeyRound className="h-3 w-3" />
                      {showAdvancedByo
                        ? 'Hide Advanced: Bring Your Own GCP Client ID'
                        : 'Advanced: Use my own GCP Client ID (adds Drive GB & API telemetry)'}
                    </button>
                  )}

                  {showAdvancedByo && (
                    <>
                      {(!state.googleLiveSync.oauthClientId.trim() || editingClientId) ? (
                        <div className="space-y-2">
                          <label
                            htmlFor="modal-oauth-client-id"
                            className="block text-[11px] font-semibold text-ink-muted"
                          >
                            Google Cloud OAuth 2.0 Web Client ID
                          </label>
                          <input
                            id="modal-oauth-client-id"
                            name="modalOAuthClientId"
                            type="text"
                            placeholder="xxxxxxxxxxxx-xxxx.apps.googleusercontent.com"
                            value={state.googleLiveSync.oauthClientId}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              onUpdateGoogleConfig({ oauthClientId: nextVal });
                              if (!nextVal.trim()) {
                                setIncludeDriveQuota(false);
                                setIncludeMonitoring(false);
                              }
                            }}
                            className="w-full rounded-xl border border-hairline bg-transparent px-3 py-2 font-mono-tabular text-xs text-ink focus:border-blue-500 focus:outline-none"
                          />
                          <div className="flex items-center justify-between text-[11px] text-ink-muted">
                            <span>Need a Client ID? Takes 2 minutes in Google Cloud Console.</span>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenIntegrations();
                              }}
                              className="font-semibold text-blue-500 hover:underline cursor-pointer"
                            >
                              Open 2-Min Setup Guide →
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary">
                          <span className="truncate">
                            Custom OAuth Client ready:{' '}
                            <code className="font-mono-tabular text-ink">
                              {state.googleLiveSync.oauthClientId.slice(0, 26)}…
                            </code>
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingClientId(true)}
                            className="inline-flex items-center gap-1 font-semibold text-blue-500 hover:underline shrink-0 cursor-pointer"
                          >
                            <KeyRound className="h-3 w-3" /> Edit
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-4 text-[11px]">
                        <label
                          htmlFor="modal-scope-drive-quota"
                          className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary"
                        >
                          <input
                            id="modal-scope-drive-quota"
                            name="modalScopeDriveQuota"
                            type="checkbox"
                            checked={includeDriveQuota}
                            onChange={(e) => setIncludeDriveQuota(e.target.checked)}
                            className="accent-blue-600"
                          />
                          Also sync Drive storage GB
                        </label>
                        <label
                          htmlFor="modal-scope-monitoring"
                          className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary"
                        >
                          <input
                            id="modal-scope-monitoring"
                            name="modalScopeMonitoring"
                            type="checkbox"
                            checked={includeMonitoring}
                            onChange={(e) => setIncludeMonitoring(e.target.checked)}
                            className="accent-blue-600"
                          />
                          Also sync Gemini API telemetry
                        </label>
                      </div>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={loading || !effectiveClient.clientId}
                    onClick={() => void handleSignInAndSync()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-blue-600/25 hover:bg-blue-500 disabled:opacity-45 transition cursor-pointer"
                  >
                    <Cloud className={`h-4 w-4 ${loading ? 'animate-pulse' : ''}`} />
                    {loading
                      ? 'Connecting to Google...'
                      : effectiveClient.mode === 'public_cloud_sync'
                        ? 'Sign in with Google (1-Tap Cloud Sync)'
                        : 'Sign in with Google & Sync Cloud'}
                  </button>

                  <div className="text-center text-[10px] text-ink-muted">
                    Non-sensitive <code className="font-mono-tabular">drive.appdata</code> scope ·{' '}
                    <a
                      href="./privacy.html"
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-500 hover:underline font-semibold"
                    >
                      Privacy Policy
                    </a>
                  </div>
                </div>
              )}

              {/* Open on Phone QR for OAuth */}
              {oauthPhoneUrl && (
                <div className="rounded-2xl border border-hairline surface-elevated p-4 flex flex-col sm:flex-row items-center gap-4">
                  <div className="shrink-0 rounded-xl bg-white p-2 shadow-sm border border-slate-200">
                    {phoneSetupQr ? (
                      <img
                        src={phoneSetupQr}
                        alt="QR code to open PoolDeck Google Sign-In on your phone"
                        className="h-36 w-36 block"
                      />
                    ) : (
                      <div className="h-36 w-36 flex items-center justify-center text-[11px] text-slate-500">
                        Generating QR...
                      </div>
                    )}
                  </div>
                  <div className="space-y-2 text-center sm:text-left">
                    <div className="font-bold text-ink flex items-center justify-center sm:justify-start gap-1.5">
                      <Smartphone className="h-3.5 w-3.5 text-blue-500" />
                      Open on Your Phone
                    </div>
                    <p className="text-[11px] text-ink-secondary leading-relaxed">
                      Scan with your phone camera to open PoolDeck with your OAuth Client ID already
                      pre-filled — then tap <strong>Sign in with Google</strong> once to pull your
                      latest PC state!
                    </p>
                    {usingHostedFallback && (
                      <p className="text-[10px] text-ink-muted">
                        Points to live GitHub Pages URL so your phone can open it outside localhost.
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          oauthPhoneUrl,
                          'setup',
                          'Copied phone Sign-In setup link to clipboard.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-hairline surface-card px-3 py-1.5 text-[11px] font-semibold text-blue-500 hover:border-blue-500/40 cursor-pointer"
                    >
                      {copiedKey === 'setup' ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" /> Copied Link
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy Phone Setup Link
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'qr' && (
            <div className="rounded-2xl surface-elevated p-4 space-y-4">
              <div className="text-center space-y-1">
                <div className="font-bold text-ink text-sm">
                  Scan to Copy This Dashboard Straight to Your Phone
                </div>
                <p className="text-[11px] text-ink-secondary max-w-md mx-auto">
                  Encodes a compressed, secret-free snapshot of your live pool percentages, reset
                  timers, credit vault, and perks right into the URL hash — works with zero Google
                  sign-in.
                </p>
              </div>

              <div className="flex flex-col items-center gap-3">
                <div className="rounded-2xl bg-white p-3 shadow-md border border-slate-200">
                  {snapshotQr ? (
                    <img
                      src={snapshotQr}
                      alt="QR code carrying compressed PoolDeck dashboard snapshot"
                      className="h-52 w-52 block"
                    />
                  ) : (
                    <div className="h-52 w-52 flex items-center justify-center text-xs text-slate-500">
                      Generating snapshot QR...
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={!snapshotUrl}
                    onClick={() =>
                      copyText(
                        snapshotUrl,
                        'snapshot',
                        'Copied compressed PoolDeck snapshot link.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-45 cursor-pointer"
                  >
                    {copiedKey === 'snapshot' ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copied Snapshot Link
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Snapshot Link
                      </>
                    )}
                  </button>
                </div>

                <div className="text-[10px] text-ink-muted text-center">
                  Snapshot length: <span className="font-mono-tabular">{snapshotUrl.length}</span>{' '}
                  chars · API keys &amp; tokens stripped automatically
                  {usingHostedFallback ? ' · Targets live GitHub Pages URL' : ''}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
