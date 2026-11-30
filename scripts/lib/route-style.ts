import type { Mode } from '../../src/types/models/timetable';

/** GTFS route_type, including the extended HVT codes that German feeds use (106 regional, 109 S-Bahn, 7xx bus, 9xx tram). */
export function modeFromRouteType(t: number): Mode {
  if (t === 109) return 'sbahn';
  if (t === 2 || (t >= 100 && t < 200)) return 'train';
  if (t === 1 || (t >= 400 && t < 405)) return 'subway';
  if (t === 0 || (t >= 900 && t < 1000)) return 'tram';
  if (t === 3 || (t >= 200 && t < 300) || (t >= 700 && t < 900)) return 'bus';
  if (t === 4 || (t >= 1000 && t < 1100)) return 'ferry';
  return 'other';
}

/** Used when the feed gives no colour. All pass 4.5:1 with white text. */
const DEFAULT_COLOR: Record<Mode, string> = {
  train: 'B3261E',
  sbahn: '0B7A3B',
  subway: '1D4ED8',
  tram: 'B45309',
  bus: '6D28D9',
  ferry: '0E7490',
  other: '475569',
};

const isHex = (s: string) => /^[0-9a-fA-F]{6}$/.test(s);

function luminance(hex: string): number {
  const c = [0, 2, 4].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/** Badge colours for a line: the feed's own if usable, else a mode default. The text colour always passes 4.5:1. */
export function routeColors(color: string, text: string, mode: Mode): [string, string] {
  const bg = (isHex(color) ? color : DEFAULT_COLOR[mode]).toUpperCase();
  const given = isHex(text) ? text.toUpperCase() : null;
  if (given && contrast(bg, given) >= 4.5) return [bg, given];
  return [bg, contrast(bg, 'FFFFFF') >= contrast(bg, '000000') ? 'FFFFFF' : '000000'];
}
