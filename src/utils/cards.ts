import type { LiveRequest, LiveResponse } from '@/types/api/live';
import type { Departure, Option, OptionsResult, Sort, StopLine } from '@/types/models/options';
import type { Dataset, PatternTimes } from '@/types/models/timetable';
import type { CardDeparture, CardStop, CardVM, NearbyStopVM, StopLineVM } from '@/types/ui/components';
import type { EpochSec, LatLon } from '@/types/shared/primitives';
import { bearingDeg } from '@/utils/bearing';
import { rankOptions } from '@/utils/engine';
import { distanceM, walkSeconds } from '@/utils/geo';
import { platformLabel, stopLetters, stopLines } from '@/utils/stops';
import { adjustmentOf, trustAt, type Trust, type TripGeometry } from '@/utils/trust';

/** Maps live updates onto one trip's pattern positions. */
export function tripGeometry(ds: Dataset, pattern: number, boardPos: number, dep: Departure, times: PatternTimes): TripGeometry {
  const trip = times.trips[dep.tripIndex];
  const prof = trip ? times.profiles[trip[3]] : undefined;
  const pat = ds.patterns[pattern]!;
  const t0 = prof ? dep.schedDep - prof[1][boardPos]! : dep.schedDep;
  return {
    idsAt: (pos) => {
      const s = ds.stops[pat.stops[pos]!];
      return s ? [s.id, ds.stations[s.station]!.id] : [];
    },
    schedDepAt: (pos) => t0 + (prof?.[1][pos] ?? 0),
    schedArrAt: (pos) => t0 + (prof?.[0][pos] ?? 0),
  };
}

export const isRunning = (t: Trust) => t.kind !== 'cancelled' && t.kind !== 'skipped';

/** Up to three departures to show: still reachable on foot (live-corrected), cancelled ones only while recent, and always one that runs if any does. */
function pickDepartures(all: CardDeparture[], now: EpochSec, walkSec: number): CardDeparture[] {
  const visible = all.filter((d) => (isRunning(d.trust) ? d.actual >= now + walkSec : d.dep.schedDep >= now + walkSec - 300)).sort((a, b) => a.actual - b.actual);
  const shown = visible.slice(0, 3);
  const firstRunning = visible.find((d) => isRunning(d.trust));
  if (firstRunning && !shown.some((d) => isRunning(d.trust))) shown[shown.length - 1] = firstRunning;
  return shown;
}

interface LiveCtx {
  live: LiveResponse | null;
  feedOk: boolean;
}

export function departureTrust(ds: Dataset, ctx: LiveCtx, times: PatternTimes | undefined, pattern: number, boardPos: number, dep: Departure): Trust {
  if (!times) return { kind: 'timetable' };
  return trustAt(ctx.feedOk, ctx.live?.trips[`${dep.tripId}|${dep.date}`], tripGeometry(ds, pattern, boardPos, dep, times), boardPos);
}

const toDeparture = (t: Trust, dep: Departure): CardDeparture => ({ dep, trust: t, actual: dep.schedDep + (t.kind === 'live' ? t.delaySec : 0) });

export function buildCards(a: { ds: Dataset; result: OptionsResult; live: LiveResponse | null; feedOk: boolean; sort: Sort; now: EpochSec }): CardVM[] {
  const { ds, result, now } = a;
  const trustOf = (o: Option, d: Departure) => departureTrust(ds, a, result.times.get(o.pattern), o.pattern, o.boardPos, d);
  const ranked = rankOptions(result.options, a.sort, now, (o, d) => adjustmentOf(trustOf(o, d)));

  // Letters follow distance from the start, nearest first, over every stop the cards mention.
  const mentioned = new Map<number, number>();
  for (const o of ranked) {
    mentioned.set(o.board, Math.min(mentioned.get(o.board) ?? Infinity, o.walkM));
    for (const x of o.also) mentioned.set(x.stop, Math.min(mentioned.get(x.stop) ?? Infinity, x.distM));
  }
  const letters = stopLetters([...mentioned.entries()].sort((x, y) => x[1] - y[1] || x[0] - y[0]).map(([s]) => s));
  const cardStop = (stop: number, distM: number): CardStop => {
    const s = ds.stops[stop]!;
    return { stop: s, letter: letters.get(stop) ?? '?', distM, platform: platformLabel(s.platform, null) };
  };

  const alerts = a.live?.alerts ?? [];
  const cards: CardVM[] = [];
  for (const o of ranked) {
    const route = ds.routes[o.route]!;
    const all = o.departures.map((d) => toDeparture(trustOf(o, d), d));
    const deps = pickDepartures(all, now, walkSeconds(o.walkM));
    if (!deps.length) continue;
    cards.push({
      option: o,
      route,
      board: { ...cardStop(o.board, o.walkM), platform: platformLabel(ds.stops[o.board]!.platform, route.mode) },
      alight: ds.stops[o.alight]!,
      also: o.also.map((x) => cardStop(x.stop, x.distM)),
      deps,
      alertCount: alerts.filter((al) => al.routes.includes(route.id)).length,
    });
  }
  return cards;
}

