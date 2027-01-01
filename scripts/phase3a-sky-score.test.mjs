import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import { loadTs } from './helpers/load-ts.mjs';

async function loadSource(path, transform) {
  const source = transform(await readFile(new URL(path, import.meta.url), 'utf8'));
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
}

const sky = await loadTs(new URL('../app/lib/astro/skyScore.ts', import.meta.url));

test('terrain bonus is bounded, monotonic, and preserves missing/below-sea-level states', () => {
  assert.equal(sky.elevationBonus01(null), 0);
  assert.equal(sky.elevationBonus01(-430), 0);
  assert.equal(sky.elevationBonus01(0), 0);
  assert.ok(sky.elevationBonus01(400) > 0);
  assert.equal(sky.elevationBonus01(2500), 0.08);
  assert.equal(sky.elevationBonus01(3500), 0.08);
  assert.equal(sky.elevationBonus01(5000), 0.08);
});

const workerTerrain = await loadSource('../omniwx-api/src/index.ts', source => {
  const start = source.indexOf('function elevationBonus01Canonical');
  return `${source.slice(start, source.indexOf('\n}', start) + 2)}\nexport { elevationBonus01Canonical };`;
});

test('application and Worker terrain bonus remain numerically identical', () => {
  for (const elevation of [null, -430, 0, 400, 1000, 1500, 2500, 3500, 5000]) {
    assert.equal(sky.elevationBonus01(elevation), workerTerrain.elevationBonus01Canonical(elevation));
  }
});

const windows = await loadSource('../app/lib/astro/locationAstro.ts', source => {
  const start = source.indexOf('function parseLocalDate');
  const end = source.indexOf('function pickDarkestWindowPrecise');
  return `${source.slice(start, end)}\nexport { tonightRows, siteClock };`;
});

const row = (time, score = 80, isNight = true) => ({ time, score, isNight });

test('tonight is limited to the selected site local night and contiguous forecast hours', () => {
  const sun = {
    todaySunrise: '2026-12-31T07:00',
    todaySunset: '2026-12-31T17:30',
    tomorrowSunrise: '2027-01-01T07:00',
  };
  const rows = [
    row('2026-12-31T05:00'),
    row('2026-12-31T18:00'),
    row('2026-12-31T23:00'),
    row('2027-01-01T02:00'),
    row('2027-01-01T21:00'),
  ];
  assert.deepEqual(
    windows.tonightRows(rows, windows.siteClock(new Date('2026-12-31T19:00:00-07:00'), 'America/Phoenix'), sun),
    rows.slice(2, 4),
  );
});

test('pre-dawn selection returns only the remaining local-night rows', () => {
  const sun = {
    todaySunrise: '2027-01-01T07:00',
    todaySunset: '2026-12-31T17:30',
    tomorrowSunrise: '2027-01-02T07:00',
  };
  const rows = [row('2026-12-31T23:00'), row('2027-01-01T02:00'), row('2027-01-01T06:00'), row('2027-01-01T20:00')];
  assert.deepEqual(
    windows.tonightRows(rows, windows.siteClock(new Date('2027-01-01T06:15:00-07:00'), 'America/Phoenix'), sun),
    rows.slice(2, 3),
  );
});

test('missing solar events withhold a fabricated tonight window', () => {
  assert.deepEqual(windows.tonightRows([row('2026-12-31T20:00')], 1, { todaySunrise: null, todaySunset: null, tomorrowSunrise: null }), []);
});
