import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const adapterUrl = new URL('../app/lib/nautical/openMeteoMarineAdapter.ts', import.meta.url);
const cachePolicyUrl = new URL('../app/lib/nautical/marineForecastCachePolicy.ts', import.meta.url);
const fixtureUrl = new URL('./fixtures/marine-forecast-v1.fixture.json', import.meta.url);
const uncoveredFixtureUrl = new URL('./fixtures/marine-forecast-out-of-coverage.fixture.json', import.meta.url);

test('marine adapter keeps wave systems distinct and preserves directional conventions', async () => {
  const [adapter, fixture] = await Promise.all([
    readFile(adapterUrl, 'utf8'),
    readFile(fixtureUrl, 'utf8').then(JSON.parse),
  ]);

  assert.equal(fixture.quality.gridDisplacementKm, 1.3);
  assert.match(adapter, /swell_wave_height/);
  assert.match(adapter, /wind_wave_height/);
  assert.match(adapter, /secondary_swell_wave_height/);
  assert.match(adapter, /'from_true_north'/);
  assert.match(adapter, /'toward_true_north'/);
  assert.doesNotMatch(adapter, /primarySwellHeightM: waveHeightM/);
});

test('marine adapter reserves explicit unsupported-coast and stale-cache states', async () => {
  const [adapter, cachePolicy, uncovered] = await Promise.all([
    readFile(adapterUrl, 'utf8'),
    readFile(cachePolicyUrl, 'utf8'),
    readFile(uncoveredFixtureUrl, 'utf8').then(JSON.parse),
  ]);

  assert.equal(uncovered.hourly.time.length, 0);
  assert.match(adapter, /'out_of_coverage'/);
  assert.match(adapter, /gridDisplacementKm/);
  assert.match(cachePolicy, /MARINE_FORECAST_FRESH_TTL_MS/);
  assert.match(cachePolicy, /MARINE_FORECAST_STALE_TTL_MS/);
  assert.match(cachePolicy, /estimateMarineForecastCalls/);
});
