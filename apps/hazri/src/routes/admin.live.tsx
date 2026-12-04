import { liveStatus, watchAttendance, type LiveStatus } from '@repo/db';
import { StatusPill, type StatusTone } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect } from 'react';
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
  const rows = [...live.data].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name));
  const inNow = rows.filter((r) => r.status === 'in' || r.status === 'late' || r.status === 'half_day').length;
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
          {rows.map((r) => (
            <li key={r.employeeId} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{r.name}</p>
                {r.inAt ? <p className="num text-sm text-ink-2">In {istTime(r.inAt)}</p> : null}
              </div>
              <StatusPill tone={looks[r.status].tone}>{looks[r.status].label}</StatusPill>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
