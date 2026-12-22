import { describe, expect, it, vi } from 'vitest';

import {
  buildOpenMeteoMarineForecastUrl,
  configuredMarineForecastProvider,
  fetchOpenMeteoMarineForecast,
  OPEN_METEO_MARINE_HOURLY_FIELDS,
} from '../src/services/marineForecast';

describe('commercial marine forecast gateway', () => {
  it('stays disabled until both the provider switch and Worker secret are configured', () => {
    expect(configuredMarineForecastProvider({})).toBeNull();
    expect(configuredMarineForecastProvider({ MARINE_FORECAST_PROVIDER: 'open-meteo' })).toBeNull();
    expect(configuredMarineForecastProvider({ OPEN_METEO_MARINE_API_KEY: 'not-a-real-key' })).toBeNull();
  });

  it('builds a seven-day request with separate marine component fields', () => {
    const url = buildOpenMeteoMarineForecastUrl(
      { lat: 32.866, lon: -117.257 },
      'not-a-real-key',
      'https://customer-api.open-meteo.test/v1/marine',
    );
    expect(url.searchParams.get('forecast_days')).toBe('7');
    expect(url.searchParams.get('timezone')).toBe('auto');
    expect(url.searchParams.get('hourly')).toBe(OPEN_METEO_MARINE_HOURLY_FIELDS.join(','));
    expect(url.searchParams.get('hourly')).toContain('swell_wave_height');
    expect(url.searchParams.get('hourly')).toContain('wind_wave_height');
    expect(url.searchParams.get('apikey')).toBe('not-a-real-key');
  });

  it('uses the key only upstream and returns the provider payload unchanged', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ hourly: { time: [] } }), {
      headers: { 'content-type': 'application/json' },
    }));
    const response = await fetchOpenMeteoMarineForecast(
      { OPEN_METEO_MARINE_API_KEY: 'not-a-real-key', OPEN_METEO_MARINE_BASE_URL: 'https://customer-api.open-meteo.test/v1/marine' },
      { lat: 32.866, lon: -117.257 },
      fetchSpy as typeof fetch,
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('apikey=not-a-real-key');
    expect(await response.json()).toEqual({ hourly: { time: [] } });
  });

  it('passes through provider failures without treating them as forecast data', async () => {
    const response = await fetchOpenMeteoMarineForecast(
      { OPEN_METEO_MARINE_API_KEY: 'not-a-real-key' },
      { lat: 32.866, lon: -117.257 },
      vi.fn(async () => new Response('upstream unavailable', { status: 503 })) as typeof fetch,
    );
    expect(response.status).toBe(503);
    expect(await response.text()).toBe('upstream unavailable');
  });
});
