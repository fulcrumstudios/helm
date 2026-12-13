import { useMemo, useState } from 'react';
import {
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  FolderGit2,
  GitBranch,
  RefreshCw,
  Sliders,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  CouncilSessionRecord,
  DashboardState,
  DismissReasonId,
  EditDistanceBucket,
  EmergingToolEntry,
  MetaCoachPatchProposal,
  NextMoveCard,
  PromptOutcomeEvent,
  PromptOutcomeKind,
  ToolRadarStatus,
} from '../types/dashboard';
import { shouldNudgeCouncil } from '../utils/adaptiveWorkflows';
import { buildMergedProjectSignalBundles } from '../utils/githubProjectSignals';
import { createDefaultPlaybookPolicy, runBrowserMetaCoachAnalysis } from '../utils/metaCoach';
import { generateNextMoveCards } from '../utils/nextMovesEngine';
import {
  applyPolishedOverlays,
  polishTopNextMoveCards,
  type PolishedCardOverlay,
} from '../utils/promptPolisher';
import { MetaCoachPanel } from './MetaCoachPanel';
import { PromptMoveCard } from './PromptMoveCard';
import { ACCENT_STYLES } from './ui/AccentStyles';

interface NextMovesViewProps {
  state: DashboardState;
  now: Date;
  syncingProjects: boolean;
  onSyncLocalBridge: () => void;
  onRecordOutcome: (event: PromptOutcomeEvent) => void;
  onUpdateDecisionNote: (
    projectId: string,
    decisionId: string,
    patch: { resolved?: boolean; note?: string }
  ) => void;
  onApplyMetaPatch: (proposal: MetaCoachPatchProposal) => void;
  onRollbackPolicy: (version?: number) => void;
  onRecordCouncilSession: (session: CouncilSessionRecord) => void;
  onApplyCouncilProposal: (sessionId: string, proposalId: string) => void;
  onRollbackWorkflows: () => void;
  onAddEmergingTool: (
    tool: Omit<EmergingToolEntry, 'id' | 'discoveredAt' | 'discoveredBy' | 'status'>
  ) => void;
  onUpdateToolStatus: (toolId: string, status: ToolRadarStatus) => void;
  onToggleMuteProject: (projectId: string) => void;
  onOpenIntegrations: () => void;
  onOpenAdvisor: () => void;
  onNotify: (msg: string) => void;
}

