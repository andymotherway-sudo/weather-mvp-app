import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const timelineUrl = new URL('../app/lib/maps/marineForecastTimeline.ts', import.meta.url);
const fixtureUrl = new URL('../app/lib/nautical/marineForecastPreviewFixture.ts', import.meta.url);
const mapUrl = new URL('../app/(tabs)/maps.tsx', import.meta.url);
const componentUrl = new URL('../components/maps/MarineForecastTimeline.tsx', import.meta.url);
const previewGateUrl = new URL('../app/lib/maps/marineForecastPreview.ts', import.meta.url);

async function loadTimeline() {
  const source = await readFile(timelineUrl, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, Number, Math, Date, Set });
  return module.exports;
}

async function loadPreviewGate() {
  const source = await readFile(previewGateUrl, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports });
  return module.exports;
}

test('the timeline uses the fixture valid times without inventing intermediate frames', async () => {
  const [timeline, fixtureSource] = await Promise.all([loadTimeline(), readFile(fixtureUrl, 'utf8')]);
  const validTimes = [...fixtureSource.matchAll(/validAt: '([^']+)'/g)].map((match) => match[1]);
  const fixtureHours = validTimes.map((validAt) => ({ validAt }));
  const contract = { hours: fixtureHours };

  assert.equal(timeline.usableMarineTimelineHours(contract).length, validTimes.length);
  assert.deepEqual(
    Array.from(timeline.usableMarineTimelineHours(contract), (hour) => hour.validAt),
    validTimes,
  );
});

test('rapid scrubbing and playback remain bounded to real frames', async () => {
  const timeline = await loadTimeline();
  const frameCount = 7;

  for (let index = -30; index <= 30; index += 1) {
    const frame = timeline.clampMarineTimelineFrame(index, frameCount);
    assert.ok(frame >= 0 && frame < frameCount);
  }
  assert.equal(timeline.nextMarineTimelineFrame(6, frameCount), 0);
  assert.equal(timeline.nextMarineTimelineFrame(-1, frameCount), 1);
});

test('prefetch is limited to adjacent frames and cannot expand to a seven-day download', async () => {
  const timeline = await loadTimeline();
  assert.deepEqual(Array.from(timeline.nearbyMarineTimelineFrames(3, 7)), [4, 2]);
  assert.ok(timeline.nearbyMarineTimelineFrames(3, 168, 99).length <= 4);
  assert.deepEqual(Array.from(timeline.nearbyMarineTimelineFrames(0, 1)), []);
});

test('point forecasts never activate a spatial map layer, and a source switch requires matching verified frames', async () => {
  const timeline = await loadTimeline();
  assert.equal(timeline.marineSpatialLayersAvailable({ hours: [] }), false);
  const validAt = '2026-12-20T20:00:00.000Z';
  const supportedSource = { id: 'provider-a', verified: true, frameIsos: [validAt], layerIds: ['wind'] };
  const mismatchedSource = { id: 'provider-b', verified: true, frameIsos: [], layerIds: ['wind', 'totalWave'] };

  assert.equal(timeline.supportsMarineSpatialLayer(supportedSource, 'wind', validAt), true);
  assert.equal(timeline.supportsMarineSpatialLayer(mismatchedSource, 'wind', validAt), false);
  assert.equal(timeline.supportsMarineSpatialLayer({ ...supportedSource, verified: false }, 'wind', validAt), false);
});

test('the map timeline remains camera-independent and clearly identifies fixture-only data', async () => {
  const [mapSource, componentSource] = await Promise.all([readFile(mapUrl, 'utf8'), readFile(componentUrl, 'utf8')]);

  assert.match(mapSource, /<MarineForecastTimeline/);
  assert.match(mapSource, /This only advances the fixture point's valid time/);
  assert.doesNotMatch(componentSource, /MapLibre|mapCameraRef|setCamera|Camera/);
  assert.match(componentSource, /FIXTURE DATA/);
  assert.match(componentSource, /Spatial map layers are unavailable/);
  assert.match(componentSource, /disabled={!spatialLayersAvailable}/);
  assert.match(componentSource, /Forecast valid/);
  assert.doesNotMatch(componentSource, /Forecast hour \$\{index \+ 1\} of/);
});

test('fixture forecast controls are development-only', async () => {
  const [gate, mapSource, nauticalSource] = await Promise.all([
    loadPreviewGate(),
    readFile(mapUrl, 'utf8'),
    readFile(new URL('../app/(tabs)/nautical.tsx', import.meta.url), 'utf8'),
  ]);
  assert.equal(gate.isMarineForecastPreviewEnabled(true), true);
  assert.equal(gate.isMarineForecastPreviewEnabled(false), false);
  assert.match(mapSource, /marineForecastPreviewEnabled && isFocused/);
  assert.match(mapSource, /state\.viewId === 'mariner' && marineForecastPreviewEnabled/);
  assert.match(nauticalSource, /isMarineForecastPreviewEnabled\(__DEV__\)/);
});
