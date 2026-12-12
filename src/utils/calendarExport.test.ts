import { describe, expect, it } from 'vitest';
import { buildDemoUltraState } from '../data/plans';
import { buildPoolDeckIcsCalendar } from './calendarExport';

describe('buildPoolDeckIcsCalendar', () => {
  it('generates valid RFC 5545 VCALENDAR with monthly claim, Flow sweep, and active tranche expiry events', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const state = buildDemoUltraState(now);
    const { icsContent, eventCount } = buildPoolDeckIcsCalendar(state, now);

    expect(icsContent).toContain('BEGIN:VCALENDAR');
    expect(icsContent).toContain('END:VCALENDAR');
    expect(icsContent).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=18');
    expect(icsContent).toContain('Claim $100 Google AI Studio / Cloud Credit');
    expect(icsContent).toContain('Spend Expiring Google Flow Credits');
    expect(icsContent).toContain('Expiring Google Cloud Credit');
    expect(eventCount).toBeGreaterThanOrEqual(4);
  });
});
