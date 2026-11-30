import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findOptions } from '../../src/utils/engine';
import { addDays, berlinParts, diffDays, weekdayOf } from '../../src/utils/time';
import { decodePolyline } from '../../src/utils/polyline';
import { distanceM } from '../../src/utils/geo';
import { fixtureZip } from './fixture';
import { loadFromDir } from './fs-dataset';
import { buildTimetable, type BuiltData } from './gtfs-build';
import { writeData } from './write-data';

const BBOX: [number, number, number, number] = [10.9, 49.35, 11.25, 49.7];
const now = Math.floor(Date.now() / 1000);
const today = berlinParts(now).ymd;
let dir: string;
let zip: string;
let data: BuiltData;

const opts = () => ({ sources: [{ name: 'fixture', url: 'local', path: zip, attribution: 'test' }], bbox: BBOX, days: 15, nowSec: now, chunkSize: 2 });

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'nearstop-'));
  zip = join(dir, 'fixture.zip');
  await writeFile(zip, fixtureZip(today));
  data = await buildTimetable({ ...opts(), synthetic: true, overrides: [{ id: 'TF_2', note: 'north side, towards Bruck', platform: 'B' }, { id: 'NOPE', note: 'x' }] });
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const routeIdx = (short: string) => data.routes.findIndex((r) => r[1] === short);
const names = (p: number) => data.patterns[p]![2].map((s) => data.stops.stops[s]![1]);

describe('buildTimetable', () => {
  it('keeps stop order and crops stops outside the box', () => {
    const p = data.patterns.findIndex((x) => x[0] === routeIdx('S1') && x[1] === 'Demo Nürnberg');
    expect(names(p)).toEqual(['Demo Buckenhof Bf', 'Demo Erlangen Hbf', 'Demo Fürth Hbf', 'Demo Nürnberg Hbf']);
  });

  it('groups stop points into stations without merging them, and keeps numbers only where the data has them', () => {
    const buck = data.stops.stops.filter((s) => s[1] === 'Demo Buckenhof');
    expect(buck.length).toBe(2);
    expect(new Set(buck.map((s) => s[5])).size).toBe(1);
    expect(buck.every((s) => s[4] === '')).toBe(true);
    expect(data.stops.stops.find((s) => s[0] === 'ERL_HBF')![4]).toBe('2');
    expect(data.stops.stops.find((s) => s[0] === 'ES_1')![1]).toBe('Demo Erlangen, Süd');
  });

  it('reports stop points that share a spot, and applies overrides', () => {
    expect(data.report.stopQuality.identicalCoords).toBeGreaterThanOrEqual(1);
    const tf2 = data.stops.stops.find((s) => s[0] === 'TF_2')!;
    expect([tf2[4], tf2[6]]).toEqual(['B', 'north side, towards Bruck']);
    expect(data.report.warnings.some((w) => w.includes('NOPE'))).toBe(true);
  });

  it('marks no-alighting stops and merges duplicate patterns with one timing profile', () => {
    const x5 = data.patterns.find((p) => p[0] === routeIdx('X5'))!;
    expect(x5[3]).toBe('02');
    const south = data.patterns.findIndex((p) => p[0] === routeIdx('30') && p[1] === 'Demo Süd');
    const chunk = data.tripChunks[Math.floor(south / 2)]!.patterns[south]!;
    expect(chunk.profiles.length).toBe(1);
    expect(chunk.trips.length).toBeGreaterThan(100);
  });

  it('folds calendar, exceptions and calendar_dates-only services into window masks', () => {
    const all = data.tripChunks.flatMap((c) => Object.values(c.patterns).flatMap((p) => p.trips));
    const wd = all.find((t) => t[0].startsWith('R_30_0_WD_'))!;
    let expected = 0;
    for (let i = 0; i < data.meta.window.days; i++) {
      const d = addDays(data.meta.window.start, i);
      const wk = weekdayOf(d);
      if (wk >= 1 && wk <= 5 && d !== addDays(today, 2)) expected |= 1 << i;
    }
    expect(wd[1]).toBe(expected);
    const hol = all.find((t) => t[0].startsWith('R_30_0_HOL_'))!;
    expect(hol[1]).toBe(1 << diffDays(data.meta.window.start, addDays(today, 3)));
    expect(all.some((t) => t[2] >= 86400)).toBe(true);
  });

  it('crops and encodes shapes', () => {
    const p = data.patterns.findIndex((x) => x[0] === routeIdx('S1') && x[1] === 'Demo Nürnberg');
    const line = decodePolyline(data.shapeChunks[Math.floor(p / 2)]!.shapes[p]!);
    expect(distanceM(line[0]![0], line[0]![1], 49.6255, 11.0285)).toBeLessThan(30);
    expect(line.length).toBeGreaterThanOrEqual(3);
  });

  it('sets the validity window from the feed', () => {
    expect(data.meta.window.start).toBe(addDays(today, -1));
    expect(data.meta.validUntil).toBe(addDays(data.meta.window.start, 14));
    expect(data.meta.synthetic).toBe(true);
  });

  it('refuses an expired feed', async () => {
    await writeFile(join(dir, 'old.zip'), fixtureZip(today, { feedEnd: addDays(today, -1) }));
    await expect(buildTimetable({ ...opts(), sources: [{ name: 'old', url: 'local', path: join(dir, 'old.zip'), attribution: '' }] })).rejects.toThrow(/expired/);
  });
});

describe('end to end: build, write, load, find options', () => {
  it('finds the bus near the destination, skips the no-alight express, and adds the S-Bahn at 800 m', async () => {
    const out = join(dir, 'data');
    const size = await writeData(out, data, 50);
    expect(size.bytes).toBeLessThan(5 * 1024 * 1024);
    const { ds, loadTimes } = await loadFromDir(out);
    const origin = { kind: 'point' as const, lat: 49.6247, lon: 11.0297 };
    const dest = { lat: 49.5975, lon: 11.01 };
    const near = await findOptions(ds, loadTimes, { origin, dest, radiusM: 200, now });
    const keys = near.options.map((o) => `${ds.routes[o.route]!.short} ${o.headsign}`);
    expect(keys).toEqual(['30 Demo Süd']);
    expect(ds.stops[near.options[0]!.alight]!.name).toBe('Demo Stettiner Strasse');
    expect(near.options[0]!.departures.length).toBeGreaterThan(0);
    const wide = await findOptions(ds, loadTimes, { origin, dest, radiusM: 800, now });
    expect(wide.options.map((o) => ds.routes[o.route]!.short).sort()).toEqual(['30', 'S1']);
  });
});
