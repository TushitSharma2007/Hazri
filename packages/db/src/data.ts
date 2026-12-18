// Typed reads and the RPCs behind every screen. RLS decides what each person sees: admins get
// their whole org, an employee only their own rows, with the very same queries.
import {
  daysInMonth,
  istDate,
  monthCalendar,
  monthPay,
  rulesOn,
  type CalendarDay,
  type MonthPay,
} from '@repo/hazri-core';
import { friendly, nullable, type Db } from './client.ts';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function check<T>(result: { data: T; error: null } | { data: unknown; error: { message: string; code?: string; hint?: string | null } }): T {
  if (result.error) throw friendly(result.error);
  return result.data;
}

// ---------------------------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------------------------

export interface StaffMember {
  id: string;
  name: string;
  shopId: string;
  /** HH:MM, or null: measured from the shop's opening time. */
  shiftStart: string | null;
  shiftEnd: string | null;
  phone: string | null;
  joinDate: string;
  leaveDate: string | null;
  isActive: boolean;
  hasLogin: boolean;
  monthlyPaise: number;
  device: { label: string | null; lastSeenAt: string | null; createdAt: string } | null;
}

export async function listStaff(db: Db, orgId: string): Promise<StaffMember[]> {
  const rows = check(
    await db
      .from('employees')
      .select(
        'id, name, phone, join_date, leave_date, is_active, user_id, shop_id, shift_start, shift_end, employee_salaries(monthly_paise, effective_from), devices(status, label, last_seen_at, created_at)',
      )
      .eq('org_id', orgId)
      .order('is_active', { ascending: false })
      .order('name'),
  );
  return rows.map((e) => {
    const salary = [...e.employee_salaries].sort((a, b) =>
      b.effective_from.localeCompare(a.effective_from),
    )[0];
    const device = e.devices.find((d) => d.status === 'active');
    return {
      id: e.id,
      name: e.name,
      shopId: e.shop_id,
      shiftStart: e.shift_start?.slice(0, 5) ?? null,
      shiftEnd: e.shift_end?.slice(0, 5) ?? null,
      phone: e.phone,
      joinDate: e.join_date,
      leaveDate: e.leave_date,
      isActive: e.is_active,
      hasLogin: e.user_id !== null,
      monthlyPaise: salary?.monthly_paise ?? 0,
      device: device
        ? { label: device.label, lastSeenAt: device.last_seen_at, createdAt: device.created_at }
        : null,
    };
  });
}

export interface NewEmployee {
  name: string;
  phone: string;
  monthly_paise: number;
  join_date: string;
  opening_advance_paise: number;
}

export interface JoinCode {
  employee_id: string;
  name?: string;
  phone?: string | null;
  code: string;
  expires_at: string;
}

export async function addEmployees(db: Db, shopId: string, rows: NewEmployee[]): Promise<JoinCode[]> {
  return check(await db.rpc('add_employees', { p_shop: shopId, p_rows: rows as never })) as unknown as JoinCode[];
}

export async function updateEmployee(
  db: Db,
  input: { id: string; name: string; phone: string; joinDate: string; monthlyPaise: number; salaryFrom: string },
): Promise<void> {
  check(
    await db.rpc('update_employee', {
      p_employee: input.id,
      p_name: input.name,
      p_phone: input.phone,
      p_join_date: input.joinDate,
      p_monthly_paise: input.monthlyPaise,
      p_salary_from: input.salaryFrom,
    }),
  );
}

export async function setEmployeeActive(db: Db, id: string, active: boolean): Promise<void> {
  check(await db.rpc('set_employee_active', { p_employee: id, p_active: active }));
}

/** Erases a deactivated person and all their records for good. The server refuses anyone active. */
export async function deleteEmployee(db: Db, employeeId: string): Promise<void> {
  check(await db.rpc('delete_employee', { p_employee: employeeId }));
}

export async function createJoinCode(db: Db, id: string): Promise<JoinCode> {
  return check(await db.rpc('create_join_code', { p_employee: id })) as unknown as JoinCode;
}

export async function resetPin(db: Db, id: string): Promise<JoinCode> {
  return check(await db.rpc('reset_pin', { p_employee: id })) as unknown as JoinCode;
}

export async function revokeDevice(db: Db, id: string): Promise<void> {
  check(await db.rpc('revoke_device', { p_employee: id }));
}

/** "ABCD EFGH": easier to read out and type. */
export function formatCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}

