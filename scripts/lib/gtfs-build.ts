import type { DataSource, Meta, Mode, PatternRow, ProfileRow, RouteRow, ShapesChunk, StationRow, StopPatternsFile, StopRow, StopsFile, TripRow, TripsChunk } from '../../src/types/models/timetable';
import type { Bbox, EpochSec, Ymd } from '../../src/types/shared/primitives';
import { distanceM, inBbox } from '../../src/utils/geo';
import { encodePolyline } from '../../src/utils/polyline';
import { addDays, berlinParts, diffDays, parseGtfsTime, weekdayOf } from '../../src/utils/time';
import { streamCsv } from './csv';
import { modeFromRouteType, routeColors } from './route-style';
import { simplify } from './shapes';
import { openZip, type Zip } from './zip';

/** A hand-made correction for one stop point, from data/stop-overrides.json. */
export interface StopOverride {
  id: string;
  lat?: number;
  lon?: number;
  name?: string;
  platform?: string;
  note?: string;
}
export interface BuildSource {
  name: string;
  url: string;
  path: string;
  attribution: string;
}
export interface BuildOptions {
  sources: BuildSource[];
  bbox: Bbox;
  days: number;
  nowSec: EpochSec;
  chunkSize: number;
  synthetic?: boolean;
  overrides?: StopOverride[];
  log?: (msg: string) => void;
}
export interface StopQuality {
  stops: number;
  stations: number;
  withPlatform: number;
  stationsWithSeveralStops: number;
  /** Stop points less than 15 m apart (includes identical coordinates). */
  closePairs: number;
  identicalCoords: number;
  samples: string[];
}
export interface BuiltData {
  meta: Meta;
  stops: StopsFile;
  routes: RouteRow[];
  patterns: PatternRow[];
  stopPatterns: StopPatternsFile;
  tripChunks: TripsChunk[];
  shapeChunks: ShapesChunk[];
  report: { warnings: string[]; stopQuality: StopQuality; droppedTrips: { noTimes: number; tooShort: number; noService: number } };
}

interface RawStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
  parent: string;
  platform: string;
}
interface RouteAcc {
  id: string;
  short: string;
  long: string;
  color: string;
  text: string;
  mode: Mode;
}
interface PatternAcc {
  route: number;
  headsign: string;
  stops: number[];
  flags: string;
  profiles: Map<string, number>;
  profileRows: ProfileRow[];
  trips: TripRow[];
  shapes: Map<string, number>;
}

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;
const MAX_DAYS = 30; // the service mask is a 31-bit integer

async function readValidity(zip: Zip): Promise<{ start: Ymd | null; end: Ymd | null }> {
  const v = { start: null as Ymd | null, end: null as Ymd | null };
  if (!zip.has('feed_info.txt')) return v;
  await streamCsv(await zip.open('feed_info.txt'), (f, c) => {
    v.start ??= f[c.feed_start_date ?? -1] || null;
    v.end ??= f[c.feed_end_date ?? -1] || null;
  });
  return v;
}

/** calendar.txt and calendar_dates.txt folded into one bit mask per service over the window. */
async function readServices(zip: Zip, windowStart: Ymd, days: number) {
  const masks = new Map<string, number>();
  const range = { max: null as Ymd | null };
  const dates = Array.from({ length: days }, (_, i) => addDays(windowStart, i));
  const weekday = dates.map(weekdayOf);
  const note = (d: string) => {
    if (d && (!range.max || d > range.max)) range.max = d;
  };
  if (zip.has('calendar.txt')) {
    await streamCsv(await zip.open('calendar.txt'), (f, c) => {
      const [start, end] = [f[c.start_date ?? -1] ?? '', f[c.end_date ?? -1] ?? ''];
      note(end);
      const on = [c.sunday, c.monday, c.tuesday, c.wednesday, c.thursday, c.friday, c.saturday].map((i) => f[i ?? -1] === '1');
      let mask = 0;
      dates.forEach((d, i) => {
        if (d >= start && d <= end && on[weekday[i]!]) mask |= 1 << i;
      });
      masks.set(f[c.service_id ?? -1]!, mask);
    });
  }
  if (zip.has('calendar_dates.txt')) {
    await streamCsv(await zip.open('calendar_dates.txt'), (f, c) => {
      const date = f[c.date ?? -1] ?? '';
      note(date);
      if (date < dates[0]! || date > dates[days - 1]!) return;
      const id = f[c.service_id ?? -1]!;
      const bit = 1 << diffDays(windowStart, date);
      const cur = masks.get(id) ?? 0;
      const type = f[c.exception_type ?? -1];
      masks.set(id, type === '1' ? cur | bit : type === '2' ? cur & ~bit : cur);
    });
  }
  return { masks, maxDate: range.max };
}

