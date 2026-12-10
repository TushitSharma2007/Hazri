import { Button, Icon } from '@repo/ui';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { canInstall, isInstalled, onInstallChange, promptInstall } from '../lib/install.ts';
import { Card } from './AppShell.tsx';

/**
 * "Install app" while Hazri runs in a browser tab. Hidden once installed. Before joining, Android
 * phones are sent to the Hazri app: it works on old phones and keeps the sign-in. Someone already
 * signed in here is not, because the app would need a new join code.
 */
export function InstallCard({ step, joining = false }: { step?: string; joining?: boolean }) {
  const [available, setAvailable] = useState(canInstall());
  useEffect(() => onInstallChange(() => { setAvailable(canInstall()); }), []);
  if (isInstalled()) return null;
  const ios = /iPhone|iPad/.test(navigator.userAgent);
  if (joining && navigator.userAgent.includes('Android')) {
    return (
      <Card className="flex flex-col gap-3 border-accent/40 bg-accent-soft">
        <h2 className="text-md font-semibold">{step ? `${step} ` : ''}Install the Hazri app first</h2>
        <p className="text-ink-2">
          Open the downloaded file and tap Install. Then open Hazri, tap “I have a join code” and type your code there.
        </p>
        <Button asChild variant="primary" size="lg">
          <a href="/Hazri.apk" download>
            <Icon icon={Download} size={20} />
            Download Hazri app
          </a>
        </Button>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-md font-semibold">{step ? `${step} ` : ''}Put Hazri on your home screen</h2>
      {available ? (
        <Button variant="primary" size="lg" onClick={() => void promptInstall()}>
          <Icon icon={Download} size={20} />
          Install app
        </Button>
      ) : ios ? (
        <p className="text-ink-2">In Safari tap Share, then “Add to Home Screen”.</p>
      ) : (
        <p className="text-ink-2">
          In Chrome tap the menu (⋮ top right), then “Install app” or “Add to Home screen”.
        </p>
      )}
    </Card>
  );
}
