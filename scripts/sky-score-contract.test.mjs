import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

async function loadTypeScriptModule(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
}

const skyScore = await loadTypeScriptModule('../app/lib/astro/skyScore.ts');
const marineSignal = await loadTypeScriptModule('../app/lib/nautical/conditionSignal.ts');
const aviation = await loadTypeScriptModule('../app/lib/aviation/normalize.ts');

const clearInput = {
  lat: 33.4,
  lon: -111.8,
  cloudLow: 0,
  cloudMid: 0,
  cloudHigh: 0,
  cloudTotal: 0,
  visibilityM: 24000,
  windMps: 1,
  gustMps: 2,
  humidityPct: 20,
  elevationM: 400,
  aerosolIndex: 0.1,
  bortleClass: 4,
};

test('Sky Score reports insufficient quality when cloud data is absent', () => {
  const result = skyScore.computeSkyScorePoint({
    input: { ...clearInput, cloudLow: null, cloudMid: null, cloudHigh: null, cloudTotal: null },
  });
  assert.equal(result.quality.status, 'insufficient');
  assert.match(skyScore.skyScoreSummary({ score: result.score, dataQuality: result.quality }), /Cloud forecast unavailable/);
});

test('Sky Score treats precipitation as an observing blocker even with clear cloud layers', () => {
  const result = skyScore.computeSkyScorePoint({
    input: { ...clearInput, precipitationMm: 0.4, weatherCode: 61 },
  });
  assert.equal(result.score < 10, true);
  assert.match(
    skyScore.skyScoreSummary({
      score: result.score,
      precipitationMm: 0.4,
      weatherCode: 61,
      dataQuality: result.quality,
    }),
    /precipitation limits observing/i,
  );
});

test('Sky Score treats overcast cloud cover as an observing blocker', () => {
  const result = skyScore.computeSkyScorePoint({
    input: { ...clearInput, cloudTotal: 100 },
  });
  assert.equal(result.score < 10, true);
  assert.match(
    skyScore.skyScoreSummary({ score: result.score, cloudTotal: 100, dataQuality: result.quality }),
    /overcast skies block observing/i,
  );
});

test('Space dashboard distinguishes a current model estimate from an observed sky condition', async () => {
  const solar = await readFile(new URL('../app/(tabs)/solar.tsx', import.meta.url), 'utf8');

  assert.match(solar, /Cloudy model estimate now/);
  assert.match(solar, /modeled estimate matters for daylight solar observing/);
  assert.match(solar, /It is not a local sky observation/);
  assert.match(solar, /daylight solar observing as well as night-sky viewing/);
  assert.match(solar, /sky and solar observing forecast/);
  assert.doesNotMatch(solar, /Overcast now \(\$\{Math\.round/);
});

test('Sky Score selects the advertised window over a tied rounded peak', () => {
  const hours = [
    { time: '2026-11-29T20:00:00-07:00', score: 82, cloudLow: 10 },
    { time: '2026-11-29T22:00:00-07:00', score: 82, cloudLow: 65 },
  ];
  const selected = skyScore.selectSkyScoreCloudHour({
    hours,
    bestStartTime: '2026-11-29T22:00:00-07:00',
    peakScore: 82,
  });
  assert.equal(selected?.cloudLow, 65);
});

test('Sky Score selection falls back safely when the canonical window is unavailable', () => {
  const selected = skyScore.selectSkyScoreCloudHour({
    hours: [{ time: '2026-11-29T20:00:00-07:00', score: 73 }],
    bestStartTime: '2026-11-29T22:00:00-07:00',
    peakScore: 73,
  });
  assert.equal(selected?.score, 73);
  assert.equal(skyScore.selectSkyScoreCloudHour({ hours: [], peakScore: 73 }), null);
});

test('Marine signal does not treat missing wind and waves as calm', () => {
  const result = marineSignal.getMarineConditionSignal({ waveM: null, windKts: null, gustKts: null });
  assert.equal(result.level, 'Unknown');
  assert.equal(result.completeness, 'none');
  assert.match(result.text, /unavailable/);
});

test('Aviation normalization preserves missing times and flight levels as unavailable', () => {
  const result = aviation.normalizeAviationFeature({
    id: 'missing-observation-fields',
    geometry: { type: 'Point', coordinates: [-111.8, 33.4] },
    properties: { productKey: 'pirep', hazardKey: 'TURB', sourceProduct: 'PIREP' },
  });
  assert.equal(result?.issuedAt, null);
  assert.equal(result?.baseFt, null);
  assert.equal(result?.topFt, null);
});
