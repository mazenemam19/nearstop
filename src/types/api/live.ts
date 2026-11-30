import type { Ymd } from '@/types/shared/primitives';

export interface LiveRequest {
  trips: { id: string; date: Ymd }[];
  routes: string[];
}

/** stop id, arrival delay s, departure delay s, schedule relationship (1 = skipped, 2 = no data), arrival epoch s, departure epoch s */
export type LiveStopUpdate = [
  stopId: string,
  arrDelay: number | null,
  depDelay: number | null,
  rel: number,
  arrTime: number | null,
  depTime: number | null,
];

export interface LiveTrip {
  cancelled: boolean;
  /** When the producer last updated this trip (epoch s). */
  ts: number | null;
  /** Trip-level delay, if the feed gives one. */
  delay: number | null;
  stops: LiveStopUpdate[];
}

export interface LiveAlert {
  id: string;
  header: string;
  text: string;
  effect: string;
  routes: string[];
}

export interface LiveFeedInfo {
  ok: boolean;
  /** Age of the feed's own timestamp at response time; null if there is no data at all. */
  ageSec: number | null;
  /** False when the feed has no header timestamp and the age is only the time since we downloaded it. */
  tsKnown: boolean;
  error?: string;
}

export interface LiveResponse {
  feed: LiveFeedInfo;
  serverTime: number;
  /** Keyed by `${tripId}|${date}`. Trips the feed does not know are absent. */
  trips: Record<string, LiveTrip>;
  alerts: LiveAlert[];
  attribution: string;
}
