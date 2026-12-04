// Request/response shapes shared by the app and the edge functions (Deno imports this file).
import { z } from 'zod';

const failure = z.object({
  ok: z.literal(false),
  reason: z.string(),
  message: z.string(),
});
export type Failure = z.infer<typeof failure>;

export const JoinRequest = z.object({
  code: z.string().trim().min(6).max(20),
  pin: z.string().regex(/^[0-9]{4}$/),
  label: z.string().max(120),
});
export type JoinRequest = z.infer<typeof JoinRequest>;

export const JoinResponse = z.union([
  z.object({
    ok: z.literal(true),
    deviceId: z.uuid(),
    deviceSecret: z.string().regex(/^[0-9a-f]{64}$/),
    accessToken: z.string(),
    refreshToken: z.string(),
  }),
  failure,
]);
export type JoinResponse = z.infer<typeof JoinResponse>;

export const PinRequest = z.object({
  deviceId: z.uuid(),
  deviceSecret: z.string().regex(/^[0-9a-f]{64}$/),
  pin: z.string().regex(/^[0-9]{4}$/),
});
export type PinRequest = z.infer<typeof PinRequest>;

export const PinResponse = z.union([
  z.object({ ok: z.literal(true), accessToken: z.string(), refreshToken: z.string() }),
  failure,
]);
export type PinResponse = z.infer<typeof PinResponse>;

export const CheckInRequest = PinRequest.extend({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000),
});
export type CheckInRequest = z.infer<typeof CheckInRequest>;

export const CheckInResponse = z.union([
  z.object({
    ok: z.literal(true),
    inAt: z.string(),
    late: z.boolean(),
    lateCount: z.number().int(),
    freeLates: z.number().int(),
    distance: z.number().int(),
  }),
  failure.extend({ distance: z.number().int().optional() }),
]);
export type CheckInResponse = z.infer<typeof CheckInResponse>;
