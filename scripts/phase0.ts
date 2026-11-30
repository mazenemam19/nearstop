import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { compactTrip, parseFeed } from '../src/server/live';
import { rt } from '../src/utils/gtfs-rt';
import { distanceM, inBbox } from '../src/utils/geo';
import { berlinParts, formatClock } from '../src/utils/time';
import { delayLabel } from '../src/utils/trust';
import { streamCsv } from './lib/csv';
import { BUILD_USER_AGENT, fetchToFile } from './lib/download';
import { DEFAULT_FEED, DEFAULT_SOURCES } from './lib/sources';
import { openZip } from './lib/zip';
import type { Bbox } from '../src/types/shared/primitives';

/**
 * Phase 0, the data reality test. Run it on your own machine (it needs the network):
 *   npm run phase0 -- [--lines RE,S1] [--names "Technische Fakultät,Erlangen Süd"] [--cadence] [--fresh]
 * It answers: does the free live feed cover your lines, do its trip ids match the timetable, are cancellations in it, and
 * can the data tell your stop points apart (numbers, separate coordinates). Step 3 stays yours: compare the samples to the station screen.
 */
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const flag = (n: string) => process.argv.includes(`--${n}`);
const LINES = (arg('lines') ?? 'RE,S1').split(',').map((x) => x.trim()).filter(Boolean);
const NAMES = (arg('names') ?? 'Technische Fakultät,Erlangen Süd,Stettiner').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
const BBOX = (arg('bbox') ?? '10.90,49.35,11.25,49.70').split(',').map(Number) as Bbox;
const FEED = arg('feed') ?? DEFAULT_FEED;
const SOURCES = (arg('static')?.split(',') ?? DEFAULT_SOURCES).map((s) => s.trim());

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : 'n/a');
const mark = (ok: boolean | null) => (ok === null ? '[ ? ]' : ok ? '[PASS]' : '[FAIL]');
const norm = (s: string) => s.replace(/\s+/g, '').toUpperCase();
const lineMatches = (short: string, want: string) => (/\d/.test(want) ? norm(short) === norm(want) : norm(short).startsWith(norm(want)));
const verdicts: string[] = [];
const say = (ok: boolean | null, text: string) => verdicts.push(`${mark(ok)} ${text}`);

