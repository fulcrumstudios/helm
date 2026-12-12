import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  Flame,
  GitBranch,
  Layers,
  MessageSquare,
  RefreshCw,
  Scale,
  Send,
  Snowflake,
  Sparkles,
  Trash2,
  TrendingDown,
  X,
  Zap,
} from 'lucide-react';
import { GOOGLE_CLAIM_CREDITS_URL } from '../data/plans';
import type {
  AdvisorEngine,
  AdvisorModelId,
  AgyAdvisorModelId,
  AttachedProjectLink,
  DashboardState,
  OptimizerPresetId,
  StructuredOptimizationReport,
} from '../types/dashboard';
import { buildAdvisorSystemContext } from '../utils/geminiAdvisor';
import { analyzePoolBalance } from '../utils/loadBalancer';
import {
  OPTIMIZER_PRESETS,
  buildPresetCopyPrompt,
  buildSampleOptimizationReport,
  runStructuredAntigravityAnalysis,
  runStructuredGeminiAnalysis,
} from '../utils/optimizerPresets';
import { formatRelativeTime } from '../utils/resetTimers';
import { analyzeBurnRatePace } from '../utils/usageHistory';
import { ACCENT_STYLES } from './ui/AccentStyles';
import { WorkflowRecipeLauncher } from './WorkflowRecipeLauncher';
import { WorkloadSimulatorCard } from './WorkloadSimulatorCard';

interface SubscriptionOptimizerPanelProps {
  state: DashboardState;
  engine: AdvisorEngine;
  apiKey: string;
  model: AdvisorModelId;
  agyModel: AgyAdvisorModelId;
  bridgeUrl?: string;
  attachedLinks: AttachedProjectLink[];
  now: Date;
  onSaveReport: (report: StructuredOptimizationReport) => void;
  onToggleReportAction: (reportId: string, actionId: string) => void;
  onDeleteReport: (reportId: string) => void;
  onToggleRecipeStep: (recipeId: string, stepId: string) => void;
  onResetRecipeProgress: (recipeId: string) => void;
  onQuickLogPool: (poolId: string, delta: number, label: string) => void;
  onAskInChat: (prompt: string) => void;
  onNotify: (msg: string) => void;
}