function fillGaps(arr: number[], dep: number[]): boolean {
  for (let i = 0; i < arr.length; i++) {
    if (arr[i]! >= 0) continue;
    let l = i - 1;
    while (l >= 0 && dep[l]! < 0) l--;
    let r = i + 1;
    while (r < arr.length && arr[r]! < 0) r++;
    if (l < 0 || r >= arr.length) return false;
    const t = Math.round(dep[l]! + ((arr[r]! - dep[l]!) * (i - l)) / (r - l));
    arr[i] = t;
    dep[i] = t;
  }
  return true;
}

const natural = (a: string, b: string) => a.localeCompare(b, 'de', { numeric: true });

/**
 * Reads one or more GTFS zips and produces the compact, cropped dataset the app loads:
 * stops grouped into stations, one pattern per unique ordered stop sequence, trips as (start, profile, service mask).
 */
export async function buildTimetable(opts: BuildOptions): Promise<BuiltData> {
  const log = opts.log ?? (() => {});
  const warnings: string[] = [];
  const dropped = { noTimes: 0, tooShort: 0, noService: 0 };
  const days = Math.min(opts.days, MAX_DAYS);
  const today = berlinParts(opts.nowSec).ymd;
  // Yesterday is included because trips that started before midnight run into today.
  const windowStart = addDays(today, -1);
  const windowEnd = addDays(windowStart, days - 1);

  const rawStops: RawStop[] = [];
  const rawById = new Map<string, RawStop>();
  const stopIndex = new Map<string, number>();
  const routes: RouteAcc[] = [];
  const patterns = new Map<string, PatternAcc>();
  const shapeLines = new Map<string, string>();
  const sources: DataSource[] = [];
  const seenTrips = new Set<string>();
  let tripTotal = 0;

  for (const [feed, src] of opts.sources.entries()) {
    const zip = await openZip(src.path);
    try {
      const t0 = Date.now();
      const validity = await readValidity(zip);
      const { masks, maxDate } = await readServices(zip, windowStart, days);
      const feedEnd = validity.end ?? maxDate;
      if (feedEnd && feedEnd < today) throw new Error(`${src.name}: timetable expired on ${feedEnd} (today is ${today}). Not publishing stale data.`);
      if (validity.start && validity.start > today) warnings.push(`${src.name}: feed starts ${validity.start}, after today.`);
      if (feedEnd && diffDays(today, feedEnd) <= 3) warnings.push(`${src.name}: timetable ends ${feedEnd}, in ${diffDays(today, feedEnd)} days.`);
      sources.push({ name: src.name, url: src.url, attribution: src.attribution, feedEnd: feedEnd ?? null });

      // Stops inside the box.
      await streamCsv(await zip.open('stops.txt'), (f, c) => {
        const lat = parseFloat(f[c.stop_lat ?? -1]!);
        const lon = parseFloat(f[c.stop_lon ?? -1]!);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inBbox(lat, lon, opts.bbox)) return;
        const lt = f[c.location_type ?? -1] ?? '';
        if (lt !== '' && lt !== '0' && lt !== '1') return;
        const id = f[c.stop_id ?? -1]!;
        if (rawById.has(id)) return;
        const raw: RawStop = { id, name: f[c.stop_name ?? -1] ?? id, lat, lon, parent: f[c.parent_station ?? -1] ?? '', platform: (f[c.platform_code ?? -1] ?? '').trim() };
        rawById.set(id, raw);
        stopIndex.set(id, rawStops.push(raw) - 1);
      });

      // stop_times: only rows at stops inside the box. Flat [sequence, stop, arrival, departure, flags] per row.
      const rows = new Map<string, number[]>();
      await streamCsv(await zip.open('stop_times.txt'), (f, c) => {
        const stop = stopIndex.get(f[c.stop_id ?? -1]!);
        if (stop === undefined) return;
        const id = f[c.trip_id ?? -1]!;
        let acc = rows.get(id);
        if (!acc) rows.set(id, (acc = []));
        acc.push(
          Number(f[c.stop_sequence ?? -1]),
          stop,
          parseGtfsTime(f[c.arrival_time ?? -1]) ?? -1,
          parseGtfsTime(f[c.departure_time ?? -1]) ?? -1,
          (f[c.pickup_type ?? -1] === '1' ? 1 : 0) | (f[c.drop_off_type ?? -1] === '1' ? 2 : 0),
        );
      });

      const tripMeta = new Map<string, { route: string; service: string; headsign: string; shape: string }>();
      await streamCsv(await zip.open('trips.txt'), (f, c) => {
        const id = f[c.trip_id ?? -1]!;
        if (!rows.has(id) || seenTrips.has(id)) return;
        tripMeta.set(id, { route: f[c.route_id ?? -1]!, service: f[c.service_id ?? -1]!, headsign: f[c.trip_headsign ?? -1] ?? '', shape: f[c.shape_id ?? -1] ?? '' });
      });

      const needed = new Set([...tripMeta.values()].filter((m) => (masks.get(m.service) ?? 0) !== 0).map((m) => m.route));
      const routeIdx = new Map<string, number>();
      await streamCsv(await zip.open('routes.txt'), (f, c) => {
        const id = f[c.route_id ?? -1]!;
        if (!needed.has(id)) return;
        routeIdx.set(id, routes.length);
        routes.push({
          id,
          short: (f[c.route_short_name ?? -1] ?? '').trim(),
          long: (f[c.route_long_name ?? -1] ?? '').trim(),
          color: f[c.route_color ?? -1] ?? '',
          text: f[c.route_text_color ?? -1] ?? '',
          mode: modeFromRouteType(Number(f[c.route_type ?? -1])),
        });
      });

      const wantedShapes = new Set<string>();
      for (const [tripId, m] of tripMeta) {
        const mask = masks.get(m.service) ?? 0;
        const route = routeIdx.get(m.route);
        if (!mask || route === undefined) {
          dropped.noService++;
          continue;
        }
        const flat = rows.get(tripId)!;
        const n = flat.length / 5;
        if (n < 2) {
          dropped.tooShort++;
          continue;
        }
        const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => flat[a * 5]! - flat[b * 5]!);
        const stops: number[] = [];
        const arr: number[] = [];
        const dep: number[] = [];
        let flags = '';
        for (const i of order) {
          const [a, d] = [flat[i * 5 + 2]!, flat[i * 5 + 3]!];
          stops.push(flat[i * 5 + 1]!);
          arr.push(a >= 0 ? a : d);
          dep.push(d >= 0 ? d : a);
          flags += String(flat[i * 5 + 4]);
        }
        if (!fillGaps(arr, dep)) {
          dropped.noTimes++;
          continue;
        }
        for (let i = 0; i < n; i++) {
          if (i > 0 && arr[i]! < dep[i - 1]!) arr[i] = dep[i - 1]!;
          if (dep[i]! < arr[i]!) dep[i] = arr[i]!;
        }
        const base = dep[0]!;
        const arrOff = arr.map((x) => x - base);
        const depOff = dep.map((x) => x - base);
        if (/^0*$/.test(flags)) flags = '';
        const headsign = m.headsign.trim() || rawStops[stops[stops.length - 1]!]!.name;
        const key = `${routeIdx.get(m.route)!}|${feed}|${headsign}|${stops.join(',')}|${flags}`;
        let p = patterns.get(key);
        if (!p) patterns.set(key, (p = { route, headsign, stops, flags, profiles: new Map(), profileRows: [], trips: [], shapes: new Map() }));
        const pk = `${arrOff.join(',')}|${depOff.join(',')}`;
        let pi = p.profiles.get(pk);
        if (pi === undefined) {
          pi = p.profileRows.push([arrOff, depOff]) - 1;
          p.profiles.set(pk, pi);
        }
        p.trips.push([tripId, mask, base, pi]);
        if (m.shape) {
          const sk = `${feed}:${m.shape}`;
          p.shapes.set(sk, (p.shapes.get(sk) ?? 0) + 1);
          wantedShapes.add(m.shape);
        }
        seenTrips.add(tripId);
        tripTotal++;
      }

      if (zip.has('shapes.txt') && wantedShapes.size) {
        const pts = new Map<string, [number, number, number][]>();
        await streamCsv(await zip.open('shapes.txt'), (f, c) => {
          const id = f[c.shape_id ?? -1]!;
          if (!wantedShapes.has(id)) return;
          const lat = parseFloat(f[c.shape_pt_lat ?? -1]!);
          const lon = parseFloat(f[c.shape_pt_lon ?? -1]!);
          if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inBbox(lat, lon, opts.bbox, 0.01)) return;
          let a = pts.get(id);
          if (!a) pts.set(id, (a = []));
          a.push([Number(f[c.shape_pt_sequence ?? -1]), lat, lon]);
        });
        for (const [id, a] of pts) {
          const line = simplify(a.sort((x, y) => x[0] - y[0]).map(([, la, lo]) => [la, lo] as [number, number]), 5);
          if (line.length >= 2) shapeLines.set(`${feed}:${id}`, encodePolyline(line));
        }
      }
      log(`${src.name}: ${tripMeta.size} area trips read in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    } finally {
      zip.close();
    }
  }

  // ---- finish: keep only used stops, group them into stations, apply hand-made overrides -------------
  const usedOld = new Set<number>();
  for (const p of patterns.values()) for (const s of p.stops) usedOld.add(s);
  const oldOrder = [...usedOld].sort((a, b) => a - b);
  const remap = new Map(oldOrder.map((o, i) => [o, i] as const));

  const overrides = new Map((opts.overrides ?? []).map((o) => [o.id, o] as const));
  const stationIdx = new Map<string, number>();
  const stationAcc: { key: string; name: string; lat: number; lon: number; n: number; own: boolean }[] = [];
  const stopRows: StopRow[] = [];
  const touched = new Set<string>();
  for (const old of oldOrder) {
    const r = rawStops[old]!;
    const ov = overrides.get(r.id);
    if (ov) touched.add(r.id);
    const [lat, lon] = [ov?.lat ?? r.lat, ov?.lon ?? r.lon];
    const key = r.parent || r.id;
    let si = stationIdx.get(key);
    if (si === undefined) {
      const parent = r.parent ? rawById.get(r.parent) : undefined;
      si = stationAcc.length;
      stationIdx.set(key, si);
      stationAcc.push(parent ? { key, name: parent.name, lat: parent.lat, lon: parent.lon, n: 1, own: false } : { key, name: r.name, lat: 0, lon: 0, n: 0, own: true });
    }
    const st = stationAcc[si]!;
    if (st.own) {
      st.lat += lat;
      st.lon += lon;
      st.n++;
    }
    stopRows.push([r.id, ov?.name ?? r.name, round5(lat), round5(lon), ov?.platform ?? r.platform, si, ov?.note ?? '']);
  }
  for (const id of overrides.keys()) if (!touched.has(id)) warnings.push(`Override for stop ${id} matched no stop that is served in the area.`);
  const stationRows: StationRow[] = stationAcc.map((s) => [s.key, s.name, round5(s.own ? s.lat / s.n : s.lat), round5(s.own ? s.lon / s.n : s.lon)]);

  // Routes and patterns in a stable, readable order (S1 before S2, 30 before 287 ...).
  const routeOrder = routes.map((_, i) => i).sort((a, b) => natural(routes[a]!.short || routes[a]!.long, routes[b]!.short || routes[b]!.long) || natural(routes[a]!.id, routes[b]!.id));
  const routeRemap = new Map(routeOrder.map((o, i) => [o, i] as const));
  const routeRows: RouteRow[] = routeOrder.map((o) => {
    const r = routes[o]!;
    const [bg, fg] = routeColors(r.color, r.text, r.mode);
    return [r.id, r.short || r.long.slice(0, 10), r.long, bg, fg, r.mode];
  });
  const list = [...patterns.values()].sort((a, b) => routeRemap.get(a.route)! - routeRemap.get(b.route)! || natural(a.headsign, b.headsign) || b.stops.length - a.stops.length);

  const chunkOf = (i: number) => Math.floor(i / opts.chunkSize);
  const nChunks = Math.ceil(list.length / opts.chunkSize);
  const tripChunks: TripsChunk[] = [];
  const shapeChunks: ShapesChunk[] = [];
  const buildId = new Date(opts.nowSec * 1000).toISOString().replace(/[-:]/g, '').slice(0, 13);
  for (let i = 0; i < nChunks; i++) {
    tripChunks.push({ build: buildId, patterns: {} });
    shapeChunks.push({ build: buildId, shapes: {} });
  }
  const patternRows: PatternRow[] = [];
  const stopPatterns: StopPatternsFile = oldOrder.map(() => []);
  list.forEach((p, i) => {
    p.trips.sort((a, b) => a[2] - b[2]);
    const stops = p.stops.map((s) => remap.get(s)!);
    patternRows.push([routeRemap.get(p.route)!, p.headsign, stops, p.flags]);
    stops.forEach((s, pos) => stopPatterns[s]!.push(i, pos));
    tripChunks[chunkOf(i)]!.patterns[i] = { profiles: p.profileRows, trips: p.trips };
    const best = [...p.shapes.entries()].sort((a, b) => b[1] - a[1]).find(([k]) => shapeLines.has(k));
    if (best) shapeChunks[chunkOf(i)]!.shapes[i] = shapeLines.get(best[0])!;
  });

  const feedEnds = sources.map((s) => s.feedEnd).filter((e): e is Ymd => !!e);
  const validUntil = [windowEnd, ...feedEnds].sort()[0]!;
  const meta: Meta = {
    format: 1,
    buildId,
    builtAt: new Date(opts.nowSec * 1000).toISOString(),
    synthetic: !!opts.synthetic,
    bbox: opts.bbox,
    window: { start: windowStart, days },
    validUntil,
    chunkSize: opts.chunkSize,
    sources,
    counts: { stops: stopRows.length, stations: stationRows.length, routes: routeRows.length, patterns: patternRows.length, trips: tripTotal },
  };
  if (!patternRows.length) warnings.push('No patterns were built. Check the bounding box and the source feeds.');

  return {
    meta,
    stops: { stations: stationRows, stops: stopRows },
    routes: routeRows,
    patterns: patternRows,
    stopPatterns,
    tripChunks,
    shapeChunks,
    report: { warnings, stopQuality: stopQuality(stopRows, stationRows.length), droppedTrips: dropped },
  };
}

/** How well can the data tell stop points apart? Counts stops that share a spot or sit within 15 m of each other. */
export function stopQuality(stops: StopRow[], stations: number): StopQuality {
  const q: StopQuality = { stops: stops.length, stations, withPlatform: stops.filter((s) => s[4]).length, stationsWithSeveralStops: 0, closePairs: 0, identicalCoords: 0, samples: [] };
  const perStation = new Map<number, number>();
  for (const s of stops) perStation.set(s[5], (perStation.get(s[5]) ?? 0) + 1);
  q.stationsWithSeveralStops = [...perStation.values()].filter((n) => n > 1).length;
  const grid = new Map<string, number[]>();
  stops.forEach((s, i) => {
    const [gx, gy] = [Math.floor(s[3] / 0.0004), Math.floor(s[2] / 0.0004)];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const j of grid.get(`${gx + dx}:${gy + dy}`) ?? []) {
          const o = stops[j]!;
          const d = distanceM(s[2], s[3], o[2], o[3]);
          if (d >= 15) continue;
          q.closePairs++;
          if (d < 0.5) q.identicalCoords++;
          if (q.samples.length < 8) q.samples.push(`${s[1]}${s[4] ? ` (${s[4]})` : ''} / ${o[1]}${o[4] ? ` (${o[4]})` : ''}: ${Math.round(d)} m apart`);
        }
    const k = `${gx}:${gy}`;
    grid.set(k, [...(grid.get(k) ?? []), i]);
  });
  return q;
}
