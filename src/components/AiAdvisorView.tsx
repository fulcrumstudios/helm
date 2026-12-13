import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FolderGit2,
  Globe,
  KeyRound,
  Link2,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Send,
  Sparkles,
  Terminal,
  User,
  X,
} from 'lucide-react';
import type {
  AdvisorConfig,
  AdvisorEngine,
  AdvisorMessage,
  AdvisorModelId,
  AgyAdvisorModelId,
  AttachedProjectLink,
  DashboardState,
  GitHubRepoSummary,
  StructuredOptimizationReport,
} from '../types/dashboard';
import {
  ADVISOR_MODELS,
  AGY_ADVISOR_MODELS,
  buildAdvisorSystemContext,
  buildSmartPromptSuggestions,
  checkAgyBridgeHealth,
  getSessionGeminiApiKey,
  runAntigravityAdvisorTurn,
  setSessionGeminiApiKey,
  streamGeminiAdvisorTurn,
} from '../utils/geminiAdvisor';
import {
  buildGitHubReadOnlyTokenUrl,
  buildSampleGitHubRepos,
  createManualPrivateProject,
  fetchGitHubRepos,
} from '../utils/githubContext';
import {
  buildImproveLinkedProjectsPrompt,
  extractUrlsFromText,
  resolveProjectLink,
} from '../utils/projectLinks';
import { formatRelativeTime } from '../utils/resetTimers';
import { SimpleMarkdown } from './SimpleMarkdown';
import { SubscriptionOptimizerPanel } from './SubscriptionOptimizerPanel';

interface AiAdvisorViewProps {
  state: DashboardState;
  now: Date;
  onSaveGitHubContext: (username: string, repos: GitHubRepoSummary[]) => void;
  onAddManualProject: (repo: GitHubRepoSummary) => void;
  onToggleGitHubRepo: (repoId: number) => void;
  onRemoveGitHubRepo: (repoId: number) => void;
  onUpdateAdvisorConfig: (patch: Partial<AdvisorConfig>) => void;
  onSaveOptimizationReport: (report: StructuredOptimizationReport) => void;
  onToggleReportAction: (reportId: string, actionId: string) => void;
  onDeleteOptimizationReport: (reportId: string) => void;
  onToggleRecipeStep: (recipeId: string, stepId: string) => void;
  onResetRecipeProgress: (recipeId: string) => void;
  onQuickLogPool: (poolId: string, delta: number, label: string) => void;
  onNotify: (msg: string) => void;
}

