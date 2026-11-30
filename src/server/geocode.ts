/**
 * Address search through Nominatim. Read https://operations.osmfoundation.org/policies/nominatim/ before enabling:
 * at most 1 request per second for the whole app, no search-as-you-type, cache results, identify the app, and be able
 * to switch servers without a code change (GEOCODER_URL). It stays off until GEOCODER_USER_AGENT is set.
 */
export interface GeoHit {
  name: string;
  lat: number;
  lon: number;
  kind: string;
}
export type GeocodeResult = { hits: GeoHit[] } | { error: 'disabled' | 'bad_query' | 'rate_limited' | 'upstream' };

const TTL_MS = 24 * 3600_000;
const MAX_CACHE = 500;
const cache = new Map<string, { at: number; hits: GeoHit[] }>();
const slot = { next: 0 };

export const geocoderEnabled = () => !!process.env.GEOCODER_USER_AGENT;
export const resetGeocodeCache = () => {
  cache.clear();
  slot.next = 0;
};

export async function geocode(raw: string, now = Date.now()): Promise<GeocodeResult> {
  const ua = process.env.GEOCODER_USER_AGENT;
  if (!ua) return { error: 'disabled' };
  const q = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (q.length < 3 || q.length > 120) return { error: 'bad_query' };
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return { hits: hit.hits };

  // One upstream request per 1.1 s on this instance; anything that would wait longer is turned away.
  const wait = Math.max(0, slot.next - now);
  if (wait > 2500) return { error: 'rate_limited' };
  slot.next = Math.max(now, slot.next) + 1100;
  if (wait) await new Promise((r) => setTimeout(r, wait));

  const base = (process.env.GEOCODER_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    limit: '5',
    countrycodes: 'de',
    viewbox: process.env.GEOCODER_VIEWBOX || '10.85,49.75,11.30,49.30',
    bounded: '1',
    'accept-language': 'de,en',
  });
  try {
    const res = await fetch(`${base}/search?${params}`, { headers: { 'user-agent': ua }, signal: AbortSignal.timeout(6000), cache: 'no-store' });
    if (!res.ok) return { error: 'upstream' };
    const rows = (await res.json()) as { display_name?: string; lat?: string; lon?: string; type?: string }[];
    const hits = rows
      .map((r) => ({ name: (r.display_name ?? '').split(',').slice(0, 3).join(',').trim(), lat: Number(r.lat), lon: Number(r.lon), kind: r.type ?? '' }))
      .filter((h) => h.name && Number.isFinite(h.lat) && Number.isFinite(h.lon));
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: now, hits });
    return { hits };
  } catch {
    return { error: 'upstream' };
  }
}
