import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Bbox } from '../src/types/shared/primitives';
import { fetchToFile } from './lib/download';
import { buildTimetable, type BuildSource, type StopOverride } from './lib/gtfs-build';
import { ATTRIBUTION, DEFAULT_SOURCES } from './lib/sources';
import { writeData } from './lib/write-data';

/**
 * Nightly data build: download the GTFS feeds, crop to the area, write public/data.
 * Options (flags or env): --src/GTFS_SOURCES (comma separated URLs or zip paths), --bbox/BBOX, --days/DAYS,
 * --out/OUT_DIR, --max-mb/MAX_DATA_MB, --overrides, --synthetic.
 */

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const all = (name: string) => process.argv.flatMap((a, i, v) => (a === `--${name}` ? [v[i + 1]!] : []));

export async function main(): Promise<void> {
  const sources = (all('src').length ? all('src') : (process.env.GTFS_SOURCES?.split(',').map((s) => s.trim()).filter(Boolean) ?? DEFAULT_SOURCES)) as string[];
  const bbox = (arg('bbox') ?? process.env.BBOX ?? '10.90,49.35,11.25,49.70').split(',').map(Number) as Bbox;
  if (bbox.length !== 4 || bbox.some((n) => !Number.isFinite(n))) throw new Error('bbox must be lonMin,latMin,lonMax,latMax');
  const days = Number(arg('days') ?? process.env.DAYS ?? 15);
  const out = arg('out') ?? process.env.OUT_DIR ?? 'public/data';
  const maxMb = Number(arg('max-mb') ?? process.env.MAX_DATA_MB ?? 50);
  const overridesPath = arg('overrides') ?? 'data/stop-overrides.json';
  const overrides: StopOverride[] = existsSync(overridesPath) ? (JSON.parse(await readFile(overridesPath, 'utf8')).overrides ?? []) : [];

  const built: BuildSource[] = [];
  for (const s of sources) {
    const name = s.startsWith('http') ? (s.split('/').slice(-3, -1).pop() ?? 'feed') : basename(s, '.zip');
    if (s.startsWith('http')) {
      const path = join('.cache', 'gtfs', `${name}.zip`);
      const r = await fetchToFile(s, path);
      console.log(`downloaded ${name}: ${(r.bytes / 1048576).toFixed(1)} MB`);
      built.push({ name, url: s, path, attribution: ATTRIBUTION });
    } else built.push({ name, url: s, path: s, attribution: ATTRIBUTION });
  }

  const data = await buildTimetable({ sources: built, bbox, days, nowSec: Math.floor(Date.now() / 1000), chunkSize: 25, overrides, synthetic: process.argv.includes('--synthetic'), log: console.log });
  for (const w of data.report.warnings) console.warn(`warning: ${w}`);
  const size = await writeData(out, data, maxMb);

  const q = data.report.stopQuality;
  console.log(`\nwrote ${out}: ${(size.bytes / 1048576).toFixed(2)} MB in ${size.files} files`);
  console.log(`valid until ${data.meta.validUntil} | ${JSON.stringify(data.meta.counts)}`);
  console.log(`dropped trips: ${JSON.stringify(data.report.droppedTrips)}`);
  console.log(`stop quality: ${q.stops} stop points in ${q.stations} stations; ${q.withPlatform} have a platform code; ${q.stationsWithSeveralStops} stations have several stop points`);
  console.log(`  ${q.closePairs} pairs of stop points are under 15 m apart (${q.identicalCoords} on identical coordinates)`);
  for (const s of q.samples) console.log(`  e.g. ${s}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
