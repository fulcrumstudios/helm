import { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Puzzle, RefreshCw, ShieldCheck } from 'lucide-react';
import { formatRelativeTime } from '../utils/resetTimers';

interface ExtensionCompanionCardProps {
  extensionConnected: boolean;
  lastSyncedAt: string | null | undefined;
  now: Date;
  onRequestSync: () => void;
  onNotify: (msg: string) => void;
}

export function ExtensionCompanionCard({
  extensionConnected,
  lastSyncedAt,
  now,
  onRequestSync,
  onNotify,
}: ExtensionCompanionCardProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);

  const handleCopyBuild = () => {
    navigator.clipboard?.writeText('npm run build:extension');
    setCopiedCmd(true);
    onNotify('Copied `npm run build:extension` command.');
    window.setTimeout(() => setCopiedCmd(false), 1800);
  };

  return (
    <section className="surface-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Puzzle className="h-4.5 w-4.5 text-emerald-500" />
            <h2 className="text-base font-bold text-ink">Companion Chrome Extension (MV3)</h2>
            {extensionConnected ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Connected
              </span>
            ) : (
              <span className="rounded-full surface-elevated border border-hairline px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                Not detected in this browser
              </span>
            )}
          </div>
          <p className="text-xs text-ink-secondary max-w-2xl">
            Read-only Chrome extension (<strong>v2.2</strong>) that passively captures live usage whenever you visit{' '}
            <strong>Google Flow</strong> (<code className="font-mono-tabular">flow.google.com</code>),{' '}
            <strong>AI Studio Billing</strong> (monthly promo credits &amp; Prepay balance),{' '}
            <strong>Gemini App</strong>, <strong>Jules</strong>, or <strong>NotebookLM</strong> — plus{' '}
            <strong>opt-in</strong> <code className="font-mono-tabular">optional_host_permissions</code> for{' '}
            <strong>Claude.ai</strong> (<code className="font-mono-tabular">claude.ai/settings/usage</code>) &amp;{' '}
            <strong>ChatGPT / Codex</strong> (<code className="font-mono-tabular">chatgpt.com</code>) right from the toolbar HUD.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://github.com/fulcrumstudios/pooldeck/releases/latest/download/pooldeck-extension-v2.zip"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-500 transition"
          >
            <Download className="h-3.5 w-3.5" />
            Download .zip
          </a>
          <button
            type="button"
            onClick={onRequestSync}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-strong cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Pull Extension Sync
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-xl surface-elevated p-3 space-y-1">
          <div className="font-bold text-ink">1. Build locally</div>
          <p className="text-[11px] text-ink-secondary">
            Creates the unpacked Manifest V3 folder in{' '}
            <code className="font-mono-tabular text-ink">extension/dist/</code> and release zip.
          </p>
          <button
            type="button"
            onClick={handleCopyBuild}
            className="mt-1 inline-flex items-center gap-1 rounded-lg surface-card border border-hairline px-2.5 py-1 font-mono-tabular text-[10px] font-semibold text-blue-500 hover:border-blue-500/40 cursor-pointer"
          >
            {copiedCmd ? (
              <>
                <Check className="h-3 w-3 text-emerald-500" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" /> npm run build:extension
              </>
            )}
          </button>
        </div>

        <div className="rounded-xl surface-elevated p-3 space-y-1">
          <div className="font-bold text-ink">2. Load Unpacked in Chrome</div>
          <p className="text-[11px] text-ink-secondary leading-relaxed">
            Open <code className="font-mono-tabular text-ink">chrome://extensions</code> → enable{' '}
            <strong>Developer mode</strong> → click <strong>Load unpacked</strong> → select{' '}
            <code className="font-mono-tabular text-ink">extension/dist</code>.
          </p>
        </div>

        <div className="rounded-xl surface-elevated p-3 space-y-1">
          <div className="font-bold text-ink">3. Zero-Effort Live Sync</div>
          <p className="text-[11px] text-ink-secondary leading-relaxed">
            Open any supported AI surface once — PoolDeck updates automatically via local{' '}
            <code className="font-mono-tabular text-ink">postMessage</code> (works even without{' '}
            <code className="font-mono-tabular text-ink">agy-bridge</code>).
          </p>
          {lastSyncedAt && (
            <div className="text-[10px] font-semibold text-emerald-500 pt-0.5">
              Last captured {formatRelativeTime(lastSyncedAt, now)}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
        <div className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
          <span>
            Strictly read-only · Zero cookies, zero credential reads, zero external servers · Open
            source under <code className="font-mono-tabular text-ink">extension/</code>.
          </span>
        </div>
        <a
          href="https://github.com/fulcrumstudios/pooldeck/tree/main/extension"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-blue-500 hover:underline"
        >
          Inspect Extension Source <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </section>
  );
}
