import { useEffect, useState } from 'react';

import { apiUrl } from '../net/apiBase';
import { fetchWithTimeout } from '../net/fetchWithTimeout';

export type NwsForecastPeriod = {
  name: string | null;
  startTime: string | null;
  endTime: string | null;
  isDaytime: boolean | null;
  temperature: number | null;
  temperatureUnit: string | null;
  windSpeed: string | null;
  windDirection: string | null;
  precipitationChancePct: number | null;
  shortForecast: string | null;
  detailedForecast: string | null;
};

export type NwsForecastPeriods = {
  ok: true;
  version: string;
  source: 'NOAA / NWS';
  generatedAt: string;
  updatedAt: string | null;
  sourceUrl: string | null;
  coverage: 'available' | 'unavailable';
  periods: NwsForecastPeriod[];
};

type NwsForecastPeriodsState = {
  data: NwsForecastPeriods | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

export function useNwsForecastPeriods({
  lat,
  lon,
  enabled = true,
}: {
  lat: number;
  lon: number;
  enabled?: boolean;
}): NwsForecastPeriodsState {
  const [data, setData] = useState<NwsForecastPeriods | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (!enabled || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4) });

    fetchWithTimeout(apiUrl(`/api/nws/forecast?${params.toString()}`), 15000, { signal: controller.signal })
      .then(async (response) => {
        const json = await response.json();
        if (!response.ok || !json?.ok) throw new Error(json?.error ?? `HTTP ${response.status}`);
        if (!controller.signal.aborted) setData(json as NwsForecastPeriods);
      })
      .catch((requestError) => {
        if (controller.signal.aborted) return;
        setError(String(requestError?.message ?? requestError ?? 'NWS forecast unavailable'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [enabled, lat, lon, refreshToken]);

  return {
    data,
    loading,
    error,
    refresh: () => setRefreshToken((value) => value + 1),
  };
}
