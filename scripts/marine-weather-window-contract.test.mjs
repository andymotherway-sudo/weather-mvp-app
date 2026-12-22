import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const evaluatorUrl = new URL('../app/lib/nautical/marineWeatherWindow.ts', import.meta.url);
const explorerUrl = new URL('../components/maps/MarineWeatherWindowExplorer.tsx', import.meta.url);
const inspectorUrl = new URL('../components/maps/MarinePointForecastInspector.tsx', import.meta.url);

async function loadEvaluator() {
  const source = await readFile(evaluatorUrl, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, Number, Math, Date, Intl });
  return module.exports;
}

function hour(overrides = {}) {
  return {
    validAt: '2026-12-22T20:00:00.000Z',
    wind: { speedKts: 10, directionDeg: 290 },
    windGustKts: 13,
    totalWave: { heightM: 0.9, directionDeg: 285 },
    primarySwell: { periodS: 11, directionDeg: 280 },
    oceanCurrent: { speedKts: 0.6, directionDeg: 150 },
    ...overrides,
  };
}

const preferences = { maxWindKts: 15, maxWaveHeightM: 1.2, minWavePeriodS: 8, timePreference: 'any' };

test('lower-demand windows remain preference comparisons, not safety determinations', async () => {
  const api = await loadEvaluator();
  const result = api.assessMarineWeatherWindow(hour(), preferences, 'America/Los_Angeles');
  assert.equal(result.status, 'lower_demand');
  assert.match(result.summary, /Lower forecast winds and seas/);
  assert.ok(result.contributors.some((line) => /within your selected preferences/.test(line)));
});

test('low wind with large swell exceeds the selected wave preference', async () => {
  const api = await loadEvaluator();
  const result = api.assessMarineWeatherWindow(hour({ totalWave: { heightM: 2.4, directionDeg: 285 } }), preferences, 'America/Los_Angeles');
  assert.equal(result.status, 'exceeds_preferences');
  assert.ok(result.contributors.some((line) => /Wave height/.test(line)));
});

test('missing forecast values never become a favorable window', async () => {
  const api = await loadEvaluator();
  const result = api.assessMarineWeatherWindow(hour({ windGustKts: null }), preferences, 'America/Los_Angeles');
  assert.equal(result.status, 'incomplete');
  assert.match(result.contributors[0], /not treated as favorable/);
});

test('opposed wind and waves are called out even when basic thresholds are met', async () => {
  const api = await loadEvaluator();
  const result = api.assessMarineWeatherWindow(hour({ wind: { speedKts: 10, directionDeg: 0 }, totalWave: { heightM: 0.9, directionDeg: 180 } }), preferences, 'America/Los_Angeles');
  assert.equal(result.status, 'exceeds_preferences');
  assert.equal(result.windWaveAngleDeg, 180);
  assert.ok(result.contributors.some((line) => /opposed/.test(line)));
});

test('a selected time window excludes rather than rewards outside intervals', async () => {
  const api = await loadEvaluator();
  const result = api.assessMarineWeatherWindow(hour(), { ...preferences, timePreference: 'morning' }, 'America/Los_Angeles');
  assert.equal(result.status, 'outside_time_preference');
});

test('weather-window cards select the existing timeline without camera commands or safety wording', async () => {
  const [explorerSource, inspectorSource] = await Promise.all([readFile(explorerUrl, 'utf8'), readFile(inspectorUrl, 'utf8')]);
  assert.match(explorerSource, /onSelectFrame\(index\)/);
  assert.match(inspectorSource, /onSelectFrame=\{onSetFrame\}/);
  assert.match(explorerSource, /not safety limits or a departure recommendation/);
  assert.match(explorerSource, /Official marine forecasts and warnings remain/);
  assert.doesNotMatch(explorerSource, /safe to depart|setCamera|MapLibre/);
});
