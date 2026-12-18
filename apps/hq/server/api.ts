// Hazri HQ's local API. Runs inside the Vite server on the seller's PC (127.0.0.1 only) and holds
// the Supabase secret key; the page in the browser only ever talks to this, never to Supabase.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  addAdmin,
  addShop,
  createAdminDb,
  createClientOrg,
  deletePeriod,
  getClient,
  HqError,
  listClients,
  nextCustomerId,
  personSetupLink,
  resolveMapsLink,
  savePeriod,
  updateClient,
  type AdminConfig,
} from '@repo/db/admin';
import { ZodError } from 'zod';

export interface HqConfig extends AdminConfig {
  /** Where owners sign in; set-up links land on its /welcome page. */
  appUrl: string;
  /** Shown in the page header, so it's always clear which database this is. */
  label: string;
  port: number;
}

/** Only requests from this PC's own page get an answer. */
export const HQ_HEADER = 'x-hazri-hq';

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body ?? null));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > 256_000) throw new HqError('That request is too big.');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? (JSON.parse(text) as unknown) : null;
}

const uuid = /^[0-9a-f-]{36}$/;

export function hqApi(config: HqConfig) {
  const db = createAdminDb(config);
  const allowedHosts = new Set([`127.0.0.1:${config.port}`, `localhost:${config.port}`]);

  return async (req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://hq.local');
    if (!url.pathname.startsWith('/api/')) {
      next();
      return;
    }
    // Another site in the browser can't reach this: wrong Host (DNS rebinding) or no custom
    // header (a cross-site request would need a preflight, which this never answers).
    const origin = req.headers.origin;
    if (
      !allowedHosts.has(req.headers.host ?? '') ||
      req.headers[HQ_HEADER] !== '1' ||
      (origin !== undefined && !allowedHosts.has(origin.replace(/^https?:\/\//, '')))
    ) {
      send(res, 403, { message: 'Hazri HQ only answers its own page on this PC.' });
      return;
    }

    const parts = url.pathname.split('/').filter(Boolean).slice(1);
    const method = req.method ?? 'GET';
    try {
      if (parts[0] === 'info' && method === 'GET') {
        send(res, 200, { label: config.label, appUrl: config.appUrl, nextCustomerId: await nextCustomerId(db) });
        return;
      }
      if (parts[0] === 'maps' && method === 'POST') {
        const body = (await readJson(req)) as { text?: string } | null;
        send(res, 200, await resolveMapsLink(body?.text ?? ''));
        return;
      }
      if (parts[0] !== 'clients') {
        send(res, 404, { message: 'Not found' });
        return;
      }
      const [, id, sub, subId] = parts;
      if (!id) {
        if (method === 'GET') send(res, 200, await listClients(db));
        else if (method === 'POST') send(res, 200, await createClientOrg(db, await readJson(req), config.appUrl));
        else send(res, 405, { message: 'Method not allowed' });
        return;
      }
      if (!uuid.test(id)) {
        send(res, 404, { message: 'No such client' });
        return;
      }
      if (!sub) {
        if (method === 'GET') {
          const client = await getClient(db, id);
          if (client) send(res, 200, client);
          else send(res, 404, { message: 'No such client' });
        } else if (method === 'PATCH') {
          await updateClient(db, id, await readJson(req));
          send(res, 200, { ok: true });
        } else send(res, 405, { message: 'Method not allowed' });
        return;
      }
      if (sub === 'admins' && method === 'POST') {
        send(res, 200, await addAdmin(db, id, await readJson(req), config.appUrl));
        return;
      }
      if (sub === 'shops' && method === 'POST') {
        send(res, 200, { id: await addShop(db, id, await readJson(req)) });
        return;
      }
      if (sub === 'setup-link' && subId && uuid.test(subId) && method === 'POST') {
        send(res, 200, await personSetupLink(db, id, subId, config.appUrl));
        return;
      }
      if (sub === 'periods' && method === 'POST') {
        send(res, 200, { id: await savePeriod(db, id, await readJson(req)) });
        return;
      }
      if (sub === 'periods' && subId && uuid.test(subId) && method === 'DELETE') {
        await deletePeriod(db, id, subId);
        send(res, 200, { ok: true });
        return;
      }
      send(res, 404, { message: 'Not found' });
    } catch (error) {
      if (error instanceof HqError) send(res, 400, { message: error.message });
      else if (error instanceof ZodError) send(res, 400, { message: error.issues[0]?.message ?? 'Check the form' });
      else {
        console.error('[hq]', error);
        send(res, 500, { message: 'Something went wrong. The details are in the terminal.' });
      }
    }
  };
}
