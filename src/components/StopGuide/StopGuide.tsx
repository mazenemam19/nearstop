'use client';

import Icon from '@/components/Icon/Icon';
import StopPin from '@/components/StopPin/StopPin';
import { useCssVars } from '@/hooks/useCssVars';
import type { StopGuideProps } from '@/types/ui/components';
import { bearingDeg, cardinal, relativeWord } from '@/utils/bearing';
import { distanceM, formatDistance, walkMinutes } from '@/utils/geo';
import { platformLabel } from '@/utils/stops';
import s from './StopGuide.module.css';

/**
 * Finding the stop: how far, which way, which way the buses run, and a link into Google Maps walking to this exact pin.
 * "You're at this stop" is only claimed when GPS is accurate enough to mean it.
 */
export default function StopGuide({ stop, letter, mode, me, heading, travelBearing, approx, onLocate }: StopGuideProps) {
  const dist = me ? distanceM(me.lat, me.lon, stop.lat, stop.lon) : null;
  const bearing = me ? bearingDeg(me.lat, me.lon, stop.lat, stop.lon) : null;
  const rotation = bearing === null ? 0 : heading === null ? bearing : bearing - heading;
  const arrow = useCssVars<HTMLSpanElement>({ '--rot': `${Math.round(rotation)}deg` });
  const here = me !== null && dist !== null && me.accuracy <= 30 && dist <= 20;
  const platform = platformLabel(stop.platform, mode);

  return (
    <section className={s.guide} aria-label={`Finding stop ${letter}`}>
      <div className={s.name}>
        <StopPin letter={letter} approx={approx} />
        <b className={s.stopName}>{stop.name}</b>
        {platform ? <span className={s.tag}>{platform}</span> : <span className={s.tag}>no number in the data</span>}
      </div>

      {me && dist !== null && bearing !== null ? (
        <div className={s.row}>
          <span ref={arrow} className={here ? `${s.arrow} ${s.hidden}` : s.arrow}>
            <Icon name="arrow-up" size={36} />
          </span>
          <div>
            <p className={s.big}>{here ? "You're at this stop" : `${formatDistance(dist)} · ${heading !== null ? relativeWord(bearing, heading) : cardinal(bearing)}`}</p>
            <p className={s.small}>
              {here ? `GPS is within ${Math.round(me.accuracy)} m` : `About ${walkMinutes(dist)} min walk${heading === null ? ` · ${cardinal(bearing)}, north is up on the map` : ''}`}
            </p>
          </div>
        </div>
      ) : (
        <button type="button" className={s.locate} onClick={onLocate}>
          <Icon name="locate" /> Show distance and direction from here
        </button>
      )}

      {travelBearing !== null && <p className={s.travel}>Buses stop here heading {cardinal(travelBearing)}. The arrow on the map shows the way they run.</p>}
      {stop.note && <p className={s.note}>{stop.note}</p>}
      {approx && <p className={s.warn}>Position approximate: another stop shares this spot, so the pin is spread slightly.</p>}
      {me && me.accuracy > 30 && <p className={s.warn}>GPS is only accurate to about {Math.round(me.accuracy)} m here, so the distance can be off by that much.</p>}
      <a className={s.walk} href={`https://www.google.com/maps/dir/?api=1&destination=${stop.lat},${stop.lon}&travelmode=walking`} target="_blank" rel="noopener noreferrer">
        Open walking route in Google Maps
      </a>
    </section>
  );
}
