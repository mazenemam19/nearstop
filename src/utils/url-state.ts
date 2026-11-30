import { DEFAULT_RADIUS, RADII } from '@/constants/app';
import type { Radius, Sort } from '@/types/models/options';

export type PlaceRef =
  | { kind: 'point'; lat: number; lon: number; label: string }
  | { kind: 'station'; id: string; label: string };

export interface UrlState {
  from: PlaceRef | 'me';
  to: PlaceRef | null;
  radius: Radius;
  sort: Sort;
}

export const DEFAULT_URL_STATE: UrlState = { from: 'me', to: null, radius: DEFAULT_RADIUS, sort: 'leave' };

/** URL text is untrusted: strip control characters and cap the length. */
const cleanLabel = (v: string | null, fallback: string) => (v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 80) || fallback;

function parsePlace(value: string | null, label: string | null): PlaceRef | null {
  if (!value) return null;
  if (value.startsWith('s:')) {
    const id = value.slice(2);
    return id && id.length <= 80 ? { kind: 'station', id, label: cleanLabel(label, 'Stop') } : null;
  }
  const m = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(value);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
  return { kind: 'point', lat, lon, label: cleanLabel(label, 'Map pin') };
}

export function parseUrlState(search: string): UrlState {
  const p = new URLSearchParams(search);
  const from = p.get('from') === 'me' ? 'me' : (parsePlace(p.get('from'), p.get('fn')) ?? 'me');
  const r = Number(p.get('r'));
  return {
    from,
    to: parsePlace(p.get('to'), p.get('tn')),
    radius: (RADII as readonly number[]).includes(r) ? (r as Radius) : DEFAULT_RADIUS,
    sort: p.get('sort') === 'walk' ? 'walk' : 'leave',
  };
}

const placeValue = (pl: PlaceRef) => (pl.kind === 'station' ? `s:${pl.id}` : `${pl.lat.toFixed(5)},${pl.lon.toFixed(5)}`);

/** Query string (with leading "?") or "" when everything is default. */
export function toSearch(s: UrlState): string {
  const p = new URLSearchParams();
  if (s.from !== 'me') {
    p.set('from', placeValue(s.from));
    p.set('fn', s.from.label);
  }
  if (s.to) {
    p.set('to', placeValue(s.to));
    p.set('tn', s.to.label);
  }
  if (s.radius !== DEFAULT_RADIUS) p.set('r', String(s.radius));
  if (s.sort !== 'leave') p.set('sort', s.sort);
  const q = p.toString();
  return q ? `?${q}` : '';
}
