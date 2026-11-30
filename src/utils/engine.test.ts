import { describe, expect, it } from 'vitest';
import { findOptions, rankOptions, stopDepartures } from '@/utils/engine';
import { day, dest, ds, load, origin } from '@/utils/test-network';
import { serviceDayBase } from '@/utils/time';

describe('findOptions', () => {
  it('boards at the nearest stop of the line, reports the other stop, and skips no-alight and far lines', async () => {
    const r = await findOptions(ds, load, { origin, dest, radiusM: 200, now: day + 11 * 3600 + 50 * 60 });
    expect(r.options.map((o) => o.key)).toEqual(['0|Nord']);
    const o = r.options[0]!;
    expect(o.board).toBe(0);
    expect(o.alight).toBe(2);
    expect(o.alightM).toBeLessThan(30);
    expect(o.also.map((a) => a.stop)).toEqual([1]);
    expect(o.departures[0]!.schedDep).toBe(day + 12 * 3600 + 120);
    expect(o.rideSec).toBe(460);
  });

  it('widening the radius adds the line whose stop is further from the destination', async () => {
    const r = await findOptions(ds, load, { origin, dest, radiusM: 400, now: day + 11 * 3600 + 50 * 60 });
    expect(r.options.map((o) => o.key).sort()).toEqual(['0|Nord', '1|Sued']);
    expect(rankOptions(r.options, 'walk', r.now)[0]!.key).toBe('0|Nord');
  });

  it('labels tomorrow when there is no service left today, and keeps yesterday after-midnight trips', async () => {
    const late = await findOptions(ds, load, { origin, dest, radiusM: 200, now: day + 23 * 3600 + 55 * 60 });
    expect(late.options[0]!.departures[0]).toMatchObject({ tripId: 't3', dayOffset: 1 });
    const after = await findOptions(ds, load, { origin, dest, radiusM: 200, now: serviceDayBase('20261127') + 30 * 60 });
    expect(after.options[0]!.departures[0]).toMatchObject({ tripId: 't3', date: '20261126' });
  });

  it('flags an expired timetable', async () => {
    const r = await findOptions(ds, load, { origin, dest, radiusM: 200, now: serviceDayBase('20261201') + 3600 });
    expect(r.expired).toBe(true);
    expect(r.options).toEqual([]);
  });
});

describe('stopDepartures', () => {
  it('lists every line at a stop and marks the ones that reach the destination', async () => {
    const { lines } = await stopDepartures(ds, load, 0, day + 11 * 3600 + 50 * 60, { dest, radiusM: 400, walkM: 40 });
    const byKey = Object.fromEntries(lines.map((l) => [l.key, l]));
    expect(byKey['0|Nord']!.toDest?.stop).toBe(2);
    expect(byKey['1|Sued']!.toDest?.stop).toBe(4);
    expect(byKey['2|Nord']!.toDest).toBeNull();
    expect(lines[lines.length - 1]!.key).toBe('2|Nord');
  });
});
