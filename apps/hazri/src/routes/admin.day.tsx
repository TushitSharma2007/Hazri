import { employeeCalendar, fetchMonth, markDay, todayIst, type MonthData } from '@repo/db';
import { addDays, monthOf } from '@repo/hazri-core';
import { Button, Icon, Input, StatusPill, cx, toast } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '../components/AppShell.tsx';
import { dayLook } from '../components/dayStyle.ts';
import { db } from '../lib/db.ts';
import { istTime, shortDate } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';

// Audit a day: pick any past day, tap the people who did not come, save. Made for catching up on
// days before Hazri was set up (no record = counted as present) and for later spot checks.
export const Route = createFileRoute('/admin/day')({
  validateSearch: (search: Record<string, unknown>): { d?: string } =>
    typeof search.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(search.d) ? { d: search.d } : {},
  component: () => (
    <AppShell role="admin" title="Audit a day">
      <AuditDay />
    </AppShell>
  ),
});

function AuditDay() {
  const me = useMe().data;
  const shopId = me?.shopId ?? '';
  const today = todayIst();
  const search = Route.useSearch();
  const day = search.d && search.d <= today ? search.d : addDays(today, -1);
  const navigate = useNavigate();
  const go = (d: string) => { void navigate({ to: '/admin/day', search: { d }, replace: true }); };
  const { year, month } = monthOf(day);
  const data = useQuery({
    queryKey: ['month', shopId, year, month],
    queryFn: () => fetchMonth(db, shopId, year, month),
    enabled: !!shopId,
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Button variant="ghost" aria-label="Previous day" onClick={() => { go(addDays(day, -1)); }}>
          <Icon icon={ChevronLeft} size={22} />
        </Button>
        <label className="relative">
          <span className="sr-only">Pick a day</span>
          <input
            type="date"
            value={day}
            max={today}
            onChange={(e) => { if (e.target.value) go(e.target.value); }}
            className="num h-12 rounded-md border border-line bg-surface px-3 text-md font-semibold"
          />
        </label>
        <Button variant="ghost" aria-label="Next day" disabled={day >= today} onClick={() => { go(addDays(day, 1)); }}>
          <Icon icon={ChevronRight} size={22} />
        </Button>
      </div>
      {!data.data ? <p className="p-4 text-ink-2">Loading…</p> : <DayList key={day} data={data.data} day={day} />}
    </div>
  );
}

interface Row {
  id: string;
  name: string;
  absent: boolean;
  locked: string | null;
  info: string;
  checkin?: { in_at: string; late: boolean };
}

function DayList({ data, day }: { data: MonthData; day: string }) {
  const queryClient = useQueryClient();
  const rows: Row[] = data.employees
    .filter((e) => e.is_active)
    .map((e) => {
      const d = employeeCalendar(data, e.id).find((c) => c.date === day);
      const checkin = data.checkins.find((c) => c.employee_id === e.id && c.day === day);
      const locked = !d ? 'No record' : d.beforeJoin ? 'Not joined yet' : (d.offReason ?? null);
      const look = d ? dayLook(d) : null;
      const info = checkin
        ? `In ${istTime(checkin.in_at)}${checkin.late ? ' · late' : ''}`
        : d?.status === 'none'
          ? 'No record · paid as present'
          : (look?.label ?? '');
      return { id: e.id, name: e.name, absent: d?.status === 'absent', locked, info, checkin };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const [absent, setAbsent] = useState(() => new Set(rows.filter((r) => r.absent).map((r) => r.id)));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const changed = rows.filter((r) => !r.locked && r.absent !== absent.has(r.id));
  const open = rows.filter((r) => !r.locked);

  const save = async () => {
    setBusy(true);
    let saved = 0;
    try {
      for (const r of changed) {
        if (absent.has(r.id)) {
          await markDay(db, { employeeId: r.id, day, status: 'absent', halfDay: false, note: note || 'Audit' });
        } else {
          // Back from absent: their check-in decides present or late; no check-in = no record (paid).
          await markDay(db, {
            employeeId: r.id,
            day,
            status: r.checkin ? (r.checkin.late ? 'late' : 'present') : 'clear',
            halfDay: false,
            note,
          });
        }
        saved += 1;
      }
      toast({ title: `Saved ${shortDate(day)}: ${absent.size} absent`, tone: 'success' });
    } catch (e) {
      toast({
        title: `${saved} of ${changed.length} saved. ${e instanceof Error ? e.message : 'Could not save'}`,
        tone: 'danger',
      });
    }
    await queryClient.invalidateQueries({ queryKey: ['month'] });
    await queryClient.invalidateQueries({ queryKey: ['live'] });
    setBusy(false);
  };

  if (rows.length === 0) return <p className="p-4 text-ink-2">No staff yet.</p>;

  return (
    <div className="flex flex-col gap-3">
      <p className="px-1 text-ink-2">
        Tap everyone who <strong className="text-ink">did not come</strong> on {shortDate(day)}.
        {open.length === 0 ? ' The shop was closed this day.' : null}
      </p>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {rows.map((r) => {
          const isAbsent = absent.has(r.id);
          return (
            <li key={r.id}>
              <button
                type="button"
                role="switch"
                aria-checked={isAbsent}
                disabled={!!r.locked || busy}
                onClick={() => {
                  setAbsent((s) => {
                    const next = new Set(s);
                    if (next.has(r.id)) next.delete(r.id);
                    else next.add(r.id);
                    return next;
                  });
                }}
                className={cx(
                  'flex min-h-16 w-full items-center justify-between gap-3 px-4 py-2 text-left disabled:opacity-50',
                  isAbsent ? 'bg-danger-soft' : 'active:bg-sunken',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.name}</span>
                  <span className="num block text-sm text-ink-2">{r.locked ?? r.info}</span>
                </span>
                {r.locked ? null : isAbsent ? (
                  <StatusPill tone="danger">Absent</StatusPill>
                ) : (
                  <StatusPill tone="success">Came</StatusPill>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {changed.some((r) => absent.has(r.id) && r.checkin) ? (
        <p className="px-1 text-sm text-warning">Someone you marked absent has a check-in that day. Check before saving.</p>
      ) : null}
      <Input label="Note (optional)" value={note} onChange={(e) => { setNote(e.target.value); }} />
      <Button variant="primary" size="lg" busy={busy} disabled={changed.length === 0} onClick={() => { void save(); }}>
        {changed.length === 0 ? 'No changes' : `Save ${changed.length} change${changed.length === 1 ? '' : 's'}`}
      </Button>
      <p className="px-1 text-sm text-ink-3">
        Absent cuts one full day's pay. For leave, paid leave or half day, tap the day in Register.
      </p>
    </div>
  );
}
