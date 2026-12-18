import { checkIn, checkOut, currentRules, fetchMyToday, fetchRules, listHolidays, signOut, todayIst } from '@repo/db';
import { shopDay } from '@repo/hazri-core';
import { lateLabel, weekday } from '@repo/hazri-core';
import { Button, Icon, Sheet, SheetContent, StatusPill, toast } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { DoorOpen, Fingerprint, LogOut, MapPin } from 'lucide-react';
import { useState } from 'react';
import { AppShell, Card } from '../components/AppShell.tsx';
import { InstallCard } from '../components/InstallCard.tsx';
import { PinPad } from '../components/PinPad.tsx';
import { db } from '../lib/db.ts';
import { hmLabel, istTime } from '../lib/format.ts';
import { useFix, type Fix } from '../lib/geo.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/today')({ component: Today });

function greeting(): string {
  const h = Number(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function Today() {
  return (
    <AppShell
      role="employee"
      title="Today"
      action={
        <button
          className="flex items-center gap-1 text-sm text-canvas/80"
          onClick={() => void signOut(db).then(() => { window.location.href = '/'; })}
        >
          <Icon icon={LogOut} size={18} /> Lock
        </button>
      }
    >
      <TodayBody />
    </AppShell>
  );
}

function LocationLine({ fix, radius, maxAccuracy }: { fix: Fix; radius: number; maxAccuracy: number }) {
  if (fix.state === 'waiting') return <p className="text-ink-2">Finding your location…</p>;
  if (fix.state === 'denied') {
    return (
      <p className="text-danger">
        Location is blocked. Tap the lock icon next to the address bar → Permissions → Location → Allow.
      </p>
    );
  }
  if (fix.state === 'error') return <p className="text-warning">{fix.message}</p>;
  if (fix.accuracy > maxAccuracy) {
    return <p className="text-warning">Location not clear (±{fix.accuracy} m). Step near the door or turn on GPS.</p>;
  }
  if (fix.distance <= radius) {
    return (
      <p className="flex items-center gap-1.5 font-medium text-success">
        <Icon icon={MapPin} size={18} /> You’re at the shop · <span className="num">{fix.distance} m</span>
      </p>
    );
  }
  return (
    <p className="text-warning">
      You are <span className="num">{fix.distance} m</span> from the shop.
    </p>
  );
}

function TodayBody() {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const employeeId = me?.employeeId ?? '';
  const shopId = me?.shopId ?? '';
  const rules = useQuery({ queryKey: ['rules', shopId], queryFn: () => fetchRules(db, shopId), enabled: !!shopId });
  const holidays = useQuery({ queryKey: ['holidays', shopId], queryFn: () => listHolidays(db, shopId), enabled: !!shopId });
  // The shop's day: after midnight, a shop that closes the next morning is still on yesterday.
  const day = rules.data ? shopDay(rules.data, new Date()) : todayIst();
  const today = useQuery({
    queryKey: ['my-today', employeeId, day],
    queryFn: () => fetchMyToday(db, employeeId, day),
    enabled: !!employeeId,
    refetchInterval: 60_000,
  });
  const rule = rules.data ? currentRules(rules.data, day) : undefined;
  const fix = useFix(rule);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (!me || !rule) return <p className="p-4 text-ink-2">Loading…</p>;
  const holiday = holidays.data?.find((h) => h.day === day);
  const offToday = holiday ? holiday.name : rule.weekly_off.includes(weekday(day)) ? 'Weekly off' : undefined;
  const lateAfter = (() => {
    const [h = 0, m = 0] = (me.shiftStart ?? rule.opens).split(':').map(Number);
    const t = h * 60 + m + rule.grace_min;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  })();
  const t = today.data;

  const submitOut = (fullPin: string) => {
    if (fix.state !== 'ok') return;
    setBusy(true);
    setError(undefined);
    void checkOut(db, { pin: fullPin, lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy }).then(async (result) => {
      setBusy(false);
      setPin('');
      if (!result.ok) {
        if (result.reason === 'wrong_pin' || result.reason === 'locked') {
          setError(result.message);
          return;
        }
        setOpen(false);
        toast({ title: result.message, tone: 'danger' });
        await queryClient.invalidateQueries({ queryKey: ['my-today'] });
        return;
      }
      setOpen(false);
      const h = Math.floor(result.minutes / 60);
      toast({
        title: `Checked out at ${istTime(result.outAt)}`,
        description: `${String(h)} h ${String(result.minutes % 60)} min today`,
        tone: 'success',
      });
      await queryClient.invalidateQueries({ queryKey: ['my-today'] });
    });
  };

  const submit = (fullPin: string) => {
    if (leaving) {
      submitOut(fullPin);
      return;
    }
    if (fix.state !== 'ok') return;
    setBusy(true);
    setError(undefined);
    void checkIn(db, { pin: fullPin, lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy }).then(async (result) => {
      setBusy(false);
      setPin('');
      if (!result.ok) {
        if (result.reason === 'wrong_pin' || result.reason === 'locked') {
          setError(result.message);
          return;
        }
        setOpen(false);
        toast({ title: result.message, tone: 'danger' });
        await queryClient.invalidateQueries({ queryKey: ['my-today'] });
        return;
      }
      setOpen(false);
      toast({
        title: `Checked in at ${istTime(result.inAt)}`,
        description: result.late
          ? `${lateLabel(result.lateCount, { freeLates: result.freeLates, finePaise: 0, fineEvery: true })} this month`
          : 'On time',
        tone: result.late ? 'neutral' : 'success',
      });
      await queryClient.invalidateQueries({ queryKey: ['my-today'] });
      await queryClient.invalidateQueries({ queryKey: ['month'] });
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-md">
          {greeting()}, <span className="font-semibold">{me.name}</span>
        </p>
        <p className="num text-sm text-ink-2">
          Shop {hmLabel(rule.opens)} – {hmLabel(rule.closes)}
          {me.shiftStart ? ` · your shift ${hmLabel(me.shiftStart)}` : ''} · late after {hmLabel(lateAfter)}
        </p>
      </div>

      {t?.inAt ? (
        <Card className="flex flex-col items-center gap-2 py-8 text-center">
          <p className="text-ink-2">Checked in at</p>
          <p className="num font-display text-3xl font-semibold">{istTime(t.inAt)}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {t.late ? <StatusPill tone="warning">Late</StatusPill> : <StatusPill tone="success">On time</StatusPill>}
            {t.halfDay ? <StatusPill tone="warning">Half day</StatusPill> : null}
          </div>
          {t.outAt ? (
            <p className="num text-ink-2">Checked out {istTime(t.outAt)}</p>
          ) : (
            <div className="mt-2 flex w-full flex-col gap-2">
              <LocationLine fix={fix} radius={rule.radius_m} maxAccuracy={rule.max_accuracy_m} />
              <Button
                variant="secondary"
                className="h-16 text-lg"
                disabled={fix.state !== 'ok'}
                onClick={() => {
                  setError(undefined);
                  setPin('');
                  setLeaving(true);
                  setOpen(true);
                }}
              >
                <Icon icon={DoorOpen} size={24} />
                Check out
              </Button>
              <p className="num text-sm text-ink-2">
                Check out at the shop when you leave. If you forget, it happens at {hmLabel(rule.closes)}.
              </p>
            </div>
          )}
        </Card>
      ) : t?.status === 'absent' || t?.status === 'leave' || t?.status === 'paid_leave' ? (
        <Card className="py-6 text-center">
          <StatusPill tone={t.status === 'absent' ? 'danger' : 'neutral'}>
            {t.status === 'absent' ? 'Absent' : t.status === 'leave' ? 'Leave' : 'Paid leave'}
          </StatusPill>
        </Card>
      ) : (
        <Card className="flex flex-col gap-4">
          {offToday ? <StatusPill tone="neutral">Today: {offToday}</StatusPill> : null}
          <LocationLine fix={fix} radius={rule.radius_m} maxAccuracy={rule.max_accuracy_m} />
          <Button
            variant="accent"
            className="h-24 text-xl"
            disabled={fix.state !== 'ok'}
            onClick={() => {
              setError(undefined);
              setPin('');
              setLeaving(false);
              setOpen(true);
            }}
          >
            <Icon icon={Fingerprint} size={30} />
            Check in
          </Button>
          <p className="text-center text-sm text-ink-2">Check in when you are inside the shop.</p>
        </Card>
      )}

      <InstallCard />

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title={leaving ? 'Enter your PIN to check out' : 'Enter your PIN to check in'}>
          <div className="flex flex-col gap-4 pb-4">
            {error ? <p className="text-center text-danger">{error}</p> : null}
            <PinPad value={pin} onChange={setPin} disabled={busy} onComplete={submit} />
            {busy ? <p className="text-center text-ink-2">{leaving ? 'Checking out…' : 'Checking in…'}</p> : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
