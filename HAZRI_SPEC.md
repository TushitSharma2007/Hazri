# Hazri and Hazri HQ — Build Specification

Version 1 · 5 December 2026

> **Instructions for Claude Code**
> - This is a **new product built the same way as Counter and Counter HQ** (same stack, same patterns, same rules). Where this document is silent on an engineering choice, **copy what Counter does**. Where it is silent on a business rule, **do not invent one**: ask, or make it a setting and log it.
> - Start by creating `CLAUDE.md` in the new repo with the rules in Section 4 and an empty **decisions log**.
> - Before writing code, reply with your understanding, a plan for Phase 1 only, and your questions. Then wait for "go".
> - Build in the phases in Section 14. Every pay calculation in Section 7 must be unit-tested with the worked examples given there.

---

## 1. The products

| Product | Who uses it | Where it runs |
|---|---|---|
| **Hazri** (`apps/hazri`) | Shop owners/admins **and** their employees — one app, two views decided by the login's role | Installable PWA. **Android APK** (Trusted Web Activity, thin shell loading the live site, built by GitHub Actions to an `apps-latest` release — same as Counter). iPhone users install the PWA from Safari. Owners can also use it on a PC. |
| **Hazri HQ** (`apps/hq`) | Only the seller (Tushit) | Only on the seller's PC at `http://127.0.0.1:5485` (`pnpm hq`). Never hosted. |

Hazri is **multi-tenant SaaS**. Each business is an org with a customer ID like **H-1001**. The first client is a gold jewellery wholesaler in Bhopal: about **14 employees, all on Android**, and two admins (the son and the father or uncle).

**Hazri is attendance + payroll.** It is a separate product from Tola and shares no data with it.

---

## 2. What Hazri does

1. **Check-in at the shop** on the employee's own phone: only near the shop, only on their registered phone, with fingerprint/face (or PIN).
2. **Automatic check-out** for everyone at the shop's closing time. Leaving the shop during the day (for shop work) does **not** check anyone out.
3. **Live view** for admins: who is in the shop right now, who was late, who hasn't come.
4. **Attendance rules:** late marks, half days (marked by admins), absences, holidays.
5. **Payroll:** fixed monthly salary, deductions, advances (udhaar), payouts, payslips.
6. **Employee self-view:** their own attendance, warnings, deductions, advances, earned so far, paid, balance.

**Not in scope:** overtime, background location tracking, shift rosters, multiple shifts per day, statutory payroll (PF/ESI/TDS), selfie and Wi-Fi checks **on by default** (they exist but are switched off, Section 6.3).

---

## 3. Stack (same as Counter)

- **Repo:** new pnpm monorepo `hazri`, its own Supabase project and live site. Copy Counter's tooling, CI, keep-alive workflow, TWA shell and `packages/ui` as the starting point.
- **Frontend:** React + TypeScript (strict) + Vite, TanStack Router and Query, Tailwind v4, design system in `packages/ui`, Dexie for small offline caches, `vite-plugin-pwa`.
- **Backend:** Supabase — Postgres with RLS, Auth, Realtime, Deno edge functions, **pg_cron** for scheduled jobs. All schema changes via `supabase/migrations`.
- **Hosting:** Cloudflare Workers/Pages.
- **Rule:** feature code never imports the Supabase SDK directly; it goes through `packages/db`.
- **Pure logic package:** `packages/hazri-core` (Vitest-tested, Deno-safe): day status, late counting, deductions, payroll, geofence distance, IST date handling.
- **Tests:** Vitest, pgTAP (incl. tenant isolation **and employee-to-employee isolation**), Playwright. `pnpm lint && pnpm typecheck && pnpm test` before every commit.

---

## 4. Rules (put these in `CLAUDE.md`)

- **Secrets** never in code, client or commits; `.env.local` gitignored; edge function secrets for server keys.
- **Schema changes** only through migrations with RLS policies, indexes and pgTAP tests.
- **Money in integer paise.** Times stored as `timestamptz`; all business days computed in **Asia/Kolkata**. Distances in metres (integers).
- **Design:** calm, clear, tokens from `packages/ui`; `tabular-nums` for numbers and times; red only for deductions and alerts, amber for warnings.
- **Cross-platform scripts** (development is on Windows).
- **Free tiers only.** No SMS, no paid APIs. Anything paid goes behind an adapter for later.
- **The server decides.** Check-in validity, late status, auto check-out and pay are computed and stored by the database/edge functions, never trusted from the phone.

---

## 5. Tenancy, roles and sign-in

```
org (business, customer ID H-1001)
 └─ shop (one for now; keep the level for branches later)
user ── membership(org, role, shop)
employee (one per staff member; linked to a user login and one bound device)
```

