import { BOARD_RADIUS_M, BOARD_STOPS_MAX, DEPARTURES_PER_OPTION, LOOKBACK_SEC } from '@/constants/app';
import type { Adjustment, AlsoStop, Departure, Option, OptionsResult, Origin, Query, StopLine } from '@/types/models/options';
import type { Dataset, Pattern, PatternTimes } from '@/types/models/timetable';
import type { LatLon } from '@/types/shared/primitives';
import { distanceM, walkSeconds } from '@/utils/geo';
import { addDays, berlinParts, diffDays, serviceDayBase } from '@/utils/time';

export type TimesLoader = (pattern: number) => Promise<PatternTimes>;
export interface BoardingStop {
  stop: number;
  walkM: number;
}
interface Candidate {
  pattern: number;
  boardPos: number;
  board: number;
  walkM: number;
  alightPos: number;
  alight: number;
  alightM: number;
}
interface Scored {
  c: Candidate;
  departures: Departure[];
  /** First departure you can still reach on foot. */
  catchable: Departure | undefined;
}

const NO_BOARD = 1;
const NO_ALIGHT = 2;
/** Flag digit of a pattern position: bit 1 = no boarding, bit 2 = no alighting. */
export const flagAt = (flags: string, pos: number): number => (flags ? flags.charCodeAt(pos) - 48 : 0);

const cmp = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);

/** Cached straight-line distance from every stop to one point. */
function distanceTo(ds: Dataset, p: LatLon): (stop: number) => number {
  const cache = new Float64Array(ds.stops.length).fill(-1);
  return (i) => {
    if (cache[i]! < 0) cache[i] = distanceM(ds.stops[i]!.lat, ds.stops[i]!.lon, p.lat, p.lon);
    return cache[i]!;
  };
}

/** Stops within 300 m of a point, or all platforms of a picked station. */
export function boardingStops(ds: Dataset, origin: Origin): BoardingStop[] {
  if (origin.kind === 'station') return (ds.stationStops[origin.station] ?? []).map((stop) => ({ stop, walkM: 0 }));
  const out: BoardingStop[] = [];
  for (const s of ds.stops) {
    const d = distanceM(origin.lat, origin.lon, s.lat, s.lon);
    if (d <= BOARD_RADIUS_M) out.push({ stop: s.idx, walkM: d });
  }
  return out.sort((a, b) => a.walkM - b.walkM).slice(0, BOARD_STOPS_MAX);
}

/** The later stop of a pattern that is closest to the destination, within the radius. */
export function bestAlight(pattern: Pattern, boardPos: number, toDest: (stop: number) => number, radiusM: number) {
  let best: { pos: number; stop: number; distM: number } | null = null;
  for (let j = boardPos + 1; j < pattern.stops.length; j++) {
    if (flagAt(pattern.flags, j) & NO_ALIGHT) continue;
    const stop = pattern.stops[j]!;
    const d = toDest(stop);
    if (d <= radiusM && (!best || d < best.distM)) best = { pos: j, stop, distM: d };
  }
  return best;
}

function collectDepartures(ds: Dataset, times: PatternTimes, boardPos: number, alightPos: number, walkM: number, today: string, now: number): Departure[] {
  const earliest = now + walkSeconds(walkM) - LOOKBACK_SEC;
  const found: Departure[] = [];
  // Yesterday's trips can still run after midnight (times past 24:00); tomorrow covers "no more service today".
  for (const offset of [-1, 0, 1]) {
    const date = addDays(today, offset);
    const dayIdx = diffDays(ds.meta.window.start, date);
    if (dayIdx < 0 || dayIdx >= ds.meta.window.days) continue;
    const base = serviceDayBase(date);
    times.trips.forEach(([tripId, mask, start, profile], tripIndex) => {
      if (!((mask >> dayIdx) & 1)) return;
      const prof = times.profiles[profile];
      if (!prof) return;
      const schedDep = base + start + prof[1][boardPos]!;
      if (schedDep < earliest) return;
      found.push({ tripId, tripIndex, date, schedDep, schedArr: base + start + prof[0][alightPos]!, dayOffset: 0 });
    });
  }
  found.sort((a, b) => a.schedDep - b.schedDep);
  const kept = found.slice(0, DEPARTURES_PER_OPTION);
  for (const d of kept) d.dayOffset = diffDays(today, berlinParts(d.schedDep).ymd);
  return kept;
}

