import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GitBranch,
  Globe,
  Layers,
  Plus,
  Radar,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sliders,
} from 'lucide-react';
import type {
  CouncilSeatId,
  CouncilSessionRecord,
  DashboardState,
  EmergingToolEntry,
  MetaCoachPatchProposal,
  MetaCoachReport,
  MetaCoachSnapshot,
  PlaybookPolicyState,
  ToolRadarStatus,
} from '../types/dashboard';
import {
  buildCopyableCouncilPrompt,
  buildCouncilQuotaPreview,
  buildLocalSynthesisCouncilSession,
  createDefaultLivingWorkflows,
  createDefaultToolRadar,
  resolveLivingWorkflowForSubscriptions,
  shouldNudgeCouncil,
} from '../utils/adaptiveWorkflows';
import { runHighEffortCouncilViaBridge } from '../utils/multiProviderBridge';

type MetaSubTab = 'council' | 'workflows' | 'radar' | 'tuning';

interface MetaCoachPanelProps {
  state: DashboardState;
  now: Date;
  report: MetaCoachReport;
  policy: PlaybookPolicyState;
  snapshots: MetaCoachSnapshot[];
  onApplyPatch: (proposal: MetaCoachPatchProposal) => void;
  onRollback: (version?: number) => void;
  onRecordCouncilSession: (session: CouncilSessionRecord) => void;
  onApplyCouncilProposal: (sessionId: string, proposalId: string) => void;
  onRollbackWorkflows: () => void;
  onAddEmergingTool: (
    tool: Omit<EmergingToolEntry, 'id' | 'discoveredAt' | 'discoveredBy' | 'status'>
  ) => void;
  onUpdateToolStatus: (toolId: string, status: ToolRadarStatus) => void;
  onNotify: (msg: string) => void;
}

const PROVIDER_BADGE: Record<string, string> = {
  google: 'bg-blue-500/12 border-blue-500/30 text-blue-600 dark:text-blue-300',
  openai: 'bg-emerald-500/12 border-emerald-500/30 text-emerald-600 dark:text-emerald-300',
  anthropic: 'bg-rose-500/12 border-rose-500/30 text-rose-600 dark:text-rose-300',
  ecosystem: 'bg-violet-500/12 border-violet-500/30 text-violet-600 dark:text-violet-300',
};

const RADAR_STATUS_BADGE: Record<ToolRadarStatus, string> = {
  adopted: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-300',
  testing: 'bg-blue-500/15 border-blue-500/35 text-blue-600 dark:text-blue-300',
  watching: 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300',
  dismissed: 'surface-subtle border-hairline text-ink-muted',
};

