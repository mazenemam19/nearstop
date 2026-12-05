import { strToU8, zipSync } from 'fflate';
import type { Ymd } from '../../src/types/shared/primitives';
import { addDays } from '../../src/utils/time';

/**
 * A SYNTHETIC mini network around Erlangen, Buckenhof and Nürnberg for tests and for trying the UI offline.
 * The names are made up and the times are generated. It is never a real timetable.
 */
const STOPS = `stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station,platform_code
PB,Demo Buckenhof,49.62455,11.02982,1,,
BUCK_N,Demo Buckenhof,49.62462,11.02990,0,PB,
BUCK_S,Demo Buckenhof,49.62449,11.02975,0,PB,
PSBF,Demo Buckenhof Bf,49.6255,11.0285,1,,
SBF,Demo Buckenhof Bf,49.6255,11.0285,0,PSBF,1
SPD,Demo Spardorf,49.6120,11.0270,0,,
ERN,Demo Erlangen Nord,49.6050,11.0120,0,,
ST_1,Demo Stettiner Strasse,49.5970,11.0112,0,,
ST_2,Demo Stettiner Strasse,49.59705,11.01115,0,,
PTF,Demo Technische Fakultät,49.59852,11.00878,1,,
TF_1,Demo Technische Fakultät,49.59852,11.00878,0,PTF,
TF_2,Demo Technische Fakultät,49.59852,11.00878,0,PTF,
ES_1,"Demo Erlangen, Süd",49.5990,11.0140,0,,
PERL,Demo Erlangen Hbf,49.5958,11.0021,1,,
ERL_HBF,Demo Erlangen Hbf,49.5958,11.0021,0,PERL,2
FUE_HBF,Demo Fürth Hbf,49.4770,10.9890,0,,1
NUE_HBF,Demo Nürnberg Hbf,49.4456,11.0828,0,,5
OUT_N,Demo Forchheim,49.7200,11.0580,0,,1
`;
const ROUTES = `route_id,route_short_name,route_long_name,route_type,route_color,route_text_color
R_S1,S1,Demo S-Bahn,109,0B7A3B,FFFFFF
R_30,30,Demo Bus 30,3,,
R_X5,X5,Demo Express,3,,
`;
const SHAPES = `shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence
SH_S1,49.76,11.06,1
SH_S1,49.72,11.058,2
SH_S1,49.6255,11.0285,3
SH_S1,49.5958,11.0021,4
SH_S1,49.4770,10.9890,5
SH_S1,49.4456,11.0828,6
SH_S1,49.40,11.10,7
SH_30,49.62462,11.0299,1
SH_30,49.6120,11.0270,2
SH_30,49.6050,11.0120,3
SH_30,49.5970,11.0112,4
SH_30,49.59852,11.00878,5
SH_30,49.5990,11.0140,6
`;

const hms = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

interface Line {
  route: string;
  dir: 0 | 1;
  headsign: string;
  service: string;
  shape?: string;
  /** stop, minutes after the trip start */
  stops: [string, number][];
  first: number;
  last: number;
  everyMin: number;
  dwell?: Record<string, number>;
  noDropOff?: string[];
}

