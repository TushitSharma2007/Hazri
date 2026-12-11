import { brand } from '@repo/config/brand';
import { signOut, type Me } from '@repo/db';
import { Button, toast } from '@repo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { db } from '../lib/db.ts';
import { shortDate } from '../lib/format.ts';
import { Plain } from './AppShell.tsx';

/** All an owner or admin sees once the subscription is locked. Employees never see it. */
export function SubscriptionEnded({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const endsOn = me.subscription?.endsOn;
  return (
    <Plain>
      <div>
        <h1 className="font-display text-2xl font-semibold">Subscription ended</h1>
        <p className="mt-1 text-ink-2">
          {me.orgName} · <span className="num">{me.customerId}</span>
        </p>
      </div>
      <p>
        {endsOn ? <>Your Hazri subscription ended on <span className="num">{shortDate(endsOn)}</span>. </> : null}
        Call {brand.support.name} to renew and open the app again.
      </p>
      <p className="text-ink-2">
        Your staff can still check in, and check-out still happens by itself. Your records are safe.
      </p>
      <a
        href={`tel:${brand.support.phone.replace(/\s/g, '')}`}
        className="num flex min-h-14 items-center justify-center rounded-md bg-ink px-4 text-lg font-semibold text-canvas"
      >
        Call {brand.support.phone}
      </a>
      <Button
        variant="secondary"
        size="lg"
        busy={busy}
        onClick={() => {
          setBusy(true);
          void queryClient.refetchQueries({ queryKey: ['me'] }).then(() => {
            setBusy(false);
            const now = queryClient.getQueryData<Me | null>(['me']);
            if (now?.subscription?.state === 'locked') toast({ title: 'Not renewed yet' });
          });
        }}
      >
        I have renewed, check again
      </Button>
      <Button variant="ghost" onClick={() => void signOut(db).then(() => { window.location.href = '/'; })}>
        Sign out
      </Button>
    </Plain>
  );
}
