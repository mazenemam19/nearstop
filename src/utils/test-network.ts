import type { PatternTimes, RawDataset } from '@/types/models/timetable';
import { createDataset } from '@/utils/dataset';
import { serviceDayBase } from '@/utils/time';

// Tiny hand-made network. Origin is ~40 m from s0 and ~126 m from s1; the destination is ~22 m from s2.
const stops: RawDataset['stops']['stops'] = [
  ['s0', 'Alpha A', 49.6, 11.0, '2', 0, ''],
  ['s1', 'Alpha B', 49.6, 11.002, '', 1, ''],
  ['s2', 'Dest Near', 49.61, 11.01, '', 2, ''],
  ['s3', 'Far', 49.62, 11.02, '', 3, ''],
  ['s4', 'Mid', 49.609, 11.014, '', 4, ''],
];
const raw: RawDataset = {
  meta: {
    format: 1, buildId: 't', builtAt: '', synthetic: true, bbox: [10, 49, 12, 50], window: { start: '20261126', days: 3 },
    validUntil: '20261128', chunkSize: 25, sources: [], counts: { stops: 5, stations: 5, routes: 3, patterns: 4, trips: 5 },
  },
  stops: { stations: stops.map(([id, name, lat, lon]) => [id, name, lat, lon]), stops },
  routes: [
    ['r30', '30', '', '', '', 'bus'],
    ['rS1', 'S1', '', '', '', 'sbahn'],
    ['rX', 'X', '', '', '', 'bus'],
  ],
  patterns: [
    [0, 'Nord', [1, 0, 2, 3], ''],
    [1, 'Sued', [0, 4, 3], ''],
    [2, 'Nord', [0, 2], '02'],
  ],
  stopPatterns: [[0, 1, 1, 0, 2, 0], [0, 0], [0, 2, 2, 1], [0, 3, 1, 2], [1, 1]],
};
const times: Record<number, PatternTimes> = {
  0: { profiles: [[[0, 100, 580, 1180], [0, 120, 600, 1200]]], trips: [['t1', 7, 12 * 3600, 0], ['t2', 7, 12 * 3600 + 1200, 0], ['t3', 7, 25 * 3600, 0]] },
  1: { profiles: [[[0, 300, 900], [0, 320, 900]]], trips: [['s1a', 7, 12 * 3600 + 300, 0]] },
  2: { profiles: [[[0, 300], [0, 300]]], trips: [['x1', 7, 12 * 3600, 0]] },
};
export const ds = createDataset(raw);
export const load = async (p: number) => times[p]!;
export const day = serviceDayBase('20261126');
export const origin = { kind: 'point' as const, lat: 49.6003, lon: 11.0003 };
export const dest = { lat: 49.6102, lon: 11.01 };
export { times };

