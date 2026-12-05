import { employeePay, type MonthData } from '@repo/db';
import { cx } from '@repo/ui';
import { rupees, rupeesExact, shortDate } from '../lib/format.ts';
import { Card } from './AppShell.tsx';

function Line({ label, value, tone, strong }: { label: string; value: string; tone?: 'danger' | 'success'; strong?: boolean }) {
  return (
    <div className={cx('flex justify-between gap-3 py-1', strong && 'border-t border-line pt-2 font-semibold')}>
      <span className="text-ink-2">{label}</span>
      <span className={cx('num shrink-0 text-right whitespace-nowrap', tone === 'danger' && 'text-danger', tone === 'success' && 'text-success')}>{value}</span>
    </div>
  );
}

/** Earned, deductions (itemised), advances, paid, balance for one employee and month. */
export function PayBreakdown({ data, employeeId }: { data: MonthData; employeeId: string }) {
  const pay = employeePay(data, employeeId);
  const running = data.today < `${data.year}-${String(data.month).padStart(2, '0')}-${String(pay.daysInMonth).padStart(2, '0')}`;
  const advances = data.advances.filter((a) => a.employee_id === employeeId);
  const payouts = data.payouts.filter((p) => p.employee_id === employeeId);
  const fined = pay.lates.filter((l) => l.finePaise > 0);

  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-col items-center gap-1 py-6 text-center">
        <p className="text-ink-2">{running ? 'Earned so far' : 'Net pay for the month'}</p>
        <p className="num font-display text-3xl font-semibold">{rupees(pay.netPaise)}</p>
        <p className="num text-sm text-ink-2">
          Paid {rupees(pay.paidPaise)} · Balance{' '}
          <span className={pay.balancePaise < 0 ? 'text-danger' : 'text-ink'}>{rupees(pay.balancePaise)}</span>
        </p>
      </Card>
      <Card>
        <Line label={`${pay.payableDays} days × ${rupeesExact(pay.dailyPaise)}`} value={rupeesExact(pay.basePaise)} />
        {pay.absentDays > 0 ? (
          <Line label={`Absent / unpaid leave × ${pay.absentDays}`} value={`− ${rupeesExact(pay.absentPaise)}`} tone="danger" />
        ) : null}
        {pay.halfDays > 0 ? (
          <Line label={`Half day × ${pay.halfDays}`} value={`− ${rupeesExact(pay.halfDayPaise)}`} tone="danger" />
        ) : null}
        {fined.map((l) => (
          <Line key={l.date} label={`Late fine (${l.n}${l.n === 3 ? 'rd' : 'th'} late, ${shortDate(l.date)})`} value={`− ${rupeesExact(l.finePaise)}`} tone="danger" />
        ))}
        {advances.map((a) => (
          <Line key={a.id} label={`Advance ${shortDate(a.day)} (${a.mode.toUpperCase()})${a.note ? ` · ${a.note}` : ''}`} value={`− ${rupeesExact(a.amount_paise)}`} tone="danger" />
        ))}
        <Line label={running ? 'Earned so far' : 'Net pay'} value={rupeesExact(pay.netPaise)} strong />
        {payouts.map((p) => (
          <Line key={p.id} label={`Paid ${shortDate(p.day)} (${p.mode.toUpperCase()})`} value={`− ${rupeesExact(p.amount_paise)}`} tone="success" />
        ))}
        <Line label="Balance" value={rupees(pay.balancePaise)} strong />
      </Card>
      <p className="px-1 text-sm text-ink-2">
        Daily salary = monthly salary ÷ {pay.daysInMonth} days. Sundays and holidays are paid.
        {pay.lateRule.freeLates > 0 ? ` First ${pay.lateRule.freeLates} lates each month are warnings only.` : ''}
      </p>
    </div>
  );
}
