import { SELF } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';

function geometryRings(geometry: any): any[][][] {
  if (geometry?.type === 'Polygon') return geometry.coordinates ?? [];
  if (geometry?.type === 'MultiPolygon') return (geometry.coordinates ?? []).flat();
  return [];
}

describe('worker module', () => {
  it('exposes a separate Level III route with strict product and frame validation', async () => {
    const invalidProduct = await SELF.fetch(new Request('https://omniwx.test/v1/radar/weatherpower/level3/timeline?site=ATX&product=N0S'));
    expect(invalidProduct.status).toBe(400);
    expect(await invalidProduct.json()).toMatchObject({ error: 'invalid-level3-site-product-or-duration' });
    const invalidFrame = await SELF.fetch(new Request('https://omniwx.test/v1/radar/weatherpower/level3/tiles/7/20/44.png?site=ATX&product=N0B&frame=IWA_N0B_2026_12_30_13_00_00'));
    expect(invalidFrame.status).toBe(400);
    expect(await invalidFrame.json()).toMatchObject({ error: 'invalid-level3-frame-or-tile' });
  });

  it.each(['01', '03', '06', '12', '24', '48', '72'])('recognizes %s-hour precipitation totals and rejects another accumulation tile', async (window) => {
    const duration = await SELF.fetch(new Request(`https://omniwx.test/v1/radar/mrms/timeline?product=MultiSensor_QPE_${window}H_Pass2&minutes=300`));
    expect(await duration.json()).toEqual({ ok: false, error: 'history-minutes-must-be-60-120-or-180' });
    const other = window === '24' ? '01' : '24';
    const tile = await SELF.fetch(new Request(`https://omniwx.test/v1/radar/mrms/tiles/3/1/2.png?product=MultiSensor_QPE_${window}H_Pass2&frame=MultiSensor_QPE_${other}H_Pass2_00.00__20261230-010000`));
    expect(tile.status).toBe(400);
    expect(await tile.json()).toEqual({ ok: false, error: 'weatherpower-mrms-frame-or-tile-invalid' });
  });

  it('rejects unsupported precipitation accumulation periods', async () => {
    const response = await SELF.fetch(new Request('https://omniwx.test/v1/radar/mrms/timeline?product=MultiSensor_QPE_05H_Pass2&minutes=180'));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, error: 'weatherpower-mrms-product-not-supported' });
  });

  it('recognizes only the explicit 30-minute hail product and validates history duration', async () => {
    const response = await SELF.fetch(new Request('https://omniwx.test/v1/radar/mrms/timeline?product=MESH_Max_30min&minutes=300'));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, error: 'history-minutes-must-be-60-120-or-180' });
  });
  it('rejects a 24-hour hail tile under the 30-minute hail label', async () => {
    const response = await SELF.fetch(new Request('https://omniwx.test/v1/radar/mrms/tiles/3/1/2.png?product=MESH_Max_30min&frame=MESH_Max_1440min_00.50__20261230-020000'));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, error: 'weatherpower-mrms-frame-or-tile-invalid' });
  });

  it.each(['0', '61', '300', 'NaN'])('rejects unsupported MRMS history %s before provider access', async (minutes) => {
    const response = await SELF.fetch(new Request(`https://omniwx.test/v1/radar/mrms/timeline?product=PrecipRate&minutes=${minutes}`));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false, error: 'history-minutes-must-be-60-120-or-180' });
  });

  it('keeps the WeatherPower sounding probe internal', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const response = await SELF.fetch(new Request('https://omniwx.test/internal/weatherpower/sounding-probe'));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false, error: 'weatherpower-probe-unauthorized' });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('does not relabel WeatherPower composite reflectivity as another MRMS product', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const response = await SELF.fetch(new Request(
        'https://omniwx.test/v1/radar/mrms/timeline?product=HailSize',
      ));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, error: 'weatherpower-mrms-product-not-supported' });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('keeps the seven-day marine forecast route disabled before commercial activation', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const response = await SELF.fetch(new Request('https://omniwx.test/api/marine/forecast?lat=32.866&lon=-117.257'));
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ ok: false, error: 'marine-forecast-not-enabled' });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('serves compact widget weather through the cached current route', async () => {
    // Clear this deterministic cache key so repeated local or CI runs exercise
    // the current Worker route and its cache behavior independently.
    const url = 'https://omniwx.test/api/current?lat=19.996&lon=-99.996&units=imperial';
    const cacheKey = new Request('https://omniwx.test/__cache__/api/current?lat=20&lon=-100&units=imperial');
    await caches.default.delete(cacheKey);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({
      current: {
        time: '2026-11-29T08:00',
        temperature_2m: 74,
        apparent_temperature: 73,
        dew_point_2m: 52,
        relative_humidity_2m: 32,
        weather_code: 1,
        cloud_cover: 20,
        wind_speed_10m: 8,
        wind_gusts_10m: 12,
        wind_direction_10m: 45,
        pressure_msl: 1011,
      },
      hourly: {
        time: ['2026-11-29T08:00', '2026-11-29T09:00'],
        temperature_2m: [74, 76],
        visibility: [16093, 16093],
      },
      daily: {
        temperature_2m_max: [82],
        temperature_2m_min: [52],
      },
    }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }));

    try {
      const first = await SELF.fetch(new Request(url));
      const second = await SELF.fetch(new Request(url));
      const json = await first.json() as any;

      expect(first.status).toBe(200);
      expect(json).toHaveProperty('dailyHigh');
      expect(json).toHaveProperty('dailyLow');
      expect(json).toHaveProperty('visibilityMeters');
      expect(Array.isArray(json.hourlyTemperatures)).toBe(true);
      expect(second.headers.get('x-omni-cache-hit')).toBe('1');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
      await caches.default.delete(cacheKey);
    }
  });

  it('returns cached official NWS forecast periods without treating model text as NWS text', async () => {
    const url = 'https://omniwx.test/api/nws/forecast?lat=33.456&lon=-111.834';
    const cacheKey = new Request('https://omniwx.test/__cache__/api/nws/forecast?lat=33.4560&lon=-111.8340&v=nws-forecast-periods-v2');
    await caches.default.delete(cacheKey);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const upstreamUrl = input instanceof Request ? input.url : String(input);
      if (upstreamUrl.includes('/points/33.4560,-111.8340')) {
        return new Response(JSON.stringify({
          properties: { forecast: 'https://api.weather.gov/gridpoints/PSR/1,2/forecast' },
        }), { headers: { 'content-type': 'application/geo+json' } });
      }
      if (upstreamUrl.includes('/gridpoints/PSR/1,2/forecast')) {
        return new Response(JSON.stringify({
          properties: {
            updated: '2026-12-20T15:00:00+00:00',
            periods: [{
              name: 'Tonight',
              startTime: '2026-12-20T18:00:00-07:00',
              endTime: '2026-12-21T06:00:00-07:00',
              isDaytime: false,
              temperature: 48,
              temperatureUnit: 'F',
              windSpeed: '5 to 10 mph',
              windDirection: 'North',
              shortForecast: 'Clear',
              detailedForecast: 'Clear, with a low around 48. North wind 5 to 10 mph.',
              probabilityOfPrecipitation: { value: 0 },
            }],
          },
        }), { headers: { 'content-type': 'application/geo+json' } });
      }
      throw new Error(`Unexpected upstream request: ${upstreamUrl}`);
    });

    try {
      const first = await SELF.fetch(new Request(url));
      const second = await SELF.fetch(new Request(url));
      const json = await first.json() as any;

      expect(first.status).toBe(200);
      expect(json.coverage).toBe('available');
      expect(json.source).toBe('NOAA / NWS');
      expect(json.periods).toEqual([expect.objectContaining({
        name: 'Tonight',
        shortForecast: 'Clear',
        detailedForecast: 'Clear, with a low around 48. North wind 5 to 10 mph.',
        precipitationChancePct: 0,
      })]);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    } finally {
      fetchSpy.mockRestore();
      await caches.default.delete(cacheKey);
    }
  });

  it('returns an empty NWS forecast response outside supported coverage', async () => {
    const url = 'https://omniwx.test/api/nws/forecast?lat=0&lon=0';
    const cacheKey = new Request('https://omniwx.test/__cache__/api/nws/forecast?lat=0.0000&lon=0.0000&v=nws-forecast-periods-v2');
    await caches.default.delete(cacheKey);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('not found', { status: 404 }));

    try {
      const response = await SELF.fetch(new Request(url));
      const json = await response.json() as any;

      expect(response.status).toBe(200);
      expect(json.coverage).toBe('unavailable');
      expect(json.periods).toEqual([]);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
      await caches.default.delete(cacheKey);
    }
  });

  it('responds through the Cloudflare Worker runtime', async () => {
    const res = await SELF.fetch(new Request('https://omniwx.test/health'));

    expect(res.status).toBe(200);
  });

  it('labels marine model time as a forecast-valid time, not an observation', async () => {
    const url = 'https://omniwx.test/api/marine/conditions?lat=37.8&lon=-122.4';
    const cacheKey = new Request('https://omniwx.test/__cache__/api/marine/conditions?lat=37.8&lon=-122.4');
    await caches.default.delete(cacheKey);
    const marineFixture = {
      hourly: {
        time: ['2026-12-18T00:00', '2026-12-18T01:00'],
        wave_height: [1.2, 1.3],
        wave_period: [8, 8],
        wave_direction: [280, 280],
        wind_speed_10m: [6, 7],
        wind_gusts_10m: [9, 10],
        wind_direction_10m: [290, 290],
        sea_surface_temperature: [13, 13],
        ocean_current_velocity: [2, 2],
        ocean_current_direction: [180, 180],
        sea_level_height_msl: [0.1, 0.1],
      },
    };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify(marineFixture), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    try {
      const response = await SELF.fetch(new Request(url));
      const raw = await response.text();
      const json = JSON.parse(raw) as any;

      expect(response.status, raw).toBe(200);
      expect(json.conditions.validAt).toMatch(/^2026-12-18T/);
      expect(json.conditions).not.toHaveProperty('observedAt');
      expect(json.conditions.significantWaveHeightM).toBeGreaterThan(0);
      expect(json.conditions.primarySwellHeightM).toBeNull();
    } finally {
      fetchSpy.mockRestore();
      await caches.default.delete(cacheKey);
    }
  });

  it('serves only the approved atmospheric-analysis product manifest and cached imagery', async () => {
    const manifestUrl = 'https://omniwx.test/api/nws/atmospheric-analysis?lat=33.45&lon=-111.83';
    const imageUrl = 'https://omniwx.test/api/nws/atmospheric-analysis/image?id=spc-precipitable-water';
    const manifestCacheKey = new Request('https://omniwx.test/__cache__/api/nws/atmospheric-analysis?conus=1&v=atmospheric-analysis-v1');
    const imageCacheKey = new Request('https://omniwx.test/__cache__/api/nws/atmospheric-analysis/image?id=spc-precipitable-water&v=atmospheric-analysis-v1');
    await caches.default.delete(manifestCacheKey);
    await caches.default.delete(imageCacheKey);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const upstreamUrl = input instanceof Request ? input.url : String(input);
      const isHead = init?.method === 'HEAD';
      return new Response(isHead ? null : new Uint8Array([71, 73, 70, 56]), {
        status: 200,
        headers: { 'content-type': 'image/gif', 'last-modified': 'Thu, 18 Dec 2026 12:00:00 GMT' },
      });
    });

    try {
      const manifest = await SELF.fetch(new Request(manifestUrl));
      const json = await manifest.json() as any;
      const image = await SELF.fetch(new Request(imageUrl));

      expect(manifest.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.products.map((product: any) => product.id)).toEqual(expect.arrayContaining([
        'wpc-surface-analysis',
        'spc-precipitable-water',
        'spc-surface-cape',
        'spc-pressure-tendency',
        'spc-mid-level-lapse-rates',
      ]));
      expect(json.products.every((product: any) => product.imageUrl.includes('/api/nws/atmospheric-analysis/image?id='))).toBe(true);
      expect(json.products.every((product: any) => product.validAt === '2026-12-18T12:00:00.000Z')).toBe(true);
      expect(image.status).toBe(200);
      expect(image.headers.get('content-type')).toBe('image/gif');
    } finally {
      fetchSpy.mockRestore();
      await caches.default.delete(manifestCacheKey);
      await caches.default.delete(imageCacheKey);
    }
  });

  it('returns health with request safety headers', async () => {
    const res = await SELF.fetch(
      new Request('https://omniwx.test/v1/health', {
        headers: { 'x-request-id': 'paid-users-foundation-test' },
      }),
    );
    const json = await res.json() as any;

    expect(res.status).toBe(200);
    expect(res.headers.get('x-request-id')).toBe('paid-users-foundation-test');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(json.success).toBe(true);
    expect(json.requestId).toBe('paid-users-foundation-test');
  });

  it('reserves future account routes behind the auth placeholder', async () => {
    const res = await SELF.fetch(
      new Request('https://omniwx.test/v1/user/me', {
        headers: { 'x-request-id': 'account-placeholder-test' },
      }),
    );
    const json = await res.json() as any;

    expect(res.status).toBe(501);
    expect(res.headers.get('x-request-id')).toBe('account-placeholder-test');
    expect(json.success).toBe(false);
    expect(json.error.code).toBe('NOT_IMPLEMENTED');
    expect(json.error.requestId).toBe('account-placeholder-test');
  });

  it('returns global capabilities contract', async () => {
    const res = await SELF.fetch(
      new Request('https://omniwx.test/api/global/capabilities'),
    );
    const json = await res.json() as any;

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.version).toBe('global-capabilities-v2');
    expect(Array.isArray(json.products)).toBe(true);
    expect(json.products.length).toBeGreaterThan(5);
    expect(json.products.map((product: any) => product.id)).toEqual(
      expect.arrayContaining(['land-forecast', 'nautical', 'aviation', 'maps-radar', 'maps-satellite', 'water-stations']),
    );
    for (const product of json.products) {
      expect(typeof product.endpoint).toBe('string');
      expect(product.endpoint.startsWith('/')).toBe(true);
      expect(product.ttlSeconds).toBeGreaterThan(0);
      expect(product.staleSeconds).toBeGreaterThanOrEqual(product.ttlSeconds);
    }
  });

  it('returns radar info with backend readiness metadata', async () => {
    const res = await SELF.fetch(
      new Request('https://omniwx.test/v1/radar/info'),
    );
    const json = await res.json() as any;

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.backend?.mode).toBe('external-fallback');
    expect(json.backend?.selfHostedReady).toBe(false);
    expect(json.ownedStorage?.d1?.retentionCount).toBe(12);
    expect(json.ownedStorage?.d1?.readEnabled).toBe(false);
    expect(json.ownedStorage?.d1?.writeEnabled).toBe(false);
    expect(json.ownedStorage?.r2?.timelinePublishEnabled).toBe(true);
    expect(json.ownedStorage?.level3?.enabled).toBe(true);
    expect(json.ownedStorage?.level3?.timelineRoute).toBe('/v1/radar/level3/timeline');
    expect(json.ownedStorage?.level3?.tileRoute).toBe('/v1/radar/level3/tiles/{z}/{x}/{y}.png');
    expect(json.ownedStorage?.level3?.initialProducts).toEqual(expect.arrayContaining(['N0B', 'N0S', 'EET']));
    expect(Array.isArray(json.sources)).toBe(true);
    expect(json.sources.map((source: any) => source.id)).toEqual(
      expect.arrayContaining(['rainviewer', 'iem-mosaic', 'iem-ridge', 'iem-wms']),
    );
  });

  it('returns owned radar backend status', async () => {
    const res = await SELF.fetch(
      new Request('https://omniwx.test/v1/radar/backend/status'),
    );
    const json = await res.json() as any;

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(typeof json.ownedPipeline?.d1?.bound).toBe('boolean');
    expect(json.ownedPipeline?.d1?.readEnabled).toBe(false);
    expect(json.ownedPipeline?.d1?.writeEnabled).toBe(false);
    expect(json.ownedPipeline?.d1?.statusSkipped).toBe('d1-read-disabled-free-tier-protection');
    expect(typeof json.ownedPipeline?.r2?.bound).toBe('boolean');
    expect(json.currentSource?.images).toBe('external-fallback');
    expect(Array.isArray(json.ownedPipeline?.r2?.localSiteIds)).toBe(true);
    expect(json.ownedPipeline?.r2?.localSiteIds).toContain('IWA');
    expect(json.ownedPipeline?.r2?.localStorageEstimate?.siteCount).toBeGreaterThan(0);
    expect(json.ownedPipeline?.r2?.localStorageEstimate?.estimatedObjects).toBeGreaterThan(0);
    expect(Array.isArray(json.ownedPipeline?.r2?.recentLocalSiteActivity)).toBe(true);
    expect(json.ownedPipeline?.r2).toHaveProperty('lastOwnedLocalPublish');
    expect(json.ownedPipeline?.level3?.enabled).toBe(true);
    expect(json.ownedPipeline?.level3?.latestPrefix).toBe('radar/level3/latest');
    expect(json.ownedPipeline?.level3?.proofPrefix).toBe('radar/level3/proof');
    expect(json.ownedPipeline?.level3?.initialSite).toBe('IWA');
    expect(json.ownedPipeline?.level3?.phase1Sites).toEqual(expect.arrayContaining(['IWA', 'MPX', 'DLH']));
    expect(json.ownedPipeline?.level3?.initialProducts).toEqual(expect.arrayContaining(['N0B', 'N0S', 'EET', 'N0C', 'N0X', 'DVL', 'N0H']));
    expect(json.ownedPipeline?.level3?.health?.site).toBe('IWA');
    expect(Array.isArray(json.ownedPipeline?.level3?.health?.products)).toBe(true);
    expect(json.ownedPipeline?.level3?.health?.products.map((product: any) => product.product)).toEqual(
      expect.arrayContaining(['N0B', 'N0S', 'EET', 'N0C', 'N0X', 'DVL', 'N0H']),
    );
    expect(json.ownedPipeline?.level3?.phase1Health?.siteCount).toBe(3);
    expect(json.ownedPipeline?.level3?.phase1Health?.sites?.map((site: any) => site.site)).toEqual(
      expect.arrayContaining(['IWA', 'MPX', 'DLH']),
    );
  });

  it('validates owned Level III route parameters before reading storage', async () => {
    const badSite = await SELF.fetch(
      new Request('https://omniwx.test/v1/radar/level3/timeline?site=TOO-LONG&product=N0B'),
    );
    const badProduct = await SELF.fetch(
      new Request('https://omniwx.test/v1/radar/level3/tiles/7/31/50.png?site=IWA&product=TOO-LONG'),
    );

    expect(badSite.status).toBe(400);
    expect((await badSite.json() as any).error).toBe('invalid site');
    expect(badProduct.status).toBe(400);
    expect((await badProduct.json() as any).error).toBe('invalid product');
  });

  it('fetches active map alerts without unsupported NWS limit parameter', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('api.weather.gov/alerts/active')) {
        expect(url).not.toContain('limit=');
        return new Response(JSON.stringify({
          type: 'FeatureCollection',
          features: [],
        }), {
          status: 200,
          headers: { 'content-type': 'application/geo+json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    try {
      const res = await SELF.fetch(new Request('https://omniwx.test/v1/maps/alerts/active'));
      const json = await res.json() as any;

      expect(res.status).toBe(200);
      expect(json.type).toBe('FeatureCollection');
      expect(Array.isArray(json.features)).toBe(true);
      expect(fetchSpy).toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('returns self-hosted radar backend manifest contract', async () => {
    const res = await SELF.fetch(
      new Request('https://omniwx.test/v1/radar/backend/manifest'),
    );
    const json = await res.json() as any;

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.backend?.name).toBe('omniwx-radar-backend');
    expect(json.capabilities).toEqual({
      timeline: true,
      mosaicTiles: true,
      ridgeTiles: true,
      wms: true,
    });
    expect(json.routes?.timeline).toBe('/v1/radar/backend/timeline');
    expect(json.routes?.mosaicTiles).toBe('/v1/radar/backend/tiles/mosaic/{z}/{x}/{y}.png');
    expect(json.routes?.ridgeTiles).toBe('/v1/radar/backend/tiles/ridge/{z}/{x}/{y}.png');
    expect(json.routes?.wms).toBe('/v1/radar/backend/wms');
  });

  it('returns marine source registry', async () => {
    const res = await SELF.fetch(
      new Request('https://omniwx.test/api/marine/sources'),
    );
    const json = await res.json() as any;

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.version).toBe('marine-sources-v1');
    expect(json.sources.map((source: any) => source.id)).toEqual(
      expect.arrayContaining(['official-nws', 'official-eccc', 'official-bom', 'official-metoffice', 'open-meteo-marine', 'wmo-metarea']),
    );
    expect(json.sources.find((source: any) => source.id === 'wmo-metarea')?.status).toBe('context-only');
    expect(json.sources.find((source: any) => source.id === 'official-metoffice')?.status).toBe('active');
  });

  it('returns official marine zones by default', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const requestUrl = String(input);
      if (requestUrl.startsWith('https://api.weather.gc.ca/')) {
        return new Response(JSON.stringify({
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            properties: {
              FEATURE_ID: 'ECCC-TEST-BC',
              CLC: 'PACIFIC-TEST',
              NAME: 'Test Pacific Marine Zone',
              KIND: 'water',
              LAT_DD: 51.5,
              LON_DD: -129,
            },
            geometry: {
              type: 'Polygon',
              coordinates: [[[-132, 50], [-126, 50], [-126, 53], [-132, 53], [-132, 50]]],
            },
          }],
        }), { headers: { 'content-type': 'application/geo+json' } });
      }
      return new Response(JSON.stringify({ features: [] }), { headers: { 'content-type': 'application/json' } });
    });

    try {
      const res = await SELF.fetch(
        new Request('https://omniwx.test/api/marine/areas?west=-136&south=48&east=-122&north=55&zoom=5'),
      );
      const json = await res.json() as any;

      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.source).toBe('curated-worker-manifest');
      expect(json.areas.length).toBeGreaterThan(0);
      expect(json.areas.length).toBeLessThanOrEqual(json.meta.limit);
      expect(json.areas.some((area: any) => String(area.id).startsWith('metarea-'))).toBe(false);
      expect(json.areas.some((area: any) => area.boundarySource === 'official-eccc')).toBe(true);
      for (const area of json.areas) {
        expect(['Polygon', 'MultiPolygon']).toContain(area.geometry?.type);
        for (const ring of geometryRings(area.geometry)) {
          expect(ring.length).toBeGreaterThanOrEqual(4);
          expect(ring[0]).toEqual(ring[ring.length - 1]);
          for (const coord of ring) {
            expect(coord[0]).toBeGreaterThanOrEqual(-180);
            expect(coord[0]).toBeLessThanOrEqual(180);
            expect(coord[1]).toBeGreaterThanOrEqual(-90);
            expect(coord[1]).toBeLessThanOrEqual(90);
          }
        }
      }
    } finally {
      fetchSpy.mockRestore();
    }
  }, 15000);

  it('handles marine area viewports that cross the dateline', async () => {
    // This exercises the bundled context geometry, not live boundary delivery.
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify({ type: 'FeatureCollection', features: [] }), {
        headers: { 'content-type': 'application/geo+json' },
      }),
    );
    try {
      const res = await SELF.fetch(
        new Request('https://omniwx.test/api/marine/areas?west=150&south=15&east=-130&north=65&zoom=3&includeContext=1'),
      );
      const json = await res.json() as any;

      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.areas.some((area: any) => area.id === 'metarea-xii' || area.id === 'metarea-xi')).toBe(true);
      const datelineArea = json.areas.find((area: any) => area.id === 'metarea-xii');
      expect(datelineArea?.geometry?.type).toBe('MultiPolygon');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('returns official Australian marine zones by default', async () => {
    const res = await SELF.fetch(
      new Request('https://omniwx.test/api/marine/areas?west=112&south=-44&east=154&north=-10&zoom=4'),
    );
    const json = await res.json() as any;

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.areas.length).toBeGreaterThan(0);
    expect(json.areas.some((area: any) => String(area.id).startsWith('metarea-'))).toBe(false);
    expect(json.areas.some((area: any) => area.boundarySource === 'official-bom')).toBe(true);
  });

  it('returns official-derived UK shipping forecast zones by default', async () => {
    const res = await SELF.fetch(
      new Request('https://omniwx.test/api/marine/areas?west=-16&south=47&east=8&north=62&zoom=4'),
    );
    const json = await res.json() as any;

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.areas.length).toBeGreaterThan(0);
    expect(json.areas.some((area: any) => String(area.id).startsWith('metarea-'))).toBe(false);
    expect(json.areas.some((area: any) => area.boundarySource === 'official-metoffice')).toBe(true);
  });

  it('returns a focused Met Office shipping forecast for UK sea areas', async () => {
    const cacheKey = new Request(
      'https://omniwx.test/__cache__/api/marine/official-forecast?id=metoffice-shipping-irish-sea&v=official-bulletins-v3',
    );
    await caches.default.delete(cacheKey);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(`
      <section>
        <h2 class="card-name">Irish Sea</h2>
        <p>Gale warning</p>
        <p>Southwesterly gale force 8 expected later.</p>
        <p>Wind</p>
        <p>Southwesterly 5 to 7.</p>
        <p>Sea state</p>
        <p>Moderate or rough.</p>
        <p>Weather</p>
        <p>Showers, then rain.</p>
        <p>Visibility</p>
        <p>Moderate or good.</p>
        <h2 class="card-name">Wight</h2>
        <p>Wind</p>
        <p>Northwesterly 4 or 5.</p>
      </section>
    `, {
      status: 200,
      headers: { 'content-type': 'text/html' },
    }));

    const res = await SELF.fetch(
      new Request('https://omniwx.test/api/marine/official-forecast?id=metoffice-shipping-irish-sea'),
    );
    try {
      const json = await res.json() as any;

      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.id).toBe('metoffice-shipping-irish-sea');
      expect(json.name).toBe('Irish Sea');
      expect(json.sourceLabel).toBe('Met Office Shipping Forecast');
      expect(json.status).toBe('ok');
      expect(json.headline).toBe('Irish Sea Shipping Forecast');
      expect(json.text).toContain('Southwesterly gale force 8');
      expect(json.text).not.toContain('Northwesterly 4 or 5');
      expect(json.sections.map((section: any) => section.title)).toEqual(
        expect.arrayContaining(['Wind', 'Sea state', 'Weather', 'Visibility']),
      );
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
      await caches.default.delete(cacheKey);
    }
  }, 15000);
});
