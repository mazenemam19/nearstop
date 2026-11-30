import { describe, expect, it } from 'vitest';
import { bearingDeg, cardinal, headingFromOrientation, relativeWord, smoothAngle } from '@/utils/bearing';
import { distanceM, circlePolygon, walkMinutes } from '@/utils/geo';
import { decodePolyline, encodePolyline } from '@/utils/polyline';
import { searchStations } from '@/utils/search';
import { spreadStops } from '@/utils/spread';
import { platformLabel, stopLetters } from '@/utils/stops';
import { normalizeName } from '@/utils/text';
import { addDays, berlinOffsetSec, berlinParts, diffDays, formatClock, parseGtfsTime, serviceDayBase } from '@/utils/time';
import { DEFAULT_URL_STATE, parseUrlState, toSearch } from '@/utils/url-state';
import { createDataset } from '@/utils/dataset';

describe('time', () => {
  it('parses GTFS times past 24:00 and blanks', () => {
    expect(parseGtfsTime('25:10:00')).toBe(90600);
    expect(parseGtfsTime('7:05:09')).toBe(25509);
    expect(parseGtfsTime('')).toBeNull();
    expect(parseGtfsTime('abc')).toBeNull();
  });
  it('does day arithmetic across month and year ends', () => {
    expect(addDays('20261231', 1)).toBe('20270101');
    expect(diffDays('20261126', '20261203')).toBe(7);
  });
  it('anchors service days at Berlin midnight in winter and summer', () => {
    expect(serviceDayBase('20261126')).toBe(Date.UTC(2026, 10, 25, 23) / 1000);
    expect(serviceDayBase('20260628')).toBe(Date.UTC(2026, 5, 27, 22) / 1000);
    expect(berlinOffsetSec(Date.UTC(2026, 5, 28, 12) / 1000)).toBe(7200);
  });
  it('formats Berlin wall-clock time', () => {
    const t = Date.UTC(2026, 10, 26, 18, 5) / 1000;
    expect(formatClock(t)).toBe('19:05');
    expect(berlinParts(t).ymd).toBe('20261126');
    expect(berlinParts(Date.UTC(2026, 10, 26, 23, 30) / 1000).ymd).toBe('20261127');
  });
});

describe('geo', () => {
  it('measures Erlangen to Nürnberg at about 16 km', () => {
    const d = distanceM(49.5958, 11.0021, 49.4456, 11.0828);
    expect(d).toBeGreaterThan(15_000);
    expect(d).toBeLessThan(18_000);
  });
  it('builds a ring at the given radius', () => {
    const ring = circlePolygon(49.6, 11, 200);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const [lon, lat] of ring) expect(Math.abs(distanceM(49.6, 11, lat, lon) - 200)).toBeLessThan(2);
  });
  it('estimates walking minutes with a detour factor', () => {
    expect(walkMinutes(0)).toBe(0);
    expect(walkMinutes(300)).toBe(5);
  });
});

describe('polyline', () => {
  it('round-trips and matches the reference example', () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
    const pts: [number, number][] = [[49.59581, 11.00211], [49.5961, 11.0099]];
    expect(decodePolyline(encodePolyline(pts))).toEqual(pts);
  });
});

describe('bearing', () => {
  it('gives compass bearings and words', () => {
    expect(Math.round(bearingDeg(49.6, 11, 49.7, 11))).toBe(0);
    expect(Math.round(bearingDeg(49.6, 11, 49.6, 11.1))).toBe(90);
    expect(cardinal(315)).toBe('north-west');
    expect(cardinal(359)).toBe('north');
  });
  it('describes a bearing relative to the way you face', () => {
    expect(relativeWord(90, 90)).toBe('straight ahead');
    expect(relativeWord(90, 0)).toBe('to your right');
    expect(relativeWord(270, 0)).toBe('to your left');
    expect(relativeWord(180, 0)).toBe('behind you');
  });
  it('reads a heading from device orientation, flat and upright', () => {
    expect(Math.round(headingFromOrientation(90, 0.5, 0))).toBe(270);
    expect(Math.round(headingFromOrientation(0, 90, 0))).toBe(0);
    expect(Math.round(headingFromOrientation(90, 90, 0))).toBe(270);
  });
  it('smooths across north', () => {
    expect(Math.round(smoothAngle(350, 10, 0.5))).toBe(0);
  });
});

