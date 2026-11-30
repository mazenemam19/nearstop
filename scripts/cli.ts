import { buildLiveResponse, getSnapshot } from '../src/server/live';
import { bearingDeg, cardinal } from '../src/utils/bearing';
import { buildCards, liveRequestFor, travelBearing } from '../src/utils/cards';
import { findOptions } from '../src/utils/engine';
import { distanceM, formatDistance, walkMinutes } from '../src/utils/geo';
import { searchStations } from '../src/utils/search';
import { normalizeName } from '../src/utils/text';
import { formatClock } from '../src/utils/time';
import { trustText } from '../src/utils/trust';
import type { Origin, Radius } from '../src/types/models/options';
import { loadFromDir } from './lib/fs-dataset';

/**
 * Developer tools on the built data folder (public/data by default).
 *   npm run data:inspect -- S1                  ordered stops of every pattern of a line, to compare with the official line map
 *   npm run data:stops -- "Technische Fakultät" every stop point with that name: number, position, lines and direction
 *   npm run query -- --from "49.62,11.03" --to "Erlangen Hbf" -r 400 [--at 2026-12-01T18:30] [--live]
 */
const [cmd, ...rest] = process.argv.slice(2);
const flag = (n: string) => rest.includes(`--${n}`);
const opt = (n: string, short?: string) => {
  const i = rest.findIndex((a) => a === `--${n}` || (short !== undefined && a === `-${short}`));
  return i >= 0 ? rest[i + 1] : undefined;
};
const dir = opt('dir') ?? 'public/data';
const positional = rest.filter((a, i) => !a.startsWith('-') && !(rest[i - 1] ?? '').startsWith('-'));

