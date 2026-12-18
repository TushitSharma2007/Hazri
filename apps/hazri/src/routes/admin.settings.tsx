import {
  addHoliday,
  addShop,
  createIntegrationKey,
  fetchIntegrationKey,
  pickShop,
  revokeIntegrationKey,
  currentRules,
  fetchRules,
  listHolidays,
  removeHoliday,
  saveRules,
  setOwnPassword,
  signOut,
  todayIst,
  type ShopRules,
} from '@repo/db';
import { addDays, closesNextDay } from '@repo/hazri-core';
import { Button, Icon, Input, Segmented, Switch, cx, toast } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Copy, Crosshair, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AppShell, Card } from '../components/AppShell.tsx';
import { db } from '../lib/db.ts';
import { hmLabel, parseRupees, shortDate } from '../lib/format.ts';
import { currentPosition } from '../lib/geo.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/admin/settings')({
  component: () => (
    <AppShell role="admin" title="Settings">
      <Settings />
    </AppShell>
  ),
});

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function Settings() {
  const me = useMe().data;
  const shopId = me?.shopId ?? '';
  const rules = useQuery({ queryKey: ['rules', shopId], queryFn: () => fetchRules(db, shopId), enabled: !!shopId });
  const current = rules.data ? currentRules(rules.data) : undefined;
  if (!me || !current) return <p className="p-4 text-ink-2">Loading…</p>;
  return (
    <div className="flex flex-col gap-4">
      <RulesForm key={`${current.effective_from}-${current.opens}-${current.lat}`} shopId={shopId} current={current} />
      <Holidays shopId={shopId} />
      <Shops orgId={me.orgId} shops={me.shops} current={shopId} />
      <CounterLink orgId={me.orgId} />
      <Account customerId={me.customerId} role={me.role} />
    </div>
  );
}

