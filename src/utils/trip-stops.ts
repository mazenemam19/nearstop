import type { Departure, Option } from '@/types/models/options';
import type { Dataset, PatternTimes } from '@/types/models/timetable';
import type { EpochSec, LatLon } from '@/types/shared/primitives';
import { distanceM } from '@/utils/geo';

export interface TripStopRow {
  pos: number;
  stop: number;
  name: string;
  platform: string;
  schedArr: EpochSec;
  schedDep: EpochSec;
  /** Straight-line distance to the destination. */
  distM: number;
  /** Within the chosen radius of the destination. */
  near: boolean;
  role: 'before' | 'board' | 'ride' | 'alight' | 'after';
}

/** The full stop list of one trip inside the area, with scheduled times and the stops near the destination marked. */
export function buildTripStops(ds: Dataset, option: Option, dep: Departure, times: PatternTimes, dest: LatLon, radiusM: number): TripStopRow[] {
  const trip = times.trips[dep.tripIndex];
  const prof = trip ? times.profiles[trip[3]] : undefined;
  if (!prof) return [];
  const t0 = dep.schedDep - prof[1][option.boardPos]!;
  return ds.patterns[option.pattern]!.stops.map((stopIdx, pos) => {
    const s = ds.stops[stopIdx]!;
    const distM = distanceM(s.lat, s.lon, dest.lat, dest.lon);
    const role = pos < option.boardPos ? 'before' : pos === option.boardPos ? 'board' : pos < option.alightPos ? 'ride' : pos === option.alightPos ? 'alight' : 'after';
    return { pos, stop: stopIdx, name: s.name, platform: s.platform, schedArr: t0 + prof[0][pos]!, schedDep: t0 + prof[1][pos]!, distM, near: distM <= radiusM, role };
  });
}
