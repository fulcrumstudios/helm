import { ExternalLink, ShieldAlert, User, UserPlus, Users } from 'lucide-react';
import type { DashboardState, FamilySeatTracker } from '../types/dashboard';
import { analyzeFamilyGroupValue } from '../utils/familyValue';

interface FamilySeatCoordinatorCardProps {
  state: DashboardState;
  onUpdateSeats: (patch: Partial<FamilySeatTracker>) => void;
}

export function FamilySeatCoordinatorCard({
  state,
  onUpdateSeats,
}: FamilySeatCoordinatorCardProps) {
  const analysis = analyzeFamilyGroupValue(state);

  return (
    <section className="surface-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="h-4.5 w-4.5 text-violet-500" />
            <h3 className="text-sm sm:text-base font-bold text-ink">
              Family Seat Value Tracker &amp; Shared-Pool Coordinator
            </h3>
            {analysis.hasYoutubeFamily && (
              <span className="rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                Includes YouTube Premium Family
              </span>
            )}
          </div>
          <p className="text-xs text-ink-secondary max-w-2xl">{analysis.headlineTip}</p>
        </div>

        <a
          href="https://families.google.com/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border border-hairline surface-elevated px-3 py-1.5 text-xs font-semibold text-blue-500 hover:border-blue-500/40 shrink-0"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Manage Family Group
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {/* Interactive 6-Seat Slot Bar */}
      {analysis.supportsFamilySharing && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {Array.from({ length: analysis.totalSeats }, (_, idx) => {
              const seatNum = idx + 1;
              const filled = seatNum <= analysis.filledSeats;
              const isManager = seatNum === 1;
              return (
                <button
                  key={seatNum}
                  type="button"
                  onClick={() =>
                    onUpdateSeats({
                      filledSeats: seatNum,
                      youtubeSeatsFilled: seatNum,
                    })
                  }
                  aria-label={`Set ${seatNum} of ${analysis.totalSeats} family seats filled`}
                  className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                    filled
                      ? 'border-violet-500/40 bg-violet-500/12 text-ink'
                      : 'border-dashed border-hairline surface-elevated text-ink-muted hover:border-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <User
                      className={`h-3.5 w-3.5 ${
                        filled ? 'text-violet-500' : 'text-ink-muted opacity-60'
                      }`}
                    />
                    <span className="font-mono-tabular text-[10px] font-bold">
                      {isManager ? 'Mgr' : `#${seatNum}`}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold mt-1">
                    {isManager ? 'You' : filled ? 'Filled' : 'Open Seat'}
                  </div>
                  <div className="text-[9.5px] text-ink-muted">
                    {isManager
                      ? 'Plan owner'
                      : filled
                        ? `~$${Math.round(analysis.perExtraSeatMonthlyValueUsd)}/mo`
                        : 'Click to fill'}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Active Household Seats
              </div>
              <div className="font-mono-tabular text-lg font-extrabold text-ink mt-0.5">
                {analysis.filledSeats} / {analysis.totalSeats}
              </div>
              <div className="text-[10px] text-ink-muted">
                {analysis.openSeats} open seat{analysis.openSeats === 1 ? '' : 's'} remaining
              </div>
            </div>

            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Extra-Seat Value Captured
              </div>
              <div className="font-mono-tabular text-lg font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                ${analysis.capturedExtraHouseholdValueUsd.toFixed(0)}/mo
              </div>
              <div className="text-[10px] text-ink-muted">
                ~${analysis.perExtraSeatMonthlyValueUsd.toFixed(2)}/mo per added member
              </div>
            </div>

            <div className="rounded-xl surface-elevated p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Unclaimed Open-Seat Value
              </div>
              <div className="font-mono-tabular text-lg font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
                ${analysis.unclaimedOpenSeatValueUsd.toFixed(0)}/mo
              </div>
              <div className="text-[10px] text-ink-muted">
                ${Math.round(analysis.unclaimedOpenSeatValueUsd * 12).toLocaleString()}/yr household
                upside
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shared vs Individual Pool Split Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/6 p-3 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            Shared Across Whole Family (Coordinate Heavy Runs)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {analysis.sharedPoolNames.map((name) => (
              <span
                key={name}
                className="rounded-md surface-card border border-hairline px-2 py-0.5 text-[11px] font-semibold text-ink"
              >
                {name}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/6 p-3 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
            <User className="h-3.5 w-3.5" />
            Individual Per Member (Private 5h / Daily Quotas)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {analysis.individualPoolNames.map((name) => (
              <span
                key={name}
                className="rounded-md surface-card border border-hairline px-2 py-0.5 text-[11px] font-semibold text-ink"
              >
                {name}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
