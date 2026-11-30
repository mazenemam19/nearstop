import { useEffect, useState } from 'react';
import type { DatasetHandle } from '@/services/dataset';
import { decodePolyline } from '@/utils/polyline';

/** The line's path as [lon, lat] points. Falls back to straight lines between its stops when the feed has no shape. */
export function useShape(handle: DatasetHandle | null, pattern: number | null): [number, number][] | null {
  const [coords, setCoords] = useState<[number, number][] | null>(null);
  useEffect(() => {
    setCoords(null);
    if (!handle || pattern === null) return;
    let alive = true;
    const fallback = () => handle.ds.patterns[pattern]!.stops.map((s) => [handle.ds.stops[s]!.lon, handle.ds.stops[s]!.lat] as [number, number]);
    handle.loadShape(pattern).then(
      (enc) => alive && setCoords(enc ? decodePolyline(enc).map(([la, lo]) => [lo, la] as [number, number]) : fallback()),
      () => alive && setCoords(fallback()),
    );
    return () => {
      alive = false;
    };
  }, [handle, pattern]);
  return coords;
}
