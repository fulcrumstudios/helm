import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { AdvisorConfig, AgyLiveSyncConfig, PoolState } from '../types/dashboard';
import {
  DEFAULT_AGY_BRIDGE_URL,
  fetchLiveAgyUsageFromBridge,
  parseAgyUsageOutput,
  type ParsedAgyUsageSnapshot,
} from '../utils/agyUsageParser';
import { getSessionGeminiApiKey, setSessionGeminiApiKey } from '../utils/geminiAdvisor';
import { formatRelativeTime } from '../utils/resetTimers';
import {
  extractUsageFromScreenshot,
  type ScreenshotSyncResult,
} from '../utils/screenshotSync';

interface AntigravityLiveSyncCardProps {
  agyConfig: AgyLiveSyncConfig;
  advisorConfig: AdvisorConfig;
  geminiPool?: PoolState;
  partnerPool?: PoolState;
  now: Date;
  onUpdateBridgeUrl: (url: string) => void;
  onApplyAgyUsage: (
    snapshot: ParsedAgyUsageSnapshot,
    source: 'agy_cli_live' | 'agy_cli_paste'
  ) => void;
  onApplyScreenshotSync: (result: ScreenshotSyncResult) => void;
  onQuickMatchPools: (input: {
    gemini5h: number;
    geminiWeekly: number;
    partner5h: number;
    partnerWeekly: number;
  }) => void;
  onNotify: (msg: string) => void;
}

type SyncModeTab = 'bridge' | 'paste' | 'screenshot';

