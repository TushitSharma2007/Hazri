import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

/** The server key: legacy service_role env, or the new secret key. Never leaves the function. */
function serverKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
  return keys.default ?? Object.values(keys)[0] ?? '';
}

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', serverKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** A normal Supabase session for a user, minted with a magic-link token (no email sent). */
export async function mintSession(
  admin: SupabaseClient,
  email: string,
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const { data: link, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (error) {
    console.error('generateLink failed', error.message);
    return null;
  }
  const verifier = adminClient();
  const { data, error: otpError } = await verifier.auth.verifyOtp({
    token_hash: link.properties.hashed_token,
    type: 'magiclink',
  });
  if (otpError || !data.session) {
    console.error('verifyOtp failed', otpError?.message);
    return null;
  }
  return { accessToken: data.session.access_token, refreshToken: data.session.refresh_token };
}

export function randomHex(bytes: number): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Verifies device + secret + PIN in the database (counts wrong tries, locks at 5). */
export async function verifyDevicePin(
  admin: SupabaseClient,
  deviceId: string,
  deviceSecret: string,
  pin: string,
): Promise<
  | { ok: true; employeeId: string; deviceId: string; email: string }
  | { ok: false; reason: string; message: string }
> {
  const { data, error } = await admin.rpc('verify_device_pin', {
    p_device_id: deviceId,
    p_device_secret: deviceSecret,
    p_pin: pin,
  });
  if (error) {
    console.error('verify_device_pin failed', error.message);
    return { ok: false, reason: 'server', message: 'Could not check your PIN. Try again.' };
  }
  const result = data as {
    ok: boolean;
    reason?: string;
    message?: string;
    employee_id?: string;
    device_id?: string;
    email?: string;
  };
  if (!result.ok) {
    return { ok: false, reason: result.reason ?? 'pin', message: result.message ?? 'Wrong PIN.' };
  }
  return {
    ok: true,
    employeeId: result.employee_id ?? '',
    deviceId: result.device_id ?? '',
    email: result.email ?? '',
  };
}
