import { halfDayCheckout, liveStatus, watchAttendance, type LiveRow, type LiveStatus } from '@repo/db';
import { Button, Input, Sheet, SheetContent, StatusPill, toast, type StatusTone } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { AppShell, Card } from '../components/AppShell.tsx';
import { db } from '../lib/db.ts';
import { istTime } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/admin/live')({
  component: () => (
    <AppShell role="admin" title="Live">
      <Live />
    </AppShell>
  ),
});

const looks: Record<LiveStatus, { label: string; tone: StatusTone }> = {
  in: { label: 'In', tone: 'success' },
  late: { label: 'Late', tone: 'warning' },
  half_day: { label: 'Half day', tone: 'warning' },
  out: { label: 'Checked out', tone: 'neutral' },
  not_yet: { label: 'Not yet', tone: 'neutral' },
  leave: { label: 'Leave', tone: 'accent' },
  off: { label: 'Off', tone: 'neutral' },
  absent: { label: 'Absent', tone: 'danger' },
};

const order: LiveStatus[] = ['not_yet', 'late', 'in', 'half_day', 'out', 'leave', 'absent', 'off'];

function Live() {
  const me = useMe().data;
  const orgId = me?.orgId ?? '';
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<LiveRow | null>(null);
  const live = useQuery({
    queryKey: ['live', orgId],
    queryFn: () => liveStatus(db, orgId),
    enabled: !!orgId,
    refetchInterval: 60_000,
  });
  useEffect(() => {
    if (!orgId) return;
    return watchAttendance(db, orgId, () => {
      void queryClient.invalidateQueries({ queryKey: ['live', orgId] });
    });
  }, [orgId, queryClient]);

  if (!live.data) return <p className="p-4 text-ink-2">Loading…</p>;
  // Only the shop picked at the top.
  const here = live.data.filter((r) => r.shopId === me?.shopId);
  const rows = [...here].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name));
  const inNow = rows.filter((r) => r.inAt && !r.outAt && (r.status === 'in' || r.status === 'late' || r.status === 'half_day')).length;
  const expected = rows.filter((r) => r.status !== 'off' && r.status !== 'leave').length;

  return (
    <div className="flex flex-col gap-3">
      <Card className="flex items-baseline justify-between">
        <p className="num font-display text-3xl font-semibold">
          {inNow} <span className="text-ink-3">/ {expected}</span>
        </p>
        <p className="text-ink-2">in the shop now</p>
      </Card>
      {rows.length === 0 ? (
        <p className="p-4 text-ink-2">No staff yet. Add them in Staff.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {rows.map((r) => {
            const canHalf = r.status === 'in' || r.status === 'late';
            const body = (
              <>
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.name}</p>
                  {r.inAt ? (
                    <p className="num text-sm text-ink-2">
                      In {istTime(r.inAt)}
                      {r.outAt ? ` · out ${istTime(r.outAt)}` : ''}
                      {r.halfDay && r.late ? ' · late' : ''}
                    </p>
                  ) : null}
                </div>
                <StatusPill tone={looks[r.status].tone}>{looks[r.status].label}</StatusPill>
              </>
            );
            return (
              <li key={r.employeeId}>
                {canHalf ? (
                  <button
                    type="button"
                    onClick={() => { setPicked(r); }}
                    className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left active:bg-sunken"
                  >
                    {body}
                  </button>
                ) : (
                  <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {rows.some((r) => r.status === 'in' || r.status === 'late') ? (
        <p className="px-1 text-sm text-ink-3">Tap someone who is in to give a half day.</p>
      ) : null}
      {picked ? (
        <HalfDaySheet
          row={picked}
          onClose={() => { setPicked(null); }}
          onDone={() => queryClient.invalidateQueries({ queryKey: ['live', orgId] })}
        />
      ) : null}
    </div>
  );
}

function HalfDaySheet({ row, onClose, onDone }: { row: LiveRow; onClose: () => void; onDone: () => Promise<void> }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        title={row.name}
        description={row.inAt ? `In since ${istTime(row.inAt)}${row.late ? ' · late' : ''}` : undefined}
      >
        <div className="flex flex-col gap-4 pb-4">
          <p className="text-ink-2">
            Going home early? This checks {row.name} out now and marks today a half day. Half a day's pay is cut
            {row.late ? ', and today still counts as late' : ''}.
          </p>
          <Input label="Reason (optional)" value={note} onChange={(e) => { setNote(e.target.value); }} />
          <Button
            variant="primary"
            size="lg"
            busy={busy}
            onClick={() => {
              setBusy(true);
              halfDayCheckout(db, { employeeId: row.employeeId, note }).then(
                async () => {
                  toast({ title: `${row.name}: half day, checked out`, tone: 'success' });
                  await onDone();
                  await queryClient.invalidateQueries({ queryKey: ['month'] });
                  onClose();
                },
                (e: unknown) => {
                  setBusy(false);
                  toast({ title: e instanceof Error ? e.message : 'Could not save', tone: 'danger' });
                },
              );
            }}
          >
            Half day · check out now
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <p className="text-sm text-ink-3">Made a mistake? Open Register, tap today, and turn Half day off.</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
