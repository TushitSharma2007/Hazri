import { loadDevice, pinSignIn } from '@repo/db';
import { Button } from '@repo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Navigate, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Plain } from '../components/AppShell.tsx';
import { PinPad } from '../components/PinPad.tsx';
import { db } from '../lib/db.ts';
import { useMe } from '../lib/me.ts';

// Signing back in on the bound phone, when the saved session has ended.
export const Route = createFileRoute('/pin')({ component: Pin });

function Pin() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const me = useMe();
  if (me.data || me.isError) return <Navigate to="/" replace />;
  if (!loadDevice()) return <Navigate to="/login" replace />;

  return (
    <Plain>
      <h1 className="text-center font-display text-2xl font-semibold">Enter your PIN</h1>
      {error ? <p className="text-center text-danger">{error}</p> : null}
      <PinPad
        value={pin}
        disabled={busy}
        onChange={setPin}
        onComplete={(full) => {
          setBusy(true);
          void pinSignIn(db, full).then(async (result) => {
            setBusy(false);
            setPin('');
            if (!result.ok) {
              setError(result.message);
              return;
            }
            await queryClient.invalidateQueries({ queryKey: ['me'] });
            void navigate({ to: '/' });
          });
        }}
      />
      <Button asChild variant="ghost">
        <Link to="/join">I have a new join code</Link>
      </Button>
    </Plain>
  );
}
