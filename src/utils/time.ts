import { TZ } from '@/constants/app';
import type { EpochSec, Ymd } from '@/types/shared/primitives';

const partsFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const pad = (n: number) => String(n).padStart(2, '0');

/** Wall-clock parts of an instant in Europe/Berlin. */
export function berlinParts(epochSec: EpochSec) {
  const p: Record<string, string> = {};
  for (const x of partsFormat.formatToParts(new Date(Math.floor(epochSec) * 1000))) p[x.type] = x.value;
  const hh = Number(p.hour);
  const mm = Number(p.minute);
  const ss = Number(p.second);
  return { ymd: `${p.year}${p.month}${p.day}`, hh, mm, ss, secs: hh * 3600 + mm * 60 + ss };
}

const utcMs = (ymd: Ymd) => Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8)));

export function addDays(ymd: Ymd, n: number): Ymd {
  const d = new Date(utcMs(ymd) + n * 86_400_000);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** Whole days from a to b. */
export function diffDays(a: Ymd, b: Ymd): number {
  return Math.round((utcMs(b) - utcMs(a)) / 86_400_000);
}

/** 0 = Sunday. */
export function weekdayOf(ymd: Ymd): number {
  return new Date(utcMs(ymd)).getUTCDay();
}

/** Seconds that Berlin is ahead of UTC at this instant. */
export function berlinOffsetSec(epochSec: EpochSec): number {
  const t = Math.floor(epochSec);
  const p = berlinParts(t);
  const asUtc = Date.UTC(Number(p.ymd.slice(0, 4)), Number(p.ymd.slice(4, 6)) - 1, Number(p.ymd.slice(6, 8)), p.hh, p.mm, p.ss) / 1000;
  return asUtc - t;
}

/** GTFS service-day origin: local noon minus 12 hours. Times after 24:00 are offsets from this instant. */
export function serviceDayBase(ymd: Ymd): EpochSec {
  const noonUtc = utcMs(ymd) / 1000 + 43_200;
  return noonUtc - berlinOffsetSec(noonUtc) - 43_200;
}

/** GTFS "H:MM:SS" (hours may exceed 23) to seconds, or null when blank or malformed. */
export function parseGtfsTime(s: string | undefined): number | null {
  if (!s) return null;
  const m = /^\s*(\d{1,3}):(\d{2}):(\d{2})\s*$/.exec(s);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

export function formatClock(epochSec: EpochSec): string {
  const p = berlinParts(epochSec);
  return `${pad(p.hh)}:${pad(p.mm)}`;
}

export function formatDate(ymd: Ymd): string {
  return longDate.format(new Date(utcMs(ymd)));
}

/** "8 s", "1 min 5 s" */
export function formatAge(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 90) return `${s} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${s % 60} s`;
}