export function AiAdvisorView({
  state,
  now,
  onSaveGitHubContext,
  onAddManualProject,
  onToggleGitHubRepo,
  onRemoveGitHubRepo,
  onUpdateAdvisorConfig,
  onSaveOptimizationReport,
  onToggleReportAction,
  onDeleteOptimizationReport,
  onToggleRecipeStep,
  onResetRecipeProgress,
  onQuickLogPool,
  onNotify,
}: AiAdvisorViewProps) {
  const [subMode, setSubMode] = useState<'optimizer' | 'chat'>('optimizer');
  const gh = state.githubContext ?? { username: '', lastSyncedAt: null, repos: [] };
  const adv = {
    engine: (state.advisorConfig?.engine ?? 'gemini_api') as AdvisorEngine,
    model: (state.advisorConfig?.model ?? 'gemini-4-hydrogen') as AdvisorModelId,
    agyModel: (state.advisorConfig?.agyModel ?? 'gemini-4-hydrogen-medium') as AgyAdvisorModelId,
    rememberApiKeyLocally: state.advisorConfig?.rememberApiKeyLocally ?? false,
    savedApiKey: state.advisorConfig?.savedApiKey ?? '',
  };
  const bridgeUrl = state.agySyncConfig?.bridgeUrl;

  // GitHub form state
  const [ghUsername, setGhUsername] = useState(gh.username);
  const [ghPat, setGhPat] = useState(''); // Memory-only optional PAT for private repos
  const [showPatInput, setShowPatInput] = useState(false);
  const [showPatSecret, setShowPatSecret] = useState(false);
  const [showManualProject, setShowManualProject] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualLang, setManualLang] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [ghLoading, setGhLoading] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);

  // Gemini API key & Antigravity bridge health state
  const [apiKey, setApiKey] = useState(() => adv.savedApiKey || getSessionGeminiApiKey());
  const [showKey, setShowKey] = useState(false);
  const [showContextPreview, setShowContextPreview] = useState(false);
  const [openDrawer, setOpenDrawer] = useState<'none' | 'github' | 'engine'>('none');
  const [bridgeStatus, setBridgeStatus] = useState<'unknown' | 'checking' | 'ready' | 'upgrade' | 'offline'>('unknown');

  // Dropped / Attached Project Links state (shared across Coach Chat + Structured Optimizer)
  const [attachedLinks, setAttachedLinks] = useState<AttachedProjectLink[]>([]);
  const [linkInput, setLinkInput] = useState('');
  const [linkLoading, setLinkLoading] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [draggingLink, setDraggingLink] = useState(false);

  // Chat state
  const [messages, setMessages] = useState<AdvisorMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastInteractionId, setLastInteractionId] = useState<string | null>(null);
  const [agyConversationId, setAgyConversationId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const handleCheckBridge = async () => {
    setBridgeStatus('checking');
    const health = await checkAgyBridgeHealth(bridgeUrl);
    if (health.online && health.supportsChat) {
      setBridgeStatus('ready');
    } else if (health.online) {
      setBridgeStatus('upgrade');
    } else {
      setBridgeStatus('offline');
    }
  };

  useEffect(() => {
    if (adv.engine === 'antigravity_cli' && bridgeStatus === 'unknown') {
      void handleCheckBridge();
    }
  }, [adv.engine]);

  useEffect(() => {
    setGhUsername(gh.username);
  }, [gh.username]);

  useEffect(() => {
    if (messages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, streaming]);

  const systemContext = useMemo(
    () => buildAdvisorSystemContext(state, now, attachedLinks),
    [state, now, attachedLinks]
  );

  const smartPrompts = useMemo(
    () => buildSmartPromptSuggestions(state, now),
    [state, now]
  );

  const selectedRepoCount = gh.repos.filter((r) => r.includedInContext).length;

  const handleAttachProjectUrls = async (rawCandidates: string[]) => {
    setLinkError(null);
    const cleaned = rawCandidates.map((s) => s.trim()).filter(Boolean);
    if (cleaned.length === 0) return;
    setLinkLoading(true);
    try {
      const added: AttachedProjectLink[] = [];
      for (const candidate of cleaned) {
        const resolved = await resolveProjectLink(candidate, ghPat || undefined);
        if (!attachedLinks.some((l) => l.url === resolved.url) && !added.some((l) => l.url === resolved.url)) {
          added.push(resolved);
        }
      }
      if (added.length > 0) {
        setAttachedLinks((prev) => [...prev, ...added]);
        onNotify(
          added.length === 1
            ? `Attached project link: ${added[0].title}${added[0].kind === 'github_repo' ? ' (fetched GitHub metadata + README)' : ' (URL context ready)'}`
            : `Attached ${added.length} project links to AI Advisor context.`
        );
      }
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Could not attach that link.');
    } finally {
      setLinkLoading(false);
    }
  };

  const handleDropLinks = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingLink(false);
    const uriList = e.dataTransfer.getData('text/uri-list');
    const plain = e.dataTransfer.getData('text/plain');
    const raw = (uriList || plain || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    const urls = raw.length > 0 ? raw : extractUrlsFromText(plain || '');
    if (urls.length > 0) {
      void handleAttachProjectUrls(urls);
    } else {
      setLinkError('Drop a web URL (drag from your browser address bar or paste a link below).');
    }
  };

  const handleApiKeyChange = (nextKey: string) => {
    setApiKey(nextKey);
    setSessionGeminiApiKey(nextKey);
    if (adv.rememberApiKeyLocally) {
      onUpdateAdvisorConfig({ savedApiKey: nextKey.trim() });
    }
  };

  const handleToggleRememberKey = (remember: boolean) => {
    onUpdateAdvisorConfig({
      rememberApiKeyLocally: remember,
      savedApiKey: remember ? apiKey.trim() : '',
    });
    onNotify(
      remember
        ? 'Gemini API key will be saved locally in this browser.'
        : 'Removed Gemini API key from localStorage (session memory only).'
    );
  };

  const handleSyncGitHub = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setGhError(null);
    setGhLoading(true);
    try {
      const repos = await fetchGitHubRepos({
        username: ghUsername,
        personalAccessToken: ghPat || undefined,
      });
      const resolvedUser =
        ghUsername.trim().replace(/^@/, '') ||
        repos[0]?.fullName.split('/')[0] ||
        'github-user';
      const readmeCount = repos.filter((r) => Boolean(r.readmeExcerpt)).length;
      const privateCount = repos.filter((r) => r.isPrivate).length;
      onSaveGitHubContext(resolvedUser, repos);
      onNotify(
        `Loaded ${repos.length} GitHub ${repos.length === 1 ? 'repository' : 'repositories'}${
          privateCount > 0 ? ` (${privateCount} private)` : ''
        } for ${resolvedUser} (${readmeCount} ${readmeCount === 1 ? 'README' : 'READMEs'} indexed).`
      );
    } catch (err) {
      setGhError(err instanceof Error ? err.message : 'Failed to load GitHub repositories.');
    } finally {
      setGhLoading(false);
    }
  };

  const handleLoadSampleRepos = () => {
    setGhError(null);
    const sample = buildSampleGitHubRepos(now);
    onSaveGitHubContext('demo', sample);
    onNotify('Loaded 3 sample GitHub repositories into AI Advisor context.');
  };

  const handleCopyPromptForGeminiApp = (customQuestion?: string) => {
    const q =
      customQuestion?.trim() ||
      draft.trim() ||
      smartPrompts[0]?.prompt ||
      'How can I get the most value out of my underutilized Google AI plan pools for my projects?';
    const fullBundle = `${systemContext}\n\n---\n\n### My Question\n${q}`;
    navigator.clipboard?.writeText(fullBundle);
    onNotify('Copied full PoolDeck + GitHub prompt — paste directly into gemini.google.com!');
  };

  const handleSendMessage = async (overrideText?: string, overrideLinks?: AttachedProjectLink[]) => {
    const text = (overrideText ?? draft).trim();
    if (!text || streaming) return;

    const currentLinks = overrideLinks ?? attachedLinks;

    // Auto-extract any inline URLs pasted right into the message box and enrich GitHub links if needed
    const inlineUrls = extractUrlsFromText(text);
    let effectiveLinks = currentLinks;
    const newInlineUrls = inlineUrls.filter((u) => !currentLinks.some((l) => l.url === u));
    if (newInlineUrls.length > 0) {
      const resolvedInline = await Promise.all(
        newInlineUrls.map((u) => resolveProjectLink(u, ghPat || undefined).catch(() => null))
      );
      const validInline = resolvedInline.filter((x): x is AttachedProjectLink => Boolean(x));
      if (validInline.length > 0) {
        effectiveLinks = [...currentLinks, ...validInline];
        setAttachedLinks(effectiveLinks);
      }
    }

    const effectiveContext = buildAdvisorSystemContext(state, now, effectiveLinks);

    if (adv.engine === 'gemini_api' && !apiKey.trim()) {
      setDraft(text);
      setChatError(
        'Paste your AI Studio Gemini API key above — or switch the Advisor Engine to Antigravity (agy CLI) to use your Antigravity subscription with zero API key, or click "Copy Prompt for Gemini App".'
      );
      return;
    }

    setChatError(null);
    if (!overrideText) setDraft('');

    const activeModelLabel =
      adv.engine === 'antigravity_cli' ? `Antigravity · ${adv.agyModel}` : adv.model;

    const userMsg: AdvisorMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
      attachedUrls: effectiveLinks.map((l) => l.url),
    };

    const assistantId = `asst-${Date.now() + 1}`;
    const assistantPlaceholder: AdvisorMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
      timestamp: new Date().toISOString(),
      model: activeModelLabel,
      engine: adv.engine,
    };

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    setStreaming(true);

    try {
      if (adv.engine === 'antigravity_cli') {
        const agyRes = await runAntigravityAdvisorTurn({
          bridgeUrl,
          model: adv.agyModel,
          userMessage: text,
          systemInstruction: effectiveContext,
          conversationId: agyConversationId,
        });
        setBridgeStatus('ready');
        if (agyRes.conversationId) {
          setAgyConversationId(agyRes.conversationId);
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: agyRes.fullText || '(No text output returned.)',
                  model: `Antigravity · ${agyRes.model}`,
                  engine: 'antigravity_cli',
                  totalTokens: agyRes.totalTokens,
                }
              : m
          )
        );
      } else {
        const result = await streamGeminiAdvisorTurn({
          apiKey: apiKey.trim(),
          model: adv.model,
          userMessage: text,
          systemInstruction: effectiveContext,
          previousInteractionId: lastInteractionId,
          enableUrlContext: effectiveLinks.length > 0 || inlineUrls.length > 0,
          onDelta: (chunk) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, text: m.text + chunk } : m))
            );
          },
        });

        if (result.interactionId) {
          setLastInteractionId(result.interactionId);
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: result.fullText || m.text || '(No text output returned.)',
                  totalTokens: result.totalTokens,
                }
              : m
          )
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Advisor request failed.';
      if (adv.engine === 'antigravity_cli') {
        setBridgeStatus('offline');
      }
      setChatError(msg);
      setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.text.length > 0));
    } finally {
      setStreaming(false);
    }
  };

  const handleResetChat = () => {
    setMessages([]);
    setLastInteractionId(null);
    setAgyConversationId(null);
    setChatError(null);
    onNotify('Started a fresh Advisor thread.');
  };

  return (
    <div className="space-y-4">
      {/* Slim 1-Row AI Advisor Control Bar (Replaces 2 Giant Always-Open Setup Cards!) */}
      <section className="surface-card rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {/* Compact Engine Switcher */}
          <div
            role="radiogroup"
            aria-label="Choose AI Advisor engine"
            className="inline-flex rounded-xl surface-elevated p-0.5 gap-0.5 text-[11px]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={adv.engine === 'gemini_api'}
              onClick={() => onUpdateAdvisorConfig({ engine: 'gemini_api' })}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                adv.engine === 'gemini_api'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              Gemini API
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={adv.engine === 'antigravity_cli'}
              onClick={() => {
                onUpdateAdvisorConfig({ engine: 'antigravity_cli' });
                void handleCheckBridge();
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                adv.engine === 'antigravity_cli'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <Terminal className="h-3 w-3" />
              Antigravity (agy CLI)
            </button>
          </div>

          {/* Inline Model Picker */}
          {adv.engine === 'gemini_api' ? (
            <select
              id="advisor-model-select-bar"
              name="advisorModelBar"
              aria-label="Select Gemini model"
              value={adv.model}
              onChange={(e) =>
                onUpdateAdvisorConfig({ model: e.target.value as AdvisorModelId })
              }
              className="rounded-xl border border-hairline surface-elevated px-2.5 py-1 text-[11px] font-semibold text-ink focus:border-blue-500 focus:outline-none"
            >
              {ADVISOR_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          ) : (
            <select
              id="advisor-agy-model-select"
              name="advisorAgyModel"
              aria-label="Select Antigravity CLI model"
              value={adv.agyModel}
              onChange={(e) =>
                onUpdateAdvisorConfig({ agyModel: e.target.value as AgyAdvisorModelId })
              }
              className="rounded-xl border border-hairline surface-elevated px-2.5 py-1 text-[11px] font-semibold text-ink focus:border-emerald-500 focus:outline-none"
            >
              {AGY_ADVISOR_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Right Setup Drawer Toggles */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setOpenDrawer((d) => (d === 'github' ? 'none' : 'github'))}
            aria-expanded={openDrawer === 'github'}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 font-semibold transition cursor-pointer ${
              openDrawer === 'github' || selectedRepoCount > 0
                ? 'border-violet-500/40 bg-violet-500/12 text-violet-600 dark:text-violet-300'
                : 'border-hairline surface-elevated text-ink-secondary hover:text-ink'
            }`}
          >
            <FolderGit2 className="h-3.5 w-3.5" />
            {selectedRepoCount > 0 ? `GitHub (${selectedRepoCount})` : 'GitHub Repos'}
          </button>

          <button
            type="button"
            onClick={() => setOpenDrawer((d) => (d === 'engine' ? 'none' : 'engine'))}
            aria-expanded={openDrawer === 'engine'}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 font-semibold transition cursor-pointer ${
              adv.engine === 'antigravity_cli' && bridgeStatus === 'ready'
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                : adv.engine === 'gemini_api' && apiKey.trim()
                  ? 'border-blue-500/35 bg-blue-500/12 text-blue-600 dark:text-blue-400'
                  : openDrawer === 'engine'
                    ? 'border-blue-500/40 bg-blue-500/10 text-blue-500'
                    : 'border-hairline surface-elevated text-ink-secondary hover:text-ink'
            }`}
          >
            {adv.engine === 'antigravity_cli' ? (
              <>
                <Terminal className="h-3.5 w-3.5" />
                {bridgeStatus === 'ready'
                  ? 'Bridge Online'
                  : bridgeStatus === 'offline'
                    ? 'Bridge Setup'
                    : 'Bridge Setup'}
              </>
            ) : (
              <>
                <KeyRound className="h-3.5 w-3.5" />
                {apiKey.trim() ? 'API Key Ready' : 'Set API Key'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowContextPreview((v) => !v)}
            className="rounded-xl px-2 py-1 font-semibold text-ink-secondary hover:text-ink cursor-pointer"
          >
            {showContextPreview ? 'Hide Context' : 'Inspect Context'}
          </button>

          <button
            type="button"
            onClick={() => handleCopyPromptForGeminiApp()}
            className="inline-flex items-center gap-1 rounded-xl px-2 py-1 font-semibold text-blue-500 hover:underline cursor-pointer"
          >
            <Copy className="h-3 w-3" /> Copy Prompt
          </button>
        </div>
      </section>

      {/* Expandable GitHub Setup Drawer (Hidden by default so Chat & Optimizer dominate viewport!) */}
      {openDrawer === 'github' && (
        <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/12 border border-violet-500/25 text-violet-500">
                <FolderGit2 className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-ink">GitHub Workflow Context</h2>
                <p className="text-xs text-ink-muted">
                  Load your recent repos + top READMEs so Gemini suggests concrete ideas tailored to what you actually build.
                </p>
              </div>
            </div>
            {gh.lastSyncedAt && (
              <span className="shrink-0 rounded-full surface-subtle px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                {formatRelativeTime(gh.lastSyncedAt, now)}
              </span>
            )}
          </div>

          <form onSubmit={handleSyncGitHub} className="flex gap-2">
            <input
              id="advisor-github-username"
              name="advisorGithubUsername"
              aria-label="GitHub username"
              type="text"
              placeholder="GitHub username (e.g. fulcrumstudios)"
              value={ghUsername}
              onChange={(e) => setGhUsername(e.target.value)}
              className="flex-1 rounded-xl border border-hairline bg-transparent px-3 py-1.5 font-mono-tabular text-xs text-ink focus:border-violet-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={ghLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50 transition cursor-pointer shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${ghLoading ? 'animate-spin' : ''}`} />
              {ghLoading ? 'Loading...' : 'Sync Repos'}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPatInput((v) => !v);
                  setShowManualProject(false);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold transition cursor-pointer ${
                  showPatInput || ghPat.trim()
                    ? 'border-violet-500/40 bg-violet-500/12 text-violet-600 dark:text-violet-300'
                    : 'border-hairline surface-elevated text-ink-secondary hover:text-ink'
                }`}
              >
                <Lock className="h-3 w-3" />
                {showPatInput ? 'Hide Private Repo Guide' : 'Connect Private Repos'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowManualProject((v) => !v);
                  setShowPatInput(false);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold transition cursor-pointer ${
                  showManualProject
                    ? 'border-blue-500/40 bg-blue-500/12 text-blue-600 dark:text-blue-300'
                    : 'border-hairline surface-elevated text-ink-secondary hover:text-ink'
                }`}
              >
                <Plus className="h-3 w-3" />
                Add Project Manually
              </button>
            </div>

            <button
              type="button"
              onClick={handleLoadSampleRepos}
              className="font-semibold text-violet-500 hover:underline cursor-pointer"
            >
              Load sample repos
            </button>
          </div>

          {showPatInput && (
            <div className="rounded-xl border border-violet-500/30 bg-violet-500/6 p-3 space-y-2.5 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-ink">
                  3-Step Read-Only Private Repo Setup (Zero Write Access)
                </span>
                <a
                  href={buildGitHubReadOnlyTokenUrl(ghUsername)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-violet-500 transition"
                >
                  1. Create Read-Only GitHub Token
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <ol className="list-decimal list-inside space-y-0.5 text-ink-secondary">
                <li>
                  Click the purple button above — GitHub opens with <strong className="text-ink">Contents: Read-only</strong> and 90-day expiry already pre-filled.
                </li>
                <li>
                  Under <strong className="text-ink">Repository access</strong>, pick <strong className="text-ink">All repositories</strong> (or select specific private repos), then click <strong className="text-ink">Generate token</strong>.
                </li>
                <li>
                  Paste the token below (stays in <strong className="text-ink">session memory only</strong> — never saved to localStorage) and click <strong className="text-ink">Sync Private + Public</strong>.
                </li>
              </ol>

              <form onSubmit={handleSyncGitHub} className="flex flex-col sm:flex-row gap-2 pt-1">
                <div className="relative flex-1">
                  <input
                    id="advisor-github-pat"
                    name="advisorGithubPat"
                    autoComplete="off"
                    aria-label="Read-only GitHub Personal Access Token"
                    type={showPatSecret ? 'text' : 'password'}
                    placeholder="Paste github_pat_... token here"
                    value={ghPat}
                    onChange={(e) => setGhPat(e.target.value)}
                    className="w-full rounded-lg border border-hairline surface-card pl-2.5 pr-8 py-1.5 font-mono-tabular text-xs text-ink focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPatSecret((v) => !v)}
                    aria-label={showPatSecret ? 'Hide GitHub token' : 'Show GitHub token'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {showPatSecret ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={ghLoading || !ghPat.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-45 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`h-3 w-3 ${ghLoading ? 'animate-spin' : ''}`} />
                  Sync Private + Public
                </button>
                {ghPat.trim() && (
                  <button
                    type="button"
                    onClick={() => setGhPat('')}
                    className="rounded-lg border border-hairline surface-card px-2.5 py-1.5 text-[11px] font-semibold text-ink-muted hover:text-rose-400 cursor-pointer shrink-0"
                  >
                    Clear
                  </button>
                )}
              </form>
            </div>
          )}

          {showManualProject && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualName.trim() || !manualDesc.trim()) return;
                const manualRepo = createManualPrivateProject({
                  name: manualName,
                  language: manualLang,
                  description: manualDesc,
                  username: ghUsername,
                });
                onAddManualProject(manualRepo);
                setManualName('');
                setManualLang('');
                setManualDesc('');
                setShowManualProject(false);
                onNotify(`Added private project "${manualRepo.name}" to Gemini context (no GitHub token needed).`);
              }}
              className="rounded-xl border border-blue-500/30 bg-blue-500/6 p-3 space-y-2 text-[11px]"
            >
              <div className="font-bold text-ink">
                Add a Private Project Without Any GitHub Token
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  id="manual-project-name"
                  name="manualProjectName"
                  aria-label="Private project name"
                  type="text"
                  required
                  placeholder="Project name (e.g. twin-banner-tactics)"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  className="sm:col-span-7 rounded-lg border border-hairline surface-card px-2.5 py-1.5 text-xs text-ink focus:border-blue-500 focus:outline-none"
                />
                <input
                  id="manual-project-lang"
                  name="manualProjectLang"
                  aria-label="Primary language or stack"
                  type="text"
                  placeholder="Stack (e.g. TypeScript)"
                  value={manualLang}
                  onChange={(e) => setManualLang(e.target.value)}
                  className="sm:col-span-5 rounded-lg border border-hairline surface-card px-2.5 py-1.5 text-xs text-ink focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <input
                  id="manual-project-desc"
                  name="manualProjectDesc"
                  aria-label="Short project description"
                  type="text"
                  required
                  placeholder="1-sentence summary (e.g. Tactical autobattler web game with hero portraits & VFX)"
                  value={manualDesc}
                  onChange={(e) => setManualDesc(e.target.value)}
                  className="flex-1 rounded-lg border border-hairline surface-card px-2.5 py-1.5 text-xs text-ink focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500 cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          {ghError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-500">
              {ghError}
            </div>
          )}

          {/* Repo Pills */}
          {gh.repos.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span>
                  Included in Gemini context:{' '}
                  <strong className="text-ink">
                    {selectedRepoCount} / {gh.repos.length}
                  </strong>{' '}
                  repos (click to toggle)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                {gh.repos.map((repo) => (
                  <div
                    key={repo.id}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                      repo.includedInContext
                        ? 'border-violet-500/40 bg-violet-500/12 text-ink'
                        : 'border-hairline surface-elevated text-ink-muted opacity-60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleGitHubRepo(repo.id)}
                      title={repo.description || repo.fullName}
                      className="inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {repo.isPrivate ? (
                        <Lock className="h-3 w-3 text-amber-500 shrink-0" />
                      ) : (
                        <Code2 className="h-3 w-3 text-violet-500 shrink-0" />
                      )}
                      <span>{repo.name}</span>
                      {repo.language && (
                        <span className="text-[10px] text-ink-muted">{repo.language}</span>
                      )}
                      {repo.readmeExcerpt && (
                        <span className="rounded bg-violet-500/20 px-1 text-[9px] font-bold text-violet-600 dark:text-violet-300">
                          README
                        </span>
                      )}
                    </button>
                    {repo.id < 0 && (
                      <button
                        type="button"
                        onClick={() => onRemoveGitHubRepo(repo.id)}
                        aria-label={`Remove ${repo.name}`}
                        className="ml-0.5 text-ink-muted hover:text-rose-400 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Expandable Engine / API Key / Bridge Setup Drawer */}
      {openDrawer === 'engine' && (
        <section className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  adv.engine === 'antigravity_cli'
                    ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-500'
                    : 'bg-blue-500/12 border-blue-500/25 text-blue-500'
                }`}
              >
                {adv.engine === 'antigravity_cli' ? (
                  <Terminal className="h-4.5 w-4.5" />
                ) : (
                  <Sparkles className="h-4.5 w-4.5" />
                )}
              </div>
              <div>
                <h2 className="text-sm font-bold text-ink">AI Advisor Engine</h2>
                <p className="text-xs text-ink-muted">
                  {adv.engine === 'antigravity_cli' ? (
                    <>
                      Runs directly on your <strong className="text-emerald-600 dark:text-emerald-400">Antigravity subscription</strong> via local <code className="font-mono-tabular">agy-bridge</code> — zero API key, zero AI Studio credits.
                    </>
                  ) : (
                    <>
                      Uses the official <code className="font-mono-tabular">@google/genai</code> Interactions API + native <code className="font-mono-tabular">url_context</code> from your browser (draws from AI Studio credits).
                    </>
                  )}
                </p>
              </div>
            </div>
            {adv.engine === 'gemini_api' ? (
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
              >
                Get API Key <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => void handleCheckBridge()}
                className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  bridgeStatus === 'ready'
                    ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                    : 'border-hairline surface-elevated text-ink-secondary hover:text-ink'
                }`}
              >
                <RefreshCw className={`h-3 w-3 ${bridgeStatus === 'checking' ? 'animate-spin' : ''}`} />
                {bridgeStatus === 'ready'
                  ? 'Bridge Online'
                  : bridgeStatus === 'offline'
                    ? 'Bridge Offline'
                    : bridgeStatus === 'upgrade'
                      ? 'Restart Bridge'
                      : 'Check Bridge'}
              </button>
            )}
          </div>

          {adv.engine === 'gemini_api' ? (
            <>
              <form onSubmit={(e) => e.preventDefault()} className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted" />
                  <input
                    id="advisor-gemini-api-key"
                    name="advisorGeminiApiKey"
                    autoComplete="off"
                    aria-label="Google AI Studio Gemini API Key"
                    type={showKey ? 'text' : 'password'}
                    placeholder="Paste AI Studio API key (AIza...)"
                    value={apiKey}
                    onChange={(e) => handleApiKeyChange(e.target.value)}
                    className="w-full rounded-xl border border-hairline bg-transparent pl-8 pr-8 py-1.5 font-mono-tabular text-xs text-ink focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </form>

              <label
                htmlFor="advisor-remember-key"
                className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer"
              >
                <input
                  id="advisor-remember-key"
                  name="advisorRememberKey"
                  type="checkbox"
                  checked={adv.rememberApiKeyLocally}
                  onChange={(e) => handleToggleRememberKey(e.target.checked)}
                  className="accent-blue-600"
                />
                Remember key in this browser&apos;s localStorage
              </label>
            </>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-hairline surface-elevated px-3 py-2 text-xs">
                <code className="font-mono-tabular text-ink truncate">npm run agy-bridge</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText('npm run agy-bridge');
                    onNotify('Copied `npm run agy-bridge` to clipboard.');
                  }}
                  className="text-emerald-500 hover:underline font-semibold shrink-0 cursor-pointer"
                >
                  Copy command
                </button>
              </div>
              <p className="text-[11px] text-ink-muted">
                Start this localhost bridge to run AI Optimizer &amp; Coach Chat directly on your Antigravity subscription (Gemini Models OR untouched Claude/GPT pool) with zero API key.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Collapsible Context Preview */}
      {showContextPreview && (
        <section className="surface-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink">
              Live System Context Sent to Gemini ({systemContext.length.toLocaleString()} chars)
            </span>
            <button
              type="button"
              onClick={() => handleCopyPromptForGeminiApp()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-500 hover:underline cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" /> Copy Full Prompt
            </button>
          </div>
          <pre className="max-h-60 overflow-y-auto rounded-xl surface-elevated p-3 font-mono-tabular text-[11px] text-ink-secondary whitespace-pre-wrap">
            {systemContext}
          </pre>
        </section>
      )}

      {/* Sub-mode switcher: Auto-Optimize & Playbooks vs Freeform Coach Chat */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="AI Optimizer modes"
          className="inline-flex rounded-2xl surface-card p-1 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'optimizer'}
            onClick={() => setSubMode('optimizer')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
              subMode === 'optimizer'
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/25'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            Load-Balancer & Presets
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'chat'}
            onClick={() => setSubMode('chat')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
              subMode === 'chat'
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/25'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Coach Chat
            {messages.length > 0 && (
              <span className="rounded-full bg-white/20 px-1.5 py-0.2 font-mono-tabular text-[10px]">
                {messages.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {subMode === 'optimizer' && (
        <SubscriptionOptimizerPanel
          state={state}
          engine={adv.engine}
          apiKey={apiKey}
          model={adv.model}
          agyModel={adv.agyModel}
          bridgeUrl={bridgeUrl}
          attachedLinks={attachedLinks}
          now={now}
          onSaveReport={onSaveOptimizationReport}
          onToggleReportAction={onToggleReportAction}
          onDeleteReport={onDeleteOptimizationReport}
          onToggleRecipeStep={onToggleRecipeStep}
          onResetRecipeProgress={onResetRecipeProgress}
          onQuickLogPool={onQuickLogPool}
          onAskInChat={(prompt) => {
            setSubMode('chat');
            setDraft(prompt);
            if (adv.engine === 'antigravity_cli' || apiKey.trim()) {
              void handleSendMessage(prompt);
            }
          }}
          onNotify={onNotify}
        />
      )}

      {/* Main Streaming Chat Card (Supports Drag-and-Drop & Pasted Project URLs!) */}
      {subMode === 'chat' && (
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDraggingLink(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDraggingLink(false);
        }}
        onDrop={handleDropLinks}
        className={`surface-card rounded-2xl p-4 sm:p-5 flex flex-col min-h-[450px] transition ${
          draggingLink ? 'ring-2 ring-blue-500 bg-blue-500/5' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="h-4.5 w-4.5 text-blue-500" />
            <span className="text-sm font-bold text-ink">
              PoolDeck Workflow Coach
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                adv.engine === 'antigravity_cli'
                  ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                  : 'bg-blue-500/12 border-blue-500/25 text-blue-600 dark:text-blue-400'
              }`}
            >
              {adv.engine === 'antigravity_cli' ? 'Antigravity Engine' : 'Gemini API'}
            </span>
            <span className="rounded-full surface-elevated border border-hairline px-2 py-0.5 text-[10px] font-semibold text-ink-secondary">
              Live Pools
              {selectedRepoCount > 0
                ? ` + ${selectedRepoCount} Repo${selectedRepoCount === 1 ? '' : 's'}`
                : ''}
              {attachedLinks.length > 0
                ? ` + ${attachedLinks.length} Link${attachedLinks.length === 1 ? '' : 's'}`
                : ''}
            </span>
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetChat}
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> New Chat
            </button>
          )}
        </div>

        {/* Project Link Drop & Paste Bar */}
        <div className="py-3 border-b border-hairline space-y-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!linkInput.trim()) return;
              void handleAttachProjectUrls([linkInput]).then(() => setLinkInput(''));
            }}
            className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center"
          >
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-blue-500" />
              <input
                id="advisor-drop-link"
                name="advisorDropLink"
                aria-label="Drop or paste a project link to analyze"
                type="text"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                placeholder="Drop or paste any project link here (GitHub repo, live app, itch.io, docs) to ask how your unused pools can improve it..."
                className="w-full rounded-xl border border-dashed border-hairline surface-elevated pl-8 pr-3 py-1.5 text-xs text-ink focus:border-blue-500 focus:border-solid focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={linkLoading || !linkInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-500/35 bg-blue-500/12 px-3 py-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 disabled:opacity-45 cursor-pointer shrink-0"
            >
              {linkLoading ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {linkLoading ? 'Fetching...' : 'Attach Link'}
            </button>
          </form>

          {linkError && (
            <div className="text-[11px] text-rose-500">{linkError}</div>
          )}

          {attachedLinks.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {attachedLinks.map((link) => (
                <div
                  key={link.id}
                  title={link.summary || link.url}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    link.kind === 'github_repo'
                      ? 'border-violet-500/35 bg-violet-500/12 text-ink'
                      : 'border-blue-500/35 bg-blue-500/10 text-ink'
                  }`}
                >
                  {link.kind === 'github_repo' ? (
                    <FolderGit2 className="h-3 w-3 text-violet-500 shrink-0" />
                  ) : (
                    <Globe className="h-3 w-3 text-blue-500 shrink-0" />
                  )}
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline max-w-[220px] truncate"
                  >
                    {link.title}
                  </a>
                  <span className="rounded px-1 text-[9px] font-bold bg-black/10 dark:bg-white/10 text-ink-secondary">
                    {link.kind === 'github_repo' ? 'GitHub' : 'URL Context'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachedLinks((prev) => prev.filter((l) => l.id !== link.id))
                    }
                    aria-label={`Remove ${link.title}`}
                    className="text-ink-muted hover:text-rose-400 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}

              <button
                type="button"
                disabled={streaming}
                onClick={() =>
                  void handleSendMessage(buildImproveLinkedProjectsPrompt(attachedLinks), attachedLinks)
                }
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50 transition cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                Ask how my unused pools can improve {attachedLinks.length === 1 ? 'this project' : 'these projects'}
              </button>
            </div>
          )}
        </div>

        {/* Message Feed */}
        <div className="flex-1 py-4 space-y-4 overflow-y-auto max-h-[520px]">
          {messages.length === 0 ? (
            <div className="py-6 text-center space-y-4 max-w-2xl mx-auto">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500/20 via-emerald-500/15 to-amber-500/20 border border-blue-500/25 text-blue-500">
                <Sparkles className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Ask Gemini how to maximize your unused Google AI pools
                </h3>
                <p className="text-xs text-ink-secondary mt-1">
                  Every prompt automatically includes your live pool balances, reset timers, expiring Cloud credit tranches{selectedRepoCount > 0 ? `, and ${selectedRepoCount} selected GitHub repositories` : ' — sync your GitHub username above for repo-specific ideas'}.
                </p>
              </div>

              {/* Smart Prompt Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left pt-1">
                {smartPrompts.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => handleSendMessage(chip.prompt)}
                    className="rounded-xl surface-elevated border border-hairline p-3 hover:border-blue-500/50 transition cursor-pointer group"
                  >
                    <div className="text-xs font-bold text-ink group-hover:text-blue-500 transition">
                      {chip.label}
                    </div>
                    <div className="text-[11px] text-ink-muted line-clamp-2 mt-1">
                      {chip.prompt}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-500">
                    <Bot className="h-4 w-4" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white text-xs leading-relaxed'
                      : 'surface-elevated border border-hairline'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                  ) : (
                    <>
                      {msg.text ? (
                        <SimpleMarkdown content={msg.text} />
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-ink-muted">
                          <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-500" />
                          Thinking with {msg.model ?? adv.model}...
                        </div>
                      )}

                      {msg.text && (
                        <div className="mt-2.5 pt-2 border-t border-hairline flex items-center justify-between gap-3 text-[10px] text-ink-muted">
                          <span className="font-mono-tabular">
                            {msg.model}
                            {msg.totalTokens ? ` · ${msg.totalTokens.toLocaleString()} tokens` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(msg.text);
                              setCopiedId(msg.id);
                              window.setTimeout(() => setCopiedId(null), 1800);
                            }}
                            className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-500" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copy
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {msg.role === 'user' && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg surface-subtle text-ink-secondary">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={chatEndRef} />
        </div>

        {chatError && (
          <div className="mb-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-700 dark:text-amber-300">
            <span>{chatError}</span>
            <button
              type="button"
              onClick={() => handleCopyPromptForGeminiApp()}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              <Copy className="h-3 w-3" /> Copy Prompt for Gemini App
            </button>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="pt-3 border-t border-hairline flex items-end gap-2"
        >
          <textarea
            id="advisor-prompt-input"
            name="advisorPromptInput"
            aria-label="Ask Gemini Advisor about your pools and GitHub workflow"
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            placeholder={
              adv.engine === 'antigravity_cli'
                ? 'Ask via your Antigravity subscription (or drop/paste any project URL)... e.g. How can my unused Flow credits & Claude pool improve https://github.com/user/repo?'
                : 'Ask Gemini (or drop/paste any project link)... e.g. How can my unused Flow credits improve https://myproject.com?'
            }
            className="flex-1 resize-none rounded-xl border border-hairline surface-elevated px-3.5 py-2.5 text-xs text-ink focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={streaming || !draft.trim()}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white shadow-sm disabled:opacity-45 transition cursor-pointer shrink-0 ${
              adv.engine === 'antigravity_cli'
                ? 'bg-emerald-600 shadow-emerald-600/25 hover:bg-emerald-500'
                : 'bg-blue-600 shadow-blue-600/25 hover:bg-blue-500'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            {streaming
              ? adv.engine === 'antigravity_cli'
                ? 'Running agy...'
                : 'Streaming...'
              : adv.engine === 'antigravity_cli'
                ? 'Ask Antigravity'
                : 'Ask Gemini'}
          </button>
        </form>
      </section>
      )}
    </div>
  );
}
