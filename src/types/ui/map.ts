import type { Map as MlMap, Marker } from 'maplibre-gl';

export type Ml = typeof import('maplibre-gl');

/** What the map component keeps between renders: the map, its markers and whether the style has finished loading. */
export interface MapState {
  map: MlMap;
  ml: Ml;
  ready: boolean;
  styleDark: boolean;
  pins: Marker[];
  dest: Marker | null;
  me: { marker: Marker; el: HTMLElement } | null;
}
