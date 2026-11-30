import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { rt } from '../src/utils/gtfs-rt';
import { berlinParts } from '../src/utils/time';
const meta = JSON.parse(readFileSync('public/data/meta.json', 'utf8'));
const patterns = JSON.parse(readFileSync('public/data/patterns.json', 'utf8')) as [number, string, number[], string][];
const routes = JSON.parse(readFileSync('public/data/routes.json', 'utf8')) as string[][];
const pick = (short: string, head: string) => {
  const r = routes.findIndex((x) => x[1] === short);
  const p = patterns.findIndex((x) => x[0] === r && x[1] === head);
  return (JSON.parse(readFileSync(`public/data/trips/${Math.floor(p / meta.chunkSize)}.json`, 'utf8')).patterns[p].trips as [string][]).slice(0, 3).map((t) => t[0]);
};
const today = berlinParts(Date.now() / 1000).ymd;
const now = Math.floor(Date.now() / 1000);
const bus = pick('30', 'Demo Süd');
const s1 = pick('S1', 'Demo Nürnberg');
const msg = rt.FeedMessage.create({
  header: { gtfsRealtimeVersion: '2.0', timestamp: now - 20 },
  entity: [
    { id: '1', tripUpdate: { trip: { tripId: bus[0]!, startDate: today }, stopTimeUpdate: [{ stopId: 'BUCK_N', departure: { delay: 180, time: now + 600 } }] } },
    { id: '2', tripUpdate: { trip: { tripId: bus[1]!, startDate: today, scheduleRelationship: 3 } } },
    { id: '3', tripUpdate: { trip: { tripId: s1[0]!, startDate: today }, stopTimeUpdate: [{ stopId: 'SBF', departure: { delay: 60 } }] } },
    { id: '4', tripUpdate: { trip: { tripId: 'UNKNOWN_TRIP', startDate: today }, stopTimeUpdate: [{ stopId: 'BUCK_N', departure: { delay: 0 } }] } },
  ],
});
mkdirSync('/tmp/feed', { recursive: true });
writeFileSync('/tmp/feed/realtime-free.pb', rt.FeedMessage.encode(msg).finish());
