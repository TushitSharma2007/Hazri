const EARTH_RADIUS_M = 6_371_000;

/** Great-circle distance in whole metres (haversine). */
export function distanceMetres(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h))));
}

export type LocationVerdict =
  | { ok: true; distance: number }
  | { ok: false; reason: 'unclear' | 'far'; distance: number; message: string };

/** Both must hold: distance ≤ radius AND reported accuracy ≤ the accuracy limit (spec §6.1). */
export function judgeLocation(input: {
  distance: number;
  accuracy: number;
  radius: number;
  maxAccuracy: number;
}): LocationVerdict {
  const { distance, accuracy, radius, maxAccuracy } = input;
  if (accuracy > maxAccuracy) {
    return {
      ok: false,
      reason: 'unclear',
      distance,
      message: 'Location not clear — step near the door or turn on GPS and try again.',
    };
  }
  if (distance > radius) {
    return {
      ok: false,
      reason: 'far',
      distance,
      message: `You are ${distance} m from the shop. Check in when you are inside the shop.`,
    };
  }
  return { ok: true, distance };
}
