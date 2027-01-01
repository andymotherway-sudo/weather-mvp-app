import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadTs } from './helpers/load-ts.mjs';
import ts from 'typescript';

const sky = await loadTs(new URL('../app/lib/astro/skyScore.ts', import.meta.url));
async function loadWorkerFns() {
  const source = await readFile(new URL('../omniwx-api/src/index.ts', import.meta.url), 'utf8');
  const start = source.indexOf('function computeCloudPenaltyCanonical');
  const end = source.indexOf('function computeSurfaceStability01Canonical');
  const aerosolStart = source.indexOf('function normalizeAerosolIndex');
  const aerosolEnd = source.indexOf('function aerosolLabelForIndex');
  const compiled = ts.transpileModule(
    `const clamp01=(n)=>Math.max(0,Math.min(1,n)); const pct01Sky=(n)=>n==null?null:clamp01(n/100);\n${source.slice(start, end)}\n${source.slice(aerosolStart, aerosolEnd)}\nexport { computeCloudPenaltyCanonical, computeTransparency01Canonical, normalizeAerosolIndex };`,
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
}
const worker = await loadWorkerFns();

const base = {
  lat: 33.4, lon: -111.8, cloudLow: 0, cloudMid: 0, cloudHigh: 0, cloudTotal: 0,
  precipitationMm: 0, visibilityM: 24000, windMps: 1, gustMps: 2,
  humidityPct: 30, elevationM: 0, aerosolIndex: 0, bortleClass: 4,
};

test('cloud obstruction is monotonic, bounded and continuous across former thresholds', () => {
  let previous = 101;
  for (const cloudTotal of [0, 10, 25, 50, 75, 85, 89, 90, 94, 95, 97, 98, 99, 100]) {
    const result = sky.computeSkyScorePoint({ input: { ...base, cloudTotal }, darknessScore: 1, moonIsUp: false });
    assert.ok(result.score <= previous);
    previous = result.score;
  }
  const a = sky.computeSkyScorePoint({ input: { ...base, cloudTotal: 89 }, darknessScore: 1, moonIsUp: false });
  const b = sky.computeSkyScorePoint({ input: { ...base, cloudTotal: 90 }, darknessScore: 1, moonIsUp: false });
  assert.ok(a.score - b.score <= 4);
});

test('application and Worker transparency remain numerically aligned', () => {
  for (const input of [
    base,
    { ...base, cloudTotal: 50, cloudLow: 30, cloudMid: 40, cloudHigh: 20, humidityPct: 70, visibilityM: 12000 },
    { ...base, cloudTotal: 95, cloudLow: 90, cloudMid: 80, cloudHigh: 70, humidityPct: 90, visibilityM: 5000 },
  ]) {
    const app = sky.computeTransparency01(input);
    const workerValue = worker.computeTransparency01Canonical(input);
    assert.ok(Math.abs(app - workerValue) < 1e-12);
  }
});

test('controlled atmospheric scenarios preserve dominant limiting factors', () => {
  const score = (changes) => sky.computeSkyScorePoint({ input: { ...base, ...changes }, darknessScore: 1, moonIsUp: false }).score;
  assert.equal(score({ cloudTotal: 100 }), 0);
  assert.ok(score({ elevationM: 5000, aerosolIndex: 0.9 }) < score({ elevationM: 0, aerosolIndex: 0 }));
  assert.ok(score({ precipitationMm: 1, weatherCode: 61 }) <= 8);
  assert.ok(score({ cloudTotal: 0, humidityPct: 100 }) < score({ cloudTotal: 0, humidityPct: 30 }));
  assert.ok(score({ cloudTotal: null, cloudLow: null, cloudMid: null, cloudHigh: null }) == null);
});

test('missing aerosol data is neutral context, never inferred smoke', () => {
  const result = sky.computeSkyScorePoint({ input: { ...base, aerosolIndex: null }, darknessScore: 1, moonIsUp: false });
  assert.equal(result.parts.aerosols, 0.5);
  assert.equal(sky.skyScoreSummary({ score: result.score, aerosolIndex: null, dataQuality: result.quality }).includes('Smoke'), false);
});

test('aerosol partial data cannot improve the normalized loading index', () => {
  const full = worker.normalizeAerosolIndex({ aerosolOpticalDepth: 0.35, pm25: 28, pm10: 60, dust: 70, usAqi: 110 });
  const missingUnfavorable = worker.normalizeAerosolIndex({ aerosolOpticalDepth: null, pm25: 28, pm10: 60, dust: 70, usAqi: 110 });
  const missingSeveral = worker.normalizeAerosolIndex({ aerosolOpticalDepth: null, pm25: null, pm10: 60, dust: 70, usAqi: 110 });
  assert.ok(missingUnfavorable >= full, `missing AOD improved loading: ${full} -> ${missingUnfavorable}`);
  assert.ok(missingSeveral >= full, `missing AOD/PM2.5 improved loading: ${full} -> ${missingSeveral}`);
  assert.equal(worker.normalizeAerosolIndex({ aod: null, pm25: null, pm10: null, dust: null, usAqi: null }), null);
});

test('aerosol zero measurements remain valid and are distinct from missing', () => {
  const zero = worker.normalizeAerosolIndex({ aerosolOpticalDepth: 0, pm25: 0, pm10: 0, dust: 0, usAqi: 0 });
  const missing = worker.normalizeAerosolIndex({ aerosolOpticalDepth: null, pm25: null, pm10: null, dust: null, usAqi: null });
  assert.ok(zero >= 0 && zero < 0.01);
  assert.equal(missing, null);
});