describe('spreadStops', () => {
  it('keeps distinct stops apart and flags moved pins', () => {
    const out = spreadStops([{ lat: 49.6, lon: 11 }, { lat: 49.6, lon: 11 }, { lat: 49.61, lon: 11 }]);
    expect(out[0]!.moved && out[1]!.moved).toBe(true);
    expect(out[2]!.moved).toBe(false);
    expect(distanceM(out[0]!.at.lat, out[0]!.at.lon, out[1]!.at.lat, out[1]!.at.lon)).toBeGreaterThan(8);
  });
});

describe('stop labels', () => {
  it('assigns letters in the order given', () => {
    expect([...stopLetters([7, 3, 9]).values()]).toEqual(['A', 'B', 'C']);
  });
  it('shows a platform number only when the data has one', () => {
    expect(platformLabel('', 'bus')).toBeNull();
    expect(platformLabel('5', 'bus')).toBe('Steig 5');
    expect(platformLabel('2', 'sbahn')).toBe('Gleis 2');
    expect(platformLabel('Bstg. 5', 'bus')).toBe('Bstg. 5');
  });
});

describe('search', () => {
  const ds = createDataset({
    meta: { format: 1, buildId: 't', builtAt: '', synthetic: true, bbox: [0, 0, 1, 1], window: { start: '20260101', days: 1 }, validUntil: '20260101', chunkSize: 25, sources: [], counts: { stops: 0, stations: 3, routes: 0, patterns: 0, trips: 0 } },
    stops: { stations: [['a', 'Erlangen Technische Fakultät', 49.57, 11.03], ['b', 'Fürth Hauptbahnhof', 49.47, 10.99], ['c', 'Hauptstraße', 49.6, 11], ['c2', 'Hauptstraße', 49.60005, 11.00005], ['c3', 'Hauptstraße', 49.7, 11.2]], stops: [] },
    routes: [], patterns: [], stopPatterns: [],
  });
  it('matches accents, umlaut digraphs and street abbreviations', () => {
    expect(normalizeName('Hauptstraße')).toBe('hauptstrasse');
    expect(searchStations(ds, 'fuerth', null)[0]!.station.id).toBe('b');
    expect(searchStations(ds, 'technische fak', null)[0]!.station.id).toBe('a');
    expect(searchStations(ds, 'hauptstr.', null)[0]!.station.id).toBe('c');
    expect(searchStations(ds, 'x', null)).toEqual([]);
  });
  it('lists a name once for the two sides of a road, but keeps a namesake far away', () => {
    expect(searchStations(ds, 'hauptstrasse', null).map((h) => h.station.id)).toEqual(['c', 'c3']);
  });
});

describe('url state', () => {
  it('round-trips and drops defaults', () => {
    expect(toSearch(DEFAULT_URL_STATE)).toBe('');
    const s = { from: 'me' as const, to: { kind: 'point' as const, lat: 49.5733, lon: 11.029, label: 'Home' }, radius: 800 as const, sort: 'walk' as const };
    expect(parseUrlState(toSearch(s))).toEqual(s);
  });
  it('rejects bad input', () => {
    const s = parseUrlState('?from=999,5&to=abc&r=17&sort=x&tn=<script>');
    expect(s).toEqual(DEFAULT_URL_STATE);
    expect(parseUrlState('?to=49.5,11&tn=%3Cb%3EHi').to).toMatchObject({ label: 'bHi' });
  });
});
