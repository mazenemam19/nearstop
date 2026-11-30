'use client';

import { useId, useState } from 'react';
import Icon from '@/components/Icon/Icon';
import { searchAddress } from '@/services/geocoder';
import type { Station } from '@/types/models/timetable';
import type { AddressState, Place, PlaceFieldProps } from '@/types/ui/components';
import { formatDistance } from '@/utils/geo';
import s from './PlaceField.module.css';

const stationPlace = (st: Station): Place => ({ label: st.name, lat: st.lat, lon: st.lon, stationId: st.id });
const IDLE: AddressState = { status: 'idle', hits: [], message: null };

const MESSAGES = {
  disabled: 'Address search is off on this site. Search a stop name, or tap the map.',
  rate_limited: 'Too many searches. Try again in a few seconds.',
  failed: 'Address search failed. Check your connection.',
} as const;

/**
 * One place input. Stop names are searched locally as you type. Addresses go to the network only when you press Enter or the
 * address button, never while typing (Nominatim policy).
 */
export default function PlaceField({ label, value, placeholder, allowMe, isMe, search, onPick, onMe, recents }: PlaceFieldProps) {
  const id = useId();
  const [text, setText] = useState('');
  const [focus, setFocus] = useState(false);
  const [addr, setAddr] = useState<AddressState>(IDLE);
  const query = text.trim();
  const stops = focus && query.length >= 2 ? search(query) : [];
  const shown = focus ? text : isMe ? 'My location' : (value?.label ?? '');

  const done = () => {
    setFocus(false);
    setText('');
    setAddr(IDLE);
  };
  const choose = (p: Place) => {
    onPick(p);
    done();
  };
  const runAddress = async () => {
    if (query.length < 3) return;
    setAddr({ status: 'loading', hits: [], message: null });
    const r = await searchAddress(query);
    setAddr('error' in r ? { status: 'done', hits: [], message: MESSAGES[r.error] } : { status: 'done', hits: r.hits, message: r.hits.length ? null : 'No address found in the Erlangen, Fürth, Nürnberg area.' });
  };

  return (
    <form
      className={s.field}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const first = stops[0];
        if (first) choose(stationPlace(first.station));
        else void runAddress();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false);
      }}
    >
      <label className={s.label} htmlFor={id}>
        {label}
      </label>
      <div className={s.row}>
        <input
          id={id}
          className={s.input}
          value={shown}
          placeholder={placeholder}
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="search"
          onFocus={() => {
            setFocus(true);
            setText('');
          }}
          onChange={(e) => {
            setText(e.target.value);
            setAddr(IDLE);
          }}
        />
        {allowMe && (
          <button type="button" className={s.me} aria-label="Use my location" onClick={() => { onMe?.(); done(); }}>
            <Icon name="locate" />
          </button>
        )}
      </div>

      {focus && (
        <ul className={s.list} onPointerDown={(e) => e.preventDefault()}>
          {allowMe && query.length === 0 && (
            <li>
              <button type="button" className={s.item} onClick={() => { onMe?.(); done(); }}>
                <Icon name="locate" /> <b>My location</b>
              </button>
            </li>
          )}
          {query.length === 0 &&
            recents.slice(0, 5).map((r) => (
              <li key={r.label}>
                <button type="button" className={s.item} onClick={() => choose(r)}>
                  <Icon name="clock" /> <span className={s.name}>{r.label}</span>
                </button>
              </li>
            ))}
          {stops.map(({ station, distM }) => (
            <li key={station.id}>
              <button type="button" className={s.item} onClick={() => choose(stationPlace(station))}>
                <Icon name="pin" /> <span className={s.name}>{station.name}</span>
                <span className={s.meta}>{distM !== null ? formatDistance(distM) : 'stop'}</span>
              </button>
            </li>
          ))}
          {query.length >= 3 && (
            <li>
              <button type="button" className={s.item} onClick={() => void runAddress()}>
                <Icon name="search" /> <span className={s.name}>Search address &ldquo;{query}&rdquo;</span>
              </button>
            </li>
          )}
          {addr.status === 'loading' && <li className={s.note}>Searching…</li>}
          {addr.hits.map((h) => (
            <li key={`${h.lat},${h.lon}`}>
              <button type="button" className={s.item} onClick={() => choose({ label: h.name, lat: h.lat, lon: h.lon })}>
                <Icon name="pin" /> <span className={s.name}>{h.name}</span>
              </button>
            </li>
          ))}
          {addr.message && <li className={s.note}>{addr.message}</li>}
          {addr.hits.length > 0 && <li className={s.note}>© OpenStreetMap contributors</li>}
        </ul>
      )}
    </form>
  );
}
