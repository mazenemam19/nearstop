import { describe, expect, it } from 'vitest';
import type { LiveResponse, LiveTrip } from '@/types/api/live';
import { buildCards, liveRequestFor, nearbyStops, travelBearing } from '@/utils/cards';
import { findOptions } from '@/utils/engine';
import { day, dest, ds, load, origin } from '@/utils/test-network';

const now = day + 11 * 3600 + 50 * 60;
const run = () => findOptions(ds, load, { origin, dest, radiusM: 200, now });
const trip = (t: Partial<LiveTrip>): LiveTrip => ({ cancelled: false, ts: null, delay: null, stops: [], ...t });
const liveWith = (trips: Record<string, LiveTrip>): LiveResponse => ({ feed: { ok: true, ageSec: 5, tsKnown: true }, serverTime: now, trips, alerts: [{ id: 'a', header: 'Störung', text: '', effect: 'DETOUR', routes: ['r30'] }], attribution: '' });

describe('buildCards', () => {
  it('labels stops nearest first and shows timetable-only without live data', async () => {
    const [card] = buildCards({ ds, result: await run(), live: null, feedOk: false, sort: 'leave', now });
    expect(card!.board).toMatchObject({ letter: 'A', platform: 'Steig 2' });
    expect(card!.also.map((s) => s.letter)).toEqual(['B']);
    expect(card!.deps.every((d) => d.trust.kind === 'timetable')).toBe(true);
    expect(card!.deps.length).toBe(3);
    expect(card!.alertCount).toBe(0);
  });

  it('applies live delay, keeps a cancelled departure visible and still shows one that runs', async () => {
    const live = liveWith({
      't1|20261126': trip({ stops: [['s0', null, 180, 0, null, null]] }),
      't2|20261126': trip({ cancelled: true }),
    });
    const [card] = buildCards({ ds, result: await run(), live, feedOk: true, sort: 'leave', now });
    const [first, second] = card!.deps;
    expect(first!.trust).toEqual({ kind: 'live', delaySec: 180 });
    expect(first!.actual).toBe(first!.dep.schedDep + 180);
    expect(second!.trust.kind).toBe('cancelled');
    expect(card!.deps.some((d) => d.trust.kind !== 'cancelled')).toBe(true);
    expect(card!.alertCount).toBe(1);
  });

  it('ignores live data completely when the feed is not trusted', async () => {
    const live = liveWith({ 't1|20261126': trip({ cancelled: true }) });
    const [card] = buildCards({ ds, result: await run(), live, feedOk: false, sort: 'leave', now });
    expect(card!.deps[0]!.trust).toEqual({ kind: 'timetable' });
  });

  it('drops a departure the walk can no longer reach', async () => {
    const late = now + 12 * 60; // 12:02 left already
    const [card] = buildCards({ ds, result: await run(), live: null, feedOk: false, sort: 'leave', now: late });
    expect(card!.deps[0]!.dep.tripId).toBe('t2');
  });
});

describe('stop helpers', () => {
  it('lists stop points nearby with their lines', () => {
    const near = nearbyStops(ds, { lat: 49.6003, lon: 11.0003 }, 300);
    expect(near.map((n) => n.stop.id)).toEqual(['s0', 's1']);
    expect(near[0]!.lines.map((l) => ds.routes[l.route.idx]!.short).sort()).toEqual(['30', 'S1', 'X']);
    expect(near[1]!.lines.map((l) => l.route.short)).toEqual(['30']);
  });
  it('gives the direction buses travel at a stop', () => {
    const b = travelBearing(ds, 0, 2)!;
    expect(b).toBeGreaterThan(30);
    expect(b).toBeLessThan(80);
  });
  it('asks the live endpoint only about what is on screen', async () => {
    const r = await run();
    const req = liveRequestFor(ds, r.options.map((o) => ({ pattern: o.pattern, deps: o.departures })));
    expect(req.routes).toEqual(['r30']);
    expect(req.trips.length).toBe(4);
  });
});
