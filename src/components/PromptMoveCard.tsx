import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  FolderGit2,
  GitBranch,
  HelpCircle,
  Plus,
  Sparkles,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import type {
  DismissReasonId,
  EditDistanceBucket,
  NextMoveCard,
  ProjectDecisionNote,
  PromptOutcomeKind,
} from '../types/dashboard';
import { ACCENT_STYLES } from './ui/AccentStyles';

interface PromptMoveCardProps {
  card: NextMoveCard;
  rank: number;
  polishedBy?: string;
  decisionNotes?: Record<string, ProjectDecisionNote>;
  onUpdateDecisionNote?: (projectId: string, decisionId: string, patch: { resolved?: boolean; note?: string }) => void;
  onOutcome: (
    card: NextMoveCard,
    rank: number,
    event: PromptOutcomeKind,
    extra?: { reason?: DismissReasonId; editBucket?: EditDistanceBucket }
  ) => void;
  onNotify: (msg: string) => void;
}

const DISMISS_REASONS: Array<{ id: DismissReasonId; label: string }> = [
  { id: 'already_done', label: 'Already done' },
  { id: 'too_generic', label: 'Too generic' },
  { id: 'wrong_agent', label: 'Wrong agent' },
  { id: 'bad_timing', label: 'Bad timing' },
  { id: 'not_relevant', label: 'Not relevant' },
];

function computeEditBucket(original: string, edited: string): EditDistanceBucket {
  if (original.trim() === edited.trim()) return 'untouched';
  const diffRatio = Math.abs(edited.length - original.length) / Math.max(1, original.length);
  return diffRatio > 0.25 ? 'heavy_rewrite' : 'light_tweak';
}

