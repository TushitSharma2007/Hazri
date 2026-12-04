// Turns the rows the server stored into one record per day of a month, for the register,
// "My month" and pay. Weekly offs and holidays come from the calendar (effective-dated rules).
import type { DayRecord, DayStatus } from './pay.ts';
import { monthDates, weekday } from './time.ts';

export interface RulesRow {
  effective_from: string;
  weekly_off: number[];
}

/** The rules in force on a day: the latest row whose effective_from is on or before it. */
export function rulesOn<T extends RulesRow>(rules: readonly T[], date: string): T | undefined {
  let best: T | undefined;
  for (const r of rules) {
    if (r.effective_from <= date && (!best || r.effective_from > best.effective_from)) best = r;
  }
  return best;
}

export interface CalendarDay extends DayRecord {
  /** Weekly off or holiday name, when the shop is closed that day. */
  offReason?: string;
  note?: string | null;
  future: boolean;
  beforeJoin: boolean;
}

export function monthCalendar(input: {
  year: number;
  month: number;
  today: string;
  joinDate: string;
  rules: readonly RulesRow[];
  holidays: readonly { day: string; name: string }[];
  statuses: readonly { day: string; status: string; half_day: boolean; note?: string | null }[];
}): CalendarDay[] {
  return monthDates(input.year, input.month).map((date) => {
    const row = input.statuses.find((s) => s.day === date);
    const holiday = input.holidays.find((h) => h.day === date);
    const weeklyOff = rulesOn(input.rules, date)?.weekly_off.includes(weekday(date)) ?? false;
    const offReason = holiday ? holiday.name : weeklyOff ? 'Weekly off' : undefined;
    let status: DayStatus = 'none';
    if (row) status = row.status as DayStatus;
    else if (holiday) status = 'holiday';
    else if (weeklyOff) status = 'off';
    return {
      date,
      status,
      halfDay: row?.half_day ?? false,
      offReason,
      note: row?.note ?? null,
      future: date > input.today,
      beforeJoin: date < input.joinDate,
    };
  });
}
