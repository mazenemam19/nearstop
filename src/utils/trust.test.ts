import { describe, expect, it } from 'vitest';
import type { LiveResponse, LiveStopUpdate, LiveTrip } from '@/types/api/live';
import { deriveFeedState, delayLabel, feedProblem, statusText, trustAt, trustText, type TripGeometry } from '@/utils/trust';

const geo: TripGeometry = { idsAt: (p) => [`s${p}`, `st${p}`], schedDepAt: (p) => 1000 + p * 600, schedArrAt: (p) => 1000 + p * 600 - 30 };
const live = (stops: LiveStopUpdate[], extra: Partial<LiveTrip> = {}): LiveTrip => ({ cancelled: false, ts: null, delay: null, stops, ...extra });

describe('trustAt', () => {
  it('uses the departure delay at the stop', () => {
    expect(trustAt(true, live([['s1', null, 180, 0, null, null]]), geo, 1)).toEqual({ kind: 'live', delaySec: 180 });
  });
  it('carries a delay forward from an earlier stop, as GTFS-RT defines', () => {
    expect(trustAt(true, live([['s0', 60, 120, 0, null, null]]), geo, 3)).toEqual({ kind: 'live', delaySec: 120 });
  });
  it('does not guess from a later stop, and never turns missing data into on time', () => {
    expect(trustAt(true, live([['s5', null, 300, 0, null, null]]), geo, 1)).toEqual({ kind: 'timetable' });
    expect(trustAt(true, undefined, geo, 1)).toEqual({ kind: 'timetable' });
    expect(trustAt(true, live([]), geo, 1)).toEqual({ kind: 'timetable' });
  });
  it('falls back to the trip-level delay, and to absolute times minus the schedule', () => {
    expect(trustAt(true, live([], { delay: 240 }), geo, 1)).toEqual({ kind: 'live', delaySec: 240 });
    expect(trustAt(true, live([['s1', null, null, 0, null, 1000 + 600 + 90]]), geo, 1)).toEqual({ kind: 'live', delaySec: 90 });
  });
  it('knows cancelled trips and skipped stops', () => {
    expect(trustAt(true, live([], { cancelled: true }), geo, 1)).toEqual({ kind: 'cancelled' });
    expect(trustAt(true, live([['s1', null, null, 1, null, null]]), geo, 1)).toEqual({ kind: 'skipped' });
  });
  it('matches the station id as well as the platform id', () => {
    expect(trustAt(true, live([['st2', null, 60, 0, null, null]]), geo, 2)).toEqual({ kind: 'live', delaySec: 60 });
  });
  it('is timetable-only whenever the feed is not trusted, even for cancelled trips', () => {
    expect(trustAt(false, live([], { cancelled: true }), geo, 1)).toEqual({ kind: 'timetable' });
  });
});

describe('labels', () => {
  it('words delays and statuses', () => {
    expect(delayLabel(30)).toBe('on time');
    expect(delayLabel(185)).toBe('+3 min');
    expect(delayLabel(-120)).toBe('2 min early');
    expect(trustText({ kind: 'live', delaySec: 180 })).toBe('Live, +3 min');
    expect(trustText({ kind: 'cancelled' })).toBe('Cancelled (Ausfall)');
    expect(trustText({ kind: 'timetable' })).toBe('Timetable only');
  });
});

describe('feed state', () => {
  const resp = (ok: boolean, ageSec: number | null): LiveResponse => ({ feed: { ok, ageSec, tsKnown: true }, serverTime: 0, trips: {}, alerts: [], attribution: '' });
  const base = { receivedAtMs: 0, nowMs: 0, online: true, failed: false };
  it('is ok while fresh and ages with the clock on the phone', () => {
    expect(deriveFeedState({ ...base, response: resp(true, 8) }).status).toBe('ok');
    expect(statusText(deriveFeedState({ ...base, response: resp(true, 8) }))).toBe('Live feed OK, 8 s ago');
    const later = deriveFeedState({ ...base, response: resp(true, 100), nowMs: 30_000 });
    expect(later).toMatchObject({ status: 'stale', ageSec: 130 });
    expect(feedProblem(later)).toMatch(/not live/);
  });
  it('covers loading, failure and offline', () => {
    expect(deriveFeedState({ ...base, response: null }).status).toBe('loading');
    expect(deriveFeedState({ ...base, response: null, failed: true }).status).toBe('down');
    expect(deriveFeedState({ ...base, response: resp(false, 400) }).status).toBe('down');
    expect(deriveFeedState({ ...base, response: resp(true, 5), online: false }).status).toBe('offline');
    expect(statusText(deriveFeedState({ ...base, response: null, failed: true }))).toBe('Live data unavailable, timetable only');
  });
});
