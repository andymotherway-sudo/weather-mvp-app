import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './helpers/load-ts.mjs';

const profiles = await loadTs(new URL('../app/lib/astro/observingProfiles.ts', import.meta.url));
const conditions = await loadTs(new URL('../app/lib/astro/observingConditions.ts', import.meta.url));
const bz = await loadTs(new URL('../app/lib/spaceweather/bz.ts', import.meta.url));
const row = (time, changes = {}) => ({
  time, timeLabel: time.slice(11, 16), score: 80, label: '', summary: '', isNight: true,
  isCivilTwilight: false, isNauticalTwilight: false, isAstronomicalTwilight: false, isTrueDark: true,
  cloudTotal: 10, cloudLow: 5, cloudMid: 5, cloudHigh: 5, visibilityM: 30000, windMps: 2, gustMps: 3,
  precipitationMm: 0, weatherCode: 0, temperatureC: 12, dewPointC: 4, apparentTemperatureC: 12,
  humidityPct: 60, windDirectionDeg: 0, moonIsUp: false, moonIlluminationPct: 0, ...changes,
});

test('all 48 observing profile combinations produce equipment-aware assessments', () => {
  const hours = [row('2027-01-01T22:00:00Z'), row('2027-01-01T23:00:00Z'), row('2027-01-02T00:00:00Z')];
  for (const interest of profiles.OBSERVING_INTERESTS) for (const equipment of profiles.EQUIPMENT_PROFILES) {
    const result = profiles.assessObservingProfile({ profile: interest.id, equipment: equipment.id, hours, generalScore: 80 });
    assert.ok(result.suitability !== 'insufficient');
    assert.ok(result.window && result.window.end > result.window.start);
  }
});

test('rain and missing precipitation never qualify a practical window', () => {
  const wet = [row('2027-01-01T22:00:00Z', { precipitationMm: 0.2 }), row('2027-01-01T23:00:00Z', { precipitationMm: 0 })];
  assert.equal(conditions.selectPracticalWindow(wet), null);
  assert.equal(conditions.selectPracticalWindow(wet.map((x) => ({ ...x, precipitationMm: null }))), null);
});

test('wind sustained and gust thresholds remain separate', () => {
  assert.equal(conditions.assessWindStability([row('2027-01-01T22:00:00Z', { windMps: 4, gustMps: 12 })]).condition, 'increasing-risk');
  assert.equal(conditions.assessWindStability([row('2027-01-01T22:00:00Z', { windMps: 4, gustMps: 15 })]).condition, 'significant-concern');
});

test('Bz direction distinguishes south, north and near-neutral signed values', () => {
  assert.match(bz.formatBzDirection(-5), /south/);
  assert.match(bz.formatBzDirection(-1), /near neutral/);
  assert.match(bz.formatBzDirection(0), /near neutral/);
  assert.match(bz.formatBzDirection(1), /near neutral/);
  assert.match(bz.formatBzDirection(5), /north/);
  assert.match(bz.formatBzDirection(null), /unavailable/);
});

test('DONKI failure responses are sanitized before reaching customers', async () => {
  const fs = await import('node:fs/promises');
  const source = await fs.readFile(new URL('../omniwx-api/src/index.ts', import.meta.url), 'utf8');
  assert.match(source, /error: authFailure \? "DONKI unavailable" : "DONKI temporarily unavailable"/);
  assert.doesNotMatch(source, /detail: err\.message/);
});
