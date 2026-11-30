import Icon from '@/components/Icon/Icon';
import LineBadge from '@/components/LineBadge/LineBadge';
import StopPin from '@/components/StopPin/StopPin';
import TrustLabel from '@/components/TrustLabel/TrustLabel';
import type { OptionCardProps } from '@/types/ui/components';
import { formatDistance, walkMinutes } from '@/utils/geo';
import { formatClock } from '@/utils/time';
import { delayLabel, trustText } from '@/utils/trust';
import s from './OptionCard.module.css';

const dayLabel = (offset: number) => (offset === 1 ? 'Tomorrow' : offset > 1 ? `In ${offset} days` : '');

/** One line and direction: when it leaves, from exactly which stop, where to get off, and how far that is from the destination. */
export default function OptionCard({ card, onOpen, onStop }: OptionCardProps) {
  const [first, ...later] = card.deps;
  if (!first) return null;
  const { option, board, also } = card;
  const walk = walkMinutes(board.distM);
  const late = first.trust.kind === 'live' && first.actual !== first.dep.schedDep;

  return (
    <article className={s.card}>
      <header className={s.head}>
        <LineBadge route={card.route} size="lg" />
        <h3 className={s.dir}>Richtung {option.headsign}</h3>
        {card.alertCount > 0 && <span className={s.alert}>⚠ {card.alertCount} alert{card.alertCount > 1 ? 's' : ''}</span>}
      </header>

      <button type="button" className={s.main} onClick={() => onOpen(first)} aria-label={`${formatClock(first.actual)}, ${trustText(first.trust)}. Open trip details`}>
        <span className={s.plate}>
          <span className={s.time}>{formatClock(first.actual)}</span>
          {first.dep.dayOffset > 0 && <span className={s.day}>{dayLabel(first.dep.dayOffset)}</span>}
        </span>
        <span className={s.status}>
          <TrustLabel trust={first.trust} />
          {late && <span className={s.planned}>planned {formatClock(first.dep.schedDep)}</span>}
        </span>
      </button>

      <button type="button" className={s.stopRow} onClick={() => onStop(board.stop.idx)} aria-label={`Stop ${board.letter}, ${board.stop.name}. Show this stop`}>
        <StopPin letter={board.letter} />
        <span className={s.stopText}>
          <span>
            Board at <b>{board.stop.name}</b>
            {board.platform && <span className={s.platform}>{board.platform}</span>}
          </span>
          <span className={s.sub}>{walk > 0 ? `${walk} min walk, ${formatDistance(board.distM)} away` : 'You start here'}</span>
        </span>
        <Icon name="chevron-left" size={18} />
      </button>

      {also.length > 0 && (
        <p className={s.also}>
          This bus also calls at {also.map((a) => `${a.letter} (${formatDistance(a.distM)})`).join(' and ')}. Any of these works.
        </p>
      )}

      <p className={s.getoff}>
        <Icon name="arrow-down" size={18} />
        <span>
          Get off at <b>{card.alight.name}</b>, {formatDistance(option.alightM)} from your destination (straight line). Ride {Math.max(1, Math.round(option.rideSec / 60))} min.
        </span>
      </p>

      {later.length > 0 && (
        <ul className={s.next} aria-label="Later departures">
          {later.map((d) => (
            <li key={`${d.dep.tripId}${d.dep.date}`}>
              <button type="button" className={`${s.chip} ${s[d.trust.kind]}`} onClick={() => onOpen(d)} aria-label={`${formatClock(d.actual)}, ${trustText(d.trust)}`}>
                <Icon name={d.trust.kind === 'live' ? 'check' : d.trust.kind === 'timetable' ? 'circle' : 'cross'} size={14} />
                <b>{formatClock(d.actual)}</b>
                <span>
                  {d.trust.kind === 'live' ? (d.actual !== d.dep.schedDep ? delayLabel(d.trust.delaySec) : '') : d.trust.kind === 'timetable' ? 'timetable' : 'Ausfall'}
                  {d.dep.dayOffset > 0 ? ' tomorrow' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
