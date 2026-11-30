/** Time zone of all GTFS times in this app. */
export const TZ = 'Europe/Berlin';

/** Boarding stops are every stop within this distance of the start point. */
export const BOARD_RADIUS_M = 300;
export const RADII = [200, 400, 800] as const;
export const DEFAULT_RADIUS = 400;

/** Walking estimate: straight-line distance x detour factor at 80 m/min. No routing in v1. */
export const WALK_M_PER_MIN = 80;
export const WALK_DETOUR = 1.3;

/** Live data older than this is never shown as live (spec: 2 minutes). */
export const MAX_FEED_AGE_SEC = 120;
export const LIVE_POLL_MS = 15_000;

/** Departures that left up to this long ago are still kept, because live delay can make them catchable. */
export const LOOKBACK_SEC = 20 * 60;
export const DEPARTURES_PER_OPTION = 6;
export const OPTIONS_VISIBLE = 5;
export const OPTIONS_MAX = 20;
export const BOARD_STOPS_MAX = 60;

export const DATA_BASE = '/data';
/** Fallback map centre (lon, lat) when no location is known: middle of Erlangen, Fürth and Nürnberg. */
export const DEFAULT_CENTER: [number, number] = [11.04, 49.52];

export const LIVE_ATTRIBUTION =
  'Live data: GTFS.de realtime feed (CC BY-SA 4.0), filtered to the requested trips. Timetable: GTFS.de / DELFI e.V. (CC BY 4.0).';
