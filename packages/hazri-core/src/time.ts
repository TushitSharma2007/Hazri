// Business days are in Asia/Kolkata (UTC+5:30, no daylight saving), so a fixed offset is exact.
const IST_OFFSET_MS = 330 * 60 * 1000;

/** The IST calendar date of an instant, as YYYY-MM-DD. */
export function istDate(instant: Date): string {
  return new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Minutes since IST midnight of an instant (0–1439). */
export function istMinutes(instant: Date): number {
  const shifted = new Date(instant.getTime() + IST_OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/** "12:30" or "12:30:00" → 750. */
export function parseHm(text: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(text);
  if (!match) throw new RangeError(`not a time: ${text}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** 750 → "12:30 PM". */
export function formatHm(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** "2026-12-17" → { year: 2026, month: 12 }. */
export function monthOf(date: string): { year: number; month: number } {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Every date of a month, YYYY-MM-DD. */
export function monthDates(year: number, month: number): string[] {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  return Array.from({ length: daysInMonth(year, month) }, (_, i) => addDays(first, i));
}
