import type { Dataset, RawDataset } from '@/types/models/timetable';
import { normalizeName } from '@/utils/text';

/** Turns the compact JSON rows into indexed objects. Pure, so the browser, the CLI and the tests share it. */
export function createDataset(raw: RawDataset): Dataset {
  const stations = raw.stops.stations.map(([id, name, lat, lon], idx) => ({ idx, id, name, lat, lon, norm: normalizeName(name) }));
  const stops = raw.stops.stops.map(([id, name, lat, lon, platform, station, note], idx) => ({ idx, id, name, lat, lon, platform, station, note }));
  const stationStops: number[][] = stations.map(() => []);
  for (const s of stops) stationStops[s.station]?.push(s.idx);
  return {
    meta: raw.meta,
    stations,
    stops,
    routes: raw.routes.map(([id, short, long, color, textColor, mode], idx) => ({ idx, id, short, long, color, textColor, mode })),
    patterns: raw.patterns.map(([route, headsign, st, flags], idx) => ({ idx, route, headsign, stops: st, flags })),
    stopPatterns: raw.stopPatterns,
    stationStops,
    stationById: new Map(stations.map((s) => [s.id, s.idx] as const)),
  };
}
