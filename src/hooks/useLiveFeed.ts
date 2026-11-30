import { useEffect, useRef, useState } from 'react';
import { LIVE_POLL_MS } from '@/constants/app';
import { fetchLive } from '@/services/liveApi';
import type { LiveRequest, LiveResponse } from '@/types/api/live';
import type { EpochSec } from '@/types/shared/primitives';
import { deriveFeedState } from '@/utils/trust';

/**
 * Polls /api/live while the tab is visible. The status bar always shows the feed's state, so an empty request is fine:
 * it only reports whether the feed is up.
 */
export function useLiveFeed(req: LiveRequest, now: EpochSec, online: boolean) {
  const [state, setState] = useState<{ response: LiveResponse | null; receivedAtMs: number | null; failed: boolean }>({ response: null, receivedAtMs: null, failed: false });
  const reqRef = useRef(req);
  reqRef.current = req;
  const key = JSON.stringify(req);

  useEffect(() => {
    if (!online) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ctrl = new AbortController();
    const poll = async () => {
      if (document.hidden) {
        timer = setTimeout(poll, 3000);
        return;
      }
      try {
        const response = await fetchLive(reqRef.current, ctrl.signal);
        if (alive) setState({ response, receivedAtMs: Date.now(), failed: false });
      } catch {
        if (alive) setState((s) => ({ ...s, failed: true }));
      }
      if (alive) timer = setTimeout(poll, LIVE_POLL_MS);
    };
    void poll();
    return () => {
      alive = false;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [key, online]);

  const feed = deriveFeedState({ ...state, nowMs: now * 1000, online });
  return { feed, response: state.response };
}
