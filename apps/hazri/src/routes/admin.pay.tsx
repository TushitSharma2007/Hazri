import {
  deleteMoneyEntry,
  employeePay,
  fetchMonth,
  payrollStaff,
  PAY_MODES,
  recordAdvance,
  recordPayout,
  todayIst,
  type MonthData,
  type PayMode,
} from '@repo/db';
import { Button, Icon, Input, Segmented, Sheet, SheetContent, StatusPill, toast } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ChevronRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AppShell, Card } from '../components/AppShell.tsx';
import { MonthNav } from '../components/MonthNav.tsx';
import { useMonthState } from '../lib/month.ts';
import { PayBreakdown } from '../components/PayBreakdown.tsx';
import { db } from '../lib/db.ts';
import { parseRupees, rupees, rupeesExact, shortDate } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/admin/pay')({
  component: () => (
    <AppShell role="admin" title="Payroll">
      <Payroll />
    </AppShell>
  ),
});

function Payroll() {
  const me = useMe().data;
  const nav = useMonthState();
  const shopId = me?.shopId ?? '';
  const month = useQuery({
    queryKey: ['month', shopId, nav.year, nav.month],
    queryFn: () => fetchMonth(db, shopId, nav.year, nav.month),
    enabled: !!shopId,
  });
  const [openId, setOpenId] = useState<string>();
  const data = month.data;
  const rows = data ? payrollStaff(data).map((e) => ({ e, pay: employeePay(data, e.id) })) : [];
  const total = (f: (p: (typeof rows)[number]['pay']) => number) => rows.reduce((s, r) => s + f(r.pay), 0);
  const open = rows.find((r) => r.e.id === openId);

  return (
    <div className="flex flex-col gap-3">
      <MonthNav {...nav} />
      {!data ? (
        <p className="p-4 text-ink-2">Loading…</p>
      ) : (
        <>
          <Card className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-xs text-ink-2">Net</p>
              <p className="num font-semibold">{rupees(total((p) => p.netPaise))}</p>
            </div>
            <div>
              <p className="text-xs text-ink-2">Paid</p>
              <p className="num font-semibold">{rupees(total((p) => p.paidPaise))}</p>
            </div>
            <div>
              <p className="text-xs text-ink-2">Due</p>
              <p className="num font-semibold">{rupees(total((p) => p.balancePaise))}</p>
            </div>
          </Card>
          {data.today.slice(0, 7) === `${data.year}-${String(data.month).padStart(2, '0')}` ? (
            <p className="px-1 text-sm text-ink-2">This month is running: figures are earned so far, up to today.</p>
          ) : null}
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {rows.map(({ e, pay }) => {
              const state = pay.paidPaise <= 0 ? 'Due' : pay.balancePaise > 0 ? 'Part-paid' : 'Paid';
              return (
                <li key={e.id}>
                  <button className="flex min-h-16 w-full items-center justify-between gap-2 px-4 py-2 text-left active:bg-sunken"
                    onClick={() => { setOpenId(e.id); }}>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{e.name}</p>
                      {e.leave_date ? <p className="num text-xs text-ink-2">Left {shortDate(e.leave_date)}</p> : null}
                      <p className="num text-xs text-ink-2">
                        Base {rupees(pay.basePaise)}
                        {pay.absentPaise + pay.halfDayPaise + pay.lateFinePaise > 0
                          ? ` · cuts ${rupees(pay.absentPaise + pay.halfDayPaise + pay.lateFinePaise)}`
                          : ''}
                        {pay.advancePaise > 0 ? ` · adv ${rupees(pay.advancePaise)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-right">
                      <div>
                        <p className="num font-semibold">{rupees(pay.balancePaise)}</p>
                        <StatusPill tone={state === 'Paid' ? 'success' : state === 'Part-paid' ? 'warning' : 'neutral'}>{state}</StatusPill>
                      </div>
                      <Icon icon={ChevronRight} size={18} className="text-ink-3" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          {open ? <PaySheet data={data} employeeId={open.e.id} name={open.e.name} balance={open.pay.balancePaise} onClose={() => { setOpenId(undefined); }} /> : null}
        </>
      )}
    </div>
  );
}

function PaySheet({ data, employeeId, name, balance, onClose }: { data: MonthData; employeeId: string; name: string; balance: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const forMonth = `${data.year}-${String(data.month).padStart(2, '0')}-01`;
  const [kind, setKind] = useState<'payout' | 'advance'>('payout');
  const [amount, setAmount] = useState(balance > 0 ? String(Math.round(balance / 100)) : '');
  const [day, setDay] = useState(todayIst());
  const [mode, setMode] = useState<PayMode>('cash');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const paise = parseRupees(amount);

  const refresh = async (message: string) => {
    setBusy(false);
    toast({ title: message, tone: 'success' });
    await queryClient.invalidateQueries({ queryKey: ['month'] });
  };
  const fail = (e: unknown) => {
    setBusy(false);
    toast({ title: e instanceof Error ? e.message : 'Could not save', tone: 'danger' });
  };
  const entries = [
    ...data.advances.filter((a) => a.employee_id === employeeId).map((a) => ({ ...a, kind: 'advance' as const })),
    ...data.payouts.filter((p) => p.employee_id === employeeId).map((p) => ({ ...p, kind: 'payout' as const })),
  ];

  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent title={name}>
        <div className="flex flex-col gap-4 pb-4">
          <PayBreakdown data={data} employeeId={employeeId} />
          <form
            className="flex flex-col gap-3 rounded-lg border border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!paise) return;
              setBusy(true);
              const action =
                kind === 'payout'
                  ? recordPayout(db, { employeeId, forMonth, amountPaise: paise, day, mode, note })
                  : recordAdvance(db, { employeeId, amountPaise: paise, day, mode, note });
              action.then(() => refresh(kind === 'payout' ? 'Payment recorded' : 'Advance recorded'), fail);
            }}
          >
            <Segmented<'payout' | 'advance'> label="Record" value={kind} onChange={setKind}
              options={[{ value: 'payout', label: 'Salary paid' }, { value: 'advance', label: 'Advance given' }]} />
            <Input label="Amount" prefix="₹" numeric inputMode="decimal" value={amount} error={paise === undefined ? 'Enter an amount' : undefined}
              onChange={(e) => { setAmount(e.target.value); }} />
            <Input label="Date" type="date" value={day} onChange={(e) => { setDay(e.target.value); }} />
            <Segmented<PayMode> label="Mode" value={mode} onChange={setMode}
              options={PAY_MODES.map((m) => ({ value: m, label: m === 'upi' ? 'UPI' : (m[0] ?? '').toUpperCase() + m.slice(1) }))} />
            <Input label="Note (optional)" value={note} onChange={(e) => { setNote(e.target.value); }} />
            <Button type="submit" variant="primary" size="lg" busy={busy} disabled={!paise}>
              Save
            </Button>
            {kind === 'advance' ? <p className="text-sm text-ink-2">Advances are taken back in full from this month’s salary.</p> : null}
          </form>
          {entries.length > 0 ? (
            <div className="flex flex-col gap-1">
              <h3 className="font-semibold">Entries this month</h3>
              {entries.map((x) => (
                <div key={x.id} className="flex items-center justify-between gap-2 py-1">
                  <span className="num text-sm">
                    {x.kind === 'advance' ? 'Advance' : 'Paid'} {shortDate(x.day)} · {x.mode.toUpperCase()} · {rupeesExact(x.amount_paise)}
                  </span>
                  <button aria-label="Delete entry" className="p-2 text-ink-3"
                    onClick={() => {
                      if (!confirm('Delete this entry?')) return;
                      setBusy(true);
                      deleteMoneyEntry(db, x.kind, x.id).then(() => refresh('Deleted'), fail);
                    }}>
                    <Icon icon={Trash2} size={18} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
