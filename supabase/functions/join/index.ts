// Employee onboarding (HAZRI_SPEC §5): one-time join code + new 4-digit PIN → this phone becomes
// the bound device (a random secret only this phone keeps) and gets a normal session.
import { JoinRequest, type JoinResponse } from '../../../packages/db/src/contracts.ts';
import { adminClient, cors, mintSession, randomHex, reply } from '../_shared/http.ts';

const badCode: JoinResponse = {
  ok: false,
  reason: 'bad_code',
  message: 'That code is wrong, used or expired. Ask your admin for a new one.',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const parsed = JoinRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply(badCode);
  const { code, pin, label } = parsed.data;

  const admin = adminClient();
  const { data: found, error } = await admin.rpc('join_code_lookup', { p_code: code });
  if (error) {
    console.error('join_code_lookup failed', error.message);
    return reply({ error: 'Server problem' }, 500);
  }
  if (!found) return reply(badCode);
  const employee = found as { employee_id: string; user_id: string | null; auth_id: string | null };

  // Employees have no email: an unmailable address that is only a login handle.
  const email = `e-${employee.employee_id}@staff.invalid`;
  let userId = employee.user_id ?? employee.auth_id;
  if (!userId) {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: randomHex(24),
      email_confirm: true,
    });
    if (createError) {
      console.error('createUser failed', createError.message);
      return reply({ error: 'Could not create the login' }, 500);
    }
    userId = created.user.id;
  }

  const deviceSecret = randomHex(32);
  const { data: redeemed, error: redeemError } = await admin.rpc('redeem_join_code', {
    p_code: code,
    p_pin: pin,
    p_device_secret: deviceSecret,
    p_label: label,
    p_user_id: userId,
  });
  if (redeemError) {
    console.error('redeem_join_code failed', redeemError.message);
    return reply({ error: 'Could not register this phone' }, 500);
  }
  const result = redeemed as { ok: boolean; device_id?: string };
  if (!result.ok || !result.device_id) return reply(badCode);

  const { data: user } = await admin.auth.admin.getUserById(userId);
  const session = await mintSession(admin, user.user?.email ?? email);
  if (!session) return reply({ error: 'Could not start the session' }, 500);

  return reply({
    ok: true,
    deviceId: result.device_id,
    deviceSecret,
    ...session,
  } satisfies JoinResponse);
});
