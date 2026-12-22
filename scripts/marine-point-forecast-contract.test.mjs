import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const pointUrl = new URL('../app/lib/maps/marinePointForecast.ts', import.meta.url);
const mapUrl = new URL('../app/(tabs)/maps.tsx', import.meta.url);
const inspectorUrl = new URL('../components/maps/MarinePointForecastInspector.tsx', import.meta.url);

async function loadPointForecast() {
  const source = await readFile(pointUrl, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, Number, Math, Date });
  return module.exports;
}

function fixture(overrides = {}) {
  return {
    availability: 'available',
    gridPoint: { lat: 32.875, lon: -117.25 },
    freshness: { validUntil: '2026-12-26T20:00:00.000Z' },
    ...overrides,
  };
}

test('a point inside declared fixture coverage preserves the requested point and returned grid point', async () => {
  const api = await loadPointForecast();
  const point = { lat: 32.866, lon: -117.257 };
  const result = api.resolveMarinePointForecast(point, fixture(), { nowMs: Date.parse('2026-12-22T12:00:00.000Z') });

  assert.equal(result.status, 'available');
  assert.deepEqual(result.point, point);
  assert.deepEqual(result.gridPoint, { lat: 32.875, lon: -117.25 });
  assert.ok(result.gridDistanceKm > 0);
});

test('out-of-coverage and stale fixture forecasts are withheld rather than projected across the ocean', async () => {
  const api = await loadPointForecast();
  const outside = api.resolveMarinePointForecast({ lat: 47.6, lon: -122.3 }, fixture(), { nowMs: Date.parse('2026-12-22T12:00:00.000Z') });
  const stale = api.resolveMarinePointForecast({ lat: 32.866, lon: -117.257 }, fixture(), { nowMs: Date.parse('2026-12-27T12:00:00.000Z') });

  assert.equal(outside.status, 'unavailable');
  assert.match(outside.reason, /No fixture forecast covers/);
  assert.equal(stale.status, 'stale');
});

test('buoy comparisons require matching times and compatible variables', async () => {
  const api = await loadPointForecast();
  const hour = { validAt: '2026-12-22T20:00:00.000Z', totalWave: { heightM: 1.2 }, wind: { speedKts: 9 } };
  const buoy = { id: 'TEST1', observedAt: '2026-12-22T20:15:00.000Z', lat: 32.9, lon: -117.2, significantWaveHeightM: 1.4, windSpeedKts: 11 };
  const match = api.compareMarineForecastWithBuoy(hour, { lat: 32.875, lon: -117.25 }, buoy);
  const mismatchedTime = api.compareMarineForecastWithBuoy({ ...hour, validAt: '2026-12-23T20:00:00.000Z' }, { lat: 32.875, lon: -117.25 }, buoy);
  const missingVariables = api.compareMarineForecastWithBuoy({ ...hour, totalWave: { heightM: null }, wind: { speedKts: null } }, { lat: 32.875, lon: -117.25 }, buoy);

  assert.equal(match.buoyId, 'TEST1');
  assert.equal(match.waveDifferenceM, 0.19999999999999996);
  assert.equal(match.windDifferenceKts, 2);
  assert.equal(mismatchedTime, null);
  assert.equal(missingVariables, null);
});

test('model differences require independently identified sources and exact valid-time alignment', async () => {
  const api = await loadPointForecast();
  const validAt = '2026-12-22T20:00:00.000Z';
  const first = { id: 'a', providerId: 'fixture-a', label: 'Fixture A', forecast: { hours: [{ validAt, wind: { speedKts: 10 }, totalWave: { heightM: 1.2 }, primarySwell: { heightM: 0.9 }, oceanCurrent: { speedKts: 0.7 } }] } };
  const second = { id: 'b', providerId: 'fixture-b', label: 'Fixture B', forecast: { hours: [{ validAt, wind: { speedKts: 13 }, totalWave: { heightM: 1.5 }, primarySwell: { heightM: 1.0 }, oceanCurrent: { speedKts: 0.8 } }] } };
  const comparison = api.compareIndependentMarineModels(first, second, validAt);

  assert.equal(comparison.firstModel, 'Fixture A');
  assert.equal(comparison.secondModel, 'Fixture B');
  assert.equal(comparison.windDifferenceKts, 3);
  assert.equal(comparison.totalWaveDifferenceM, 0.30000000000000004);
  assert.equal(api.compareIndependentMarineModels(first, { ...second, providerId: 'fixture-a' }, validAt), null);
  assert.equal(api.compareIndependentMarineModels(first, second, '2026-12-23T20:00:00.000Z'), null);
});

test('the inspector remains a local map sheet without fabricated consensus or camera commands', async () => {
  const [mapSource, inspectorSource] = await Promise.all([readFile(mapUrl, 'utf8'), readFile(inspectorUrl, 'utf8')]);
  assert.match(mapSource, /resolveMarinePointForecast\(pressCoords/);
  assert.match(mapSource, /MarinePointForecastInspector/);
  assert.match(mapSource, /Marine point inspection is deliberately camera-neutral/);
  assert.doesNotMatch(inspectorSource, /consensus score|model agreement/);
  assert.match(inspectorSource, /second independent model is unavailable/);
  assert.match(inspectorSource, /No compatible buoy observation/);
});
