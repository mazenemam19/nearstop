import { NextResponse } from 'next/server';
import { geocode } from '@/server/geocode';
import { allow, clientKey } from '@/server/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUS = { disabled: 503, bad_query: 400, rate_limited: 429, upstream: 502 } as const;

// Called on submit only, never while typing (Nominatim policy).
export async function GET(req: Request) {
  if (!allow(`geo:${clientKey(req)}`, 20)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  const q = new URL(req.url).searchParams.get('q') ?? '';
  const r = await geocode(q);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: STATUS[r.error], headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json({ hits: r.hits, attribution: '© OpenStreetMap contributors' }, { headers: { 'Cache-Control': 'private, max-age=3600' } });
}
