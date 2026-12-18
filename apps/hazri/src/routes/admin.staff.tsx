import {
  createJoinCode,
  deleteEmployee,
  listStaff,
  resetPin,
  revokeDevice,
  setEmployeeActive,
  todayIst,
  updateEmployee,
  setEmployeeShift,
  setEmployeeShop,
  type JoinCode,
  type StaffMember,
} from '@repo/db';
import { Button, Icon, Input, Sheet, SheetContent, StatusPill, toast } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ChevronDown, ChevronRight, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '../components/AppShell.tsx';
import { CodeCard } from '../components/CodeCard.tsx';
import { db } from '../lib/db.ts';
import { parseRupees, rupees, shortDate } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/admin/staff')({
  component: () => (
    <AppShell role="admin" title="Staff">
      <Staff />
    </AppShell>
  ),
});

function Staff() {
  const me = useMe().data;
  const orgId = me?.orgId ?? '';
  const staff = useQuery({ queryKey: ['staff', orgId], queryFn: () => listStaff(db, orgId), enabled: !!orgId });
  // Only the shop picked at the top; someone moved to another shop shows there.
  const here = staff.data?.filter((s) => s.shopId === me?.shopId);
  const [openId, setOpenId] = useState<string>();
  const open = here?.find((s) => s.id === openId);
  const [showOld, setShowOld] = useState(false);
  const old = here?.filter((s) => !s.isActive) ?? [];

  return (
    <div className="flex flex-col gap-3">
      <Button asChild variant="accent" size="lg">
        <Link to="/admin/add">
          <Icon icon={UserPlus} size={20} /> Quick add staff
        </Link>
      </Button>
      {!here ? (
        <p className="p-4 text-ink-2">Loading…</p>
      ) : (
        <>
          <StaffList rows={here.filter((s) => s.isActive)} onOpen={setOpenId} />
          {old.length > 0 ? (
            <>
              <button
                type="button"
                aria-expanded={showOld}
                className="flex min-h-12 items-center justify-between px-1 font-medium text-ink-2"
                onClick={() => { setShowOld(!showOld); }}
              >
                <span className="num">Old staff ({old.length})</span>
                <Icon icon={showOld ? ChevronDown : ChevronRight} size={18} />
              </button>
              {showOld ? <StaffList rows={old} onOpen={setOpenId} /> : null}
            </>
          ) : null}
        </>
      )}
      {open && me ? <StaffSheet key={open.id} member={open} business={me.orgName} shops={me.shops} onClose={() => { setOpenId(undefined); }} /> : null}
    </div>
  );
}

