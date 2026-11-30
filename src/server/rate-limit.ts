const hits = new Map<string, { start: number; n: number }>();

// ponytail: counters live in one server instance, so this slows a single abusive client but is not a global limit.
// For a hard limit put the route behind Vercel's firewall rate limiting.
export function allow(key: string, limit = 60, windowMs = 60_000, now = Date.now()): boolean {
  const h = hits.get(key);
  if (!h || now - h.start >= windowMs) {
    hits.set(key, { start: now, n: 1 });
    if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start >= windowMs) hits.delete(k);
    return true;
  }
  h.n++;
  return h.n <= limit;
}

export const clientKey = (req: Request): string => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
