/** Service date as YYYYMMDD. */
export type Ymd = string;
/** Seconds since the Unix epoch. */
export type EpochSec = number;
export interface LatLon {
  lat: number;
  lon: number;
}
/** lonMin, latMin, lonMax, latMax */
export type Bbox = [lonMin: number, latMin: number, lonMax: number, latMax: number];
