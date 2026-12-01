'use client';

import { useEffect, useRef } from 'react';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import Icon from '@/components/Icon/Icon';
import { DEFAULT_CENTER } from '@/constants/app';
import type { MapStop, MapViewProps } from '@/types/ui/components';
import type { Ml, MapState } from '@/types/ui/map';
import { circlePolygon } from '@/utils/geo';
import s from './MapView.module.css';

// Free vector tiles from OpenFreeMap (no key). Both styles can be swapped with env vars if the host ever changes its terms.
const STYLE_LIGHT = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || 'https://tiles.openfreemap.org/styles/positron';
const STYLE_DARK = process.env.NEXT_PUBLIC_MAP_STYLE_DARK || 'https://tiles.openfreemap.org/styles/dark';
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const polygon = (ring: [number, number][]): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } });
const ACCENT = '#2f6bf0';

function addLayers(map: MlMap) {
  for (const id of ['radius', 'acc', 'line']) map.addSource(id, { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'radius-fill', type: 'fill', source: 'radius', paint: { 'fill-color': ACCENT, 'fill-opacity': 0.12 } });
  map.addLayer({ id: 'radius-line', type: 'line', source: 'radius', paint: { 'line-color': ACCENT, 'line-width': 2, 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'acc-fill', type: 'fill', source: 'acc', paint: { 'fill-color': ACCENT, 'fill-opacity': 0.16 } });
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const;
  map.addLayer({ id: 'line-casing', type: 'line', source: 'line', layout, paint: { 'line-color': '#ffffff', 'line-width': 10, 'line-opacity': 0.9 } });
  map.addLayer({ id: 'line', type: 'line', source: 'line', layout, paint: { 'line-color': ACCENT, 'line-width': 5 } });
}

/** DOM markers keep the letters crisp and tappable. Pin text is set with textContent, never as HTML. */
function pinElement(stop: MapStop, onTap: (stop: number) => void): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = [s.pin, stop.kind === 'alight' ? s.alight : '', stop.active ? s.active : '', stop.moved ? s.moved : ''].filter(Boolean).join(' ');
  el.textContent = stop.kind === 'alight' ? '↓' : stop.letter;
  el.setAttribute('aria-label', stop.kind === 'alight' ? 'Get off here' : `Stop ${stop.letter}${stop.moved ? ', position approximate' : ''}`);
  if (stop.bearing !== null) {
    const arrow = document.createElement('span');
    arrow.className = s.arrow;
    arrow.style.setProperty('--rot', `${Math.round(stop.bearing)}deg`);
    el.append(arrow);
  }
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onTap(stop.stop);
  });
  return el;
}

