import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { createForecastRequestGate, forecastIsCurrent, forecastLocationKey } from './locationForecastState';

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
  const key = enabled ? forecastLocationKey(lat, lon) : null;
  const [state, setState] = useState<{ key: string | null; data: NwsForecastPeriods | null; loading: boolean; error: string | null }>({ key: null, data: null, loading: false, error: null });
  const gate = useRef(createForecastRequestGate());
  const [refreshToken, setRefreshToken] = useState(0);
  const [active, setActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      setActive(next === 'active');
      if (next === 'active') setRefreshToken(v => v + 1);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    const current = gate.current.begin();
    if (!key) { setState({ key, data: null, loading: false, error: null }); return; }
    if (!active) return;
    const controller = new AbortController();
    setState({ key, data: null, loading: true, error: null });
    const [latitude, longitude] = key.split(',');
    const params = new URLSearchParams({ lat: latitude, lon: longitude });
    fetchWithTimeout(apiUrl('/api/nws/forecast?' + params.toString()), 15000, { signal: controller.signal })
      .then(async response => {
        const json = await response.json();
        if (!response.ok || !json?.ok) throw new Error('NWS forecast unavailable');
        if (!Array.isArray(json.periods) || !forecastIsCurrent(json)) throw new Error('NWS forecast stale or unavailable');
        if (current()) setState({ key, data: json, loading: false, error: null });
      })
      .catch(() => { if (current()) setState({ key, data: null, loading: false, error: 'NWS forecast unavailable for this location' }); });
    const expiry = setInterval(() => setRefreshToken(v => v + 1), 15 * 60_000);
    return () => { gate.current.cancel(); controller.abort(); clearInterval(expiry); };
  }, [key, refreshToken, active]);
  // Mask synchronously, before the new-location effect runs.
  const matches = key != null && state.key === key;
  return {
    data: matches && state.data && forecastIsCurrent(state.data) ? state.data : null,
    loading: key != null && (!matches || state.loading),
    error: matches ? state.error : null,
    refresh: () => setRefreshToken(value => value + 1),
  };
}
