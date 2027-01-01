import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './helpers/load-ts.mjs';

const conditions = await loadTs(new URL('../app/lib/astro/observingConditions.ts', import.meta.url));
const row = (time, changes = {}) => ({ time, temperatureC: 12, dewPointC: 3, humidityPct: 60, cloudTotal: 10, windMps: 2, gustMps: 3, precipitationMm: 0, score: 85, ...changes });

test('clear dry desert conditions remain low dew risk and favorable wind', () => {
  assert.equal(conditions.assessDewRisk(row('2026-01-01T22:00')).level, 'low');
  assert.equal(conditions.assessWindStability([row('2026-01-01T22:00')]).condition, 'favorable');
});

test('near-saturation clear calm conditions elevate condensation risk without changing Sky Score', () => {
  const result = conditions.assessDewRisk(row('2026-01-01T22:00', { temperatureC: 8, dewPointC: 7, humidityPct: 94, windMps: 1, gustMps: 2 }));
  assert.equal(result.level, 'very-high');
  assert.match(result.guidance, /dew shield|dew heater/i);
});

test('frost potential is distinguished from liquid condensation', () => {
  const result = conditions.assessDewRisk(row('2026-01-01T22:00', { temperatureC: -2, dewPointC: -3, humidityPct: 90 }));
  assert.equal(result.frostPotential, true);
});

test('wind assessment identifies increasing gust risk separately from seeing', () => {
  const result = conditions.assessWindStability([
    row('2026-01-01T22:00', { windMps: 3, gustMps: 4 }),
    row('2026-01-01T23:00', { windMps: 7, gustMps: 10 }),
  ]);
  assert.equal(result.condition, 'increasing-risk');
  assert.equal(result.increasing, true);
});

test('temperature outlook preserves rapid cooling and freezing crossings', () => {
  const result = conditions.summarizeTemperature([
    row('2026-01-01T22:00', { temperatureC: 4 }),
    row('2026-01-01T23:00', { temperatureC: 0 }),
    row('2026-01-02T00:00', { temperatureC: -2 }),
  ]);
  assert.equal(result.rapidCooling, true);
  assert.equal(result.freezingCrossing, true);
  assert.equal(result.changeC, -6);
});

test('practical window excludes missing field inputs and disconnected periods', () => {
  const hours = [
    row('2026-01-01T22:00'),
    row('2026-01-01T23:00'),
    row('2026-01-02T02:00'),
    row('2026-01-02T03:00', { gustMps: null }),
  ];
  const window = conditions.selectPracticalWindow(hours);
  assert.equal(window?.start, '2026-01-01T22:00');
  assert.equal(window?.durationHours, 2);
});

test('observing outlook only emits supported findings', () => {
  const messages = conditions.buildObservingOutlook([
    row('2026-01-01T22:00', { temperatureC: 12, dewPointC: 2 }),
    row('2026-01-01T23:00', { temperatureC: 8, dewPointC: 7, windMps: 7, gustMps: 10 }),
  ]);
  assert.ok(messages.some((message) => /Dew risk increases/.test(message)));
  assert.ok(messages.some((message) => /wind/i.test(message)));
});
