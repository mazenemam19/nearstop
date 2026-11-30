import type { transit_realtime as Rt } from 'gtfs-realtime-bindings';
import { LIVE_ATTRIBUTION, MAX_FEED_AGE_SEC } from '@/constants/app';
import type { LiveAlert, LiveFeedInfo, LiveRequest, LiveResponse, LiveStopUpdate, LiveTrip } from '@/types/api/live';
import { rt } from '@/utils/gtfs-rt';

const DEFAULT_FEED = 'https://realtime.gtfs.de/realtime-free.pb';
const MAX_BYTES = 80 * 1024 * 1024;
const MAX_TRIPS = 200;
const MAX_ROUTES = 60;

const cfg = () => ({
  url: process.env.GTFS_RT_URL || DEFAULT_FEED,
  ttlMs: Number(process.env.LIVE_CACHE_TTL_S ?? 10) * 1000,
  userAgent: process.env.LIVE_USER_AGENT || 'NearStop/0.1 (portfolio project)',
});

interface AlertRec {
  id: string;
  header: string;
  text: string;
  effect: string;
  routes: string[];
  trips: string[];
  periods: [number, number][];
}
export interface Snapshot {
  /** When the body was downloaded (a 304 does not change it). */
  fetchedAt: number;
  /** When we last asked the feed. */
  checkedAt: number;
  headerTs: number | null;
  etag: string | null;
  lastModified: string | null;
  trips: Map<string, Rt.ITripUpdate>;
  alerts: AlertRec[];
}

/** protobufjs gives int64 as Long (or bigint, or number depending on the build). */
function toNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'object' && typeof (v as { toNumber?: unknown }).toNumber === 'function') return (v as { toNumber(): number }).toNumber();
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * GTFS-RT is proto2, and protobufjs returns the default (0) for a field that is not on the wire. A missing delay must stay
 * "unknown", never become "0 s late", so presence is read from the object's own properties.
 */
const has = (o: object | null | undefined, k: string): boolean => !!o && Object.prototype.hasOwnProperty.call(o, k);
const delayOf = (e?: Rt.TripUpdate.IStopTimeEvent | null): number | null => (has(e, 'delay') ? (e!.delay as number) : null);
const timeOf = (e?: Rt.TripUpdate.IStopTimeEvent | null): number | null => (has(e, 'time') ? toNum(e!.time) : null);

const pickText = (ts?: Rt.ITranslatedString | null): string => {
  const list = ts?.translation ?? [];
  return ((list.find((t) => (t.language ?? '').toLowerCase().startsWith('de')) ?? list[0])?.text ?? '').slice(0, 600);
};

function alertRec(id: string, a: Rt.IAlert): AlertRec {
  const ents = a.informedEntity ?? [];
  return {
    id,
    header: pickText(a.headerText),
    text: pickText(a.descriptionText),
    effect: rt.Alert.Effect[Number(a.effect ?? 0)] ?? 'UNKNOWN_EFFECT',
    routes: ents.map((e) => e.routeId ?? '').filter(Boolean),
    trips: ents.map((e) => e.trip?.tripId ?? '').filter(Boolean),
    periods: (a.activePeriod ?? []).map((p) => [toNum(p.start) ?? 0, toNum(p.end) ?? 0] as [number, number]),
  };
}

// ponytail: the whole feed is decoded at once. If it grows past what a function can hold, decode entity by entity
// (protobufjs Reader) or move this to a small scheduled job that publishes a trimmed JSON.
export function parseFeed(buf: Uint8Array, fetchedAt: number, validators: { etag?: string | null; lastModified?: string | null } = {}): Snapshot {
  const msg = rt.FeedMessage.decode(buf);
  const ts = has(msg.header, 'timestamp') ? toNum(msg.header!.timestamp) : null;
  const trips = new Map<string, Rt.ITripUpdate>();
  const alerts: AlertRec[] = [];
  for (const e of msg.entity) {
    const t = e.tripUpdate;
    if (t?.trip?.tripId) trips.set(`${t.trip.tripId}|${t.trip.startDate ?? ''}`, t);
    else if (e.alert) alerts.push(alertRec(e.id, e.alert));
  }
  return { fetchedAt, checkedAt: fetchedAt, headerTs: ts && ts > 0 ? ts : null, etag: validators.etag ?? null, lastModified: validators.lastModified ?? null, trips, alerts };
}

export function compactTrip(t: Rt.ITripUpdate): LiveTrip {
  const rel = Number(t.trip?.scheduleRelationship ?? 0);
  const stops: LiveStopUpdate[] = (t.stopTimeUpdate ?? []).slice(0, 200).map((u) => [
    u.stopId ?? '',
    delayOf(u.arrival),
    delayOf(u.departure),
    Number(u.scheduleRelationship ?? 0),
    timeOf(u.arrival),
    timeOf(u.departure),
  ]);
  return { cancelled: rel === 3 || rel === 7, ts: has(t, 'timestamp') ? toNum(t.timestamp) : null, delay: has(t, 'delay') ? (t.delay as number) : null, stops };
}

