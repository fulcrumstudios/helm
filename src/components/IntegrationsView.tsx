import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  CloudDownload,
  Download,
  Eye,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { PLAN_TIERS } from '../data/plans';
import type {
  DashboardState,
  ExternalSubscriptionConfig,
  LiveCloudMonitoringSnapshot,
} from '../types/dashboard';
import {
  parseGcpBillingCsv,
  validateDashboardBackup,
  type GcpBillingImportResult,
  type ParsedDriveQuota,
} from '../utils/importers';
import type { ParsedAgyUsageSnapshot } from '../utils/agyUsageParser';
import type { ScreenshotSyncResult } from '../utils/screenshotSync';
import { AntigravityLiveSyncCard } from './AntigravityLiveSyncCard';
import { ConnectedSubscriptionsCard } from './ConnectedSubscriptionsCard';
import { ExtensionCompanionCard } from './ExtensionCompanionCard';
import { LiveGoogleConnectCard } from './LiveGoogleConnectCard';
import { McpServerCard } from './McpServerCard';
import { detectUnverifiedDashboardGaps } from '../utils/geminiSelfAudit';
import type { SessionAwarenessStatus, SessionClientId } from '../utils/sessionAwarenessBridge';

const BUILTIN_SAMPLE_CSV = `Service description,SKU description,Usage start date,Cost ($),Discounts ($),Promotions & others ($),Subtotal ($)
Generative Language API,Gemini 4 Neon Input Tokens,2026-12-01,18.40,0.00,-18.40,0.00
Generative Language API,Gemini 4 Neon Output Tokens,2026-12-03,24.60,0.00,-24.60,0.00
Vertex AI,Veo Video Generation API,2026-12-05,14.25,0.00,-14.25,0.00
Generative Language API,Gemini 4 Hydrogen Context Cache,2026-12-07,4.15,0.00,-4.15,0.00
Cloud Storage,Standard Storage US Multi-Region,2026-12-08,1.80,0.00,-1.80,0.00`;

interface IntegrationsViewProps {
  state: DashboardState;
  now: Date;
  onImportCsvSpend: (spendUsd: number, label: string) => {
    appliedFromCreditsUsd: number;
    outOfPocketUsd: number;
  };
  onUpdateGoogleLiveSyncConfig: (patch: {
    oauthClientId?: string;
    gcpProjectId?: string;
    connectedEmail?: string | null;
  }) => void;
  onApplyDriveQuota: (quota: ParsedDriveQuota) => void;
  onApplyMonitoringSnapshot: (snapshot: LiveCloudMonitoringSnapshot) => void;
  onApplyCloudState: (remote: Partial<DashboardState>, syncedAt: string) => void;
  onSetCloudSyncTimestamp: (syncedAt: string) => void;
  onSessionChanged: () => void;
  onUpdateAgyBridgeUrl: (url: string) => void;
  onApplyAgyUsage: (
    snapshot: ParsedAgyUsageSnapshot,
    source: 'agy_cli_live' | 'agy_cli_paste'
  ) => void;
  onApplyScreenshotSync: (result: ScreenshotSyncResult) => void;
  onQuickMatchAgyPools: (input: {
    gemini5h: number;
    geminiWeekly: number;
    partner5h: number;
    partnerWeekly: number;
  }) => void;
  onSetBillingConfig: (config: {
    billingDayOfMonth?: number;
    billingCycle?: 'monthly' | 'annual';
    customMonthlyPriceUsd?: number | null;
  }) => void;
  onSetAutoSyncEnabled: (enabled: boolean) => void;
  onSetRefillAlertsEnabled: (enabled: boolean) => void;
  onRestoreHiddenPool: (poolId: string) => void;
  onOpenPlanSwitcher: () => void;
  onImportBackup: (next: DashboardState) => void;
  onLoadDemo: () => void;
  onResetAll: () => void;
  extensionConnected: boolean;
  onRequestExtensionSync: () => void;
  onSyncLocalHub: () => Promise<void>;
  sessionAwarenessStatus: SessionAwarenessStatus | null;
  installingSessionAwareness: boolean;
  onRefreshSessionAwareness: () => Promise<void>;
  onInstallSessionAwareness: (clients?: SessionClientId[]) => Promise<void>;
  onUninstallSessionAwareness: (clients?: SessionClientId[]) => Promise<void>;
  onUpdateExternalSubscriptions: (patch: Partial<ExternalSubscriptionConfig>) => void;
  onSyncMultiProvider: () => Promise<void>;
  syncingMultiProvider?: boolean;
  onOpenGeminiAudit: () => void;
  onNotify: (message: string) => void;
}