/** WhatsApp message with the app link, the code and 3 steps (spec: no SMS, wa.me is free). */
export function whatsappLink(input: { phone: string | null | undefined; name: string; code: string; appUrl: string; business: string }): string {
  const link = `${input.appUrl}/join?code=${input.code}`;
  const text = [
    `Namaste ${input.name}, your ${input.business} attendance app (Hazri):`,
    '',
    `1. Download and install the app: ${input.appUrl}/Hazri.apk`,
    '2. Open Hazri and tap "I have a join code".',
    `3. Enter code ${formatCode(input.code)} and choose a 4-digit PIN.`,
    '',
    'The code works once, for 30 minutes.',
    `iPhone: open ${link} in Safari instead.`,
  ].join('\n');
  const digits = (input.phone ?? '').replace(/\D/g, '');
  const to = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

// ---------------------------------------------------------------------------------------------
// Live
// ---------------------------------------------------------------------------------------------

export type LiveStatus = 'in' | 'late' | 'half_day' | 'out' | 'not_yet' | 'leave' | 'off' | 'absent';

export interface LiveRow {
  employeeId: string;
  name: string;
  status: LiveStatus;
  inAt: string | null;
  outAt: string | null;
  late: boolean;
  halfDay: boolean;
  shopId: string;
}

export async function liveStatus(db: Db, orgId: string): Promise<LiveRow[]> {
  const rows = check(await db.rpc('live_status', { p_org: orgId }));
  return rows.map((r) => ({
    employeeId: r.employee_id,
    name: r.name,
    status: r.status as LiveStatus,
    inAt: r.in_at,
    outAt: r.out_at,
    late: r.late,
    halfDay: r.half_day,
    shopId: r.shop_id,
  }));
}

/** Calls onChange whenever a check-in or day status in this org changes (Supabase Realtime). */
export function watchAttendance(db: Db, orgId: string, onChange: () => void): () => void {
  const channel = db
    .channel(`attendance-${orgId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'checkins', filter: `org_id=eq.${orgId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'day_status', filter: `org_id=eq.${orgId}` }, onChange)
    .subscribe();
  return () => {
    void db.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------------------------
// Shop rules and holidays
// ---------------------------------------------------------------------------------------------

export interface ShopRules {
  effective_from: string;
  opens: string;
  closes: string;
  grace_min: number;
  early_min: number;
  lat: number;
  lng: number;
  radius_m: number;
  max_accuracy_m: number;
  weekly_off: number[];
  free_lates: number;
  late_fine_paise: number;
  late_fine_every: boolean;
}

export async function fetchRules(db: Db, shopId: string): Promise<ShopRules[]> {
  return check(
    await db
      .from('shop_rules')
      .select(
        'effective_from, opens, closes, grace_min, early_min, lat, lng, radius_m, max_accuracy_m, weekly_off, free_lates, late_fine_paise, late_fine_every',
      )
      .eq('shop_id', shopId)
      .order('effective_from'),
  );
}

export function todayIst(): string {
  return istDate(new Date());
}

export function currentRules(rules: readonly ShopRules[], date = todayIst()): ShopRules | undefined {
  return rulesOn(rules, date);
}

export async function saveRules(db: Db, shopId: string, r: ShopRules): Promise<void> {
  check(
    await db.rpc('save_rules', {
      p_shop: shopId,
      p_effective_from: r.effective_from,
      p_opens: r.opens,
      p_closes: r.closes,
      p_grace_min: r.grace_min,
      p_lat: r.lat,
      p_lng: r.lng,
      p_radius_m: r.radius_m,
      p_max_accuracy_m: r.max_accuracy_m,
      p_weekly_off: r.weekly_off,
      p_free_lates: r.free_lates,
      p_late_fine_paise: r.late_fine_paise,
      p_late_fine_every: r.late_fine_every,
    }),
  );
}

export interface Holiday {
  id: string;
  day: string;
  name: string;
}

export async function listHolidays(db: Db, shopId: string): Promise<Holiday[]> {
  return check(await db.from('holidays').select('id, day, name').eq('shop_id', shopId).order('day'));
}

export async function addHoliday(db: Db, shopId: string, day: string, name: string): Promise<void> {
  check(await db.rpc('add_holiday', { p_shop: shopId, p_day: day, p_name: name }));
}

export async function removeHoliday(db: Db, id: string): Promise<void> {
  check(await db.rpc('remove_holiday', { p_holiday: id }));
}

// ---------------------------------------------------------------------------------------------
// A month: register, "My month", pay
// ---------------------------------------------------------------------------------------------

export interface MonthData {
  year: number;
  month: number;
  today: string;
  rules: ShopRules[];
  holidays: Holiday[];
  employees: { id: string; name: string; phone: string | null; join_date: string; leave_date: string | null; is_active: boolean }[];
  salaries: { employee_id: string; monthly_paise: number; effective_from: string }[];
  statuses: { employee_id: string; day: string; status: string; half_day: boolean; note: string | null }[];
  checkins: { employee_id: string; day: string; in_at: string; out_at: string | null; late: boolean; out_kind: string | null; corrected: boolean }[];
  advances: { id: string; employee_id: string; amount_paise: number; day: string; mode: string; note: string | null }[];
  payouts: { id: string; employee_id: string; amount_paise: number; day: string; mode: string; note: string | null }[];
}

export async function fetchMonth(db: Db, shopId: string, year: number, month: number): Promise<MonthData> {
  const first = `${year}-${pad(month)}-01`;
  const last = `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`;
  const [rules, holidays, employees, salaries, statuses, checkins, advances, payouts] = await Promise.all([
    fetchRules(db, shopId),
    listHolidays(db, shopId),
    db.from('employees').select('id, name, phone, join_date, leave_date, is_active').eq('shop_id', shopId).lte('join_date', last).order('name'),
    db.from('employee_salaries').select('employee_id, monthly_paise, effective_from').lte('effective_from', last),
    db.from('day_status').select('employee_id, day, status, half_day, note').gte('day', first).lte('day', last),
    db.from('checkins').select('employee_id, day, in_at, out_at, late, out_kind, corrected').gte('day', first).lte('day', last),
    db.from('advances').select('id, employee_id, amount_paise, day, mode, note').gte('day', first).lte('day', last).order('day'),
    db.from('payouts').select('id, employee_id, amount_paise, day, mode, note').eq('for_month', first).order('day'),
  ]);
  return {
    year,
    month,
    today: todayIst(),
    rules,
    holidays,
    employees: check(employees),
    salaries: check(salaries),
    statuses: check(statuses),
    checkins: check(checkins),
    advances: check(advances),
    payouts: check(payouts),
  };
}

export function employeeCalendar(data: MonthData, employeeId: string): CalendarDay[] {
  const employee = data.employees.find((e) => e.id === employeeId);
  return monthCalendar({
    year: data.year,
    month: data.month,
    today: data.today,
    joinDate: employee?.join_date ?? '2000-01-01',
    rules: data.rules,
    holidays: data.holidays,
    statuses: data.statuses.filter((s) => s.employee_id === employeeId),
  });
}

/**
 * Who belongs on a month's payroll: everyone, except people who left before it started. Those
 * stay only if money was recorded for them in that month.
 */
export function payrollStaff(data: MonthData): MonthData['employees'] {
  const first = `${data.year}-${pad(data.month)}-01`;
  return data.employees.filter(
    (e) =>
      !e.leave_date ||
      e.leave_date >= first ||
      data.advances.some((a) => a.employee_id === e.id) ||
      data.payouts.some((p) => p.employee_id === e.id),
  );
}

/** Pay for one employee and month. asOf = today while the month is running ("earned so far"). */
export function employeePay(data: MonthData, employeeId: string): MonthPay & { lateRule: { freeLates: number; finePaise: number; fineEvery: boolean } } {
  const employee = data.employees.find((e) => e.id === employeeId);
  const last = `${data.year}-${pad(data.month)}-${pad(daysInMonth(data.year, data.month))}`;
  const salary = data.salaries
    .filter((s) => s.employee_id === employeeId && s.effective_from <= last)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
  const rules = rulesOn(data.rules, data.today < last ? data.today : last);
  const lateRule = {
    freeLates: rules?.free_lates ?? 2,
    finePaise: rules?.late_fine_paise ?? 10_000,
    fineEvery: rules?.late_fine_every ?? true,
  };
  const pay = monthPay({
    year: data.year,
    month: data.month,
    monthlyPaise: salary?.monthly_paise ?? 0,
    ...(employee ? { joinDate: employee.join_date } : {}),
    // Pay stops on the day they were deactivated (that day still counts).
    ...(employee?.leave_date ? { leaveDate: employee.leave_date } : {}),
    ...(data.today < last ? { asOf: data.today } : {}),
    days: employeeCalendar(data, employeeId),
    lateRule,
    advances: data.advances
      .filter((a) => a.employee_id === employeeId)
      .map((a) => ({ date: a.day, amountPaise: a.amount_paise })),
    payouts: data.payouts
      .filter((p) => p.employee_id === employeeId)
      .map((p) => ({ date: p.day, amountPaise: p.amount_paise })),
  });
  return { ...pay, lateRule };
}

export type MarkStatus = 'present' | 'late' | 'absent' | 'leave' | 'paid_leave' | 'clear';

export async function markDay(
  db: Db,
  input: { employeeId: string; day: string; status: MarkStatus; halfDay: boolean; note: string },
): Promise<void> {
  check(
    await db.rpc('mark_day', {
      p_employee: input.employeeId,
      p_day: input.day,
      p_status: input.status,
      p_half_day: input.halfDay,
      p_note: input.note,
    }),
  );
}

export async function correctCheckin(
  db: Db,
  input: { employeeId: string; day: string; inTime: string; outTime: string | null; note: string },
): Promise<void> {
  check(
    await db.rpc('correct_checkin', {
      p_employee: input.employeeId,
      p_day: input.day,
      p_in: input.inTime,
      p_out: nullable(input.outTime),
      p_note: input.note,
    }),
  );
}

/** Half day from Live: the server checks them out now (server time) and marks today a half day. */
export async function halfDayCheckout(db: Db, input: { employeeId: string; note: string }): Promise<void> {
  check(await db.rpc('half_day_checkout', { p_employee: input.employeeId, p_note: input.note }));
}

export const PAY_MODES = ['cash', 'upi', 'bank'] as const;
export type PayMode = (typeof PAY_MODES)[number];

export async function recordAdvance(
  db: Db,
  input: { employeeId: string; amountPaise: number; day: string; mode: PayMode; note: string },
): Promise<void> {
  check(
    await db.rpc('record_advance', {
      p_employee: input.employeeId,
      p_amount_paise: input.amountPaise,
      p_day: input.day,
      p_mode: input.mode,
      p_note: input.note,
    }),
  );
}

export async function recordPayout(
  db: Db,
  input: { employeeId: string; forMonth: string; amountPaise: number; day: string; mode: PayMode; note: string },
): Promise<void> {
  check(
    await db.rpc('record_payout', {
      p_employee: input.employeeId,
      p_for_month: input.forMonth,
      p_amount_paise: input.amountPaise,
      p_day: input.day,
      p_mode: input.mode,
      p_note: input.note,
    }),
  );
}

export async function deleteMoneyEntry(db: Db, kind: 'advance' | 'payout', id: string): Promise<void> {
  check(await db.rpc('delete_money_entry', { p_kind: kind, p_id: id }));
}

/** Today's check-in for the signed-in employee (RLS returns only their own). */
/** One person's check-in on a day: the shop's day (see shopDay), today by default. */
export async function fetchMyToday(
  db: Db,
  employeeId: string,
  day = todayIst(),
): Promise<{ inAt: string | null; outAt: string | null; late: boolean; status: string | null; halfDay: boolean }> {
  const [checkin, status] = await Promise.all([
    db.from('checkins').select('in_at, out_at, late').eq('employee_id', employeeId).eq('day', day).maybeSingle(),
    db.from('day_status').select('status, half_day').eq('employee_id', employeeId).eq('day', day).maybeSingle(),
  ]);
  const c = check(checkin);
  const s = check(status);
  return {
    inAt: c?.in_at ?? null,
    outAt: c?.out_at ?? null,
    late: c?.late ?? false,
    status: s?.status ?? null,
    halfDay: s?.half_day ?? false,
  };
}

// ---------------------------------------------------------------------------------------------
// Shops, and the key Counter reads attendance with
// ---------------------------------------------------------------------------------------------

export async function addShop(db: Db, orgId: string, name: string, copyFrom: string): Promise<string> {
  return check(await db.rpc('add_shop', { p_org: orgId, p_name: name, p_copy_from: copyFrom }));
}

export async function renameShop(db: Db, shopId: string, name: string): Promise<void> {
  check(await db.rpc('rename_shop', { p_shop: shopId, p_name: name }));
}

/** A person's shift; late is measured from its start. Null start: the shop's opening time. */
export async function setEmployeeShift(
  db: Db,
  employeeId: string,
  start: string | null,
  end: string | null,
): Promise<void> {
  check(
    await db.rpc('set_employee_shift', {
      p_employee: employeeId,
      p_start: start ?? (null as unknown as string),
      ...(end ? { p_end: end } : {}),
    }),
  );
}

export async function setEmployeeShop(db: Db, employeeId: string, shopId: string): Promise<void> {
  check(await db.rpc('set_employee_shop', { p_employee: employeeId, p_shop: shopId }));
}

export interface IntegrationKey {
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** The business's live key (its last 4 characters), if any. */
export async function fetchIntegrationKey(db: Db, orgId: string): Promise<IntegrationKey | null> {
  const rows = check(
    await db
      .from('integration_keys')
      .select('hint, created_at, last_used_at')
      .eq('org_id', orgId)
      .is('revoked_at', null)
      .limit(1),
  );
  const k = rows[0];
  return k ? { hint: k.hint, createdAt: k.created_at, lastUsedAt: k.last_used_at } : null;
}

/** A new key (the old one stops working). Shown once: only its hash is kept. */
export async function createIntegrationKey(db: Db, orgId: string): Promise<string> {
  return check(await db.rpc('create_integration_key', { p_org: orgId }));
}

export async function revokeIntegrationKey(db: Db, orgId: string): Promise<void> {
  check(await db.rpc('revoke_integration_key', { p_org: orgId }));
}
