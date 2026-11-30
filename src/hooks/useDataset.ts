import { useCallback, useEffect, useState } from 'react';
import { loadDataset, type DatasetHandle } from '@/services/dataset';

export function useDataset() {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; handle: DatasetHandle | null; error: string | null }>({ status: 'loading', handle: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', handle: null, error: null });
    loadDataset().then(
      (handle) => alive && setState({ status: 'ready', handle, error: null }),
      (e: unknown) => alive && setState({ status: 'error', handle: null, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
