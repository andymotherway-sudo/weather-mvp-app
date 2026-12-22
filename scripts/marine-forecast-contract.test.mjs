import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const fixtureUrl = new URL('./fixtures/marine-forecast-v1.fixture.json', import.meta.url);
const contractUrl = new URL('../app/lib/nautical/marineForecastContract.ts', import.meta.url);

test('marine forecast v1 preserves field provenance and component distinctions', async () => {
  const fixture = JSON.parse(await readFile(fixtureUrl, 'utf8'));
  const source = await readFile(contractUrl, 'utf8');
  const hour = fixture.hours[0];

  assert.equal(fixture.schemaVersion, 'marine-forecast-v1');
  assert.equal(fixture.source.license, 'commercial_required');
  assert.equal(hour.totalWave.directionConvention, 'from_true_north');
  assert.equal(hour.oceanCurrent.directionConvention, 'toward_true_north');
  assert.notDeepEqual(hour.totalWave, hour.primarySwell);
  assert.equal(hour.secondarySwell, null);
  assert.equal(fixture.quality.gridDisplacementKm, 1.3);
  assert.deepEqual(fixture.quality.missingFields, ['secondary swell']);
  assert.ok(Date.parse(fixture.freshness.validUntil) > Date.parse(fixture.freshness.validFrom));
  assert.match(source, /secondarySwell: MarineWaveComponent \| null/);
  assert.match(source, /directionConvention: 'from_true_north'/);
  assert.match(source, /directionConvention: MarineDirectionConvention/);
  assert.match(source, /license: 'commercial_required' \| 'commercial_licensed' \| 'official_public'/);
  assert.match(source, /gridDisplacementKm: number \| null/);
  assert.match(source, /missingFields: string\[\]/);
});

test('marine forecast v1 reserves explicit unavailable and stale states', async () => {
  const source = await readFile(contractUrl, 'utf8');

  assert.match(source, /'out_of_coverage'/);
  assert.match(source, /'stale'/);
  assert.match(source, /'unavailable'/);
  assert.match(source, /maxAgeMinutes/);
});
