import Icon from '@/components/Icon/Icon';
import TrustLabel from '@/components/TrustLabel/TrustLabel';
import type { AboutPanelProps, Theme } from '@/types/ui/components';
import { formatDate } from '@/utils/time';
import s from './AboutPanel.module.css';

const GLOSSARY: [string, string][] = [
  ['Ausfall', 'cancelled'],
  ['Halt entfällt', 'this stop is skipped'],
  ['Verspätung', 'delay'],
  ['Störung', 'disruption'],
  ['Gleis / Steig', 'platform / bus stop point'],
  ['Richtung', 'towards'],
  ['Haltestelle', 'stop'],
];
const THEMES: [Theme, string][] = [
  ['auto', 'Auto'],
  ['dark', 'Dark'],
  ['light', 'Light'],
];

export default function AboutPanel({ validUntil, synthetic, sources, theme, onTheme, onClose }: AboutPanelProps) {
  return (
    <div className={s.page} role="dialog" aria-modal="true" aria-label="About NearStop">
      <div className={s.top}>
        <h2 className={s.title}>About NearStop</h2>
        <button type="button" className={s.close} onClick={onClose}>
          <Icon name="cross" /> Close
        </button>
      </div>
      <div className={s.scroll}>
        {synthetic && <p className={s.demo}>Demo data. This is a made-up network, not a real timetable.</p>}

        <h3 className={s.h}>Screen</h3>
        <div className={s.themes} role="group" aria-label="Colour theme">
          {THEMES.map(([t, label]) => (
            <button key={t} type="button" aria-pressed={theme === t} className={s.theme} onClick={() => onTheme(t)}>
              {label}
            </button>
          ))}
        </div>

        <h3 className={s.h}>What the labels mean</h3>
        <ul className={s.labels}>
          <li>
            <TrustLabel trust={{ kind: 'live', delaySec: 180 }} />
            <span>From the live feed. The time shown includes the delay.</span>
          </li>
          <li>
            <TrustLabel trust={{ kind: 'cancelled' }} />
            <span>The live feed says this trip does not run.</span>
          </li>
          <li>
            <TrustLabel trust={{ kind: 'timetable' }} />
            <span>No live information. This is the printed timetable, and it does not mean on time.</span>
          </li>
        </ul>
        <p className={s.p}>If the live feed is older than 2 minutes or unreachable, every time becomes timetable only.</p>

        <h3 className={s.h}>Stops</h3>
        <p className={s.p}>
          Letters A, B, C on the pins are this app&apos;s own labels, nearest first. A number such as &ldquo;Steig 2&rdquo; is shown only when the
          timetable data has one, and many stops carry no number on the sign. A dashed ring means the position is approximate.
        </p>

        <h3 className={s.h}>German words</h3>
        <dl className={s.gloss}>
          {GLOSSARY.map(([de, en]) => (
            <div key={de}>
              <dt>{de}</dt>
              <dd>{en}</dd>
            </div>
          ))}
        </dl>

        <h3 className={s.h}>Data and credits</h3>
        <p className={s.p}>{validUntil ? `Timetable valid until ${formatDate(validUntil)}.` : 'The timetable is still loading.'}</p>
        <ul className={s.credits}>
          {sources.map((src) => (
            <li key={src.name}>
              <b>{src.name}</b>: {src.attribution}
            </li>
          ))}
          <li>Live status: GTFS.de realtime feed (CC BY-SA 4.0), beta, no guarantees.</li>
          <li>Map: &copy; OpenStreetMap contributors, OpenFreeMap, OpenMapTiles. Address search: Nominatim (OpenStreetMap).</li>
        </ul>
      </div>
    </div>
  );
}