function StaffList({ rows, onOpen }: { rows: StaffMember[]; onOpen: (id: string) => void }) {
  if (rows.length === 0) return <p className="p-4 text-ink-2">No staff yet.</p>;
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {rows.map((s) => (
        <li key={s.id}>
          <button
            className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-2 text-left active:bg-sunken"
            onClick={() => { onOpen(s.id); }}
          >
            <div className="min-w-0">
              <p className="truncate font-medium">{s.name}</p>
              <p className="num text-sm text-ink-2">
                {s.isActive
                  ? `${rupees(s.monthlyPaise)}/month${s.phone ? ` · ${s.phone}` : ''}`
                  : `Left ${s.leaveDate ? shortDate(s.leaveDate) : ''}`}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {!s.isActive ? (
                <StatusPill tone="neutral">Off</StatusPill>
              ) : s.device ? (
                <StatusPill tone="success">Phone set</StatusPill>
              ) : (
                <StatusPill tone="warning">No phone</StatusPill>
              )}
              <Icon icon={ChevronRight} size={18} className="text-ink-3" />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Two steps on purpose: this cannot be undone and takes the payment history with it. */
function DeleteForGood({ member, onDeleted }: { member: StaffMember; onDeleted: () => void }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  if (!asking) {
    return (
      <Button variant="danger" onClick={() => { setAsking(true); }}>
        Delete permanently
      </Button>
    );
  }
  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-danger/40 bg-danger-soft p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        deleteEmployee(db, member.id).then(
          async () => {
            toast({ title: `${member.name} deleted`, tone: 'success' });
            onDeleted();
            await queryClient.invalidateQueries({ queryKey: ['staff'] });
            await queryClient.invalidateQueries({ queryKey: ['month'] });
            await queryClient.invalidateQueries({ queryKey: ['live'] });
          },
          (e: unknown) => {
            setBusy(false);
            toast({ title: e instanceof Error ? e.message : 'Could not delete', tone: 'danger' });
          },
        );
      }}
    >
      <p className="font-semibold">Delete {member.name} for good?</p>
      <p className="text-sm">
        This erases their attendance, salary, advances and payments in every month. Old payroll totals will change. It
        cannot be undone.
      </p>
      <Input label="Type DELETE to confirm" autoComplete="off" autoCapitalize="characters" value={typed}
        onChange={(e) => { setTyped(e.target.value); }} />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={() => { setAsking(false); setTyped(''); }}>
          Keep
        </Button>
        <Button type="submit" variant="danger" busy={busy} disabled={typed.trim().toUpperCase() !== 'DELETE'}>
          Delete
        </Button>
      </div>
    </form>
  );
}

function StaffSheet({ member, business, shops, onClose }: { member: StaffMember; business: string; shops: { id: string; name: string }[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(member.name);
  const [phone, setPhone] = useState(member.phone ?? '');
  const [salary, setSalary] = useState(String(member.monthlyPaise / 100));
  const [joinDate, setJoinDate] = useState(member.joinDate);
  const [salaryFrom, setSalaryFrom] = useState(`${todayIst().slice(0, 7)}-01`);
  const [shiftStart, setShiftStart] = useState(member.shiftStart ?? '');
  const [shiftEnd, setShiftEnd] = useState(member.shiftEnd ?? '');
  const shiftChanged = shiftStart !== (member.shiftStart ?? '') || shiftEnd !== (member.shiftEnd ?? '');
  const [code, setCode] = useState<JoinCode>();
  const [busy, setBusy] = useState(false);

  const run = (action: () => Promise<unknown>, message: string) => {
    setBusy(true);
    action().then(
      async () => {
        setBusy(false);
        toast({ title: message, tone: 'success' });
        await queryClient.invalidateQueries({ queryKey: ['staff'] });
        await queryClient.invalidateQueries({ queryKey: ['month'] });
        await queryClient.invalidateQueries({ queryKey: ['live'] });
      },
      (e: unknown) => {
        setBusy(false);
        toast({ title: e instanceof Error ? e.message : 'Could not save', tone: 'danger' });
      },
    );
  };
  const salaryPaise = parseRupees(salary);
  const salaryChanged = salaryPaise !== member.monthlyPaise;

  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent title={member.name} description={member.device ? `Phone: ${member.device.label ?? 'set'} since ${shortDate(member.device.createdAt.slice(0, 10))}` : 'No phone registered yet'}>
        <div className="flex flex-col gap-4 pb-4">
          {code ? <CodeCard code={code} name={member.name} phone={member.phone} business={business} /> : null}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" busy={busy} disabled={!member.isActive}
              onClick={() => { run(() => createJoinCode(db, member.id).then(setCode), 'New join code ready'); }}>
              New join code
            </Button>
            <Button variant="secondary" busy={busy} disabled={!member.isActive}
              onClick={() => { run(() => resetPin(db, member.id).then(setCode), 'PIN cleared. Send the new code.'); }}>
              Reset PIN
            </Button>
            <Button variant="danger" busy={busy} disabled={!member.device}
              onClick={() => {
                if (confirm(`Sign ${member.name}'s phone out and unlink it?`)) run(() => revokeDevice(db, member.id), 'Phone unlinked');
              }}>
              Revoke phone
            </Button>
            <Button variant="danger" busy={busy}
              onClick={() => {
                if (member.isActive && !confirm(`Switch off ${member.name}? They can no longer check in, and pay stops after today.`)) return;
                run(() => setEmployeeActive(db, member.id, !member.isActive), member.isActive ? 'Switched off' : 'Switched on');
              }}>
              {member.isActive ? 'Deactivate' : 'Reactivate'}
            </Button>
          </div>

          <form
            className="flex flex-col gap-3 border-t border-line pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (salaryPaise === undefined) return;
              run(() => updateEmployee(db, { id: member.id, name, phone, joinDate, monthlyPaise: salaryPaise, salaryFrom }), 'Saved');
            }}
          >
            <Input label="Name" required value={name} onChange={(e) => { setName(e.target.value); }} />
            <Input label="Phone" type="tel" inputMode="tel" value={phone} onChange={(e) => { setPhone(e.target.value); }} />
            <Input label="Monthly salary" numeric prefix="₹" value={salary} error={salaryPaise === undefined ? 'Enter an amount' : undefined}
              onChange={(e) => { setSalary(e.target.value); }} />
            {salaryChanged ? (
              <Input label="New salary from" type="date" value={salaryFrom} onChange={(e) => { setSalaryFrom(e.target.value); }}
                hint="Months from this date use the new salary." />
            ) : null}
            <Input label="Joining date" type="date" value={joinDate} onChange={(e) => { setJoinDate(e.target.value); }} />
            <Button type="submit" variant="primary" size="lg" busy={busy}>
              Save changes
            </Button>
          </form>
          <form
            className="flex flex-col gap-3 border-t border-line pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => setEmployeeShift(db, member.id, shiftStart || null, shiftStart ? shiftEnd || null : null),
                shiftStart ? 'Shift saved. Late is counted from its start.' : 'Shift removed. Late is counted from the shop opening.',
              );
            }}
          >
            <div>
              <p className="text-sm font-medium">Shift</p>
              <p className="text-sm text-ink-2">
                Late is counted from the shift start (plus the grace minutes). Leave it empty to use the shop&rsquo;s opening time.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input label="Starts" type="time" value={shiftStart} onChange={(e) => { setShiftStart(e.target.value); }} />
              <Input label="Ends (optional)" type="time" value={shiftEnd} disabled={!shiftStart}
                onChange={(e) => { setShiftEnd(e.target.value); }} />
            </div>
            {shiftChanged ? (
              <Button type="submit" variant="secondary" size="lg" busy={busy}>
                {shiftStart ? 'Save shift' : 'Remove shift'}
              </Button>
            ) : null}
          </form>
          {shops.length > 1 ? (
            <label className="flex flex-col gap-1 border-t border-line pt-4">
              <span className="text-sm font-medium">Shop (checks in here)</span>
              <select
                className="h-12 rounded-md border border-line bg-surface px-3"
                value={member.shopId}
                disabled={busy}
                onChange={(e) => {
                  const to = e.target.value;
                  run(() => setEmployeeShop(db, member.id, to), 'Moved. They check in at the new shop from now on.');
                }}
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          {!member.isActive ? <DeleteForGood member={member} onDeleted={onClose} /> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