function alsoStops(ds: Dataset, p: Pattern, boardPos: number, alightPos: number, origin: Origin): AlsoStop[] {
  if (origin.kind !== 'point') return [];
  const out: AlsoStop[] = [];
  p.stops.forEach((stop, pos) => {
    if (pos === boardPos || pos >= alightPos || flagAt(p.flags, pos) & NO_BOARD) return;
    const s = ds.stops[stop]!;
    const d = distanceM(origin.lat, origin.lon, s.lat, s.lon);
    if (d <= BOARD_RADIUS_M) out.push({ stop, pos, distM: d });
  });
  return out;
}

/** Same pattern, several stops near you: take the one you can still catch the bus at with the shortest walk. */
function betterStop(a: Scored, b: Scored): boolean {
  if (!!a.catchable !== !!b.catchable) return !!a.catchable;
  if (a.c.walkM !== b.c.walkM) return a.c.walkM < b.c.walkM;
  return (a.catchable?.schedDep ?? Infinity) < (b.catchable?.schedDep ?? Infinity);
}

/**
 * The options engine. Boarding stops near the start, every pattern through them, the later stop closest to
 * the destination (within the radius), then the next departures from the shards. One option per line and direction.
 */
export async function findOptions(ds: Dataset, loadTimes: TimesLoader, q: Query): Promise<OptionsResult> {
  const today = berlinParts(q.now).ymd;
  const boarding = boardingStops(ds, q.origin);
  const toDest = distanceTo(ds, q.dest);

  const candidates: Candidate[] = [];
  for (const b of boarding) {
    const here = toDest(b.stop);
    const sp = ds.stopPatterns[b.stop] ?? [];
    for (let k = 0; k < sp.length; k += 2) {
      const pattern = ds.patterns[sp[k]!]!;
      const boardPos = sp[k + 1]!;
      if (flagAt(pattern.flags, boardPos) & NO_BOARD) continue;
      const alight = bestAlight(pattern, boardPos, toDest, q.radiusM);
      // The ride has to bring you closer than the stop you board at.
      if (!alight || alight.distM >= here) continue;
      candidates.push({ pattern: pattern.idx, boardPos, board: b.stop, walkM: b.walkM, alightPos: alight.pos, alight: alight.stop, alightM: alight.distM });
    }
  }

  const ids = [...new Set(candidates.map((c) => c.pattern))];
  const times = new Map(await Promise.all(ids.map(async (p) => [p, await loadTimes(p)] as const)));

  const byPattern = new Map<number, Scored>();
  for (const c of candidates) {
    const t = times.get(c.pattern);
    if (!t) continue;
    const departures = collectDepartures(ds, t, c.boardPos, c.alightPos, c.walkM, today, q.now);
    if (!departures.length) continue;
    const walk = walkSeconds(c.walkM);
    const scored: Scored = { c, departures, catchable: departures.find((d) => d.schedDep >= q.now + walk) };
    const cur = byPattern.get(c.pattern);
    if (!cur || betterStop(scored, cur)) byPattern.set(c.pattern, scored);
  }

  const best = new Map<string, { s: Scored; leave: number }>();
  for (const s of byPattern.values()) {
    const pat = ds.patterns[s.c.pattern]!;
    const key = `${pat.route}|${pat.headsign}`;
    const leave = (s.catchable ?? s.departures[0]!).schedDep - walkSeconds(s.c.walkM);
    const prev = best.get(key);
    if (!prev || leave < prev.leave || (leave === prev.leave && s.c.alightM < prev.s.c.alightM)) best.set(key, { s, leave });
  }

  const options: Option[] = [...best.entries()].map(([key, { s }]) => {
    const pat = ds.patterns[s.c.pattern]!;
    const first = s.departures[0]!;
    return {
      key,
      route: pat.route,
      headsign: pat.headsign,
      pattern: pat.idx,
      board: s.c.board,
      boardPos: s.c.boardPos,
      walkM: s.c.walkM,
      alight: s.c.alight,
      alightPos: s.c.alightPos,
      alightM: s.c.alightM,
      rideSec: first.schedArr - first.schedDep,
      departures: s.departures,
      also: alsoStops(ds, pat, s.c.boardPos, s.c.alightPos, q.origin),
    };
  });

  return { options: rankOptions(options, 'leave', q.now), times, boardingStops: boarding.length, now: q.now, today, expired: today > ds.meta.validUntil };
}

