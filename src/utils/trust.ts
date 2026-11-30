import { MAX_FEED_AGE_SEC } from '@/constants/app';
import type { LiveResponse, LiveStopUpdate, LiveTrip } from '@/types/api/live';
import type { Adjustment } from '@/types/models/options';
import type { EpochSec } from '@/types/shared/primitives';
import { formatAge } from '@/utils/time';

/**
 * What we may claim about one departure. The rule behind it: no live information never means on time.
 */
export type Trust = { kind: 'live'; delaySec: number } | { kind: 'cancelled' } | { kind: 'skipped' } | { kind: 'timetable' };

export type FeedStatus = 'loading' | 'ok' | 'stale' | 'down' | 'offline';
export interface FeedState {
  status: FeedStatus;
  ageSec: number | null;
  tsKnown: boolean;
}

/** The timetable side of one trip, so live updates can be mapped onto pattern positions. */
export interface TripGeometry {
  /** GTFS ids that identify the stop at a position (platform id and station id). */
  idsAt(pos: number): string[];
  schedDepAt(pos: number): EpochSec;
  schedArrAt(pos: number): EpochSec;
}

const SKIPPED = 1;
const NO_DATA = 2;

function delayOf(u: LiveStopUpdate, geo: TripGeometry, pos: number): number | null {
  if (u[2] !== null) return u[2];
  if (u[1] !== null) return u[1];
  if (u[5] !== null) return u[5] - geo.schedDepAt(pos);
  if (u[4] !== null) return u[4] - geo.schedArrAt(pos);
  return null;
}

/** Trust label for the departure at pattern position `pos`. Delays carry forward from earlier stops, as GTFS-RT defines. */
export function trustAt(feedOk: boolean, live: LiveTrip | undefined, geo: TripGeometry, pos: number): Trust {
  if (!feedOk || !live) return { kind: 'timetable' };
  if (live.cancelled) return { kind: 'cancelled' };
  for (let k = pos; k >= 0; k--) {
    const ids = geo.idsAt(k);
    const u = live.stops.find((s) => ids.includes(s[0]));
    if (!u || u[3] === NO_DATA) continue;
    if (u[3] === SKIPPED) {
      if (k === pos) return { kind: 'skipped' };
      continue;
    }
    const d = delayOf(u, geo, k);
    if (d !== null) return { kind: 'live', delaySec: d };
  }
  if (live.delay !== null) return { kind: 'live', delaySec: live.delay };
  return { kind: 'timetable' };
}

export function adjustmentOf(t: Trust): Adjustment {
  if (t.kind === 'cancelled' || t.kind === 'skipped') return { cancelled: true, delaySec: 0 };
  return { cancelled: false, delaySec: t.kind === 'live' ? t.delaySec : 0 };
}

/** Under a minute counts as on time. */
export function delayLabel(sec: number): string {
  if (Math.abs(sec) < 60) return 'on time';
  const m = Math.round(Math.abs(sec) / 60);
  return sec > 0 ? `+${m} min` : `${m} min early`;
}

export function trustText(t: Trust): string {
  switch (t.kind) {
    case 'live':
      return `Live, ${delayLabel(t.delaySec)}`;
    case 'cancelled':
      return 'Cancelled (Ausfall)';
    case 'skipped':
      return 'Stop skipped (Halt entfällt)';
    default:
      return 'Timetable only';
  }
}

export function deriveFeedState(a: {
  response: LiveResponse | null;
  receivedAtMs: number | null;
  nowMs: number;
  online: boolean;
  failed: boolean;
}): FeedState {
  if (!a.online) return { status: 'offline', ageSec: null, tsKnown: false };
  const r = a.response;
  if (!r) return { status: a.failed ? 'down' : 'loading', ageSec: null, tsKnown: false };
  if (r.feed.ageSec === null) return { status: 'down', ageSec: null, tsKnown: false };
  const age = r.feed.ageSec + Math.max(0, a.nowMs - (a.receivedAtMs ?? a.nowMs)) / 1000;
  if (!r.feed.ok) return { status: 'down', ageSec: age, tsKnown: r.feed.tsKnown };
  return { status: age > MAX_FEED_AGE_SEC ? 'stale' : 'ok', ageSec: age, tsKnown: r.feed.tsKnown };
}

export const feedIsLive = (f: FeedState) => f.status === 'ok';

export function statusText(f: FeedState): string {
  if (f.status === 'ok' && f.ageSec !== null) return f.tsKnown ? `Live feed OK, ${formatAge(f.ageSec)} ago` : 'Live feed OK, age unknown';
  if (f.status === 'loading') return 'Checking live feed…';
  return 'Live data unavailable, timetable only';
}

/** One line explaining why live data is off, for the banner. */
export function feedProblem(f: FeedState): string | null {
  switch (f.status) {
    case 'stale':
      return `The live feed is ${formatAge(f.ageSec ?? 0)} old. Every time below is the timetable, not live.`;
    case 'down':
      return 'The live feed is unreachable. Every time below is the timetable, not live.';
    case 'offline':
      return 'You are offline. Times are from the timetable and may be out of date.';
    default:
      return null;
  }
}