function RulesForm({ shopId, current }: { shopId: string; current: ShopRules }) {
  const queryClient = useQueryClient();
  const [r, setR] = useState<ShopRules>(current);
  const [fine, setFine] = useState(String(current.late_fine_paise / 100));
  const [when, setWhen] = useState<'today' | 'tomorrow'>('today');
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [fix, setFix] = useState<string>();
  const set = (patch: Partial<ShopRules>) => { setR((x) => ({ ...x, ...patch })); };
  const finePaise = parseRupees(fine);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (finePaise === undefined) return;
        if (r.closes.slice(0, 5) === r.opens.slice(0, 5)) {
          toast({ title: 'Opening and closing can’t be the same time', tone: 'danger' });
          return;
        }
        setBusy(true);
        const from = when === 'today' ? todayIst() : addDays(todayIst(), 1);
        saveRules(db, shopId, { ...r, late_fine_paise: finePaise, effective_from: from }).then(
          async () => {
            setBusy(false);
            toast({ title: `Saved. Applies from ${when}.`, tone: 'success' });
            await queryClient.invalidateQueries({ queryKey: ['rules'] });
            await queryClient.invalidateQueries({ queryKey: ['live'] });
            await queryClient.invalidateQueries({ queryKey: ['month'] });
          },
          (err: unknown) => {
            setBusy(false);
            toast({ title: err instanceof Error ? err.message : 'Could not save', tone: 'danger' });
          },
        );
      }}
    >
      <Card className="flex flex-col gap-3">
        <h2 className="text-md font-semibold">Shop timings</h2>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Opens" type="time" value={r.opens.slice(0, 5)} onChange={(e) => { set({ opens: e.target.value }); }} />
          <Input label="Closes" type="time" value={r.closes.slice(0, 5)} onChange={(e) => { set({ closes: e.target.value }); }} />
        </div>
        <Input label="Grace minutes" numeric value={String(r.grace_min)}
          hint={`Late after ${hmLabel(addMinutes(r.opens, r.grace_min))}. Check-in opens ${r.early_min} min before opening.`}
          onChange={(e) => { set({ grace_min: Number(e.target.value.replace(/\D/g, '') || 0) }); }} />
        <p className="text-sm text-ink-2">
          {closesNextDay(r)
            ? 'Closes after midnight: the day runs until closing the next morning, and everyone is checked out then.'
            : 'Everyone is checked out automatically at closing time.'}
        </p>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink-2">Weekly off (paid)</span>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => {
              const on = r.weekly_off.includes(i);
              return (
                <button key={d} type="button"
                  className={cx('h-11 min-w-12 rounded-md border px-2 font-medium', on ? 'border-ink bg-ink text-canvas' : 'border-line-strong bg-surface')}
                  aria-pressed={on}
                  onClick={() => { set({ weekly_off: on ? r.weekly_off.filter((x) => x !== i) : [...r.weekly_off, i].sort() }); }}>
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-md font-semibold">Late rule (per calendar month)</h2>
        <Input label="Free lates (warning only)" numeric value={String(r.free_lates)}
          onChange={(e) => { set({ free_lates: Number(e.target.value.replace(/\D/g, '') || 0) }); }} />
        <Input label="Fine per late after that" prefix="₹" numeric value={fine} error={finePaise === undefined ? 'Enter an amount' : undefined}
          onChange={(e) => { setFine(e.target.value); }} />
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">
            {r.late_fine_every ? `Fine every late from the ${ordinal(r.free_lates + 1)} on` : `Fine only the ${ordinal(r.free_lates + 1)} late`}
          </span>
          <Switch label="Fine every later late" checked={r.late_fine_every} onChange={(v) => { set({ late_fine_every: v }); }} />
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-md font-semibold">Shop location</h2>
        <p className="num text-sm text-ink-2">
          {r.lat.toFixed(6)}, {r.lng.toFixed(6)} ·{' '}
          <a className="text-accent underline" href={`https://www.google.com/maps?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">
            see on map
          </a>
        </p>
        <Button type="button" variant="secondary" size="lg" busy={locating}
          onClick={() => {
            setLocating(true);
            currentPosition().then(
              (pos) => {
                setLocating(false);
                set({ lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) });
                setFix(`Got it (±${Math.round(pos.coords.accuracy)} m). Press Save to keep it.`);
              },
              () => {
                setLocating(false);
                setFix('Could not get the location. Allow location and turn on GPS.');
              },
            );
          }}>
          <Icon icon={Crosshair} size={20} /> Set shop location here
        </Button>
        {fix ? <p className="text-sm text-warning">{fix}</p> : null}
        <div className="grid grid-cols-2 gap-3">
          <Input label="Radius (m)" numeric value={String(r.radius_m)}
            onChange={(e) => { set({ radius_m: Number(e.target.value.replace(/\D/g, '') || 0) }); }} />
          <Input label="Accuracy limit (m)" numeric value={String(r.max_accuracy_m)}
            onChange={(e) => { set({ max_accuracy_m: Number(e.target.value.replace(/\D/g, '') || 0) }); }} />
        </div>
      </Card>

      <Segmented<'today' | 'tomorrow'> label="Apply changes from" value={when} onChange={setWhen}
        options={[{ value: 'today', label: 'Today' }, { value: 'tomorrow', label: 'Tomorrow' }]} />
      <Button type="submit" variant="primary" size="lg" busy={busy}>
        Save settings
      </Button>
    </form>
  );
}

function addMinutes(time: string, minutes: number): string {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const t = h * 60 + m + minutes;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function ordinal(n: number): string {
  return `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
}

function Holidays({ shopId }: { shopId: string }) {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['holidays', shopId], queryFn: () => listHolidays(db, shopId) });
  const [day, setDay] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const after = async () => {
    setBusy(false);
    await queryClient.invalidateQueries({ queryKey: ['holidays'] });
    await queryClient.invalidateQueries({ queryKey: ['month'] });
    await queryClient.invalidateQueries({ queryKey: ['live'] });
  };
  const fail = (e: unknown) => {
    setBusy(false);
    toast({ title: e instanceof Error ? e.message : 'Could not save', tone: 'danger' });
  };
  const upcoming = (list.data ?? []).filter((h) => h.day >= `${todayIst().slice(0, 4)}-01-01`);

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-md font-semibold">Holidays (paid)</h2>
      {upcoming.map((h) => (
        <div key={h.id} className="flex items-center justify-between">
          <span className="num">{shortDate(h.day)} · {h.name}</span>
          <button aria-label={`Remove ${h.name}`} className="p-2 text-ink-3"
            onClick={() => { setBusy(true); removeHoliday(db, h.id).then(after, fail); }}>
            <Icon icon={Trash2} size={18} />
          </button>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-3">
        <Input label="Date" type="date" value={day} onChange={(e) => { setDay(e.target.value); }} />
        <Input label="Name" placeholder="Diwali" value={name} onChange={(e) => { setName(e.target.value); }} />
      </div>
      <Button variant="secondary" busy={busy} disabled={!day || !name.trim()}
        onClick={() => {
          setBusy(true);
          addHoliday(db, shopId, day, name).then(async () => { setDay(''); setName(''); await after(); }, fail);
        }}>
        Add holiday
      </Button>
    </Card>
  );
}

function Account({ customerId, role }: { customerId: string; role: string }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-md font-semibold">Account</h2>
      <p className="text-sm text-ink-2">
        Customer ID <span className="num font-medium text-ink">{customerId}</span> · you are {role}
      </p>
      <Input label="New password" type="password" autoComplete="new-password" value={password}
        hint="At least 8 characters." onChange={(e) => { setPassword(e.target.value); }} />
      <Button variant="secondary" busy={busy} disabled={password.length < 8}
        onClick={() => {
          setBusy(true);
          setOwnPassword(db, password).then(
            () => { setBusy(false); setPassword(''); toast({ title: 'Password changed', tone: 'success' }); },
            (e: unknown) => { setBusy(false); toast({ title: e instanceof Error ? e.message : 'Could not change', tone: 'danger' }); },
          );
        }}>
        Change password
      </Button>
      <Button variant="ghost" onClick={() => void signOut(db).then(() => { window.location.href = '/'; })}>
        Sign out
      </Button>
    </Card>
  );
}

