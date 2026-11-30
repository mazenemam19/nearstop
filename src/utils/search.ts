import type { Dataset, Station } from '@/types/models/timetable';
import type { LatLon } from '@/types/shared/primitives';
import { distanceM } from '@/utils/geo';
import { normalizeName } from '@/utils/text';

export interface StationHit {
  station: Station;
  /** Distance from `near`, when given. */
  distM: number | null;
}

/** Local stop-name search. Never touches the network. */
export function searchStations(ds: Dataset, query: string, near: LatLon | null, limit = 6): StationHit[] {
  const q = normalizeName(query);
  if (q.length < 2) return [];
  const tokens = q.split(' ');
  const hits: { hit: StationHit; score: number }[] = [];
  for (const s of ds.stations) {
    let score: number;
    if (s.norm === q) score = 0;
    else if (s.norm.startsWith(q)) score = 1;
    else if (s.norm.includes(` ${q}`)) score = 2;
    else if (s.norm.includes(q)) score = 3;
    else if (tokens.length > 1 && tokens.every((t) => s.norm.includes(t))) score = 4;
    else continue;
    hits.push({ hit: { station: s, distM: near ? distanceM(near.lat, near.lon, s.lat, s.lon) : null }, score });
  }
  hits.sort((a, b) => a.score - b.score || (a.hit.distM ?? 0) - (b.hit.distM ?? 0) || a.hit.station.name.length - b.hit.station.name.length);
  // Opposite sides of one road are separate stations with one name: list that name once. Far-apart namesakes stay.
  const out: StationHit[] = [];
  for (const { hit } of hits) {
    const s = hit.station;
    if (!out.some((o) => o.station.norm === s.norm && distanceM(o.station.lat, o.station.lon, s.lat, s.lon) < 250)) out.push(hit);
    if (out.length === limit) break;
  }
  return out;
}
