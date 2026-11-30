import type { LatLon } from '@/types/shared/primitives';
import { distanceM } from '@/utils/geo';

export type Spread<T> = T & { /** Where to draw it. */ at: LatLon; /** True if moved off its real position to keep pins apart. */ moved: boolean };

const M_PER_DEG = 111_320;

/**
 * Stops that sit closer than `minM` (or on the exact same coordinates) are drawn on a small ring around their
 * centre, so every stop point keeps its own pin. Moved pins are flagged so the UI can say "position approximate".
 */
export function spreadStops<T extends LatLon>(items: T[], minM = 16): Spread<T>[] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i] as number)));
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++)
      if (distanceM(items[i]!.lat, items[i]!.lon, items[j]!.lat, items[j]!.lon) < minM) parent[find(j)] = find(i);

  const groups = new Map<number, number[]>();
  items.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));

  const out: Spread<T>[] = items.map((it) => ({ ...it, at: { lat: it.lat, lon: it.lon }, moved: false }));
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    const lat = ids.reduce((s, i) => s + items[i]!.lat, 0) / ids.length;
    const lon = ids.reduce((s, i) => s + items[i]!.lon, 0) / ids.length;
    const r = minM * (ids.length === 2 ? 0.7 : 1);
    ids.forEach((i, k) => {
      const a = (2 * Math.PI * k) / ids.length + Math.PI / 2;
      out[i] = {
        ...items[i]!,
        at: { lat: lat + (r * Math.sin(a)) / M_PER_DEG, lon: lon + (r * Math.cos(a)) / (M_PER_DEG * Math.cos((lat * Math.PI) / 180)) },
        moved: true,
      };
    });
  }
  return out;
}
