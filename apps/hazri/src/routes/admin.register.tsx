import { correctCheckin, employeeCalendar, fetchMonth, halfDayCheckout, markDay, todayIst, type MonthData } from '@repo/db';
import type { CalendarDay } from '@repo/hazri-core';
import { Button, Input, Segmented, Sheet, SheetContent, Switch, cx, toast } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { AppShell } from '../components/AppShell.tsx';
import { dayLook } from '../components/dayStyle.ts';
import { MonthNav } from '../components/MonthNav.tsx';
import { useMonthState } from '../lib/month.ts';
import { db } from '../lib/db.ts';
import { istHm, istTime, shortDate } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/admin/register')({
  component: () => (
    <AppShell role="admin" title="Register">
      <Register />
    </AppShell>
  ),
});

interface Picked {
  employeeId: string;
  name: string;
  day: CalendarDay;
}

function Register() {
  const me = useMe().data;
  const nav = useMonthState();
  const shopId = me?.shopId ?? '';
  const month = useQuery({
    queryKey: ['month', shopId, nav.year, nav.month],
    queryFn: () => fetchMonth(db, shopId, nav.year, nav.month),
    enabled: !!shopId,
  });
  const [picked, setPicked] = useState<Picked>();

  return (
    <div className="flex flex-col gap-3">
      <Link
        to="/admin/day"
        className="flex min-h-12 items-center justify-center rounded-md border border-line bg-surface px-4 font-semibold active:bg-sunken"
      >
        Audit a day: mark who did not come
      </Link>
      <MonthNav {...nav} />
      {!month.data ? (
        <p className="p-4 text-ink-2">Loading…</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="border-separate border-spacing-0 text-xs">
              <thead>
                <tr>
                  <th className="sticky left-0 z-[1] bg-surface px-2 py-2 text-left font-medium text-ink-2">Name</th>
                  {employeeCalendar(month.data, '').map((d) => (
                    <th key={d.date} className={cx('num min-w-8 px-0.5 py-2 font-medium', d.offReason ? 'text-ink-3' : 'text-ink-2')}>
                      {Number(d.date.slice(8))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {month.data.employees.filter((e) => e.is_active).map((e) => (
                  <tr key={e.id}>
                    <th className="sticky left-0 z-[1] max-w-28 truncate border-t border-line bg-surface px-2 py-1 text-left text-sm font-medium">
                      {e.name}
                    </th>
                    {employeeCalendar(month.data, e.id).map((d) => {
                      const look = dayLook(d);
                      return (
                        <td key={d.date} className="border-t border-line p-0.5">
                          <button
                            disabled={d.beforeJoin || d.future}
                            aria-label={`${e.name} ${shortDate(d.date)}: ${look.label}`}
                            onClick={() => { setPicked({ employeeId: e.id, name: e.name, day: d }); }}
                            className={cx('num flex h-9 w-8 items-center justify-center rounded-sm font-semibold disabled:opacity-40', look.className)}
                          >
                            {look.short}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-1 text-sm text-ink-2">
            P present · L late · ½ half day · A absent · Lv leave · PL paid leave · H holiday. Blank = no record, paid as present. Tap a day to change it.
          </p>
          {picked ? <DaySheet data={month.data} picked={picked} onClose={() => { setPicked(undefined); }} /> : null}
        </>
      )}
    </div>
  );
}

type Choice = 'present' | 'late' | 'absent' | 'leave' | 'paid_leave' | 'clear';

function DaySheet({ data, picked, onClose }: { data: MonthData; picked: Picked; onClose: () => void }) {
  const queryClient = useQueryClient();
  const checkin = data.checkins.find((c) => c.employee_id === picked.employeeId && c.day === picked.day.date);
  const initial: Choice =
    picked.day.status === 'present' || picked.day.status === 'late' || picked.day.status === 'absent' || picked.day.status === 'leave' || picked.day.status === 'paid_leave'
      ? picked.day.status
      : 'clear';
  const [status, setStatus] = useState<Choice>(initial);
  const [halfDay, setHalfDay] = useState(picked.day.halfDay);
  const [note, setNote] = useState(picked.day.note ?? '');
  const [inTime, setInTime] = useState(checkin ? istHm(checkin.in_at) : '');
  const [outTime, setOutTime] = useState(checkin?.out_at ? istHm(checkin.out_at) : '');
  const [busy, setBusy] = useState(false);

  const done = async (message: string) => {
    toast({ title: message, tone: 'success' });
    await queryClient.invalidateQueries({ queryKey: ['month'] });
    await queryClient.invalidateQueries({ queryKey: ['live'] });
    onClose();
  };
  const fail = (e: unknown) => {
    setBusy(false);
    toast({ title: e instanceof Error ? e.message : 'Could not save', tone: 'danger' });
  };

  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent title={`${picked.name} · ${shortDate(picked.day.date)}`} description={dayLook(picked.day).label || 'No record'}>
        <div className="flex flex-col gap-4 pb-4">
          {checkin ? (
            <p className="num text-ink-2">
              Checked in {istTime(checkin.in_at)}
              {checkin.out_at ? ` · out ${istTime(checkin.out_at)}${checkin.out_kind === 'auto' ? ' (auto)' : ''}` : ''}
              {checkin.corrected ? ' · corrected' : ''}
            </p>
          ) : null}
          <Segmented<Choice>
            label="Status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'present', label: 'Present' },
              { value: 'absent', label: 'Absent' },
              { value: 'leave', label: 'Leave' },
              { value: 'paid_leave', label: 'Paid lv' },
            ]}
          />
          {status === 'late' ? <p className="text-sm text-warning">Marked late by check-in time.</p> : null}
          <div className="flex items-center justify-between">
            <span>
              <span className="block font-medium">Half day (−50%)</span>
              {checkin && !checkin.out_at && picked.day.date === todayIst() ? (
                <span className="block text-sm text-ink-3">Also checks them out now</span>
              ) : null}
            </span>
            <Switch label="Half day" checked={halfDay} onChange={setHalfDay} />
          </div>
          <Input label="Note (optional)" value={note} onChange={(e) => { setNote(e.target.value); }} />
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            onClick={() => {
              setBusy(true);
              markDay(db, {
                employeeId: picked.employeeId,
                day: picked.day.date,
                status: (status === 'clear' && halfDay ? 'present' : status),
                halfDay,
                note,
              })
                .then(async () => {
                  // Half day for someone still in the shop today: check them out now too.
                  if (halfDay && checkin && !checkin.out_at && picked.day.date === todayIst()) {
                    await halfDayCheckout(db, { employeeId: picked.employeeId, note });
                    return done('Half day · checked out');
                  }
                  return done('Saved');
                })
                .catch(fail);
            }}
          >
            Save
          </Button>
          {initial !== 'clear' ? (
            <Button
              variant="ghost"
              onClick={() => {
                setBusy(true);
                markDay(db, { employeeId: picked.employeeId, day: picked.day.date, status: 'clear', halfDay: false, note }).then(
                  () => done('Mark removed'),
                  fail,
                );
              }}
            >
              Remove mark
            </Button>
          ) : null}

          <div className="mt-2 flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="font-semibold">Correct check-in time</h3>
            <div className="grid grid-cols-2 gap-3">
              <Input label="In" type="time" value={inTime} onChange={(e) => { setInTime(e.target.value); }} />
              <Input label="Out (optional)" type="time" value={outTime} onChange={(e) => { setOutTime(e.target.value); }} />
            </div>
            <Button
              variant="secondary"
              busy={busy}
              disabled={!inTime || !note.trim()}
              onClick={() => {
                setBusy(true);
                correctCheckin(db, {
                  employeeId: picked.employeeId,
                  day: picked.day.date,
                  inTime,
                  outTime: outTime || null,
                  note,
                }).then(() => done('Time corrected'), fail);
              }}
            >
              Save time (needs a note)
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
