import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './helpers/load-ts.mjs';

const chart = await loadTs(new URL('../app/lib/astro/forecastChart.ts', import.meta.url));

test('chart snapping selects the nearest hour and clamps at both ends', () => {
  assert.equal(chart.snapHourIndex(58, 58, 68, 72), 0);
  assert.equal(chart.snapHourIndex(126, 58, 68, 72), 1);
  assert.equal(chart.snapHourIndex(-500, 58, 68, 72), 0);
  assert.equal(chart.snapHourIndex(99999, 58, 68, 72), 71);
});

test('best-window highlighting uses an exclusive end and survives midnight', () => {
  assert.equal(chart.bestWindowContains('2027-01-02T23:00:00Z', '2027-01-02T22:00:00Z', '2027-01-03T01:00:00Z'), true);
  assert.equal(chart.bestWindowContains('2027-01-03T01:00:00Z', '2027-01-02T22:00:00Z', '2027-01-03T01:00:00Z'), false);
});

test('chart phase classification preserves daylight, twilight, night and true darkness', () => {
  const base = { isNight: false, isTrueDark: false, isCivilTwilight: false, isNauticalTwilight: false, isAstronomicalTwilight: false };
  assert.equal(chart.chartPhase(base), 'daylight');
  assert.equal(chart.chartPhase({ ...base, isCivilTwilight: true }), 'twilight');
  assert.equal(chart.chartPhase({ ...base, isNight: true }), 'night');
  assert.equal(chart.chartPhase({ ...base, isNight: true, isTrueDark: true }), 'true-dark');
});
