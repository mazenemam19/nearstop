import { useEffect, useState } from 'react';
import type { EpochSec } from '@/types/shared/primitives';

/** Current time in epoch seconds, refreshed on an interval and whenever the tab becomes visible again. */
export function useNow(intervalMs: number): EpochSec {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    const id = setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [intervalMs]);
  return now;
}
