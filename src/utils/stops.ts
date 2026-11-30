import type { Dataset, Mode } from '@/types/models/timetable';
import { flagAt } from '@/utils/engine';

/** A, B, C ... in the order given (callers pass nearest first). Past Z it falls back to numbers. */
export function stopLetters(order: number[]): Map<number, string> {
  return new Map(order.map((stop, i) => [stop, i < 26 ? String.fromCharCode(65 + i) : String(i + 1)] as const));
}

/** "Gleis 2" / "Steig B" from the data's platform code. Null when the data has none: many stops carry no number. */
export function platformLabel(code: string, mode: Mode | null): string | null {
  if (!code) return null;
  if (!/^\d{1,2}[a-zA-Z]?$|^[A-Za-z]$/.test(code)) return code;
  return `${mode === 'train' || mode === 'sbahn' ? 'Gleis' : 'Steig'} ${code}`;
}

/** The lines and directions that leave from a stop: the paper under the sign. Terminus-only visits are left out. */
export function stopLines(ds: Dataset, stop: number, limit = 8): { route: number; headsign: string }[] {
  const seen = new Set<string>();
  const out: { route: number; headsign: string }[] = [];
  const sp = ds.stopPatterns[stop] ?? [];
  for (let k = 0; k < sp.length; k += 2) {
    const p = ds.patterns[sp[k]!]!;
    const pos = sp[k + 1]!;
    if (pos >= p.stops.length - 1 || flagAt(p.flags, pos) & 1) continue;
    const key = `${p.route}|${p.headsign}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ route: p.route, headsign: p.headsign });
    }
  }
  return out.slice(0, limit);
}
