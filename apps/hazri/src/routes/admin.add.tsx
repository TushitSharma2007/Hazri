import { addEmployees, todayIst, type JoinCode, type NewEmployee } from '@repo/db';
import { Button, Icon, toast } from '@repo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '../components/AppShell.tsx';
import { CodeCard } from '../components/CodeCard.tsx';
import { db } from '../lib/db.ts';
import { parseRupees } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/admin/add')({
  component: () => (
    <AppShell role="admin" title="Quick add staff">
      <QuickAdd />
    </AppShell>
  ),
});

interface Row {
  key: number;
  name: string;
  phone: string;
  salary: string;
  joinDate: string;
  advance: string;
}

let nextKey = 1;
// Staff already working: the 1st of this month pays the whole month. Change it for new joiners.
const blank = (): Row => ({ key: nextKey++, name: '', phone: '', salary: '', joinDate: `${todayIst().slice(0, 7)}-01`, advance: '' });

const cell = 'h-12 w-full rounded-md border border-line-strong bg-surface px-2 text-base outline-none focus:outline-2 focus:outline-accent';

function QuickAdd() {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<Row[]>(() => [blank(), blank(), blank()]);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<JoinCode[]>();
  const [problem, setProblem] = useState<string>();

  if (!me) return null;
  if (codes) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-ink-2">
          Saved {codes.length}. Send each person their code now — it works once, for 30 minutes. You can make a new code
          any time from Staff.
        </p>
        {codes.map((c) => (
          <CodeCard key={c.employee_id} code={c} name={c.name ?? ''} phone={c.phone} business={me.orgName} />
        ))}
        <Button variant="secondary" size="lg" onClick={() => { setCodes(undefined); setRows([blank(), blank(), blank()]); }}>
          Add more people
        </Button>
        <Button asChild variant="ghost">
          <Link to="/admin/staff">Back to staff</Link>
        </Button>
      </div>
    );
  }

  const update = (key: number, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const save = () => {
    const filled = rows.filter((r) => r.name.trim() !== '');
    if (filled.length === 0) {
      setProblem('Type at least one name.');
      return;
    }
    const out: NewEmployee[] = [];
    for (const r of filled) {
      const salary = parseRupees(r.salary);
      const advance = parseRupees(r.advance);
      if (!salary) {
        setProblem(`Enter the monthly salary for ${r.name}.`);
        return;
      }
      if (advance === undefined) {
        setProblem(`Advance for ${r.name} is not a number.`);
        return;
      }
      const phone = r.phone.replace(/[\s-]/g, '');
      if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) {
        setProblem(`Phone for ${r.name} should be 10 digits.`);
        return;
      }
      out.push({ name: r.name.trim(), phone, monthly_paise: salary, join_date: r.joinDate, opening_advance_paise: advance });
    }
    setProblem(undefined);
    setBusy(true);
    addEmployees(db, me.shopId, out).then(
      async (result) => {
        setBusy(false);
        setCodes(result);
        await queryClient.invalidateQueries({ queryKey: ['staff'] });
        await queryClient.invalidateQueries({ queryKey: ['live'] });
        await queryClient.invalidateQueries({ queryKey: ['month'] });
      },
      (e: unknown) => {
        setBusy(false);
        toast({ title: e instanceof Error ? e.message : 'Could not save', tone: 'danger' });
      },
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">One person per card; empty cards are skipped. For staff already working, keep joining date as the 1st of this month so the whole month is paid.</p>
      {rows.map((r, i) => (
        <div key={r.key} className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-surface p-3">
          <div className="col-span-2 flex items-center gap-2">
            <span className="num w-6 text-ink-3">{i + 1}</span>
            <input className={cell} placeholder="Name" aria-label={`Name ${i + 1}`} value={r.name}
              onChange={(e) => { update(r.key, { name: e.target.value }); }} />
            <button aria-label="Remove row" className="p-2 text-ink-3"
              onClick={() => { setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : rs)); }}>
              <Icon icon={Trash2} size={18} />
            </button>
          </div>
          <label className="text-xs text-ink-2">Phone
            <input className={cell} type="tel" inputMode="tel" placeholder="98765 43210" value={r.phone}
              onChange={(e) => { update(r.key, { phone: e.target.value }); }} />
          </label>
          <label className="text-xs text-ink-2">Monthly salary ₹
            <input className={`${cell} num`} inputMode="decimal" placeholder="15000" value={r.salary}
              onChange={(e) => { update(r.key, { salary: e.target.value }); }} />
          </label>
          <label className="text-xs text-ink-2">Joining date
            <input className={`${cell} num`} type="date" value={r.joinDate}
              onChange={(e) => { update(r.key, { joinDate: e.target.value }); }} />
          </label>
          <label className="text-xs text-ink-2">Advance owed now ₹
            <input className={`${cell} num`} inputMode="decimal" placeholder="0" value={r.advance}
              onChange={(e) => { update(r.key, { advance: e.target.value }); }} />
          </label>
        </div>
      ))}
      <Button variant="secondary" onClick={() => { setRows((rs) => [...rs, blank()]); }}>
        <Icon icon={Plus} size={18} /> Add another person
      </Button>
      {problem ? <p className="text-danger">{problem}</p> : null}
      <Button variant="primary" size="lg" busy={busy} onClick={save}>
        Save all
      </Button>
    </div>
  );
}
