// Server-only: Hazri HQ's local server uses this with the SECRET key. Never import it in a page.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@repo/types';
import {
  AddAdmin,
  AddShop,
  CreateClient,
  parseLatLng,
  PeriodInput,
  UpdateClient,
  type ClientDetail,
  type ClientSummary,
  type SetupLink,
} from './hq.ts';

export interface AdminConfig {
  url: string;
  secretKey: string;
}

export type AdminDb = SupabaseClient<Database>;

export class HqError extends Error {}

export function createAdminDb(config: AdminConfig): AdminDb {
  if (!config.secretKey) throw new Error('Hazri HQ needs the secret key.');
  return createClient<Database>(config.url, config.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function fail(error: { message: string }): never {
  throw new HqError(error.message);
}

/**
 * The person's set-up link: our own /welcome page carrying a one-time code (Counter's flow).
 * Nothing is used up until they press Continue, so WhatsApp link previews can't spend it.
 */
export async function setupLink(db: AdminDb, appUrl: string, person: { email: string; name: string; role: string }): Promise<SetupLink> {
  const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email: person.email });
  if (error) fail(error);
  const url = new URL('/welcome', appUrl);
  url.searchParams.set('token', data.properties.hashed_token);
  url.searchParams.set('type', 'magiclink');
  return { ...person, link: url.toString() };
}

export async function listClients(db: AdminDb): Promise<ClientSummary[]> {
  const { data, error } = await db.rpc('hq_list_clients');
  if (error) fail(error);
  return data as unknown as ClientSummary[];
}

export async function nextCustomerId(db: AdminDb): Promise<string> {
  const { data, error } = await db.rpc('hq_next_customer_id');
  if (error) fail(error);
  return data;
}

export async function getClient(db: AdminDb, id: string): Promise<ClientDetail | null> {
  const { data, error } = await db.rpc('hq_client', { p_org: id });
  if (error) fail(error);
  return data as unknown as ClientDetail | null;
}

function istToday(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Creates org, shop, rules and logins (no passwords), the first period, and set-up links. */
export async function createClientOrg(
  db: AdminDb,
  raw: unknown,
  appUrl: string,
): Promise<{ id: string; customerId: string; links: SetupLink[] }> {
  const c = CreateClient.parse(raw);
  if (c.adminEmail && c.adminEmail === c.ownerEmail) throw new HqError('Admin email must differ from the owner’s.');
  const admins = c.adminEmail ? [{ email: c.adminEmail, name: c.adminName || c.adminEmail }] : [];
  const { data, error } = await db.rpc('setup_client', {
    p_customer_id: c.customerId,
    p_business: c.name,
    p_shop: c.shopName,
    p_owner_email: c.ownerEmail,
    p_owner_name: c.ownerName,
    p_lat: c.lat,
    p_lng: c.lng,
    p_opens: c.opens,
    p_closes: c.closes,
    p_admins: admins as never,
    p_radius_m: c.radiusM,
    p_max_accuracy_m: c.maxAccuracyM,
    p_grace_min: c.graceMin,
    p_weekly_off: c.weeklyOff,
    p_free_lates: c.freeLates,
    p_late_fine_paise: c.lateFinePaise,
    p_late_fine_every: c.lateFineEvery,
  });
  if (error) fail(error);
  const orgId = (data as { org_id: string }).org_id;

  const upd = await db.rpc('hq_update_client', {
    p: { id: orgId, city: c.city, ownerMobile: c.ownerMobile, employeeLimit: c.employeeLimit, graceDays: c.graceDays },
  });
  if (upd.error) fail(upd.error);
  if (c.periodDays > 0) {
    const today = istToday();
    const period = await db.rpc('hq_save_period', {
      p: { orgId, startsOn: today, endsOn: addDays(today, c.periodDays - 1), amountPaise: c.periodAmountPaise, note: c.periodAmountPaise === 0 ? 'Trial' : '' },
    });
    if (period.error) fail(period.error);
  }

  const links = [await setupLink(db, appUrl, { email: c.ownerEmail, name: c.ownerName, role: 'owner' })];
  for (const a of admins) links.push(await setupLink(db, appUrl, { ...a, role: 'admin' }));
  return { id: orgId, customerId: c.customerId, links };
}

export async function updateClient(db: AdminDb, id: string, raw: unknown): Promise<void> {
  const u = UpdateClient.parse(raw);
  const { error } = await db.rpc('hq_update_client', { p: { id, ...u } });
  if (error) fail(error);
}

export async function addAdmin(db: AdminDb, id: string, raw: unknown, appUrl: string): Promise<SetupLink> {
  const a = AddAdmin.parse(raw);
  const { error } = await db.rpc('hq_add_admin', { p_org: id, p_email: a.email, p_name: a.name });
  if (error) fail(error);
  return setupLink(db, appUrl, { ...a, role: 'admin' });
}

/** Another outlet for a client: its own location and timings, the other rules from the first shop. */
export async function addShop(db: AdminDb, id: string, raw: unknown): Promise<string> {
  const s = AddShop.parse(raw);
  if (s.opens === s.closes) throw new HqError('Opening and closing can’t be the same time.');
  const { data, error } = await db.rpc('hq_add_shop', {
    p_org: id, p_name: s.name, p_lat: s.lat, p_lng: s.lng, p_opens: s.opens, p_closes: s.closes,
  });
  if (error) fail(error);
  return data;
}

export async function personSetupLink(db: AdminDb, id: string, userId: string, appUrl: string): Promise<SetupLink> {
  const client = await getClient(db, id);
  const person = client?.people.find((p) => p.userId === userId);
  if (!person) throw new HqError('No such person in this client.');
  return setupLink(db, appUrl, { email: person.email, name: person.name, role: person.role });
}

export async function savePeriod(db: AdminDb, orgId: string, raw: unknown): Promise<string> {
  const p = PeriodInput.parse(raw);
  if (p.endsOn < p.startsOn) throw new HqError('The period ends before it starts.');
  const { data, error } = await db.rpc('hq_save_period', { p: { ...p, orgId } });
  if (error) fail(error);
  return data;
}

export async function deletePeriod(db: AdminDb, orgId: string, periodId: string): Promise<void> {
  const { error } = await db.rpc('hq_delete_period', { p_org: orgId, p_id: periodId });
  if (error) fail(error);
}

/** Follows a maps.app.goo.gl short link to the full URL, then reads the coordinates. */
export async function resolveMapsLink(text: string): Promise<{ lat: number; lng: number } | null> {
  const direct = parseLatLng(text);
  if (direct) return direct;
  const url = /https?:\/\/\S+/.exec(text)?.[0];
  if (!url || !/^https:\/\/(maps\.app\.goo\.gl|goo\.gl|www\.google\.[a-z.]+|maps\.google\.[a-z.]+)\//.test(url)) return null;
  const res = await fetch(url, { redirect: 'follow' });
  const found = parseLatLng(res.url) ?? parseLatLng(await res.text());
  return found;
}
