export interface AddressHit {
  name: string;
  lat: number;
  lon: number;
}
export type AddressResult = { hits: AddressHit[] } | { error: 'disabled' | 'rate_limited' | 'failed' };

/** Address search through our own /api/geocode, on submit only. Never call this while the user types. */
export async function searchAddress(q: string): Promise<AddressResult> {
  try {
    const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
    if (res.status === 503) return { error: 'disabled' };
    if (res.status === 429) return { error: 'rate_limited' };
    if (!res.ok) return { error: 'failed' };
    return { hits: ((await res.json()) as { hits: AddressHit[] }).hits };
  } catch {
    return { error: 'failed' };
  }
}
