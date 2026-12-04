// Pure logic shared by the app and the Deno edge functions. No React, no Supabase.
export {
  addDays,
  daysInMonth,
  istDate,
  istMinutes,
  monthDates,
  monthOf,
  parseHm,
  formatHm,
  weekday,
} from './time.ts';
export { distanceMetres, judgeLocation, type LocationVerdict } from './geo.ts';
export { lateFines, lateLabel, type LateFine, type LateRule } from './late.ts';
export {
  monthPay,
  roundRupees,
  type DayRecord,
  type DayStatus,
  type MonthPay,
  type MonthPayInput,
} from './pay.ts';
export { monthCalendar, rulesOn, type CalendarDay, type RulesRow } from './calendar.ts';
