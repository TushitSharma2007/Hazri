// End-to-end smoke test against the LOCAL stack (pnpm db:start + pnpm dev), phone-sized.
// Owner signs in → quick-adds a person → the person joins with the code on a "phone" at the
// shop → sets a PIN → checks in → the owner's Live screen shows them. Screenshots to argv[2].
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:5490';
const out = process.argv[2] ?? '.';
const shop = { latitude: 23.258647, longitude: 77.402467, accuracy: 12 };
const errors = [];
const browser = await chromium.launch();
const phone = { viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

function watch(page, who) {
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${who}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
}

const admin = await (await browser.newContext(phone)).newPage();
watch(admin, 'admin');
await admin.goto(`${base}/login`);
await admin.getByLabel('Email').fill(process.env.OWNER_EMAIL ?? 'owner@hazri.test');
await admin.getByLabel('Password').fill('password123');
await admin.getByRole('button', { name: 'Sign in' }).click();
await admin.getByText('in the shop now').waitFor();
const before = await admin.locator('main').innerText();
await admin.screenshot({ path: `${out}/1-live.png` });

await admin.goto(`${base}/admin/add`);
const name = `Sita ${Date.now() % 10000}`;
await admin.getByLabel('Name 1').fill(name);
await admin.locator('input[placeholder="15000"]').first().fill('12000');
await admin.locator('input[placeholder="0"]').first().fill('500');
await admin.getByRole('button', { name: 'Save all' }).click();
await admin.getByText('Send on WhatsApp').first().waitFor();
await admin.screenshot({ path: `${out}/2-codes.png` });
const href = await admin.getByRole('link', { name: 'Send on WhatsApp' }).first().getAttribute('href');
const code = /code=([A-Z0-9]{8})/.exec(decodeURIComponent(href))[1];
console.log('code', code);

const ctx = await browser.newContext({ ...phone, geolocation: shop, permissions: ['geolocation'] });
const emp = await ctx.newPage();
watch(emp, 'employee');
await emp.goto(`${base}/join?code=${code}`);
await emp.screenshot({ path: `${out}/3-join.png` });
await emp.getByRole('button', { name: 'Next' }).click();
for (const d of '1234') await emp.getByRole('button', { name: d, exact: true }).click();
for (const d of '1234') await emp.getByRole('button', { name: d, exact: true }).click();
await emp.getByText('You’re at the shop').waitFor({ timeout: 20000 });
await emp.screenshot({ path: `${out}/4-today.png` });
await emp.getByRole('button', { name: 'Check in' }).click();
for (const d of '1234') await emp.getByRole('button', { name: d, exact: true }).click();
await emp.getByText('Checked in at').first().waitFor({ timeout: 20000 });
await emp.screenshot({ path: `${out}/5-checked-in.png` });
await emp.goto(`${base}/month`);
await emp.getByText('Present').first().waitFor();
await emp.screenshot({ path: `${out}/6-month.png` });
await emp.goto(`${base}/pay`);
await emp.getByText('Earned so far').first().waitFor();
await emp.screenshot({ path: `${out}/7-pay.png` });

// Realtime: the admin's Live screen updates without a reload.
await admin.goto(`${base}/admin/live`);
await admin.getByText(name).waitFor();
await admin.screenshot({ path: `${out}/8-live-after.png` });

// Half day from Live: tap the person → check out now → Half day with an out time.
await admin.getByRole('button', { name: new RegExp(name) }).click();
await admin.getByLabel('Reason (optional)').fill('Went home sick');
await admin.screenshot({ path: `${out}/8b-half-day-sheet.png` });
await admin.getByRole('button', { name: 'Half day · check out now' }).click();
const row = admin.locator('li', { hasText: name });
await row.getByText('Half day').waitFor();
await row.getByText(/· out /).waitFor();
await admin.screenshot({ path: `${out}/8c-live-half-day.png` });
await emp.goto(`${base}/today`);
await emp.getByText('Half day').first().waitFor();
await emp.screenshot({ path: `${out}/8d-employee-half-day.png` });

// Audit a day: yesterday has no record (paid as present) → mark absent → Register shows A.
const yesterday = new Date(Date.now() + 5.5 * 3600e3 - 86400e3).toISOString().slice(0, 10);
if (yesterday.slice(0, 7) === new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7)) {
  await admin.goto(`${base}/admin/register`);
  await admin.getByRole('link', { name: 'Audit a day: mark who did not come' }).click();
  const person = admin.getByRole('switch', { name: new RegExp(name) });
  await person.getByText('No record · paid as present').waitFor();
  await person.click();
  await person.getByText('Absent').waitFor();
  await admin.screenshot({ path: `${out}/8e-audit-day.png`, fullPage: true });
  await admin.getByRole('button', { name: 'Save 1 change' }).click();
  await admin.getByRole('button', { name: 'No changes' }).waitFor();
  await admin.goto(`${base}/admin/register`);
  await admin.getByRole('button', { name: new RegExp(`${name} .*: Absent`) }).waitFor();
  await admin.screenshot({ path: `${out}/8f-register-absent.png`, fullPage: true });
}
for (const [path, text] of [['/admin/register', 'Tap a day'], ['/admin/staff', 'Quick add staff'], ['/admin/pay', 'Due'], ['/admin/settings', 'Set shop location here']]) {
  await admin.goto(`${base}${path}`);
  await admin.getByText(text).first().waitFor();
  await admin.screenshot({ path: `${out}/9${path.replaceAll('/', '-')}.png`, fullPage: true });
}
// Employee cannot open admin screens.
await emp.goto(`${base}/admin/live`);
await emp.waitForURL('**/today');

// Old staff: switch the person off → they move to the closed "Old staff" list → delete for good.
admin.on('dialog', (d) => void d.accept());
await admin.goto(`${base}/admin/staff`);
const person = admin.getByRole('button', { name: new RegExp(name) });
await person.click();
await admin.getByRole('button', { name: /^(Switch off|Deactivate)/ }).click();
await person.waitFor({ state: 'detached' });
if (await admin.getByRole('dialog').isVisible()) await admin.keyboard.press('Escape');
await admin.getByRole('button', { name: /^Old staff/ }).click();
await person.getByText('Left').waitFor();
await admin.screenshot({ path: `${out}/10-old-staff.png`, fullPage: true });
await person.click();
await admin.getByRole('button', { name: 'Delete permanently' }).click();
const confirmDelete = admin.getByRole('button', { name: 'Delete', exact: true });
if (await confirmDelete.isEnabled()) throw new Error('Delete must wait for the typed word');
await admin.getByLabel('Type DELETE to confirm').fill('delete');
await confirmDelete.scrollIntoViewIfNeeded();
await admin.screenshot({ path: `${out}/11-delete.png` });
await confirmDelete.click();
await admin.getByText(`${name} deleted`).waitFor();
await person.waitFor({ state: 'detached' });
await admin.goto(`${base}/admin/pay`);
await admin.getByText('Due').first().waitFor();
if (await admin.getByText(name).count()) throw new Error('Deleted person is still on Payroll');
await admin.screenshot({ path: `${out}/12-pay-after.png`, fullPage: true });

console.log('before:', before.replace(/\s+/g, ' ').slice(0, 80));
console.log(errors.length ? `CONSOLE ERRORS:\n${errors.join('\n')}` : 'no console errors');
await browser.close();
