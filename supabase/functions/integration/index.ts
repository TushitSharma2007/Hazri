// Integration (15 Dec 2026): Counter, the café POS, reads a business's attendance with that
// business's key (made in Hazri Settings, shown once, revocable). Reading only. The database
// checks the key and returns only that business's shops and days.
import { IntegrationRequest } from '../../../packages/db/src/contracts.ts';
import { adminClient, cors, reply } from '../_shared/http.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      headers: { ...cors, 'Access-Control-Allow-Headers': `${cors['Access-Control-Allow-Headers']}, x-hazri-key` },
    });
  }
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const key = req.headers.get('x-hazri-key') ?? '';
  if (!/^hzk_[0-9a-f]{48}$/.test(key)) return reply({ error: 'That key is not right.' }, 401);
  const parsed = IntegrationRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ error: 'Send from and to as YYYY-MM-DD.' }, 400);

  const { data, error } = await adminClient().rpc('integration_attendance', {
    p_key: key,
    p_from: parsed.data.from,
    p_to: parsed.data.to,
  });
  if (error) {
    if (error.code === '22023') return reply({ error: error.message }, 400);
    console.error('integration_attendance failed', error.message);
    return reply({ error: 'Could not read attendance. Try again.' }, 500);
  }
  if (data === null) return reply({ error: 'That key is not right, or was switched off.' }, 401);
  return reply(data);
});