/** More than one shop: each has its own location, timings and holidays (set above, per shop). */
function Shops({ orgId, shops, current }: { orgId: string; shops: { id: string; name: string }[]; current: string }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-md font-semibold">Shops</h2>
      <p className="text-sm text-ink-2">
        Each shop has its own location and timings. Staff check in at their own shop. The settings
        above are for <span className="font-medium text-ink">{shops.find((s) => s.id === current)?.name}</span>;
        pick another shop at the top of the screen to change its settings.
      </p>
      <ul className="flex flex-col">
        {shops.map((s) => (
          <li key={s.id} className="flex h-12 items-center justify-between border-b border-line last:border-0">
            <span>{s.name}</span>
            {s.id === current ? <span className="text-sm text-ink-2">Showing</span> : (
              <button className="h-12 px-2 text-sm font-medium text-accent"
                onClick={() => { pickShop(s.id); void queryClient.invalidateQueries(); }}>
                Show
              </button>
            )}
          </li>
        ))}
      </ul>
      <Input label="New shop" placeholder="JK Kolar" value={name} onChange={(e) => { setName(e.target.value); }}
        hint="It starts with this shop's timings. Then stand at the new shop and set its location." />
      <Button variant="secondary" busy={busy} disabled={!name.trim()}
        onClick={() => {
          setBusy(true);
          addShop(db, orgId, name, current).then(
            async (id) => {
              setBusy(false);
              setName('');
              pickShop(id);
              toast({ title: 'Shop added. Set its location while you are there.', tone: 'success' });
              await queryClient.invalidateQueries();
            },
            (e: unknown) => { setBusy(false); toast({ title: e instanceof Error ? e.message : 'Could not add', tone: 'danger' }); },
          );
        }}>
        Add shop
      </Button>
    </Card>
  );
}

/** The key Counter (the café POS) reads attendance with. Shown once. */
function CounterLink({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient();
  const key = useQuery({ queryKey: ['integration-key', orgId], queryFn: () => fetchIntegrationKey(db, orgId) });
  const [shown, setShown] = useState<string>();
  const [busy, setBusy] = useState(false);
  const done = async () => { setBusy(false); await queryClient.invalidateQueries({ queryKey: ['integration-key'] }); };
  const fail = (e: unknown) => { setBusy(false); toast({ title: e instanceof Error ? e.message : 'Could not save', tone: 'danger' }); };
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-md font-semibold">Connect to Counter</h2>
      <p className="text-sm text-ink-2">
        Counter puts each person&rsquo;s check-in, check-out and minutes worked in the café&rsquo;s
        sheets. Make a key and give it to Counter support. Counter can only read attendance.
      </p>
      {shown ? (
        <div className="flex flex-col gap-2 rounded-md border border-line p-3">
          <p className="text-sm font-medium">Copy this key now. It is not shown again.</p>
          <p className="num break-all font-mono text-sm">{shown}</p>
          <Button variant="secondary" onClick={() => {
            void navigator.clipboard.writeText(shown).then(() => { toast({ title: 'Copied', tone: 'success' }); });
          }}>
            <Icon icon={Copy} size={18} /> Copy key
          </Button>
        </div>
      ) : key.data ? (
        <p className="text-sm">
          Key ending <span className="num font-medium">{key.data.hint}</span>
          {key.data.lastUsedAt ? ` · last read ${shortDate(key.data.lastUsedAt.slice(0, 10))}` : ' · not used yet'}
        </p>
      ) : (
        <p className="text-sm text-ink-2">No key yet.</p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" busy={busy}
          onClick={() => {
            if (key.data && !confirm('Make a new key? The old one stops working.')) return;
            setBusy(true);
            createIntegrationKey(db, orgId).then(async (k) => { setShown(k); await done(); }, fail);
          }}>
          {key.data ? 'New key' : 'Make a key'}
        </Button>
        <Button variant="danger" busy={busy} disabled={!key.data}
          onClick={() => {
            if (!confirm('Switch the key off? Counter stops reading attendance.')) return;
            setBusy(true);
            setShown(undefined);
            revokeIntegrationKey(db, orgId).then(done, fail);
          }}>
          Switch off
        </Button>
      </div>
    </Card>
  );
}
