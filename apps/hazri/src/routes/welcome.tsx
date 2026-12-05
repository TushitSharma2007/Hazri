import { brand } from '@repo/config/brand';
import { setOwnPassword, verifySetupLink } from '@repo/db';
import { Button, Input } from '@repo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Plain } from '../components/AppShell.tsx';
import { db } from '../lib/db.ts';

// Where an owner's or admin's set-up link lands (made in Hazri HQ, sent on WhatsApp). The code
// is used only when they press Continue: WhatsApp previews open links by themselves and must
// not spend it. Then they choose the password they'll sign in with from now on.
export const Route = createFileRoute('/welcome')({
  validateSearch: (search: Record<string, unknown>): { token?: string; type?: 'invite' | 'magiclink' } => ({
    ...(typeof search.token === 'string' ? { token: search.token } : {}),
    ...(search.type === 'invite' || search.type === 'magiclink' ? { type: search.type } : {}),
  }),
  component: Welcome,
});

function Welcome() {
  const { token, type } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState<string>();
  const session = useQuery({
    queryKey: ['welcome-session'],
    enabled: !token,
    queryFn: async () => (await db.auth.getSession()).data.session,
  });

  if (token && !failed) {
    return (
      <Plain>
        <h1 className="font-display text-3xl font-semibold">Welcome to {brand.hazri.name}</h1>
        <p className="text-ink-2">Your shop is set up. Continue to choose the password you’ll sign in with.</p>
        <Button
          variant="accent"
          size="lg"
          busy={opening}
          onClick={() => {
            setOpening(true);
            void verifySetupLink(db, token, type ?? 'magiclink').then((result) => {
              if (!result.ok) {
                setOpening(false);
                setFailed(result.reason);
                return;
              }
              void queryClient.invalidateQueries({ queryKey: ['me'] });
              void queryClient.invalidateQueries({ queryKey: ['welcome-session'] });
              void navigate({ to: '/welcome', search: {}, replace: true });
            });
          }}
        >
          Continue
        </Button>
      </Plain>
    );
  }

  if (failed || (session.isSuccess && !session.data)) {
    return (
      <Plain>
        <h1 className="font-display text-3xl font-semibold">This link has expired</h1>
        <p className="text-ink-2">
          {failed ?? 'Set-up links work once.'} Call {brand.support.name} on{' '}
          <a href={`tel:${brand.support.phone.replace(/\s/g, '')}`} className="num font-medium text-ink underline">
            {brand.support.phone}
          </a>{' '}
          for a new one, or sign in if you have already set a password.
        </p>
        <Link to="/login" className="font-medium text-accent underline underline-offset-4">
          Sign in
        </Link>
      </Plain>
    );
  }
  if (!session.data) {
    return (
      <Plain>
        <p className="text-ink-2">Opening your link…</p>
      </Plain>
    );
  }
  return <ChoosePassword email={session.data.user.email ?? ''} />;
}

function ChoosePassword({ email }: { email: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <Plain>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (password.length < 8) {
            setError('Use at least 8 characters.');
            return;
          }
          if (password !== again) {
            setError('The two passwords don’t match.');
            return;
          }
          setBusy(true);
          setOwnPassword(db, password).then(
            async () => {
              await queryClient.invalidateQueries({ queryKey: ['me'] });
              void navigate({ to: '/' });
            },
            (err: unknown) => {
              setBusy(false);
              setError(err instanceof Error ? err.message : 'Could not save the password.');
            },
          );
        }}
      >
        <h1 className="font-display text-2xl font-semibold">Choose your password</h1>
        <p className="text-ink-2">
          You’ll sign in with <span className="font-medium text-ink">{email}</span> and this password.
        </p>
        <Input label="Password" type="password" autoComplete="new-password" value={password}
          onChange={(e) => { setPassword(e.target.value); }} />
        <Input label="Type it again" type="password" autoComplete="new-password" value={again} error={error}
          onChange={(e) => { setAgain(e.target.value); }} />
        <Button type="submit" variant="primary" size="lg" busy={busy}>
          Save and open {brand.hazri.name}
        </Button>
      </form>
    </Plain>
  );
}
