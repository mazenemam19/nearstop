'use client';

import { useEffect } from 'react';

/** Registers the small service worker that keeps the app shell and timetable files for offline use. Production only. */
export default function RegisterSw() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);
  return null;
}
