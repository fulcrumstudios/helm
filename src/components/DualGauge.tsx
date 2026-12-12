import type { AccentTone } from '../types/dashboard';
import { ACCENT_STYLES, healthColorHex } from './ui/AccentStyles';

interface DualGaugeProps {
  primaryRemainingPct: number;
  weeklyRemainingPct: number;
  isWeeklyOnly: boolean;
  accent: AccentTone;
}

export function DualGauge({
  primaryRemainingPct,
  weeklyRemainingPct,
  isWeeklyOnly,
  accent,
}: DualGaugeProps) {
  const styles = ACCENT_STYLES[accent];
  const outerR = 38;
  const innerR = 29;
  const outerC = 2 * Math.PI * outerR;
  const innerC = 2 * Math.PI * innerR;

  const clampedPrimary = Math.min(100, Math.max(0, primaryRemainingPct));
  const clampedWeekly = Math.min(100, Math.max(0, weeklyRemainingPct));

  const outerOffset = outerC * (1 - clampedPrimary / 100);
  const innerOffset = innerC * (1 - clampedWeekly / 100);

  const primaryStroke = healthColorHex(clampedPrimary, styles.hex);
  const weeklyStroke = healthColorHex(clampedWeekly, '#94A3B8');

  return (
    <div className="flex items-center gap-4">
      <div className="relative h-[92px] w-[92px] shrink-0">
        <svg viewBox="0 0 92 92" className="h-full w-full -rotate-90">
          {/* Outer track (5h window or weekly) */}
          <circle
            cx="46"
            cy="46"
            r={outerR}
            fill="none"
            stroke="currentColor"
            className="text-slate-200 dark:text-slate-800"
            strokeWidth="6"
          />
          <circle
            cx="46"
            cy="46"
            r={outerR}
            fill="none"
            stroke={primaryStroke}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={outerC}
            strokeDashoffset={outerOffset}
            className="transition-all duration-300"
          />

          {/* Inner track (weekly cap when dual-layered) */}
          {!isWeeklyOnly && (
            <>
              <circle
                cx="46"
                cy="46"
                r={innerR}
                fill="none"
                stroke="currentColor"
                className="text-slate-200/80 dark:text-slate-800/90"
                strokeWidth="4.5"
              />
              <circle
                cx="46"
                cy="46"
                r={innerR}
                fill="none"
                stroke={weeklyStroke}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={innerC}
                strokeDashoffset={innerOffset}
                className="transition-all duration-300"
              />
            </>
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono-tabular text-[15px] font-bold text-ink leading-none">
            {clampedPrimary}%
          </span>
          <span className="mt-1 text-[9px] font-semibold uppercase tracking-wider text-ink-muted">
            {isWeeklyOnly ? 'week' : '5h left'}
          </span>
        </div>
      </div>

      <div className="flex-1 space-y-2.5 min-w-0">
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-medium text-ink-secondary">
              {isWeeklyOnly ? 'Weekly Allowance' : '5-Hour Window'}
            </span>
            <span className="font-mono-tabular font-semibold text-ink">
              {clampedPrimary}% left
            </span>
          </div>
          <div className="h-2 w-full rounded-full surface-subtle overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${clampedPrimary}%`, backgroundColor: primaryStroke }}
            />
          </div>
        </div>

        {!isWeeklyOnly && (
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-medium text-ink-secondary">Weekly Ceiling</span>
              <span className="font-mono-tabular font-semibold text-ink">
                {clampedWeekly}% left
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full surface-subtle overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${clampedWeekly}%`, backgroundColor: weeklyStroke }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
