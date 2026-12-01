import { useEffect, useState } from 'react';
import { headingFromOrientation, smoothAngle } from '@/utils/bearing';

type OrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };

/** iOS only lets a page read the compass after a tap. Android needs no permission. Call this from a button handler. */
export async function requestCompass(): Promise<boolean> {
  const D = (typeof DeviceOrientationEvent === 'undefined' ? undefined : DeviceOrientationEvent) as unknown as { requestPermission?: () => Promise<'granted' | 'denied'> } | undefined;
  if (!D || typeof D.requestPermission !== 'function') return true;
  try {
    return (await D.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/** Compass heading in degrees (clockwise from north), smoothed. Null until the phone reports one. */
export function useHeading(listen: boolean): number | null {
  const [heading, setHeading] = useState<number | null>(null);
  useEffect(() => {
    if (!listen || typeof window === 'undefined') return;
    let smooth: number | null = null;
    let last = 0;
    const onEvent = (e: Event) => {
      const o = e as OrientationEvent;
      let h: number | null = null;
      if (typeof o.webkitCompassHeading === 'number') h = o.webkitCompassHeading;
      else if (o.absolute !== false && o.alpha !== null && o.beta !== null && o.gamma !== null) h = headingFromOrientation(o.alpha, o.beta, o.gamma);
      if (h === null || Number.isNaN(h)) return;
      smooth = smooth === null ? h : smoothAngle(smooth, h, 0.2);
      const t = performance.now();
      if (t - last < 250) return;
      last = t;
      setHeading(Math.round(smooth));
    };
    // Chrome on Android gives an absolute (north-referenced) event; others only the relative one, which we ignore unless absolute.
    window.addEventListener('deviceorientationabsolute', onEvent, true);
    window.addEventListener('deviceorientation', onEvent, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onEvent, true);
      window.removeEventListener('deviceorientation', onEvent, true);
    };
  }, [listen]);
  return listen ? heading : null;
}
