'use client';

import Icon from '@/components/Icon/Icon';
import LineBadge from '@/components/LineBadge/LineBadge';
import PlaceField from '@/components/PlaceField/PlaceField';
import StopPin from '@/components/StopPin/StopPin';
import type { PlanPanelProps } from '@/types/ui/components';
import { cardinal } from '@/utils/bearing';
import { formatDistance } from '@/utils/geo';
import s from './PlanPanel.module.css';

/** The start screen: where from, where to, one tap home, and the stops around you with the lines that leave from each. */
export default function PlanPanel(p: PlanPanelProps) {
  return (
    <div className={s.panel}>
      <PlaceField label="From" value={p.from} isMe={p.fromIsMe} allowMe placeholder="My location" search={p.search} onPick={p.onFrom} onMe={p.onFromMe} recents={p.recents} />
      <PlaceField label="To" value={p.to} placeholder="Where to? Stop name or address" search={p.search} onPick={p.onTo} recents={p.recents} />

      <div className={s.actions}>
        {p.home && (
          <button type="button" className={s.home} onClick={() => p.onTo(p.home!)}>
            <Icon name="home" />
            <span>
              <b>Go home</b>
              <small>{p.home.label}</small>
            </span>
          </button>
        )}
        <button type="button" className={s.pick} aria-pressed={p.pickMode} onClick={() => p.onPickMode(!p.pickMode)}>
          <Icon name="pin" /> Pick on map
        </button>
      </div>
      {p.pickMode && <p className={s.hint}>Tap the map to set your destination.</p>}

      <h3 className={s.h}>Stops near you</h3>
      {p.nearbyStops.length > 0 ? (
        <ul className={s.stops}>
          {p.nearbyStops.map((v) => (
            <li key={v.stop.idx}>
              <button type="button" className={s.stop} onClick={() => p.onStop(v.stop.idx)}>
                <StopPin letter={v.letter} />
                <span className={s.info}>
                  <span className={s.nameRow}>
                    <b>{v.stop.name}</b>
                    {v.platform && <span className={s.tag}>{v.platform}</span>}
                  </span>
                  <span className={s.sub}>
                    {formatDistance(v.distM)} · {cardinal(v.bearing)}
                  </span>
                  <span className={s.lines}>
                    {v.lines.map((l) => (
                      <LineBadge key={`${l.route.idx}${l.headsign}`} route={l.route} />
                    ))}
                    {v.more > 0 && <span className={s.more}>+{v.more}</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className={s.empty}>
          <p>{p.geoStatus === 'denied' ? 'Location is blocked for this site. Allow it in the browser settings, or pick a stop as the start.' : p.near ? 'No stop within 300 m of the start.' : 'Allow your location to see the stops around you.'}</p>
          {!p.near && p.geoStatus !== 'denied' && (
            <button type="button" className={s.locate} onClick={p.onLocate}>
              <Icon name="locate" /> {p.geoStatus === 'locating' ? 'Locating…' : 'Use my location'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
