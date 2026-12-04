// Employee sign-in on the bound phone (Counter's auth-pin pattern): device id + device secret +
// PIN → a normal Supabase session. 5 wrong PINs lock it until an admin resets the PIN.
import { PinRequest, type PinResponse } from '../../../packages/db/src/contracts.ts';
import { adminClient, cors, mintSession, reply, verifyDevicePin } from '../_shared/http.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const parsed = PinRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return reply({ ok: false, reason: 'bad_request', message: 'Enter your 4-digit PIN.' });
  }
  const { deviceId, deviceSecret, pin } = parsed.data;

  const admin = adminClient();
  const verdict = await verifyDevicePin(admin, deviceId, deviceSecret, pin);
  if (!verdict.ok) return reply(verdict satisfies PinResponse);

  const session = await mintSession(admin, verdict.email);
  if (!session) return reply({ error: 'Could not start the session' }, 500);
  return reply({ ok: true, ...session } satisfies PinResponse);
});
