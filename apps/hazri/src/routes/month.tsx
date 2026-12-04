import { employeeCalendar, employeePay, fetchMonth } from '@repo/db';
import { lateLabel, weekday } from '@repo/hazri-core';
import { cx } from '@repo/ui';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { AppShell, Card } from '../components/AppShell.tsx';
import { dayLook } from '../components/dayStyle.ts';
import { MonthNav } from '../components/MonthNav.tsx';
import { useMonthState } from '../lib/month.ts';
import { db } from '../lib/db.ts';
import { rupees, shortDate } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/month')({
  component: () => (
    <AppShell role="employee" title="My month">
      <MyMonth />
    </AppShell>
  ),
});

function MyMonth() {
  const me = useMe().data;
  const nav = useMonthState();
  const shopId = me?.shopId ?? '';
  const month = useQuery({
    queryKey: ['month', shopId, nav.year, nav.month],
    queryFn: () => fetchMonth(db, shopId, nav.year, nav.month),
    enabled: !!shopId,
  });
  if (!me?.employeeId || !month.data) return <p className="p-4 text-ink-2">Loading…</p>;
  const days = employeeCalendar(month.data, me.employeeId);
  const pay = employeePay(month.data, me.employeeId);
  const count = (pred: (d: (typeof days)[number]) => boolean) => days.filter((d) => !d.beforeJoin && pred(d)).length;
  const lead = (weekday(days[0]?.date ?? '2026-01-01') + 6) % 7; // Monday first

  return (
    <div className="flex flex-col gap-3">
      <MonthNav {...nav} />
      <Card>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-ink-3">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`b${i}`} />
          ))}
          {days.map((d) => {
            const look = dayLook(d);
            return (
              <div
                key={d.date}
                title={look.label}
                className={cx('flex aspect-square flex-col items-center justify-center rounded-md', look.className, d.date === month.data.today && 'ring-2 ring-ink')}
              >
                <span className="num text-sm font-medium">{Number(d.date.slice(8))}</span>
                <span className="text-[10px] leading-none">{look.short}</span>
              </div>
            );
          })}
        </div>
      </Card>
      <Card className="grid grid-cols-2 gap-3">
        <Stat label="Present" value={count((d) => d.status === 'present' || d.status === 'late')} />
        <Stat label="Late" value={lateLabel(pay.lates.length, pay.lateRule).replace('Late ', '')} warn={pay.lates.length > 0} />
        <Stat label="Half days" value={pay.halfDays} warn={pay.halfDays > 0} />
        <Stat label="Absent" value={count((d) => d.status === 'absent')} danger={count((d) => d.status === 'absent') > 0} />
        <Stat label="Leave" value={count((d) => d.status === 'leave' || d.status === 'paid_leave')} />
        <Stat label="Offs + holidays" value={count((d) => d.status === 'off' || d.status === 'holiday')} />
      </Card>
      {pay.lates.length > 0 ? (
        <Card className="flex flex-col gap-2">
          <h3 className="font-semibold">Late marks</h3>
          {pay.lates.map((l) => (
            <p key={l.date} className="num flex justify-between">
              <span>
                {shortDate(l.date)} · Late {l.n} of {pay.lateRule.freeLates + 1}
              </span>
              <span className={l.finePaise ? 'text-danger' : 'text-warning'}>
                {l.finePaise ? `− ${rupees(l.finePaise)}` : 'Warning'}
              </span>
            </p>
          ))}
        </Card>
      ) : null}
    </div>
  );
}

function Stat({ label, value, warn, danger }: { label: string; value: number | string; warn?: boolean; danger?: boolean }) {
  return (
    <div>
      <p className="text-sm text-ink-2">{label}</p>
      <p className={cx('num text-xl font-semibold', danger ? 'text-danger' : warn ? 'text-warning' : 'text-ink')}>{value}</p>
    </div>
  );
}
