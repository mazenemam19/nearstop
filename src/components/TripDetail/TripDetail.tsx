import Icon from '@/components/Icon/Icon';
import LineBadge from '@/components/LineBadge/LineBadge';
import StopGuide from '@/components/StopGuide/StopGuide';
import StopPin from '@/components/StopPin/StopPin';
import TrustLabel from '@/components/TrustLabel/TrustLabel';
import type { TripDetailProps } from '@/types/ui/components';
import { formatDistance } from '@/utils/geo';
import { platformLabel } from '@/utils/stops';
import { formatClock } from '@/utils/time';
import { delayLabel } from '@/utils/trust';
import s from './TripDetail.module.css';

const ROLE_TEXT = { before: '', board: 'You board here', ride: '', alight: 'Get off here', after: '' } as const;

/** The full stop list of one trip, with the stops near the destination marked: the screen that shows the stop you did not know about. */
export default function TripDetail({ card, dep, rows, dest, radiusM, guide, onBack, onStop }: TripDetailProps) {
  const late = dep.trust.kind === 'live' && dep.actual !== dep.dep.schedDep;
  return (
    <div className={s.panel}>
      <div className={s.top}>
        <button type="button" className={s.back} onClick={onBack}>
          <Icon name="chevron-left" /> Options
        </button>
        <LineBadge route={card.route} size="lg" />
        <h2 className={s.dir}>Richtung {card.option.headsign}</h2>
      </div>

      <div className={s.summary}>
        <span className={s.plate}>{formatClock(dep.actual)}</span>
        <span className={s.status}>
          <TrustLabel trust={dep.trust} />
          {late && <small>planned {formatClock(dep.dep.schedDep)}</small>}
        </span>
      </div>

      <StopGuide {...guide} />

      <h3 className={s.h}>All stops on this trip</h3>
      <p className={s.hint}>
        Marked: stops within {radiusM} m of {dest.label} (straight line). Greyed stops are before yours.
      </p>
      <ol className={s.stops}>
        {rows.map((r) => {
          const delay = r.trust.kind === 'live' ? r.trust.delaySec : 0;
          const platform = platformLabel(r.platform, card.route.mode);
          return (
            <li key={r.pos} className={`${s.row} ${s[r.role]}${r.near ? ` ${s.near}` : ''}`}>
              <button type="button" className={s.btn} onClick={() => onStop(r.stop)}>
                <span className={s.time}>
                  {formatClock((r.role === 'alight' || r.role === 'after' ? r.schedArr : r.schedDep) + delay)}
                  {r.trust.kind === 'live' && Math.abs(delay) >= 60 && <small>{delayLabel(delay)}</small>}
                </span>
                <span className={s.rail} aria-hidden="true" />
                <span className={s.what}>
                  <span className={s.nameRow}>
                    {r.letter && <StopPin letter={r.letter} />}
                    <b>{r.name}</b>
                    {platform && <span className={s.tag}>{platform}</span>}
                  </span>
                  {ROLE_TEXT[r.role] && <span className={s.role}>{ROLE_TEXT[r.role]}</span>}
                  {r.near && <span className={s.nearTag}>Near your destination: {formatDistance(r.distM)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
