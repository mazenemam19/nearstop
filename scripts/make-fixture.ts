import { mkdir, writeFile } from 'node:fs/promises';
import { berlinParts } from '../src/utils/time';
import { fixtureZip } from './lib/fixture';
import { buildTimetable } from './lib/gtfs-build';
import { writeData } from './lib/write-data';

/** Builds public/data from the SYNTHETIC demo network, so the UI can be tried without any download. */
const now = Math.floor(Date.now() / 1000);
await mkdir('.cache', { recursive: true });
await writeFile('.cache/fixture.zip', fixtureZip(berlinParts(now).ymd));
const data = await buildTimetable({
  sources: [{ name: 'SYNTHETIC demo network', url: 'local fixture', path: '.cache/fixture.zip', attribution: 'Synthetic test data. Not a real timetable.' }],
  bbox: [10.9, 49.35, 11.25, 49.7],
  days: 15,
  nowSec: now,
  chunkSize: 25,
  synthetic: true,
});
const size = await writeData('public/data', data, 50);
console.log(`wrote public/data (synthetic): ${(size.bytes / 1024).toFixed(0)} KB, ${JSON.stringify(data.meta.counts)}`);
