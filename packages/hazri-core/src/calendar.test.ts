import { describe, expect, it } from 'vitest';
import { closesNextDay, shopDay } from './calendar.ts';

const late = [{ effective_from: '2026-01-01', weekly_off: [], opens: '18:00', closes: '02:00' }];
const usual = [{ effective_from: '2026-01-01', weekly_off: [], opens: '10:00', closes: '22:00' }];
/** An instant at this IST date and time. */
const ist = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);

describe('shop day', () => {
  it('knows a shop that closes the next morning', () => {
    expect(closesNextDay(late[0]!)).toBe(true);
    expect(closesNextDay(usual[0]!)).toBe(false);
  });

  it('stays on yesterday after midnight until the shop closes', () => {
    expect(shopDay(late, ist('2026-12-19', '00:45'))).toBe('2026-12-18');
    expect(shopDay(late, ist('2026-12-19', '01:59'))).toBe('2026-12-18');
    expect(shopDay(late, ist('2026-12-19', '02:00'))).toBe('2026-12-19');
    expect(shopDay(late, ist('2026-12-19', '19:00'))).toBe('2026-12-19');
  });

  it('is the calendar date for a shop that closes the same day', () => {
    expect(shopDay(usual, ist('2026-12-19', '00:45'))).toBe('2026-12-19');
  });
});
