import Icon from '@/components/Icon/Icon';
import LineBadge from '@/components/LineBadge/LineBadge';
import StopGuide from '@/components/StopGuide/StopGuide';
import TrustLabel from '@/components/TrustLabel/TrustLabel';
import type { StopSheetProps } from '@/types/ui/components';
import { formatDistance } from '@/utils/geo';
import { formatClock } from '@/utils/time';
import s from './StopSheet.module.css';

/** The paper under the sign, on the phone: every line that leaves from this stop point, and whether it gets you where you are going. */
export default function StopSheet({ guide, lines, status, dest, onBack }: StopSheetProps) {
  return (
    <div className={s.panel}>
      <button type="button" className={s.back} onClick={onBack}>
        <Icon name="chevron-left" /> Back
      </button>

      <StopGuide {...guide} />

      <h3 className={s.h}>Buses from this stop</h3>
      {status === 'loading' ? (
        <div className={s.skeleton} aria-busy="true" />
      ) : lines.length === 0 ? (
        <p className={s.empty}>{status === 'error' ? 'Could not load the departures. Check your connection.' : 'No departures from this stop in the timetable.'}</p>
      ) : (
        <ul className={s.lines}>
          {lines.map(({ line, route, deps, alightName }) => (
            <li key={line.key} className={s.line}>
              <div className={s.head}>
                <LineBadge route={route} size="lg" />
                <b className={s.dir}>Richtung {line.headsign}</b>
              </div>
              {dest &&
                (line.toDest ? (
                  <p className={s.yes}>
                    <Icon name="check" size={18} />
                    <span>
                      Gets you within {formatDistance(line.toDest.distM)} of {dest.label}. Get off at <b>{alightName}</b>.
                    </span>
                  </p>
                ) : (
                  <p className={s.no}>
                    <Icon name="cross" size={18} />
                    <span>Does not go near {dest.label}.</span>
                  </p>
                ))}
              <ul className={s.times}>
                {deps.map((d) => (
                  <li key={`${d.dep.tripId}${d.dep.date}`}>
                    <span className={s.time}>{formatClock(d.actual)}</span>
                    {d.dep.dayOffset > 0 && <small>tomorrow</small>}
                    <TrustLabel trust={d.trust} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
