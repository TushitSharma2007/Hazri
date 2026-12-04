import { roundRupees } from '@repo/hazri-core';

const timeFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** An instant as IST wall time: "12:41 pm" → "12:41 PM". */
export function istTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return timeFmt.format(new Date(iso)).toUpperCase();
}

/** "HH:MM" IST of an instant, for time inputs. */
export function istHm(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 330 * 60_000);
  return d.toISOString().slice(11, 16);
}

const rupeeFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** Paise → "₹12,658" (rounded half up, spec §7.1). */
export function rupees(paise: number): string {
  const r = roundRupees(paise);
  return `${r < 0 ? '−' : ''}₹${rupeeFmt.format(Math.abs(r))}`;
}

/** Paise → "₹241.94" (exact, for itemised lines). */
export function rupeesExact(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "149" or "1,49,000.50" typed → paise; undefined if not a number. */
export function parseRupees(text: string): number | undefined {
  const t = text.replace(/[₹,\s]/g, '');
  if (t === '') return 0;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(t)) return undefined;
  return Math.round(Number(t) * 100);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthName(month: number): string {
  return MONTHS[month - 1] ?? '';
}

/** "2026-12-05" → "5 Dec". */
export function shortDate(date: string): string {
  return `${Number(date.slice(8, 10))} ${monthName(Number(date.slice(5, 7))).slice(0, 3)}`;
}

/** "12:30:00" → "12:30 PM". */
export function hmLabel(time: string): string {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const suffix = h < 12 ? 'AM' : 'PM';
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${suffix}`;
}
