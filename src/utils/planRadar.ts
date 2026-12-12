import { BUILTIN_SPECS_FEED, type PlanNotice } from '../data/planNotices';
import type { DashboardState } from '../types/dashboard';

export interface ActivePlanNotice extends PlanNotice {
  daysUntilEffective: number | null;
  isPastEffective: boolean;
  countdownLabel: string | null;
}

function parseEffectiveEndMs(dateStr?: string): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const ms = Date.parse(`${dateStr}T23:59:59Z`);
  return Number.isNaN(ms) ? null : ms;
}

export function enrichPlanNotice(notice: PlanNotice, now: Date = new Date()): ActivePlanNotice {
  const effMs = parseEffectiveEndMs(notice.effectiveDate);
  if (effMs === null) {
    return {
      ...notice,
      daysUntilEffective: null,
      isPastEffective: false,
      countdownLabel: null,
    };
  }
  const diffMs = effMs - now.getTime();
  const isPastEffective = diffMs < 0;
  const days = Math.ceil(diffMs / (24 * 3600 * 1000));
  const countdownLabel = isPastEffective
    ? notice.severity === 'sunset'
      ? 'Sunset active'
      : 'Active now'
    : days === 0
      ? 'Effective today'
      : `${days}d left (${notice.effectiveDate})`;
  return {
    ...notice,
    daysUntilEffective: isPastEffective ? 0 : days,
    isPastEffective,
    countdownLabel,
  };
}

/**
 * Returns non-dismissed notices relevant to the user's visible pools/tier.
 */
export function getActivePlanNotices(
  state: DashboardState,
  notices: PlanNotice[] = BUILTIN_SPECS_FEED.notices,
  now: Date = new Date()
): ActivePlanNotice[] {
  const dismissed = new Set(state.dismissedNoticeIds ?? []);
  const result: ActivePlanNotice[] = [];

  for (const notice of notices) {
    if (dismissed.has(notice.id)) continue;
    if (notice.affectedPoolId) {
      const pool = state.pools[notice.affectedPoolId];
      if (!pool || !pool.visible) continue;
    }
    result.push(enrichPlanNotice(notice, now));
  }

  return result;
}

export function getPoolSunsetNotice(
  poolId: string,
  notices: PlanNotice[] = BUILTIN_SPECS_FEED.notices,
  now: Date = new Date()
): ActivePlanNotice | null {
  const match = notices.find(
    (n) => n.severity === 'sunset' && n.affectedPoolId === poolId
  );
  if (!match) return null;
  return enrichPlanNotice(match, now);
}

export function isPoolSunsetPast(
  poolId: string,
  notices: PlanNotice[] = BUILTIN_SPECS_FEED.notices,
  now: Date = new Date()
): boolean {
  const notice = getPoolSunsetNotice(poolId, notices, now);
  return Boolean(notice?.isPastEffective);
}
