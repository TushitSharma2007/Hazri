// Shapes shared by Hazri HQ's page and its local server. No secrets here.
import { z } from 'zod';

export interface Subscription {
  state: 'none' | 'active' | 'grace' | 'locked';
  endsOn: string | null;
  graceUntil: string | null;
  daysLeft: number | null;
}

export interface ClientSummary {
  id: string;
  customerId: string;
  name: string;
  city: string | null;
  owner: { name: string; email: string } | null;
  staffCount: number;
  employeeLimit: number;
  subscription: Subscription;
}

export interface Period {
  id: string;
  starts_on: string;
  ends_on: string;
  amount_paise: number;
  paid_on: string | null;
  reference: string | null;
  note: string | null;
}

export interface Person {
  userId: string;
  role: 'owner' | 'admin';
  name: string;
  email: string;
  active: boolean;
  lastSignIn: string | null;
}

export interface ClientDetail extends ClientSummary {
  ownerMobile: string | null;
  graceDays: number;
  shop: { id: string; name: string; rules: Record<string, unknown> } | null;
  /** Every shop (outlet) of the client, oldest first. */
  shops: { id: string; name: string; rules: Record<string, unknown>; staffCount: number }[];
  people: Person[];
  periods: Period[];
}

export interface SetupLink {
  name: string;
  email: string;
  role: string;
  link: string;
}

const email = z.email('Enter a valid email').transform((e) => e.trim().toLowerCase());
const mobile = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, '').replace(/^\+?91(?=\d{10}$)/, ''))
  .refine((s) => s === '' || /^\d{10}$/.test(s), 'Mobile should be 10 digits');
const hm = z.string().regex(/^\d{2}:\d{2}$/, 'Pick a time');

export const CreateClient = z.object({
  customerId: z.string().regex(/^H-\d{4,6}$/, 'Customer ID looks like H-1001'),
  name: z.string().trim().min(1, 'Business name is needed').max(120),
  city: z.string().trim().max(80),
  shopName: z.string().trim().min(1, 'Shop name is needed').max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusM: z.number().int().min(10).max(2000),
  maxAccuracyM: z.number().int().min(5).max(2000),
  opens: hm,
  closes: hm,
  graceMin: z.number().int().min(0).max(180),
  weeklyOff: z.array(z.number().int().min(0).max(6)),
  freeLates: z.number().int().min(0).max(31),
  lateFinePaise: z.number().int().min(0),
  lateFineEvery: z.boolean(),
  ownerName: z.string().trim().min(1, 'Owner name is needed').max(120),
  ownerEmail: email,
  ownerMobile: mobile,
  adminName: z.string().trim().max(120),
  adminEmail: z.union([z.literal(''), email]),
  employeeLimit: z.number().int().min(1).max(1000),
  graceDays: z.number().int().min(0).max(60),
  periodDays: z.number().int().min(0).max(800),
  periodAmountPaise: z.number().int().min(0),
});
export type CreateClient = z.input<typeof CreateClient>;

export const UpdateClient = z.object({
  name: z.string().trim().min(1).max(120),
  city: z.string().trim().max(80),
  ownerMobile: mobile,
  employeeLimit: z.number().int().min(1).max(1000),
  graceDays: z.number().int().min(0).max(60),
});
export type UpdateClient = z.input<typeof UpdateClient>;

export const PeriodInput = z.object({
  id: z.string().optional(),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a start date'),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick an end date'),
  amountPaise: z.number().int().min(0),
  paidOn: z.string(),
  reference: z.string().max(120),
  note: z.string().max(500),
});
export type PeriodInput = z.input<typeof PeriodInput>;

export const AddShop = z.object({
  name: z.string().trim().min(1, 'Outlet name is needed').max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  opens: hm,
  closes: hm,
});
export type AddShop = z.input<typeof AddShop>;

export const AddAdmin = z.object({ name: z.string().trim().min(1).max(120), email });
export type AddAdmin = z.input<typeof AddAdmin>;

/**
 * Reads a Google Maps link or text and returns its coordinates: "@23.25,77.40,17z",
 * "?q=23.25,77.40", "!3d23.25!4d77.40" or a bare "23.25, 77.40". Short links (maps.app.goo.gl)
 * must be opened first; the server follows them.
 */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const t = decodeURIComponent(text);
  const patterns = [
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/,
  ];
  for (const re of patterns) {
    const m = re.exec(t);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}
