import { describe, expect, it } from 'vitest';
import { parseLatLng } from './hq.ts';

describe('parseLatLng', () => {
  it('reads Google Maps links and plain pairs', () => {
    expect(parseLatLng('https://www.google.com/maps/place/X/@23.258647,77.402467,17z')).toEqual({ lat: 23.258647, lng: 77.402467 });
    expect(parseLatLng('https://www.google.com/maps?q=23.258647,77.402467')).toEqual({ lat: 23.258647, lng: 77.402467 });
    expect(parseLatLng('https://www.google.com/maps/place/A/@23.2,77.4,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d23.258647!4d77.402467')).toEqual({ lat: 23.258647, lng: 77.402467 });
    expect(parseLatLng(' 23.258647, 77.402467 ')).toEqual({ lat: 23.258647, lng: 77.402467 });
    expect(parseLatLng('hello')).toBeNull();
  });
});