export function MetaCoachPanel({
  state,
  now,
  report,
  policy,
  snapshots,
  onApplyPatch,
  onRollback,
  onRecordCouncilSession,
  onApplyCouncilProposal,
  onRollbackWorkflows,
  onAddEmergingTool,
  onUpdateToolStatus,
  onNotify,
}: MetaCoachPanelProps) {
  const [subTab, setSubTab] = useState<MetaSubTab>('council');
  const [focusTopic, setFocusTopic] = useState('');
  const [includeWebResearch, setIncludeWebResearch] = useState(true);
  const [runningCouncil, setRunningCouncil] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);

  // Add-tool form state
  const [addingTool, setAddingTool] = useState(false);
  const [newToolName, setNewToolName] = useState('');
  const [newToolProvider, setNewToolProvider] = useState<'google' | 'openai' | 'anthropic' | 'ecosystem'>('ecosystem');
  const [newToolSummary, setNewToolSummary] = useState('');
  const [newToolImpact, setNewToolImpact] = useState('');

  const seatPreviews = useMemo(() => buildCouncilQuotaPreview(state, now), [state, now]);
  const [selectedSeats, setSelectedSeats] = useState<Record<CouncilSeatId, boolean>>(() => {
    const init: Record<CouncilSeatId, boolean> = {
      gemini_neon: true,
      codex_astra: Boolean(state.externalSubscriptions?.codexEnabled),
      claude_opus: true,
    };
    return init;
  });

  const livingWorkflows = useMemo(
    () =>
      state.livingWorkflows && state.livingWorkflows.length > 0
        ? state.livingWorkflows
        : createDefaultLivingWorkflows(now.toISOString()),
    [state.livingWorkflows, now]
  );

  const toolRadar = useMemo(
    () =>
      state.toolRadar && state.toolRadar.length > 0
        ? state.toolRadar
        : createDefaultToolRadar(now.toISOString()),
    [state.toolRadar, now]
  );

  const councilSessions = state.councilSessions ?? [];
  const latestSession = councilSessions[0] ?? null;
  const councilNudge = useMemo(() => shouldNudgeCouncil(state, now), [state, now]);
  const workflowSnapshots = state.workflowSnapshots ?? [];

  const activeSeatIds = useMemo(
    () =>
      seatPreviews
        .filter((s) => s.eligible && selectedSeats[s.seatId])
        .map((s) => s.seatId),
    [seatPreviews, selectedSeats]
  );

  const handleRunCouncil = async () => {
    if (runningCouncil) return;
    setRunningCouncil(true);
    try {
      const chosenSeats: CouncilSeatId[] =
        activeSeatIds.length > 0 ? activeSeatIds : ['gemini_neon'];
      const contextSummary = buildCopyableCouncilPrompt(state, focusTopic, now);

      const bridgeSession = await runHighEffortCouncilViaBridge(
        {
          focusTopic:
            focusTopic.trim() ||
            'Audit projects, design adaptive cross-lab workflows, and scout newly released AI tools.',
          includeWebResearch,
          seats: chosenSeats,
          contextSummary,
        },
        state.agySyncConfig?.bridgeUrl
      );

      if (bridgeSession) {
        onRecordCouncilSession(bridgeSession);
        onNotify(
          `High-Effort Multi-Lab Council finished (${bridgeSession.seats.filter((s) => s.status === 'ok').length} frontier models responded).`
        );
      } else {
        const localSession = buildLocalSynthesisCouncilSession(state, focusTopic, chosenSeats, now);
        onRecordCouncilSession(localSession);
        onNotify(
          'Local bridge offline — generated instant multi-lab workflow synthesis. Start `npm run agy-bridge` for live high-effort CLI council.'
        );
      }
    } finally {
      setRunningCouncil(false);
    }
  };

  const handleCopyCouncilBrief = () => {
    const prompt = buildCopyableCouncilPrompt(state, focusTopic, now);
    navigator.clipboard?.writeText(prompt);
    setCopiedBrief(true);
    onNotify('Copied Multi-Lab Council Research Brief — paste into Gemini, Codex, or Claude.');
    window.setTimeout(() => setCopiedBrief(false), 1800);
  };

  const handleCreateTool = () => {
    if (!newToolName.trim()) return;
    onAddEmergingTool({
      name: newToolName.trim().slice(0, 70),
      provider: newToolProvider,
      category: 'model',
      summary:
        newToolSummary.trim().slice(0, 180) ||
        'Newly tracked AI tool or model added to PoolDeck Tool Radar.',
      suggestedWorkflowImpact:
        newToolImpact.trim().slice(0, 200) ||
        'Evaluate on next High-Effort Council pass to slot into active workflows.',
    });
    setNewToolName('');
    setNewToolSummary('');
    setNewToolImpact('');
    setAddingTool(false);
    onNotify(`Added "${newToolName.trim()}" to PoolDeck Emerging Tool Radar.`);
  };

  return (
    <section
      className="surface-card rounded-2xl p-4 sm:p-5 space-y-4 border border-violet-500/30"
      aria-label="PoolDeck Adaptive Meta Coach & Multi-Lab Workflow Council"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-500">
            <BrainCircuit className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-ink flex flex-wrap items-center gap-1.5">
                <span>Meta Coach · Workflow Architect &amp; Council</span>
                <code className="rounded-md bg-violet-500/10 border border-violet-500/20 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-violet-600 dark:text-violet-300">
                  pooldeck-prompt-meta
                </code>
              </h3>
              <span className="rounded-full bg-violet-500/12 border border-violet-500/30 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-violet-600 dark:text-violet-300">
                Policy v{policy.version} · {livingWorkflows.length} Workflows · {toolRadar.length} Radar
              </span>
            </div>
            <p className="text-xs text-ink-secondary mt-0.5">
              Researches emerging tools, brings in high-effort frontier models from each subscription you own, and continuously updates your living workflows.
            </p>
          </div>
        </div>
      </div>

      {/* Adaptive Milestone Nudge */}
      {councilNudge.nudge && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-semibold min-w-0">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{councilNudge.reason}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setSubTab('council');
              void handleRunCouncil();
            }}
            disabled={runningCouncil}
            className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400 transition cursor-pointer shrink-0"
          >
            Convene Now
          </button>
        </div>
      )}

      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-hairline pb-3 text-xs">
        {(
          [
            {
              id: 'council' as const,
              label: 'High-Effort Council',
              icon: Sparkles,
              count: latestSession?.proposals.filter((p) => !p.applied).length || undefined,
            },
            {
              id: 'workflows' as const,
              label: 'Living Workflows',
              icon: Layers,
              count: livingWorkflows.length,
            },
            {
              id: 'radar' as const,
              label: 'Emerging Tool Radar',
              icon: Radar,
              count: toolRadar.filter((t) => t.status === 'watching' || t.status === 'testing').length,
            },
            {
              id: 'tuning' as const,
              label: 'Outcome Tuning',
              icon: Sliders,
              count: report.proposals.length || undefined,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-bold transition cursor-pointer ${
                active
                  ? 'bg-violet-600 text-white shadow-sm shadow-violet-600/20'
                  : 'surface-elevated border border-hairline text-ink-secondary hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.count !== undefined && tab.count > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono-tabular text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'surface-card text-ink-muted'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: HIGH-EFFORT MULTI-LAB COUNCIL */}
      {subTab === 'council' && (
        <div className="space-y-4">
          {/* Seat Selection & Per-Lab Quota Preview */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {seatPreviews.map((seat) => {
              const checked = seat.eligible && Boolean(selectedSeats[seat.seatId]);
              return (
                <label
                  key={seat.seatId}
                  className={`rounded-xl border p-3 space-y-1.5 transition ${
                    !seat.eligible
                      ? 'border-hairline surface-subtle opacity-60 cursor-not-allowed'
                      : checked
                        ? 'border-violet-500/45 bg-violet-500/6 cursor-pointer'
                        : 'border-hairline surface-elevated cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <input
                        type="checkbox"
                        disabled={!seat.eligible}
                        checked={checked}
                        onChange={() =>
                          setSelectedSeats((prev) => ({
                            ...prev,
                            [seat.seatId]: !prev[seat.seatId],
                          }))
                        }
                        className="mt-0.5 h-3.5 w-3.5 rounded accent-violet-500 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-ink leading-tight">
                          {seat.modelName}
                        </div>
                        <div className="text-[10px] text-ink-muted mt-0.5">{seat.roleLabel}</div>
                      </div>
                    </div>
                    <span
                      className={`rounded-md border px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold uppercase shrink-0 ${
                        PROVIDER_BADGE[seat.provider]
                      }`}
                    >
                      {seat.provider}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono-tabular text-emerald-600 dark:text-emerald-400">
                    {seat.headroomSummary}
                  </div>
                  <div className="text-[10px] text-ink-muted leading-snug">
                    {seat.reasonIfUnavailable || seat.quotaCostNote}
                  </div>
                </label>
              );
            })}
          </div>

          {/* Focus Topic + Web Research Toggle + Run Controls */}
          <div className="rounded-xl surface-elevated border border-hairline p-3 space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="search"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                aria-label="Council research and workflow focus topic"
                placeholder="Optional focus (e.g., scout new MCP tools, streamline mobile release pipeline, unblock Tactics Arena)..."
                value={focusTopic}
                onChange={(e) => setFocusTopic(e.target.value)}
                className="flex-1 min-w-0 rounded-xl border border-hairline surface-card px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-violet-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleRunCouncil()}
                disabled={runningCouncil}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-violet-600/20 hover:bg-violet-500 disabled:opacity-50 transition cursor-pointer shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${runningCouncil ? 'animate-spin' : ''}`} />
                {runningCouncil
                  ? 'Convening Frontier Models...'
                  : `Run High-Effort Council (${activeSeatIds.length || 1})`}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5 text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeWebResearch}
                  onChange={(e) => setIncludeWebResearch(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-violet-500"
                />
                <Globe className="h-3.5 w-3.5 text-blue-500" />
                <span>Include live web research to discover brand-new tools &amp; models</span>
              </label>

              <button
                type="button"
                onClick={handleCopyCouncilBrief}
                className="inline-flex items-center gap-1 font-semibold text-blue-500 hover:underline cursor-pointer"
              >
                {copiedBrief ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copiedBrief ? 'Copied Brief' : 'Copy Council Brief'}
              </button>
            </div>
          </div>

          {/* Latest Council Session Results */}
          {latestSession ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-bold text-ink">
                  Latest Council Session ·{' '}
                  <span className="font-normal text-ink-secondary">{latestSession.consensusSummary}</span>
                </div>
                <span className="rounded-full surface-elevated border border-hairline px-2 py-0.5 font-mono-tabular text-[10px] text-ink-muted">
                  {latestSession.mode === 'live_bridge' ? 'Live High-Effort CLI' : 'Instant Local Synthesis'}
                </span>
              </div>

              {/* Per-Lab Perspectives */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {latestSession.seats.map((seat) => (
                  <div
                    key={seat.seatId}
                    className="rounded-xl surface-elevated border border-hairline p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-ink">{seat.modelName}</span>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold uppercase ${
                          PROVIDER_BADGE[seat.provider]
                        }`}
                      >
                        {seat.status}
                      </span>
                    </div>
                    <p className="text-ink-secondary leading-relaxed">{seat.headlineTake}</p>
                    {seat.blindSpotAlert && (
                      <div className="rounded-lg bg-amber-500/8 border border-amber-500/25 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{seat.blindSpotAlert}</span>
                      </div>
                    )}
                    {seat.projectDecisionAdvice && seat.projectDecisionAdvice.length > 0 && (
                      <ul className="space-y-1 text-[11px] text-ink-muted border-t border-hairline pt-1.5">
                        {seat.projectDecisionAdvice.map((adv) => (
                          <li key={adv}>• {adv}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>

              {/* Reviewable Proposals to Apply to Living Workflows / Tool Radar */}
              {latestSession.proposals.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold uppercase tracking-wider text-ink-muted">
                      Proposed Living Workflow &amp; Tool Updates
                    </span>
                    <span className="inline-flex items-center gap-1 text-ink-muted">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                      Human-approved · 1-click rollback saved automatically
                    </span>
                  </div>
                  {latestSession.proposals.map((prop) => (
                    <div
                      key={prop.id}
                      className="rounded-xl surface-elevated border border-hairline p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-violet-500/12 border border-violet-500/25 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-violet-600 dark:text-violet-300 uppercase">
                            {prop.kind.replace('_', ' ')}
                          </span>
                          <span className="font-bold text-ink">{prop.title}</span>
                        </div>
                        <p className="text-ink-secondary">{prop.rationale}</p>
                      </div>
                      <button
                        type="button"
                        disabled={prop.applied}
                        onClick={() => onApplyCouncilProposal(latestSession.id, prop.id)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition shrink-0 ${
                          prop.applied
                            ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-300 cursor-default'
                            : 'bg-violet-600 text-white hover:bg-violet-500 cursor-pointer'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {prop.applied ? 'Applied' : 'Apply Update'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl surface-elevated border border-hairline p-4 text-xs text-ink-secondary">
              Click <strong>Run High-Effort Council</strong> to convene frontier models across your enabled subscriptions (<strong>Gemini 4 Neon High</strong>, <strong>GPT-6.3-Astra</strong>, and <strong>Claude Opus 5.5</strong>). With <code className="font-mono-tabular text-ink">npm run agy-bridge</code> running locally, they analyze your projects in parallel and propose living workflow upgrades; without the bridge, PoolDeck generates an instant local synthesis plus a copyable research brief.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LIVING WORKFLOWS */}
      {subTab === 'workflows' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-ink-secondary">
              Evolving multi-lab playbooks automatically adapted to whichever subscriptions &amp; pools are open right now.
            </span>
            {workflowSnapshots.length > 0 && (
              <button
                type="button"
                onClick={onRollbackWorkflows}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Rollback Last Workflow Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {livingWorkflows.map((wf) => {
              const resolved = resolveLivingWorkflowForSubscriptions(wf, state, now);
              return (
                <div
                  key={wf.id}
                  className="rounded-2xl surface-elevated border border-hairline p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="font-extrabold text-ink text-sm">{wf.title}</h4>
                        <span className="rounded-full bg-blue-500/12 border border-blue-500/25 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-blue-600 dark:text-blue-300">
                          v{wf.version}
                        </span>
                        {wf.origin === 'council_designed' && (
                          <span className="rounded-full bg-violet-500/12 border border-violet-500/25 px-2 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300">
                            Council Evolved
                          </span>
                        )}
                      </div>
                      <p className="text-ink-secondary mt-0.5">{wf.goal}</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {resolved.steps.map((st) => (
                      <div
                        key={st.id}
                        className="rounded-xl surface-card border border-hairline p-2.5 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-bold text-ink">{st.phase}</span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold ${
                              st.rerouted
                                ? 'bg-amber-500/12 border-amber-500/30 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {st.rerouted ? `Failover -> ${st.activeAgentLabel}` : st.preferredModel}
                          </span>
                        </div>
                        <p className="text-[11px] text-ink-secondary">{st.action}</p>
                        {st.rerouteReason && (
                          <p className="text-[10px] text-amber-600 dark:text-amber-400">
                            {st.rerouteReason}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {wf.learnedNotes.length > 0 && (
                    <div className="pt-2 border-t border-hairline space-y-1">
                      <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-violet-500">
                        <GitBranch className="h-3 w-3" />
                        Learned Notes
                      </div>
                      <ul className="space-y-0.5 text-[11px] text-ink-muted">
                        {wf.learnedNotes.slice(0, 3).map((note) => (
                          <li key={note}>• {note}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: ADAPTIVE EMERGING TOOL RADAR */}
      {subTab === 'radar' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-ink-secondary">
              New AI models, CLIs, and workflows launch every day — track emerging capabilities here and promote winners straight into your living workflows.
            </p>
            <button
              type="button"
              onClick={() => setAddingTool((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500 transition cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {addingTool ? 'Cancel' : 'Add New Tool / Model'}
            </button>
          </div>

          {addingTool && (
            <div className="rounded-xl surface-elevated border border-blue-500/35 p-3 space-y-2.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  placeholder="Tool or model name (e.g., Genie 4 SDK, Claude Computer Use)"
                  value={newToolName}
                  onChange={(e) => setNewToolName(e.target.value)}
                  className="sm:col-span-2 rounded-lg border border-hairline surface-card px-2.5 py-1.5 text-xs text-ink"
                />
                <select
                  aria-label="Provider"
                  value={newToolProvider}
                  onChange={(e) =>
                    setNewToolProvider(e.target.value as 'google' | 'openai' | 'anthropic' | 'ecosystem')
                  }
                  className="rounded-lg border border-hairline surface-card px-2.5 py-1.5 text-xs font-semibold text-ink"
                >
                  <option value="google">Google AI</option>
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="ecosystem">Open Ecosystem / MCP</option>
                </select>
              </div>
              <input
                type="text"
                placeholder="What does it unlock? (1 sentence)"
                value={newToolSummary}
                onChange={(e) => setNewToolSummary(e.target.value)}
                className="w-full rounded-lg border border-hairline surface-card px-2.5 py-1.5 text-xs text-ink"
              />
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="Where could it upgrade your workflows?"
                  value={newToolImpact}
                  onChange={(e) => setNewToolImpact(e.target.value)}
                  className="flex-1 rounded-lg border border-hairline surface-card px-2.5 py-1.5 text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={handleCreateTool}
                  className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer shrink-0"
                >
                  Save to Radar
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {toolRadar.map((tool) => (
              <div
                key={tool.id}
                className="rounded-xl surface-elevated border border-hairline p-3 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-extrabold text-ink">{tool.name}</span>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold uppercase ${
                          PROVIDER_BADGE[tool.provider]
                        }`}
                      >
                        {tool.provider}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-secondary">{tool.summary}</p>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold capitalize shrink-0 ${
                      RADAR_STATUS_BADGE[tool.status]
                    }`}
                  >
                    {tool.status}
                  </span>
                </div>

                <p className="text-[11px] text-ink-muted">
                  <strong className="text-ink-secondary">Workflow Impact:</strong>{' '}
                  {tool.suggestedWorkflowImpact}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-hairline/70">
                  <div className="flex flex-wrap items-center gap-1">
                    {(['watching', 'testing', 'adopted', 'dismissed'] as ToolRadarStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdateToolStatus(tool.id, st)}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold capitalize transition cursor-pointer ${
                          tool.status === st
                            ? 'bg-violet-600 text-white'
                            : 'surface-card border border-hairline text-ink-muted hover:text-ink'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  {tool.sourceUrl && (
                    <a
                      href={tool.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-500 hover:underline"
                    >
                      Docs <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: BOUNDED OUTCOME TUNING */}
      {subTab === 'tuning' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-secondary">{report.headline}</p>
            {snapshots.length > 0 && (
              <button
                type="button"
                onClick={() => onRollback(snapshots[0].version)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Rollback to v{snapshots[0].version}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[10px] font-semibold text-ink-muted">Completed (7d)</div>
              <div className="font-mono-tabular text-lg font-extrabold text-emerald-500 mt-0.5">
                {report.completedLast7d}
              </div>
              <div className="text-[10px] text-ink-muted">North-star metric</div>
            </div>
            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[10px] font-semibold text-ink-muted">Copy → Done</div>
              <div className="font-mono-tabular text-lg font-extrabold text-blue-500 mt-0.5">
                {report.copyToDoneRatePct}%
              </div>
              <div className="text-[10px] text-ink-muted">
                {report.completedCount} done / {report.copiedCount} copied
              </div>
            </div>
            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[10px] font-semibold text-ink-muted">Surplus Pool Wins</div>
              <div className="font-mono-tabular text-lg font-extrabold text-amber-500 mt-0.5">
                {report.expiringPoolMovesCompleted}
              </div>
              <div className="text-[10px] text-ink-muted">Flow / Codex / 3P used</div>
            </div>
            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[10px] font-semibold text-ink-muted">Ledger Events</div>
              <div className="font-mono-tabular text-lg font-extrabold text-ink mt-0.5">
                {report.totalEvents}
              </div>
              <div className="text-[10px] text-ink-muted">
                {report.sessionsObserved} session{report.sessionsObserved === 1 ? '' : 's'} · {report.dismissedCount} dismissed
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold uppercase tracking-wider text-ink-muted">
                Proposed Bounded Playbook Patches (Max ±10% / Review)
              </span>
              <span className="inline-flex items-center gap-1 text-ink-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                Human-approved only · Safety rules immutable
              </span>
            </div>

            {report.proposals.length === 0 ? (
              <div className="rounded-xl surface-elevated border border-hairline px-3.5 py-3 text-xs text-ink-secondary">
                No weight adjustments proposed yet. Mark moves <strong>Done</strong> or{' '}
                <strong>Dismiss</strong> with a reason tag (
                <span className="font-semibold text-ink">Too generic</span>,{' '}
                <span className="font-semibold text-ink">Wrong agent</span>,{' '}
                <span className="font-semibold text-ink">Already done</span>) and Meta Coach will
                automatically diagnose patterns and propose bounded{' '}
                <span className="font-mono-tabular font-semibold text-ink">±10%</span> playbook updates.
              </div>
            ) : (
              <div className="space-y-2">
                {report.proposals.map((prop) => (
                  <div
                    key={prop.id}
                    className="rounded-xl surface-elevated border border-hairline p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-violet-500/12 border border-violet-500/25 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-violet-600 dark:text-violet-300">
                          {prop.key}
                        </span>
                        {typeof prop.fromValue === 'number' && typeof prop.toValue === 'number' && (
                          <span className="font-mono-tabular font-bold text-ink">
                            {prop.fromValue.toFixed(2)} → {prop.toValue.toFixed(2)}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            prop.meetsSampleGate
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {prop.meetsSampleGate ? 'High Confidence' : 'Early Signal'} ({prop.sampleSize} events)
                        </span>
                      </div>
                      <p className="text-ink-secondary">{prop.reason}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onApplyPatch(prop)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 transition cursor-pointer shrink-0"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Apply Patch
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
