import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { BuiltData } from './gtfs-build';

const json = (v: unknown) => JSON.stringify(v);

export const ATTRIBUTION_TEXT = (d: BuiltData) =>
  [
    'NearStop timetable data (generated file, do not edit).',
    '',
    ...d.meta.sources.map((s) => `Source: ${s.name} (${s.url})\n  ${s.attribution}`),
    '',
    'Shapes in these files may be derived from OpenStreetMap: (c) OpenStreetMap contributors, ODbL.',
    d.meta.synthetic ? '\nTHIS IS A SYNTHETIC TEST NETWORK, NOT A REAL TIMETABLE.' : '',
  ].join('\n');

async function dirSize(dir: string): Promise<{ bytes: number; files: number }> {
  let bytes = 0;
  let files = 0;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      const r = await dirSize(join(dir, e.name));
      bytes += r.bytes;
      files += r.files;
    } else {
      bytes += (await stat(join(dir, e.name))).size;
      files++;
    }
  }
  return { bytes, files };
}

/** Writes the dataset. meta.json goes last so a half-written folder never looks complete. */
export async function writeData(outDir: string, d: BuiltData, maxMb: number): Promise<{ bytes: number; files: number }> {
  const dir = resolve(outDir);
  if (dir === '/' || dir === resolve('.') || dir === homedir()) throw new Error(`Refusing to clear ${dir}`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(join(dir, 'trips'), { recursive: true });
  await mkdir(join(dir, 'shapes'), { recursive: true });
  await writeFile(join(dir, 'stops.json'), json(d.stops));
  await writeFile(join(dir, 'routes.json'), json(d.routes));
  await writeFile(join(dir, 'patterns.json'), json(d.patterns));
  await writeFile(join(dir, 'stop-patterns.json'), json(d.stopPatterns));
  await Promise.all(d.tripChunks.map((c, i) => writeFile(join(dir, 'trips', `${i}.json`), json(c))));
  await Promise.all(d.shapeChunks.map((c, i) => writeFile(join(dir, 'shapes', `${i}.json`), json(c))));
  await writeFile(join(dir, 'ATTRIBUTION.txt'), ATTRIBUTION_TEXT(d));
  await writeFile(join(dir, 'meta.json'), json(d.meta));
  const size = await dirSize(dir);
  if (size.bytes > maxMb * 1024 * 1024) {
    throw new Error(`Data is ${(size.bytes / 1048576).toFixed(1)} MB, over the ${maxMb} MB limit. Shorten DAYS or shrink the bounding box.`);
  }
  return size;
}
