import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('forecast verification aligns live forecast values to the station observation before comparing them', async () => {
  const [worker, hook, component, land] = await Promise.all([
    readSource('omniwx-api/src/index.ts'),
    readSource('app/lib/nws/useNwsDesk.ts'),
    readSource('components/wxlab/ForecastVerification.tsx'),
    readSource('app/(tabs)/index.tsx'),
  ]);

  assert.match(worker, /const observationTimeMs = Date\.parse\(station\?\.observedAt/);
  assert.match(worker, /start <= comparisonTimeMs && comparisonTimeMs < end/);
  assert.match(worker, /alignedToObservation/);
  assert.match(hook, /comparisonTime: string \| null/);
  assert.match(hook, /alignedToObservation: boolean/);
  assert.match(land, /const verificationHourly = useMemo/);
  assert.match(land, /findClosestHour\(hourly, verificationTargetMs, forecastTimeZone\)/);
  assert.match(land, /offsetMinutes: hourlyTimeOffsetMinutes/);
});

test('verification presentation withholds claims for stale or time-incompatible data', async () => {
  const component = await readSource('components/wxlab/ForecastVerification.tsx');

  assert.match(component, /STALE_OBSERVATION_MINUTES = 120/);
  assert.match(component, /MAX_MODEL_TIME_OFFSET_MINUTES = 90/);
  assert.match(component, /nwsForecast\?\.alignedToObservation === true/);
  assert.match(component, /Waiting for a recent enough station reading to compare with the forecast/);
  assert.match(component, /Waiting for a forecast period that matches the latest station reading/);
  assert.match(component, /Not enough matching data yet/);
  assert.match(component, /function comparisonLead/);
  assert.match(component, /The forecast was \$\{magnitude\}°F/);
  assert.match(component, /Wind speeds were close to the forecast/);
  assert.match(component, /contextRow/);
  assert.match(component, /import \{ Card \}/);
  assert.match(component, /<Card style=\{styles\.card\}>/);
  assert.match(component, /theme\.semantic\.glass\.subtle/);
  assert.match(component, /How this comparison works/);
  assert.doesNotMatch(component, /Comparison paused/);
  assert.doesNotMatch(component, /comparison is withheld/);
  assert.doesNotMatch(component, /not historical model skill, a confidence rating, or a forecast guarantee/);
  assert.match(component, /Dew point/);
  assert.match(component, /Wind speed/);
  assert.doesNotMatch(component, /closest-performing model/i);
  assert.doesNotMatch(component, /Comparison pending/);
});
