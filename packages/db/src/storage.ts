// Where the sign-in and the phone's registration are kept. In the Hazri Android app that is the
// app's own storage (apps/android PhoneStore): written to disk at once, so swiping the app away
// cannot lose it, and not touched when somebody clears Chrome. In a browser it is localStorage.
interface PhoneBridge {
  getItem: (key: string) => string | null | undefined;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  copy: (text: string) => void;
}

function bridge(): PhoneBridge | undefined {
  return (globalThis as { HazriPhone?: PhoneBridge }).HazriPhone;
}

/** True inside the Hazri Android app, false in a browser or an installed web app. */
export function inHazriApp(): boolean {
  return bridge() !== undefined;
}

export const phoneStorage = {
  getItem(key: string): string | null {
    const phone = bridge();
    return phone ? (phone.getItem(key) ?? null) : localStorage.getItem(key);
  },
  setItem(key: string, value: string): void {
    const phone = bridge();
    if (phone) phone.setItem(key, value);
    else localStorage.setItem(key, value);
  },
  removeItem(key: string): void {
    const phone = bridge();
    if (phone) phone.removeItem(key);
    else localStorage.removeItem(key);
  },
};

export async function copyText(text: string): Promise<void> {
  const phone = bridge();
  if (phone) phone.copy(text);
  else await navigator.clipboard.writeText(text);
}
