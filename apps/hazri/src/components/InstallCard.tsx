import { Button, Icon } from '@repo/ui';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { canInstall, isInstalled, onInstallChange, promptInstall } from '../lib/install.ts';
import { Card } from './AppShell.tsx';

/** "Install app" while the app runs in a Chrome tab. Hidden once installed. */
export function InstallCard({ step }: { step?: string }) {
  const [available, setAvailable] = useState(canInstall());
  useEffect(() => onInstallChange(() => { setAvailable(canInstall()); }), []);
  if (isInstalled()) return null;
  const ios = /iPhone|iPad/.test(navigator.userAgent);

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