export function SubscriptionOptimizerPanel({
  state,
  engine,
  apiKey,
  model,
  agyModel,
  bridgeUrl,
  attachedLinks,
  now,
  onSaveReport,
  onToggleReportAction,
  onDeleteReport,
  onToggleRecipeStep,
  onResetRecipeProgress,
  onQuickLogPool,
  onAskInChat,
  onNotify,
}: SubscriptionOptimizerPanelProps) {
  const [selectedPreset, setSelectedPreset] = useState<OptimizerPresetId>('load_balance');
  const [customGoal, setCustomGoal] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedHeatmapPoolId, setSelectedHeatmapPoolId] = useState<string | null>(null);
  const [poolQuestionDraft, setPoolQuestionDraft] = useState('');
  const [showAllOffloads, setShowAllOffloads] = useState(false);

  const analysis = useMemo(() => analyzePoolBalance(state, now), [state, now]);
  const burnRate = useMemo(() => analyzeBurnRatePace(state, now), [state, now]);

  const savedReports = state.savedOptimizationReports ?? [];
  const activeReport =
    savedReports.find((r) => r.id === selectedReportId) ?? savedReports[0] ?? null;

  const statusByPoolId = useMemo(
    () => new Map(analysis.allPoolStatuses.map((s) => [s.poolId, s])),
    [analysis.allPoolStatuses]
  );

  const selectedHeatmapPool = selectedHeatmapPoolId
    ? statusByPoolId.get(selectedHeatmapPoolId) ?? null
    : null;
  const selectedRepos = (state.githubContext?.repos ?? []).filter((r) => r.includedInContext);
  const repoContextPhrase =
    selectedRepos.length > 0
      ? `my GitHub projects (${selectedRepos
          .slice(0, 4)
          .map((r) => r.name)
          .join(', ')})`
      : 'one of my projects';

  const buildPoolQuestionChips = (poolStatus: NonNullable<typeof selectedHeatmapPool>) => {
    const poolDef = state.pools[poolStatus.poolId];
    const toolsHint = (poolDef?.includedModels ?? []).slice(0, 3).join(', ');
    return [
      {
        id: 'pq-projects',
        label: `What could I use ${poolStatus.shortName} for on one of my projects?`,
        prompt: `I have ${poolStatus.poolName} sitting at ${poolStatus.summaryText} (${poolStatus.pressure.toUpperCase()} pool${toolsHint ? ` · includes ${toolsHint}` : ''}). What could I use ${poolStatus.poolName} for on ${repoContextPhrase} right now? Give me 3 concrete, immediately actionable ideas.`,
      },
      {
        id: 'pq-quick',
        label: `3 quick 15-min wins with ${poolStatus.shortName}`,
        prompt: `Give me 3 high-impact 15-minute tasks I can run right now using ${poolStatus.poolName} (${poolStatus.summaryText}) for ${repoContextPhrase} so this capacity doesn't go unused.`,
      },
      {
        id: 'pq-offload',
        label: `Shift work off hot pools into ${poolStatus.shortName}`,
        prompt: `How can I route parts of my current workflow off my busier pools and into ${poolStatus.poolName} (${poolStatus.summaryText}) for ${repoContextPhrase} to avoid hitting 5-hour caps?`,
      },
    ];
  };

  const handleCopyPoolQuestion = (prompt: string) => {
    const full = `${buildAdvisorSystemContext(state, now, attachedLinks)}\n\n---\n\n### My Question\n${prompt}`;
    navigator.clipboard?.writeText(full);
    onNotify('Copied pool + GitHub project prompt — paste into gemini.google.com!');
  };

  const handleRunGeminiPreset = async () => {
    setError(null);
    if (engine === 'gemini_api' && !apiKey.trim()) {
      setError(
        'Paste your AI Studio Gemini API key above — or switch the Advisor Engine to Antigravity (agy CLI), or click "Preview Sample Report" below.'
      );
      return;
    }
    setRunning(true);
    try {
      const report =
        engine === 'antigravity_cli'
          ? await runStructuredAntigravityAnalysis({
              bridgeUrl,
              agyModel,
              presetId: selectedPreset,
              customGoal,
              attachedLinks,
              state,
              now,
            })
          : await runStructuredGeminiAnalysis({
              apiKey,
              model,
              presetId: selectedPreset,
              customGoal,
              attachedLinks,
              state,
              now,
            });
      onSaveReport(report);
      setSelectedReportId(report.id);
      onNotify(
        `Generated structured ${engine === 'antigravity_cli' ? 'Antigravity' : 'Gemini'} report: ${report.presetTitle}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Structured optimization failed.');
    } finally {
      setRunning(false);
    }
  };

  const handlePreviewSampleReport = () => {
    setError(null);
    const sample = buildSampleOptimizationReport(state, selectedPreset, now);
    onSaveReport(sample);
    setSelectedReportId(sample.id);
    onNotify('Generated interactive sample optimization report using your current pool balances.');
  };

  const handleCopyPresetPrompt = () => {
    const prompt = buildPresetCopyPrompt(selectedPreset, state, customGoal, now, attachedLinks);
    navigator.clipboard?.writeText(prompt);
    onNotify('Copied full load-balancing analysis prompt — paste directly into gemini.google.com!');
  };

  const scoreRingColor =
    analysis.balanceScore >= 78
      ? '#34D399'
      : analysis.balanceScore >= 52
        ? '#F59E0B'
        : '#FB7185';
  const r = 34;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - analysis.balanceScore / 100);

  return (
    <div className="space-y-5">
      {/* Section A: Subscription Balance Score & Pool Pressure Heatmap */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0">
              <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
                <circle
                  cx="40"
                  cy="40"
                  r={r}
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeWidth="6"
                />
                <circle
                  cx="40"
                  cy="40"
                  r={r}
                  fill="none"
                  stroke={scoreRingColor}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono-tabular text-lg font-extrabold text-ink leading-none">
                  {analysis.balanceScore}
                </span>
                <span className="text-[9px] font-semibold uppercase tracking-wider text-ink-muted mt-0.5">
                  balance
                </span>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-ink">
                  Subscription Load-Balance Monitor
                </h2>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    analysis.balanceScore >= 78
                      ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                      : analysis.balanceScore >= 52
                        ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                        : 'border-rose-500/40 bg-rose-500/12 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {analysis.scoreLabel}
                </span>
              </div>
              <p className="text-xs text-ink-secondary mt-1">{analysis.summarySentence}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] shrink-0">
            <span className="inline-flex items-center gap-1 text-rose-500 font-semibold">
              <Flame className="h-3.5 w-3.5" /> {analysis.hotPools.length} Hot
            </span>
            <span className="inline-flex items-center gap-1 text-blue-500 font-semibold">
              <Scale className="h-3.5 w-3.5" /> {analysis.healthyPools.length} Healthy
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
              <Snowflake className="h-3.5 w-3.5" /> {analysis.coldPools.length} Cold / Untapped
            </span>
          </div>
        </div>

        {/* Pool Pressure Heatmap Strip (Interactive — Click Any Pool to Explore Ideas!) */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
            <span>
              Click any pool — especially <strong className="text-emerald-600 dark:text-emerald-400">Cold / Untapped</strong> pools — to ask Gemini how to use it on your projects:
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {analysis.allPoolStatuses.map((p) => {
              const isSelected = selectedHeatmapPoolId === p.poolId;
              const pressureClasses =
                p.pressure === 'hot'
                  ? 'border-rose-500/40 bg-rose-500/10 hover:border-rose-500/70'
                  : p.pressure === 'healthy'
                    ? 'border-blue-500/30 bg-blue-500/8 hover:border-blue-500/60'
                    : p.pressure === 'cold'
                      ? 'border-emerald-500/35 bg-emerald-500/10 hover:border-emerald-500/75'
                      : 'border-hairline surface-elevated opacity-55';
              const pillText =
                p.pressure === 'hot'
                  ? 'text-rose-500'
                  : p.pressure === 'healthy'
                    ? 'text-blue-500'
                    : p.pressure === 'cold'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-ink-muted';

              return (
                <button
                  key={p.poolId}
                  type="button"
                  disabled={p.pressure === 'inactive'}
                  onClick={() =>
                    setSelectedHeatmapPoolId((cur) => (cur === p.poolId ? null : p.poolId))
                  }
                  aria-pressed={isSelected}
                  className={`text-left rounded-xl border p-2.5 flex flex-col justify-between gap-1 transition cursor-pointer disabled:cursor-not-allowed ${pressureClasses} ${
                    isSelected ? 'ring-2 ring-blue-500 shadow-md shadow-blue-500/15' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-ink truncate">{p.shortName}</span>
                    <span className={`text-[10px] font-bold uppercase ${pillText}`}>
                      {p.pressure === 'inactive' ? 'Off' : p.pressure}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-xs font-bold text-ink">
                    {p.pressure === 'inactive' ? '—' : `${p.remainingPct}% left`}
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px] text-ink-muted">
                    <span className="truncate" title={p.summaryText}>
                      {p.resetLabel}
                    </span>
                    {p.pressure === 'cold' && (
                      <span className="shrink-0 font-semibold text-emerald-600 dark:text-emerald-400">
                        Ask →
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive Selected Pool Idea Drawer */}
          {selectedHeatmapPool && (
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/8 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-500" />
                    <span className="text-xs font-extrabold text-ink">
                      Put {selectedHeatmapPool.poolName} to Work on Your Projects
                    </span>
                    <span className="rounded-full surface-card px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {selectedHeatmapPool.summaryText}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-secondary mt-0.5">
                    Pick a preset question below or type your own — Gemini receives your live {selectedHeatmapPool.shortName} capacity
                    {selectedRepos.length > 0
                      ? ` plus ${selectedRepos.length} synced GitHub ${selectedRepos.length === 1 ? 'repo' : 'repos'}.`
                      : ' (sync your GitHub username above for repo-specific ideas).'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedHeatmapPoolId(null)}
                  aria-label="Close pool explorer"
                  className="rounded-lg p-1 text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {buildPoolQuestionChips(selectedHeatmapPool).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => onAskInChat(chip.prompt)}
                    className="rounded-xl border border-emerald-500/30 surface-card px-3 py-1.5 text-xs font-semibold text-ink hover:border-blue-500 hover:text-blue-500 transition cursor-pointer"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const q = poolQuestionDraft.trim();
                  if (!q) return;
                  const wrapped = `Specifically regarding my ${selectedHeatmapPool.poolName} pool (${selectedHeatmapPool.summaryText}, ${selectedHeatmapPool.pressure} pool) and ${repoContextPhrase}: ${q}`;
                  setPoolQuestionDraft('');
                  onAskInChat(wrapped);
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  id="cold-pool-question"
                  name="coldPoolQuestion"
                  aria-label={`Ask Gemini about ${selectedHeatmapPool.poolName}`}
                  type="text"
                  value={poolQuestionDraft}
                  onChange={(e) => setPoolQuestionDraft(e.target.value)}
                  placeholder={`Ask e.g.: What could I use ${selectedHeatmapPool.shortName} for on my projects?`}
                  className="flex-1 rounded-xl border border-hairline surface-card px-3 py-1.5 text-xs text-ink focus:border-blue-500 focus:outline-none"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={!poolQuestionDraft.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-45 cursor-pointer"
                  >
                    <Send className="h-3 w-3" /> Ask Gemini
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyPoolQuestion(
                        poolQuestionDraft.trim() ||
                          buildPoolQuestionChips(selectedHeatmapPool)[0].prompt
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-hairline surface-card px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Burn-Rate Pace & Mini Weekly Trend Sparkline */}
        <div className="rounded-2xl surface-elevated border border-hairline p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-8 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <TrendingDown
                className={`h-3.5 w-3.5 shrink-0 ${
                  burnRate.agyWeeklyStatus === 'watch'
                    ? 'text-amber-500'
                    : burnRate.agyWeeklyStatus === 'on_track'
                      ? 'text-blue-500'
                      : 'text-emerald-500'
                }`}
              />
              <span className="font-bold text-ink">{burnRate.agyWeeklyHeadline}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  burnRate.agyWeeklyStatus === 'watch'
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                    : burnRate.agyWeeklyStatus === 'on_track'
                      ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                      : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {burnRate.agyWeeklyStatus === 'watch'
                  ? 'Watch Pace'
                  : burnRate.agyWeeklyStatus === 'on_track'
                    ? 'On Track'
                    : 'Headroom'}
              </span>
            </div>
            <p className="text-[11px] text-ink-secondary">{burnRate.agyWeeklyDetail}</p>
            <p className="text-[11px] text-ink-muted">
              <strong className="text-ink-secondary">Flow monthly pace:</strong>{' '}
              {burnRate.flowPaceHeadline}
            </p>
          </div>

          <div className="lg:col-span-4 flex flex-col items-start lg:items-end gap-1">
            {(() => {
              const pts = burnRate.sparklinePoints;
              const width = 148;
              const height = 36;
              const pad = 4;
              const buildPath = (picker: (p: (typeof pts)[number]) => number) => {
                if (pts.length === 1) {
                  const y = height - pad - (picker(pts[0]) / 100) * (height - pad * 2);
                  return `M ${pad} ${y.toFixed(1)} L ${(width - pad).toFixed(1)} ${y.toFixed(1)}`;
                }
                return pts
                  .map((pt, idx) => {
                    const x = pad + (idx / (pts.length - 1)) * (width - pad * 2);
                    const y = height - pad - (picker(pt) / 100) * (height - pad * 2);
                    return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                  })
                  .join(' ');
              };
              const geminiPath = buildPath((p) => p.agyGeminiWk);
              const partnerPath = buildPath((p) => p.agyPartnerWk);

              return (
                <>
                  <svg
                    viewBox={`0 0 ${width} ${height}`}
                    className="w-36 h-9 rounded-lg surface-card border border-hairline px-1"
                    role="img"
                    aria-label="Antigravity weekly remaining percentage trend sparkline"
                  >
                    <path
                      d={partnerPath}
                      fill="none"
                      stroke="#A78BFA"
                      strokeWidth="1.5"
                      strokeDasharray="3 2"
                    />
                    <path
                      d={geminiPath}
                      fill="none"
                      stroke="#3B82F6"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <div className="flex items-center gap-3 text-[10px] text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-1.5 w-3 rounded-full bg-blue-500 inline-block" />
                      Gemini wk
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-1.5 w-3 rounded-full bg-violet-400 inline-block" />
                      Claude/GPT
                    </span>
                    <span className="font-mono-tabular">
                      {pts.length} {pts.length === 1 ? 'pt' : 'pts'}
                    </span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>

        {/* Section B: Top Deterministic Bottleneck Offload Moves (Top 2 by default for calm scan) */}
        {analysis.offloadRecommendations.length > 0 && (
          <div className="pt-2 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Top Offload Moves ({analysis.offloadRecommendations.length})
              </div>
              {analysis.offloadRecommendations.length > 2 && (
                <button
                  type="button"
                  onClick={() => setShowAllOffloads((v) => !v)}
                  className="text-[11px] font-semibold text-blue-500 hover:underline cursor-pointer"
                >
                  {showAllOffloads
                    ? 'Show top 2'
                    : `Show all (${analysis.offloadRecommendations.length})`}
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {(showAllOffloads
                ? analysis.offloadRecommendations
                : analysis.offloadRecommendations.slice(0, 2)
              ).map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-2xl surface-elevated border border-hairline p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {rec.severity === 'critical' ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                      ) : (
                        <Zap className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      )}
                      <span className="rounded-md bg-rose-500/12 border border-rose-500/25 px-2 py-0.5 font-semibold text-rose-600 dark:text-rose-300">
                        {rec.fromPoolName}
                      </span>
                      <ArrowRight className="h-3 w-3 text-ink-muted" />
                      <span className="rounded-md bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                        {rec.toPoolName}
                      </span>
                    </div>

                    <h3 className="text-xs font-bold text-ink">{rec.title}</h3>
                    <p className="text-[11px] text-ink-secondary leading-relaxed line-clamp-2">
                      {rec.reason}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-2">
                    {rec.id === 'claim-cloud-grant' ? (
                      <a
                        href={GOOGLE_CLAIM_CREDITS_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 transition"
                      >
                        Claim Credits on Google
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      onClick={() => onAskInChat(rec.presetPrompt)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-500 hover:underline cursor-pointer"
                    >
                      <MessageSquare className="h-3 w-3" />
                      Ask Gemini how to split this →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section B2: Interactive "Before You Run" Workload Cost & Pool Simulator */}
      <WorkloadSimulatorCard state={state} now={now} onAskInChat={onAskInChat} />

      {/* Section C: One-Click Gemini Structured Analysis Presets */}
      <section className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/12 border border-blue-500/25 text-blue-500">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">
                One-Click Gemini Optimization Audits
              </h2>
              <p className="text-xs text-ink-secondary">
                Choose a preset (or enter a specific workflow goal) to generate structured <strong className="text-ink">From → To</strong> rebalance cards, a split pipeline across your pools, and a checkable weekly plan via{' '}
                {engine === 'antigravity_cli' ? (
                  <strong className="text-emerald-600 dark:text-emerald-400">your Antigravity subscription (agy CLI)</strong>
                ) : (
                  <>
                    <code className="font-mono-tabular">@google/genai</code> JSON Schema output
                  </>
                )}
                .
              </p>
            </div>
          </div>
        </div>

        {/* 5 Preset Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5">
          {OPTIMIZER_PRESETS.map((preset) => {
            const active = selectedPreset === preset.id;
            const tone = ACCENT_STYLES[preset.accent];
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSelectedPreset(preset.id)}
                className={`text-left rounded-xl p-3 border transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                  active
                    ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/40'
                    : 'border-hairline surface-elevated hover:border-strong'
                }`}
              >
                <span
                  className={`inline-flex self-start rounded-md border px-2 py-0.5 text-[10px] font-bold ${tone.badge}`}
                >
                  {preset.shortLabel}
                </span>
                <div className="text-xs font-bold text-ink leading-snug">{preset.title}</div>
                <p className="text-[11px] text-ink-muted leading-snug">{preset.tagline}</p>
              </button>
            );
          })}
        </div>

        {/* Custom Goal Input + Actions */}
        <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center">
          <input
            id="optimizer-custom-goal"
            name="optimizerCustomGoal"
            aria-label="Optional workflow goal to split across Google AI pools"
            type="text"
            value={customGoal}
            onChange={(e) => setCustomGoal(e.target.value)}
            placeholder="Optional: specific goal to split across pools (e.g., Ship v2 of my tactics game + launch trailer this weekend)..."
            className="flex-1 rounded-xl border border-hairline surface-elevated px-3.5 py-2 text-xs text-ink focus:border-blue-500 focus:outline-none"
          />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={running}
              onClick={handleRunGeminiPreset}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm disabled:opacity-50 transition cursor-pointer ${
                engine === 'antigravity_cli'
                  ? 'bg-emerald-600 shadow-emerald-600/25 hover:bg-emerald-500'
                  : 'bg-blue-600 shadow-blue-600/25 hover:bg-blue-500'
              }`}
            >
              {running ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {running
                ? 'Analyzing Pools...'
                : engine === 'antigravity_cli'
                  ? 'Run with Antigravity'
                  : 'Run Gemini Analysis'}
            </button>

            <button
              type="button"
              onClick={handleCopyPresetPrompt}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-2 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy for Gemini App
            </button>

            <button
              type="button"
              onClick={handlePreviewSampleReport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              Preview Sample Report
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-700 dark:text-amber-300">
            <span>{error}</span>
            <button
              type="button"
              onClick={handlePreviewSampleReport}
              className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              Preview Sample Report
            </button>
          </div>
        )}

        {/* Section D: Persisted Structured Gemini Report Viewer */}
        {activeReport && (
          <div className="rounded-2xl border border-blue-500/30 bg-blue-500/5 p-4 sm:p-5 space-y-4">
            {/* Report Header + Switcher */}
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-hairline">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-extrabold text-ink">
                    {activeReport.presetTitle}
                  </span>
                  <span className="rounded-full surface-card px-2 py-0.5 font-mono-tabular text-[10px] text-ink-muted">
                    {activeReport.model}
                    {activeReport.totalTokens
                      ? ` · ${activeReport.totalTokens.toLocaleString()} tokens`
                      : ''}
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    {formatRelativeTime(activeReport.generatedAt, now)}
                  </span>
                </div>
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 mt-1">
                  {activeReport.headlineDiagnosis}
                </p>
                {activeReport.balanceSummary && (
                  <p className="text-xs text-ink-secondary mt-1">{activeReport.balanceSummary}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onAskInChat(
                      `Let's go deeper on this optimization report ("${activeReport.headlineDiagnosis}"). Help me implement step 1 of the split workflow right now.`
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-600/15 border border-blue-500/30 px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:text-blue-300 hover:bg-blue-600/25 cursor-pointer"
                >
                  <MessageSquare className="h-3 w-3" /> Discuss in Chat
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteReport(activeReport.id)}
                  aria-label="Delete optimization report"
                  className="rounded-lg p-1.5 text-ink-muted hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {savedReports.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-ink-muted mr-1">Saved reports:</span>
                {savedReports.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedReportId(r.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      r.id === activeReport.id
                        ? 'bg-blue-600 text-white'
                        : 'surface-card text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {r.presetTitle}
                  </button>
                ))}
              </div>
            )}

            {/* From -> To Rebalance Move Cards */}
            {activeReport.rebalanceMoves.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Recommended Pool Shifts (From → To)
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
                  {activeReport.rebalanceMoves.map((move, idx) => (
                    <div
                      key={`${activeReport.id}-move-${idx}`}
                      className="rounded-xl surface-card p-3.5 flex flex-col justify-between gap-2"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold">
                          <span className="rounded bg-rose-500/12 px-1.5 py-0.5 text-rose-600 dark:text-rose-300">
                            {move.fromPool}
                          </span>
                          <ArrowRight className="h-3 w-3 text-ink-muted" />
                          <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300">
                            {move.toPool}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-ink">{move.taskToShift}</div>
                        {move.repoTarget && (
                          <div className="inline-flex items-center gap-1 rounded-md surface-elevated px-2 py-0.5 font-mono-tabular text-[10px] text-violet-600 dark:text-violet-300">
                            <GitBranch className="h-2.5 w-2.5" /> {move.repoTarget}
                          </div>
                        )}
                        <p className="text-[11px] text-ink-secondary leading-relaxed">
                          {move.whyItUnblocks}
                        </p>
                      </div>
                      <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Impact: {move.estimatedSavingsOrImpact}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Multi-Pool Split Workflow Timeline */}
            {activeReport.splitWorkflow.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Balanced Multi-Pool Workflow Pipeline
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
                  {activeReport.splitWorkflow.map((phase) => (
                    <div
                      key={`${activeReport.id}-step-${phase.stepNumber}`}
                      className="rounded-xl surface-card p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white font-mono-tabular">
                          {phase.stepNumber}
                        </span>
                        <span className="rounded-md bg-blue-500/12 px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400 truncate">
                          {phase.assignedPool}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-ink">{phase.phaseName}</div>
                      <div className="text-[10px] font-mono-tabular text-ink-muted">
                        {phase.toolOrModel}
                      </div>
                      <p className="text-[11px] text-ink-secondary leading-relaxed">
                        {phase.concreteAction}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Checkable Weekly Action Plan */}
            {activeReport.weeklyActionPlan.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold uppercase tracking-wider text-ink-muted">
                    Weekly Action Plan (Saved Locally)
                  </span>
                  <span className="font-mono-tabular font-semibold text-emerald-500">
                    {activeReport.weeklyActionPlan.filter((a) => a.completed).length} /{' '}
                    {activeReport.weeklyActionPlan.length} done
                  </span>
                </div>
                <div className="space-y-1.5">
                  {activeReport.weeklyActionPlan.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onToggleReportAction(activeReport.id, item.id)}
                      className={`w-full text-left rounded-xl surface-card px-3 py-2 flex items-center justify-between gap-3 text-xs transition hover:border-strong cursor-pointer ${
                        item.completed ? 'opacity-65' : ''
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {item.completed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                        ) : (
                          <Circle className="h-4 w-4 text-ink-muted shrink-0" />
                        )}
                        <span
                          className={
                            item.completed ? 'line-through text-ink-muted' : 'text-ink font-medium'
                          }
                        >
                          {item.text}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-md surface-subtle px-2 py-0.5 text-[10px] font-semibold text-ink-secondary">
                        {item.targetPool}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section E: Live Multi-Pool Workflow Launchers (Recipe Mode) */}
      <WorkflowRecipeLauncher
        state={state}
        now={now}
        onToggleStep={onToggleRecipeStep}
        onResetRecipe={onResetRecipeProgress}
        onQuickLogPool={onQuickLogPool}
        onNotify={onNotify}
      />
    </div>
  );
}
