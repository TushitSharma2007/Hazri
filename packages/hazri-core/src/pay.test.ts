// Spec §7.2 worked examples. Ravi earns ₹15,000; December 2026 has 31 days.
import { describe, expect, it } from 'vitest';
import { formatHm, istDate, istMinutes, monthDates, weekday } from './time.ts';
import { lateFines, lateLabel, type LateRule } from './late.ts';
import { monthPay, roundRupees, type DayRecord } from './pay.ts';
import { distanceMetres, judgeLocation } from './geo.ts';

const rule: LateRule = { freeLates: 2, finePaise: 10_000, fineEvery: true };
const salary = 1_500_000;

/** December 2026 for Ravi: Sundays off, given lates and half days, present otherwise. */
function december(opts: { lates?: string[]; halfDays?: string[]; absent?: string[] }): DayRecord[] {
  return monthDates(2026, 12).map((date) => {
    const status = weekday(date) === 0
      ? 'off'
      : opts.absent?.includes(date)
        ? 'absent'
        : opts.lates?.includes(date)
          ? 'late'
          : 'present';
    return { date, status, halfDay: opts.halfDays?.includes(date) ?? false };
  });
}

const base = { year: 2026, month: 12, monthlyPaise: salary, lateRule: rule, payouts: [] };

describe('E1 daily salary', () => {
  it('₹15,000 in a 31-day month is ₹483.87 a day', () => {
    const pay = monthPay({ ...base, days: [], advances: [] });
    expect(pay.dailyPaise).toBe(48_387);
  });
});

describe('E2 half day', () => {
  it('deducts ₹241.94, shown as ₹242', () => {
    const pay = monthPay({ ...base, days: december({ halfDays: ['2026-12-10'] }), advances: [] });
    expect(pay.halfDayPaise).toBe(24_194);
    expect(roundRupees(pay.halfDayPaise)).toBe(242);
  });
});

describe('E3 lates', () => {
  it('warns on the 3rd and 9th, fines ₹100 on the 17th and again on the 24th', () => {
    const fines = lateFines(['2026-12-24', '2026-12-03', '2026-12-17', '2026-12-09'], rule);
    expect(fines).toEqual([
      { date: '2026-12-03', n: 1, finePaise: 0 },
      { date: '2026-12-09', n: 2, finePaise: 0 },
      { date: '2026-12-17', n: 3, finePaise: 10_000 },
      { date: '2026-12-24', n: 4, finePaise: 10_000 },
    ]);
    expect(lateLabel(2, rule)).toBe('Late 2 of 3');
  });

  it('fines only the first late after the free ones when fineEvery is off', () => {
    const fines = lateFines(['2026-12-03', '2026-12-09', '2026-12-17', '2026-12-24'], {
      ...rule,
      fineEvery: false,
    });
    expect(fines.map((f) => f.finePaise)).toEqual([0, 0, 10_000, 0]);
  });
});

describe('E4 earned so far', () => {
  it('as of 20 December: ₹7,335.48 → ₹7,335', () => {
    const pay = monthPay({
      ...base,
      asOf: '2026-12-20',
      days: december({
        lates: ['2026-12-03', '2026-12-09', '2026-12-17'],
        halfDays: ['2026-12-12'],
      }),
      advances: [{ date: '2026-12-05', amountPaise: 200_000 }],
    });
    expect(pay.basePaise).toBe(967_742);
    expect(pay.netPaise).toBe(733_548);
    expect(roundRupees(pay.netPaise)).toBe(7_335);
  });
});

describe('E5 month end', () => {
  it('1 half day, 3 lates, ₹2,000 advance: ₹12,658.06 → ₹12,658', () => {
    const pay = monthPay({
      ...base,
      days: december({
        lates: ['2026-12-03', '2026-12-09', '2026-12-17'],
        halfDays: ['2026-12-12'],
      }),
      advances: [{ date: '2026-12-05', amountPaise: 200_000 }],
    });
    expect(pay.netPaise).toBe(1_265_806);
    expect(roundRupees(pay.netPaise)).toBe(12_658);
  });

  it('a late day marked half day carries both effects', () => {
    const pay = monthPay({
      ...base,
      days: december({ lates: ['2026-12-03'], halfDays: ['2026-12-03'] }),
      advances: [],
    });
    expect(pay.lates).toHaveLength(1);
    expect(pay.halfDayPaise).toBe(24_194);
  });

  it('an absence costs a full day and payouts reduce the balance', () => {
    const pay = monthPay({
      ...base,
      days: december({ absent: ['2026-12-08'] }),
      advances: [],
      payouts: [{ date: '2026-12-31', amountPaise: 1_000_000 }],
    });
    expect(pay.absentPaise).toBe(48_387);
    expect(pay.netPaise).toBe(1_451_613);
    expect(pay.balancePaise).toBe(451_613);
  });
});

describe('E6 joined mid-month', () => {
  it('joined 11 December: base ₹10,161.29', () => {
    const pay = monthPay({ ...base, joinDate: '2026-12-11', days: [], advances: [] });
    expect(pay.payableDays).toBe(21);
    expect(pay.basePaise).toBe(1_016_129);
  });
});

describe('time', () => {
  it('uses IST for the business day', () => {
    expect(istDate(new Date('2026-12-04T19:00:00Z'))).toBe('2026-12-05');
    expect(istMinutes(new Date('2026-12-05T07:05:00Z'))).toBe(12 * 60 + 35);
    expect(formatHm(21 * 60 + 45)).toBe('9:45 PM');
  });
});

describe('geofence', () => {
  const shop = { lat: 23.258647, lng: 77.402467 };
  it('measures metres', () => {
    expect(distanceMetres(shop, shop)).toBe(0);
    expect(distanceMetres(shop, { lat: 23.259097, lng: 77.402467 })).toBe(50);
  });
  it('needs both a close distance and a clear fix', () => {
    expect(judgeLocation({ distance: 18, accuracy: 20, radius: 50, maxAccuracy: 60 }).ok).toBe(true);
    expect(judgeLocation({ distance: 18, accuracy: 80, radius: 50, maxAccuracy: 60 })).toMatchObject({
      ok: false,
      reason: 'unclear',
    });
    expect(judgeLocation({ distance: 70, accuracy: 10, radius: 50, maxAccuracy: 60 })).toMatchObject({
      ok: false,
      reason: 'far',
    });
  });
});

describe('calendar', () => {
  it('fills offs, holidays and stored statuses', async () => {
    const { monthCalendar } = await import('./calendar.ts');
    const days = monthCalendar({
      year: 2026,
      month: 12,
      today: '2026-12-10',
      joinDate: '2026-12-02',
      rules: [{ effective_from: '2000-01-01', weekly_off: [0] }],
      holidays: [{ day: '2026-12-25', name: 'Christmas' }],
      statuses: [{ day: '2026-12-03', status: 'late', half_day: true }],
    });
    expect(days[5]).toMatchObject({ date: '2026-12-06', status: 'off', offReason: 'Weekly off' });
    expect(days[24]).toMatchObject({ status: 'holiday', offReason: 'Christmas', future: true });
    expect(days[2]).toMatchObject({ status: 'late', halfDay: true });
    expect(days[0]).toMatchObject({ beforeJoin: true });
  });
});
