import { WALK_DETOUR, WALK_M_PER_MIN } from '@/constants/app';
import type { Bbox } from '@/types/shared/primitives';

const R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function distanceM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function inBbox(lat: number, lon: number, [lonMin, latMin, lonMax, latMax]: Bbox, margin = 0): boolean {
  return lon >= lonMin - margin && lon <= lonMax + margin && lat >= latMin - margin && lat <= latMax + margin;
}

/** Closed ring of [lon, lat] points around a centre. */
export function circlePolygon(lat: number, lon: number, radiusM: number, steps = 64): [number, number][] {
  const ring: [number, number][] = [];
  const dLat = (radiusM / R) * (180 / Math.PI);
  const dLon = dLat / Math.cos(rad(lat));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return ring;
}

/** Walking minutes from a straight-line distance (detour factor applied). 0 for 0 m. */
export function walkMinutes(distM: number): number {
  return distM <= 0 ? 0 : Math.max(1, Math.ceil((distM * WALK_DETOUR) / WALK_M_PER_MIN));
}

export const walkSeconds = (distM: number) => walkMinutes(distM) * 60;

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`;
}
