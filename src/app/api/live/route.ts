import { NextResponse } from 'next/server';
import { buildLiveResponse, getSnapshot, validateLiveRequest } from '@/server/live';
import { allow, clientKey } from '@/server/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

const NO_STORE = { 'Cache-Control': 'no-store' };

// Public on purpose: there are no accounts and nothing private behind it. It only relays trip status for trip ids the client names.
export async function POST(req: Request) {
  if (!allow(clientKey(req))) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: NO_STORE });
  const raw = await req.text();
  if (raw.length > 64_000) return NextResponse.json({ error: 'too_large' }, { status: 413, headers: NO_STORE });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'bad_json' }, { status: 400, headers: NO_STORE });
  }
  const parsed = validateLiveRequest(body);
  if (!parsed) return NextResponse.json({ error: 'bad_request' }, { status: 400, headers: NO_STORE });
  const { snap, error } = await getSnapshot();
  return NextResponse.json(buildLiveResponse(snap, error, parsed, Date.now()), { headers: NO_STORE });
}
