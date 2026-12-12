import type { PoolState } from '../types/dashboard';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

export function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

export function clampBillingDate(year: number, monthIndex0: number, billingDay: number): Date {
  const safeDay = Math.min(Math.max(1, Math.round(billingDay)), daysInMonth(year, monthIndex0));
  return new Date(year, monthIndex0, safeDay, 0, 0, 0, 0);
}

/**
 * Returns the next local-time midnight matching `billingDayOfMonth` strictly after `now`.
 */
export function computeNextBillingReset(billingDayOfMonth: number, now: Date = new Date()): Date {
  const y = now.getFullYear();
  const m = now.getMonth();
  const thisMonthCandidate = clampBillingDate(y, m, billingDayOfMonth);
  if (thisMonthCandidate.getTime() > now.getTime()) {
    return thisMonthCandidate;
  }
  const nextMonthDate = new Date(y, m + 1, 1);
  return clampBillingDate(nextMonthDate.getFullYear(), nextMonthDate.getMonth(), billingDayOfMonth);
}

/**
 * Returns the most recent local-time midnight matching `billingDayOfMonth` at or before `now`.
 */
export function computeMostRecentBillingAnchor(
  billingDayOfMonth: number,
  now: Date = new Date()
): Date {
  const y = now.getFullYear();
  const m = now.getMonth();
  const thisMonthCandidate = clampBillingDate(y, m, billingDayOfMonth);
  if (thisMonthCandidate.getTime() <= now.getTime()) {
    return thisMonthCandidate;
  }
  const prevMonthDate = new Date(y, m - 1, 1);
  return clampBillingDate(prevMonthDate.getFullYear(), prevMonthDate.getMonth(), billingDayOfMonth);
}

export function computeNextRollingReset(
  windowStartedAtIso: string | null,
  windowHours: number
): Date | null {
  if (!windowStartedAtIso || windowHours <= 0) return null;
  const startMs = Date.parse(windowStartedAtIso);
  if (Number.isNaN(startMs)) return null;
  return new Date(startMs + windowHours * HOUR_MS);
}

export function computeNextWeeklyReset(weeklyAnchorIso: string, now: Date = new Date()): Date {
  const anchorMs = Date.parse(weeklyAnchorIso);
  if (Number.isNaN(anchorMs)) {
    return new Date(now.getTime() + WEEK_MS);
  }
  if (anchorMs + WEEK_MS > now.getTime()) {
    return new Date(anchorMs + WEEK_MS);
  }
  const elapsedWeeks = Math.floor((now.getTime() - anchorMs) / WEEK_MS) + 1;
  return new Date(anchorMs + elapsedWeeks * WEEK_MS);
}

export function computeNextDailyUtcReset(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0)
  );
}

export function computeMostRecentDailyUtcAnchor(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );
}

export interface PoolResetInfo {
  primaryResetAt: Date | null;
  primaryLabel: string;
  secondaryResetAt: Date | null;
  secondaryLabel: string | null;
}

export function getPoolResetInfo(
  pool: PoolState,
  billingDayOfMonth: number,
  now: Date = new Date()
): PoolResetInfo {
  switch (pool.cadence) {
    case 'rolling_5h_weekly': {
      const exactPrimaryMs = pool.exactPrimaryResetAt ? Date.parse(pool.exactPrimaryResetAt) : NaN;
      const rolling =
        !Number.isNaN(exactPrimaryMs) && exactPrimaryMs > now.getTime()
          ? new Date(exactPrimaryMs)
          : computeNextRollingReset(pool.windowStartedAt, pool.rollingWindowHours || 5);

      const exactWeeklyMs = pool.exactWeeklyResetAt ? Date.parse(pool.exactWeeklyResetAt) : NaN;
      const isAgyIdleWeekly =
        (pool.verifiedSource === 'agy_cli_live' || pool.verifiedSource === 'agy_cli_paste') &&
        !pool.exactWeeklyResetAt &&
        pool.weeklyRemainingPct >= 100;
      const weekly = !Number.isNaN(exactWeeklyMs) && exactWeeklyMs > now.getTime()
        ? new Date(exactWeeklyMs)
        : isAgyIdleWeekly
          ? null
          : computeNextWeeklyReset(pool.weeklyAnchorAt, now);

      return {
        primaryResetAt: rolling,
        primaryLabel: rolling ? '5h refill' : '5h window idle',
        secondaryResetAt: weekly,
        secondaryLabel: weekly ? 'Weekly cap reset' : null,
      };
    }
    case 'weekly_only': {
      const exactWeeklyMs = pool.exactWeeklyResetAt ? Date.parse(pool.exactWeeklyResetAt) : NaN;
      const weekly =
        !Number.isNaN(exactWeeklyMs) && exactWeeklyMs > now.getTime()
          ? new Date(exactWeeklyMs)
          : computeNextWeeklyReset(pool.weeklyAnchorAt, now);
      return {
        primaryResetAt: weekly,
        primaryLabel: 'Weekly refill',
        secondaryResetAt: null,
        secondaryLabel: null,
      };
    }
    case 'rolling_24h': {
      const rolling = computeNextRollingReset(pool.windowStartedAt, pool.rollingWindowHours || 24);
      return {
        primaryResetAt: rolling,
        primaryLabel: rolling ? '24h rolling reset' : '24h window idle',
        secondaryResetAt: null,
        secondaryLabel: null,
      };
    }
    case 'daily_utc': {
      return {
        primaryResetAt: computeNextDailyUtcReset(now),
        primaryLabel: 'Daily UTC reset',
        secondaryResetAt: null,
        secondaryLabel: null,
      };
    }
    case 'monthly_billing': {
      return {
        primaryResetAt: computeNextBillingReset(billingDayOfMonth, now),
        primaryLabel: 'Monthly billing reset',
        secondaryResetAt: null,
        secondaryLabel: null,
      };
    }
    case 'monthly_accumulating_12m': {
      return {
        primaryResetAt: computeNextBillingReset(billingDayOfMonth, now),
        primaryLabel: 'Next monthly grant',
        secondaryResetAt: null,
        secondaryLabel: '12-month FIFO expiry',
      };
    }
    case 'pay_as_you_go':
      return {
        primaryResetAt: null,
        primaryLabel: 'No periodic wipe',
        secondaryResetAt: null,
        secondaryLabel: null,
      };
    case 'persistent':
    default:
      return {
        primaryResetAt: null,
        primaryLabel: 'Persistent quota',
        secondaryResetAt: null,
        secondaryLabel: null,
      };
  }
}

