import { useEffect, useState } from 'react';
import type { DatasetHandle } from '@/services/dataset';
import type { StopLine } from '@/types/models/options';
import type { PatternTimes } from '@/types/models/timetable';
import type { EpochSec } from '@/types/shared/primitives';
import type { Place } from '@/types/ui/components';
import { stopDepartures } from '@/utils/engine';

/** Everything that leaves from one stop, for the stop sheet. */
export function useStopLines(handle: DatasetHandle | null, stop: number | null, now: EpochSec, dest: Place | null, radiusM: number, walkM: number) {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; lines: StopLine[]; times: Map<number, PatternTimes> }>({ status: 'loading', lines: [], times: new Map() });
  const tick = Math.floor(now / 30);
  const dkey = dest ? `${dest.lat},${dest.lon}` : '-';
  useEffect(() => {
    if (!handle || stop === null) return;
    let alive = true;
    stopDepartures(handle.ds, handle.loadTimes, stop, Math.floor(Date.now() / 1000), { dest, radiusM, walkM: Math.round(walkM / 10) * 10 }).then(
      (r) => alive && setState({ status: 'ready', lines: r.lines, times: r.times }),
      () => alive && setState((s) => ({ ...s, status: s.lines.length ? 'ready' : 'error' })),
    );
    return () => {
      alive = false;
    };
  }, [handle, stop, dkey, radiusM, tick]);
  useEffect(() => {
    if (stop === null) setState({ status: 'loading', lines: [], times: new Map() });
  }, [stop]);
  return state;
}
