import type { Dataset } from '@/types/models/timetable';
import type { MapStop } from '@/types/ui/components';
import { spreadStops } from '@/utils/spread';

export interface PinSpec {
  stop: number;
  kind: 'board' | 'alight';
  letter: string;
  active?: boolean;
  /** Travel directions of the patterns shown for this stop. */
  bearings?: number[];
}

/** One pin per stop point. Pins that would sit on top of each other are spread apart and flagged as approximate. */
export function buildMapStops(ds: Dataset, pins: PinSpec[]): MapStop[] {
  const unique = [...new Map(pins.map((p) => [p.stop, p])).values()];
  const spread = spreadStops(unique.map((p) => ({ ...p, lat: ds.stops[p.stop]!.lat, lon: ds.stops[p.stop]!.lon })));
  return spread.map((p) => {
    const b = p.bearings ?? [];
    // An arrow only when every line shown here travels the same way (within 25 degrees).
    const same = b.length > 0 && b.every((x) => Math.abs(((x - b[0]! + 540) % 360) - 180) <= 25 || Math.abs(x - b[0]!) <= 25);
    return { stop: p.stop, kind: p.kind, letter: p.letter, at: p.at, moved: p.moved, active: !!p.active, bearing: same ? b[0]! : null };
  });
}
