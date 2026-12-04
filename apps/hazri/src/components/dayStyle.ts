import type { CalendarDay } from '@repo/hazri-core';

/** Short label and colours for a day in calendars and the register. */
export function dayLook(d: CalendarDay): { short: string; label: string; className: string } {
  if (d.beforeJoin) return { short: '', label: 'Before joining', className: 'bg-transparent text-ink-3' };
  const half = d.halfDay ? ' + half day' : '';
  switch (d.status) {
    case 'present':
      return d.halfDay
        ? { short: '½', label: 'Half day', className: 'bg-warning-soft text-warning' }
        : { short: 'P', label: 'Present', className: 'bg-success-soft text-success' };
    case 'late':
      return { short: d.halfDay ? 'L½' : 'L', label: `Late${half}`, className: 'bg-warning-soft text-warning' };
    case 'absent':
      return { short: 'A', label: 'Absent', className: 'bg-danger-soft text-danger' };
    case 'leave':
      return { short: 'Lv', label: 'Leave (unpaid)', className: 'bg-danger-soft text-danger' };
    case 'paid_leave':
      return { short: 'PL', label: 'Paid leave', className: 'bg-neutral-soft text-ink-2' };
    case 'off':
      return { short: 'Off', label: 'Weekly off', className: 'bg-sunken text-ink-3' };
    case 'holiday':
      return { short: 'H', label: `Holiday: ${d.offReason ?? ''}`, className: 'bg-sunken text-ink-3' };
    default:
      return { short: '', label: d.future ? '' : 'No record', className: 'bg-transparent text-ink-3' };
  }
}
