import type { LiveAlert } from '@/types/api/live';
import type { Departure, Option, Radius, Sort, StopLine } from '@/types/models/options';
import type { AddressHit } from '@/services/geocoder';
import type { StationHit } from '@/utils/search';
import type { Mode, Route, Stop } from '@/types/models/timetable';
import type { EpochSec, LatLon } from '@/types/shared/primitives';
import type { FeedState, Trust } from '@/utils/trust';
import type { TripStopRow } from '@/utils/trip-stops';

export type Snap = 'peek' | 'half' | 'full';
export type Theme = 'auto' | 'dark' | 'light';

export interface Place extends LatLon {
  label: string;
  /** Set when the place is a picked stop, so every platform of that station can be used. */
  stationId?: string;
}
export interface GeoPos extends LatLon {
  accuracy: number;
}
export type GeoStatus = 'idle' | 'locating' | 'ok' | 'denied' | 'unavailable';

export interface CardDeparture {
  dep: Departure;
  trust: Trust;
  /** Scheduled time plus live delay. */
  actual: EpochSec;
}
export interface CardStop {
  stop: Stop;
  letter: string;
  distM: number;
  platform: string | null;
}
export interface CardVM {
  option: Option;
  route: Route;
  board: CardStop;
  alight: Stop;
  also: CardStop[];
  deps: CardDeparture[];
  alertCount: number;
}

export interface StopLineVM {
  line: StopLine;
  route: Route;
  deps: CardDeparture[];
  /** Name of the stop to get off at, when the line gets you near the destination. */
  alightName: string | null;
}

export type Overlay = { kind: 'detail'; key: string; tripId: string; date: string } | { kind: 'stop'; stop: number } | null;

export interface MapStop {
  stop: number;
  /** Boarding stops get a letter pin; the stop to get off at gets a down-arrow pin. */
  kind: 'board' | 'alight';
  letter: string;
  at: LatLon;
  moved: boolean;
  active: boolean;
  /** Direction the buses travel at this stop (compass degrees), when one direction is known. */
  bearing: number | null;
}

export interface MapViewProps {
  dark: boolean;
  /** Size of the bottom sheet, so the map buttons can sit above it. */
  snap: Snap;
  me: GeoPos | null;
  heading: number | null;
  compassOn: boolean;
  dest: Place | null;
  radiusM: number | null;
  stops: MapStop[];
  line: { coords: [number, number][]; color: string } | null;
  fit: { points: LatLon[]; key: string; padBottom: number } | null;
  pickMode: boolean;
  onPick: (lat: number, lon: number) => void;
  onStopTap: (stop: number) => void;
  onToggleCompass: () => void;
  onLocate: () => void;
  onError: (message: string) => void;
}

export interface SheetProps {
  snap: Snap;
  onSnap: (s: Snap) => void;
  label: string;
  children: React.ReactNode;
}

export interface StatusBarProps {
  feed: FeedState;
  notices: { id: string; tone: 'warn' | 'info'; text: string }[];
  onAbout: () => void;
}

export interface LineBadgeProps {
  route: Route;
  size?: 'md' | 'lg';
}
export interface TrustLabelProps {
  trust: Trust;
}
export interface StopPinProps {
  letter: string;
  approx?: boolean;
}

export interface AddressState {
  status: 'idle' | 'loading' | 'done';
  hits: AddressHit[];
  message: string | null;
}

export interface PlaceFieldProps {
  label: string;
  value: Place | null;
  placeholder: string;
  /** Offers "My location" (used by the From field). */
  allowMe?: boolean;
  isMe?: boolean;
  search: (query: string) => StationHit[];
  onPick: (p: Place) => void;
  onMe?: () => void;
  recents: Place[];
}

export interface PlanPanelProps {
  from: Place | null;
  fromIsMe: boolean;
  to: Place | null;
  near: LatLon | null;
  search: (query: string) => StationHit[];
  home: Place | null;
  recents: Place[];
  nearbyStops: NearbyStopVM[];
  geoStatus: GeoStatus;
  pickMode: boolean;
  onFrom: (p: Place) => void;
  onFromMe: () => void;
  onTo: (p: Place) => void;
  onPickMode: (on: boolean) => void;
  onLocate: () => void;
  onStop: (stop: number) => void;
}

export interface NearbyStopVM {
  stop: Stop;
  letter: string;
  distM: number;
  bearing: number;
  platform: string | null;
  lines: { route: Route; headsign: string }[];
  more: number;
}

export interface OptionsPanelProps {
  to: Place;
  isHome: boolean;
  radius: Radius;
  sort: Sort;
  cards: CardVM[];
  alerts: LiveAlert[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  boardingStops: number;
  expired: boolean;
  retained: boolean;
  needsLocation: boolean;
  onRadius: (r: Radius) => void;
  onSort: (s: Sort) => void;
  onChange: () => void;
  onToggleHome: () => void;
  onOpen: (card: CardVM, dep: CardDeparture) => void;
  onStop: (stop: number) => void;
  onLocate: () => void;
}

export interface OptionCardProps {
  card: CardVM;
  onOpen: (dep: CardDeparture) => void;
  onStop: (stop: number) => void;
}

export interface StopGuideProps {
  stop: Stop;
  letter: string;
  /** Mode of the line shown, so a platform reads "Gleis 2" for trains and "Steig 2" for buses. */
  mode: Mode | null;
  me: GeoPos | null;
  heading: number | null;
  /** Compass bearing buses travel at this stop, when known. */
  travelBearing: number | null;
  approx: boolean;
  onLocate: () => void;
}

export interface TripDetailProps {
  card: CardVM;
  dep: CardDeparture;
  rows: (TripStopRow & { letter: string | null; trust: Trust })[];
  dest: Place;
  radiusM: number;
  guide: StopGuideProps;
  onBack: () => void;
  onStop: (stop: number) => void;
}

export interface StopSheetProps {
  stop: Stop;
  guide: StopGuideProps;
  lines: StopLineVM[];
  status: 'loading' | 'ready' | 'error';
  dest: Place | null;
  now: EpochSec;
  onBack: () => void;
}

export interface AboutPanelProps {
  /** Null while the timetable is still loading. */
  validUntil: string | null;
  synthetic: boolean;
  sources: { name: string; attribution: string }[];
  theme: Theme;
  onTheme: (t: Theme) => void;
  onClose: () => void;
}
