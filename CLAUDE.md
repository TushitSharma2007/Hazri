# CLAUDE.md — Hazri (staff attendance + payroll SaaS)

`HAZRI_SPEC.md` is the source of truth for business rules. Where it is silent on an engineering
choice, copy what Counter (`../counter`, read-only) does. Where it is silent on a business rule,
do not invent one: use the spec §13 default, make it a setting, and log it below.

## Rules

- **Secrets** never in code, client or commits; `.env.local` gitignored; edge function secrets for server keys.
- **Schema changes** only through `supabase/migrations`, with RLS policies, indexes and pgTAP tests.
- **Multi-tenant:** every tenant table has `org_id`; RLS isolates orgs; employees read only their own rows.
- **Money in integer paise.** Times stored as `timestamptz`; all business days computed in **Asia/Kolkata**. Distances in metres (integers).
- **Design:** calm, clear, tokens from `packages/ui`; `tabular-nums` (`.num`) for numbers and times; red only for deductions and alerts, amber for warnings. Mobile-first (360 px), large buttons, simple English. No emoji in product copy.
- **Cross-platform scripts** (development is on Windows).
- **Free tiers only.** No SMS, no paid APIs. Anything paid goes behind an adapter for later.
- **The server decides.** Check-in validity, late status, auto check-out and pay inputs are computed and stored by the database/edge functions, never trusted from the phone. Never trust phone time.
- Feature code never imports `@supabase/*`; it goes through `packages/db`.
- `packages/hazri-core` is pure TypeScript (Vitest-tested, Deno-safe): IST dates, geofence, lates, pay.
- `pnpm lint && pnpm typecheck && pnpm test` before every commit; `pnpm db:test` for SQL changes.

## Layout

```
apps/hazri            one PWA: owner/admin view and employee view, decided by role
packages/hazri-core   pure logic: dates (IST), geofence, late rule, payroll maths
packages/db           the only place that talks to Supabase
packages/ui           design system copied from Counter
packages/config       brand, modules, tsconfig, eslint
supabase/migrations   schema + RLS + RPCs + pg_cron jobs
supabase/functions    join (redeem code), auth-pin (device + PIN sign-in), check-in
supabase/tests        pgTAP: org isolation, employee isolation
scripts/              setup-client.sql template for new clients
```

## Local ports

Live app: https://hazri.acceleron-ai-worker.workers.dev (Cloudflare Worker `hazri`). Live Supabase project: egquexfrowgechrdsncp.

