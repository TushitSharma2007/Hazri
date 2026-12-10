import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText, inHazriApp, phoneStorage } from './storage.ts';

function memory() {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
    copy: vi.fn(),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('phoneStorage', () => {
  it('uses the browser storage outside the app', () => {
    const browser = memory();
    vi.stubGlobal('localStorage', browser);
    phoneStorage.setItem('a', '1');
    expect(inHazriApp()).toBe(false);
    expect(browser.kept.get('a')).toBe('1');
    expect(phoneStorage.getItem('a')).toBe('1');
    phoneStorage.removeItem('a');
    expect(phoneStorage.getItem('a')).toBeNull();
  });

  it('uses the app storage inside the Hazri app', async () => {
    const browser = memory();
    const phone = memory();
    vi.stubGlobal('localStorage', browser);
    vi.stubGlobal('HazriPhone', phone);
    phoneStorage.setItem('a', '1');
    expect(inHazriApp()).toBe(true);
    expect(phone.kept.get('a')).toBe('1');
    expect(browser.kept.size).toBe(0);
    expect(phoneStorage.getItem('missing')).toBeNull();
    await copyText('hello');
    expect(phone.copy).toHaveBeenCalledWith('hello');
  });
});