export default function MapView(p: MapViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<MapState | null>(null);
  const latest = useRef(p);
  latest.current = p;
  const overlaysRef = useRef<() => void>(() => {});
  const meRef = useRef<() => void>(() => {});
  const fitRef = useRef<() => void>(() => {});

  overlaysRef.current = () => {
    const x = st.current;
    if (!x?.ready) return;
    const c = latest.current;
    const set = (id: string, data: GeoJSON.GeoJSON) => (x.map.getSource(id) as GeoJSONSource | undefined)?.setData(data);
    set('radius', c.dest && c.radiusM ? polygon(circlePolygon(c.dest.lat, c.dest.lon, c.radiusM)) : EMPTY);
    set('line', c.line ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c.line.coords } } : EMPTY);
    if (x.map.getLayer('line')) {
      x.map.setPaintProperty('line', 'line-color', c.line?.color ?? ACCENT);
      x.map.setPaintProperty('line-casing', 'line-color', c.dark ? '#0b0e13' : '#ffffff');
    }
    x.pins.forEach((m) => m.remove());
    x.pins = c.stops.map((stop) => new x.ml.Marker({ element: pinElement(stop, c.onStopTap) }).setLngLat([stop.at.lon, stop.at.lat]).addTo(x.map));
    x.dest?.remove();
    x.dest = null;
    if (c.dest) {
      const el = document.createElement('div');
      el.className = s.dest;
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', `Destination: ${c.dest.label}`);
      x.dest = new x.ml.Marker({ element: el }).setLngLat([c.dest.lon, c.dest.lat]).addTo(x.map);
    }
  };

  meRef.current = () => {
    const x = st.current;
    if (!x?.ready) return;
    const c = latest.current;
    (x.map.getSource('acc') as GeoJSONSource | undefined)?.setData(c.me ? polygon(circlePolygon(c.me.lat, c.me.lon, Math.min(c.me.accuracy, 150), 32)) : EMPTY);
    if (!c.me) {
      x.me?.marker.remove();
      x.me = null;
      return;
    }
    if (!x.me) {
      const el = document.createElement('div');
      el.className = s.me;
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', 'Your position');
      const cone = document.createElement('span');
      cone.className = s.cone;
      el.append(cone);
      x.me = { el, marker: new x.ml.Marker({ element: el }).setLngLat([c.me.lon, c.me.lat]).addTo(x.map) };
    } else x.me.marker.setLngLat([c.me.lon, c.me.lat]);
    x.me.el.style.setProperty('--rot', `${c.heading ?? 0}deg`);
    x.me.el.dataset.heading = c.heading === null ? 'no' : 'yes';
  };

  // "Centre on me": move now if a position is known, otherwise as soon as one arrives.
  const wantCenter = useRef(false);
  const centerOnMe = () => {
    const x = st.current;
    const me = latest.current.me;
    if (!x?.ready || !me) {
      wantCenter.current = true;
      return;
    }
    wantCenter.current = false;
    const ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500;
    x.map.easeTo({ center: [me.lon, me.lat], zoom: Math.max(x.map.getZoom(), 16.5), duration: ms });
  };

  fitRef.current = () => {
    const x = st.current;
    const f = latest.current.fit;
    if (!x?.ready || !f || f.points.length === 0) return;
    const ms = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500;
    if (f.points.length === 1) {
      x.map.easeTo({ center: [f.points[0]!.lon, f.points[0]!.lat], zoom: 16.5, duration: ms });
      return;
    }
    const b = new x.ml.LngLatBounds();
    f.points.forEach((pt) => b.extend([pt.lon, pt.lat]));
    x.map.fitBounds(b, { padding: { top: 120, bottom: f.padBottom + 24, left: 40, right: 40 }, maxZoom: 17.5, duration: ms });
  };

  // Create the map once, on the client only.
  useEffect(() => {
    let cancelled = false;
    let map: MlMap | null = null;
    (async () => {
      try {
        const mod = await import('maplibre-gl');
        const ml: Ml = (mod as unknown as { default?: Ml }).default ?? mod;
        // The worker is served from /public (copied by scripts/copy-maplibre.mjs): the bundler's default location left the map blank on a phone.
        ml.setWorkerUrl(`/maplibre-gl-worker.mjs?v=${ml.getVersion()}`);
        if (cancelled || !box.current) return;
        const dark = latest.current.dark;
        map = new ml.Map({ container: box.current, style: dark ? STYLE_DARK : STYLE_LIGHT, center: DEFAULT_CENTER, zoom: 12, attributionControl: { compact: true } });
        const state: MapState = { map, ml, ready: false, styleDark: dark, pins: [], dest: null, me: null };
        st.current = state;
        map.on('style.load', () => {
          addLayers(map!);
          state.ready = true;
          overlaysRef.current();
          meRef.current();
          fitRef.current();
          if (wantCenter.current) centerOnMe();
        });
        map.on('click', (e) => {
          if (latest.current.pickMode) latest.current.onPick(e.lngLat.lat, e.lngLat.lng);
        });
        // MapLibre 6 reports a missing WebGL 2 through the error event instead of throwing. Tile errors are ignored.
        map.on('error', (e) => {
          if (/webgl/i.test(String(e.error?.message ?? ''))) latest.current.onError('The map needs WebGL 2, which this browser does not provide. The lists still work.');
        });
      } catch {
        latest.current.onError('The map needs WebGL, which this browser does not provide. The lists still work.');
      }
    })();
    return () => {
      cancelled = true;
      st.current = null;
      map?.remove();
    };
  }, []);

  useEffect(() => overlaysRef.current(), [p.stops, p.dest, p.radiusM, p.line, p.dark]);
  useEffect(() => meRef.current(), [p.me?.lat, p.me?.lon, p.me?.accuracy, p.heading]);
  useEffect(() => fitRef.current(), [p.fit?.key]);
  useEffect(() => {
    if (wantCenter.current && p.me) centerOnMe();
  }, [p.me?.lat, p.me?.lon]);

  useEffect(() => {
    const x = st.current;
    if (!x || x.styleDark === p.dark) return;
    x.styleDark = p.dark;
    x.ready = false;
    x.map.setStyle(p.dark ? STYLE_DARK : STYLE_LIGHT);
  }, [p.dark]);

  // Heading-up: with the compass on, the top of the map is the way you face, so left and right match the street.
  useEffect(() => {
    const x = st.current;
    if (!x) return;
    if (p.compassOn && p.heading !== null) x.map.rotateTo(p.heading, { duration: 160 });
    else if (!p.compassOn && Math.abs(x.map.getBearing()) > 0.5) x.map.rotateTo(0, { duration: 250 });
  }, [p.compassOn, p.heading]);

  return (
    <div className={s.wrap} data-snap={p.snap}>
      <div ref={box} className={s.map} data-pick={String(p.pickMode)} role="application" aria-label="Map" />
      <div className={s.controls}>
        <button
          type="button"
          className={s.ctrl}
          onClick={() => {
            p.onLocate();
            centerOnMe();
          }}
          aria-label="Centre the map on my location"
        >
          <Icon name="locate" />
        </button>
        <button
          type="button"
          className={s.ctrl}
          aria-pressed={p.compassOn}
          onClick={p.onToggleCompass}
          aria-label={p.compassOn ? 'Stop turning the map with my compass' : 'Turn the map with my compass'}
        >
          <Icon name="compass" />
        </button>
      </div>
    </div>
  );
}
