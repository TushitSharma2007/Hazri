import type { ClientDetail, Period, SetupLink, Subscription } from '@repo/db/hq';
import { Button, Icon, Input, StatusPill, Switch, Toaster, cx, toast, type StatusTone } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Copy, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from './api.ts';

// Hash routes: #/ list, #/new, #/c/<id>.
function useRoute(): string {
  const [hash, setHash] = useState(window.location.hash || '#/');
  useEffect(() => {
    const on = () => { setHash(window.location.hash || '#/'); };
    window.addEventListener('hashchange', on);
    return () => { window.removeEventListener('hashchange', on); };
  }, []);
  return hash;
}

export function App() {
  const route = useRoute();
  const info = useQuery({ queryKey: ['info'], queryFn: api.info });
  const live = info.data?.label.startsWith('Live') ?? false;
  return (
    <div className="min-h-dvh bg-canvas">
      <header className={cx('flex h-14 items-center justify-between px-6 text-canvas', live ? 'bg-ink' : 'bg-accent')}>
        <a href="#/" className="font-display text-lg font-semibold">Hazri HQ</a>
        <span className="text-sm">{info.data?.label ?? (info.error ? info.error.message : '…')}</span>
      </header>
      <main className="mx-auto max-w-4xl p-6">
        {route.startsWith('#/new') ? (
          <NewClient />
        ) : route.startsWith('#/c/') ? (
          <ClientPage id={route.slice(4)} />
        ) : (
          <ClientList />
        )}
      </main>
      <Toaster />
    </div>
  );
}

function subLook(s: Subscription): { label: string; tone: StatusTone } {
  switch (s.state) {
    case 'none':
      return { label: 'No periods (active)', tone: 'neutral' };
    case 'active':
      return { label: `Active · ${s.daysLeft ?? 0} days left`, tone: 'success' };
    case 'grace':
      return { label: `Grace until ${s.graceUntil ?? ''}`, tone: 'warning' };
    default:
      return { label: 'Locked', tone: 'danger' };
  }
}