export function AntigravityLiveSyncCard({
  agyConfig,
  advisorConfig,
  geminiPool,
  partnerPool,
  now,
  onUpdateBridgeUrl,
  onApplyAgyUsage,
  onApplyScreenshotSync,
  onQuickMatchPools,
  onNotify,
}: AntigravityLiveSyncCardProps) {
  const [activeMode, setActiveMode] = useState<SyncModeTab>('bridge');
  const [bridgeLoading, setBridgeLoading] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<'idle' | 'online' | 'offline'>('idle');
  const [error, setError] = useState<string | null>(null);

  // CLI paste mode
  const [pasteText, setPasteText] = useState('');

  // Screenshot mode (works on phone & desktop)
  const fileRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrPreview, setOcrPreview] = useState<ScreenshotSyncResult | null>(null);
  const [inlineApiKey, setInlineApiKey] = useState(
    () => getSessionGeminiApiKey() || (advisorConfig.rememberApiKeyLocally ? advisorConfig.savedApiKey : '')
  );

  // Side-by-side manual quick-match (zero API key needed when looking at phone!)
  const [quickGem5h, setQuickGem5h] = useState(String(geminiPool?.primaryRemainingPct ?? 100));
  const [quickGemWk, setQuickGemWk] = useState(String(geminiPool?.weeklyRemainingPct ?? 100));
  const [quickPart5h, setQuickPart5h] = useState(String(partnerPool?.primaryRemainingPct ?? 100));
  const [quickPartWk, setQuickPartWk] = useState(String(partnerPool?.weeklyRemainingPct ?? 100));

  useEffect(() => {
    setQuickGem5h(String(geminiPool?.primaryRemainingPct ?? 100));
    setQuickGemWk(String(geminiPool?.weeklyRemainingPct ?? 100));
  }, [geminiPool?.primaryRemainingPct, geminiPool?.weeklyRemainingPct]);

  useEffect(() => {
    setQuickPart5h(String(partnerPool?.primaryRemainingPct ?? 100));
    setQuickPartWk(String(partnerPool?.weeklyRemainingPct ?? 100));
  }, [partnerPool?.primaryRemainingPct, partnerPool?.weeklyRemainingPct]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const bridgeUrl = agyConfig?.bridgeUrl || DEFAULT_AGY_BRIDGE_URL;

  const handleLiveBridgeSync = async () => {
    setError(null);
    setBridgeLoading(true);
    try {
      const snap = await fetchLiveAgyUsageFromBridge(bridgeUrl);
      setBridgeStatus('online');
      onApplyAgyUsage(snap, 'agy_cli_live');
      onNotify(`Synced live Antigravity quota via agy CLI: ${snap.rawSummary}`);
    } catch (err) {
      setBridgeStatus('offline');
      setError(
        err instanceof Error
          ? `${err.message} — Start the bridge locally with \`npm run agy-bridge\`, or switch to Paste / Phone Screenshot.`
          : 'Could not reach local agy-bridge on 127.0.0.1:47321.'
      );
    } finally {
      setBridgeLoading(false);
    }
  };

  const handleApplyPaste = () => {
    setError(null);
    try {
      const snap = parseAgyUsageOutput(pasteText, new Date());
      onApplyAgyUsage(snap, 'agy_cli_paste');
      setPasteText('');
      onNotify(`Synced Antigravity from agy usage output: ${snap.rawSummary}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse `agy usage` output.');
    }
  };

  const handleSelectScreenshot = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setOcrPreview(null);
    setSelectedFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleReadScreenshot = async () => {
    if (!selectedFile) return;
    setError(null);
    setOcrLoading(true);
    try {
      const key =
        inlineApiKey.trim() ||
        getSessionGeminiApiKey() ||
        (advisorConfig.rememberApiKeyLocally ? advisorConfig.savedApiKey : '');
      if (inlineApiKey.trim()) setSessionGeminiApiKey(inlineApiKey.trim());
      const res = await extractUsageFromScreenshot({
        apiKey: key,
        file: selectedFile,
        model: advisorConfig.model || 'gemini-4-hydrogen',
      });
      setOcrPreview(res);
      onNotify(`Read screenshot (${res.detectedScreen}) — review and click Apply below.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read screenshot with Gemini.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleApplyQuickMatch = () => {
    const clamp = (v: string) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)));
    onQuickMatchPools({
      gemini5h: clamp(quickGem5h),
      geminiWeekly: clamp(quickGemWk),
      partner5h: clamp(quickPart5h),
      partnerWeekly: clamp(quickPartWk),
    });
  };

  return (
    <section className="surface-card rounded-2xl p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-500">
            <Terminal className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-ink">
                Live Antigravity Quota Sync (Matches Your Phone & Desktop)
              </h2>
              {agyConfig?.lastSyncedAt && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="h-3 w-3" />
                  Synced {formatRelativeTime(agyConfig.lastSyncedAt, now)}
                </span>
              )}
            </div>
            <p className="text-xs text-ink-secondary mt-0.5">
              Antigravity tracks <strong>two separate pools</strong> (Gemini Models & Claude/GPT) and has no public browser OAuth API — sync exact remaining % and reset timestamps via official{' '}
              <code className="font-mono-tabular text-ink">agy usage --json</code> or a phone screenshot.
            </p>
          </div>
        </div>
      </div>

      {/* Live Snapshot Summary of Both Antigravity Pools */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl surface-elevated p-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold text-ink-muted">
              Antigravity · Gemini Models
            </div>
            <div className="font-mono-tabular text-sm font-bold text-ink mt-0.5">
              {geminiPool?.primaryRemainingPct ?? 100}% <span className="text-[11px] font-normal text-ink-muted">5h left</span> ·{' '}
              {geminiPool?.weeklyRemainingPct ?? 100}% <span className="text-[11px] font-normal text-ink-muted">weekly left</span>
            </div>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              geminiPool?.verifiedSource
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
            }`}
          >
            {geminiPool?.verifiedSource === 'agy_cli_live'
              ? 'Live CLI'
              : geminiPool?.verifiedSource === 'agy_cli_paste'
                ? 'CLI Paste'
                : geminiPool?.verifiedSource === 'screenshot_ocr'
                  ? 'Screenshot'
                  : 'Unverified'}
          </span>
        </div>

        <div className="rounded-xl surface-elevated p-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold text-ink-muted">
              Antigravity · Claude & GPT
            </div>
            <div className="font-mono-tabular text-sm font-bold text-ink mt-0.5">
              {partnerPool?.primaryRemainingPct ?? 100}% <span className="text-[11px] font-normal text-ink-muted">5h left</span> ·{' '}
              {partnerPool?.weeklyRemainingPct ?? 100}% <span className="text-[11px] font-normal text-ink-muted">weekly left</span>
            </div>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              partnerPool?.verifiedSource
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
            }`}
          >
            {partnerPool?.verifiedSource === 'agy_cli_live'
              ? 'Live CLI'
              : partnerPool?.verifiedSource === 'agy_cli_paste'
                ? 'CLI Paste'
                : partnerPool?.verifiedSource === 'screenshot_ocr'
                  ? 'Screenshot'
                  : 'Unverified'}
          </span>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => {
            setActiveMode('bridge');
            setError(null);
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
            activeMode === 'bridge'
              ? 'bg-emerald-600 text-white'
              : 'surface-elevated text-ink-secondary hover:text-ink'
          }`}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          1. Live Refresh Bridge (PC)
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveMode('paste');
            setError(null);
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
            activeMode === 'paste'
              ? 'bg-emerald-600 text-white'
              : 'surface-elevated text-ink-secondary hover:text-ink'
          }`}
        >
          <ClipboardPaste className="h-3.5 w-3.5" />
          2. Paste `agy usage`
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveMode('screenshot');
            setError(null);
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
            activeMode === 'screenshot'
              ? 'bg-emerald-600 text-white'
              : 'surface-elevated text-ink-secondary hover:text-ink'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" />
          3. Phone Screenshot Sync
        </button>
      </div>

      {/* Mode 1: Optional Localhost Bridge */}
      {activeMode === 'bridge' && (
        <div className="rounded-2xl surface-elevated p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-ink">
              One-Click Live Refresh via Official <code className="font-mono-tabular">agy usage --json</code>
            </div>
            {bridgeStatus !== 'idle' && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  bridgeStatus === 'online'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {bridgeStatus === 'online' ? 'Bridge Online' : 'Bridge Not Running'}
              </span>
            )}
          </div>

          <p className="text-[11px] text-ink-secondary leading-relaxed">
            Start the tiny zero-dependency localhost bridge on your PC (binds strictly to{' '}
            <code className="font-mono-tabular">127.0.0.1:47321</code>). Once running, PoolDeck&apos;s{' '}
            <strong>Refresh</strong> button pulls your exact live Antigravity quotas <em>and</em> you can run <strong>AI Optimizer &amp; Coach Chat</strong> directly on your Antigravity subscription (zero API key, zero AI Studio credits).
          </p>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl surface-card border border-hairline px-3 py-2">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  From cloned repo
                </div>
                <code className="font-mono-tabular text-[11px] text-ink">npm run agy-bridge</code>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText('npm run agy-bridge');
                  onNotify('Copied `npm run agy-bridge` to clipboard.');
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-500 hover:underline cursor-pointer shrink-0"
              >
                <Copy className="h-3 w-3" /> Copy
              </button>
            </div>

            <div className="rounded-xl surface-card border border-hairline px-3 py-2 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Zero-Clone One-Liner (works directly with live GitHub Pages!)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const cmd =
                        'irm https://raw.githubusercontent.com/fulcrumstudios/pooldeck/main/scripts/agy-bridge.mjs -OutFile "$env:TEMP\\agy-bridge.mjs"; node "$env:TEMP\\agy-bridge.mjs"';
                      navigator.clipboard?.writeText(cmd);
                      onNotify('Copied Windows PowerShell zero-clone bridge command.');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-500 hover:underline cursor-pointer"
                  >
                    <Copy className="h-3 w-3" /> PowerShell
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cmd =
                        'curl -fsSL https://raw.githubusercontent.com/fulcrumstudios/pooldeck/main/scripts/agy-bridge.mjs -o /tmp/agy-bridge.mjs && node /tmp/agy-bridge.mjs';
                      navigator.clipboard?.writeText(cmd);
                      onNotify('Copied macOS/Linux zero-clone bridge command.');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-500 hover:underline cursor-pointer"
                  >
                    <Copy className="h-3 w-3" /> macOS/Linux
                  </button>
                </div>
              </div>
              <code className="block font-mono-tabular text-[10px] text-ink-muted truncate">
                curl -fsSL .../scripts/agy-bridge.mjs -o /tmp/agy-bridge.mjs &amp;&amp; node /tmp/agy-bridge.mjs
              </code>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="agy-bridge-url"
                className="block text-[11px] font-semibold text-ink-muted mb-1"
              >
                Local Bridge URL (localhost only)
              </label>
              <input
                id="agy-bridge-url"
                name="agyBridgeUrl"
                type="text"
                value={bridgeUrl}
                onChange={(e) => onUpdateBridgeUrl(e.target.value)}
                className="w-full rounded-xl border border-hairline bg-transparent px-3 py-1.5 font-mono-tabular text-xs text-ink focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={bridgeLoading}
              onClick={() => void handleLiveBridgeSync()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 transition cursor-pointer shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${bridgeLoading ? 'animate-spin' : ''}`} />
              {bridgeLoading ? 'Querying agy...' : 'Sync Live Now'}
            </button>
          </div>
        </div>
      )}

      {/* Mode 2: Paste `agy usage --json` or `agy usage` */}
      {activeMode === 'paste' && (
        <div className="rounded-2xl surface-elevated p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-ink">
              Zero-Daemon Sync: Paste <code className="font-mono-tabular">agy usage --json</code> (or plain <code className="font-mono-tabular">agy usage</code>)
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText('agy usage --json');
                onNotify('Copied `agy usage --json` to clipboard.');
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-500 hover:underline cursor-pointer"
            >
              <Copy className="h-3 w-3" /> Copy command
            </button>
          </div>

          <textarea
            id="agy-usage-paste"
            name="agyUsagePaste"
            aria-label="Paste output of agy usage or agy usage --json"
            rows={4}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Paste either JSON from `agy usage --json` or tab-separated lines from `agy usage`...'}
            className="w-full rounded-xl border border-hairline bg-transparent p-2.5 font-mono-tabular text-[11px] text-ink focus:border-emerald-500 focus:outline-none"
          />

          <button
            type="button"
            disabled={!pasteText.trim()}
            onClick={handleApplyPaste}
            className="w-full sm:w-auto rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
          >
            Apply Exact Antigravity Quota
          </button>
        </div>
      )}

      {/* Mode 3: Phone Screenshot Sync + Zero-Key Side-by-Side Quick Match */}
      {activeMode === 'screenshot' && (
        <div className="rounded-2xl surface-elevated p-4 space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Screenshot Upload + Gemini Vision Auto-Extract */}
            <div className="space-y-3">
              <div className="font-bold text-ink flex items-center gap-1.5">
                <Camera className="h-4 w-4 text-blue-500" />
                Upload Usage Screenshot (Phone or Desktop)
              </div>
              <p className="text-[11px] text-ink-secondary">
                Drop a screenshot of Antigravity Settings → Usage, Gemini App Usage Limits, or Google Flow. Use Gemini Vision to auto-extract exact percentages and reset timers.
              </p>

              <div
                onClick={() => fileRef.current?.click()}
                className="rounded-xl border-2 border-dashed border-hairline surface-card p-4 text-center hover:border-blue-500/50 transition cursor-pointer"
              >
                <input
                  ref={fileRef}
                  id="usage-screenshot-file"
                  name="usageScreenshotFile"
                  aria-label="Upload usage screenshot image"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleSelectScreenshot(e.target.files?.[0])}
                />
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Uploaded usage screenshot preview"
                    className="mx-auto max-h-44 rounded-lg object-contain border border-hairline"
                  />
                ) : (
                  <div className="py-3 text-ink-muted">
                    <Camera className="mx-auto h-6 w-6 mb-1.5" />
                    <div className="font-semibold text-ink">Click to select a phone screenshot</div>
                    <div className="text-[10px] mt-0.5">PNG, JPG, or WebP</div>
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleReadScreenshot();
                }}
                className="space-y-2"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                  <input
                    id="screenshot-gemini-api-key"
                    name="screenshotGeminiApiKey"
                    aria-label="Gemini API key for screenshot vision sync"
                    type="password"
                    autoComplete="off"
                    value={inlineApiKey}
                    onChange={(e) => setInlineApiKey(e.target.value)}
                    placeholder="Gemini API key (optional — uses AI Optimizer key if set)"
                    className="flex-1 rounded-lg border border-hairline bg-transparent px-2.5 py-1.5 font-mono-tabular text-[11px] text-ink focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!selectedFile || ocrLoading}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {ocrLoading ? 'Reading screenshot with Gemini...' : 'Auto-Extract with Gemini Vision'}
                </button>
              </form>

              {ocrPreview && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    Detected: {ocrPreview.detectedScreen}
                  </div>
                  <p className="text-[11px] text-ink-secondary">{ocrPreview.summary}</p>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyScreenshotSync(ocrPreview);
                      onNotify(`Applied screenshot sync (${ocrPreview.detectedScreen}).`);
                      setOcrPreview(null);
                    }}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
                  >
                    Apply Extracted Numbers to PoolDeck
                  </button>
                </div>
              )}
            </div>

            {/* Zero-Key Quick Phone Match */}
            <div className="rounded-xl surface-card p-3.5 space-y-3 border border-hairline">
              <div className="font-bold text-ink">
                Quick Match from Phone (No API Key Required)
              </div>
              <p className="text-[11px] text-ink-secondary">
                Type the exact <strong>% Remaining</strong> shown in your Antigravity phone app to match both pools in 3 seconds:
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="qm-gem-wk" className="block text-[10px] font-semibold text-ink-muted mb-1">
                    Gemini Weekly % Left
                  </label>
                  <input
                    id="qm-gem-wk"
                    name="qmGemWk"
                    type="number"
                    min={0}
                    max={100}
                    value={quickGemWk}
                    onChange={(e) => setQuickGemWk(e.target.value)}
                    className="w-full rounded-lg border border-hairline bg-transparent px-2.5 py-1.5 font-mono-tabular font-bold text-ink focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="qm-gem-5h" className="block text-[10px] font-semibold text-ink-muted mb-1">
                    Gemini 5-Hour % Left
                  </label>
                  <input
                    id="qm-gem-5h"
                    name="qmGem5h"
                    type="number"
                    min={0}
                    max={100}
                    value={quickGem5h}
                    onChange={(e) => setQuickGem5h(e.target.value)}
                    className="w-full rounded-lg border border-hairline bg-transparent px-2.5 py-1.5 font-mono-tabular font-bold text-ink focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="qm-part-wk" className="block text-[10px] font-semibold text-ink-muted mb-1">
                    Claude & GPT Weekly % Left
                  </label>
                  <input
                    id="qm-part-wk"
                    name="qmPartWk"
                    type="number"
                    min={0}
                    max={100}
                    value={quickPartWk}
                    onChange={(e) => setQuickPartWk(e.target.value)}
                    className="w-full rounded-lg border border-hairline bg-transparent px-2.5 py-1.5 font-mono-tabular font-bold text-ink focus:border-violet-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="qm-part-5h" className="block text-[10px] font-semibold text-ink-muted mb-1">
                    Claude & GPT 5-Hour % Left
                  </label>
                  <input
                    id="qm-part-5h"
                    name="qmPart5h"
                    type="number"
                    min={0}
                    max={100}
                    value={quickPart5h}
                    onChange={(e) => setQuickPart5h(e.target.value)}
                    className="w-full rounded-lg border border-hairline bg-transparent px-2.5 py-1.5 font-mono-tabular font-bold text-ink focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleApplyQuickMatch}
                className="w-full rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
              >
                Match Antigravity % Remaining
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500">
          {error}
        </div>
      )}
    </section>
  );
}
