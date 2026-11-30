import { useCallback, useEffect, useState } from 'react';
import type { GeoPos, GeoStatus } from '@/types/ui/components';

/** Position from the browser. Asks only after a tap (locate), or silently when permission was already granted. */
export function useGeolocation(watch: boolean) {
  const [pos, setPos] = useState<GeoPos | null>(null);
  const [status, setStatus] = useState<GeoStatus>('idle');

  const ok = useCallback((p: GeolocationPosition) => {
    setPos({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy });
    setStatus('ok');
  }, []);
  const fail = useCallback((e: GeolocationPositionError) => setStatus(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'), []);

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) return setStatus('unavailable');
    setStatus('locating');
    navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 });
  }, [ok, fail]);

  useEffect(() => {
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => p.state === 'granted' && locate())
      .catch(() => {});
  }, [locate]);

  const denied = status === 'denied';
  useEffect(() => {
    if (!watch || denied || !('geolocation' in navigator)) return;
    const id = navigator.geolocation.watchPosition(ok, fail, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [watch, denied, ok, fail]);

  return { pos, status, locate };
}
