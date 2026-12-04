// Payroll maths (spec §7). Money is integer paise; each line is rounded to the paisa (half up)
// from exact fractions, and only the final figure is rounded to rupees.
import { lateFines, type LateFine, type LateRule } from './late.ts';
import { daysInMonth } from './time.ts';

export type DayStatus =
  | 'present'
  | 'late'
  | 'absent'
  | 'leave'
  | 'paid_leave'
  | 'off'
  | 'holiday'
  | 'none';

export interface DayRecord {
  date: string;
  status: DayStatus;
  halfDay: boolean;
}

export interface MonthPayInput {
  year: number;
  month: number;
  monthlyPaise: number;
  /** Joined mid-month: base is pro-rated from this date (E6). */
  joinDate?: string;
  /** Left mid-month: base stops after this date. */
  leaveDate?: string;
  /** "Earned so far": count days up to and including this date (E4). */
  asOf?: string;
  days: readonly DayRecord[];
  lateRule: LateRule;
  advances: readonly { date: string; amountPaise: number }[];
  payouts: readonly { date: string; amountPaise: number }[];
}

export interface MonthPay {
  daysInMonth: number;
  /** Daily salary in paise, rounded for display (exact maths uses the fraction). */
  dailyPaise: number;
  payableDays: number;
  basePaise: number;
  absentDays: number;
  absentPaise: number;
  halfDays: number;
  halfDayPaise: number;
  lates: LateFine[];
  lateFinePaise: number;
  advancePaise: number;
  netPaise: number;
  paidPaise: number;
  balancePaise: number;
}

/** a × b ÷ c rounded half up to an integer, for non-negative integers. */
function mulDiv(a: number, b: number, c: number): number {
  return Math.floor((2 * a * b + c) / (2 * c));
}

/** Paise → whole rupees, half up (spec §7.1). Works for negative balances too. */
export function roundRupees(paise: number): number {
  return Math.sign(paise) * Math.floor((Math.abs(paise) + 50) / 100);
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function monthPay(input: MonthPayInput): MonthPay {
  const { year, month, monthlyPaise, lateRule } = input;
  const dim = daysInMonth(year, month);
  const first = `${year}-${pad(month)}-01`;
  const last = `${year}-${pad(month)}-${pad(dim)}`;

  let from = first;
  if (input.joinDate && input.joinDate > from) from = input.joinDate;
  let to = last;
  if (input.leaveDate && input.leaveDate < to) to = input.leaveDate;
  if (input.asOf && input.asOf < to) to = input.asOf;

  const payableDays = to < from ? 0 : Number(to.slice(8, 10)) - Number(from.slice(8, 10)) + 1;
  const inRange = (date: string) => date >= from && date <= to;
  const days = input.days.filter((d) => inRange(d.date));

  const absentDays = days.filter((d) => d.status === 'absent' || d.status === 'leave').length;
  const halfDays = days.filter(
    (d) => d.halfDay && d.status !== 'absent' && d.status !== 'leave',
  ).length;
  const lates = lateFines(
    days.filter((d) => d.status === 'late').map((d) => d.date),
    lateRule,
  );

  const basePaise = mulDiv(monthlyPaise, payableDays, dim);
  const absentPaise = mulDiv(monthlyPaise, absentDays, dim);
  const halfDayPaise = mulDiv(monthlyPaise, halfDays, 2 * dim);
  const lateFinePaise = lates.reduce((sum, l) => sum + l.finePaise, 0);
  const advancePaise = input.advances
    .filter((a) => a.date >= first && a.date <= (input.asOf ?? last))
    .reduce((sum, a) => sum + a.amountPaise, 0);
  const paidPaise = input.payouts.reduce((sum, p) => sum + p.amountPaise, 0);
  const netPaise = basePaise - absentPaise - halfDayPaise - lateFinePaise - advancePaise;

  return {
    daysInMonth: dim,
    dailyPaise: mulDiv(monthlyPaise, 1, dim),
    payableDays,
    basePaise,
    absentDays,
    absentPaise,
    halfDays,
    halfDayPaise,
    lates,
    lateFinePaise,
    advancePaise,
    netPaise,
    paidPaise,
    balancePaise: netPaise - paidPaise,
  };
}