const LINES: Line[] = [
  { route: 'R_S1', dir: 0, headsign: 'Demo Nürnberg', service: 'WD', shape: 'SH_S1', stops: [['OUT_N', 0], ['SBF', 14], ['ERL_HBF', 24], ['FUE_HBF', 40], ['NUE_HBF', 52]], first: 5 * 3600, last: 23 * 3600 + 40 * 60, everyMin: 20, dwell: { ERL_HBF: 30 } },
  { route: 'R_S1', dir: 0, headsign: 'Demo Nürnberg', service: 'WE', shape: 'SH_S1', stops: [['OUT_N', 0], ['SBF', 14], ['ERL_HBF', 24], ['FUE_HBF', 40], ['NUE_HBF', 52]], first: 6 * 3600, last: 22 * 3600, everyMin: 40, dwell: { ERL_HBF: 30 } },
  { route: 'R_S1', dir: 1, headsign: 'Demo Forchheim', service: 'WD', stops: [['NUE_HBF', 0], ['FUE_HBF', 12], ['ERL_HBF', 28], ['SBF', 38], ['OUT_N', 52]], first: 5 * 3600 + 600, last: 23 * 3600, everyMin: 20 },
  { route: 'R_30', dir: 0, headsign: 'Demo Süd', service: 'WD', shape: 'SH_30', stops: [['BUCK_N', 0], ['SPD', 4], ['ERN', 9], ['ST_1', 13], ['TF_1', 15], ['ES_1', 18]], first: 5 * 3600 + 1800, last: 22 * 3600 + 3000, everyMin: 10 },
  { route: 'R_30', dir: 0, headsign: 'Demo Süd', service: 'WE', shape: 'SH_30', stops: [['BUCK_N', 0], ['SPD', 4], ['ERN', 9], ['ST_1', 13], ['TF_1', 15], ['ES_1', 18]], first: 7 * 3600, last: 21 * 3600, everyMin: 20 },
  { route: 'R_30', dir: 0, headsign: 'Demo Süd', service: 'WD', shape: 'SH_30', stops: [['BUCK_N', 0], ['SPD', 4], ['ERN', 9], ['ST_1', 13], ['TF_1', 15], ['ES_1', 18]], first: 24 * 3600 + 600, last: 24 * 3600 + 600, everyMin: 60 },
  { route: 'R_30', dir: 1, headsign: 'Demo Nord', service: 'WD', stops: [['TF_2', 0], ['ST_2', 2], ['BUCK_S', 14]], first: 6 * 3600, last: 21 * 3600, everyMin: 15 },
  { route: 'R_X5', dir: 0, headsign: 'Demo Süd Express', service: 'DAILY', stops: [['BUCK_N', 0], ['TF_1', 12]], first: 7 * 3600, last: 17 * 3600, everyMin: 600, noDropOff: ['TF_1'] },
  { route: 'R_30', dir: 0, headsign: 'Demo Süd', service: 'HOL', stops: [['BUCK_N', 0], ['SPD', 4], ['ERN', 9], ['ST_1', 13], ['TF_1', 15], ['ES_1', 18]], first: 12 * 3600 + 300, last: 12 * 3600 + 300, everyMin: 60 },
];

/** GTFS files for the demo network, with dates relative to `today` (a YYYYMMDD string). */
export function fixtureFiles(today: Ymd, opts: { feedEnd?: Ymd } = {}): Record<string, string> {
  const start = addDays(today, -10);
  const end = addDays(today, 40);
  const trips = ['route_id,service_id,trip_id,trip_headsign,direction_id,shape_id'];
  const times = ['trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type'];
  for (const l of LINES) {
    for (let t = l.first; t <= l.last; t += l.everyMin * 60) {
      const id = `${l.route}_${l.dir}_${l.service}_${t}`;
      trips.push(`${l.route},${l.service},${id},${l.headsign},${l.dir},${l.shape ?? ''}`);
      l.stops.forEach(([stop, min], i) => {
        const arr = t + min * 60;
        times.push(`${id},${hms(arr)},${hms(arr + (l.dwell?.[stop] ?? 0))},${stop},${i + 1},0,${l.noDropOff?.includes(stop) ? 1 : 0}`);
      });
    }
  }
  return {
    'feed_info.txt': `feed_publisher_name,feed_start_date,feed_end_date\nDemo,${start},${opts.feedEnd ?? end}\n`,
    'stops.txt': STOPS,
    'routes.txt': ROUTES,
    'trips.txt': trips.join('\n') + '\n',
    'stop_times.txt': times.join('\n') + '\n',
    'calendar.txt': `service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWD,1,1,1,1,1,0,0,${start},${end}\nWE,0,0,0,0,0,1,1,${start},${end}\nDAILY,1,1,1,1,1,1,1,${start},${end}\n`,
    'calendar_dates.txt': `service_id,date,exception_type\nWD,${addDays(today, 2)},2\nHOL,${addDays(today, 3)},1\n`,
    'shapes.txt': SHAPES,
  };
}

export function fixtureZip(today: Ymd, opts: { feedEnd?: Ymd } = {}): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(fixtureFiles(today, opts)).map(([k, v]) => [k, strToU8(v)])));
}
