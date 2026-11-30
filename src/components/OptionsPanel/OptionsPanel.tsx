'use client';

import { useState } from 'react';
import Icon from '@/components/Icon/Icon';
import OptionCard from '@/components/OptionCard/OptionCard';
import { BOARD_RADIUS_M, OPTIONS_MAX, OPTIONS_VISIBLE, RADII } from '@/constants/app';
import type { Sort } from '@/types/models/options';
import type { OptionsPanelProps } from '@/types/ui/components';
import s from './OptionsPanel.module.css';

const SORTS: [Sort, string][] = [
  ['leave', 'Leave soonest'],
  ['walk', 'Shortest final walk'],
];

export default function OptionsPanel(p: OptionsPanelProps) {
  const [all, setAll] = useState(false);
  const limit = all ? OPTIONS_MAX : OPTIONS_VISIBLE;
  const shown = p.cards.slice(0, limit);
  const hidden = Math.min(p.cards.length, OPTIONS_MAX) - shown.length;

  let body: React.ReactNode;
  if (p.needsLocation) {
    body = (
      <div className={s.empty}>
        <p>Where are you? Allow your location, or change the start to a stop.</p>
        <button type="button" className={s.primary} onClick={p.onLocate}>
          <Icon name="locate" /> Use my location
        </button>
      </div>
    );
  } else if (p.status === 'idle' || p.status === 'loading') {
    body = (
      <div className={s.skeletons} aria-busy="true" aria-label="Finding lines">
        <div className={s.skeleton} />
        <div className={s.skeleton} />
      </div>
    );
  } else if (p.status === 'error') {
    body = <p className={s.empty}>The timetable could not be loaded. Check your connection, then tap Change and pick the destination again.</p>;
  } else if (p.boardingStops === 0) {
    body = <p className={s.empty}>No stop within {BOARD_RADIUS_M} m of your start. Move the start, or pick a stop as the start.</p>;
  } else if (p.cards.length === 0) {
    body = (
      <div className={s.empty}>
        <p>No direct line within {p.radius} m of that spot{p.expired ? ', and the timetable has ended' : ''}.</p>
        {p.radius < 800 ? (
          <button type="button" className={s.primary} onClick={() => p.onRadius(800)}>
            Try 800 m
          </button>
        ) : (
          <p>Reaching it would need a transfer. Transfers are not in this version.</p>
        )}
      </div>
    );
  } else {
    body = (
      <>
        <ol className={s.cards}>
          {shown.map((c) => (
            <li key={c.option.key}>
              <OptionCard card={c} onOpen={(dep) => p.onOpen(c, dep)} onStop={p.onStop} />
            </li>
          ))}
        </ol>
        {hidden > 0 && (
          <button type="button" className={s.more} onClick={() => setAll(true)}>
            Show {hidden} more
          </button>
        )}
      </>
    );
  }

  return (
    <div className={s.panel}>
      <div className={s.top}>
        <p className={s.dest}>
          <span className={s.to}>To</span>
          <b>{p.to.label}</b>
        </p>
        <button type="button" className={s.icon} onClick={p.onToggleHome} aria-pressed={p.isHome} aria-label={p.isHome ? 'Remove as Home' : 'Save as Home'}>
          <Icon name="star" filled={p.isHome} />
        </button>
        <button type="button" className={s.change} onClick={p.onChange}>
          Change
        </button>
      </div>

      <div className={s.controls}>
        <div className={s.chips} role="group" aria-label="Distance from the stop to your destination">
          {RADII.map((r) => (
            <button key={r} type="button" aria-pressed={p.radius === r} className={s.chip} onClick={() => p.onRadius(r)}>
              {r} m
            </button>
          ))}
        </div>
        <div className={s.chips} role="group" aria-label="Sort">
          {SORTS.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={p.sort === k} className={s.chip} onClick={() => p.onSort(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {p.retained && <p className={s.retained}>Could not refresh. Showing the last result.</p>}

      {p.alerts.length > 0 && (
        <details className={s.alerts}>
          <summary>
            {p.alerts.length} alert{p.alerts.length > 1 ? 's' : ''} on these lines (Störung = disruption)
          </summary>
          <ul>
            {p.alerts.map((a) => (
              <li key={a.id} lang="de">
                <b>{a.header || a.effect}</b>
                {a.text && <p>{a.text}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {body}
    </div>
  );
}