export function IntegrationsView({
  state,
  now,
  onImportCsvSpend,
  onUpdateGoogleLiveSyncConfig,
  onApplyDriveQuota,
  onApplyMonitoringSnapshot,
  onApplyCloudState,
  onSetCloudSyncTimestamp,
  onSessionChanged,
  onUpdateAgyBridgeUrl,
  onApplyAgyUsage,
  onApplyScreenshotSync,
  onQuickMatchAgyPools,
  onSetBillingConfig,
  onSetAutoSyncEnabled,
  onSetRefillAlertsEnabled,
  onRestoreHiddenPool,
  onOpenPlanSwitcher,
  onImportBackup,
  onLoadDemo,
  onResetAll,
  extensionConnected,
  onRequestExtensionSync,
  onSyncLocalHub,
  sessionAwarenessStatus,
  installingSessionAwareness,
  onRefreshSessionAwareness,
  onInstallSessionAwareness,
  onUninstallSessionAwareness,
  onUpdateExternalSubscriptions,
  onSyncMultiProvider,
  syncingMultiProvider = false,
  onOpenGeminiAudit,
  onNotify,
}: IntegrationsViewProps) {
  const csvFileRef = useRef<HTMLInputElement>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);
  const [csvPreview, setCsvPreview] = useState<GcpBillingImportResult | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvDragging, setCsvDragging] = useState(false);

  const [customPriceDraft, setCustomPriceDraft] = useState(
    state.customMonthlyPriceUsd !== null ? String(state.customMonthlyPriceUsd) : ''
  );
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  useEffect(() => {
    setCustomPriceDraft(
      state.customMonthlyPriceUsd !== null ? String(state.customMonthlyPriceUsd) : ''
    );
  }, [state.customMonthlyPriceUsd]);

  const hiddenPools = Object.values(state.pools).filter((p) => !p.visible);
  const { gaps: unverifiedGaps, skippedLiveLabels } = detectUnverifiedDashboardGaps(state, now);

  const handleParseCsvText = (text: string) => {
    try {
      setCsvError(null);
      const parsed = parseGcpBillingCsv(text);
      setCsvPreview(parsed);
    } catch (err) {
      setCsvPreview(null);
      setCsvError(err instanceof Error ? err.message : 'Failed to parse CSV file.');
    }
  };

  const handleCsvFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleParseCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleApplyCsv = (mode: 'ai_gross' | 'all_gross') => {
    if (!csvPreview) return;
    const amount =
      mode === 'ai_gross' ? csvPreview.aiGrossUsd : csvPreview.totalGrossUsd;
    if (amount <= 0) {
      onNotify('Selected metric is $0.00 — nothing to deduct.');
      return;
    }
    const label =
      mode === 'ai_gross'
        ? `GCP CSV import (AI SKUs gross: $${amount.toFixed(2)})`
        : `GCP CSV import (All services gross: $${amount.toFixed(2)})`;
    const res = onImportCsvSpend(amount, label);
    onNotify(
      res.outOfPocketUsd > 0
        ? `Imported $${amount.toFixed(2)}: $${res.appliedFromCreditsUsd.toFixed(2)} covered by FIFO credits, $${res.outOfPocketUsd.toFixed(2)} out-of-pocket.`
        : `Imported $${amount.toFixed(2)} and deducted from active FIFO Cloud credits.`
    );
    setCsvPreview(null);
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pooldeck-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Exported PoolDeck JSON backup.');
  };

  const handleImportBackupFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (typeof reader.result !== 'string') throw new Error('Could not read file.');
        const validated = validateDashboardBackup(reader.result);
        onImportBackup(validated);
        onNotify('Restored PoolDeck backup successfully.');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Invalid backup file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      {/* Privacy Banner */}
      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-4 flex items-start gap-3 text-xs">
        <ShieldCheck className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
        <div>
          <div className="font-bold text-ink">100% Client-Side Privacy Architecture</div>
          <p className="text-ink-secondary mt-0.5">
            All OAuth calls go directly from your browser to official Google APIs with access tokens held in memory only. Billing CSVs and snapshots stay strictly in localStorage.
          </p>
        </div>
      </div>

      {/* One-Click Session Awareness (MCP + SessionStart Hook + Skills) */}
      <McpServerCard
        state={state}
        now={now}
        activeFlagCount={Object.values(state.poolFlags ?? {}).filter((f) => f.depleted).length}
        sessionAwarenessStatus={sessionAwarenessStatus}
        installingSessionAwareness={installingSessionAwareness}
        onRefreshSessionAwareness={onRefreshSessionAwareness}
        onInstallSessionAwareness={onInstallSessionAwareness}
        onUninstallSessionAwareness={onUninstallSessionAwareness}
        onSyncNow={onSyncLocalHub}
        onNotify={onNotify}
      />

      {/* Live Antigravity CLI Bridge + Paste + Phone Screenshot Sync */}
      <AntigravityLiveSyncCard
        agyConfig={state.agySyncConfig}
        advisorConfig={state.advisorConfig}
        geminiPool={state.pools['antigravity']}
        partnerPool={state.pools['antigravity-partner']}
        now={now}
        onUpdateBridgeUrl={onUpdateAgyBridgeUrl}
        onApplyAgyUsage={onApplyAgyUsage}
        onApplyScreenshotSync={onApplyScreenshotSync}
        onQuickMatchPools={onQuickMatchAgyPools}
        onNotify={onNotify}
      />

      {/* Opt-In Multi-Provider Subscriptions: OpenAI Codex & Anthropic Claude Code */}
      <ConnectedSubscriptionsCard
        state={state}
        now={now}
        syncing={syncingMultiProvider}
        onUpdateExternalSubscriptions={onUpdateExternalSubscriptions}
        onSyncMultiProvider={() => void onSyncMultiProvider()}
      />

      {/* Ask My Gemini (Auto-Fill Missing / Unverified Data) */}
      <section className="surface-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 border border-blue-500/25">
        <div className="space-y-1 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-blue-500" />
            <h2 className="text-base font-bold text-ink">
              Ask My Gemini (Auto-Fill Missing Data)
            </h2>
            <span className="rounded-full bg-blue-500/12 border border-blue-500/25 px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-300">
              {unverifiedGaps.length} unverified item{unverifiedGaps.length === 1 ? '' : 's'}
            </span>
            {skippedLiveLabels.length > 0 && (
              <span className="rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">
                {skippedLiveLabels.length} already live-verified
              </span>
            )}
          </div>
          <p className="text-xs text-ink-secondary">
            Can&apos;t populate billing renewal day, past Cloud credit claim status, or perks via API?
            Generate a prefilled anti-hallucination prompt for your personal Gemini (@Gmail receipts +
            optional tabs/screenshots) and paste the verified JSON diff right back in.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenGeminiAudit}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-blue-600/25 hover:bg-blue-500 transition cursor-pointer shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Open Gap-Filler Prompt
        </button>
      </section>

      {/* Companion Chrome Extension (MV3) */}
      <ExtensionCompanionCard
        extensionConnected={extensionConnected}
        lastSyncedAt={state.extensionLastSyncedAt}
        now={now}
        onRequestSync={onRequestExtensionSync}
        onNotify={onNotify}
      />

      {/* Unified Official Google Sign-In OAuth Live Sync */}
      <LiveGoogleConnectCard
        state={state}
        config={state.googleLiveSync}
        now={now}
        onUpdateConfig={onUpdateGoogleLiveSyncConfig}
        onApplyDriveQuota={onApplyDriveQuota}
        onApplyMonitoringSnapshot={onApplyMonitoringSnapshot}
        onApplyCloudState={onApplyCloudState}
        onSetCloudSyncTimestamp={onSetCloudSyncTimestamp}
        onSessionChanged={onSessionChanged}
        onNotify={onNotify}
      />

      {/* GCP / AI Studio Billing CSV Importer */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-500 shrink-0">
              <FileSpreadsheet className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">GCP & AI Studio Billing CSV Import</h2>
              <p className="text-xs text-ink-secondary">
                Drop a Google Cloud Billing Cost Table CSV or BigQuery billing export CSV to parse Gemini API / Vertex AI spend and deduct it from your FIFO Credit Vault.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleParseCsvText(BUILTIN_SAMPLE_CSV)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Test With Sample CSV
            </button>
            <a
              href="./sample-gcp-billing.csv"
              download="sample-gcp-billing.csv"
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink transition"
            >
              <Download className="h-3.5 w-3.5" />
              Sample File
            </a>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setCsvDragging(true);
          }}
          onDragLeave={() => setCsvDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setCsvDragging(false);
            handleCsvFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => csvFileRef.current?.click()}
          className={`rounded-2xl border-2 border-dashed p-6 text-center transition cursor-pointer ${
            csvDragging
              ? 'border-emerald-500 bg-emerald-500/10'
              : 'border-hairline surface-elevated hover:border-blue-500/50'
          }`}
        >
          <input
            ref={csvFileRef}
            id="gcp-csv-file"
            name="gcpCsvFile"
            aria-label="Upload GCP Billing CSV file"
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => handleCsvFile(e.target.files?.[0])}
          />
          <Upload className="mx-auto h-6 w-6 text-ink-muted mb-2" />
          <div className="text-xs font-semibold text-ink">
            Drop GCP Cost Table or BigQuery Billing CSV here, or click to browse
          </div>
          <div className="text-[11px] text-ink-muted mt-1">
            Auto-detects Cost ($), Promotions & others ($), Subtotal ($), or BigQuery total_credits
          </div>
        </div>

        {csvError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
            {csvError}
          </div>
        )}

        {csvPreview && (
          <div className="rounded-2xl surface-elevated p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span className="text-xs font-bold text-ink">
                  Parsed {csvPreview.rows.length} rows ({csvPreview.format.replace(/_/g, ' ')})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCsvPreview(null)}
                className="text-xs text-ink-muted hover:text-ink cursor-pointer"
              >
                Dismiss
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl surface-card p-3">
                <div className="text-[11px] text-ink-muted">AI SKUs Gross</div>
                <div className="font-mono-tabular text-base font-bold text-emerald-500">
                  ${csvPreview.aiGrossUsd.toFixed(2)}
                </div>
              </div>
              <div className="rounded-xl surface-card p-3">
                <div className="text-[11px] text-ink-muted">AI Promo Credits</div>
                <div className="font-mono-tabular text-base font-bold text-blue-500">
                  ${csvPreview.aiCreditsUsedUsd.toFixed(2)}
                </div>
              </div>
              <div className="rounded-xl surface-card p-3">
                <div className="text-[11px] text-ink-muted">All GCP Gross</div>
                <div className="font-mono-tabular text-base font-bold text-ink">
                  ${csvPreview.totalGrossUsd.toFixed(2)}
                </div>
              </div>
              <div className="rounded-xl surface-card p-3">
                <div className="text-[11px] text-ink-muted">Net Billed</div>
                <div className="font-mono-tabular text-base font-bold text-ink-secondary">
                  ${csvPreview.totalNetUsd.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              {csvPreview.byService.map((svc) => (
                <div
                  key={svc.service}
                  className="flex items-center justify-between text-xs rounded-lg surface-card px-3 py-1.5"
                >
                  <span className="font-medium text-ink">{svc.service}</span>
                  <span className="font-mono-tabular text-ink-secondary">
                    Gross ${svc.grossUsd.toFixed(2)} · Credits ${Math.abs(svc.creditsUsd).toFixed(2)} · Net ${svc.netUsd.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleApplyCsv('ai_gross')}
                className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
              >
                Apply AI SKUs Gross (${csvPreview.aiGrossUsd.toFixed(2)}) to Credit Vault
              </button>
              <button
                type="button"
                onClick={() => handleApplyCsv('all_gross')}
                className="rounded-xl border border-hairline surface-card px-3.5 py-1.5 text-xs font-semibold text-ink hover:border-strong cursor-pointer"
              >
                Apply All GCP Gross (${csvPreview.totalGrossUsd.toFixed(2)})
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Plan Settings & Backup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="surface-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Settings className="h-4.5 w-4.5 text-blue-500" />
              <h3 className="text-sm font-bold text-ink">Plan & Billing Preferences</h3>
            </div>
            <button
              type="button"
              onClick={onOpenPlanSwitcher}
              className="rounded-xl bg-blue-600/12 border border-blue-500/25 px-3 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-600/20 cursor-pointer"
            >
              Switch Plan ({PLAN_TIERS[state.selectedTier].shortName})
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl surface-elevated p-3">
              <label htmlFor="settings-billing-day" className="block text-[11px] text-ink-muted mb-1">
                Billing Renewal Day (1–31)
              </label>
              <input
                id="settings-billing-day"
                name="settingsBillingDay"
                type="number"
                min={1}
                max={31}
                value={state.billingDayOfMonth}
                onChange={(e) =>
                  onSetBillingConfig({ billingDayOfMonth: Number(e.target.value) || 1 })
                }
                className="w-full rounded-lg border border-hairline bg-transparent px-2.5 py-1.5 font-mono-tabular font-bold text-ink focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="rounded-xl surface-elevated p-3">
              <label htmlFor="settings-custom-price" className="block text-[11px] text-ink-muted mb-1">
                Custom Monthly Price ($ override)
              </label>
              <div className="flex gap-1.5">
                <input
                  id="settings-custom-price"
                  name="settingsCustomPrice"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={PLAN_TIERS[state.selectedTier].monthlyPriceUsd.toFixed(2)}
                  value={customPriceDraft}
                  onChange={(e) => setCustomPriceDraft(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-transparent px-2.5 py-1.5 font-mono-tabular text-ink focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const parsed = Number.parseFloat(customPriceDraft);
                    onSetBillingConfig({
                      customMonthlyPriceUsd:
                        customPriceDraft.trim() === '' || Number.isNaN(parsed) ? null : parsed,
                    });
                    onNotify('Updated effective monthly plan price.');
                  }}
                  className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-500 cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          </div>

          {/* Background Automation & Browser Refill Alerts */}
          <div className="pt-2 border-t border-hairline space-y-2.5 text-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Background Sync &amp; Refill Notifications
            </div>
            <label
              htmlFor="toggle-auto-sync"
              className="flex items-start justify-between gap-3 rounded-xl surface-elevated p-3 cursor-pointer"
            >
              <div className="flex items-start gap-2">
                <RefreshCw className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-ink">Auto-Sync every 5 minutes</div>
                  <div className="text-[11px] text-ink-muted">
                    Silently polls local <code className="font-mono-tabular">agy-bridge</code> &amp; pushes to Google Drive when signed in.
                  </div>
                </div>
              </div>
              <input
                id="toggle-auto-sync"
                name="toggleAutoSync"
                type="checkbox"
                checked={Boolean(state.autoSyncEnabled)}
                onChange={(e) => {
                  onSetAutoSyncEnabled(e.target.checked);
                  onNotify(
                    e.target.checked
                      ? 'Enabled 5-minute background Auto-Sync.'
                      : 'Disabled background Auto-Sync.'
                  );
                }}
                className="mt-0.5 accent-emerald-600"
              />
            </label>

            <label
              htmlFor="toggle-refill-alerts"
              className="flex items-start justify-between gap-3 rounded-xl surface-elevated p-3 cursor-pointer"
            >
              <div className="flex items-start gap-2">
                <Bell className="h-3.5 w-3.5 text-blue-500 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-ink">Browser alert when 5h pool refills</div>
                  <div className="text-[11px] text-ink-muted">
                    Sends a desktop notification the moment an Antigravity or Gemini 5h window returns to 100%.
                  </div>
                </div>
              </div>
              <input
                id="toggle-refill-alerts"
                name="toggleRefillAlerts"
                type="checkbox"
                checked={Boolean(state.refillAlertsEnabled)}
                onChange={async (e) => {
                  const next = e.target.checked;
                  if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
                    const perm = await Notification.requestPermission();
                    if (perm !== 'granted') {
                      onNotify('Browser notification permission was not granted.');
                      onSetRefillAlertsEnabled(false);
                      return;
                    }
                  }
                  onSetRefillAlertsEnabled(next);
                  onNotify(
                    next
                      ? 'Enabled browser refill alerts for rolling 5h pools.'
                      : 'Disabled browser refill alerts.'
                  );
                }}
                className="mt-0.5 accent-blue-600"
              />
            </label>
          </div>

          {hiddenPools.length > 0 && (
            <div className="pt-2 border-t border-hairline">
              <div className="text-[11px] font-semibold text-ink-muted mb-2">
                Hidden Pools (click to restore)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {hiddenPools.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onRestoreHiddenPool(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline surface-elevated px-2.5 py-1 text-xs text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    <Eye className="h-3 w-3" /> {p.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="surface-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CloudDownload className="h-4.5 w-4.5 text-emerald-500" />
            <h3 className="text-sm font-bold text-ink">Backup, Restore & Demo</h3>
          </div>
          <p className="text-xs text-ink-secondary">
            Move your dashboard between machines or share a template with friends by exporting a clean JSON snapshot.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Export JSON Backup
            </button>

            <button
              type="button"
              onClick={() => backupFileRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3.5 py-2 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> Import JSON Backup
            </button>
            <input
              ref={backupFileRef}
              id="backup-json-file"
              name="backupJsonFile"
              aria-label="Import PoolDeck JSON backup"
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => handleImportBackupFile(e.target.files?.[0])}
            />

            <button
              type="button"
              onClick={() => {
                onLoadDemo();
                onNotify('Loaded Sample Ultra 20x Workspace.');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3.5 py-2 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Load Ultra 20x Demo
            </button>

            {!confirmResetAll ? (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/20 transition cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset All Data
              </button>
            ) : (
              <div className="inline-flex items-center justify-between gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3 py-1.5 text-xs">
                <span className="font-bold text-rose-500">Wipe local data?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(false)}
                    className="rounded px-2 py-0.5 text-[11px] text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetAll();
                      setConfirmResetAll(false);
                      onNotify('Reset all local data.');
                    }}
                    className="rounded bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
