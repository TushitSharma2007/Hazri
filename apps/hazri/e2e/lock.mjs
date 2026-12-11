// Subscription lock, LOCAL stack only (pnpm db:start, functions serve, pnpm dev). Locks the owner's
// business in the local database → every admin screen shows only "Subscription ended" → staff
// still join, check in and see their month and pay → renew → the app opens again.
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:5490';
const email = process.env.OWNER_EMAIL ?? 'owner@hazri.test';
const out = process.argv[2] ?? '.';
if (!/^[\w.+-]+@[\w.-]+$/.test(email)) throw new Error('bad email');
const container = execFileSync('docker', ['ps', '--filter', 'name=supabase_db_hazri', '--format', '{{.Names}}'], { encoding: 'utf8' }).trim().split('\n')[0];
if (!container) throw new Error('local database is not running');
const sql = (q) => execFileSync('docker', ['exec', container, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' });
const org = `(select m.org_id from public.memberships m join auth.users u on u.id = m.user_id where u.email = '${email}' limit 1)`;
// Existing periods are moved 1000 days back while locked, then put back.
const unlock = () => sql(`delete from public.subscription_periods where org_id = ${org} and note = 'e2e lock';
  update public.subscription_periods set starts_on = starts_on + 1000, ends_on = ends_on + 1000, note = nullif(substr(note, 5), '')
  where org_id = ${org} and note like 'e2e:%'`);
const lock = () => sql(`update public.subscription_periods set starts_on = starts_on - 1000, ends_on = ends_on - 1000, note = 'e2e:' || coalesce(note, '') where org_id = ${org};
  insert into public.subscription_periods (org_id, starts_on, ends_on, note) values (${org}, current_date - 400, current_date - 100, 'e2e lock')`);

const shop = { latitude: 23.258647, longitude: 77.402467, accuracy: 12 };
const phone = { viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const browser = await chromium.launch();
try {
  unlock();
  const admin = await (await browser.newContext(phone)).newPage();
  await admin.goto(`${base}/login`);
  await admin.getByLabel('Email').fill(email);
  await admin.getByLabel('Password').fill('password123');
  await admin.getByRole('button', { name: 'Sign in' }).click();
  await admin.getByText('in the shop now').waitFor();
  await admin.goto(`${base}/admin/add`);
  await admin.getByLabel('Name 1').fill(`Lock ${Date.now() % 10000}`);
  await admin.locator('input[placeholder="15000"]').first().fill('12000');
  await admin.getByRole('button', { name: 'Save all' }).click();
  const href = await admin.getByRole('link', { name: 'Send on WhatsApp' }).first().getAttribute('href');
  const code = /code=([A-Z0-9]{8})/.exec(decodeURIComponent(href))[1];

  lock();
  for (const path of ['live', 'register', 'staff', 'pay', 'settings', 'add', 'day']) {
    await admin.goto(`${base}/admin/${path}`);
    await admin.getByRole('heading', { name: 'Subscription ended' }).waitFor();
    if (await admin.getByRole('navigation').count()) throw new Error(`/admin/${path} still shows the tabs`);
  }
  await admin.goto(`${base}/`);
  await admin.getByRole('heading', { name: 'Subscription ended' }).waitFor();
  await admin.screenshot({ path: `${out}/l1-ended.png` });
  console.log('locked: every admin screen shows only "Subscription ended"');

  const ctx = await browser.newContext({ ...phone, geolocation: shop, permissions: ['geolocation'] });
  const emp = await ctx.newPage();
  const pin = async () => { for (const d of '1234') await emp.getByRole('button', { name: d, exact: true }).click(); };
  await emp.goto(`${base}/join?code=${code}`);
  await emp.getByRole('button', { name: 'Next' }).click();
  await pin();
  await pin();
  await emp.getByText('You’re at the shop').waitFor({ timeout: 20_000 });
  await emp.getByRole('button', { name: 'Check in' }).click();
  await pin();
  await emp.getByText('Checked in at').first().waitFor({ timeout: 20_000 });
  await emp.screenshot({ path: `${out}/l2-employee.png` });
  await emp.goto(`${base}/month`);
  await emp.getByText('Present').first().waitFor();
  await emp.goto(`${base}/pay`);
  await emp.getByText('Earned so far').first().waitFor();
  console.log('locked: staff join, check in, see month and pay');

  await admin.getByRole('button', { name: 'I have renewed, check again' }).click();
  await admin.getByText('Not renewed yet').waitFor();
  unlock();
  await admin.getByRole('button', { name: 'I have renewed, check again' }).click();
  await admin.getByText('in the shop now').waitFor();
  console.log('renewed: the app opens again');
  console.log('PASSED');
} finally {
  unlock();
  await browser.close();
}