- Every row has `org_id`; RLS prevents any cross-org access.
- **Roles:**
  - **owner** — everything, including settings, salaries and admins.
  - **admin** — everything except removing the owner and HQ-controlled modules.
  - **employee** — can see and do **only their own** things: check in, view own attendance, warnings, pay, advances, payslips. RLS must make it impossible to read another employee's rows, even with a modified app.
- **Owner/admin sign-in:** email + password (as Counter), any device.
- **Employee onboarding (no SMS):**
  1. Admin adds the employee (name, phone, monthly salary, joining date) → gets a **one-time join code** (8 characters, valid 30 minutes, single use), shareable on WhatsApp with the APK link.
  2. Employee installs the APK, enters the join code, sets a **4-digit PIN**, and registers a **passkey** (WebAuthn platform authenticator: the phone's fingerprint/face unlock).
  3. That phone becomes the employee's **bound device**. The login works **only** from it.
- **Changing phones:** employee requests on the new phone using a new join code from the admin; the old device is revoked. All device changes are audited.
- **PIN:** 5 wrong tries lock it; admin resets (as Counter's `auth-pin`).
- Session stays signed in on the bound phone; check-in always requires a fresh passkey or PIN confirmation.

---

## 6. Check-in, check-out and security

### 6.1 Check-in
The employee opens the app and taps **Check in**. The phone sends: current location (lat, lng, accuracy), passkey assertion (or PIN), device id. The `check-in` edge function:
1. Verifies the passkey/PIN and that the device is the employee's bound device.
2. Verifies the time is within the allowed window (from 60 minutes before opening until closing — setting).
3. Verifies **distance to the shop ≤ radius** (setting, default **50 m**) **and** reported **accuracy ≤ max accuracy** (setting, default 60 m). If accuracy is worse, reply "Location not clear — step near the door or turn on GPS and try again."
4. Rejects a second check-in on the same day (shows the existing one).
5. Stores the check-in with **server time**, distance and accuracy, and computes **late or on time** (6.4).

- **The owner does not need to be present.** Employees check in on their own phones whenever they arrive.
- The admin sets the shop location by tapping **"Set shop location here"** while standing in the shop (stores lat/lng; can be adjusted on a map), and sets the radius.

### 6.2 Check-out
- **Automatic:** a pg_cron job runs every minute; at the shop's **closing time** it checks out everyone still checked in for that day.
- Employees have **no check-out button** and are **never** checked out by leaving the area (no background tracking). Going out for shop work changes nothing.
- If someone leaves early for personal reasons, **the admin marks a half day** (6.5).
- Admins can correct a check-in or check-out time with a reason (audited).

### 6.3 Optional extra checks (HQ module + shop setting, **off by default**)
- **Selfie at check-in:** front camera photo, compressed (~50 KB), stored 30 days then auto-deleted; admins can view.
- **Shop Wi-Fi only:** check-in must come from the shop's internet connection — the server compares the request's public IP with the shop's registered IP(s). Admin registers by tapping "Use this connection as shop Wi-Fi" while on the shop Wi-Fi. Handle changing IPs: allow several, show last-seen, and fall back to GPS-only with a warning to the admin if the IP no longer matches any.

### 6.4 Shop timings (admin-editable)
- **Opening time** (first client: 12:30 PM), **closing time** (9:45 PM), **grace minutes** (5). Editable by owner/admin at any time; changes apply from the next day unless "apply today" is chosen. Keep a history so old days are judged by the timings of that day.
- **Weekly off:** a setting (default Sunday). **Weekly offs are paid** (salary covers every day of the month).
- **Holidays:** admins add shop holidays (paid). No check-in expected.

### 6.5 Day status (one per employee per day)

| Status | How it's set | Pay effect |
|---|---|---|
| **Present** | Checked in on time | none |
| **Late** | Checked in after opening + grace | counts toward the monthly late count (6.6) |
| **Half day** | **Marked by admin only** (with optional note) | − 50% of daily salary |
| **Absent** | Working day with no check-in and no other status, set automatically after closing | − 100% of daily salary (see Q2) |
| **Leave** | Marked by admin | same as Absent unless marked **Paid leave** (see Q3) |
| **Weekly off / Holiday** | Calendar | paid, no deduction |

A Late day can also be marked Half day by the admin; both effects apply.

### 6.6 Late rule (first client)
- Late = check-in after **opening time + grace** (12:35 PM).
- Lates are counted **per calendar month**.
- **1st and 2nd late:** warning only. The employee gets a notification and sees "Late 1 of 3" / "Late 2 of 3".
- **3rd late in the month:** **₹100 deducted** from that month's salary.
- **4th late onward:** default **₹100 each** (see Q1).
- All three numbers (free lates = 2, fine = ₹100, rule for later lates) are **settings**.

---

## 7. Payroll (`packages/hazri-core`)

### 7.1 Rules
- Each employee has a **fixed monthly salary**; changes have an effective date.
- **Daily salary = monthly salary ÷ number of days in that month** (Sundays and holidays included, because they are paid).
- **Net pay for a month** = monthly salary (pro-rated if joined/left mid-month)
  − absences × daily salary
  − half days × daily salary ÷ 2
  − late fines
  − advance recovery for that month
- **Advances (udhaar):** admin records amount, date, mode (cash/UPI/bank), note. By default the full advance is recovered from the **same month's** salary; admin can instead set an instalment amount per month. Outstanding advance balance is always visible.
- **Payouts:** admin records payments (amount, date, mode; partial allowed). Month status: Due / Part-paid / Paid.
- **Month lock:** after "Close month", the month's figures are frozen; later corrections go in as adjustments in the next month (audited).
- Round only final rupee figures (half up); keep paise internally.

### 7.2 Worked examples (unit tests)
- **E1 Daily salary:** ₹15,000 in a 31-day month → **₹483.87/day**.
- **E2 Half day:** → **₹241.94** deduction (shown as ₹242).
- **E3 Lates:** late on 3, 9 and 17 December → warnings on the 3rd and 9th, **₹100** on the 17th. A 4th late on the 24th → another ₹100 (default).
- **E4 Earned so far (employee view, as of a date):** days elapsed in the month × daily salary − deductions and advance recovery so far. Example: Ravi, ₹15,000, as of 20 December (16 present, 1 half day, 3 Sundays off, 3 of the present days late), advance ₹2,000 → 20 × 483.87 = ₹9,677.42; − ₹241.94 (half day) − ₹100 (3rd late) − ₹2,000 = **₹7,335.48 → ₹7,335**.
- **E5 Month end:** Ravi, December, 1 half day, 3 lates, ₹2,000 advance → 15,000 − 241.94 − 100 − 2,000 = **₹12,658.06 → ₹12,658**.
- **E6 Joined mid-month:** joined 11 Dec (21 days in December) → base 21 × 483.87 = ₹10,161.29.

---

## 8. Screens

### 8.1 Employee view
| Screen | What it shows |
|---|---|
| **Today** | Greeting, shop timings, location status ("You're at the shop · 18 m"), big **Check in** button (passkey/PIN), today's status after check-in |
| **My month** | Calendar with each day's status colour; counts of present, late (x of 3), half days, absences; warnings |
| **My pay** | Earned so far, deductions (itemised), advances, paid, balance; past months; payslips (view/share as PDF/image) |
| **Profile** | Name, phone, device, change PIN |

### 8.2 Admin view
| Screen | What it does |
|---|---|
| **Live** | "6 / 14 in the shop now"; list with status (In, Late, Half day, Not yet, Leave, Off); updates in real time (Supabase Realtime) |
| **Attendance** | Day view and month register (grid of employees × days); tap a cell to mark Half day / Leave / Paid leave / Absent / correct times, with note |
| **Staff** | Add/edit employees, salary (with effective date), joining/leaving date, join code, devices (revoke/approve), reset PIN, deactivate |
| **Advances** | Record advance, instalments, outstanding per employee |
| **Payroll** | Month sheet: each employee's base, deductions, advances, net, paid, due; mark paid (cash/UPI/bank); close month; share payslips on WhatsApp (`wa.me`); CSV export |
| **Settings** | Opening/closing time, grace minutes, late rule (free lates, fine, later lates), weekly off, holidays, shop location + radius + accuracy, optional checks (if module enabled), admins |

### 8.3 Notifications (free Web Push via VAPID; works on Android and installed iPhone PWAs)
- Employee: check-in confirmed, late warning ("Late 2 of 3 this month"), fine applied, half day marked, salary paid, advance recorded.
- Admin (optional): daily 1:00 PM "3 not checked in yet", device change requests.

---

## 9. Hazri HQ (the seller's console)

Built exactly like Counter HQ:
- Local only, server bound to `127.0.0.1`, Supabase secret key in `apps/hq/.env.local`, page calls `/api/*` with an `x-hazri-hq` header, server calls `hq_*` functions that only `service_role` can run.
- **Clients list:** customer ID (H-1001…), business, owner, employee count, subscription state (active / grace / locked).
- **New client:** business name, city; owner name, email, mobile; shop name, opening/closing time; **modules** (Core attendance, Payroll, Selfie check, Wi-Fi check, Push notifications); employee limit; first period (e.g. 14-day trial). Creates org, shop, settings, owner login → **set-up link** with Send on WhatsApp (same `/welcome` flow as Counter).
- **Client page:** edit details, modules, employee limit, grace days; people; subscription periods (price, paid/unpaid, UTR reference) add/edit/delete; new set-up link.
- **Commands:** `pnpm hq` (live, port 5485), `pnpm hq:local` (local, 5486). Tests use local only (HQ 5486, app 5490).

### Subscription lock
- After the last period + grace days (default 7), the back office locks, **enforced by database triggers**.
- **Never locks:** employee check-in, auto check-out, employees viewing their own data.
- **Locks:** everything for owners and admins, attendance changes included. Every admin screen is replaced by "Subscription ended" with the support number (owner decision, 11 Dec 2026).

---

## 10. Database pieces

- **Tables:** `orgs`, `shops`, `profiles`, `memberships`, `employees`, `employee_salaries` (effective-dated), `devices` (bound device, passkey credential id/public key, status), `join_codes`, `shop_timings` (effective-dated), `shop_locations`, `shop_networks`, `holidays`, `checkins`, `day_status`, `late_counts` (or computed view), `advances`, `advance_recoveries`, `payouts`, `payroll_months`, `push_subscriptions`, `selfies`, `audit_log`, subscription `periods`, `org_modules`, `org_settings`.
- **RPCs / edge functions:** `create_join_code`, `redeem_join_code` (edge), `register_passkey` / `verify_passkey` (edge, WebAuthn), `auth-pin` (edge), `check-in` (edge), `auto_checkout` (pg_cron), `close_day` (pg_cron after closing: sets Absent), `mark_day`, `correct_checkin`, `record_advance`, `record_payout`, `payroll_month`, `close_month`, `live_status`, `my_month`, `my_pay`, HQ `hq_*` (list/create/update client, periods, modules).
- **Realtime:** `checkins`, `day_status` for the Live screen.
- **pgTAP must prove:** org A can't touch org B; employee X can't read employee Y's checkins, pay, advances or profile; an employee can't change their own day status, salary or check-in time.

---

## 11. Setup day (first client)

1. Seller creates the client in HQ and sends the set-up link to the son.
2. At the shop: owner sets shop location (standing inside), radius, timings, weekly off, late rule.
3. Add the 14 employees with salaries; send each a join code + APK link on WhatsApp.
4. Each employee installs, enters code, sets PIN, registers fingerprint, and does a **test check-in** inside the shop.
5. Record any current outstanding advances as opening balances.

---

## 12. Limits to tell the client (honest)

- GPS inside buildings can be off by 20–50 m; that's why the default radius is 50 m with an accuracy check.
- If an employee hands their unlocked phone and PIN to a colleague, the colleague could check in for them. The optional selfie check stops this; it can be switched on later without rebuilding.
- If someone goes home early without telling anyone, they stay "in" until closing time; the admin's live view and half-day marking cover this.

---

## 13. Open questions (implement the default as a setting, log it)

| # | Question | Default |
|---|---|---|
| Q1 | 4th, 5th… late in the same month: ₹100 each, or only once a month? | ₹100 each from the 3rd onward |
| Q2 | Absent without informing: full day's salary deducted? | Yes, 100% of daily salary |
| Q3 | Any paid leaves per month/year? | None; admin can mark a specific day as Paid leave |
| Q4 | Is Sunday a working day or a paid off? ("Sunday salaries are included") | Sunday = weekly off, paid |
| Q5 | Advance recovery: always full in the same month, or instalments? | Full in the same month; instalments optional per advance |
| Q6 | Salary payment date (for "due" reminders). | 1st–7th of next month |

---

## 14. Build phases

1. **Foundation** — repo from Counter's template, `CLAUDE.md`, tenancy + roles + RLS + pgTAP isolation (org and employee), owner/admin sign-in, staff management, join codes, PIN, passkey device binding.
2. **Attendance** — shop location/radius, timings (effective-dated), check-in edge function, auto check-out + close-day cron jobs, day status, late counting, admin marking and corrections, Live screen with realtime, employee Today and My month.
3. **Payroll** — `hazri-core` pay calculations with tests E1–E6, salaries, advances, payouts, payroll sheet, close month, payslips, employee My pay.
4. **Hazri HQ** — clients, set-up link, periods, modules, employee limit, subscription lock triggers.
5. **Notifications and options** — Web Push, selfie module, Wi-Fi module, APK build workflow, CSV export.