export function NextMovesView({
  state,
  now,
  syncingProjects,
  onSyncLocalBridge,
  onRecordOutcome,
  onUpdateDecisionNote,
  onApplyMetaPatch,
  onRollbackPolicy,
  onRecordCouncilSession,
  onApplyCouncilProposal,
  onRollbackWorkflows,
  onAddEmergingTool,
  onUpdateToolStatus,
  onToggleMuteProject,
  onOpenIntegrations,
  onOpenAdvisor,
  onNotify,
}: NextMovesViewProps) {
  const [showMore, setShowMore] = useState(false);
  const [metaOpen, setMetaOpen] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [polishedOverlays, setPolishedOverlays] = useState<Record<string, PolishedCardOverlay>>({});

  const policy = useMemo(
    () => ({ ...createDefaultPlaybookPolicy(now.toISOString()), ...(state.playbookPolicy || {}) }),
    [state.playbookPolicy, now]
  );

  const allProjects = useMemo(() => buildMergedProjectSignalBundles(state, now), [state, now]);
  const mutedSet = useMemo(() => new Set(policy.mutedProjectIds || []), [policy.mutedProjectIds]);

  const movesResult = useMemo(() => generateNextMoveCards(state, now), [state, now]);
  const displayedTopCards = useMemo(
    () => applyPolishedOverlays(movesResult.topCards, polishedOverlays),
    [movesResult.topCards, polishedOverlays]
  );
  const hasPolishedOverlays = Object.keys(polishedOverlays).length > 0;
  const metaReport = useMemo(
    () => runBrowserMetaCoachAnalysis(state.promptOutcomes, policy, now),
    [state.promptOutcomes, policy, now]
  );
  const councilNudge = useMemo(() => shouldNudgeCouncil(state, now), [state, now]);

  const handlePolishTop3 = async () => {
    if (polishing || movesResult.topCards.length === 0) return;
    setPolishing(true);
    try {
      const res = await polishTopNextMoveCards(movesResult.topCards, state);
      setPolishedOverlays(res.overlays);
      onNotify(
        `AI-polished top ${res.polishedCount} prompt card${res.polishedCount === 1 ? '' : 's'} via ${
          res.engineUsed === 'agy_bridge' ? `Antigravity (${res.modelUsed})` : `Gemini API (${res.modelUsed})`
        }.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to polish prompts right now.');
    } finally {
      setPolishing(false);
    }
  };

  const handleCardOutcome = (
    card: NextMoveCard,
    rank: number,
    event: PromptOutcomeKind,
    extra?: { reason?: DismissReasonId; editBucket?: EditDistanceBucket }
  ) => {
    const evt: PromptOutcomeEvent = {
      v: 1,
      eventId: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      cardId: card.id,
      fingerprint: card.fingerprint,
      projectId: card.projectId,
      projectName: card.projectName,
      at: new Date().toISOString(),
      event,
      ...(extra?.reason ? { reason: extra.reason } : {}),
      ...(extra?.editBucket ? { editBucket: extra.editBucket } : {}),
      archetype: card.archetype,
      targetAgent: card.targetAgent,
      targetPoolId: card.targetPoolId,
      policyVersion: card.policyVersion,
      rank,
      exploration: card.exploration,
    };
    onRecordOutcome(evt);
  };

  return (
    <div className="space-y-5" aria-label="PoolDeck Predictive Next Moves">
      {/* Header & Live Surplus Pool Strip */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/12 border border-blue-500/25 text-blue-500">
              <Wand2 className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-ink">
                  Next Moves · Predictive Prompt Agent
                </h2>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  {movesResult.projectCount} project{movesResult.projectCount === 1 ? '' : 's'} · Policy v{policy.version}
                </span>
              </div>
              <p className="text-xs text-ink-secondary mt-0.5">
                Grounded prompts generated from your real project signals and routed to whichever Google AI, Codex, or Claude pool has the most surplus right now.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0 sm:shrink-0">
            <button
              type="button"
              onClick={onSyncLocalBridge}
              disabled={syncingProjects}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-500 disabled:opacity-50 transition cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingProjects ? 'animate-spin' : ''}`} />
              {syncingProjects ? 'Scanning...' : 'Scan Local Repos & Pools'}
            </button>
            {movesResult.topCards.length > 0 && (
              hasPolishedOverlays ? (
                <button
                  type="button"
                  onClick={() => {
                    setPolishedOverlays({});
                    onNotify('Restored deterministic Next Moves prompts.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/35 bg-blue-500/10 px-3 py-1.5 text-xs font-bold text-blue-600 dark:text-blue-300 hover:bg-blue-500/20 transition cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Reset Polish
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handlePolishTop3()}
                  disabled={polishing}
                  title="Optionally sharpen the Top 3 prompts using local Antigravity Bridge (zero API cost) or your configured Gemini API key"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-bold text-ink hover:border-blue-500/45 disabled:opacity-50 transition cursor-pointer"
                >
                  <Sparkles className={`h-3.5 w-3.5 text-blue-500 ${polishing ? 'animate-pulse' : ''}`} />
                  {polishing ? 'Polishing...' : 'Polish Top 3'}
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => setMetaOpen((v) => !v)}
              aria-expanded={metaOpen}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                metaOpen
                  ? 'border-violet-500 bg-violet-600 text-white'
                  : 'border-violet-500/35 bg-violet-500/10 text-violet-600 dark:text-violet-300 hover:bg-violet-500/20'
              }`}
            >
              <BrainCircuit className="h-3.5 w-3.5" />
              Meta Coach &amp; Council
              {(metaReport.proposals.length > 0 || councilNudge.nudge) && (
                <span className="rounded-full bg-white/20 px-1.5 py-0.2 font-mono-tabular text-[10px]">
                  {metaReport.proposals.length > 0 ? metaReport.proposals.length : '•'}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Open Surplus Pools Strip */}
        {movesResult.surplusHighlights.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-bold uppercase tracking-wider text-ink-muted text-[10px]">
              Most Open Now:
            </span>
            {movesResult.surplusHighlights.map((h) => {
              const tone = ACCENT_STYLES[h.accent];
              return (
                <span
                  key={h.poolId}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-mono-tabular font-semibold ${tone.badge}`}
                >
                  <span>{h.shortName}</span>
                  <span className="opacity-85">· {h.badge}</span>
                </span>
              );
            })}
          </div>
        )}

        {/* Connected Projects Filter Pills */}
        {allProjects.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-hairline text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-ink-muted mr-1">
              <FolderGit2 className="h-3.5 w-3.5" />
              Projects:
            </span>
            {allProjects.map((p) => {
              const isMuted = mutedSet.has(p.projectId);
              return (
                <button
                  key={p.projectId}
                  type="button"
                  onClick={() => onToggleMuteProject(p.projectId)}
                  aria-pressed={!isMuted}
                  title={
                    isMuted
                      ? `Unmute ${p.name} in Next Moves`
                      : `Mute ${p.name} (${p.signals.length} signal${p.signals.length === 1 ? '' : 's'})`
                  }
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold transition cursor-pointer ${
                    isMuted
                      ? 'border-hairline surface-subtle text-ink-muted opacity-50 line-through'
                      : 'border-hairline surface-elevated text-ink hover:border-blue-500/45'
                  }`}
                >
                  <span>{p.name}</span>
                  <span className="font-mono-tabular text-[10px] text-ink-muted">
                    ({p.signals.length})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Collapsible Skill #2: Adaptive Meta Coach & High-Effort Multi-Lab Council */}
      {metaOpen && (
        <MetaCoachPanel
          state={state}
          now={now}
          report={metaReport}
          policy={policy}
          snapshots={state.playbookSnapshots ?? []}
          onApplyPatch={onApplyMetaPatch}
          onRollback={onRollbackPolicy}
          onRecordCouncilSession={onRecordCouncilSession}
          onApplyCouncilProposal={onApplyCouncilProposal}
          onRollbackWorkflows={onRollbackWorkflows}
          onAddEmergingTool={onAddEmergingTool}
          onUpdateToolStatus={onUpdateToolStatus}
          onNotify={onNotify}
        />
      )}

      {/* Top 3 Curated Next Move Prompt Cards */}
      {movesResult.topCards.length === 0 ? (
        <section className="surface-card rounded-2xl p-6 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-500/12 border border-blue-500/25 text-blue-500">
            <Sparkles className="h-5 w-5" />
          </div>
          <h3 className="text-sm font-extrabold text-ink">
            Connect Projects to Unlock Predictive Prompt Cards
          </h3>
          <p className="text-xs text-ink-secondary max-w-lg mx-auto leading-relaxed">
            Sync your GitHub username in <strong>AI Optimizer</strong> (pure browser, zero bridge needed) or run <code className="font-mono-tabular text-ink">npm run agy-bridge</code> locally to scan your allowlisted git repositories plus live Claude &amp; Codex usage pools.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenAdvisor}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 transition cursor-pointer"
            >
              <GitBranch className="h-3.5 w-3.5" />
              Sync GitHub Projects
            </button>
            <button
              type="button"
              onClick={onOpenIntegrations}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3.5 py-2 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
            >
              <Sliders className="h-3.5 w-3.5" />
              Enable Claude / Codex &amp; Local Bridge
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-4">
          {displayedTopCards.map((card, idx) => (
            <PromptMoveCard
              key={card.id}
              card={card}
              rank={idx + 1}
              polishedBy={card.polishedBy}
              decisionNotes={state.projectDecisionNotes}
              onUpdateDecisionNote={onUpdateDecisionNote}
              onOutcome={handleCardOutcome}
              onNotify={onNotify}
            />
          ))}

          {movesResult.moreCards.length > 0 && (
            <div className="space-y-4">
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowMore((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-card px-4 py-2 text-xs font-semibold text-ink-secondary hover:text-ink hover:border-strong transition cursor-pointer"
                >
                  {showMore ? (
                    <>
                      Hide extra moves <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      Show {movesResult.moreCards.length} more move{movesResult.moreCards.length === 1 ? '' : 's'}{' '}
                      <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>

              {showMore &&
                movesResult.moreCards.map((card, idx) => (
                  <PromptMoveCard
                    key={card.id}
                    card={card}
                    rank={idx + 4}
                    decisionNotes={state.projectDecisionNotes}
                    onUpdateDecisionNote={onUpdateDecisionNote}
                    onOutcome={handleCardOutcome}
                    onNotify={onNotify}
                  />
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
