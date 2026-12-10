import { joinWithCode } from '@repo/db';
import { Button, Input } from '@repo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Plain } from '../components/AppShell.tsx';
import { InstallCard } from '../components/InstallCard.tsx';
import { PinPad } from '../components/PinPad.tsx';
import { db } from '../lib/db.ts';

// Employee onboarding (spec §5): code from WhatsApp → choose a 4-digit PIN → this phone is bound.
// The code from the link is kept on the phone, so it is still filled in if they install first
// and the installed app opens at the start page.
const PENDING = 'hazri.pendingCode';

export const Route = createFileRoute('/join')({
  validateSearch: (search: Record<string, unknown>): { code?: string } =>
    typeof search.code === 'string' ? { code: search.code } : {},
  component: Join,
});

function Join() {
  const { code: fromLink } = Route.useSearch();
  if (fromLink) localStorage.setItem(PENDING, fromLink.toUpperCase());
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [code, setCode] = useState(() => (fromLink ?? localStorage.getItem(PENDING) ?? '').toUpperCase());
  const [step, setStep] = useState<'code' | 'pin' | 'confirm'>('code');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = (finalPin: string) => {
    setBusy(true);
    setError(undefined);
    void joinWithCode(db, code, finalPin).then(async (result) => {
      setBusy(false);
      if (!result.ok) {
        setError(result.message);
        setStep('code');
        setPin('');
        setConfirm('');
        return;
      }
      localStorage.removeItem(PENDING);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      void navigate({ to: '/today' });
    });
  };

  return (
    <Plain>
      <h1 className="font-display text-2xl font-semibold">Join your shop</h1>
      {step === 'code' ? (
        <>
          <InstallCard step="1." joining />
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.replace(/\s/g, '').length < 8) {
                setError('The code has 8 letters and numbers.');
                return;
              }
              setError(undefined);
              setStep('pin');
            }}
          >
            <Input
              label="2. Join code"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="ABCD 2345"
              className="[&_input]:num [&_input]:text-xl [&_input]:tracking-widest"
              value={code}
              error={error}
              onChange={(e) => { setCode(e.target.value.toUpperCase()); }}
            />
            <Button type="submit" variant="accent" size="lg">
              Next
            </Button>
          </form>
        </>
      ) : step === 'pin' ? (
        <div className="flex flex-col gap-4">
          <p className="text-center text-md">3. Choose a 4-digit PIN</p>
          <p className="text-center text-sm text-ink-2">You will type it every time you check in.</p>
          {error ? <p className="text-center text-danger">{error}</p> : null}
          <PinPad value={pin} onChange={setPin} onComplete={() => { setError(undefined); setStep('confirm'); }} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-center text-md">Type the same PIN again</p>
          {error ? <p className="text-center text-danger">{error}</p> : null}
          <PinPad
            value={confirm}
            disabled={busy}
            onChange={setConfirm}
            onComplete={(again) => {
              if (again !== pin) {
                setError('The PINs did not match. Choose again.');
                setPin('');
                setConfirm('');
                setStep('pin');
                return;
              }
              submit(again);
            }}
          />
          {busy ? <p className="text-center text-ink-2">Registering this phone…</p> : null}
        </div>
      )}
    </Plain>
  );
}
