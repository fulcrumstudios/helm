import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { getMonthString, isTierAtLeast } from '../data/plans';
import type { DashboardState } from '../types/dashboard';
import {
  buildGeminiSelfAuditPrompt,
  detectUnverifiedDashboardGaps,
  parseGeminiSelfAuditReply,
  type ParsedSelfAuditResult,
  type SelfAuditProposalItem,
} from '../utils/geminiSelfAudit';

interface GeminiSelfAuditModalProps {
  open: boolean;
  state: DashboardState;
  now: Date;
  onClose: () => void;
  onApplyProposals: (proposals: SelfAuditProposalItem[]) => number;
  onNotify: (msg: string) => void;
}

export function GeminiSelfAuditModal({
  open,
  state,
  now,
  onClose,
  onApplyProposals,
  onNotify,
}: GeminiSelfAuditModalProps) {
  const { gaps, skippedLiveLabels } = useMemo(
    () => detectUnverifiedDashboardGaps(state, now),
    [state, now]
  );

  const [excludedGapIds, setExcludedGapIds] = useState<Record<string, boolean>>({});
  const [includeMariner, setIncludeMariner] = useState(() =>
    isTierAtLeast(state.selectedTier, 'ai_ultra_5x')
  );
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedSelfAuditResult | null>(null);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  const selectedGapIds = useMemo(
    () => gaps.filter((g) => !excludedGapIds[g.id]).map((g) => g.id),
    [gaps, excludedGapIds]
  );

  const generatedPrompt = useMemo(
    () =>
      buildGeminiSelfAuditPrompt(
        state,
        selectedGapIds.length > 0 ? selectedGapIds : gaps.map((g) => g.id),
        { includeMarinerInstructions: includeMariner },
        now
      ),
    [state, selectedGapIds, gaps, includeMariner, now]
  );

  if (!open) return null;

  const toggleGap = (gapId: string) => {
    setExcludedGapIds((prev) => ({ ...prev, [gapId]: !prev[gapId] }));
  };

  const handleCopyAndOpen = (openWindow: boolean) => {
    navigator.clipboard?.writeText(generatedPrompt);
    setCopiedPrompt(true);
    window.setTimeout(() => setCopiedPrompt(false), 2000);
    if (openWindow) {
      window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
      onNotify('Copied gap-audit prompt and opened gemini.google.com — paste it there and copy the JSON reply back!');
    } else {
      onNotify('Copied gap-audit prompt to clipboard.');
    }
  };

  const handleParseReply = (textOverride?: string) => {
    const src = textOverride ?? replyText;
    setParseError(null);
    try {
      const result = parseGeminiSelfAuditReply(src, state);
      setParsedResult(result);
      const nextChecked: Record<string, boolean> = {};
      for (const p of result.proposals) {
        nextChecked[p.id] = true;
      }
      setCheckedIds(nextChecked);
    } catch (err) {
      setParsedResult(null);
      setParseError(err instanceof Error ? err.message : 'Unable to parse Gemini reply.');
    }
  };

  const handleLoadSampleReply = () => {
    const curMonth = getMonthString(now);
    const sample = [
      'Here is what I verified from your @Gmail receipts (unverified live pools left as null):',
      '```json',
      JSON.stringify(
        {
          schema: 'pooldeck_self_audit_v1',
          verifiedAt: now.toISOString().slice(0, 10),
          plan: {
            tierId: state.selectedTier,
            billingDayOfMonth: 15,
            monthlyPriceUsd: null,
            evidence: 'Gmail receipt "Google One membership" dated Nov 15',
          },
          cloudCreditClaims: [
            {
              grantMonth: curMonth,
              grantedUsd: state.selectedTier.startsWith('ai_ultra') ? 100 : 10,
              claimed: true,
              evidence: `Gmail confirmation "Google Cloud credit applied" (${curMonth})`,
            },
          ],
          perks: {
            'perk-yt-premium': {
              active: true,
              evidence: 'Gmail confirmation "YouTube Premium Family included with Google One"',
            },
          },
          pools: {
            'google-flow': {
              remaining: 25040,
              limit: 25050,
              evidence: 'Attached Flow studio header screenshot',
            },
          },
        },
        null,
        2
      ),
      '```',
    ].join('\n');
    setReplyText(sample);
    handleParseReply(sample);
  };

  const selectedProposals =
    parsedResult?.proposals.filter((p) => Boolean(checkedIds[p.id])) ?? [];

  const handleApplySelected = () => {
    if (selectedProposals.length === 0) return;
    const count = onApplyProposals(selectedProposals);
    onNotify(`Applied ${count} verified field${count === 1 ? '' : 's'} from Ask My Gemini.`);
    setParsedResult(null);
    setReplyText('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gemini-self-audit-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="surface-card w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-strong shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-hairline bg-[var(--bg-surface)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 border border-blue-500/25 text-blue-500">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id="gemini-self-audit-title" className="text-sm font-bold text-ink">
                Ask My Gemini to Fill Missing Data
              </h2>
              <p className="text-[11px] text-ink-muted">
                Prefills a strict anti-hallucination prompt for your personal Gemini (@Gmail receipts + optional screenshots/tabs).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask My Gemini modal"
            className="rounded-lg p-1.5 text-ink-muted hover:text-ink hover:surface-elevated cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Step 1: Detected Gaps */}
          <div className="rounded-2xl surface-elevated p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-ink">
                1. Unverified Gaps to Query ({selectedGapIds.length} selected)
              </div>
              {skippedLiveLabels.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  Skipped {skippedLiveLabels.length} live-synced
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {gaps.map((gap) => {
                const active = !excludedGapIds[gap.id];
                return (
                  <button
                    key={gap.id}
                    type="button"
                    onClick={() => toggleGap(gap.id)}
                    title={gap.detail}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-blue-600/15 border-blue-500/40 text-blue-600 dark:text-blue-300'
                        : 'surface-card border-hairline text-ink-muted line-through'
                    }`}
                  >
                    {active && <Check className="h-3 w-3 shrink-0" />}
                    {gap.label}
                  </button>
                );
              })}
            </div>

            <label
              htmlFor="audit-mariner-toggle"
              className="inline-flex items-center gap-2 text-[11px] text-ink-secondary cursor-pointer"
            >
              <input
                id="audit-mariner-toggle"
                type="checkbox"
                checked={includeMariner}
                onChange={(e) => setIncludeMariner(e.target.checked)}
                className="accent-blue-600"
              />
              Include Chrome / Project Mariner open-tab inspection instructions (AI Ultra)
            </label>
          </div>

          {/* Step 2: Copy & Launch Gemini */}
          <div className="rounded-2xl surface-elevated p-4 space-y-3">
            <div className="font-bold text-ink">2. Run in Your Personal Gemini</div>
            <p className="text-[11px] text-ink-secondary leading-relaxed">
              Your personal Gemini can search your <strong>@Gmail</strong> receipts for renewal dates,
              monthly Cloud credit claims, and perk emails — and refuses to guess any number it cannot
              verify (<code className="font-mono-tabular text-ink">null</code> fallback).
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={selectedGapIds.length === 0}
                onClick={() => handleCopyAndOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-blue-600/25 hover:bg-blue-500 disabled:opacity-45 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Copy Prompt &amp; Open Gemini
                <ExternalLink className="h-3 w-3" />
              </button>

              <button
                type="button"
                disabled={selectedGapIds.length === 0}
                onClick={() => handleCopyAndOpen(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-card px-3 py-2 text-xs font-semibold text-ink hover:border-strong cursor-pointer"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" /> Copied Prompt
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy Only
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowPromptPreview((v) => !v)}
                className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                {showPromptPreview ? (
                  <>
                    Hide prompt <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    Preview prompt <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>

            {showPromptPreview && (
              <pre className="max-h-48 overflow-y-auto rounded-xl bg-slate-950/90 text-slate-200 p-3 font-mono-tabular text-[10.5px] whitespace-pre-wrap border border-slate-800">
                {generatedPrompt}
              </pre>
            )}
          </div>

          {/* Step 3: Paste Back & Review Diff */}
          <div className="rounded-2xl surface-elevated p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-ink">
                3. Paste Gemini&apos;s Reply &amp; Review Verified Diff
              </div>
              <button
                type="button"
                onClick={handleLoadSampleReply}
                className="text-[11px] font-semibold text-blue-500 hover:underline cursor-pointer"
              >
                Try Sample Reply
              </button>
            </div>

            <textarea
              id="gemini-self-audit-reply"
              rows={4}
              placeholder='Paste Gemini’s full reply here (including the ```json``` block)...'
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              className="w-full rounded-xl border border-hairline surface-card px-3 py-2 font-mono-tabular text-[11px] text-ink focus:border-blue-500 focus:outline-none"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!replyText.trim()}
                onClick={() => handleParseReply()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-45 cursor-pointer"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Review Proposed Updates
              </button>
              {parsedResult && (
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  Found {parsedResult.proposals.length} verified field
                  {parsedResult.proposals.length === 1 ? '' : 's'}
                </span>
              )}
            </div>

            {parseError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-500">
                {parseError}
              </div>
            )}

            {parsedResult && parsedResult.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-700 dark:text-amber-300 space-y-1">
                <div className="font-bold inline-flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" /> Guardrail warnings (skipped safely):
                </div>
                {parsedResult.warnings.map((w) => (
                  <div key={w}>• {w}</div>
                ))}
              </div>
            )}

            {parsedResult && parsedResult.proposals.length === 0 && (
              <div className="rounded-xl border border-hairline surface-card p-3 text-[11px] text-ink-secondary">
                No new non-null updates were found (either Gemini couldn&apos;t verify any gaps or
                your dashboard already matches!).
              </div>
            )}

            {parsedResult && parsedResult.proposals.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-hairline surface-card overflow-hidden">
                  {parsedResult.proposals.map((prop) => {
                    const checked = Boolean(checkedIds[prop.id]);
                    return (
                      <label
                        key={prop.id}
                        className="flex items-start gap-2.5 p-3 hover:surface-elevated cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCheckedIds((prev) => ({ ...prev, [prop.id]: !prev[prop.id] }))
                          }
                          className="mt-0.5 accent-blue-600"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-ink">{prop.fieldLabel}</span>
                            <span className="font-mono-tabular text-[11px]">
                              <span className="text-ink-muted line-through mr-1.5">
                                {prop.currentDisplay}
                              </span>
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                → {prop.proposedDisplay}
                              </span>
                            </span>
                          </div>
                          <div className="text-[10.5px] text-ink-muted">
                            Source: {prop.evidence}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={selectedProposals.length === 0}
                    onClick={handleApplySelected}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-600/25 hover:bg-emerald-500 disabled:opacity-45 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Apply {selectedProposals.length} Verified Update
                    {selectedProposals.length === 1 ? '' : 's'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
