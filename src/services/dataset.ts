import { DATA_BASE } from '@/constants/app';
import type { Dataset, Meta, PatternRow, PatternTimes, RawDataset, RouteRow, ShapesChunk, StopPatternsFile, StopsFile, TripsChunk } from '@/types/models/timetable';
import { createDataset } from '@/utils/dataset';
import type { TimesLoader } from '@/utils/engine';

export interface DatasetHandle {
  ds: Dataset;
  loadTimes: TimesLoader;
  loadShape: (pattern: number) => Promise<string | null>;
}

/** The timetable was rebuilt while the app was open: files from two builds must never be mixed. */
export class DataVersionError extends Error {
  constructor() {
    super('The timetable was updated. Reload to continue.');
  }
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function loadDataset(base = DATA_BASE): Promise<DatasetHandle> {
  const meta = await getJson<Meta>(`${base}/meta.json`, { cache: 'no-cache' });
  const [stops, routes, patterns, stopPatterns] = await Promise.all([
    getJson<StopsFile>(`${base}/stops.json`),
    getJson<RouteRow[]>(`${base}/routes.json`),
    getJson<PatternRow[]>(`${base}/patterns.json`),
    getJson<StopPatternsFile>(`${base}/stop-patterns.json`),
  ]);
  const raw: RawDataset = { meta, stops, routes, patterns, stopPatterns };
  const trips = new Map<number, Promise<TripsChunk>>();
  const shapes = new Map<number, Promise<ShapesChunk>>();
  const chunkOf = (p: number) => Math.floor(p / meta.chunkSize);
  // A failed fetch is forgotten, so the next try goes to the network again.
  const cached = <T>(map: Map<number, Promise<T>>, key: number, make: () => Promise<T>): Promise<T> => {
    let p = map.get(key);
    if (!p) {
      p = make().catch((e) => {
        map.delete(key);
        throw e;
      });
      map.set(key, p);
    }
    return p;
  };
  return {
    ds: createDataset(raw),
    loadTimes: async (p) => {
      const c = chunkOf(p);
      const chunk = await cached(trips, c, () => getJson<TripsChunk>(`${base}/trips/${c}.json`));
      if (chunk.build !== meta.buildId) throw new DataVersionError();
      const t: PatternTimes | undefined = chunk.patterns[p];
      if (!t) throw new Error(`Pattern ${p} is missing`);
      return t;
    },
    loadShape: async (p) => {
      const c = chunkOf(p);
      const chunk = await cached(shapes, c, () => getJson<ShapesChunk>(`${base}/shapes/${c}.json`));
      if (chunk.build !== meta.buildId) throw new DataVersionError();
      return chunk.shapes[p] ?? null;
    },
  };
}