export function PromptMoveCard({
  card,
  rank,
  polishedBy,
  decisionNotes,
  onUpdateDecisionNote,
  onOutcome,
  onNotify,
}: PromptMoveCardProps) {
  const [expandedBrief, setExpandedBrief] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState(card.promptText);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);
  const [dismissOpen, setDismissOpen] = useState(false);

  useEffect(() => {
    setDraftPrompt(card.promptText);
  }, [card.promptText]);

  const tone = ACCENT_STYLES[card.targetPoolAccent];
  const brief = card.handoffBrief;
  const openDecisionsCount = brief.openDecisions.filter((d) => {
    const key = `${card.projectId}:${d.id}`;
    return !decisionNotes?.[key]?.resolved;
  }).length;

  const handleInjectDecisionsIntoPrompt = () => {
    const decisionLines = brief.openDecisions.map((d) => {
      const saved = decisionNotes?.[`${card.projectId}:${d.id}`];
      const status = saved?.resolved
        ? `DECIDED${saved.note ? `: ${saved.note}` : ''}`
        : saved?.note
          ? `GUIDANCE: ${saved.note}`
          : 'OPEN (please recommend the cleanest option before editing)';
      return `- ${d.question} -> ${status}`;
    });
    const addendum = `\n\n### Where We Left Off & Decisions\n${brief.whereLeftOff}\n${decisionLines.join('\n')}`;
    if (!draftPrompt.includes('### Where We Left Off & Decisions')) {
      setDraftPrompt((prev) => `${prev.trim()}${addendum}`);
    }
    setEditing(true);
    onNotify(`Injected handoff brief & ${brief.openDecisions.length} decision point${brief.openDecisions.length === 1 ? '' : 's'} into prompt.`);
  };

  const handleCopyPrompt = () => {
    const textToCopy = draftPrompt.trim() || card.promptText;
    navigator.clipboard?.writeText(textToCopy);
    setCopiedPrompt(true);
    const editBucket = computeEditBucket(card.promptText, textToCopy);
    onOutcome(card, rank, 'copied', { editBucket });
    onNotify(`Copied prompt for ${card.projectName} (${card.targetAgentLabel}).`);
    window.setTimeout(() => setCopiedPrompt(false), 1800);
  };

  const handleCopyLaunch = () => {
    if (!card.safeLaunchCommand) return;
    navigator.clipboard?.writeText(card.safeLaunchCommand);
    setCopiedCli(true);
    onOutcome(card, rank, 'launched', {
      editBucket: computeEditBucket(card.promptText, draftPrompt),
    });
    onNotify(`Copied safe CLI launch command: ${card.safeLaunchCommand}`);
    window.setTimeout(() => setCopiedCli(false), 1800);
  };

  const handleOpenTool = () => {
    onOutcome(card, rank, 'launched', {
      editBucket: computeEditBucket(card.promptText, draftPrompt),
    });
  };

  const handleMarkDone = () => {
    onOutcome(card, rank, 'completed', {
      editBucket: computeEditBucket(card.promptText, draftPrompt),
    });
    onNotify(`Marked "${card.title}" completed — Meta Coach recorded the win.`);
  };

  const handleSnooze = () => {
    onOutcome(card, rank, 'snoozed');
    onNotify(`Snoozed "${card.projectName}" move for 3 days.`);
  };

  const handleDismiss = (reason: DismissReasonId) => {
    setDismissOpen(false);
    onOutcome(card, rank, 'dismissed', { reason });
    onNotify(`Dismissed (${reason.replace('_', ' ')}) — Meta Coach logged your feedback.`);
  };

  return (
    <article
      className={`surface-card rounded-2xl p-4 sm:p-5 space-y-3.5 border transition ${tone.borderGlow}`}
      aria-label={`Next move card: ${card.title}`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-md surface-elevated border border-hairline px-2 py-0.5 font-bold text-ink">
              <FolderGit2 className="h-3 w-3 text-blue-500" />
              {card.projectName}
            </span>
            <span className="rounded-md surface-subtle px-2 py-0.5 font-semibold text-ink-secondary">
              {card.archetypeLabel}
            </span>
            <span className="inline-flex items-center gap-1 font-mono-tabular text-ink-muted">
              <Clock className="h-3 w-3" />~{card.estMinutes}m
            </span>
            {card.timeSensitive && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                <Zap className="h-2.5 w-2.5" />
                Time-Sensitive
              </span>
            )}
            {card.exploration && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/12 border border-violet-500/30 px-2 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300">
                <Sparkles className="h-2.5 w-2.5" />
                Fresh Angle
              </span>
            )}
            {polishedBy && (
              <span
                title={`Polished by ${polishedBy}`}
                className="inline-flex items-center gap-1 rounded-full bg-blue-500/12 border border-blue-500/30 px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-300"
              >
                <Sparkles className="h-2.5 w-2.5" />
                AI Polished
              </span>
            )}
          </div>

          <h3 className="text-sm sm:text-base font-extrabold text-ink leading-snug">
            {card.title}
          </h3>
        </div>

        {/* Assigned Agent & Live Pool Pill */}
        <div className="flex flex-col items-start sm:items-end gap-1 min-w-0 sm:shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold ${tone.badge}`}
          >
            {card.targetAgentLabel}
          </span>
          <span className="font-mono-tabular text-[10px] text-ink-muted">
            {card.poolStatusBadge}
            {card.resetHint ? ` · ${card.resetHint}` : ''}
          </span>
        </div>
      </div>

      {/* Evidence + Opportunity Strip + Expand Brief Toggle */}
      <div className="rounded-xl surface-elevated border border-hairline px-3 py-2.5 space-y-2 text-xs">
        <div className="space-y-1">
          <div className="text-ink">
            <span className="font-bold text-ink-muted uppercase tracking-wider text-[10px] mr-1.5">
              Evidence
            </span>
            <span>{card.evidenceSummary}</span>
          </div>
          <div className="text-ink-secondary text-[11px]">
            <span className="font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider text-[10px] mr-1.5">
              Why Now
            </span>
            <span>{card.opportunityWhyNow}</span>
          </div>
        </div>

        <div className="pt-1.5 border-t border-hairline/70 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpandedBrief((v) => !v)}
            aria-expanded={expandedBrief}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            <Compass className="h-3.5 w-3.5 shrink-0" />
            {expandedBrief ? 'Hide Project Brief & Decisions' : 'Expand Where Left Off & Decisions'}
            <span className="rounded-full bg-blue-500/12 border border-blue-500/25 px-1.5 py-0.2 font-mono-tabular text-[10px]">
              {openDecisionsCount} open
            </span>
            {expandedBrief ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {brief.activeBranch && (
            <span className="inline-flex items-center gap-1 font-mono-tabular text-[10px] text-ink-muted">
              <GitBranch className="h-3 w-3" />
              {brief.activeBranch}
            </span>
          )}
        </div>

        {/* Expandable Project Handoff Brief & Interactive Decision Matrix */}
        {expandedBrief && (
          <div
            className="pt-2.5 border-t border-hairline grid grid-cols-1 lg:grid-cols-2 gap-3"
            aria-label={`Project brief and decisions for ${card.projectName}`}
          >
            {/* Left: Where It Left Off + Key Points */}
            <div className="rounded-xl surface-card border border-hairline p-3 space-y-2.5">
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-blue-500">
                  Where It Left Off
                </div>
                <p className="text-xs text-ink leading-relaxed">{brief.whereLeftOff}</p>
              </div>

              {brief.recentCommits.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    Recent Checkpoints
                  </div>
                  <ul className="space-y-1 text-[11px] text-ink-secondary">
                    {brief.recentCommits.map((c, idx) => (
                      <li key={`${c.subject}-${idx}`} className="flex items-start justify-between gap-2">
                        <span className="truncate">• {c.subject}</span>
                        <span className="font-mono-tabular text-[10px] text-ink-muted shrink-0">
                          {c.ageLabel}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {brief.dirtyFilesPreview && brief.dirtyFilesPreview.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    Uncommitted WIP Files
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {brief.dirtyFilesPreview.map((f) => (
                      <code
                        key={f}
                        className="rounded bg-amber-500/10 border border-amber-500/25 px-1.5 py-0.5 font-mono-tabular text-[10px] text-amber-700 dark:text-amber-300"
                      >
                        {f}
                      </code>
                    ))}
                  </div>
                </div>
              )}

              {brief.keyPoints.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                    Key Points
                  </div>
                  <ul className="space-y-1 text-[11px] text-ink-secondary">
                    {brief.keyPoints.map((kp) => (
                      <li key={kp}>• {kp}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Right: Key Decisions to Make */}
            <div className="rounded-xl surface-card border border-hairline p-3 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-violet-500">
                    <HelpCircle className="h-3 w-3" />
                    Key Decisions to Make
                  </div>
                  <button
                    type="button"
                    onClick={handleInjectDecisionsIntoPrompt}
                    className="inline-flex items-center gap-1 rounded-lg bg-violet-500/12 border border-violet-500/30 px-2 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300 hover:bg-violet-500/20 transition cursor-pointer"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    Inject into Prompt
                  </button>
                </div>

                <div className="space-y-2">
                  {brief.openDecisions.map((dec) => {
                    const saved = decisionNotes?.[`${card.projectId}:${dec.id}`];
                    const isResolved = Boolean(saved?.resolved);
                    return (
                      <div
                        key={dec.id}
                        className={`rounded-lg border p-2 space-y-1.5 transition ${
                          isResolved
                            ? 'border-emerald-500/30 bg-emerald-500/6'
                            : 'border-hairline surface-elevated'
                        }`}
                      >
                        <label className="flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isResolved}
                            onChange={() =>
                              onUpdateDecisionNote?.(card.projectId, dec.id, {
                                resolved: !isResolved,
                              })
                            }
                            className="mt-0.5 h-3.5 w-3.5 rounded accent-emerald-500 cursor-pointer shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-[11px] font-semibold leading-snug ${
                                isResolved ? 'line-through text-ink-muted' : 'text-ink'
                              }`}
                            >
                              {dec.question}
                            </div>
                            {dec.optionsHint && (
                              <div className="text-[10px] text-ink-muted mt-0.5">
                                Options: {dec.optionsHint}
                              </div>
                            )}
                          </div>
                        </label>
                        {onUpdateDecisionNote && (
                          <input
                            type="text"
                            aria-label={`Decision note for ${dec.question}`}
                            placeholder="Jot your call (optional)..."
                            value={saved?.note ?? ''}
                            onChange={(e) =>
                              onUpdateDecisionNote(card.projectId, dec.id, {
                                note: e.target.value,
                              })
                            }
                            className="w-full rounded-md border border-hairline surface-card px-2 py-1 text-[11px] text-ink placeholder:text-ink-muted focus:border-violet-500 focus:outline-none"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Prefilled Ready-to-Run Prompt (Editable) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-bold uppercase tracking-wider text-ink-muted">
            Ready-to-Run Prompt
          </span>
          <button
            type="button"
            onClick={() => {
              if (editing && draftPrompt.trim() !== card.promptText.trim()) {
                onOutcome(card, rank, 'edited', {
                  editBucket: computeEditBucket(card.promptText, draftPrompt),
                });
              }
              setEditing((v) => !v);
            }}
            className="inline-flex items-center gap-1 font-semibold text-blue-500 hover:underline cursor-pointer"
          >
            <Edit3 className="h-3 w-3" />
            {editing ? 'Done editing' : 'Edit prompt'}
          </button>
        </div>

        {editing ? (
          <textarea
            aria-label={`Edit prompt for ${card.title}`}
            rows={6}
            value={draftPrompt}
            onChange={(e) => setDraftPrompt(e.target.value)}
            className="w-full rounded-xl border border-blue-500/50 surface-elevated px-3 py-2 font-mono-tabular text-xs text-ink focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        ) : (
          <pre className="whitespace-pre-wrap break-words rounded-xl border border-hairline bg-slate-950/5 dark:bg-slate-950/60 px-3 py-2.5 font-mono-tabular text-[11px] leading-relaxed text-ink-secondary max-h-44 overflow-y-auto">
            {draftPrompt}
          </pre>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-ink-muted">
          <span>
            <strong className="text-ink-secondary">Deliverable:</strong> {card.deliverable}
          </span>
          <span>
            <strong className="text-ink-secondary">Verify:</strong> {card.verification}
          </span>
        </div>
      </div>

      {/* Action Bar */}
      <div className="pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={handleCopyPrompt}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-500 transition cursor-pointer"
          >
            {copiedPrompt ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied Prompt
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Prompt
              </>
            )}
          </button>

          {card.safeLaunchCommand && (
            <button
              type="button"
              onClick={handleCopyLaunch}
              title={`Copies safe CLI command: ${card.safeLaunchCommand}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-strong transition cursor-pointer"
            >
              {copiedCli ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  Copied CLI
                </>
              ) : (
                <>
                  <Terminal className="h-3.5 w-3.5 text-emerald-500" />
                  Copy Launch
                </>
              )}
            </button>
          )}

          {card.launchUrl && (
            <a
              href={card.launchUrl}
              target="_blank"
              rel="noreferrer"
              onClick={handleOpenTool}
              className="inline-flex items-center gap-1 rounded-xl border border-hairline surface-elevated px-2.5 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink hover:border-strong transition"
            >
              {card.launchUrlLabel || 'Open Tool'}
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={handleMarkDone}
            className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition cursor-pointer"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Done
          </button>
          <button
            type="button"
            onClick={handleSnooze}
            className="rounded-xl border border-hairline surface-elevated px-2.5 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink transition cursor-pointer"
          >
            Snooze
          </button>
          <button
            type="button"
            onClick={() => setDismissOpen((v) => !v)}
            aria-expanded={dismissOpen}
            aria-label={`Dismiss ${card.title}`}
            className="inline-flex items-center gap-1 rounded-xl border border-hairline surface-elevated px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:text-rose-400 hover:border-rose-500/35 transition cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Dismiss
          </button>
        </div>
      </div>

      {/* 1-Click Dismiss Reason Strip (Feeds Skill #2 Meta Coach!) */}
      {dismissOpen && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-rose-600 dark:text-rose-300">
            Why dismiss? (teaches Meta Coach):
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {DISMISS_REASONS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handleDismiss(r.id)}
                className="rounded-lg border border-rose-500/30 surface-card px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-rose-500 hover:text-rose-500 transition cursor-pointer"
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
