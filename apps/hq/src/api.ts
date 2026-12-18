// The page's only way to the data: the HQ server on this PC (server/api.ts), which holds the key.
import type { AddShop, ClientDetail, ClientSummary, CreateClient, PeriodInput, SetupLink, UpdateClient } from '@repo/db/hq';

export class ApiError extends Error {}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: { 'x-hazri-hq': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError('Hazri HQ isn’t running. Start it again with pnpm hq.');
  }
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) throw new ApiError((data as { message?: string } | null)?.message ?? 'Something went wrong.');
  return data as T;
}

export const api = {
  info: () => call<{ label: string; appUrl: string; nextCustomerId: string }>('GET', 'info'),
  maps: (text: string) => call<{ lat: number; lng: number } | null>('POST', 'maps', { text }),
  clients: () => call<ClientSummary[]>('GET', 'clients'),
  client: (id: string) => call<ClientDetail>('GET', `clients/${id}`),
  create: (input: CreateClient) => call<{ id: string; customerId: string; links: SetupLink[] }>('POST', 'clients', input),
  update: (id: string, input: UpdateClient) => call<{ ok: true }>('PATCH', `clients/${id}`, input),
  addAdmin: (id: string, input: { name: string; email: string }) => call<SetupLink>('POST', `clients/${id}/admins`, input),
  addShop: (id: string, input: AddShop) => call<{ id: string }>('POST', `clients/${id}/shops`, input),
  setupLink: (id: string, userId: string) => call<SetupLink>('POST', `clients/${id}/setup-link/${userId}`),
  savePeriod: (id: string, input: PeriodInput) => call<{ id: string }>('POST', `clients/${id}/periods`, input),
  deletePeriod: (id: string, periodId: string) => call<{ ok: true }>('DELETE', `clients/${id}/periods/${periodId}`),
};
