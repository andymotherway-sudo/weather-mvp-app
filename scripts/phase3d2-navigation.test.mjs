import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';

const source = await fs.readFile(new URL('../app/(tabs)/solar.tsx', import.meta.url), 'utf8');
const setup = await fs.readFile(new URL('../components/astro/ObservingConditionsCard.tsx', import.meta.url), 'utf8');

test('Astronomy secondary navigation preserves all specialist destinations', () => {
  for (const label of ['Tonight', 'Hourly', 'Astro Map', 'Space Wx', 'Solar', 'Mars']) assert.match(source, new RegExp(`label: '${label.replace(' ', "\\s+")}'`));
  assert.match(source, /router\.push\('\/\(tabs\)\/astro-map'\)/);
  assert.match(source, /Astronomy &amp; Space/);
});

test('profile controls are compact selectors with modal choice lists', () => {
  assert.match(setup, /Choose observing interest/);
  assert.match(setup, /Choose equipment/);
  assert.match(setup, /<Modal visible=\{selector != null\}/);
  assert.match(setup, /omniwx:astro:profiles:v1/);
});
