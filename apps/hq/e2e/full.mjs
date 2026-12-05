// Full local flow: HQ creates a client → owner opens the set-up link → sets a password → lands in
// the app → quick-adds staff → staff joins on a phone at the shop → checks in → owner sees it.
// Needs: pnpm db:start, pnpm dev (5490), pnpm hq:local (5486). Screenshots to argv[2].
import { chromium } from '@playwright/test';

const out = process.argv[2] ?? '.';
const app = 'http://localhost:5490';
const shop = { latitude: 23.258647, longitude: 77.402467, accuracy: 10 };
const errors = [];
const browser = await chromium.launch();
const watch = (page, who) => {
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${who}: ${m.text()}`); });
};
const stamp = Date.now() % 100000;
const ownerEmail = `owner${stamp}@hazri.test`;

// 1. HQ: new client
const hq = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
watch(hq, 'hq');
await hq.goto('http://127.0.0.1:5486/#/new');
await hq.getByLabel('Business name').fill(`E2E Jewellers ${stamp}`);
await hq.getByLabel('Google Maps link (or “lat, lng”)').fill('https://www.google.com/maps/place/X/@23.258647,77.402467,17z');
await hq.getByRole('button', { name: 'Read location' }).click();
await hq.waitForFunction(() => document.querySelector('input[required][value="23.258647"]') !== null || [...document.querySelectorAll('input')].some((i) => i.value === '23.258647'));
await hq.getByLabel('Opens').fill('00:01');
await hq.getByLabel('Closes').fill('23:58');
await hq.getByLabel('Owner name').fill('E2E Owner');
await hq.getByLabel('Owner email').fill(ownerEmail);
await hq.getByLabel('Owner mobile').fill('9876543210');
await hq.getByLabel('Second admin name (optional)').fill('E2E Admin');
await hq.getByLabel('Second admin email').fill(`admin${stamp}@hazri.test`);
await hq.getByRole('button', { name: 'Create client' }).click();
await hq.getByText('is set up as').waitFor();
await hq.screenshot({ path: `${out}/hq-1-created.png`, fullPage: true });
const links = await hq.getByTestId('setup-link').allInnerTexts();
console.log('links', links.length);
await hq.getByRole('link', { name: 'Open client page' }).click();
await hq.getByText('Subscription periods').waitFor();
await hq.screenshot({ path: `${out}/hq-2-client.png`, fullPage: true });
await hq.goto('http://127.0.0.1:5486/#/');
await hq.getByText(`E2E Jewellers ${stamp}`).waitFor();
await hq.screenshot({ path: `${out}/hq-3-list.png`, fullPage: true });

// 2. Owner opens the set-up link on a phone, sets a password, lands in the app
const phone = { viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true };
const owner = await (await browser.newContext(phone)).newPage();
watch(owner, 'owner');
await owner.goto(links[0]);
await owner.getByRole('button', { name: 'Continue' }).click();
await owner.getByLabel('Password', { exact: true }).fill('owner-pass-123');
await owner.getByLabel('Type it again').fill('owner-pass-123');
await owner.getByRole('button', { name: /Save and open/ }).click();
await owner.getByText('in the shop now').waitFor();
// The link works once.
const again = await (await browser.newContext(phone)).newPage();
await again.goto(links[0]);
await again.getByRole('button', { name: 'Continue' }).click();
await again.getByText('This link has expired').waitFor();

// 3. Quick add → staff joins → checks in
await owner.goto(`${app}/admin/add`);
await owner.getByLabel('Name 1').fill('Ramesh');
await owner.locator('input[placeholder="15000"]').first().fill('15000');
await owner.getByRole('button', { name: 'Save all' }).click();
const href = await owner.getByRole('link', { name: 'Send on WhatsApp' }).first().getAttribute('href');
const code = /code=([A-Z0-9]{8})/.exec(decodeURIComponent(href))[1];
const emp = await (await browser.newContext({ ...phone, geolocation: shop, permissions: ['geolocation'] })).newPage();
watch(emp, 'employee');
await emp.goto(`${app}/join?code=${code}`);
await emp.getByRole('button', { name: 'Next' }).click();
for (const d of '24682468') await emp.getByRole('button', { name: d, exact: true }).click();
await emp.getByText('You’re at the shop').waitFor({ timeout: 20000 });
await emp.getByRole('button', { name: 'Check in' }).click();
for (const d of '2468') await emp.getByRole('button', { name: d, exact: true }).click();
await emp.getByText('Checked in at').first().waitFor({ timeout: 20000 });
await owner.goto(`${app}/admin/live`);
await owner.getByText('Ramesh').waitFor();
await owner.getByText('1 / 1').first().waitFor();
await owner.screenshot({ path: `${out}/hq-4-owner-live.png` });

console.log(errors.length ? `ERRORS:\n${errors.join('\n')}` : 'FULL FLOW OK, no console errors');
await browser.close();
