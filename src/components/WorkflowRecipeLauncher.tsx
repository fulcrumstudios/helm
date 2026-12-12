import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  ExternalLink,
  FolderGit2,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { DashboardState } from '../types/dashboard';
import {
  resolveLiveWorkflowRecipe,
  WORKFLOW_RECIPE_TEMPLATES,
  type WorkflowRecipeId,
} from '../utils/workflowRecipes';

interface WorkflowRecipeLauncherProps {
  state: DashboardState;
  now: Date;
  onToggleStep: (recipeId: string, stepId: string) => void;
  onResetRecipe: (recipeId: string) => void;
  onQuickLogPool?: (poolId: string, delta: number, label: string) => void;
  onNotify?: (msg: string) => void;
}

export function WorkflowRecipeLauncher({
  state,
  now,
  onToggleStep,
  onResetRecipe,
  onQuickLogPool,
  onNotify,
}: WorkflowRecipeLauncherProps) {
  const [activeRecipeId, setActiveRecipeId] = useState<WorkflowRecipeId>('recipe-launch-video');
  const [selectedRepoId, setSelectedRepoId] = useState<string>(() => {
    const first = state.githubContext.repos.find((r) => r.includedInContext) ?? state.githubContext.repos[0];
    return first ? String(first.id) : 'custom';
  });
  const [customProject, setCustomProject] = useState('');
  const [expandedPromptId, setExpandedPromptId] = useState<string | null>(null);
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);

  const selectedRepo = useMemo(() => {
    if (selectedRepoId === 'custom') return null;
    return state.githubContext.repos.find((r) => String(r.id) === selectedRepoId) ?? null;
  }, [selectedRepoId, state.githubContext.repos]);

  const resolved = useMemo(
    () =>
      resolveLiveWorkflowRecipe(activeRecipeId, state, {
        targetRepo: selectedRepo,
        customProjectName: customProject,
        now,
      }),
    [activeRecipeId, state, selectedRepo, customProject, now]
  );

  const progressMap = state.recipeProgress?.[resolved.id] ?? {};
  const completedCount = resolved.steps.filter((s) => Boolean(progressMap[s.id])).length;

  const handleCopyPrompt = (stepId: string, prompt: string, phase: string) => {
    navigator.clipboard?.writeText(prompt);
    setCopiedStepId(stepId);
    onNotify?.(`Copied tailored prompt for "${phase}".`);
    window.setTimeout(() => setCopiedStepId(null), 1800);
  };

  return (
    <section className="surface-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Sparkles className="h-4 w-4 text-blue-500" />
            <h2 className="text-base font-bold text-ink">
              Live Multi-Pool Workflow Launchers (Recipe Mode)
            </h2>
            {resolved.reroutedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                <ArrowRightLeft className="h-3 w-3" />
                {resolved.reroutedCount} step{resolved.reroutedCount === 1 ? '' : 's'} auto-rerouted
              </span>
            )}
          </div>
          <p className="text-xs text-ink-secondary mt-0.5">
            Interactive multi-pool recipes that auto-swap around hot or depleted pools and pre-fill
            copy-ready prompts tailored to your repo.
          </p>
        </div>

        {/* Target Project Selector */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-2.5 py-1.5">
            <FolderGit2 className="h-3.5 w-3.5 text-violet-500 shrink-0" />
            <label htmlFor="recipe-target-project" className="sr-only">
              Target project
            </label>
            <select
              id="recipe-target-project"
              value={selectedRepoId}
              onChange={(e) => setSelectedRepoId(e.target.value)}
              className="bg-transparent text-xs font-semibold text-ink focus:outline-none cursor-pointer"
            >
              {state.githubContext.repos.map((r) => (
                <option key={r.id} value={String(r.id)} className="bg-slate-900 text-white">
                  {r.name}
                </option>
              ))}
              <option value="custom" className="bg-slate-900 text-white">
                Custom project name...
              </option>
            </select>
          </div>
          {selectedRepoId === 'custom' && (
            <input
              type="text"
              placeholder="Project name (e.g. PoolDeck)"
              value={customProject}
              onChange={(e) => setCustomProject(e.target.value)}
              className="w-44 rounded-xl border border-hairline surface-elevated px-2.5 py-1.5 text-xs text-ink focus:border-blue-500 focus:outline-none"
            />
          )}
        </div>
      </div>

      {/* Recipe Selector Pills */}
      <div className="flex flex-wrap gap-1.5">
        {WORKFLOW_RECIPE_TEMPLATES.map((recipe) => {
          const isActive = recipe.id === activeRecipeId;
          return (
            <button
              key={recipe.id}
              type="button"
              onClick={() => setActiveRecipeId(recipe.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                isActive
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'surface-elevated border border-hairline text-ink-secondary hover:text-ink'
              }`}
            >
              {recipe.shortTitle}
            </button>
          );
        })}
      </div>

      {/* Active Recipe Container */}
      <div className="rounded-2xl surface-elevated p-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-ink">{resolved.title}</div>
            <p className="text-xs text-ink-secondary mt-0.5">{resolved.tagline}</p>
            <p className="text-[11px] text-ink-muted mt-0.5">
              <strong>Ideal for:</strong> {resolved.idealFor}
            </p>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <span className="font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400">
              {completedCount} / {resolved.steps.length} steps done
            </span>
            {completedCount > 0 && (
              <button
                type="button"
                onClick={() => onResetRecipe(resolved.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-hairline surface-card px-2 py-1 text-[10px] font-semibold text-ink-secondary hover:text-ink cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            )}
          </div>
        </div>

        {/* Step Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {resolved.steps.map((step) => {
            const done = Boolean(progressMap[step.id]);
            const promptOpen = expandedPromptId === step.id;
            const readinessTone =
              step.pressure === 'hot'
                ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                : step.pressure === 'cold'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : step.pressure === 'inactive'
                    ? 'surface-subtle text-ink-muted border-hairline'
                    : 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30';

            return (
              <div
                key={step.id}
                className={`rounded-xl surface-card p-3.5 flex flex-col justify-between gap-2.5 border transition ${
                  done ? 'border-emerald-500/35 opacity-80' : 'border-hairline'
                }`}
              >
                <div className="space-y-2">
                  {/* Top Row: Checkoff + Readiness Badge */}
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleStep(resolved.id, step.id)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-ink hover:text-blue-500 cursor-pointer"
                      aria-label={`Mark step ${step.stepNumber} (${step.phase}) ${done ? 'incomplete' : 'complete'}`}
                    >
                      {done ? (
                        <CheckCircle2 className="h-4.5 w-4.5 text-emerald-500 shrink-0" />
                      ) : (
                        <Circle className="h-4.5 w-4.5 text-ink-muted shrink-0" />
                      )}
                      <span>Step {step.stepNumber}</span>
                    </button>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono-tabular text-[10px] font-bold ${readinessTone}`}
                    >
                      {step.pressure === 'inactive' ? 'Tier locked' : `${step.remainingPct}% open`}
                    </span>
                  </div>

                  {/* Auto-Rerouted Banner */}
                  {step.reroutedFrom && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 leading-snug">
                      <span className="inline-flex items-center gap-1 font-bold">
                        <ArrowRightLeft className="h-2.5 w-2.5 shrink-0" />
                        Auto-Rerouted
                      </span>{' '}
                      off {step.reroutedFrom.poolName} ({step.reroutedFrom.reason})
                    </div>
                  )}

                  <div className={`text-xs font-bold text-ink ${done ? 'line-through' : ''}`}>
                    {step.phase}
                  </div>
                  <div className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    {step.poolName}
                  </div>
                  <div className="text-[10px] font-mono-tabular text-ink-muted">
                    {step.toolLabel}
                  </div>
                  <p className="text-[11px] text-ink-secondary leading-relaxed">{step.whyHere}</p>

                  {/* Expandable Pre-Filled Prompt */}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setExpandedPromptId(promptOpen ? null : step.id)}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {promptOpen ? (
                        <>
                          <ChevronUp className="h-3 w-3" /> Hide tailored prompt
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3 w-3" /> Preview tailored prompt
                        </>
                      )}
                    </button>
                    {promptOpen && (
                      <div className="mt-1.5 rounded-lg surface-elevated border border-hairline p-2 text-[10.5px] text-ink-secondary leading-relaxed">
                        {step.promptText}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Footer */}
                <div className="pt-2.5 border-t border-hairline space-y-2">
                  <div className="font-mono-tabular text-[10px] text-ink-muted truncate">
                    {step.liveStatusText}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyPrompt(step.id, step.promptText, step.phase)}
                      className="inline-flex items-center gap-1 rounded-lg border border-hairline surface-elevated px-2 py-1 text-[10px] font-semibold text-ink hover:border-strong cursor-pointer"
                    >
                      {copiedStepId === step.id ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy Prompt
                        </>
                      )}
                    </button>
                    <a
                      href={step.openUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600/12 border border-blue-500/25 px-2 py-1 text-[10px] font-bold text-blue-600 dark:text-blue-300 hover:bg-blue-600/20"
                    >
                      Open <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                    {onQuickLogPool && step.quickLogDelta && step.quickLogLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          onQuickLogPool(step.poolId, step.quickLogDelta!, step.quickLogLabel!);
                          if (!done) onToggleStep(resolved.id, step.id);
                        }}
                        title={`Log "${step.quickLogLabel}" and mark step done`}
                        className="ml-auto inline-flex items-center gap-0.5 rounded-lg border border-hairline surface-elevated px-1.5 py-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 hover:border-emerald-500/40 cursor-pointer"
                      >
                        <Plus className="h-2.5 w-2.5" /> Log
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
