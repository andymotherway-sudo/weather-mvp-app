import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './helpers/load-ts.mjs';

const profiles = await loadTs(new URL('../app/lib/astro/observingProfiles.ts', import.meta.url));
const row = (time, changes = {}) => ({ time, temperatureC: 12, dewPointC: 4, humidityPct: 60, cloudTotal: 10, windMps: 2, gustMps: 3, precipitationMm: 0, score: 85, moonIsUp: false, ...changes });

test('profile selection preserves general Sky Score while producing a separate assessment', () => {
  const hours = [row('2026-01-01T22:00'), row('2026-01-01T23:00')];
  const general = profiles.assessObservingProfile({ profile: 'general', equipment: 'none', hours, generalScore: 85 });
  const lunar = profiles.assessObservingProfile({ profile: 'planetary-lunar', equipment: 'none', hours: hours.map((h) => ({ ...h, moonIsUp: true })), generalScore: 85 });
  assert.equal(general.score, 85);
  assert.equal(lunar.score, 85);
  assert.notEqual(general.label, lunar.label);
});

test('deep-sky imaging reports wind and dew limitations without claiming safety', () => {
  const result = profiles.assessObservingProfile({
    profile: 'deep-sky-imaging', equipment: 'tracked-imaging', generalScore: 82,
    hours: [row('2026-01-01T22:00', { windMps: 8, gustMps: 12, dewPointC: 11, temperatureC: 12 }), row('2026-01-01T23:00', { windMps: 8, gustMps: 12, dewPointC: 11, temperatureC: 12 })],
  });
  assert.ok(result.reasons.some((reason) => /Gusts|Dew/.test(reason)));
});

test('missing essential data withholds personalized suitability', () => {
  const result = profiles.assessObservingProfile({ profile: 'milky-way', equipment: 'camera-tripod', hours: [row('2026-01-01T22:00', { score: null })], generalScore: null });
  assert.equal(result.suitability, 'insufficient');
  assert.equal(result.score, null);
});

test('meteor shower profile does not fabricate target visibility', () => {
  const result = profiles.assessObservingProfile({ profile: 'meteor-shower', equipment: 'naked-eye', hours: [row('2026-01-01T22:00'), row('2026-01-01T23:00')], generalScore: 80 });
  assert.ok(result.reasons.some((reason) => /not claimed/i.test(reason)));
});

test('equipment changes do not alter physical weather inputs', () => {
  const hours = [row('2026-01-01T22:00'), row('2026-01-01T23:00')];
  const naked = profiles.assessObservingProfile({ profile: 'general', equipment: 'naked-eye', hours, generalScore: 70 });
  const tracked = profiles.assessObservingProfile({ profile: 'general', equipment: 'tracked-imaging', hours, generalScore: 70 });
  assert.equal(naked.score, tracked.score);
  assert.equal(hours[0].windMps, 2);
});

test('profile windows are genuinely interest-specific and session-scoped', () => {
  const hours = [
    row('2026-01-01T18:00', { isNight: false, isTrueDark: false, cloudTotal: 15 }),
    row('2026-01-01T19:00', { isNight: true, isTrueDark: false, cloudTotal: 15 }),
    row('2026-01-01T20:00', { isNight: true, isTrueDark: true, cloudTotal: 15 }),
    row('2026-01-01T21:00', { isNight: true, isTrueDark: true, cloudTotal: 15 }),
    row('2026-01-01T22:00', { isNight: true, isTrueDark: true, cloudTotal: 15, windMps: 8, gustMps: 12 }),
  ];
  const visual = profiles.assessObservingProfile({ profile: 'planetary-lunar', equipment: 'naked-eye', hours, generalScore: 80 });
  const deepSky = profiles.assessObservingProfile({ profile: 'deep-sky', equipment: 'tracked-imaging', hours, generalScore: 80 });
  assert.ok(visual.window);
  assert.ok(deepSky.window);
  assert.notEqual(visual.window?.start, deepSky.window?.start);
  assert.equal(visual.score != null, true);
  assert.ok(!visual.reasons.some((reason) => /long exposures/i.test(reason)));
});

test('no eligible profile window is unavailable and does not inherit generic conditions', () => {
  const result = profiles.assessObservingProfile({
    profile: 'deep-sky-imaging', equipment: 'tracked-imaging', generalScore: 90,
    hours: [row('2026-01-01T22:00', { windMps: 9, gustMps: 16 }), row('2026-01-01T23:00', { windMps: 9, gustMps: 16 })],
  });
  assert.equal(result.window, null);
  assert.equal(result.score, null);
  assert.equal(result.suitability, 'limited');
});

test('profile window crossing midnight retains the correct end interval', () => {
  const result = profiles.assessObservingProfile({
    profile: 'general', equipment: 'naked-eye', generalScore: 80,
    hours: [row('2026-01-01T23:00'), row('2026-01-02T00:00'), row('2026-01-02T01:00')],
  });
  assert.equal(result.window?.start, '2026-01-01T23:00');
  assert.equal(result.window?.end, '2026-01-02T02:00');
});
