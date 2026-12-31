import { SELF } from 'cloudflare:test';
import { expect, it, vi } from 'vitest';

it('astro inspect returns null for missing clouds and measured zeros for calm/dry inputs', async () => {
  const key = new Request('https://phase1.test/__cache__/astro/inspect/v3?lat=33.123&lon=-112.456&hour=0');
  await caches.default.delete(key);
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === 'customer-api.open-meteo.com') return Response.json({ hourly: {
      time: [url.searchParams.get('start_hour')], cloud_cover: [null], cloud_cover_low: [null], cloud_cover_mid: [null], cloud_cover_high: [null],
      visibility: [20000], wind_speed_10m: [0], wind_gusts_10m: [0], relative_humidity_2m: [40], precipitation: [0], weather_code: [0],
    } });
    if (url.hostname === 'customer-air-quality-api.open-meteo.com') return Response.json({ hourly: { time: [] } });
    throw new Error('Unexpected provider in fixture');
  });
  try {
    const res = await SELF.fetch('https://phase1.test/api/astro/inspect?lat=33.123&lon=-112.456&hour=0');
    const body: any = await res.json();
    expect(res.status).toBe(200);
    expect(body.skyScore).toBeNull();
    expect(body.quality.status).toBe('insufficient');
    expect(body.quality.missing).toContain('cloud forecast');
    expect(body.windMps).toBe(0); expect(body.precipitationMm).toBe(0);
    expect(body.integrityVersion).toBe(1);
  } finally { spy.mockRestore(); await caches.default.delete(key); }
});
it('NWS routing preserves zero wind and missing precipitation, with distinct nearby location cache keys', async () => {
  const urls = ['https://phase1.test/api/nws/forecast?lat=33.451&lon=-111.831', 'https://phase1.test/api/nws/forecast?lat=33.452&lon=-111.832'];
  const keys = ['33.4510&lon=-111.8310', '33.4520&lon=-111.8320'].map(coords => new Request('https://phase1.test/__cache__/api/nws/forecast?lat=' + coords + '&v=nws-forecast-periods-v2'));
  for (const key of keys) await caches.default.delete(key);
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes('/points/')) return Response.json({ properties: { forecast: 'https://api.weather.gov/gridpoints/PSR/99,99/forecast' } });
    if (url.includes('/gridpoints/')) return Response.json({ properties: { updated: new Date().toISOString(), periods: [{
      name: 'Tonight', windSpeed: '0 mph', windDirection: 'N', temperature: null, probabilityOfPrecipitation: { value: null },
      detailedForecast: 'Clear. North wind 0 to 5 mph.', startTime: '2026-12-30T18:00:00-07:00', endTime: '2026-12-31T06:00:00-07:00',
    }] } });
    throw new Error('Unexpected provider in fixture');
  });
  try {
    for (const url of urls) {
      const response = await SELF.fetch(url); const body: any = await response.json();
      expect(body.periods[0]).toMatchObject({ windSpeed: '0 mph', temperature: null, precipitationChancePct: null, detailedForecast: 'Clear. North wind 0 to 5 mph.' });
    }
    expect(spy).toHaveBeenCalledTimes(4);
  } finally { spy.mockRestore(); for (const key of keys) await caches.default.delete(key); }
});