export function buildLiveResponse(snap: Snapshot | null, error: string | null, req: LiveRequest, nowMs: number): LiveResponse {
  let feed: LiveFeedInfo;
  if (!snap) feed = { ok: false, ageSec: null, tsKnown: false, error: error ?? 'no data' };
  else {
    const tsKnown = snap.headerTs !== null;
    const ageSec = Math.max(0, Math.round(tsKnown ? nowMs / 1000 - snap.headerTs! : (nowMs - snap.fetchedAt) / 1000));
    feed = { ok: ageSec <= MAX_FEED_AGE_SEC, ageSec, tsKnown, ...(error ? { error } : {}) };
  }
  const trips: Record<string, LiveTrip> = {};
  let alerts: LiveAlert[] = [];
  // Data past the age limit is never sent: stale data must not be able to look live.
  if (snap && feed.ok) {
    for (const { id, date } of req.trips) {
      const hit = snap.trips.get(`${id}|${date}`) ?? snap.trips.get(`${id}|`);
      if (hit) trips[`${id}|${date}`] = compactTrip(hit);
    }
    const routes = new Set(req.routes);
    const tripIds = new Set(req.trips.map((t) => t.id));
    const now = nowMs / 1000;
    alerts = snap.alerts
      .filter((a) => a.routes.some((r) => routes.has(r)) || a.trips.some((t) => tripIds.has(t)))
      .filter((a) => !a.periods.length || a.periods.some(([s, e]) => (s === 0 || s <= now) && (e === 0 || now <= e)))
      .slice(0, 6)
      .map(({ id, header, text, effect, routes: r }) => ({ id, header, text, effect, routes: r }));
  }
  return { feed, serverTime: Math.round(nowMs / 1000), trips, alerts, attribution: LIVE_ATTRIBUTION };
}

/** The request body is untrusted: bounded lists, plain strings, 8-digit dates. */
export function validateLiveRequest(body: unknown): LiveRequest | null {
  if (!body || typeof body !== 'object') return null;
  const { trips, routes } = body as { trips?: unknown; routes?: unknown };
  if (!Array.isArray(trips) || !Array.isArray(routes) || trips.length > MAX_TRIPS || routes.length > MAX_ROUTES) return null;
  const outTrips: LiveRequest['trips'] = [];
  for (const t of trips) {
    const { id, date } = (t ?? {}) as { id?: unknown; date?: unknown };
    if (typeof id !== 'string' || id.length < 1 || id.length > 160 || typeof date !== 'string' || !/^\d{8}$/.test(date)) return null;
    outTrips.push({ id, date });
  }
  const outRoutes: string[] = [];
  for (const r of routes) {
    if (typeof r !== 'string' || r.length < 1 || r.length > 80) return null;
    outRoutes.push(r);
  }
  return { trips: outTrips, routes: outRoutes };
}

const state = { current: null as Snapshot | null, inflight: null as Promise<void> | null, error: null as string | null, retryAt: 0 };
export const resetLiveCache = () => Object.assign(state, { current: null, inflight: null, error: null, retryAt: 0 });

async function fetchFeed(prev: Snapshot | null, nowMs: number): Promise<Snapshot> {
  const c = cfg();
  const headers: Record<string, string> = { 'user-agent': c.userAgent, accept: 'application/x-protobuf, */*' };
  if (prev?.etag) headers['if-none-match'] = prev.etag;
  else if (prev?.lastModified) headers['if-modified-since'] = prev.lastModified;
  const res = await fetch(c.url, { headers, signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (res.status === 304 && prev) return { ...prev, checkedAt: nowMs };
  if (!res.ok) throw new Error(`upstream answered HTTP ${res.status}`);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error('feed too large');
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) throw new Error('feed too large');
  return parseFeed(buf, nowMs, { etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified') });
}

async function refresh(nowMs: number): Promise<void> {
  try {
    state.current = await fetchFeed(state.current, nowMs);
    state.error = null;
  } catch (e) {
    state.error = e instanceof Error ? e.message : String(e);
    state.retryAt = nowMs + 5000;
  }
}

/** The shared snapshot: one upstream request at a time, reused for about 10 s, with a short pause after a failure. */
export async function getSnapshot(nowMs = Date.now()): Promise<{ snap: Snapshot | null; error: string | null }> {
  const fresh = state.current !== null && nowMs - state.current.checkedAt < cfg().ttlMs;
  if (!fresh && nowMs >= state.retryAt) state.inflight ??= refresh(nowMs).finally(() => (state.inflight = null));
  if (state.inflight) await state.inflight;
  return { snap: state.current, error: state.error };
}