/**
 * Everything that leaves from one stop: the paper under the sign, with next departures. With a destination, each line is
 * marked by whether it gets you near it, so a bus you see arriving can be judged at once.
 */
export async function stopDepartures(
  ds: Dataset,
  loadTimes: TimesLoader,
  stop: number,
  now: number,
  opts: { dest: LatLon | null; radiusM: number; walkM: number },
): Promise<{ lines: StopLine[]; times: Map<number, PatternTimes> }> {
  const today = berlinParts(now).ymd;
  const toDest = opts.dest ? distanceTo(ds, opts.dest) : null;
  const groups = new Map<string, { pattern: Pattern; pos: number; toDest: StopLine['toDest'] }>();
  const sp = ds.stopPatterns[stop] ?? [];
  for (let k = 0; k < sp.length; k += 2) {
    const pattern = ds.patterns[sp[k]!]!;
    const pos = sp[k + 1]!;
    if (pos >= pattern.stops.length - 1 || flagAt(pattern.flags, pos) & NO_BOARD) continue;
    const a = toDest ? bestAlight(pattern, pos, toDest, opts.radiusM) : null;
    const reach = a && toDest && a.distM < toDest(stop) ? a : null;
    const key = `${pattern.route}|${pattern.headsign}`;
    const cur = groups.get(key);
    // ponytail: variants of one line and direction show only the variant that reaches the destination, else the first.
    if (!cur || (reach && !cur.toDest)) groups.set(key, { pattern, pos, toDest: reach });
  }
  const chosen = [...groups.entries()];
  const times = new Map(await Promise.all(chosen.map(async ([, g]) => [g.pattern.idx, await loadTimes(g.pattern.idx)] as const)));
  const lines: StopLine[] = [];
  for (const [key, g] of chosen) {
    const t = times.get(g.pattern.idx);
    if (!t) continue;
    const departures = collectDepartures(ds, t, g.pos, g.toDest?.pos ?? g.pos, opts.walkM, today, now);
    if (departures.length) lines.push({ key, route: g.pattern.route, headsign: g.pattern.headsign, pattern: g.pattern.idx, pos: g.pos, toDest: g.toDest, departures });
  }
  lines.sort((a, b) => Number(!!b.toDest) - Number(!!a.toDest) || a.departures[0]!.schedDep - b.departures[0]!.schedDep);
  return { lines, times };
}

type AdjustFn = (option: Option, dep: Departure) => Adjustment;

/** First departure you can still catch that is not cancelled, with its live-corrected time. */
export function firstRunning(option: Option, now: number, adjust?: AdjustFn): { dep: Departure; actual: number } | null {
  const walk = walkSeconds(option.walkM);
  for (const dep of option.departures) {
    const a = adjust?.(option, dep) ?? { cancelled: false, delaySec: 0 };
    if (a.cancelled) continue;
    const actual = dep.schedDep + a.delaySec;
    if (actual >= now + walk) return { dep, actual };
  }
  return null;
}

/** "Leave soonest" (default) or "shortest final walk". Live corrections are optional. */
export function rankOptions(options: Option[], sort: 'leave' | 'walk', now: number, adjust?: AdjustFn): Option[] {
  const leave = (o: Option) => {
    const f = firstRunning(o, now, adjust);
    return f ? f.actual - walkSeconds(o.walkM) : Infinity;
  };
  const keyed = options.map((o) => ({ o, leave: leave(o) }));
  keyed.sort((a, b) =>
    sort === 'walk' ? cmp(a.o.alightM, b.o.alightM) || cmp(a.leave, b.leave) : cmp(a.leave, b.leave) || cmp(a.o.alightM, b.o.alightM),
  );
  return keyed.map((k) => k.o);
}
