import { fetchMonth } from '@repo/db';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { AppShell } from '../components/AppShell.tsx';
import { MonthNav } from '../components/MonthNav.tsx';
import { useMonthState } from '../lib/month.ts';
import { PayBreakdown } from '../components/PayBreakdown.tsx';
import { db } from '../lib/db.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/pay')({
  component: () => (
    <AppShell role="employee" title="My pay">
      <MyPay />
    </AppShell>
  ),
});

function MyPay() {
  const me = useMe().data;
  const nav = useMonthState();
  const shopId = me?.shopId ?? '';
  const month = useQuery({
    queryKey: ['month', shopId, nav.year, nav.month],
    queryFn: () => fetchMonth(db, shopId, nav.year, nav.month),
    enabled: !!shopId,
  });
  return (
    <div className="flex flex-col gap-3">
      <MonthNav {...nav} />
      {me?.employeeId && month.data ? (
        month.data.employees.some((e) => e.id === me.employeeId) ? (
          <PayBreakdown data={month.data} employeeId={me.employeeId} />
        ) : (
          <p className="p-4 text-ink-2">You had not joined yet in this month.</p>
        )
      ) : (
        <p className="p-4 text-ink-2">Loading…</p>
      )}
    </div>
  );
}
