import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const adapterUrl = new URL('../app/lib/nautical/openMeteoMarineAdapter.ts', import.meta.url);
const cachePolicyUrl = new URL('../app/lib/nautical/marineForecastCachePolicy.ts', import.meta.url);
const bridgeUrl = new URL('../app/lib/nautical/sevenDayMarineForecast.ts', import.meta.url);
const areasUrl = new URL('../app/lib/nautical/areas.ts', import.meta.url);

async function loadModule(url) {
  const source = await readFile(url, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, Number, Math, Date });
  return module.exports;
}

test('adapter converts timezone=auto hourly timestamps into correct UTC forecast validity', async () => {
  const { adaptOpenMeteoMarineForecast } = await loadModule(adapterUrl);
  const forecast = adaptOpenMeteoMarineForecast({
    payload: {
      latitude: 32.875,
      longitude: -117.25,
      timezone: 'America/Los_Angeles',
      utc_offset_seconds: -25200,
      hourly_units: { wind_speed_10m: 'm/s', wind_gusts_10m: 'm/s', ocean_current_velocity: 'm/s' },
      hourly: {
        time: ['2026-12-22T05:00'],
        wave_height: [1.8], wave_period: [10], wave_direction: [285],
        wind_wave_height: [0.6], wind_wave_period: [4], wind_wave_direction: [300],
        swell_wave_height: [1.5], swell_wave_period: [12], swell_wave_direction: [280],
        wind_speed_10m: [6], wind_gusts_10m: [8], wind_direction_10m: [305],
        ocean_current_velocity: [0.4], ocean_current_direction: [145], sea_surface_temperature: [16.1],
      },
    },
    requestedPoint: { lat: 32.866, lon: -117.257 },
    fetchedAt: '2026-12-22T12:01:00.000Z',
  });

  assert.equal(forecast.hours[0].validAt, '2026-12-22T12:00:00.000Z');
  assert.equal(forecast.hours[0].primarySwell.heightM, 1.5);
  assert.equal(forecast.hours[0].secondarySwell, null);
  assert.equal(forecast.hours[0].oceanCurrent.directionConvention, 'toward_true_north');
});

test('adapter preserves missing swell and current fields instead of substituting total wave data', async () => {
  const { adaptOpenMeteoMarineForecast } = await loadModule(adapterUrl);
  const forecast = adaptOpenMeteoMarineForecast({
    payload: {
      hourly_units: { wind_speed_10m: 'm/s' },
      hourly: { time: ['2026-12-22T12:00Z'], wave_height: [2.2], wind_speed_10m: [4] },
    },
    requestedPoint: { lat: 33.0, lon: -118.0 },
    fetchedAt: '2026-12-22T12:01:00.000Z',
  });

  assert.equal(forecast.availability, 'partial');
  assert.equal(forecast.hours[0].totalWave.heightM, 2.2);
  assert.equal(forecast.hours[0].primarySwell.heightM, null);
  assert.equal(forecast.hours[0].windWave.heightM, null);
  assert.equal(forecast.hours[0].oceanCurrent, null);
});

test('adapter records a displaced offshore grid point without replacing the requested position', async () => {
  const { adaptOpenMeteoMarineForecast } = await loadModule(adapterUrl);
  const forecast = adaptOpenMeteoMarineForecast({
    payload: {
      latitude: 32.75, longitude: -117.5,
      hourly: { time: ['2026-12-22T12:00Z'], wave_height: [1.2] },
    },
    requestedPoint: { lat: 32.866, lon: -117.257 },
    fetchedAt: '2026-12-22T12:01:00.000Z',
  });

  assert.equal(forecast.requestedPoint.lat, 32.866);
  assert.equal(forecast.requestedPoint.lon, -117.257);
  assert.equal(forecast.gridPoint?.lat, 32.75);
  assert.equal(forecast.gridPoint?.lon, -117.5);
  assert.ok((forecast.quality.gridDisplacementKm ?? 0) > 10);
  assert.match(forecast.quality.notices.join(' '), /Returned marine grid/);
});

