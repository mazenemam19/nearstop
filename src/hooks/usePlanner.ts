import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_RADIUS } from '@/constants/app';
import type { DatasetHandle } from '@/services/dataset';
import { loadHome, loadRecents, saveHome, saveRecent } from '@/services/storage';
import type { Origin, OptionsResult, Radius, Sort } from '@/types/models/options';
import type { EpochSec } from '@/types/shared/primitives';
import type { GeoPos, Place } from '@/types/ui/components';
import { findOptions } from '@/utils/engine';
import { distanceM } from '@/utils/geo';
import { parseUrlState, toSearch, type PlaceRef } from '@/utils/url-state';

export type RunStatus = 'idle' | 'loading' | 'ready' | 'error';
interface Run {
  status: RunStatus;
  result: OptionsResult | null;
  error: string | null;
  /** The last result is kept on screen after a failed refresh. */
  retained: boolean;
}

const placeKey = (p: Place | null) => (p ? `${p.lat.toFixed(5)},${p.lon.toFixed(5)}` : '-');

/** Start, destination, radius and sort; runs the options engine; keeps the URL in step so results can be shared. */
export function usePlanner(handle: DatasetHandle | null, me: GeoPos | null, now: EpochSec) {
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setToState] = useState<Place | null>(null);
  const [radius, setRadius] = useState<Radius>(DEFAULT_RADIUS);
  const [sort, setSort] = useState<Sort>('leave');
  const [mode, setMode] = useState<'plan' | 'options'>('plan');
  const [home, setHomeState] = useState<Place | null>(null);
  const [recents, setRecents] = useState<Place[]>([]);
  const [run, setRun] = useState<Run>({ status: 'idle', result: null, error: null, retained: false });
  const [stableMe, setStableMe] = useState<GeoPos | null>(null);
  const hydrated = useRef(false);
  const nowRef = useRef(now);
  nowRef.current = now;

  // Restore state from the URL and local storage once the timetable is known (station links need it).
  useEffect(() => {
    if (!handle || hydrated.current) return;
    hydrated.current = true;
    setHomeState(loadHome());
    setRecents(loadRecents());
    const ds = handle.ds;
    const resolve = (r: PlaceRef | 'me' | null): Place | null => {
      if (!r || r === 'me') return null;
      if (r.kind === 'point') return { label: r.label, lat: r.lat, lon: r.lon };
      const idx = ds.stationById.get(r.id);
      const st = idx === undefined ? undefined : ds.stations[idx];
      return st ? { label: r.label === 'Stop' ? st.name : r.label, lat: st.lat, lon: st.lon, stationId: st.id } : null;
    };
    const u = parseUrlState(window.location.search);
    setFrom(resolve(u.from));
    const dest = resolve(u.to);
    setToState(dest);
    setRadius(u.radius);
    setSort(u.sort);
    if (dest) setMode('options');
  }, [handle]);

  useEffect(() => {
    if (!hydrated.current) return;
    const ref = (p: Place): PlaceRef => (p.stationId ? { kind: 'station', id: p.stationId, label: p.label } : { kind: 'point', lat: p.lat, lon: p.lon, label: p.label });
    const search = toSearch({ from: from ? ref(from) : 'me', to: to ? ref(to) : null, radius, sort });
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}`);
  }, [from, to, radius, sort, handle]);

  // Moving a few metres must not recompute everything.
  useEffect(() => {
    if (me) setStableMe((prev) => (!prev || distanceM(prev.lat, prev.lon, me.lat, me.lon) > 40 ? me : prev));
  }, [me]);

  const origin: Origin | null = useMemo(() => {
    if (!handle) return null;
    if (from?.stationId) {
      const idx = handle.ds.stationById.get(from.stationId);
      if (idx !== undefined) return { kind: 'station', station: idx };
    }
    const p = from ?? stableMe;
    return p ? { kind: 'point', lat: p.lat, lon: p.lon } : null;
  }, [handle, from, stableMe]);

  const queryKey = `${origin ? (origin.kind === 'station' ? `s${origin.station}` : `${origin.lat.toFixed(4)},${origin.lon.toFixed(4)}`) : '-'}|${placeKey(to)}|${radius}`;
  const lastKey = useRef(queryKey);
  const tick = Math.floor(now / 30);

  useEffect(() => {
    if (!handle || !origin || !to) {
      lastKey.current = queryKey;
      setRun({ status: 'idle', result: null, error: null, retained: false });
      return;
    }
    let alive = true;
    if (lastKey.current !== queryKey) {
      lastKey.current = queryKey;
      setRun({ status: 'loading', result: null, error: null, retained: false });
    }
    findOptions(handle.ds, handle.loadTimes, { origin, dest: to, radiusM: radius, now: nowRef.current }).then(
      (result) => alive && setRun({ status: 'ready', result, error: null, retained: false }),
      (e: unknown) => alive && setRun((r) => ({ status: r.result ? 'ready' : 'error', result: r.result, error: e instanceof Error ? e.message : String(e), retained: !!r.result })),
    );
    return () => {
      alive = false;
    };
  }, [handle, queryKey, tick]);

  const setTo = useCallback((p: Place) => {
    setToState(p);
    setRecents(saveRecent(p));
    setMode('options');
  }, []);
  const toggleHome = useCallback(() => {
    if (!to) return;
    const next = home && placeKey(home) === placeKey(to) ? null : to;
    saveHome(next);
    setHomeState(next);
  }, [to, home]);

  return {
    from, setFrom, to, setTo, radius, setRadius, sort, setSort, mode, setMode, home, recents, toggleHome,
    origin, originPoint: from ?? stableMe, run, isHome: !!home && !!to && placeKey(home) === placeKey(to),
  };
}
