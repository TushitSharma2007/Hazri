import { inHazriApp } from '@repo/db';

// Chrome on Android fires beforeinstallprompt when the app can be installed. We keep it so the
// join screen can show a big "Install app" button.
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    listeners.forEach((l) => {
      l();
    });
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((l) => {
      l();
    });
  });
}

export function canInstall(): boolean {
  return deferred !== null;
}

export function onInstallChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  return outcome === 'accepted';
}

export function isInstalled(): boolean {
  return inHazriApp() || window.matchMedia('(display-mode: standalone)').matches;
}
