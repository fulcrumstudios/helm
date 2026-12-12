import { useEffect, useState } from 'react';
import { History, Plus, Trash2, X, Zap } from 'lucide-react';
import type { PoolState, UsageLogEntry } from '../types/dashboard';
import { formatRelativeTime } from '../utils/resetTimers';

interface QuickLogModalProps {
  open: boolean;
  pools: PoolState[];
  logs: UsageLogEntry[];
  now: Date;
  onClose: () => void;
  onQuickAction: (poolId: string, delta: number, label: string) => void;
  onDeleteLog: (logId: string) => void;
  onClearLogs: () => void;
}

export function QuickLogModal({
  open,
  pools,
  logs,
  now,
  onClose,
  onQuickAction,
  onDeleteLog,
  onClearLogs,
}: QuickLogModalProps) {
  const loggablePools = pools.filter((p) => p.visible && p.metering !== 'entitlement');
  const [selectedPoolId, setSelectedPoolId] = useState<string>(
    loggablePools[0]?.id ?? 'gemini-app'
  );
  const [customAmount, setCustomAmount] = useState<string>('');
  const [customNote, setCustomNote] = useState<string>('');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
    }
  }, [open]);

  if (!open) return null;

  const activePool =
    loggablePools.find((p) => p.id === selectedPoolId) ?? loggablePools[0];

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePool) return;
    const val = Number.parseFloat(customAmount);
    if (Number.isNaN(val) || val <= 0) return;
    const label =
      customNote.trim() ||
      `Logged ${val} ${activePool.unit}`;
    onQuickAction(activePool.id, val, label);
    setCustomAmount('');
    setCustomNote('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Log Usage"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="surface-card w-full max-w-2xl rounded-3xl p-5 sm:p-6 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/15 text-blue-500">
              <Zap className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">Quick Log Usage</h2>
              <p className="text-xs text-ink-muted">
                Tip: press <kbd className="rounded border border-hairline px-1.5 py-0.5 font-mono-tabular text-[10px]">Q</kbd> anywhere to open
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Log"
            className="rounded-xl p-2 text-ink-muted hover:text-ink surface-elevated cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Pool selector pills */}
        <div className="flex flex-wrap gap-1.5 mb-4">
          {loggablePools.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedPoolId(p.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                activePool?.id === p.id
                  ? 'bg-blue-600 text-white'
                  : 'surface-elevated text-ink-secondary hover:text-ink'
              }`}
            >
              {p.shortName}
            </button>
          ))}
        </div>

        {activePool && (
          <div className="rounded-2xl surface-elevated p-4 mb-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-ink">{activePool.name}</span>
              <span className="text-[11px] text-ink-muted">{activePool.tierHighlight}</span>
            </div>

            {activePool.quickActions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {activePool.quickActions.map((qa) => (
                  <button
                    key={qa.id}
                    type="button"
                    onClick={() => onQuickAction(activePool.id, qa.delta, qa.label)}
                    className="rounded-xl border border-hairline surface-card px-3 py-1.5 text-xs font-semibold text-ink hover:border-blue-500/60 active:scale-[0.98] transition cursor-pointer"
                  >
                    {qa.label}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleCustomSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-hairline">
              <input
                id="quicklog-amount"
                name="quicklogAmount"
                aria-label="Custom usage amount"
                type="number"
                step="any"
                min="0"
                placeholder={`Amount (${activePool.unit})`}
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                className="sm:col-span-4 rounded-xl border border-hairline bg-transparent px-3 py-1.5 font-mono-tabular text-xs text-ink focus:border-blue-500 focus:outline-none"
              />
              <input
                id="quicklog-note"
                name="quicklogNote"
                aria-label="Custom usage label"
                type="text"
                placeholder="Label (optional, e.g., Veo trailer scene)"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                className="sm:col-span-5 rounded-xl border border-hairline bg-transparent px-3 py-1.5 text-xs text-ink focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                className="sm:col-span-3 inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Log
              </button>
            </form>
          </div>
        )}

        {/* Recent Activity Feed */}
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
            <History className="h-3.5 w-3.5" />
            Recent Activity ({logs.length})
          </div>
          {logs.length > 0 &&
            (!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-[11px] text-ink-muted hover:text-rose-400 cursor-pointer"
              >
                Clear history
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-[11px]">
                <span className="text-rose-500 font-semibold">Clear all logs?</span>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearLogs();
                    setConfirmClear(false);
                  }}
                  className="rounded bg-rose-600 px-2 py-0.5 font-bold text-white hover:bg-rose-500 cursor-pointer"
                >
                  Confirm
                </button>
              </div>
            ))}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 min-h-[120px]">
          {logs.length === 0 ? (
            <div className="rounded-xl surface-elevated p-6 text-center text-xs text-ink-muted">
              No logged activity yet. Click any preset above to record usage.
            </div>
          ) : (
            logs.slice(0, 20).map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-2 rounded-xl surface-elevated px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-ink">{entry.poolName}</span>
                  <span className="mx-1.5 text-ink-muted">·</span>
                  <span className="text-ink-secondary">{entry.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-tabular text-[11px] text-ink-muted">
                    {formatRelativeTime(entry.timestamp, now)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteLog(entry.id)}
                    aria-label="Delete log entry"
                    className="text-ink-muted hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
