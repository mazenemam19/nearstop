'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AboutPanel from '@/components/AboutPanel/AboutPanel';
import MapView from '@/components/MapView/MapView';
import OptionsPanel from '@/components/OptionsPanel/OptionsPanel';
import PlanPanel from '@/components/PlanPanel/PlanPanel';
import Sheet from '@/components/Sheet/Sheet';
import StatusBar from '@/components/StatusBar/StatusBar';
import StopSheet from '@/components/StopSheet/StopSheet';
import TripDetail from '@/components/TripDetail/TripDetail';
import { requestCompass, useHeading } from '@/hooks/useHeading';
import { useDataset } from '@/hooks/useDataset';
import { useGeolocation } from '@/hooks/useGeolocation';
import { useLiveFeed } from '@/hooks/useLiveFeed';
import { useNow } from '@/hooks/useNow';
import { useOnline } from '@/hooks/useOnline';
import { usePlanner } from '@/hooks/usePlanner';
import { useShape } from '@/hooks/useShape';
import { useStopLines } from '@/hooks/useStopLines';
import { useTheme } from '@/hooks/useTheme';
import type { LatLon } from '@/types/shared/primitives';
import type { MapStop, Overlay, Place, Snap, StatusBarProps, StopGuideProps } from '@/types/ui/components';
import { buildCards, buildStopLines, liveRequestFor, nearbyStops, travelBearing, tripGeometry } from '@/utils/cards';
import { distanceM } from '@/utils/geo';
import { buildMapStops, type PinSpec } from '@/utils/map-stops';
import { searchStations } from '@/utils/search';
import { stopLetters, stopLines } from '@/utils/stops';
import { berlinParts, formatDate } from '@/utils/time';
import { buildTripStops } from '@/utils/trip-stops';
import { feedIsLive, feedProblem, trustAt } from '@/utils/trust';
import s from './App.module.css';

const padFor = (snap: Snap) => (snap === 'peek' ? 170 : snap === 'half' ? window.innerHeight * 0.52 : window.innerHeight * 0.9);
const r4 = (n: number | undefined) => (n === undefined ? '-' : n.toFixed(4));

