import type { Place, Theme } from '@/types/ui/components';

const read = <T>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(`nearstop.${key}`);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(`nearstop.${key}`, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked (private mode). Nothing depends on it.
  }
};

const isPlace = (p: unknown): p is Place => !!p && typeof (p as Place).label === 'string' && Number.isFinite((p as Place).lat) && Number.isFinite((p as Place).lon);

export const loadRecents = (): Place[] => read<unknown[]>('recents', []).filter(isPlace).slice(0, 8);
export function saveRecent(p: Place): Place[] {
  const next = [p, ...loadRecents().filter((r) => r.label !== p.label)].slice(0, 8);
  write('recents', next);
  return next;
}
export const loadHome = (): Place | null => {
  const h = read<unknown>('home', null);
  return isPlace(h) ? h : null;
};
export const saveHome = (p: Place | null) => write('home', p);
export const loadTheme = (): Theme => {
  const t = read<string>('theme', 'auto');
  return t === 'dark' || t === 'light' ? t : 'auto';
};
export const saveTheme = (t: Theme) => write('theme', t);