test('cache policy distinguishes fresh, stale, expired and exact planning estimates', async () => {
  const { marineForecastAgeState, estimateMarineForecastCalls } = await loadModule(cachePolicyUrl);
  const freshAt = '2026-12-22T12:00:00.000Z';
  const contract = { fetchedAt: freshAt };
  assert.equal(marineForecastAgeState(contract, Date.parse(freshAt) + 59 * 60 * 1000), 'fresh');
  assert.equal(marineForecastAgeState(contract, Date.parse(freshAt) + 61 * 60 * 1000), 'stale');
  assert.equal(marineForecastAgeState(contract, Date.parse(freshAt) + 13 * 60 * 60 * 1000), 'expired');
  assert.equal(estimateMarineForecastCalls({ mau: 100, cacheHitRate: 0.95 }).weightedCalls, 40);
  assert.equal(estimateMarineForecastCalls({ mau: 1_000, cacheHitRate: 0.85 }).weightedCalls, 1_200);
  assert.equal(estimateMarineForecastCalls({ mau: 10_000, cacheHitRate: 0.92, weightedRequestMultiplier: 2 }).weightedCalls, 12_800);
});

test('live Marine Outlook screen consumes the normalized Worker contract', async () => {
  const [bridge, nautical] = await Promise.all([
    readFile(bridgeUrl, 'utf8'),
    readFile(new URL('../app/(tabs)/nautical.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(bridge, /adaptOpenMeteoMarineForecast/);
  assert.match(bridge, /\/api\/marine\/forecast/);
  assert.match(nautical, /useLiveMarineForecast/);
  assert.match(nautical, /MarineForecastSeriesChart/);
  assert.match(nautical, /Selected point/);
});

test('Nautical retains global marine area coverage', async () => {
  const { MARINE_AREAS } = await loadModule(areasUrl);
  const ids = new Set(MARINE_AREAS.map((area) => area.id));
  for (const id of [
    'GL_LAKES', 'GL_LAKE_SUPERIOR', 'GL_LAKE_MICHIGAN', 'GL_LAKE_HURON',
    'GL_LAKE_ERIE', 'GL_LAKE_ONTARIO', 'NORTH_SEA', 'CORAL_TASMAN_SEAS',
    'INDIAN_OCEAN', 'MEDITERRANEAN', 'SATL_SOUTH', 'SPAC_SOUTH_WEST',
  ]) assert.ok(ids.has(id), `expected restored area ${id}`);
  for (const id of ['NORTH_SEA', 'MEDITERRANEAN', 'CORAL_TASMAN_SEAS', 'INDIAN_OCEAN']) {
    const area = MARINE_AREAS.find((candidate) => candidate.id === id);
    assert.ok(area);
    assert.ok(Number.isFinite((area.bounds.minLat + area.bounds.maxLat) / 2));
    assert.ok(Number.isFinite((area.bounds.minLon + area.bounds.maxLon) / 2));
  }
  assert.equal(MARINE_AREAS.find((area) => area.id === 'NORTH_SEA').supportsTides, false);
});

test('map layer keeps curated polygons when official marine zones omit them', async () => {
  const mapLayer = await readFile(new URL('../app/lib/maps/useMarineMapLayer.ts', import.meta.url), 'utf8');
  assert.match(mapLayer, /curatedMarineAreasToManifest/);
  assert.match(mapLayer, /marineAreaIntersectsViewport/);
  assert.match(mapLayer, /useAllBuoyDetails\(marineDataEnabled\)/);
});

test('Great Lakes zone navigation carries the selected polygon centroid into model forecast lookup', async () => {
  const mapSource = await readFile(new URL('../app/(tabs)/maps.tsx', import.meta.url), 'utf8');
  const zoneRoute = mapSource.slice(mapSource.indexOf("pathname: '/nautical/zone/[zoneId]'"));
  assert.match(zoneRoute, /selectedMarineZone\.centroid\?\.latitude/);
  assert.match(zoneRoute, /selectedMarineZone\.centroid\?\.longitude/);
  assert.match(zoneRoute, /selectedMarineFeature\?\.lat/);
  assert.match(zoneRoute, /selectedMarineFeature\?\.lon/);
  assert.match(zoneRoute, /lat:\s*Number\.isFinite/);
  assert.match(zoneRoute, /lon:\s*Number\.isFinite/);
});

test('precise regional polygons suppress only coarse METAREA context on the map', async () => {
  const mapLayer = await readFile(new URL('../app/lib/maps/useMarineMapLayer.ts', import.meta.url), 'utf8');
  assert.match(mapLayer, /preciseOfficialAreas/);
  assert.match(mapLayer, /marineAreaBoundsOverlap/);
  assert.match(mapLayer, /marineAreaCoversPoint/);
  assert.match(mapLayer, /area\.boundarySource\?\.startsWith\('official-'\)/);
  assert.match(mapLayer, /area\.boundarySource !== 'metarea-context'/);
});
