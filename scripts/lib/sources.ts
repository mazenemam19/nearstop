/** Free timetable feeds. gtfs.de is built from DELFI data and is what the live feed's trip ids are meant to match. */
export const DEFAULT_SOURCES = ['https://download.gtfs.de/germany/rv_free/latest.zip', 'https://download.gtfs.de/germany/nv_free/latest.zip'];
export const DEFAULT_FEED = 'https://realtime.gtfs.de/realtime-free.pb';
export const ATTRIBUTION = 'GTFS.de / DELFI e.V., CC BY 4.0. Shapes may derive from OpenStreetMap (ODbL).';
/** Fallback if gtfs.de is unavailable (VGN's own open timetable; its trip ids will NOT match the live feed). */
export const VGN_FALLBACK = 'http://www.vgn.de/opendata/GTFS.zip';
