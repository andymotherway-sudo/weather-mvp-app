import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './helpers/load-ts.mjs';

const chart = await loadTs(new URL('../app/lib/astro/forecastChart.ts', import.meta.url));

test('chart snapping selects the nearest hour and clamps at both ends', () => {
  assert.equal(chart.snapHourIndex(0, 68, 72), 0);
  assert.equal(chart.snapHourIndex(68, 68, 72), 1);
  assert.equal(chart.snapHourIndex(102, 68, 72), 2);
  assert.equal(chart.snapHourIndex(-500, 68, 72), 0);
  assert.equal(chart.snapHourIndex(99999, 68, 72), 71);
});

test('chart offsets round-trip to the same hour across the full horizon', () => {
  for (const index of [0, 1, 3, 7, 12, 24, 48, 71]) {
    const offset = chart.chartOffsetForHour(index, 68, 72);
    assert.equal(chart.snapHourIndex(offset, 68, 72), index);
  }
});

test('selection persists by forecast timestamp while a rerender changes the array identity', () => {
  const times = ['19:00', '20:00', '21:00', '22:00', '23:00', '00:00'];
  assert.equal(chart.preserveSelectedIndex(times, '22:00', 0), 3);
  assert.equal(chart.preserveSelectedIndex([...times], '00:00', 0), 5);
  assert.equal(chart.preserveSelectedIndex(times, 'missing', 2), 2);
  assert.equal(chart.preserveSelectedIndex([], '22:00', 4), 0);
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
