# NearStop

Which lines leave near me and also stop close to where I am going, and is my bus really coming?
A phone-first web app for Erlangen, Fürth and Nürnberg. Free open data only, no accounts, no database.

> **Status: built, not yet run against the real feed.** Phase 0 (see below) decides whether the live labels can ship.
> `docs/demo.gif` is a placeholder: record it on your phone after the first deploy.

## The problem

I live in Buckenhof and study at the FAU Technische Fakultät. Two things kept going wrong at the bus stop.

1. **Navigation apps show the best route, not the other lines.** A bus that passes a stop near my destination was often not offered.
2. **I could not tell which stop was mine.** Around the campus 4 to 7 stops sit within 600 m, many signs have no number, the next stop is close, and DB Navigator says "Steig 5" where the sign says nothing. It was dark, cold and I was lost.

So the app answers four questions, in this order of importance: where exactly do I stand and walk, which way does the bus run, will it really come, and which other line gets me there.

## What it does

- **Options.** Up to 5 cards, then "show more". Each card: line and direction, the stop to board at (with distance and walking minutes), the stop to get off at and its straight-line distance to the destination, ride time, and the next three departures. Radius chips 200, 400 and 800 m. Sort by leaving soonest or shortest final walk.
- **Stop identification.** Letters A, B, C on map pins and list rows, nearest first. The data's platform number appears only if the data has one. Stops are never merged: pins that would overlap are spread apart and marked approximate. The card says when the same bus also calls at another stop near you.
- **Finding the stop.** Distance and direction from you (a live arrow if the phone's compass works), the direction the buses run at that stop, and a link that opens Google Maps walking to that exact pin.
- **Stop sheet.** Tap any stop: every line that leaves from it, the next buses, and a tick or cross for "gets you near your destination". This is the paper under the sign, on the phone, and it judges a bus you see arriving that no app suggested.
- **Trust labels.** Every time carries one.

  | State | Label |
  | --- | --- |
  | Live, on time or late | check icon, "Live, +3 min" |
  | Cancelled | cross icon, "Cancelled (Ausfall)" |
  | No live data for this trip | hollow circle, "Timetable only" |
  | Feed older than 2 minutes or down | everything becomes "Timetable only", plus a banner |

  The rule: no live information never means on time. Status bar on every screen: "Live feed OK, 8 s ago".
- **At night.** Dark theme (auto, dark, light), large type, 44 px tap targets, no meaning by colour alone, one-tap Home.
- **Shareable state.** `?from=&to=&r=400` in the URL. Recent places and Home stay in the browser.

## How it works

```mermaid
flowchart LR
  subgraph Nightly["GitHub Actions, nightly"]
    G["gtfs.de timetable zips"] --> B["build-data: crop, patterns, service masks, shapes"]
    B --> D[("public/data JSON shards")]
    D --> V["Vercel deploy"]
  end
  subgraph Phone["Browser"]
    D --> E["options engine"]
    E --> UI["Plan, Options, Trip, Stop screens"]
    UI --> M["MapLibre + OpenFreeMap tiles"]
  end
  RT["gtfs.de realtime-free.pb"] --> L["/api/live: decode, cache about 10 s"]
  L --> UI
  UI --> GEO["/api/geocode: Nominatim, on submit only"]
```

- **Timetable data.** The nightly build streams the gtfs.de zips, crops to a bounding box, and writes one *pattern* per unique ordered stop sequence per line and direction. Trips are stored once per pattern as a start time, a timing profile and a 15-day service mask, so calendars and exceptions are resolved at build time and times past 24:00 just work. The demo network is 14 KB. The build fails if the data would exceed `MAX_DATA_MB`.
- **Options engine** (`src/utils/engine.ts`, runs in the browser). Boarding stops are those within 300 m of the start. For every pattern through them it takes the later stop closest to the destination within the radius. It skips stops where boarding or alighting is not allowed, and rides that do not bring you closer. If one bus calls at several stops near you it picks the nearest one you can still catch.
- **Live overlay** (`src/server/live.ts`). The browser asks `/api/live` only about the trips on screen. The function decodes `realtime-free.pb`, keeps one download for about 10 seconds, sends `If-None-Match` so an unchanged feed costs a 304, and never returns data older than 2 minutes. Delays carry forward from earlier stops, as GTFS-RT defines.
- **Decision worth knowing:** GTFS-RT is proto2, and the protobuf library returns `0` for a field that is not on the wire. A missing delay would have shown as "on time". The server reads field presence from the object's own properties; a test pins this.

## Honest limits

- **Unverified data coverage.** I could not reach gtfs.de from where this was built. Whether the free feed covers your RE, S1 and buses, shows cancellations and uses trip ids that match the timetable is what Phase 0 measures.
- **Update rhythm.** The plan assumed 10 seconds. One third-party source says the feed is rebuilt once a minute. `npm run phase0 -- --cadence` measures it; the 2-minute rule works either way.
- **Known data issue.** Public issue trackers report that Germany-wide data sometimes puts a trip on the stop of the opposite direction. The app can only be as precise as the data. Check your stops with `npm run data:stops`, and correct them in `data/stop-overrides.json`.
- **Positions.** Phone GPS is often 10 to 30 m off. The guide never says "you are at this stop" unless accuracy is 30 m or better.
- **No routing.** Distances are straight lines. Walking time is straight line times 1.3 at 80 m per minute. Transfers, tickets and live vehicle positions are not in v1.
- **Beta feed.** The live feed is beta with no guarantees. The status bar and the timetable-only fallback handle it vanishing.

## Run it

Needs Node 22.

```bash
npm install
npm run data:fixture     # demo network, no download. Shows a banner: not a real timetable
npm run dev              # http://localhost:3000
npm run check            # typecheck and 69 tests
```

`npm install`, `dev` and `build` also copy MapLibre's worker files into `public/` (`scripts/copy-maplibre.mjs`, git-ignored), and `MapView` points MapLibre at them with `setWorkerUrl`. With the bundler's default worker location the map stayed blank on a real phone; this fixed it. The exact cause was not pinned down.

Real data (needs the network, a few minutes, writes `public/data`):

```bash
npm run data:build
npm run data:inspect -- S1                    # ordered stops, to compare with the official line map
npm run data:stops -- "Technische Fakultät"   # every stop point: number, position, lines, direction
npm run query -- --from "49.62,11.03" --to "Erlangen Hbf" -r 400 --live
```

Correct a stop for your own use in `data/stop-overrides.json`, then rebuild:

```json
{ "overrides": [{ "id": "de:09562:...", "lat": 49.5731, "lon": 11.0302, "platform": "B", "note": "north side, towards Bruck" }] }
```

## Phase 0, the gate

```bash
npm run phase0 -- --lines RE,S1 --names "Technische Fakultät,Erlangen Süd" --cadence
```

It prints the feed size and age, cancelled trips, how many live trip ids exist in the timetable, live trips per line in your area with sample times to compare against the station screen, and whether your stop points have numbers and their own coordinates. Pass: ids match 95 % or more, your lines have live trips, samples match the screen within about a minute. Write the result in `docs/phase0-result.md`. Fail: stop, or ship scheduled-only as a portfolio piece.

## Deploy

1. Create a Vercel project (Hobby is enough) and link it once with `npx vercel link`.
2. In the GitHub repo add the secrets `VERCEL_TOKEN` (Vercel, Account Settings, Tokens), `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` (both in `.vercel/project.json` after the link). These three are required. If you run the Vercel CLI commands from your own machine, they must also be in `.env.local`.
3. Do not connect Vercel's Git integration; `vercel.json` switches it off because the site needs the data built in the workflow.
4. Run the workflow `nightly data and deploy` once by hand. It then runs every night at 02:17 UTC and on each push to `main`. If a feed has expired the build fails and the previous deployment stays up.
5. Address search is off until you set `GEOCODER_USER_AGENT` (see the policy below).
6. If the map is blank after deploy, set `CSP_REPORT_ONLY=1`, redeploy, and read the console.

## Configuration

See `.env.example`. App settings are optional; the three Vercel values for deploying are not.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GTFS_RT_URL` | gtfs.de `realtime-free.pb` | Live feed |
| `LIVE_CACHE_TTL_S` | 10 | How long one download is reused |
| `GEOCODER_USER_AGENT` | unset | Turns address search on. Use a real contact |
| `GEOCODER_URL` | public Nominatim | Switch geocoder without a code change |
| `NEXT_PUBLIC_MAP_STYLE_LIGHT/DARK` | OpenFreeMap positron and dark | Map styles |
| `GTFS_SOURCES`, `BBOX`, `DAYS`, `MAX_DATA_MB` | gtfs.de rv and nv, Nürnberg area, 15, 50 | Data build |

## Tests

69 tests: CSV streaming, calendars and exceptions, the whole build on a synthetic network, the options engine (after-midnight trips, tomorrow, no-alight flags, nearest stop), the live decoder, trust labels and feed age, URL state, search, bearing and compass math, and the full UI flow in jsdom with the map mocked. The map itself, the compass and the service worker need a check on a real phone.

## Credits and policies

- **Timetable:** GTFS.de (https://gtfs.de), built from DELFI e.V. data, CC BY 4.0. Shapes may derive from OpenStreetMap, ODbL. The build writes `public/data/ATTRIBUTION.txt`.
- **Live status:** GTFS.de realtime feed. The plan records CC BY-SA 4.0; confirm on the gtfs.de page before launch. `/api/live` answers are adapted data and carry the attribution.
- **Fallback timetable:** VGN's own open data (`http://www.vgn.de/opendata/GTFS.zip`), attribution "VGN, Verkehrsverbund Großraum Nürnberg GmbH". Its trip ids do not match the gtfs.de live feed.
- **Map:** (c) OpenStreetMap contributors, OpenFreeMap, OpenMapTiles. OpenFreeMap is a free public service offered as is; keep the style URLs swappable.
- **Address search: read the Nominatim usage policy** (https://operations.osmfoundation.org/policies/nominatim/). The limit of 1 request per second applies to the whole app, not per user. No search-as-you-type, results are cached, the app identifies itself, and the server can be swapped by environment variable. This repo routes searches through `/api/geocode`, which enforces this on one instance, and stays off until you set `GEOCODER_USER_AGENT`. Using the public server is your informed decision and your responsibility.
- **Font:** Atkinson Hyperlegible Next, self-hosted through Fontsource, SIL Open Font License.
- **An alternative live source** if the gtfs.de free feed lacks your buses: VAG publishes an open departures API for the VGN area (see opendata.vag.de). Not built here.

## With live vehicle positions

The stop sheet could show the bus approaching on the map instead of only a time, and "your bus is 2 stops away" could replace the departure clock. No free source for positions was found, so v1 does not pretend.
