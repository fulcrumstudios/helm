import { GOOGLE_CLAIM_CREDITS_URL, PLAN_TIERS } from '../data/plans';
import type { DashboardState } from '../types/dashboard';
import { computeCreditSummary } from './creditLedger';
import { computeNextBillingReset } from './resetTimers';

function formatIcsDateOnly(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function formatIcsUtcStamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 3600 * 1000);
}

/**
 * Generates an RFC 5545 `.ics` calendar file compatible with Google Calendar, Apple Calendar,
 * and Outlook containing recurring reminders for:
 * 1. Monthly AI Studio / Cloud Credit claim day ($10 / $40 / $100)
 * 2. Monthly Google Flow use-it-or-refresh warning (3 days before billing reset)
 * 3. One-time 30-day expiry warnings for every active 12-month Cloud Credit tranche
 */
export function buildPoolDeckIcsCalendar(
  state: DashboardState,
  now: Date = new Date()
): { icsContent: string; eventCount: number } {
  const spec = PLAN_TIERS[state.selectedTier];
  const dtStamp = formatIcsUtcStamp(now);
  const nextBilling = computeNextBillingReset(state.billingDayOfMonth, now);
  const safeMonthlyDay = Math.min(28, Math.max(1, state.billingDayOfMonth));
  const events: string[] = [];

  // Event 1: Recurring Monthly Cloud / AI Studio Credit Claim
  if (spec.cloudMonthlyCreditUsd > 0) {
    const startStr = formatIcsDateOnly(nextBilling);
    const endStr = formatIcsDateOnly(addDays(nextBilling, 1));
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:pooldeck-claim-cloud-${state.selectedTier}@pooldeck.local`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${startStr}`,
        `DTEND;VALUE=DATE:${endStr}`,
        `RRULE:FREQ=MONTHLY;BYMONTHDAY=${safeMonthlyDay}`,
        `SUMMARY:${escapeIcsText(`Claim $${spec.cloudMonthlyCreditUsd} Google AI Studio / Cloud Credit`)}`,
        `DESCRIPTION:${escapeIcsText(
          `Your ${spec.name} plan includes $${spec.cloudMonthlyCreditUsd}/mo in stacking 12-month AI Studio / Cloud credits. Claim here: ${GOOGLE_CLAIM_CREDITS_URL}`
        )}`,
        `URL:${GOOGLE_CLAIM_CREDITS_URL}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:-PT0M',
        `DESCRIPTION:${escapeIcsText(`Claim $${spec.cloudMonthlyCreditUsd} Google AI Studio credit today`)}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  // Event 2: Recurring 3-Day Pre-Reset Google Flow Credit Sweep
  if (spec.flowMonthlyCredits > 0) {
    let sweepDate = addDays(nextBilling, -3);
    if (sweepDate.getTime() < now.getTime()) {
      sweepDate = addDays(new Date(nextBilling.getFullYear(), nextBilling.getMonth() + 1, safeMonthlyDay), -3);
    }
    const sweepDay = Math.min(28, Math.max(1, sweepDate.getDate()));
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:pooldeck-flow-sweep-${state.selectedTier}@pooldeck.local`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${formatIcsDateOnly(sweepDate)}`,
        `DTEND;VALUE=DATE:${formatIcsDateOnly(addDays(sweepDate, 1))}`,
        `RRULE:FREQ=MONTHLY;BYMONTHDAY=${sweepDay}`,
        `SUMMARY:${escapeIcsText(`Spend Expiring Google Flow Credits (${spec.flowMonthlyCredits.toLocaleString()}/mo)`)}`,
        `DESCRIPTION:${escapeIcsText(
          'Monthly Google Flow credits reset in 3 days instead of stacking indefinitely. Batch Veo clips, Nano Banana 3 Studio visuals, or Whisk remixes at https://labs.google/fx/tools/flow'
        )}`,
        'URL:https://labs.google/fx/tools/flow',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  // Event 3+: Individual 30-Day Expiry Warnings for Active 12-Month Cloud Credit Tranches
  const vault = computeCreditSummary(state.creditTranches, now);
  for (const tranche of vault.trancheViews) {
    if (tranche.status === 'expired' || tranche.remainingUsd <= 0) continue;
    const expiryDate = new Date(tranche.expiresAt);
    let alertDate = addDays(expiryDate, -30);
    if (alertDate.getTime() < now.getTime()) {
      alertDate = addDays(now, 1);
    }
    events.push(
      [
        'BEGIN:VEVENT',
        `UID:pooldeck-tranche-${tranche.id}@pooldeck.local`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${formatIcsDateOnly(alertDate)}`,
        `DTEND;VALUE=DATE:${formatIcsDateOnly(addDays(alertDate, 1))}`,
        `SUMMARY:${escapeIcsText(`Use $${tranche.remainingUsd.toFixed(0)} Expiring Google Cloud Credit (${tranche.grantMonth})`)}`,
        `DESCRIPTION:${escapeIcsText(
          `Your ${tranche.grantMonth} AI Studio / Cloud credit tranche ($${tranche.remainingUsd.toFixed(2)} remaining) expires on ${tranche.expiresAt.slice(0, 10)}. Burn it on Gemini API scripts, evals, TTS, or Vertex AI before expiry.`
        )}`,
        'URL:https://console.cloud.google.com/billing',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PoolDeck//Google AI Subscription Reminders//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:PoolDeck Google AI Reminders',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');

  return { icsContent, eventCount: events.length };
}

export function downloadIcsFile(
  icsContent: string,
  filename = 'pooldeck-google-ai-reminders.ics'
): void {
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
