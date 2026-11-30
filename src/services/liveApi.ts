import type { LiveRequest, LiveResponse } from '@/types/api/live';

export async function fetchLive(req: LiveRequest, signal: AbortSignal): Promise<LiveResponse> {
  const res = await fetch('/api/live', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req), signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`live answered HTTP ${res.status}`);
  return (await res.json()) as LiveResponse;
}