export function buildStopLines(a: { ds: Dataset; lines: StopLine[]; times: Map<number, PatternTimes>; live: LiveResponse | null; feedOk: boolean; now: EpochSec; walkM: number }): StopLineVM[] {
  return a.lines
    .map((line) => {
      const all = line.departures.map((d) => toDeparture(departureTrust(a.ds, a, a.times.get(line.pattern), line.pattern, line.pos, d), d));
      return { line, route: a.ds.routes[line.route]!, deps: pickDepartures(all, a.now, walkSeconds(a.walkM)), alightName: line.toDest ? a.ds.stops[line.toDest.stop]!.name : null };
    })
    .filter((l) => l.deps.length > 0);
}

/** Compass direction the buses of a pattern travel at one position: from the previous stop, or to the next at the first stop. */
export function travelBearing(ds: Dataset, pattern: number, pos: number): number | null {
  const p = ds.patterns[pattern]!;
  const here = ds.stops[p.stops[pos]!]!;
  const prev = pos > 0 ? ds.stops[p.stops[pos - 1]!] : undefined;
  const next = ds.stops[p.stops[pos + 1] ?? -1];
  if (prev && distanceM(prev.lat, prev.lon, here.lat, here.lon) > 5) return bearingDeg(prev.lat, prev.lon, here.lat, here.lon);
  if (next && distanceM(next.lat, next.lon, here.lat, here.lon) > 5) return bearingDeg(here.lat, here.lon, next.lat, next.lon);
  return null;
}

/** Stop points around a position, nearest first, each with the lines that leave from it (the paper under the sign). */
export function nearbyStops(ds: Dataset, at: LatLon, radiusM = 300, limit = 7): NearbyStopVM[] {
  const near = ds.stops
    .map((s) => ({ s, d: distanceM(at.lat, at.lon, s.lat, s.lon) }))
    .filter((x) => x.d <= radiusM && stopLines(ds, x.s.idx, 1).length > 0)
    .sort((x, y) => x.d - y.d)
    .slice(0, limit);
  const letters = stopLetters(near.map((x) => x.s.idx));
  return near.map(({ s, d }) => {
    const lines = stopLines(ds, s.idx, 40);
    return {
      stop: s,
      letter: letters.get(s.idx)!,
      distM: d,
      bearing: bearingDeg(at.lat, at.lon, s.lat, s.lon),
      platform: platformLabel(s.platform, null),
      lines: lines.slice(0, 4).map((l) => ({ route: ds.routes[l.route]!, headsign: l.headsign })),
      more: Math.max(0, lines.length - 4),
    };
  });
}

/** What the live endpoint is asked about: the next departures on screen and the lines they belong to. */
export function liveRequestFor(ds: Dataset, groups: { pattern: number; deps: Departure[] }[]): LiveRequest {
  const trips = new Map<string, { id: string; date: string }>();
  const routes = new Set<string>();
  for (const g of groups) {
    routes.add(ds.routes[ds.patterns[g.pattern]!.route]!.id);
    for (const d of g.deps.slice(0, 4)) trips.set(`${d.tripId}|${d.date}`, { id: d.tripId, date: d.date });
  }
  return { trips: [...trips.values()].sort((a, b) => (a.id + a.date).localeCompare(b.id + b.date)), routes: [...routes].sort() };
}

