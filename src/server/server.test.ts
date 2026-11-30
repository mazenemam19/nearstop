import { afterEach, describe, expect, it, vi } from 'vitest';
import { geocode, resetGeocodeCache } from '@/server/geocode';
import { buildLiveResponse, getSnapshot, parseFeed, resetLiveCache, validateLiveRequest } from '@/server/live';
import { allow } from '@/server/rate-limit';
import { rt } from '@/utils/gtfs-rt';

const NOW = 1_800_000_000_000;
const feed = (tsSec: number, extra: { id: string }[] = []) =>
  rt.FeedMessage.encode(
    rt.FeedMessage.create({
      header: { gtfsRealtimeVersion: '2.0', timestamp: tsSec },
      entity: [
        { id: '1', tripUpdate: { trip: { tripId: 'A', startDate: '20261126', routeId: 'R1' }, timestamp: tsSec - 5, stopTimeUpdate: [{ stopId: 's1', departure: { delay: 180 } }, { stopId: 's2', arrival: { time: tsSec + 600 } }] } },
        { id: '2', tripUpdate: { trip: { tripId: 'B', scheduleRelationship: 3 } } },
        { id: '3', tripUpdate: { trip: { tripId: 'C' }, stopTimeUpdate: [{ stopId: 's2', scheduleRelationship: 1 }] } },
        { id: '4', alert: { informedEntity: [{ routeId: 'R1' }], headerText: { translation: [{ text: 'Störung', language: 'de' }, { text: 'Disruption', language: 'en' }] }, effect: 2 } },
        { id: '5', alert: { informedEntity: [{ routeId: 'R9' }], headerText: { translation: [{ text: 'Elsewhere' }] } } },
        ...extra,
      ],
    }),
  ).finish();
const req = (trips: [string, string][], routes: string[] = []) => ({ trips: trips.map(([id, date]) => ({ id, date })), routes });

afterEach(() => {
  vi.restoreAllMocks();
  resetLiveCache();
  resetGeocodeCache();
  delete process.env.GEOCODER_USER_AGENT;
});

describe('live feed', () => {
  it('returns delay, cancellation, skipped stops and filtered alerts for the requested trips only', () => {
    const snap = parseFeed(feed(NOW / 1000 - 8), NOW);
    const r = buildLiveResponse(snap, null, req([['A', '20261126'], ['B', '20261126'], ['C', '20261126'], ['Z', '20261126']], ['R1']), NOW);
    expect(r.feed).toMatchObject({ ok: true, ageSec: 8, tsKnown: true });
    expect(Object.keys(r.trips).sort()).toEqual(['A|20261126', 'B|20261126', 'C|20261126']);
    expect(r.trips['A|20261126']!.stops[0]).toEqual(['s1', null, 180, 0, null, null]);
    // arrival has only an absolute time: the delay must stay unknown, not become 0 ("on time")
    expect(r.trips['A|20261126']!.stops[1]).toEqual(['s2', null, null, 0, NOW / 1000 - 8 + 600, null]);
    expect(r.trips['A|20261126']!.delay).toBeNull();
    expect(r.trips['B|20261126']!.cancelled).toBe(true);
    expect(r.trips['C|20261126']!.stops[0]![3]).toBe(1);
    expect(r.alerts.map((a) => [a.header, a.effect])).toEqual([['Störung', 'REDUCED_SERVICE']]);
  });

  it('ignores an update for another service day', () => {
    const snap = parseFeed(feed(NOW / 1000 - 8), NOW);
    expect(buildLiveResponse(snap, null, req([['A', '20261127']]), NOW).trips).toEqual({});
  });

  it('never sends data older than 2 minutes', () => {
    const snap = parseFeed(feed(NOW / 1000 - 200), NOW);
    const r = buildLiveResponse(snap, null, req([['B', '20261126']], ['R1']), NOW);
    expect(r.feed).toMatchObject({ ok: false, ageSec: 200 });
    expect(r.trips).toEqual({});
    expect(r.alerts).toEqual([]);
  });

  it('says so when the feed has no timestamp, and when there is no data at all', () => {
    expect(buildLiveResponse(parseFeed(feed(0), NOW - 30_000), null, req([]), NOW).feed).toMatchObject({ ok: true, tsKnown: false, ageSec: 30 });
    expect(buildLiveResponse(null, 'upstream answered HTTP 500', req([]), NOW).feed).toMatchObject({ ok: false, ageSec: null });
  });

  it('validates request bodies', () => {
    expect(validateLiveRequest({ trips: [{ id: 'a', date: '20261126' }], routes: ['r'] })).not.toBeNull();
    expect(validateLiveRequest({ trips: [{ id: 'a', date: '2026-11-26' }], routes: [] })).toBeNull();
    expect(validateLiveRequest({ trips: Array.from({ length: 201 }, () => ({ id: 'a', date: '20261126' })), routes: [] })).toBeNull();
    expect(validateLiveRequest({ trips: [{ id: 5, date: '20261126' }], routes: [] })).toBeNull();
    expect(validateLiveRequest(null)).toBeNull();
  });

  it('shares one download, then sends If-None-Match and keeps the data on a 304', async () => {
    const body = feed(NOW / 1000);
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(body as unknown as BodyInit, { status: 200, headers: { etag: '"v1"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    await Promise.all([getSnapshot(NOW), getSnapshot(NOW + 1000)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const second = await getSnapshot(NOW + 20_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[1]![1]!.headers as Record<string, string>)['if-none-match']).toBe('"v1"');
    expect(second.snap!.trips.size).toBe(3);
    expect(second.snap!.fetchedAt).toBe(NOW);
  });

  it('reports an upstream failure but keeps serving the last snapshot', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(feed(NOW / 1000) as unknown as BodyInit, { status: 200 })).mockResolvedValueOnce(new Response('no', { status: 503 }));
    await getSnapshot(NOW);
    const r = await getSnapshot(NOW + 30_000);
    expect(r.error).toMatch(/503/);
    expect(r.snap).not.toBeNull();
  });
});

describe('rate limit', () => {
  it('allows a burst up to the limit, then refuses until the window ends', () => {
    expect([1, 2, 3, 4].map(() => allow('k', 3, 1000, 0))).toEqual([true, true, true, false]);
    expect(allow('k', 3, 1000, 1500)).toBe(true);
  });
});

describe('geocode', () => {
  it('stays off until the operator sets a user agent', async () => {
    expect(await geocode('Hauptstraße 1')).toEqual({ error: 'disabled' });
  });
  it('validates, queries a bounded box once, and caches', async () => {
    process.env.GEOCODER_USER_AGENT = 'NearStop-test (test@example.com)';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([{ display_name: 'Hauptstraße 1, Erlangen, Bayern, Deutschland', lat: '49.59', lon: '11.0', type: 'house' }]), { status: 200 }));
    expect(await geocode('ab')).toEqual({ error: 'bad_query' });
    const a = await geocode('Hauptstraße 1', NOW);
    const b = await geocode('hauptstraße  1', NOW + 5000);
    expect(a).toEqual(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(fetchMock.mock.calls[0]![0] as string);
    expect(url.searchParams.get('bounded')).toBe('1');
    expect((fetchMock.mock.calls[0]![1]!.headers as Record<string, string>)['user-agent']).toContain('NearStop-test');
    expect('hits' in a && a.hits[0]!.name).toBe('Hauptstraße 1, Erlangen, Bayern');
  });
});
