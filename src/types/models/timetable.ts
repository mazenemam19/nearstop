import type { Bbox, Ymd } from '@/types/shared/primitives';

export type Mode = 'train' | 'sbahn' | 'subway' | 'tram' | 'bus' | 'ferry' | 'other';

export interface DataSource {
  name: string;
  url: string;
  attribution: string;
  /** Last service date of the source feed, if it declares one. */
  feedEnd: Ymd | null;
}

export interface Meta {
  format: 1;
  buildId: string;
  builtAt: string;
  /** True for the generated test network. The UI shows a permanent banner. */
  synthetic: boolean;
  bbox: Bbox;
  /** Bit i of a trip mask is service day `start + i`. */
  window: { start: Ymd; days: number };
  /** Last day with timetable data. */
  validUntil: Ymd;
  chunkSize: number;
  sources: DataSource[];
  counts: { stops: number; stations: number; routes: number; patterns: number; trips: number };
}

/** id, name, lat, lon */
export type StationRow = [id: string, name: string, lat: number, lon: number];
/** id, name, lat, lon, platform code, station index, note (from the overrides file) */
export type StopRow = [id: string, name: string, lat: number, lon: number, platform: string, station: number, note: string];
/** GTFS route_id, short name, long name, colour, text colour (hex without #), mode */
export type RouteRow = [id: string, short: string, long: string, color: string, textColor: string, mode: Mode];
/** route index, headsign, stop indexes, flags (one digit per stop: bit 1 = no boarding, bit 2 = no alighting; '' when all zero) */
export type PatternRow = [route: number, headsign: string, stops: number[], flags: string];

export interface StopsFile {
  stations: StationRow[];
  stops: StopRow[];
}

/** Per stop: [pattern, position, pattern, position, ...] */
export type StopPatternsFile = number[][];

/** Seconds relative to the first stop's departure: arrivals[], departures[] */
export type ProfileRow = [arrivals: number[], departures: number[]];
/** trip_id, service mask over the window, first stop departure in seconds after service-day start, profile index */
export type TripRow = [id: string, mask: number, start: number, profile: number];

export interface PatternTimes {
  profiles: ProfileRow[];
  trips: TripRow[];
}

export interface TripsChunk {
  build: string;
  patterns: Record<string, PatternTimes>;
}

export interface ShapesChunk {
  build: string;
  /** pattern index -> encoded polyline (precision 5, lat/lon order) */
  shapes: Record<string, string>;
}

export interface Station {
  idx: number;
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Search-normalised name. */
  norm: string;
}

export interface Stop {
  idx: number;
  id: string;
  name: string;
  lat: number;
  lon: number;
  platform: string;
  station: number;
  /** Hand-written hint such as "north side, towards Bruck". Empty unless set in the overrides file. */
  note: string;
}

export interface Route {
  idx: number;
  id: string;
  short: string;
  long: string;
  color: string;
  textColor: string;
  mode: Mode;
}

export interface Pattern {
  idx: number;
  route: number;
  headsign: string;
  stops: number[];
  flags: string;
}

export interface Dataset {
  meta: Meta;
  stations: Station[];
  stops: Stop[];
  routes: Route[];
  patterns: Pattern[];
  /** Per stop: [pattern, position, ...] */
  stopPatterns: number[][];
  /** Per station: its stop indexes. */
  stationStops: number[][];
  stationById: Map<string, number>;
}

export interface RawDataset {
  meta: Meta;
  stops: StopsFile;
  routes: RouteRow[];
  patterns: PatternRow[];
  stopPatterns: StopPatternsFile;
}
