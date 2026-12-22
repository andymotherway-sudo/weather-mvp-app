import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const signalUrl = new URL('../app/lib/nautical/conditionSignal.ts', import.meta.url);
const builderUrl = new URL('../app/lib/nautical/buildNerdyData.ts', import.meta.url);

async function loadSignal() {
  const source = await readFile(signalUrl, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, Number, Math });
  return module.exports.getMarineConditionSignal;
}

async function loadBuilder() {
  const source = await readFile(builderUrl, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, Number, Math, Date });
  return module.exports.buildNerdyData;
}

test('very large seas can be Extreme while low wind remains a secondary driver', async () => {
  const [signal, buildNerdyData] = await Promise.all([loadSignal(), loadBuilder()]);
  const result = signal({ waveM: 3.1, windKts: 10, gustKts: null });
  const wxLab = buildNerdyData({
    conditions: {
      significantWaveHeightM: 3.1,
      windSpeedKts: 10,
      windGustKts: null,
      primarySwellPeriodS: null,
      primarySwellDirectionDeg: null,
      windDirectionDeg: null,
      seaSurfaceTempC: null,
      validAt: null,
      modelSource: 'Test model',
    },
  });

  assert.equal(result.level, 'Extreme');
  assert.deepEqual(Array.from(result.drivers), ['waves']);
  assert.match(result.text, /Very large seas/);
  assert.match(result.text, /wind is a secondary factor/);
  assert.equal(wxLab.riskScore, 58);
  assert.equal(wxLab.riskLevel, 'Moderate');
});

test('severe wind can be Extreme while small seas remain a secondary driver', async () => {
  const signal = await loadSignal();
  const result = signal({ waveM: 0.6, windKts: 36, gustKts: 39 });

  assert.equal(result.level, 'Extreme');
  assert.deepEqual(Array.from(result.drivers), ['wind']);
  assert.match(result.text, /Severe winds/);
  assert.match(result.text, /seas are a secondary factor/);
});

test('missing wind and wave data remains unknown rather than favorable', async () => {
  const signal = await loadSignal();
  const result = signal({ waveM: null, windKts: null, gustKts: null });

  assert.equal(result.level, 'Unknown');
  assert.deepEqual(Array.from(result.drivers), []);
  assert.equal(result.completeness, 'none');
});

test('mixed conditions retain the strongest measured driver', async () => {
  const signal = await loadSignal();
  const result = signal({ waveM: 1.5, windKts: 28, gustKts: 30 });

  assert.equal(result.level, 'High');
  assert.deepEqual(Array.from(result.drivers), ['wind']);
  assert.match(result.text, /Strong winds/);
});
