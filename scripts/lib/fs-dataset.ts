import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Dataset, Meta, PatternTimes, RawDataset, ShapesChunk, StopPatternsFile, StopsFile, TripsChunk, PatternRow, RouteRow } from '../../src/types/models/timetable';
import { createDataset } from '../../src/utils/dataset';
import type { TimesLoader } from '../../src/utils/engine';

const read = async <T>(dir: string, f: string): Promise<T> => JSON.parse(await readFile(join(dir, f), 'utf8')) as T;

/** Loads a built data folder from disk, for the CLI and the tests. The browser does the same over fetch. */
export async function loadFromDir(dir: string): Promise<{ ds: Dataset; loadTimes: TimesLoader; loadShape: (pattern: number) => Promise<string | null> }> {
  const [meta, stops, routes, patterns, stopPatterns] = await Promise.all([
    read<Meta>(dir, 'meta.json'),
    read<StopsFile>(dir, 'stops.json'),
    read<RouteRow[]>(dir, 'routes.json'),
    read<PatternRow[]>(dir, 'patterns.json'),
    read<StopPatternsFile>(dir, 'stop-patterns.json'),
  ]);
  const raw: RawDataset = { meta, stops, routes, patterns, stopPatterns };
  const ds = createDataset(raw);
  const trips = new Map<number, Promise<TripsChunk>>();
  const shapes = new Map<number, Promise<ShapesChunk>>();
  const chunk = (p: number) => Math.floor(p / meta.chunkSize);
  return {
    ds,
    loadTimes: async (p) => {
      const c = chunk(p);
      if (!trips.has(c)) trips.set(c, read<TripsChunk>(dir, `trips/${c}.json`));
      const t: PatternTimes | undefined = (await trips.get(c)!).patterns[p];
      if (!t) throw new Error(`Pattern ${p} is missing from its trips chunk`);
      return t;
    },
    loadShape: async (p) => {
      const c = chunk(p);
      if (!shapes.has(c)) shapes.set(c, read<ShapesChunk>(dir, `shapes/${c}.json`));
      return (await shapes.get(c)!).shapes[p] ?? null;
    },
  };
}