export default function App() {
  const online = useOnline();
  const nowSec = useNow(5000);
  const { theme, setTheme, dark } = useTheme();
  const data = useDataset();
  const handle = data.handle;
  const ds = handle?.ds ?? null;

  const [overlay, setOverlay] = useState<Overlay>(null);
  const overlayRef = useRef<Overlay>(null);
  overlayRef.current = overlay;
  const [aboutOpen, setAboutOpen] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [snap, setSnap] = useState<Snap>('half');
  const [compassOn, setCompassOn] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [compassNote, setCompassNote] = useState<string | null>(null);

  const geo = useGeolocation(overlay !== null);
  const me = geo.pos;
  const heading = useHeading(overlay !== null || compassOn);
  const headingRef = useRef(heading);
  headingRef.current = heading;
  const planner = usePlanner(handle, me, nowSec);
  const { run, to } = planner;
  const result = run.result;

  // A compass button that does nothing is worse than none: if no reading arrives, switch it off and say why.
  useEffect(() => {
    if (!compassOn) return;
    setCompassNote(null);
    const t = setTimeout(() => {
      if (headingRef.current !== null) return;
      setCompassOn(false);
      setCompassNote('No compass reading from this phone, so the map stays north-up. If you expect one, allow Motion sensors for this site in the browser settings.');
    }, 2500);
    return () => clearTimeout(t);
  }, [compassOn]);

  // Ask for the position shortly after load; the browser shows its own prompt.
  const { locate } = geo;
  useEffect(() => {
    const t = setTimeout(locate, 600);
    return () => clearTimeout(t);
  }, [locate]);

  // Stop and trip detail sit on top of the options. Back (the phone's too) closes them.
  const openOverlay = useCallback((o: NonNullable<Overlay>) => {
    if (!overlayRef.current) window.history.pushState({ ns: 1 }, '');
    setOverlay(o);
    setSnap('half');
  }, []);
  const closeOverlay = useCallback(() => {
    if (window.history.state?.ns === 1) window.history.back();
    else setOverlay(null);
  }, []);
  useEffect(() => {
    const onPop = () => setOverlay(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const stopIdx = overlay?.kind === 'stop' ? overlay.stop : null;
  const walkToStop = ds && stopIdx !== null && me ? distanceM(me.lat, me.lon, ds.stops[stopIdx]!.lat, ds.stops[stopIdx]!.lon) : 0;
  const stopData = useStopLines(handle, stopIdx, nowSec, to, planner.radius, walkToStop);

  // Live status for exactly the departures on screen.
  const groups = useMemo(
    () => [...(result?.options.map((o) => ({ pattern: o.pattern, deps: o.departures })) ?? []), ...stopData.lines.map((l) => ({ pattern: l.pattern, deps: l.departures }))],
    [result, stopData.lines],
  );
  const liveReq = useMemo(() => (ds ? liveRequestFor(ds, groups) : { trips: [], routes: [] }), [ds, groups]);
  const live = useLiveFeed(liveReq, nowSec, online);
  const feedOk = feedIsLive(live.feed);

  const cards = useMemo(() => (ds && result ? buildCards({ ds, result, live: live.response, feedOk, sort: planner.sort, now: nowSec }) : []), [ds, result, live.response, feedOk, planner.sort, nowSec]);
  const stopLineVMs = useMemo(
    () => (ds ? buildStopLines({ ds, lines: stopData.lines, times: stopData.times, live: live.response, feedOk, now: nowSec, walkM: walkToStop }) : []),
    [ds, stopData.lines, stopData.times, live.response, feedOk, nowSec, walkToStop],
  );

  const detail = useMemo(() => {
    if (!ds || !result || !to || overlay?.kind !== 'detail') return null;
    const card = cards.find((c) => c.option.key === overlay.key);
    const option = card?.option;
    const times = option ? result.times.get(option.pattern) : undefined;
    const dep = option?.departures.find((d) => d.tripId === overlay.tripId && d.date === overlay.date);
    if (!card || !option || !times || !dep) return null;
    const liveTrip = live.response?.trips[`${dep.tripId}|${dep.date}`];
    const geometry = tripGeometry(ds, option.pattern, option.boardPos, dep, times);
    const trust = trustAt(feedOk, liveTrip, geometry, option.boardPos);
    const letters = new Map<number, string>([[card.board.stop.idx, card.board.letter], ...card.also.map((a) => [a.stop.idx, a.letter] as [number, string])]);
    const rows = buildTripStops(ds, option, dep, times, to, planner.radius).map((r) => ({ ...r, letter: letters.get(r.stop) ?? null, trust: trustAt(feedOk, liveTrip, geometry, r.pos) }));
    return { card, dep: { dep, trust, actual: dep.schedDep + (trust.kind === 'live' ? trust.delaySec : 0) }, rows, bearing: travelBearing(ds, option.pattern, option.boardPos) };
  }, [ds, result, to, overlay, cards, live.response, feedOk, planner.radius]);
  const shape = useShape(handle, detail ? detail.card.option.pattern : null);

  const nearPoint: LatLon | null = planner.originPoint ?? me;
  // Rounded coordinates on purpose: a few metres of GPS drift must not rebuild the list.
  const nearby = useMemo(() => (ds && nearPoint ? nearbyStops(ds, nearPoint) : []), [ds, r4(nearPoint?.lat), r4(nearPoint?.lon)]);

  const mapStops: MapStop[] = useMemo(() => {
    if (!ds) return [];
    if (overlay?.kind === 'stop') {
      const sel = ds.stops[overlay.stop]!;
      const ref = me ?? sel;
      const around = ds.stops
        .filter((x) => distanceM(x.lat, x.lon, sel.lat, sel.lon) <= 150 && (x.idx === sel.idx || stopLines(ds, x.idx, 1).length > 0))
        .sort((a, b) => distanceM(ref.lat, ref.lon, a.lat, a.lon) - distanceM(ref.lat, ref.lon, b.lat, b.lon));
      const letters = stopLetters(around.map((x) => x.idx));
      const bearings = stopData.lines.map((l) => travelBearing(ds, l.pattern, l.pos)).filter((b): b is number => b !== null);
      return buildMapStops(ds, around.map((x) => ({ stop: x.idx, kind: 'board', letter: letters.get(x.idx)!, active: x.idx === sel.idx, bearings: x.idx === sel.idx ? bearings : [] })));
    }
    const pins: PinSpec[] = [];
    if (detail) {
      const o = detail.card.option;
      pins.push({ stop: o.board, kind: 'board', letter: detail.card.board.letter, active: true, bearings: detail.bearing === null ? [] : [detail.bearing] });
      for (const a of detail.card.also) pins.push({ stop: a.stop.idx, kind: 'board', letter: a.letter });
      pins.push({ stop: o.alight, kind: 'alight', letter: '↓' });
    } else if (planner.mode === 'options' && to) {
      for (const c of cards) {
        const b = travelBearing(ds, c.option.pattern, c.option.boardPos);
        pins.push({ stop: c.board.stop.idx, kind: 'board', letter: c.board.letter, bearings: b === null ? [] : [b] });
        for (const a of c.also) pins.push({ stop: a.stop.idx, kind: 'board', letter: a.letter });
      }
    } else for (const n of nearby) pins.push({ stop: n.stop.idx, kind: 'board', letter: n.letter });
    // Several cards can board at the same stop: keep one pin and merge the directions.
    const merged = new Map<number, PinSpec>();
    for (const p of pins) {
      const prev = merged.get(p.stop);
      merged.set(p.stop, prev ? { ...prev, bearings: [...(prev.bearings ?? []), ...(p.bearings ?? [])] } : p);
    }
    return buildMapStops(ds, [...merged.values()]);
  }, [ds, overlay, detail, cards, nearby, planner.mode, to, stopData.lines, me?.lat, me?.lon]);

  const fit = useMemo(() => {
    if (!ds) return null;
    const pts: LatLon[] = [];
    const here = planner.originPoint ?? me;
    if (here) pts.push(here);
    let key: string;
    if (overlay?.kind === 'stop') {
      const sel = ds.stops[overlay.stop]!;
      pts.push(sel);
      key = `s${overlay.stop}${me ? 'g' : ''}`;
    } else if (detail && to) {
      for (const m of mapStops) pts.push(m.at);
      pts.push(to);
      key = `d${detail.dep.dep.tripId}`;
    } else if (planner.mode === 'options' && to) {
      for (const m of mapStops) pts.push(m.at);
      pts.push(to);
      key = `o${to.lat}${to.lon}${planner.radius}${cards.length > 0}${here ? 'g' : ''}`;
    } else {
      for (const m of mapStops) pts.push(m.at);
      key = `p${nearby.length}${here ? 'g' : ''}`;
    }
    return { points: pts, key, padBottom: padFor(snap) };
  }, [ds, overlay, detail, to, planner.mode, planner.radius, planner.originPoint, mapStops, cards.length, nearby.length, snap, me ? 1 : 0]);

  const guideFor = (stop: number, letter: string, mode: StopGuideProps['mode'], bearing: number | null): StopGuideProps => ({
    stop: ds!.stops[stop]!,
    letter,
    mode,
    me,
    heading,
    travelBearing: bearing,
    approx: mapStops.some((m) => m.stop === stop && m.moved),
    onLocate: locate,
  });

  const onPick = useCallback(
    (lat: number, lon: number) => {
      if (!ds) return;
      let best: { name: string; d: number } | null = null;
      for (const x of ds.stops) {
        const d = distanceM(lat, lon, x.lat, x.lon);
        if (d <= 250 && (!best || d < best.d)) best = { name: x.name, d };
      }
      planner.setTo({ label: best ? `Near ${best.name}` : 'Map pin', lat, lon });
      setPickMode(false);
      setSnap('half');
    },
    [ds, planner.setTo],
  );
  const togglePick = (on: boolean) => {
    setPickMode(on);
    setSnap(on ? 'peek' : 'half');
  };
  const toggleCompass = async () => {
    if (!compassOn && !(await requestCompass())) return;
    setCompassOn((v) => !v);
  };
  const pickTo = (p: Place) => {
    planner.setTo(p);
    setPickMode(false);
    setSnap('half');
  };

  // Notices under the status bar.
  const today = berlinParts(nowSec).ymd;
  const notices: StatusBarProps['notices'] = [];
  if (ds?.meta.synthetic) notices.push({ id: 'demo', tone: 'warn', text: 'Demo data: a made-up network, not a real timetable.' });
  if (ds && today > ds.meta.validUntil) notices.push({ id: 'expired', tone: 'warn', text: `The timetable ended on ${formatDate(ds.meta.validUntil)}. Times can be wrong.` });
  const problem = feedProblem(live.feed);
  if (problem) notices.push({ id: 'feed', tone: 'info', text: problem });
  if (run.error?.includes('updated')) notices.push({ id: 'version', tone: 'warn', text: 'The timetable was updated. Reload the page to continue.' });
  if (geo.status === 'denied') notices.push({ id: 'geo', tone: 'info', text: 'Location is off for this site. Pick a start stop, or allow location in the browser settings.' });
  if (mapError) notices.push({ id: 'map', tone: 'info', text: mapError });
  if (compassNote) notices.push({ id: 'compass', tone: 'info', text: compassNote });

  if (data.status === 'error') {
    return (
      <main className={s.center}>
        <h1 className={s.title}>NearStop</h1>
        <p>The timetable could not be loaded. Check your connection.</p>
        {process.env.NODE_ENV !== 'production' && <p className={s.dev}>Development: run npm run data:fixture (demo network) or npm run data:build (real data) first.</p>}
        <button type="button" className={s.retry} onClick={data.retry}>
          Try again
        </button>
      </main>
    );
  }

  let panel: React.ReactNode;
  if (!ds || !handle) {
    panel = <p className={s.loading}>Loading the timetable…</p>;
  } else if (overlay?.kind === 'stop') {
    const letter = mapStops.find((m) => m.stop === overlay.stop)?.letter ?? 'A';
    const modes = new Set(stopLineVMs.map((l) => l.route.mode));
    const mode = modes.size === 1 ? [...modes][0]! : null;
    panel = (
      <StopSheet
        stop={ds.stops[overlay.stop]!}
        guide={guideFor(overlay.stop, letter, mode, null)}
        lines={stopLineVMs}
        status={stopData.status}
        dest={to}
        now={nowSec}
        onBack={closeOverlay}
      />
    );
  } else if (detail && to) {
    const o = detail.card.option;
    panel = (
      <TripDetail
        card={detail.card}
        dep={detail.dep}
        rows={detail.rows}
        dest={to}
        radiusM={planner.radius}
        guide={guideFor(o.board, detail.card.board.letter, detail.card.route.mode, detail.bearing)}
        onBack={closeOverlay}
        onStop={(stop) => openOverlay({ kind: 'stop', stop })}
      />
    );
  } else if (planner.mode === 'options' && to) {
    panel = (
      <OptionsPanel
        to={to}
        isHome={planner.isHome}
        radius={planner.radius}
        sort={planner.sort}
        cards={cards}
        alerts={live.response?.alerts ?? []}
        status={run.status}
        boardingStops={result?.boardingStops ?? 1}
        expired={!!result?.expired}
        retained={run.retained}
        needsLocation={planner.origin === null}
        onRadius={planner.setRadius}
        onSort={planner.setSort}
        onChange={() => planner.setMode('plan')}
        onToggleHome={planner.toggleHome}
        onOpen={(card, d) => openOverlay({ kind: 'detail', key: card.option.key, tripId: d.dep.tripId, date: d.dep.date })}
        onStop={(stop) => openOverlay({ kind: 'stop', stop })}
        onLocate={locate}
      />
    );
  } else {
    panel = (
      <PlanPanel
        from={planner.from}
        fromIsMe={planner.from === null}
        to={to}
        near={nearPoint}
        search={(q) => searchStations(ds, q, nearPoint)}
        home={planner.home}
        recents={planner.recents}
        nearbyStops={nearby}
        geoStatus={geo.status}
        pickMode={pickMode}
        onFrom={planner.setFrom}
        onFromMe={() => {
          planner.setFrom(null);
          locate();
        }}
        onTo={pickTo}
        onPickMode={togglePick}
        onLocate={locate}
        onStop={(stop) => openOverlay({ kind: 'stop', stop })}
      />
    );
  }

  return (
    <main className={s.app}>
      <a className={s.skip} href="#panel">
        Skip to the trip planner
      </a>
      <MapView
        dark={dark}
        snap={snap}
        me={me}
        heading={heading}
        compassOn={compassOn}
        dest={to}
        radiusM={to && (planner.mode === 'options' || detail) ? planner.radius : null}
        stops={mapStops}
        line={detail && shape ? { coords: shape, color: `#${detail.card.route.color}` } : null}
        fit={fit}
        pickMode={pickMode}
        onPick={onPick}
        onStopTap={(stop) => openOverlay({ kind: 'stop', stop })}
        onToggleCompass={() => void toggleCompass()}
        onLocate={locate}
        onError={setMapError}
      />
      <StatusBar feed={live.feed} notices={notices} onAbout={() => setAboutOpen(true)} />
      <Sheet snap={snap} onSnap={setSnap} label="Trip planner">
        {panel}
      </Sheet>
      {aboutOpen && (
        <AboutPanel
          validUntil={ds?.meta.validUntil ?? null}
          synthetic={ds?.meta.synthetic ?? false}
          sources={ds?.meta.sources.map((x) => ({ name: x.name, attribution: x.attribution })) ?? []}
          theme={theme}
          onTheme={setTheme}
          onClose={() => setAboutOpen(false)}
        />
      )}
    </main>
  );
}
