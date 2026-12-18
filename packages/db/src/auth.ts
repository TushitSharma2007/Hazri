// Sign-in: owners/admins with email + password (any device); employees with their bound phone.
import { FunctionsFetchError, isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { FriendlyError, friendly, type Db } from './client.ts';
import type { Subscription } from './hq.ts';
import { phoneStorage } from './storage.ts';
import {
  CheckInResponse,
  CheckOutResponse,
  JoinResponse,
  PinResponse,
  type Failure,
} from './contracts.ts';

export type Role = 'owner' | 'admin' | 'employee';

export interface Outlet {
  orgId: string;
  orgName: string;
  shopId: string;
  shopName: string;
}

/** How an outlet is named in a list: the shop, plus the business when the shop name alone is unclear. */
export function outletLabel(outlet: Outlet, all: Outlet[]): string {
  const twice = all.some((o) => o.shopId !== outlet.shopId && o.shopName.toLowerCase() === outlet.shopName.toLowerCase());
  const severalBusinesses = new Set(all.map((o) => o.orgName.toLowerCase())).size > 1;
  return (twice || severalBusinesses) && !outlet.shopName.toLowerCase().includes(outlet.orgName.toLowerCase())
    ? `${outlet.orgName} · ${outlet.shopName}`
    : outlet.shopName;
}

export interface Me {
  userId: string;
  name: string;
  role: Role;
  orgId: string;
  orgName: string;
  customerId: string;
  shopId: string;
  shopName: string;
  /** Every shop of the business, oldest first. */
  shops: { id: string; name: string }[];
  /**
   * Owners and admins: every shop of every business they run with this login (one login can own
   * several Hazri clients), so the app can switch between them.
   */
  outlets: Outlet[];
  employeeId?: string;
  joinDate?: string;
  /** Staff: when their shift starts (HH:MM), if they have one; late is measured from it. */
  shiftStart?: string;
  /** Owners and admins only. */
  subscription?: Subscription;
}

export async function signInWithPassword(
  db: Db,
  email: string,
  password: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return { ok: true };
  return {
    ok: false,
    message:
      error.code === 'invalid_credentials'
        ? 'That email and password don’t match.'
        : 'Couldn’t sign in. Check your connection and try again.',
  };
}

/** A failed session renewal that does not mean signed out: network, timeout, server error. */
function isTemporary(error: unknown): boolean {
  if (isAuthRetryableFetchError(error)) return true;
  if (isAuthApiError(error)) return error.status === 0 || error.status === 429 || error.status >= 500;
  return error instanceof Error && /fetch|network|timeout|load failed/i.test(error.message);
}

export async function signOut(db: Db): Promise<void> {
  await db.auth.signOut({ scope: 'local' });
}

export async function setOwnPassword(db: Db, password: string): Promise<void> {
  const { error } = await db.auth.updateUser({ password });
  if (error) throw friendly(error);
}

export async function hasSession(db: Db): Promise<boolean> {
  const { data } = await db.auth.getSession();
  return data.session !== null;
}

/**
 * Who is signed in, in which business, with which role. Null only when really signed out.
 * Opening the app after a while means the 1-hour access token has expired and must be renewed.
 * If renewing fails because of the network (phone just woke, weak signal) or a server hiccup,
 * the saved session is still good: throw, so the screen says "try again" and retries by itself,
 * instead of sending the person to sign in.
 */
const SHOP_KEY = 'hazri.shop';

/** The shop an owner or admin is looking at on this phone. */
export function pickedShop(): string | null {
  try {
    return globalThis.localStorage.getItem(SHOP_KEY);
  } catch {
    return null;
  }
}

export function pickShop(shopId: string): void {
  try {
    globalThis.localStorage.setItem(SHOP_KEY, shopId);
  } catch {
    // Private mode: the first shop is used.
  }
}

export async function getMe(db: Db): Promise<Me | null> {
  const { data: session, error: sessionError } = await db.auth.getSession();
  if (sessionError && isTemporary(sessionError)) {
    throw new FriendlyError('No internet. Check your connection and try again.');
  }
  const user = session.session?.user;
  if (!user) return null;

  // One login can run several businesses (an owner whose outlets were set up as separate clients).
  const { data: memberships, error } = await db
    .from('memberships')
    .select('org_id, role, created_at, orgs(name, customer_id)')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .order('created_at')
    .limit(20);
  if (error) throw friendly(error);
  const orgIds = memberships.map((x) => x.org_id);
  if (orgIds.length === 0) return null;

  const [{ data: allShops }, { data: profile }, { data: employees }] = await Promise.all([
    db.from('shops').select('id, name, org_id').in('org_id', orgIds).order('created_at').limit(200),
    db.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
    db.from('employees').select('id, name, join_date, shop_id, shift_start').eq('user_id', user.id).limit(1),
  ]);
  const employee = employees?.[0];
  const outlets: Outlet[] = [];
  for (const x of memberships) {
    if (x.role === 'employee') continue;
    for (const s of allShops ?? []) {
      if (s.org_id === x.org_id) outlets.push({ orgId: x.org_id, orgName: x.orgs.name, shopId: s.id, shopName: s.name });
    }
  }
  // Staff: their own shop. Owners and admins: the shop they picked on this phone, in any of
  // their businesses; otherwise the first shop of the first business.
  const picked = employee?.shop_id ?? pickedShop();
  const shop = allShops?.find((s) => s.id === picked) ?? allShops?.find((s) => s.org_id === orgIds[0]);
  if (!shop) return null;
  const m = memberships.find((x) => x.org_id === shop.org_id);
  if (!m?.orgs) return null;
  const shops = (allShops ?? []).filter((s) => s.org_id === m.org_id).map((s) => ({ id: s.id, name: s.name }));

  // Employees are never locked, so only owners and admins are asked about.
  let subscription: Subscription | undefined;
  if (m.role !== 'employee') {
    const { data, error: subscriptionError } = await db.rpc('my_subscription', { p_org: m.org_id });
    if (subscriptionError) throw friendly(subscriptionError);
    subscription = data as unknown as Subscription;
  }

  return {
    userId: user.id,
    name: employee?.name ?? profile?.full_name ?? user.email ?? '',
    role: m.role,
    orgId: m.org_id,
    orgName: m.orgs.name,
    customerId: m.orgs.customer_id,
    shopId: shop.id,
    shopName: shop.name,
    shops,
    outlets,
    ...(employee ? { employeeId: employee.id, joinDate: employee.join_date } : {}),
    ...(employee?.shift_start ? { shiftStart: employee.shift_start.slice(0, 5) } : {}),
    ...(subscription ? { subscription } : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// The bound phone. Its id and secret live only in this browser's storage.
// ---------------------------------------------------------------------------------------------

const DEVICE_KEY = 'hazri.device';

export interface DeviceCredentials {
  deviceId: string;
  deviceSecret: string;
}

export function loadDevice(): DeviceCredentials | null {
  try {
    const raw = phoneStorage.getItem(DEVICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeviceCredentials>;
    return parsed.deviceId && parsed.deviceSecret
      ? { deviceId: parsed.deviceId, deviceSecret: parsed.deviceSecret }
      : null;
  } catch {
    return null;
  }
}

export function forgetDevice(): void {
  phoneStorage.removeItem(DEVICE_KEY);
}

const offline: Failure = {
  ok: false,
  reason: 'offline',
  message: 'No internet. Check your connection and try again.',
};

async function invoke(db: Db, name: string, body: Record<string, unknown>): Promise<unknown> {
  const invoked = await db.functions.invoke<unknown>(name, { body });
  const error: unknown = invoked.error;
  const data: unknown = invoked.data;
  if (error) {
    if (error instanceof FunctionsFetchError) return offline;
    return { ok: false, reason: 'server', message: 'Server problem. Try again in a minute.' };
  }
  return data;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const model = /Android [^;)]*;\s*([^;)]+)/.exec(ua)?.[1];
  return (model ?? (ua.includes('iPhone') ? 'iPhone' : 'Phone')).slice(0, 120);
}

/** Join code + new PIN → this phone becomes the bound device and is signed in. */
export async function joinWithCode(
  db: Db,
  code: string,
  pin: string,
): Promise<{ ok: true } | Failure> {
  const raw = await invoke(db, 'join', { code: code.replace(/\s/g, ''), pin, label: deviceLabel() });
  const parsed = JoinResponse.safeParse(raw);
  if (!parsed.success) return (raw as Failure | undefined)?.ok === false ? (raw as Failure) : offline;
  const result = parsed.data;
  if (!result.ok) return result;
  phoneStorage.setItem(
    DEVICE_KEY,
    JSON.stringify({ deviceId: result.deviceId, deviceSecret: result.deviceSecret }),
  );
  const { error } = await db.auth.setSession({
    access_token: result.accessToken,
    refresh_token: result.refreshToken,
  });
  if (error) return { ok: false, reason: 'session', message: 'Could not sign in. Try again.' };
  return { ok: true };
}

/** Sign back in on the bound phone with the PIN. */
export async function pinSignIn(db: Db, pin: string): Promise<{ ok: true } | Failure> {
  const device = loadDevice();
  if (!device) return { ok: false, reason: 'device', message: 'This phone is not registered.' };
  const raw = await invoke(db, 'auth-pin', { ...device, pin });
  const parsed = PinResponse.safeParse(raw);
  if (!parsed.success) return offline;
  const result = parsed.data;
  if (!result.ok) {
    if (result.reason === 'device') forgetDevice();
    return result;
  }
  const { error } = await db.auth.setSession({
    access_token: result.accessToken,
    refresh_token: result.refreshToken,
  });
  if (error) return { ok: false, reason: 'session', message: 'Could not sign in. Try again.' };
  return { ok: true };
}

export async function checkIn(
  db: Db,
  input: { pin: string; lat: number; lng: number; accuracy: number },
): Promise<CheckInResponse> {
  const device = loadDevice();
  if (!device) return { ok: false, reason: 'device', message: 'This phone is not registered.' };
  const raw = await invoke(db, 'check-in', { ...device, ...input });
  const parsed = CheckInResponse.safeParse(raw);
  if (!parsed.success) return offline;
  if (!parsed.data.ok && parsed.data.reason === 'device') forgetDevice();
  return parsed.data;
}

/** Checks out at the shop, with the PIN (the automatic check-out at closing is for those who forget). */
export async function checkOut(
  db: Db,
  input: { pin: string; lat: number; lng: number; accuracy: number },
): Promise<CheckOutResponse> {
  const device = loadDevice();
  if (!device) return { ok: false, reason: 'device', message: 'This phone is not registered.' };
  const raw = await invoke(db, 'check-in', { ...device, ...input, action: 'out' });
  const parsed = CheckOutResponse.safeParse(raw);
  if (!parsed.success) return offline;
  if (!parsed.data.ok && parsed.data.reason === 'device') forgetDevice();
  return parsed.data;
}

/** Opens a set-up link from Hazri HQ: spends the one-time code and signs the person in. */
export async function verifySetupLink(
  db: Db,
  tokenHash: string,
  type: 'invite' | 'magiclink',
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { data, error } = await db.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error || !data.session) {
    const used = /expired|invalid/i.test(error?.message ?? '');
    return {
      ok: false,
      reason: used
        ? 'This link was already used, or it has expired.'
        : 'Couldn’t open this link. Check your internet and try again.',
    };
  }
  return { ok: true };
}
