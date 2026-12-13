import { CheckCircle2, Layers, RefreshCw, ShieldCheck } from 'lucide-react';
import type {
  ClaudeSubscriptionTier,
  CodexSubscriptionTier,
  DashboardState,
  ExternalSubscriptionConfig,
} from '../types/dashboard';
import { formatRelativeTime } from '../utils/resetTimers';

interface ConnectedSubscriptionsCardProps {
  state: DashboardState;
  now: Date;
  syncing: boolean;
  onUpdateExternalSubscriptions: (patch: Partial<ExternalSubscriptionConfig>) => void;
  onSyncMultiProvider: () => void;
}

export function ConnectedSubscriptionsCard({
  state,
  now,
  syncing,
  onUpdateExternalSubscriptions,
  onSyncMultiProvider,
}: ConnectedSubscriptionsCardProps) {
  const ext: ExternalSubscriptionConfig = state.externalSubscriptions ?? {
    claudeEnabled: false,
    claudeTier: 'pro',
    codexEnabled: false,
    codexTier: 'plus',
  };

  const codexPool = state.pools['openai-codex'];
  const claudePool = state.pools['claude-code'];

  return (
    <section
      className="surface-card rounded-2xl p-5 space-y-4"
      aria-label="Connected Multi-Provider Subscriptions"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-500">
            <Layers className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-ink">
              Connected Subscriptions (Optional: Claude Code &amp; OpenAI Codex)
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Keep PoolDeck Google-only, or opt in to track your standalone Anthropic Claude &amp; OpenAI Codex pools alongside Google AI so <strong>Next Moves</strong> and the <strong>Meta Coach Council</strong> route work across every subscription you pay for.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSyncMultiProvider}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-500 disabled:opacity-50 transition cursor-pointer shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing...' : 'Sync Codex & Claude Bridge'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* OpenAI Codex Card */}
        <div
          className={`rounded-2xl border p-4 space-y-3 transition ${
            ext.codexEnabled
              ? 'border-emerald-500/40 bg-emerald-500/6'
              : 'border-hairline surface-elevated'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-ink">OpenAI Codex · GPT-6.3-Astra</div>
              <div className="text-[11px] text-ink-muted">
                Reads exact 5h &amp; 7d <code className="font-mono-tabular">rate_limits</code> locally from <code className="font-mono-tabular">~/.codex/sessions/</code>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ext.codexEnabled}
              aria-label="Enable OpenAI Codex pool"
              onClick={() => onUpdateExternalSubscriptions({ codexEnabled: !ext.codexEnabled })}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                ext.codexEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'surface-card border border-hairline text-ink-muted hover:text-ink'
              }`}
            >
              {ext.codexEnabled ? 'Enabled' : 'Enable'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-2 text-xs min-w-0">
            <label htmlFor="codex-tier-select" className="text-[11px] text-ink-secondary shrink-0">
              Plan Tier
            </label>
            <select
              id="codex-tier-select"
              value={ext.codexTier}
              onChange={(e) =>
                onUpdateExternalSubscriptions({ codexTier: e.target.value as CodexSubscriptionTier })
              }
              className="w-full min-w-0 max-w-full sm:w-auto rounded-lg border border-hairline surface-card px-2.5 py-1 text-xs font-semibold text-ink focus:border-emerald-500 focus:outline-none"
            >
              <option value="plus">ChatGPT Plus ($20/mo)</option>
              <option value="pro">ChatGPT Pro ($200/mo · $4,484 ref.)</option>
            </select>
          </div>

          {codexPool?.verifiedSource === 'codex_local_live' && (
            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-emerald-600 dark:text-emerald-400">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {codexPool.primaryRemainingPct}% 5h · {codexPool.weeklyRemainingPct}% wk
              </span>
              {codexPool.lastVerifiedAt && (
                <span className="text-ink-muted">{formatRelativeTime(codexPool.lastVerifiedAt, now)}</span>
              )}
            </div>
          )}
        </div>

        {/* Anthropic Claude Code Card */}
        <div
          className={`rounded-2xl border p-4 space-y-3 transition ${
            ext.claudeEnabled
              ? 'border-rose-500/40 bg-rose-500/6'
              : 'border-hairline surface-elevated'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-ink">Claude Code · Anthropic Direct</div>
              <div className="text-[11px] text-ink-muted">
                Separate from Google Antigravity 3P! Reads local 7d <code className="font-mono-tabular">cost-state</code> activity; match % via claude.ai.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ext.claudeEnabled}
              aria-label="Enable Claude Code direct pool"
              onClick={() => onUpdateExternalSubscriptions({ claudeEnabled: !ext.claudeEnabled })}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                ext.claudeEnabled
                  ? 'bg-rose-600 text-white'
                  : 'surface-card border border-hairline text-ink-muted hover:text-ink'
              }`}
            >
              {ext.claudeEnabled ? 'Enabled' : 'Enable'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-2 text-xs min-w-0">
            <label htmlFor="claude-tier-select" className="text-[11px] text-ink-secondary shrink-0">
              Plan Tier
            </label>
            <select
              id="claude-tier-select"
              value={ext.claudeTier}
              onChange={(e) =>
                onUpdateExternalSubscriptions({ claudeTier: e.target.value as ClaudeSubscriptionTier })
              }
              className="w-full min-w-0 max-w-full sm:w-auto rounded-lg border border-hairline surface-card px-2.5 py-1 text-xs font-semibold text-ink focus:border-rose-500 focus:outline-none"
            >
              <option value="pro">Claude Pro ($20/mo)</option>
              <option value="max_5x">Claude Max 5x ($100/mo)</option>
              <option value="max_20x">Claude Max 20x ($200/mo · $11.7k ref.)</option>
            </select>
          </div>

          {typeof claudePool?.observedApiActivityUsd7d === 'number' && claudePool.observedApiActivityUsd7d > 0 && (
            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-rose-500 dark:text-rose-300">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                ${claudePool.observedApiActivityUsd7d.toFixed(2)} observed API activity (7d)
              </span>
              {claudePool.recentSessions24h !== undefined && (
                <span className="text-ink-muted">{claudePool.recentSessions24h} sess (24h)</span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
        <span>
          Zero credential reads — never reads <code className="font-mono-tabular">auth.json</code> or <code className="font-mono-tabular">.credentials.json</code>. Local allowlisted repo paths stay strictly on your machine and are stripped from Drive/QR sync.
        </span>
      </div>
    </section>
  );
}
