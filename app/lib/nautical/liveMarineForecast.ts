import { useEffect, useState } from 'react';
import type { MarineForecastContract } from './marineForecastContract';
import { fetchSevenDayMarineForecast } from './sevenDayMarineForecast';

type Point = { lat: number; lon: number };
type Result = {
  forecast: MarineForecastContract | null;
  loading: boolean;
  error: string | null;
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { forecast: MarineForecastContract; cachedAt: number }>();

function keyFor(point: Point) {
  return `${point.lat.toFixed(3)},${point.lon.toFixed(3)}`;
}

/** One request per selected grid point; chart/hour changes consume this object locally. */
export function useLiveMarineForecast(point: Point | null): Result {
  const key = point ? keyFor(point) : null;
  const [state, setState] = useState<Result>({ forecast: null, loading: false, error: null });

  useEffect(() => {
    let cancelled = false;
    if (!point || !key) {
      setState({ forecast: null, loading: false, error: null });
      return () => { cancelled = true; };
    }

    const cached = cache.get(key);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      setState({ forecast: cached.forecast, loading: false, error: null });
      return () => { cancelled = true; };
    }

    setState({ forecast: null, loading: true, error: null });
    void fetchSevenDayMarineForecast(point).then((forecast) => {
      if (cancelled) return;
      cache.set(key, { forecast, cachedAt: Date.now() });
      setState({ forecast, loading: false, error: null });
    }).catch((error: unknown) => {
      if (cancelled) return;
      setState({ forecast: null, loading: false, error: error instanceof Error ? error.message : 'Marine model forecast unavailable.' });
    });

    return () => { cancelled = true; };
  }, [key, point]);

  return state;
}
