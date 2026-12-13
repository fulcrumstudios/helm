import { useState } from 'react';
import { Check, Copy, Cpu, Radio, RefreshCw, ShieldCheck, Terminal } from 'lucide-react';
import { DEFAULT_AGY_BRIDGE_URL, isAllowedLocalBridgeUrl } from '../utils/agyUsageParser';

type McpClientTab = 'antigravity' | 'claude' | 'cursor' | 'skill';

interface McpServerCardProps {
  bridgeUrl: string;
  activeFlagCount: number;
  onSyncNow: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const CLIENT_LABELS: Record<McpClientTab, { label: string; configPath: string }> = {
  antigravity: {
    label: 'Antigravity',
    configPath: '~/.gemini/config/mcp_config.json',
  },
  claude: {
    label: 'Claude Code',
    configPath: '.mcp.json (or ~/.claude.json)',
  },
  cursor: {
    label: 'Cursor',
    configPath: '~/.cursor/mcp.json',
  },
  skill: {
    label: 'Auto-Router Skill',
    configPath: '~/.gemini/config/skills/pooldeck-router/SKILL.md',
  },
};

function buildMcpSnippet(client: McpClientTab): string {
  if (client === 'skill') {
    return `# Install the closed-loop auto-routing skill (macOS/Linux)\nmkdir -p ~/.gemini/config/skills/pooldeck-router\ncurl -fsSL https://raw.githubusercontent.com/fulcrumstudios/pooldeck/main/skills/pooldeck-router/SKILL.md \\\n  -o ~/.gemini/config/skills/pooldeck-router/SKILL.md\n\n# Windows PowerShell:\nNew-Item -ItemType Directory -Force "$HOME\\.gemini\\config\\skills\\pooldeck-router" | Out-Null\nirm https://raw.githubusercontent.com/fulcrumstudios/pooldeck/main/skills/pooldeck-router/SKILL.md -OutFile "$HOME\\.gemini\\config\\skills\\pooldeck-router\\SKILL.md"`;
  }
  const entry = {
    command: 'node',
    args: ['<path-to-repo>/scripts/pooldeck-mcp.mjs'],
  };
  return JSON.stringify({ mcpServers: { pooldeck: entry } }, null, 2);
}

export function McpServerCard({
  bridgeUrl,
  activeFlagCount,
  onSyncNow,
  onNotify,
}: McpServerCardProps) {
  const [tab, setTab] = useState<McpClientTab>('antigravity');
  const [copied, setCopied] = useState<'config' | 'cmd' | null>(null);
  const [probing, setProbing] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<'unknown' | 'online_v2' | 'offline'>('unknown');

  const snippet = buildMcpSnippet(tab);

  const copyText = (value: string, kind: 'config' | 'cmd', toastMsg: string) => {
    navigator.clipboard?.writeText(value);
    setCopied(kind);
    onNotify(toastMsg);
    window.setTimeout(() => setCopied(null), 1800);
  };

  const handleCheckBridge = async () => {
    const cleanUrl = (bridgeUrl || DEFAULT_AGY_BRIDGE_URL).trim().replace(/\/+$/, '');
    if (!isAllowedLocalBridgeUrl(cleanUrl)) {
      setBridgeStatus('offline');
      return;
    }
    setProbing(true);
    try {
      const resp = await fetch(`${cleanUrl}/health`, { method: 'GET' });
      if (resp.ok) {
        setBridgeStatus('online_v2');
        await onSyncNow();
      } else {
        setBridgeStatus('offline');
      }
    } catch {
      setBridgeStatus('offline');
    } finally {
      setProbing(false);
    }
  };

  return (
    <section className="surface-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Cpu className="h-4.5 w-4.5 text-violet-500" />
            <h2 className="text-base font-bold text-ink">
              Local MCP Server (<code className="font-mono-tabular text-sm">pooldeck-mcp</code>)
            </h2>
            <span className="rounded-full bg-violet-500/12 border border-violet-500/25 px-2 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300">
              Zero-Dep Node stdio
            </span>
          </div>
          <p className="text-xs text-ink-secondary max-w-2xl">
            Let Antigravity, Claude Code, Cursor, or Gemini CLI ask PoolDeck which AI pool is
            open <em>before</em> generating images, video, TTS, or tests — fetch project Next Moves,
            sync living workflows, and automatically route around 402/429 walls.
          </p>
        </div>

        <button
          type="button"
          disabled={probing}
          onClick={() => void handleCheckBridge()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-strong disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
          {probing
            ? 'Checking Hub...'
            : bridgeStatus === 'online_v2'
              ? 'Hub Online · Synced'
              : 'Sync Local Hub'}
        </button>
      </div>

      {/* Tools Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[11px]">
        {[
          { name: 'pooldeck_status', desc: 'Live AGY + Flow/Jules/Cloud balances' },
          { name: 'pooldeck_route_task', desc: 'Best open pool + fallback chain' },
          { name: 'pooldeck_log_usage', desc: 'Log spend or 402/429 depletion flag' },
          { name: 'pooldeck_workflow_recipe', desc: 'Auto-adapted multi-pool workflow' },
          { name: 'pooldeck_claim_reminders', desc: 'Unclaimed & expiring credits check' },
        ].map((tool) => (
          <div key={tool.name} className="rounded-xl surface-elevated px-3 py-2 space-y-0.5">
            <div className="font-mono-tabular font-bold text-ink truncate">{tool.name}</div>
            <div className="text-[10px] text-ink-muted leading-snug">{tool.desc}</div>
          </div>
        ))}
      </div>

      {/* Client Config Selector */}
      <div className="rounded-xl surface-elevated p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(['antigravity', 'claude', 'cursor', 'skill'] as McpClientTab[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  tab === id
                    ? 'bg-violet-600 text-white'
                    : 'surface-card text-ink-secondary hover:text-ink'
                }`}
              >
                {CLIENT_LABELS[id].label}
              </button>
            ))}
          </div>
          <span className="text-[10px] font-mono-tabular text-ink-muted">
            Add to {CLIENT_LABELS[tab].configPath}
          </span>
        </div>

        <div className="relative">
          <pre className="rounded-xl bg-slate-950/90 text-slate-200 p-3 text-[11px] font-mono-tabular overflow-x-auto border border-slate-800">
            {snippet}
          </pre>
          <button
            type="button"
            onClick={() =>
              copyText(snippet, 'config', `Copied ${CLIENT_LABELS[tab].label} MCP config snippet.`)
            }
            className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-800/90 px-2.5 py-1 text-[10px] font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            {copied === 'config' ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" /> {tab === 'skill' ? 'Copy Commands' : 'Copy JSON'}
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted pt-0.5">
          <div className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
            <span>
              Shares secret-free state at{' '}
              <code className="font-mono-tabular text-ink">~/.pooldeck/live-state.json</code> (API
              keys &amp; tokens always scrubbed).
            </span>
          </div>
          <div className="inline-flex items-center gap-2">
            {activeFlagCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                <Radio className="h-2.5 w-2.5" /> {activeFlagCount} active agent flag(s)
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                copyText(
                  'npm run agy-bridge',
                  'cmd',
                  'Copied `npm run agy-bridge` to run the local telemetry mirror.'
                )
              }
              className="inline-flex items-center gap-1 font-semibold text-violet-500 hover:underline cursor-pointer"
            >
              <Terminal className="h-3 w-3" />
              {copied === 'cmd' ? 'Copied command' : 'Copy bridge cmd'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