async function downloadFeed() {
  const t0 = Date.now();
  const res = await fetch(FEED, { headers: { 'user-agent': BUILD_USER_AGENT }, cache: 'no-store' });
  if (!res.ok) throw new Error(`Live feed answered HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  return { buf, ms: Date.now() - t0, headers: res.headers };
}

async function zipPath(url: string): Promise<string> {
  if (!url.startsWith('http')) return url;
  const name = url.split('/').slice(-3, -1).pop() ?? 'feed';
  const path = join('.cache', 'gtfs', `${name}.zip`);
  const fresh = existsSync(path) && Date.now() - statSync(path).mtimeMs < 20 * 3600_000 && !flag('fresh');
  if (!fresh) {
    process.stdout.write(`  downloading ${name} ... `);
    const r = await fetchToFile(url, path);
    console.log(`${(r.bytes / 1048576).toFixed(1)} MB`);
  } else console.log(`  using cached ${path}`);
  return path;
}

interface StopRec {
  id: string;
  name: string;
  lat: number;
  lon: number;
  platform: string;
  parent: string;
  /** GTFS location_type: '' or '0' for a stop point, '1' for a station. */
  lt: string;
}

async function main() {
  console.log(`\n== 1. Live feed: ${FEED}`);
  const { buf, ms, headers } = await downloadFeed();
  const snap = parseFeed(buf, Date.now(), { etag: headers.get('etag'), lastModified: headers.get('last-modified') });
  const msg = rt.FeedMessage.decode(buf);
  const age = snap.headerTs ? Math.round(Date.now() / 1000 - snap.headerTs) : null;
  console.log(`  size ${(buf.byteLength / 1048576).toFixed(2)} MB, fetched in ${ms} ms, content-encoding: ${headers.get('content-encoding') ?? 'none'}`);
  console.log(`  validators: etag ${headers.get('etag') ? 'yes' : 'no'}, last-modified ${headers.get('last-modified') ? 'yes' : 'no'} (a 304 answer saves bandwidth)`);
  console.log(`  header timestamp ${snap.headerTs ? `${new Date(snap.headerTs * 1000).toISOString()} (${age} s old)` : 'MISSING'}`);
  const trips = [...snap.trips.values()].map((t) => ({ raw: t, c: compactTrip(t) }));
  const cancelled = trips.filter((t) => t.c.cancelled);
  const skipped = trips.filter((t) => t.c.stops.some((s) => s[3] === 1)).length;
  const noStops = trips.filter((t) => t.c.stops.length === 0 && !t.c.cancelled).length;
  const delays = trips.flatMap((t) => t.c.stops.map((s) => s[2] ?? s[1])).filter((d): d is number => d !== null).sort((a, b) => a - b);
  console.log(`  entities ${msg.entity.length}: trip updates ${trips.length}, alerts ${snap.alerts.length}, vehicle positions ${msg.entity.filter((e) => e.vehicle).length}`);
  console.log(`  cancelled trips ${cancelled.length}, trips with a skipped stop ${skipped}, updates without any stop info ${noStops}`);
  if (delays.length) console.log(`  stop delays: min ${delays[0]} s, median ${delays[Math.floor(delays.length / 2)]} s, max ${delays[delays.length - 1]} s (${delays.length} values)`);
  say(age !== null && age <= 120, `feed timestamp is ${age ?? 'missing'} s old (needs 120 s or less)`);
  say(cancelled.length > 0 ? true : null, cancelled.length ? `${cancelled.length} cancelled trips are in the feed` : 'no cancelled trip right now: re-run when a cancellation is announced');

  const liveIds = new Set(trips.map((t) => t.raw.trip!.tripId!));
  const rtStops = new Set(trips.flatMap((t) => t.c.stops.map((s) => s[0])));

  console.log('\n== 2. Timetable feeds and trip-id match');
  const tripRoute = new Map<string, string>();
  const routes = new Map<string, { short: string; long: string }>();
  const stops = new Map<string, StopRec>();
  const knownRtStops = new Set<string>();
  for (const src of SOURCES) {
    const zip = await openZip(await zipPath(src));
    try {
      await streamCsv(await zip.open('stops.txt'), (f, c) => {
        const id = f[c.stop_id ?? -1]!;
        if (rtStops.has(id)) knownRtStops.add(id);
        const lat = parseFloat(f[c.stop_lat ?? -1]!);
        const lon = parseFloat(f[c.stop_lon ?? -1]!);
        const lt = f[c.location_type ?? -1] ?? '';
        if (Number.isFinite(lat) && Number.isFinite(lon) && inBbox(lat, lon, BBOX) && ['', '0', '1'].includes(lt))
          stops.set(id, { id, name: f[c.stop_name ?? -1] ?? id, lat, lon, platform: f[c.platform_code ?? -1] ?? '', parent: f[c.parent_station ?? -1] ?? '', lt });
      });
      await streamCsv(await zip.open('trips.txt'), (f, c) => {
        const id = f[c.trip_id ?? -1]!;
        if (liveIds.has(id)) tripRoute.set(id, f[c.route_id ?? -1]!);
      });
      const wanted = new Set([...tripRoute.values(), ...trips.map((t) => t.raw.trip?.routeId ?? '')]);
      await streamCsv(await zip.open('routes.txt'), (f, c) => {
        const id = f[c.route_id ?? -1]!;
        if (wanted.has(id)) routes.set(id, { short: f[c.route_short_name ?? -1] ?? '', long: f[c.route_long_name ?? -1] ?? '' });
      });
    } finally {
      zip.close();
    }
  }
  const inArea = trips.filter((t) => t.c.stops.some((s) => stops.has(s[0])));
  const matchedAll = trips.filter((t) => tripRoute.has(t.raw.trip!.tripId!)).length;
  const matchedArea = inArea.filter((t) => tripRoute.has(t.raw.trip!.tripId!)).length;
  console.log(`  live trip ids found in the timetable: ${matchedAll} of ${trips.length} (${pct(matchedAll, trips.length)}); in your area: ${matchedArea} of ${inArea.length} (${pct(matchedArea, inArea.length)})`);
  console.log(`  live stop ids found in the timetable: ${knownRtStops.size} of ${rtStops.size} (${pct(knownRtStops.size, rtStops.size)})`);
  say(inArea.length ? matchedArea / inArea.length >= 0.95 : false, `trip ids match in the area: ${pct(matchedArea, inArea.length)} (needs 95% or more)`);

  const shortOf = (t: (typeof trips)[number]) => routes.get(tripRoute.get(t.raw.trip!.tripId!) ?? t.raw.trip?.routeId ?? '')?.short ?? '?';
  const perLine = new Map<string, number>();
  for (const t of inArea) perLine.set(shortOf(t), (perLine.get(shortOf(t)) ?? 0) + 1);
  console.log('\n  lines with live trips in the area (top 15):');
  for (const [k, n] of [...perLine.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`    ${k.padEnd(8)} ${n}`);

  console.log(`\n== 3. Your lines (${LINES.join(', ')}). Compare these samples with the station screen (pass: within about a minute).`);
  for (const want of LINES) {
    const mine = inArea.filter((t) => lineMatches(shortOf(t), want));
    const idsOk = mine.filter((t) => tripRoute.has(t.raw.trip!.tripId!)).length;
    const canc = mine.filter((t) => t.c.cancelled).length;
    console.log(`\n  ${want}: ${mine.length} live trips in the area, ${idsOk} with matching ids, ${canc} cancelled`);
    say(mine.length > 0, `${want} has live trips in the area (${mine.length})`);
    for (const t of mine.slice(0, 3)) {
      const u = t.c.stops.filter((s) => stops.has(s[0])).slice(0, 2);
      const text = t.c.cancelled
        ? 'CANCELLED'
        : u
            .map((s) => {
              const when = s[5] ?? s[4];
              const delay = s[2] ?? s[1];
              return `${stops.get(s[0])!.name}${when ? ` ${formatClock(when)}` : ''} ${delay !== null ? delayLabel(delay) : 'no delay given'}`;
            })
            .join(' | ');
      console.log(`    trip ${t.raw.trip!.tripId}: ${text || 'no stop info'}`);
    }
  }

  console.log('\n== 4. Can the data tell your stop points apart? (the numbers and positions you rely on at the stop)');
  const pts = [...stops.values()].filter((s) => s.lt !== '1');
  const platforms = pts.filter((s) => s.platform).length;
  const byParent = new Map<string, number>();
  for (const s of pts) if (s.parent) byParent.set(s.parent, (byParent.get(s.parent) ?? 0) + 1);
  const cells = new Map<string, StopRec[]>();
  let close = 0;
  let same = 0;
  for (const s of pts) {
    const k = `${Math.floor(s.lon / 0.0004)}:${Math.floor(s.lat / 0.0004)}`;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const o of cells.get(`${Math.floor(s.lon / 0.0004) + dx}:${Math.floor(s.lat / 0.0004) + dy}`) ?? []) {
          const d = distanceM(s.lat, s.lon, o.lat, o.lon);
          if (d < 15) {
            close++;
            if (d < 0.5) same++;
          }
        }
    cells.set(k, [...(cells.get(k) ?? []), s]);
  }
  console.log(`  ${pts.length} stop points in the area; ${platforms} (${pct(platforms, pts.length)}) have a platform code; ${[...byParent.values()].filter((n) => n > 1).length} stations have several stop points`);
  console.log(`  ${close} pairs of unrelated stop points are under 15 m apart, ${same} on identical coordinates`);
  say(null, `stop numbers: ${pct(platforms, pts.length)} of stops carry a platform code (many signs carry none: the app shows letters instead)`);
  for (const pat of NAMES) {
    const hit = pts.filter((s) => s.name.toLowerCase().includes(pat));
    console.log(`\n  stops named like "${pat}": ${hit.length}`);
    for (const s of hit.slice(0, 12)) console.log(`    ${s.id.padEnd(26)} ${s.name.slice(0, 34).padEnd(34)} platform ${s.platform || '-'} at ${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`);
    for (let i = 0; i < Math.min(hit.length, 8); i++)
      for (let j = i + 1; j < Math.min(hit.length, 8); j++) {
        const d = distanceM(hit[i]!.lat, hit[i]!.lon, hit[j]!.lat, hit[j]!.lon);
        if (d < 25) console.log(`    ! ${hit[i]!.id} and ${hit[j]!.id} are only ${Math.round(d)} m apart`);
      }
  }

  if (flag('cadence')) {
    console.log('\n== 5. How often does the feed change? (7 downloads, 10 s apart)');
    const seen: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await downloadFeed();
      const ts = parseFeed(r.buf, Date.now()).headerTs;
      seen.push(ts ?? 0);
      console.log(`  ${new Date().toISOString().slice(11, 19)} header ${ts ? new Date(ts * 1000).toISOString().slice(11, 19) : 'none'}`);
      await new Promise((res) => setTimeout(res, 10_000));
    }
    console.log(`  ${new Set(seen).size} distinct timestamps in 60 s: the feed updates about every ${Math.round(60 / Math.max(1, new Set(seen).size - 1))} s`);
  }

  console.log(`\n== Summary (${berlinParts(Date.now() / 1000).ymd})`);
  for (const v of verdicts) console.log(`  ${v}`);
  console.log('\nStep 3 is yours: stand at a station, compare 2 or 3 trips above with the screen, then write the result into docs/phase0-result.md.');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
