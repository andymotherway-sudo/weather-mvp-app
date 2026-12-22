import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const nauticalUrl = new URL('../app/(tabs)/nautical.tsx', import.meta.url);
const signalUrl = new URL('../app/lib/nautical/conditionSignal.ts', import.meta.url);

test('Nautical keeps forecast, buoy, and tide sources distinct', async () => {
  const nautical = await readFile(nauticalUrl, 'utf8');

  assert.match(nautical, /Tide predictions: \{supportsTides \? station\.name/);
  assert.match(nautical, /Sea state:/);
  assert.match(nautical, /buoy observation/);
  assert.match(nautical, /NOAA predictions for \{station\.name\} · MLLW datum · Not a live water-level observation/);
  assert.match(nautical, /Marine sources/);
});

test('Nautical wxLab retains scientific groups without duplicate total-wave labels', async () => {
  const nautical = await readFile(nauticalUrl, 'utf8');

  for (const label of ['Overview', 'Waves', 'Wind', 'Hazards', 'Air-sea physics', 'Data quality']) {
    assert.match(nautical, new RegExp(`>${label}<`));
  }
  assert.match(nautical, /k="Primary swell height"/);
  assert.match(nautical, /k="Significant wave height"/);
  assert.match(nautical, /Composite exposure/);
  assert.match(nautical, /Data confidence/);
  assert.match(nautical, /showWhenUnavailable/);
  assert.match(nautical, /maximumFractionDigits: 2/);
});

test('Nautical risk language remains a planning aid rather than an official advisory', async () => {
  const [nautical, signal] = await Promise.all([
    readFile(nauticalUrl, 'utf8'),
    readFile(signalUrl, 'utf8'),
  ]);

  assert.match(nautical, /This risk summary is a planning aid\. Check official marine forecasts and advisories before departure\./);
  assert.match(signal, /drivers: \('waves' \| 'wind'\)\[\]/);
  assert.match(signal, /Very large seas are indicated; wind is a secondary factor/);
  assert.match(signal, /Severe winds are indicated; seas are a secondary factor/);
  assert.match(signal, /text: 'Wind and wave data are unavailable\. Check official marine forecasts and advisories before departure\.'/);
});
