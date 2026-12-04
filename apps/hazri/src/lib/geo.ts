import { distanceMetres } from '@repo/hazri-core';
import { useEffect, useState } from 'react';

export type Fix =
  | { state: 'waiting' }
  | { state: 'denied' }
  | { state: 'error'; message: string }
  | { state: 'ok'; lat: number; lng: number; accuracy: number; distance: number };

/** Live GPS while the screen is open (no background tracking). */
export function useFix(shop: { lat: number; lng: number } | undefined): Fix {
  const [fix, setFix] = useState<Fix>(() =>
    'geolocation' in navigator
      ? { state: 'waiting' }
      : { state: 'error', message: 'This phone has no location.' },
  );
  const lat = shop?.lat;
  const lng = shop?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    if (!('geolocation' in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setFix({
          state: 'ok',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
          distance: distanceMetres({ lat: pos.coords.latitude, lng: pos.coords.longitude }, { lat, lng }),
        });
      },
      (err) => {
        setFix(
          err.code === err.PERMISSION_DENIED
            ? { state: 'denied' }
            : { state: 'error', message: 'Location not found yet. Turn on GPS.' },
        );
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 },
    );
    return () => {
      navigator.geolocation.clearWatch(id);
    };
  }, [lat, lng]);
  return fix;
}

/** One fresh reading (for "Set shop location here"). */
export function currentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 30_000,
    });
  });
}