export interface AutoResetResult {
  pools: Record<string, PoolState>;
  changed: boolean;
  resetEvents: Array<{ poolId: string; poolName: string; reason: string }>;
}

/**
 * Evaluates all pools against `now` and refills any windows/cycles whose reset boundary has passed.
 */
export function evaluatePoolAutoResets(
  pools: Record<string, PoolState>,
  billingDayOfMonth: number,
  now: Date = new Date()
): AutoResetResult {
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const recentDailyUtc = computeMostRecentDailyUtcAnchor(now);
  const recentBillingAnchor = computeMostRecentBillingAnchor(billingDayOfMonth, now);

  let changed = false;
  const resetEvents: AutoResetResult['resetEvents'] = [];
  const nextPools: Record<string, PoolState> = { ...pools };

  for (const [id, pool] of Object.entries(pools)) {
    let updated = pool;

    if (pool.cadence === 'rolling_5h_weekly') {
      const exactWeeklyMs = pool.exactWeeklyResetAt ? Date.parse(pool.exactWeeklyResetAt) : NaN;
      const exactPrimaryMs = pool.exactPrimaryResetAt ? Date.parse(pool.exactPrimaryResetAt) : NaN;
      const weeklyAnchorMs = Date.parse(pool.weeklyAnchorAt);

      if (!Number.isNaN(exactWeeklyMs) && nowMs >= exactWeeklyMs) {
        updated = {
          ...updated,
          primaryRemainingPct: 100,
          weeklyRemainingPct: 100,
          windowStartedAt: null,
          exactPrimaryResetAt: null,
          exactWeeklyResetAt: null,
          weeklyAnchorAt: nowIso,
          lastResetAt: nowIso,
          lastUpdatedAt: nowIso,
        };
        changed = true;
        resetEvents.push({ poolId: id, poolName: pool.name, reason: 'Weekly ceiling reset' });
      } else if (Number.isNaN(exactWeeklyMs) && !Number.isNaN(weeklyAnchorMs) && nowMs >= weeklyAnchorMs + WEEK_MS) {
        const weeksPassed = Math.floor((nowMs - weeklyAnchorMs) / WEEK_MS);
        const newAnchor = new Date(weeklyAnchorMs + weeksPassed * WEEK_MS).toISOString();
        updated = {
          ...updated,
          primaryRemainingPct: 100,
          weeklyRemainingPct: 100,
          windowStartedAt: null,
          exactPrimaryResetAt: null,
          exactWeeklyResetAt: null,
          weeklyAnchorAt: newAnchor,
          lastResetAt: nowIso,
          lastUpdatedAt: nowIso,
        };
        changed = true;
        resetEvents.push({ poolId: id, poolName: pool.name, reason: 'Weekly ceiling reset' });
      } else if (!Number.isNaN(exactPrimaryMs) && nowMs >= exactPrimaryMs) {
        // Exact Google 5h bucket refills to 100% as long as weekly headroom > 0
        const refilledPct = updated.weeklyRemainingPct > 0 ? 100 : 0;
        updated = {
          ...updated,
          primaryRemainingPct: refilledPct,
          windowStartedAt: null,
          exactPrimaryResetAt: null,
          lastResetAt: nowIso,
          lastUpdatedAt: nowIso,
        };
        changed = true;
        resetEvents.push({ poolId: id, poolName: pool.name, reason: '5-hour window refilled' });
      } else if (pool.windowStartedAt && Number.isNaN(exactPrimaryMs)) {
        const rollingReset = computeNextRollingReset(
          pool.windowStartedAt,
          pool.rollingWindowHours || 5
        );
        if (rollingReset && nowMs >= rollingReset.getTime()) {
          // 5h window refills up to whatever weekly cap headroom remains
          const refilledPct = Math.min(100, Math.max(0, updated.weeklyRemainingPct));
          updated = {
            ...updated,
            primaryRemainingPct: refilledPct,
            windowStartedAt: null,
            lastResetAt: nowIso,
            lastUpdatedAt: nowIso,
          };
          changed = true;
          resetEvents.push({ poolId: id, poolName: pool.name, reason: '5-hour window refilled' });
        }
      }
    } else if (pool.cadence === 'weekly_only') {
      const exactWeeklyMs = pool.exactWeeklyResetAt ? Date.parse(pool.exactWeeklyResetAt) : NaN;
      const weeklyAnchorMs = Date.parse(pool.weeklyAnchorAt);
      if (!Number.isNaN(exactWeeklyMs) && nowMs >= exactWeeklyMs) {
        updated = {
          ...updated,
          primaryRemainingPct: 100,
          weeklyRemainingPct: 100,
          exactWeeklyResetAt: null,
          weeklyAnchorAt: nowIso,
          lastResetAt: nowIso,
          lastUpdatedAt: nowIso,
        };
        changed = true;
        resetEvents.push({ poolId: id, poolName: pool.name, reason: 'Weekly quota refilled' });
      } else if (Number.isNaN(exactWeeklyMs) && !Number.isNaN(weeklyAnchorMs) && nowMs >= weeklyAnchorMs + WEEK_MS) {
        const weeksPassed = Math.floor((nowMs - weeklyAnchorMs) / WEEK_MS);
        const newAnchor = new Date(weeklyAnchorMs + weeksPassed * WEEK_MS).toISOString();
        updated = {
          ...updated,
          primaryRemainingPct: 100,
          weeklyRemainingPct: 100,
          weeklyAnchorAt: newAnchor,
          lastResetAt: nowIso,
          lastUpdatedAt: nowIso,
        };
        changed = true;
        resetEvents.push({ poolId: id, poolName: pool.name, reason: 'Weekly quota refilled' });
      }
    } else if (pool.cadence === 'rolling_24h') {
      if (pool.windowStartedAt) {
        const rollingReset = computeNextRollingReset(
          pool.windowStartedAt,
          pool.rollingWindowHours || 24
        );
        if (rollingReset && nowMs >= rollingReset.getTime()) {
          updated = {
            ...updated,
            used: 0,
            windowStartedAt: null,
            lastResetAt: nowIso,
            lastUpdatedAt: nowIso,
          };
          changed = true;
          resetEvents.push({ poolId: id, poolName: pool.name, reason: '24-hour task window reset' });
        }
      }
    } else if (pool.cadence === 'daily_utc') {
      const lastResetMs = Date.parse(pool.lastResetAt);
      if (!Number.isNaN(lastResetMs) && lastResetMs < recentDailyUtc.getTime() && pool.used > 0) {
        updated = {
          ...updated,
          used: 0,
          lastResetAt: recentDailyUtc.toISOString(),
          lastUpdatedAt: nowIso,
        };
        changed = true;
        resetEvents.push({ poolId: id, poolName: pool.name, reason: 'Daily UTC quota reset' });
      }
    } else if (pool.cadence === 'monthly_billing') {
      const lastResetMs = Date.parse(pool.lastResetAt);
      if (
        !Number.isNaN(lastResetMs) &&
        lastResetMs < recentBillingAnchor.getTime() &&
        pool.used > 0
      ) {
        updated = {
          ...updated,
          used: 0,
          lastResetAt: recentBillingAnchor.toISOString(),
          lastUpdatedAt: nowIso,
        };
        changed = true;
        resetEvents.push({
          poolId: id,
          poolName: pool.name,
          reason: 'Monthly billing cycle refilled',
        });
      }
    }

    if (updated !== pool) {
      nextPools[id] = updated;
    }
  }

  return { pools: nextPools, changed, resetEvents };
}

export function formatCountdown(msRemaining: number, compact = false): string {
  if (msRemaining <= 0) return 'Ready';
  const totalSec = Math.floor(msRemaining / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (days >= 1) {
    return compact ? `${days}d ${hours}h` : `${days}d ${hours}h ${minutes}m`;
  }
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return compact ? `${hh}:${mm}` : `${hh}:${mm}:${ss}`;
}

export function formatGb(gb: number): string {
  if (gb >= 1024) {
    const tb = gb / 1024;
    return `${tb >= 10 ? tb.toFixed(1) : tb.toFixed(2)} TB`;
  }
  return `${Math.round(gb * 10) / 10} GB`;
}

export function formatRelativeTime(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return 'Never';
  const ms = now.getTime() - Date.parse(iso);
  if (Number.isNaN(ms)) return 'Never';
  if (ms < 60_000) return 'Just now';
  if (ms < 3600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < DAY_MS) return `${Math.floor(ms / 3600_000)}h ago`;
  return `${Math.floor(ms / DAY_MS)}d ago`;
}
