import { getMe, outletLabel, phoneStorage, pickShop, signInWithPassword, type Outlet } from '@repo/db';
import { Button, Input } from '@repo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Navigate, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Card, Plain } from '../components/AppShell.tsx';
import { db } from '../lib/db.ts';
import { useMe } from '../lib/me.ts';

export const Route = createFileRoute('/login')({ component: Login });

const LAST_EMAIL = 'hazri.lastEmail';

function Login() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Remembered from the last sign-in on this phone, so signing in again is just the password.
  const [email, setEmail] = useState(() => phoneStorage.getItem(LAST_EMAIL) ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // An owner with more than one outlet picks which one to open, right after signing in.
  const [choose, setChoose] = useState<{ outlets: Outlet[]; current: string }>();
  // Already signed in (the phone reopened on this page): go straight into the app.
  const me = useMe();
  if (choose) {
    return (
      <Plain>
        <h2 className="font-display text-xl font-semibold">Which outlet?</h2>
        <p className="text-ink-2">You can switch later from the top of the screen.</p>
        <ul className="flex flex-col gap-2">
          {choose.outlets.map((o) => (
            <li key={o.shopId}>
              <Button variant={o.shopId === choose.current ? 'primary' : 'secondary'} size="lg" className="w-full justify-start"
                onClick={() => {
                  pickShop(o.shopId);
                  void queryClient.invalidateQueries().then(() => navigate({ to: '/' }));
                }}>
                {outletLabel(o, choose.outlets)}
              </Button>
            </li>
          ))}
        </ul>
      </Plain>
    );
  }
  // Not while signing in: the outlet question may still come.
  if (!busy && (me.data || me.isError)) return <Navigate to="/" replace />;

  return (
    <Plain>
      <Card className="flex flex-col gap-4 border-accent/40 bg-accent-soft">
        <h2 className="font-display text-xl font-semibold">Staff of the shop?</h2>
        <p className="text-ink-2">Use the join code your admin sent you on WhatsApp.</p>
        <Button asChild variant="accent" size="lg">
          <Link to="/join">I have a join code</Link>
        </Button>
      </Card>

      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(undefined);
          void signInWithPassword(db, email, password).then(async (result) => {
            if (!result.ok) {
              setBusy(false);
              setError(result.message);
              return;
            }
            phoneStorage.setItem(LAST_EMAIL, email.trim());
            const signedIn = await getMe(db).catch(() => null);
            if (signedIn && signedIn.outlets.length > 1) {
              setChoose({ outlets: signedIn.outlets, current: signedIn.shopId });
              setBusy(false);
              return;
            }
            await queryClient.invalidateQueries({ queryKey: ['me'] });
            setBusy(false);
            void navigate({ to: '/' });
          });
        }}
      >
        <h2 className="font-display text-xl font-semibold">Owner or admin sign in</h2>
        <Input label="Email" type="email" autoComplete="email" required value={email}
          onChange={(e) => { setEmail(e.target.value); }} />
        <Input label="Password" type="password" autoComplete="current-password" required autoFocus={!!email}
          value={password} error={error} onChange={(e) => { setPassword(e.target.value); }} />
        <Button type="submit" variant="primary" size="lg" busy={busy}>
          Sign in
        </Button>
      </form>
    </Plain>
  );
}
