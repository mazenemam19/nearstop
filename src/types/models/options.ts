import type { EpochSec, LatLon, Ymd } from '@/types/shared/primitives';
import type { PatternTimes } from '@/types/models/timetable';

export type Sort = 'leave' | 'walk';
export type Radius = 200 | 400 | 800;

export type Origin = ({ kind: 'point' } & LatLon) | { kind: 'station'; station: number };

export interface Query {
  origin: Origin;
  dest: LatLon;
  radiusM: Radius;
  now: EpochSec;
}

export interface Departure {
  tripId: string;
  /** Index into the pattern's trip list. */
  tripIndex: number;
  /** Service date the trip belongs to. */
  date: Ymd;
  schedDep: EpochSec;
  schedArr: EpochSec;
  /** Calendar days from today (Berlin) to the departure: 0 today, 1 tomorrow. */
  dayOffset: number;
}

/** Another stop of the same line and direction near the start, so "does my bus call at both?" has an answer. */
export interface AlsoStop {
  stop: number;
  pos: number;
  distM: number;
}

export interface Option {
  /** route|headsign: one card per line and direction. */
  key: string;
  route: number;
  headsign: string;
  pattern: number;
  board: number;
  boardPos: number;
  walkM: number;
  alight: number;
  alightPos: number;
  /** Straight-line distance from the alighting stop to the destination. */
  alightM: number;
  rideSec: number;
  departures: Departure[];
  also: AlsoStop[];
}

/** One line and direction at a stop, with its next departures and whether it gets you near the destination. */
export interface StopLine {
  key: string;
  route: number;
  headsign: string;
  pattern: number;
  pos: number;
  toDest: { stop: number; pos: number; distM: number } | null;
  departures: Departure[];
}

export interface OptionsResult {
  options: Option[];
  times: Map<number, PatternTimes>;
  boardingStops: number;
  now: EpochSec;
  today: Ymd;
  /** True when today is past the last day of the timetable. */
  expired: boolean;
}

/** Live correction of one departure, used for sorting and catchability. */
export interface Adjustment {
  cancelled: boolean;
  delaySec: number;
}
