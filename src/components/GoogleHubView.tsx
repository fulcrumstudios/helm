import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Compass, ExternalLink, RotateCcw, Search, X } from 'lucide-react';
import { GOOGLE_HUB_LINKS, HUB_CATEGORIES, type HubLinkItem } from '../data/googleHub';
import { BUILTIN_SPECS_FEED, fetchLatestSpecsFeed, type SpecsFeedPayload } from '../data/planNotices';
import type { DashboardState } from '../types/dashboard';
import { getActivePlanNotices } from '../utils/planRadar';
import { formatRelativeTime } from '../utils/resetTimers';

interface GoogleHubViewProps {
  state?: DashboardState;
  hubLastChecked: Record<string, string>;
  now: Date;
  onMarkChecked: (hubId: string) => void;
  onDismissNotice?: (noticeId: string) => void;
  onRestoreNotices?: () => void;
}

export function GoogleHubView({
  state,
  hubLastChecked,
  now,
  onMarkChecked,
  onDismissNotice,
  onRestoreNotices,
}: GoogleHubViewProps) {
  const [category, setCategory] = useState<'all' | HubLinkItem['category']>('all');
  const [query, setQuery] = useState('');
  const [specsFeed, setSpecsFeed] = useState<SpecsFeedPayload>(BUILTIN_SPECS_FEED);

  useEffect(() => {
    let cancelled = false;
    void fetchLatestSpecsFeed().then((feed) => {
      if (!cancelled) setSpecsFeed(feed);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeNotices = state
    ? getActivePlanNotices(state, specsFeed.notices, now)
    : [];
  const dismissedCount = state?.dismissedNoticeIds?.length ?? 0;

  const weekMs = 7 * 24 * 3600 * 1000;
  const checkedThisWeek = GOOGLE_HUB_LINKS.filter((item) => {
    const ts = hubLastChecked[item.id];
    return ts && now.getTime() - Date.parse(ts) <= weekMs;
  }).length;

  const filtered = GOOGLE_HUB_LINKS.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.whatToCheck.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Header & Weekly Checkup */}
      <section className="surface-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-500/12 border border-blue-500/25 text-blue-500">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-ink">Official Google AI Hub</h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Every official Google usage, credit, billing, and AI tool surface in one searchable launcher. Opening a link automatically timestamps your checkup.
            </p>
          </div>
        </div>

        <div className="sm:text-right shrink-0">
          <div className="font-mono-tabular text-sm font-bold text-ink">
            {checkedThisWeek} / {GOOGLE_HUB_LINKS.length} checked (7d)
          </div>
          <div className="text-[11px] text-ink-muted">
            Spec feed v{specsFeed.specVersion} · verified {specsFeed.lastVerified}
          </div>
        </div>
      </section>

      {/* Plan Sunset & Spec Drift Radar */}
      {(activeNotices.length > 0 || dismissedCount > 0) && (
        <section className="surface-card rounded-2xl p-4 space-y-2.5 border border-amber-500/25">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="inline-flex items-center gap-1.5 font-bold text-ink">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Plan Change &amp; Sunset Radar
            </div>
            {dismissedCount > 0 && onRestoreNotices && (
              <button
                type="button"
                onClick={onRestoreNotices}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-500 hover:underline cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" /> Restore {dismissedCount} dismissed
              </button>
            )}
          </div>

          {activeNotices.map((notice) => (
            <div
              key={notice.id}
              className="rounded-xl border border-amber-500/25 bg-amber-500/8 p-3 flex flex-wrap items-start justify-between gap-3 text-xs"
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-ink">{notice.title}</span>
                  {notice.countdownLabel && (
                    <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      {notice.countdownLabel}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-ink-secondary leading-relaxed">{notice.summary}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {notice.officialUrl && (
                  <a
                    href={notice.officialUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline surface-card px-2.5 py-1 text-[11px] font-semibold text-blue-500 hover:border-blue-500/40"
                  >
                    {notice.officialUrlLabel || 'Details'} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {onDismissNotice && (
                  <button
                    type="button"
                    onClick={() => onDismissNotice(notice.id)}
                    aria-label={`Dismiss ${notice.title}`}
                    className="rounded-lg p-1 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Search + Category Pills */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              category === 'all'
                ? 'bg-blue-600 text-white'
                : 'surface-card text-ink-secondary hover:text-ink'
            }`}
          >
            All ({GOOGLE_HUB_LINKS.length})
          </button>
          {HUB_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                category === c.id
                  ? 'bg-blue-600 text-white'
                  : 'surface-card text-ink-secondary hover:text-ink'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted" />
          <input
            id="hub-search"
            name="hubSearch"
            aria-label="Filter Google Hub pages"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter Google pages..."
            className="w-full rounded-xl surface-card pl-8 pr-3 py-1.5 text-xs text-ink focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Directory Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {filtered.map((item) => {
          const lastTs = hubLastChecked[item.id];
          const recent = Boolean(lastTs && now.getTime() - Date.parse(lastTs) <= weekMs);
          return (
            <article
              key={item.id}
              className="surface-card rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-blue-500/40 transition"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      recent
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                        : 'surface-subtle text-ink-muted'
                    }`}
                  >
                    {recent && <CheckCircle2 className="h-3 w-3" />}
                    {lastTs ? formatRelativeTime(lastTs, now) : 'Unchecked'}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary mt-1.5">{item.description}</p>
                <div className="mt-2.5 rounded-xl surface-elevated p-2.5 text-[11px] text-ink-secondary">
                  <strong className="text-ink">What to check:</strong> {item.whatToCheck}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-hairline">
                <button
                  type="button"
                  onClick={() => onMarkChecked(item.id)}
                  className="text-[11px] font-medium text-ink-muted hover:text-emerald-500 cursor-pointer"
                >
                  Mark checked
                </button>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => onMarkChecked(item.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600/12 border border-blue-500/25 px-3 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-600/20 transition"
                >
                  Open Page
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