Supabase API 56321, DB 56322, Studio 56323 (another local project uses 553xx). App dev server 5490.

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-05 | No passkeys and no APK in v1: employees install the PWA from Chrome, bind the phone with a random device id + secret in local storage, and confirm check-in with a 4-digit PIN | Owner scope for launch day; passkey and TWA come later |
| 2026-12-05 | Q1: every late from the 3rd onward is fined (`late_fine_every = true`), ₹100 each | Spec §13 default, kept as a setting |
| 2026-12-05 | Q2: absent = 100% of daily salary | Spec §13 default |
| 2026-12-05 | Q3: no paid-leave quota; admin marks a specific day as Paid leave | Spec §13 default |
| 2026-12-05 | Q4: Sunday is the weekly off, paid | Spec §13 default, setting `weekly_off` (0 = Sunday) |
| 2026-12-05 | Q5: advances are recovered in full the same month; instalments not built today | Spec §13 default |
| 2026-12-05 | Q6: salary due 1st–7th of next month (display only, no reminders yet) | Spec §13 default |
| 2026-12-05 | Opening advance balance at onboarding is recorded as an advance dated the join date and recovered that month | "Opening advance balance" on Quick add; same rule as any advance |
| 2026-12-05 | Shop timings, location and late rule live in one effective-dated `shop_rules` row per change (`effective_from` date); a day uses the latest row on or before it. Changes apply today by default | Old days keep their own rules; the owner is usually setting up on the day |
| 2026-12-05 | Pay is computed in `hazri-core` from rows the server stored (day_status, lates, advances); late fine order is by check-in date within the month | The server decides inputs; maths is shared and tested |
| 2026-12-05 | A late day stays `late`; half day is a separate admin flag on the day (`half_day`), so both effects apply | Spec §6.5: "A Late day can also be marked Half day; both effects apply" |
| 2026-12-05 | Employee sessions: the `auth-pin` function checks device id + device secret + PIN, then mints a normal Supabase session (Counter's magic-link exchange). Employee logins use an unmailable `@staff.invalid` address | Counter pattern; no SMS |
| 2026-12-05 | New clients are created by `private.setup_client(...)` (SQL, service role) from `scripts/setup-client.sql`; no HQ app yet. Owner/admin passwords are set from the Supabase dashboard (Auth → Users → Send/Set password) or the `/welcome` link | No HQ today |
| 2026-12-05 | Hosting on Cloudflare Workers static assets (`wrangler.jsonc`), same as Counter | Copy Counter |
| 2026-12-05 | Days before an employee's joining date are not counted for pay (pro-rated base, spec E6) and are never marked Absent | Spec §7.1 |
| 2026-12-05 | Check-in also allowed on the weekly off / a holiday if someone comes in; it is stored as present, with no late mark | Spec is silent; recording presence is harmless and never reduces pay |

| 2026-12-05 | Hazri HQ (`pnpm hq`, 127.0.0.1:5485 live; `pnpm hq:local`, 5486) copies Counter HQ; secret key only in apps/hq/.env.local; `hq_*` service-role only. New clients get per-person set-up links to `/welcome` (magic-link token, spent on Continue); no passwords typed in HQ | Owner decision; replaces scripts/setup-client.sql (kept as a fallback) |
| 2026-12-05 | Subscription lock = triggers on staff, salaries, PINs, devices, join codes, shop rules, holidays, advances, payouts. An org with no periods is active. Never locked: check-in, join, PIN sign-in (service role), auto check-out (cron), all reads, Live. Marking days (half day, leave, absent) and correcting check-in times are never locked: the owner can always fix attendance (owner decision, 5 Dec 2026) | Spec §9; a shop is never stuck at the door |
| 2026-12-05 | Employee limit (default 30) is enforced by a trigger when staff are added or switched back on | HQ setting |

| 2026-12-05 | Hazri also ships as an Android APK (Trusted Web Activity, `apps/android`, package `app.hazri.staff`), a thin shell around the live site, like Counter. Built by GitHub Actions to the `apps-latest` release once the repo is on GitHub, or locally in Docker with `bash scripts/build-apk.sh`. Signing key lives outside the repo in C:\Users\<you>\.hazri-signing; its SHA-256 is in apps/hazri/public/.well-known/assetlinks.json | Owner request; same as every other app |

| 2026-12-05 | Half day is given from Live (tap someone who is in): `half_day_checkout` checks them out at server time now and sets `half_day` on today; a late day stays late. Register's Half day switch does the same for someone still in today. Not subscription-locked (fixing attendance) | Owner request: half day was hidden in Register and did not check the person out |

| 2026-12-06 | Audit a day (`/admin/day`, linked from Register): admin picks any past day and taps who did not come; saves through `mark_day` (one audited call per change). Un-marking returns the day to its check-in (present/late) or to no record. Weekly offs, holidays and days before joining can't be marked there. Days with no record stay paid as present | Owner request: Hazri was set up on 5 Dec, so 1-4 Dec have no records and everyone was paid as present |

| 2026-12-06 | Staying signed in: a failed session renewal caused by the network or a server error is never treated as signed out (`getMe` throws, the app shows "still signed in" and retries every 10 s); only a rejected refresh token ends a session. The app asks for persistent storage, and the sign-in screen remembers the last email. Server sessions never expire (no timebox, no inactivity timeout) | Owner report: admins were sent to the sign-in screen after not opening the app for a while |

| 2026-12-10 | The Android app no longer uses Chrome (the Trusted Web Activity is gone). `apps/android` is our own small shell (Java, no libraries, Android 5 / API 21 and newer) around the phone's web component. Sign-in and device registration are kept in the app's private storage through the `HazriPhone` bridge (`packages/db/src/storage.ts`). On Android 7.1 and older the shell downloads the site itself with four bundled root certificates (full checking stays on), because those phones do not know Let's Encrypt, and keeps a copy for offline opening. Web component older than 66: the app asks for an update. The site is built for Chrome 64 and tested down to 66 (`old-phones.postcss.ts`, `polyfills.ts`, the end of `styles.css`); run `node apps/hazri/e2e/check-syntax.mjs apps/hazri/dist` after adding a library. Join messages send the APK, not the Chrome link. Moving a phone from the old app or Chrome to this app needs one new join code (or password) | Owner report: Samsung J2 could not install the old APK (it needed Android 7), and another phone only got a browser bookmark |

| 2026-12-11 | Pay stops on `leave_date` (that day still counts); people who left before a month are not on that month's payroll unless an advance or payment was recorded in it. Deactivated people sit in a closed "Old staff" list. `delete_employee` erases a deactivated person for good, including attendance, salary, advances, payments and their login; it is refused while they are active, locked with the subscription, and leaves one audit line. Reactivating clears `leave_date`, so the days away count as paid unless marked absent | Owner decision (option B): old deactivated staff cluttered the list and were still earning on Payroll |

| 2026-12-11 | A locked subscription (last period + grace days) locks EVERYTHING for owners and admins: every admin screen is replaced by "Subscription ended" (call support, check again, sign out), and the database also refuses marking days, half day and time corrections (triggers on `checkins` and `day_status`). Replaces the 5 Dec decision that fixing attendance is never locked. Employees are unaffected: check-in, auto check-out, PIN, joining with a code they already have, own month and pay. Reads are hidden by the app, not refused by the database | Owner decision |
| 2026-12-15 | Counter link. (1) Staff check out on their phone, at the shop, with their PIN (`out_kind = 'self'`, through the `check-in` function with `action: 'out'`); the automatic check-out at closing stays for anyone who forgets. (2) More than one shop per business: owners and admins add a shop in Settings (it copies the current shop's timings; its location is set standing there), pick which shop the screens show at the top (remembered per phone), and move a person to another shop in Staff; staff always see their own shop. (3) An integration key per business (Settings, Connect to Counter): shown once, only its hash kept, one live key, revocable, locked with the subscription. The `integration` function returns that business's shops and each person's day (IN, OUT, minutes, status, late), at most 100 days per call. Counter only reads; nothing outside Hazri writes attendance | Owner: the café's sheets need IN, OUT and minutes worked per staff per outlet, and the café has three outlets |

**Still open:** passkeys, Web Push, selfie/Wi-Fi modules, month lock, payslip PDF, HQ app, subscription lock, instalment advances.
| 2026-12-18 | Each employee may have a shift (start, optional end), set by an owner or admin on the staff page. Late is decided at check-in from the shift start plus the shop's grace minutes; without a shift, from the shop's opening time as before. The check-in window and closing are still the shop's. Counter's integration gets the shift | Owner: staff work shifts, so arriving after the shop opens is not late |
| 2026-12-18 | A shop may close after midnight: a closing time before the opening time is the next morning. Until it closes, the shop's day is the date it opened (`private.shop_today`, and `shopDay` in hazri-core for the app): check-in, check-out, late, the automatic check-out at closing and the live board use it, and a shift starting after midnight is the next morning. Same opening and closing time is refused | Owner: cafés stay open past midnight; adding one failed on the old closing-after-opening rule |
| 2026-12-18 | One login can own several businesses (an owner whose outlets were set up as separate clients): sign-in loads every outlet of every business, asks "Which outlet?" when there is more than one, and the bar at the top switches between them (remembered on the phone). Hazri HQ lists every outlet of a client and adds new ones with their own location and timings (`hq_add_shop`; other rules copied from the first shop), so a client's next outlet goes under the same client | Owner: a café with outlets set up as two clients always opened the same one |
