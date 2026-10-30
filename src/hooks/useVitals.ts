import { useEffect, useState } from 'react';
import { hospitalApi } from '../api/hospitalApi';
import type { TelemetryReading } from '../types';

const POLL_MS = 15_000;

/**
 * Readings for one patient over the last `hours`, refreshed every 15 s.
 * Returns an empty list (not an error) when no patient is selected.
 */
export function useVitals(nric: string, hours: number) {
  const [readings, setReadings] = useState<TelemetryReading[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setReadings([]);
    setError(null);
    if (!nric) return;

    let cancelled = false;
    const load = () => {
      const to = new Date();
      const from = new Date(to.getTime() - hours * 60 * 60 * 1000);
      setLoading(true);
      hospitalApi
        .getVitals(nric, from.toISOString(), to.toISOString())
        .then((r) => { if (!cancelled) { setReadings(r); setError(null); } })
        .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); })
        .finally(() => { if (!cancelled) setLoading(false); });
    };

    load();
    const timer = setInterval(load, POLL_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [nric, hours]);

  return { readings, error, loading };
}
