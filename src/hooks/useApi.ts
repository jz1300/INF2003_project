import { useEffect, useState } from 'react';

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** Fetch again (e.g. after a successful save). */
  reload: () => void;
}

/**
 * Load data once on mount, and again whenever `deps` change or `reload()` is called.
 * Built only on useState + useEffect.
 *
 *   const { data, error, loading, reload } = useApi(() => hospitalApi.listBeds(), []);
 */
export function useApi<T>(load: () => Promise<T>, deps: unknown[]): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false; // ignore a slow response that arrives after unmount / re-run
    setLoading(true);
    setError(null);
    load()
      .then((result) => { if (!cancelled) setData(result); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  return { data, error, loading, reload: () => setVersion((v) => v + 1) };
}
