// Admin stays signed in: reopening the app after a long time (expired access token) while the
// network is down must NOT show the sign-in screen; it recovers when the network is back.
// A session that is really gone (bad refresh token) still goes to sign in.
// Run against the LOCAL stack: OWNER_EMAIL=... node apps/hazri/e2e/session.mjs [screenshot dir]
import { chromium } from '@playwright/test';

const base = process.env.BASE_URL ?? 'http://localhost:5490';
const out = process.argv[2] ?? '.';
const email = process.env.OWNER_EMAIL ?? 'owner@hazri.test';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 360, height: 760 } });
let page = await context.newPage();
const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };

await page.goto(`${base}/login`);
await page.getByLabel('Email').fill(email);
await page.getByLabel('Password').fill('password123');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByText('in the shop now').waitFor();

const expire = (extra = {}) =>
  page.evaluate((patch) => {
    const s = JSON.parse(localStorage.getItem('hazri.auth'));
    Object.assign(s, { expires_at: Math.floor(Date.now() / 1000) - 7200 }, patch);
    localStorage.setItem('hazri.auth', JSON.stringify(s));
  }, extra);

// 1. A day later, the internet is slow to come back as the phone wakes (3 s): opens normally.
await expire();
await page.route('**/auth/v1/token**', (r) => r.abort('internetdisconnected'));
await page.goto(`${base}/`);
await page.waitForTimeout(3000);
await page.unroute('**/auth/v1/token**');
await page.getByText('in the shop now').waitFor({ timeout: 60_000 });
console.log('brief outage: opened Live, no sign in');

// 2. A long outage: says "still signed in", never the sign-in screen, and comes back by itself.
await expire();
await page.route('**/auth/v1/token**', (r) => r.abort('internetdisconnected'));
await page.goto(`${base}/`);
await page.getByText('Could not connect').waitFor({ timeout: 90_000 });
if (page.url().includes('/login')) fail('sent to sign in while offline');
await page.screenshot({ path: `${out}/s1-offline.png` });
await page.unroute('**/auth/v1/token**');
await page.getByText('in the shop now').waitFor({ timeout: 180_000 });
if (page.url().includes('/login')) fail('sent to sign in after the outage');
console.log('long outage: recovered by itself, no sign in');

// 3. Reopen after a long time with internet: renews silently.
await expire();
await page.goto(`${base}/`);
await page.getByText('in the shop now').waitFor({ timeout: 20_000 });
console.log('silent renewal ok');

// 3b. Swiped away from Recents (the page is closed), reopened hours later from the icon.
await expire();
await page.close();
page = await context.newPage();
await page.goto(`${base}/`);
await page.getByText('in the shop now').waitFor({ timeout: 30_000 });
console.log('closed and reopened later: still signed in');

// 3c. The phone reopens on the sign-in page (restored tab): goes straight into the app.
await page.goto(`${base}/login`);
await page.getByText('in the shop now').waitFor({ timeout: 30_000 });
console.log('sign-in page while signed in → Live');

// 4. A session that is really gone still goes to sign in, with the email remembered.
await expire({ refresh_token: 'not-a-real-token' });
await page.goto(`${base}/`);
await page.waitForURL('**/login', { timeout: 30_000 });
const remembered = await page.getByLabel('Email').inputValue();
if (remembered !== email) fail(`email not remembered (${remembered})`);
await page.screenshot({ path: `${out}/s4-login-remembered.png` });
console.log('really signed out → sign in, email remembered');

await browser.close();
console.log(process.exitCode ? 'FAILED' : 'PASSED');