async function main() {
  const { ds, loadTimes } = await loadFromDir(dir);
  const { meta } = ds;
  console.log(`data ${meta.buildId}${meta.synthetic ? ' (SYNTHETIC)' : ''}: ${meta.counts.stops} stops, ${meta.counts.patterns} patterns, valid until ${meta.validUntil}\n`);

  if (cmd === 'inspect') {
    const want = normalizeName(positional[0] ?? '');
    if (!want) throw new Error('usage: inspect <line>, for example: inspect S1');
    const hasDigit = /\d/.test(want);
    const match = (short: string) => (hasDigit ? normalizeName(short).replace(/ /g, '') === want.replace(/ /g, '') : normalizeName(short).startsWith(want));
    for (const route of ds.routes.filter((r) => match(r.short))) {
      for (const p of ds.patterns.filter((x) => x.route === route.idx)) {
        const t = await loadTimes(p.idx);
        console.log(`${route.short} (${route.mode}) towards ${p.headsign}: ${p.stops.length} stops, ${t.trips.length} trips${p.flags ? ', some stops allow no boarding or alighting' : ''}`);
        p.stops.forEach((s, i) => {
          const st = ds.stops[s]!;
          console.log(`  ${String(i + 1).padStart(2)}. ${st.name}${st.platform ? ` [${st.platform}]` : ''}  ${st.id}  ${st.lat.toFixed(5)},${st.lon.toFixed(5)}`);
        });
        console.log('');
      }
    }
    return;
  }

  if (cmd === 'stops') {
    const want = normalizeName(positional[0] ?? '');
    if (!want) throw new Error('usage: stops <name>');
    const hits = ds.stops.filter((s) => normalizeName(s.name).includes(want));
    console.log(`${hits.length} stop points match "${positional[0]}"\n`);
    for (const s of hits) {
      console.log(`#${s.idx} ${s.name}  id ${s.id}  platform ${s.platform || 'none in the data'}${s.note ? `  note: ${s.note}` : ''}  at ${s.lat.toFixed(5)},${s.lon.toFixed(5)}`);
      const seen = new Set<string>();
      const sp = ds.stopPatterns[s.idx] ?? [];
      for (let k = 0; k < sp.length; k += 2) {
        const p = ds.patterns[sp[k]!]!;
        const b = travelBearing(ds, p.idx, sp[k + 1]!);
        const line = `${ds.routes[p.route]!.short} towards ${p.headsign}${b === null ? '' : `, buses run ${cardinal(b)}`}`;
        if (!seen.has(line)) {
          seen.add(line);
          console.log(`     ${line}`);
        }
      }
    }
    console.log('\nclose pairs (under 100 m):');
    for (let i = 0; i < hits.length; i++)
      for (let j = i + 1; j < hits.length; j++) {
        const [a, b] = [hits[i]!, hits[j]!];
        const d = distanceM(a.lat, a.lon, b.lat, b.lon);
        if (d < 100) console.log(`  #${a.idx} and #${b.idx}: ${Math.round(d)} m apart, ${cardinal(bearingDeg(a.lat, a.lon, b.lat, b.lon))}${d < 1 ? '   <- same coordinates, the app spreads these pins and marks them approximate' : ''}`);
      }
    return;
  }

  if (cmd === 'query') {
    const resolve = (v: string | undefined, role: string): { lat: number; lon: number; station?: number; label: string } => {
      if (!v) throw new Error(`--${role} is required`);
      const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(v);
      if (m) return { lat: Number(m[1]), lon: Number(m[2]), label: v };
      const hit = searchStations(ds, v, null, 1)[0];
      if (!hit) throw new Error(`no stop named like "${v}"`);
      return { lat: hit.station.lat, lon: hit.station.lon, station: hit.station.idx, label: hit.station.name };
    };
    const from = resolve(opt('from'), 'from');
    const to = resolve(opt('to'), 'to');
    const radiusM = Number(opt('r', 'r') ?? 400) as Radius;
    const now = opt('at') ? Math.floor(Date.parse(opt('at')!) / 1000) : Math.floor(Date.now() / 1000);
    const origin: Origin = from.station !== undefined ? { kind: 'station', station: from.station } : { kind: 'point', lat: from.lat, lon: from.lon };
    const result = await findOptions(ds, loadTimes, { origin, dest: to, radiusM, now });
    let live = null;
    let feedOk = false;
    if (flag('live')) {
      const { snap, error } = await getSnapshot();
      live = buildLiveResponse(snap, error, liveRequestFor(ds, result.options.map((o) => ({ pattern: o.pattern, deps: o.departures }))), Date.now());
      feedOk = live.feed.ok;
      console.log(`live feed: ${feedOk ? 'ok' : 'NOT usable'} (age ${live.feed.ageSec ?? 'unknown'} s${live.feed.error ? `, ${live.feed.error}` : ''})\n`);
    }
    console.log(`${from.label} -> ${to.label}, ${radiusM} m, ${result.boardingStops} boarding stops${result.expired ? ', TIMETABLE EXPIRED' : ''}\n`);
    const cards = buildCards({ ds, result, live, feedOk, sort: 'leave', now });
    if (!cards.length) console.log('no direct line');
    for (const c of cards) {
      const walk = walkMinutes(c.board.distM);
      console.log(`${c.route.short.padEnd(6)} towards ${c.option.headsign}`);
      console.log(`  board  ${c.board.letter}: ${c.board.stop.name}${c.board.platform ? ` (${c.board.platform})` : ' (no number in the data)'}, ${walk ? `${walk} min walk, ${formatDistance(c.board.distM)}` : 'start here'}${c.also.length ? `; also stops at ${c.also.map((a) => `${a.letter} ${formatDistance(a.distM)}`).join(', ')}` : ''}`);
      console.log(`  get off ${c.alight.name}, ${formatDistance(c.option.alightM)} from the destination (straight line), ride ${Math.round(c.option.rideSec / 60)} min`);
      console.log(`  times  ${c.deps.map((d) => `${formatClock(d.actual)}${d.dep.dayOffset ? ' (tomorrow)' : ''} [${trustText(d.trust)}]`).join('  ')}\n`);
    }
    return;
  }

  console.log('commands: inspect <line> | stops <name> | query --from <lat,lon|stop> --to <lat,lon|stop> [-r 200|400|800] [--at ISO] [--live]');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
