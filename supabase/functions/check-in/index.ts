// Check-in (HAZRI_SPEC §6.1). The phone sends device + PIN + location; the server checks the
// bound device and PIN, judges distance and accuracy against today's shop rules, then the
// database stores the check-in with SERVER time and decides late. Phone time is never used.
import {
  CheckInRequest,
  type CheckInResponse,
  type CheckOutResponse,
} from '../../../packages/db/src/contracts.ts';
import { distanceMetres, judgeLocation } from '../../../packages/hazri-core/src/geo.ts';
import { adminClient, cors, reply, verifyDevicePin } from '../_shared/http.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const parsed = CheckInRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return reply({ ok: false, reason: 'bad_request', message: 'Something was missing. Try again.' });
  }
  const { deviceId, deviceSecret, pin, lat, lng, accuracy, action } = parsed.data;

  const admin = adminClient();
  const verdict = await verifyDevicePin(admin, deviceId, deviceSecret, pin);
  if (!verdict.ok) return reply(verdict satisfies CheckInResponse);

  const { data: rulesData, error: rulesError } = await admin.rpc('checkin_rules', {
    p_employee: verdict.employeeId,
  });
  if (rulesError || !rulesData) {
    console.error('checkin_rules failed', rulesError?.message);
    return reply({ ok: false, reason: 'server', message: 'Shop settings missing. Tell your admin.' });
  }
  const rules = rulesData as { lat: number; lng: number; radius_m: number; max_accuracy_m: number };
  const distance = distanceMetres({ lat, lng }, { lat: rules.lat, lng: rules.lng });
  const location = judgeLocation({
    distance,
    accuracy,
    radius: rules.radius_m,
    maxAccuracy: rules.max_accuracy_m,
  });
  if (!location.ok) {
    return reply({
      ok: false,
      reason: location.reason,
      message: location.message,
      distance,
    } satisfies CheckInResponse);
  }

  if (action === 'out') {
    const { data: out, error: outError } = await admin.rpc('record_checkout', {
      p_employee: verdict.employeeId,
    });
    if (outError) {
      console.error('record_checkout failed', outError.message);
      return reply({ ok: false, reason: 'server', message: 'Could not save. Try again.' });
    }
    const done = out as { ok: boolean; reason?: string; message?: string; out_at?: string; minutes?: number };
    if (!done.ok) {
      return reply({
        ok: false,
        reason: done.reason ?? 'server',
        message: done.message ?? 'Could not check out.',
      } satisfies CheckOutResponse);
    }
    return reply({ ok: true, outAt: done.out_at ?? '', minutes: done.minutes ?? 0 } satisfies CheckOutResponse);
  }

  const { data, error } = await admin.rpc('record_checkin', {
    p_employee: verdict.employeeId,
    p_device: verdict.deviceId,
    p_distance_m: distance,
    p_accuracy_m: Math.round(accuracy),
  });
  if (error) {
    console.error('record_checkin failed', error.message);
    return reply({ ok: false, reason: 'server', message: 'Could not save. Try again.' });
  }
  const saved = data as {
    ok: boolean;
    reason?: string;
    message?: string;
    in_at?: string;
    late?: boolean;
    late_count?: number;
    free_lates?: number;
  };
  if (!saved.ok) {
    return reply({
      ok: false,
      reason: saved.reason ?? 'server',
      message: saved.message ?? 'Could not check in.',
    } satisfies CheckInResponse);
  }
  return reply({
    ok: true,
    inAt: saved.in_at ?? '',
    late: saved.late ?? false,
    lateCount: saved.late_count ?? 0,
    freeLates: saved.free_lates ?? 2,
    distance,
  } satisfies CheckInResponse);
});
