// @vitest-environment jsdom
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fixtureZip } from '../../../scripts/lib/fixture';
import { buildTimetable } from '../../../scripts/lib/gtfs-build';
import { writeData } from '../../../scripts/lib/write-data';
import type { LiveRequest, LiveResponse, LiveTrip } from '@/types/api/live';
import { berlinParts } from '@/utils/time';
import App from './App';

// The map needs WebGL, which jsdom does not have. The stand-in keeps its two buttons so their wiring can be tested.
vi.mock('@/components/MapView/MapView', () => ({
  default: (p: { onLocate: () => void; onToggleCompass: () => void }) => (
    <div>
      <button type="button" onClick={p.onLocate}>
        map-locate
      </button>
      <button type="button" onClick={p.onToggleCompass}>
        map-compass
      </button>
    </div>
  ),
}));

let dir: string;
const now = Math.floor(Date.now() / 1000);

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'nearstop-ui-'));
  await writeFile(join(dir, 'fixture.zip'), fixtureZip(berlinParts(now).ymd));
  const data = await buildTimetable({
    sources: [{ name: 'fixture', url: 'local', path: join(dir, 'fixture.zip'), attribution: 'test' }],
    bbox: [10.9, 49.35, 11.25, 49.7],
    days: 15,
    nowSec: now,
    chunkSize: 25,
    synthetic: true,
  });
  await writeData(join(dir, 'data'), data, 50);

  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    if (input.startsWith('/data/')) return new Response(await readFile(join(dir, 'data', input.slice(6))));
    if (input === '/api/live') {
      const req = JSON.parse(init!.body as string) as LiveRequest;
      const trips: Record<string, LiveTrip> = {};
      for (const t of req.trips) trips[`${t.id}|${t.date}`] = { cancelled: false, ts: null, delay: null, stops: [['BUCK_N', null, 180, 0, null, null]] };
      const body: LiveResponse = { feed: { ok: true, ageSec: 5, tsKnown: true }, serverTime: now, trips, alerts: [], attribution: '' };
      return new Response(JSON.stringify(body));
    }
    return new Response('not found', { status: 404 });
  });
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: 49.6247, longitude: 11.0297, accuracy: 10 } } as GeolocationPosition),
      watchPosition: () => 1,
      clearWatch: () => {},
    },
  });
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('App', () => {
  it('walks from the start screen to options, stop sheet and back', async () => {
    render(<App />);

    // Start screen: the stops around the user, each with its own letter and lines.
    expect(await screen.findByText('Stops near you', undefined, { timeout: 8000 })).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText('Demo Buckenhof').length).toBeGreaterThan(0));
    expect(screen.getByLabelText('Stop A')).toBeTruthy();
    expect(await screen.findByText('Live feed OK, 5 s ago')).toBeTruthy();

    // Destination by stop name (searched locally), then the options.
    const to = screen.getByLabelText('To');
    fireEvent.focus(to);
    fireEvent.change(to, { target: { value: 'Stettiner' } });
    fireEvent.click(await screen.findByText('Demo Stettiner Strasse'));

    expect(await screen.findByText('Richtung Demo Süd')).toBeTruthy();
    expect(screen.queryByText(/Richtung Demo Süd Express/)).toBeNull();
    expect(screen.getByText(/Get off at/).textContent).toContain('Demo Stettiner Strasse');
    expect((await screen.findAllByText('Live, +3 min')).length).toBeGreaterThan(0);
    expect(window.location.search).toContain('to=');

    // The stop row opens the stop sheet: the paper for that stop, judged against the destination.
    fireEvent.click(screen.getByRole('button', { name: /Stop A, Demo Buckenhof/ }));
    expect(await screen.findByText('Buses from this stop')).toBeTruthy();
    expect(screen.getByText("You're at this stop")).toBeTruthy();
    expect(await screen.findByText(/Gets you within/)).toBeTruthy();
    expect(screen.getByText(/Does not go near/)).toBeTruthy();

    // Back returns to the options.
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    await waitFor(() => expect(screen.queryByText('Buses from this stop')).toBeNull());
    expect(screen.getByText('Richtung Demo Süd')).toBeTruthy();
  });

  it('shows the timetable-only wording when the live feed is unreachable', async () => {
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => (input === '/api/live' ? new Response('boom', { status: 500 }) : (real as typeof fetch)(input, init)));
    render(<App />);
    expect(await screen.findByText('Live data unavailable, timetable only', undefined, { timeout: 8000 })).toBeTruthy();
    vi.stubGlobal('fetch', real);
  });

  it('opens the about panel with the glossary', async () => {
    render(<App />);
    await screen.findByText('Stops near you', undefined, { timeout: 8000 });
    fireEvent.click(screen.getByRole('button', { name: /About, glossary/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Ausfall')).toBeTruthy();
    expect(within(dialog).getByText(/Demo data/)).toBeTruthy();
  });

  it('asks the browser for a fresh position when the locate button is pressed', async () => {
    const spy = vi.spyOn(navigator.geolocation, 'getCurrentPosition');
    render(<App />);
    await screen.findByText('Stops near you', undefined, { timeout: 8000 });
    const before = spy.mock.calls.length;
    fireEvent.click(screen.getByText('map-locate'));
    expect(spy.mock.calls.length).toBe(before + 1);
  });

  it('switches the compass off with an explanation when the phone gives no reading, and keeps it on when it does', async () => {
    render(<App />);
    await screen.findByText('Stops near you', undefined, { timeout: 8000 });
    fireEvent.click(screen.getByText('map-compass'));
    expect(await screen.findByText(/No compass reading from this phone/, undefined, { timeout: 5000 })).toBeTruthy();

    fireEvent.click(screen.getByText('map-compass'));
    await new Promise((r) => setTimeout(r, 100));
    window.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'), { alpha: 0, beta: 90, gamma: 0, absolute: true }));
    await new Promise((r) => setTimeout(r, 3000));
    expect(screen.queryByText(/No compass reading/)).toBeNull();
  });
});