function Box({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-md font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function ClientList() {
  const list = useQuery({ queryKey: ['clients'], queryFn: api.clients });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold">Clients</h1>
        <Button asChild variant="accent">
          <a href="#/new"><Icon icon={Plus} size={18} /> New client</a>
        </Button>
      </div>
      {list.error ? <p className="text-danger">{list.error.message}</p> : null}
      <table className="w-full overflow-hidden rounded-lg border border-line bg-surface text-left">
        <thead className="bg-sunken text-sm text-ink-2">
          <tr>
            <th className="p-3">ID</th><th className="p-3">Business</th><th className="p-3">Owner</th>
            <th className="p-3">Staff</th><th className="p-3">Subscription</th>
          </tr>
        </thead>
        <tbody>
          {(list.data ?? []).map((c) => {
            const look = subLook(c.subscription);
            return (
              <tr key={c.id} className="cursor-pointer border-t border-line hover:bg-sunken" onClick={() => { window.location.hash = `#/c/${c.id}`; }}>
                <td className="num p-3 font-medium">{c.customerId}</td>
                <td className="p-3">{c.name}{c.city ? <span className="text-ink-2"> · {c.city}</span> : null}</td>
                <td className="p-3 text-sm">{c.owner ? <>{c.owner.name}<br /><span className="text-ink-2">{c.owner.email}</span></> : '—'}</td>
                <td className="num p-3">{c.staffCount} / {c.employeeLimit}</td>
                <td className="p-3"><StatusPill tone={look.tone}>{look.label}</StatusPill></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {list.data?.length === 0 ? <p className="text-ink-2">No clients yet.</p> : null}
    </div>
  );
}

export function LinkCard({ link, business }: { link: SetupLink; business: string }) {
  const text = [
    `Namaste ${link.name}, your Hazri account for ${business} is ready.`,
    '',
    `Open this link, tap Continue and choose your password: ${link.link}`,
    '',
    'The link works once.',
  ].join('\n');
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
      <p className="font-medium">{link.name} <span className="text-sm text-ink-2">({link.role}) · {link.email}</span></p>
      <p className="truncate text-xs text-ink-2" data-testid="setup-link">{link.link}</p>
      <div className="flex gap-2">
        <Button asChild variant="accent">
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
            <Icon icon={MessageCircle} size={18} /> Send on WhatsApp
          </a>
        </Button>
        <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(link.link).then(() => { toast({ title: 'Link copied' }); })}>
          <Icon icon={Copy} size={18} /> Copy link
        </Button>
      </div>
    </div>
  );
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const num = (s: string) => Number(s.replace(/[^\d.]/g, '') || 0);

function NewClient() {
  const info = useQuery({ queryKey: ['info'], queryFn: api.info });
  const queryClient = useQueryClient();
  const [f, setF] = useState({
    customerId: '', name: '', city: 'Bhopal', shopName: 'Main shop', maps: '', lat: '', lng: '',
    radiusM: '50', maxAccuracyM: '60', opens: '12:30', closes: '21:45', graceMin: '5', weeklyOff: [0],
    freeLates: '2', lateFine: '100', lateFineEvery: true, ownerName: '', ownerEmail: '', ownerMobile: '',
    adminName: '', adminEmail: '', employeeLimit: '20', graceDays: '7', periodDays: '14', periodAmount: '0',
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ id: string; customerId: string; links: SetupLink[] }>();
  const set = (patch: Partial<typeof f>) => { setF((x) => ({ ...x, ...patch })); };
  const customerId = (f.customerId !== '' ? f.customerId : info.data?.nextCustomerId) ?? '';

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-2xl font-semibold">{f.name} is set up as {done.customerId}</h1>
        <p className="text-ink-2">Send each person their set-up link. They tap Continue and choose their own password.</p>
        {done.links.map((l) => <LinkCard key={l.email} link={l} business={f.name} />)}
        <Button asChild variant="secondary"><a href={`#/c/${done.id}`}>Open client page</a></Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        api.create({
          customerId, name: f.name, city: f.city, shopName: f.shopName,
          lat: Number(f.lat), lng: Number(f.lng), radiusM: num(f.radiusM), maxAccuracyM: num(f.maxAccuracyM),
          opens: f.opens, closes: f.closes, graceMin: num(f.graceMin), weeklyOff: f.weeklyOff,
          freeLates: num(f.freeLates), lateFinePaise: Math.round(num(f.lateFine) * 100), lateFineEvery: f.lateFineEvery,
          ownerName: f.ownerName, ownerEmail: f.ownerEmail, ownerMobile: f.ownerMobile,
          adminName: f.adminName, adminEmail: f.adminEmail.trim(), employeeLimit: num(f.employeeLimit),
          graceDays: num(f.graceDays), periodDays: num(f.periodDays), periodAmountPaise: Math.round(num(f.periodAmount) * 100),
        }).then(
          async (r) => { setBusy(false); setDone(r); await queryClient.invalidateQueries(); },
          (err: unknown) => { setBusy(false); toast({ title: err instanceof Error ? err.message : 'Could not create', tone: 'danger' }); },
        );
      }}
    >
      <a href="#/" className="flex items-center gap-1 text-ink-2"><Icon icon={ArrowLeft} size={16} /> Clients</a>
      <h1 className="font-display text-2xl font-semibold">New client</h1>
      <Box title="Business">
        <div className="grid grid-cols-3 gap-3">
          <Input label="Customer ID" value={customerId} onChange={(e) => { set({ customerId: e.target.value.toUpperCase() }); }} />
          <Input label="Business name" required value={f.name} onChange={(e) => { set({ name: e.target.value }); }} />
          <Input label="City" value={f.city} onChange={(e) => { set({ city: e.target.value }); }} />
        </div>
      </Box>
      <Box title="Shop">
        <Input label="Shop name" required value={f.shopName} onChange={(e) => { set({ shopName: e.target.value }); }} />
        <div className="flex items-end gap-2">
          <Input className="flex-1" label="Google Maps link (or “lat, lng”)" value={f.maps} onChange={(e) => { set({ maps: e.target.value }); }} />
          <Button
            variant="secondary"
            onClick={() => {
              api.maps(f.maps).then(
                (p) => { if (p) set({ lat: String(p.lat), lng: String(p.lng) }); else toast({ title: 'No location found in that link', tone: 'danger' }); },
                (err: unknown) => { toast({ title: err instanceof Error ? err.message : 'Could not read', tone: 'danger' }); },
              );
            }}
          >
            Read location
          </Button>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <Input label="Latitude" required value={f.lat} onChange={(e) => { set({ lat: e.target.value }); }} />
          <Input label="Longitude" required value={f.lng} onChange={(e) => { set({ lng: e.target.value }); }} />
          <Input label="Radius (m)" value={f.radiusM} onChange={(e) => { set({ radiusM: e.target.value }); }} />
          <Input label="Accuracy limit (m)" value={f.maxAccuracyM} onChange={(e) => { set({ maxAccuracyM: e.target.value }); }} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Input label="Opens" type="time" value={f.opens} onChange={(e) => { set({ opens: e.target.value }); }} />
          <Input label="Closes" type="time" value={f.closes} onChange={(e) => { set({ closes: e.target.value }); }} />
          <Input label="Grace minutes" value={f.graceMin} onChange={(e) => { set({ graceMin: e.target.value }); }} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-2">Weekly off:</span>
          {DAYS.map((d, i) => (
            <button key={d} type="button" aria-pressed={f.weeklyOff.includes(i)}
              className={cx('h-9 rounded-md border px-3', f.weeklyOff.includes(i) ? 'border-ink bg-ink text-canvas' : 'border-line-strong')}
              onClick={() => { set({ weeklyOff: f.weeklyOff.includes(i) ? f.weeklyOff.filter((x) => x !== i) : [...f.weeklyOff, i] }); }}>
              {d}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 items-end gap-3">
          <Input label="Free lates / month" value={f.freeLates} onChange={(e) => { set({ freeLates: e.target.value }); }} />
          <Input label="Late fine ₹" value={f.lateFine} onChange={(e) => { set({ lateFine: e.target.value }); }} />
          <div className="flex h-tap items-center gap-2">
            <Switch label="Fine every later late" checked={f.lateFineEvery} onChange={(v) => { set({ lateFineEvery: v }); }} />
            <span className="text-sm">Fine every later late</span>
          </div>
        </div>
      </Box>
      <Box title="People (they set their own passwords)">
        <div className="grid grid-cols-3 gap-3">
          <Input label="Owner name" required value={f.ownerName} onChange={(e) => { set({ ownerName: e.target.value }); }} />
          <Input label="Owner email" type="email" required value={f.ownerEmail} onChange={(e) => { set({ ownerEmail: e.target.value }); }} />
          <Input label="Owner mobile" value={f.ownerMobile} onChange={(e) => { set({ ownerMobile: e.target.value }); }} />
          <Input label="Second admin name (optional)" value={f.adminName} onChange={(e) => { set({ adminName: e.target.value }); }} />
          <Input label="Second admin email" type="email" value={f.adminEmail} onChange={(e) => { set({ adminEmail: e.target.value }); }} />
        </div>
      </Box>
      <Box title="Plan">
        <div className="grid grid-cols-4 gap-3">
          <Input label="Employee limit" value={f.employeeLimit} onChange={(e) => { set({ employeeLimit: e.target.value }); }} />
          <Input label="First period (days, 0 = none)" value={f.periodDays} onChange={(e) => { set({ periodDays: e.target.value }); }} />
          <Input label="Price ₹ (0 = trial)" value={f.periodAmount} onChange={(e) => { set({ periodAmount: e.target.value }); }} />
          <Input label="Grace days" value={f.graceDays} onChange={(e) => { set({ graceDays: e.target.value }); }} />
        </div>
      </Box>
      <Button type="submit" variant="primary" size="lg" busy={busy}>Create client</Button>
    </form>
  );
}

function ClientPage({ id }: { id: string }) {
  const client = useQuery({ queryKey: ['client', id], queryFn: () => api.client(id) });
  if (client.error) return <p className="text-danger">{client.error.message}</p>;
  if (!client.data) return <p className="text-ink-2">Loading…</p>;
  return <ClientBody key={client.data.id} c={client.data} />;
}

function ClientBody({ c }: { c: ClientDetail }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries();
  const fail = (err: unknown) => { toast({ title: err instanceof Error ? err.message : 'Failed', tone: 'danger' }); };
  const [d, setD] = useState({ name: c.name, city: c.city ?? '', ownerMobile: c.ownerMobile ?? '', employeeLimit: String(c.employeeLimit), graceDays: String(c.graceDays) });
  const [links, setLinks] = useState<SetupLink[]>([]);
  const [admin, setAdmin] = useState({ name: '', email: '' });
  const look = subLook(c.subscription);
  const rules = c.shop?.rules as { opens?: string; closes?: string; lat?: number; lng?: number; radius_m?: number } | undefined;

  return (
    <div className="flex flex-col gap-4">
      <a href="#/" className="flex items-center gap-1 text-ink-2"><Icon icon={ArrowLeft} size={16} /> Clients</a>
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold"><span className="num">{c.customerId}</span> · {c.name}</h1>
        <StatusPill tone={look.tone}>{look.label}</StatusPill>
      </div>
      <p className="num text-sm text-ink-2">
        {c.shops.length === 1 ? `${c.shop?.name ?? ''} · ${rules?.opens?.slice(0, 5) ?? ''}–${rules?.closes?.slice(0, 5) ?? ''} · ${String(rules?.lat)}, ${String(rules?.lng)} · ${String(rules?.radius_m)} m · ` : `${String(c.shops.length)} outlets · `}staff {c.staffCount}/{c.employeeLimit}
      </p>

      <Outlets c={c} />

      <Box title="Details">
        <div className="grid grid-cols-3 gap-3">
          <Input label="Business name" value={d.name} onChange={(e) => { setD({ ...d, name: e.target.value }); }} />
          <Input label="City" value={d.city} onChange={(e) => { setD({ ...d, city: e.target.value }); }} />
          <Input label="Owner mobile" value={d.ownerMobile} onChange={(e) => { setD({ ...d, ownerMobile: e.target.value }); }} />
          <Input label="Employee limit" value={d.employeeLimit} onChange={(e) => { setD({ ...d, employeeLimit: e.target.value }); }} />
          <Input label="Grace days" value={d.graceDays} onChange={(e) => { setD({ ...d, graceDays: e.target.value }); }} />
        </div>
        <Button variant="primary" onClick={() => {
          api.update(c.id, { name: d.name, city: d.city, ownerMobile: d.ownerMobile, employeeLimit: num(d.employeeLimit), graceDays: num(d.graceDays) })
            .then(async () => { toast({ title: 'Saved', tone: 'success' }); await refresh(); }, fail);
        }}>Save details</Button>
      </Box>

      <Box title="People">
        {c.people.map((p) => (
          <div key={p.userId} className="flex items-center justify-between gap-3 border-b border-line pb-2">
            <div>
              <p className="font-medium">{p.name} <span className="text-sm text-ink-2">({p.role})</span></p>
              <p className="text-sm text-ink-2">{p.email} · {p.lastSignIn ? `last sign-in ${p.lastSignIn.slice(0, 10)}` : 'never signed in'}</p>
            </div>
            <Button variant="secondary" onClick={() => { api.setupLink(c.id, p.userId).then((l) => { setLinks([l]); }, fail); }}>New set-up link</Button>
          </div>
        ))}
        {links.map((l) => <LinkCard key={l.link} link={l} business={c.name} />)}
        <div className="grid grid-cols-3 items-end gap-3">
          <Input label="Add admin: name" value={admin.name} onChange={(e) => { setAdmin({ ...admin, name: e.target.value }); }} />
          <Input label="Email" type="email" value={admin.email} onChange={(e) => { setAdmin({ ...admin, email: e.target.value }); }} />
          <Button variant="secondary" disabled={!admin.name || !admin.email} onClick={() => {
            api.addAdmin(c.id, admin).then(async (l) => { setLinks([l]); setAdmin({ name: '', email: '' }); await refresh(); }, fail);
          }}>Add admin</Button>
        </div>
      </Box>

      <Periods c={c} />
    </div>
  );
}

type ShopRules = { opens?: string; closes?: string; lat?: number; lng?: number; radius_m?: number } | undefined;

/** Every outlet of the client, and adding one. The owner signs in once and switches between them in the app. */
function Outlets({ c }: { c: ClientDetail }) {
  const queryClient = useQueryClient();
  const [f, setF] = useState({ name: '', maps: '', lat: '', lng: '', opens: '', closes: '' });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => { setF((x) => ({ ...x, ...patch })); };
  const first = c.shop?.rules as ShopRules;
  const opens = f.opens !== '' ? f.opens : (first?.opens?.slice(0, 5) ?? '09:00');
  const closes = f.closes !== '' ? f.closes : (first?.closes?.slice(0, 5) ?? '22:00');
  return (
    <Box title="Outlets">
      {c.shops.map((s) => {
        const r = s.rules as ShopRules;
        return (
          <div key={s.id} className="flex items-center justify-between gap-3 border-b border-line pb-2">
            <p className="font-medium">{s.name}</p>
            <p className="num text-sm text-ink-2">
              {r?.opens?.slice(0, 5)}–{r?.closes?.slice(0, 5)} · {r?.lat}, {r?.lng} · {r?.radius_m} m · staff {s.staffCount}
            </p>
          </div>
        );
      })}
      <p className="text-sm text-ink-2">
        Add the client’s other outlets here, not as a new client: the owner then signs in once and picks the outlet.
        Late rules and weekly off are copied from {c.shop?.name ?? 'the first outlet'}.
      </p>
      <div className="grid grid-cols-3 items-end gap-3">
        <Input label="New outlet name" value={f.name} onChange={(e) => { set({ name: e.target.value }); }} />
        <Input label="Opens" type="time" value={opens} onChange={(e) => { set({ opens: e.target.value }); }} />
        <Input label="Closes" type="time" value={closes} onChange={(e) => { set({ closes: e.target.value }); }} />
      </div>
      <div className="flex items-end gap-2">
        <Input className="flex-1" label="Google Maps link (or “lat, lng”)" value={f.maps} onChange={(e) => { set({ maps: e.target.value }); }} />
        <Button variant="secondary" onClick={() => {
          api.maps(f.maps).then(
            (p) => { if (p) set({ lat: String(p.lat), lng: String(p.lng) }); else toast({ title: 'No location found in that link', tone: 'danger' }); },
            (err: unknown) => { toast({ title: err instanceof Error ? err.message : 'Could not read', tone: 'danger' }); },
          );
        }}>Read link</Button>
      </div>
      {f.lat ? <p className="num text-sm text-ink-2">Location {f.lat}, {f.lng}</p> : null}
      <Button variant="primary" busy={busy} disabled={!f.name.trim() || !f.lat} onClick={() => {
        setBusy(true);
        api.addShop(c.id, { name: f.name, lat: Number(f.lat), lng: Number(f.lng), opens, closes }).then(
          async () => {
            setBusy(false);
            setF({ name: '', maps: '', lat: '', lng: '', opens: '', closes: '' });
            toast({ title: 'Outlet added', tone: 'success' });
            await queryClient.invalidateQueries();
          },
          (err: unknown) => { setBusy(false); toast({ title: err instanceof Error ? err.message : 'Could not add', tone: 'danger' }); },
        );
      }}>Add outlet</Button>
    </Box>
  );
}

function Periods({ c }: { c: ClientDetail }) {
  const queryClient = useQueryClient();
  const [edit, setEdit] = useState<Period | 'new'>();
  return (
    <Box title="Subscription periods" action={<Button variant="secondary" onClick={() => { setEdit('new'); }}><Icon icon={Plus} size={16} /> Add period</Button>}>
      {c.periods.length === 0 ? <p className="text-ink-2">No periods: the client is treated as active.</p> : null}
      {c.periods.map((p) => (
        <div key={p.id} className="flex items-center justify-between gap-3 border-b border-line pb-2">
          <button className="text-left" onClick={() => { setEdit(p); }}>
            <p className="num font-medium">{p.starts_on} → {p.ends_on} · ₹{(p.amount_paise / 100).toLocaleString('en-IN')}</p>
            <p className="text-sm text-ink-2">{p.paid_on ? `Paid ${p.paid_on}${p.reference ? ` · UTR ${p.reference}` : ''}` : 'Unpaid'}{p.note ? ` · ${p.note}` : ''}</p>
          </button>
          <Button variant="ghost" aria-label="Delete period" onClick={() => {
            if (!confirm('Delete this period?')) return;
            api.deletePeriod(c.id, p.id).then(() => queryClient.invalidateQueries(), (err: unknown) => { toast({ title: String(err), tone: 'danger' }); });
          }}><Icon icon={Trash2} size={16} /></Button>
        </div>
      ))}
      {edit ? <PeriodForm key={edit === 'new' ? 'new' : edit.id} orgId={c.id} period={edit === 'new' ? undefined : edit} onDone={() => { setEdit(undefined); }} /> : null}
    </Box>
  );
}

function PeriodForm({ orgId, period, onDone }: { orgId: string; period?: Period; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [p, setP] = useState(() => ({
    startsOn: period?.starts_on ?? new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10), endsOn: period?.ends_on ?? '', amount: period ? String(period.amount_paise / 100) : '',
    paidOn: period?.paid_on ?? '', reference: period?.reference ?? '', note: period?.note ?? '',
  }));
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-accent/40 p-4">
      <div className="grid grid-cols-3 gap-3">
        <Input label="Starts" type="date" value={p.startsOn} onChange={(e) => { setP({ ...p, startsOn: e.target.value }); }} />
        <Input label="Ends" type="date" value={p.endsOn} onChange={(e) => { setP({ ...p, endsOn: e.target.value }); }} />
        <Input label="Price ₹" value={p.amount} onChange={(e) => { setP({ ...p, amount: e.target.value }); }} />
        <Input label="Paid on (empty = unpaid)" type="date" value={p.paidOn} onChange={(e) => { setP({ ...p, paidOn: e.target.value }); }} />
        <Input label="UTR / reference" value={p.reference} onChange={(e) => { setP({ ...p, reference: e.target.value }); }} />
        <Input label="Note" value={p.note} onChange={(e) => { setP({ ...p, note: e.target.value }); }} />
      </div>
      <div className="flex gap-2">
        <Button variant="primary" onClick={() => {
          api.savePeriod(orgId, { ...(period ? { id: period.id } : {}), startsOn: p.startsOn, endsOn: p.endsOn, amountPaise: Math.round(num(p.amount) * 100), paidOn: p.paidOn, reference: p.reference, note: p.note })
            .then(async () => { toast({ title: 'Period saved', tone: 'success' }); onDone(); await queryClient.invalidateQueries(); },
              (err: unknown) => { toast({ title: err instanceof Error ? err.message : 'Failed', tone: 'danger' }); });
        }}>Save period</Button>
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}
