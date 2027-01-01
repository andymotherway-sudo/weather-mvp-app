import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
const solar = await fs.readFile(new URL('../app/(tabs)/solar.tsx', import.meta.url), 'utf8');
const map = await fs.readFile(new URL('../app/(tabs)/astro-map.tsx', import.meta.url), 'utf8');
const presentation = await fs.readFile(new URL('../app/lib/aurora/presentation.ts', import.meta.url), 'utf8');

test('space weather scale presentation distinguishes official scales and missing values', () => {
  assert.match(solar, /function noaaScaleNarrative/);
  assert.match(solar, /No geomagnetic storm/);
  assert.match(solar, /No radio blackout/);
  assert.match(solar, /No solar radiation storm/);
  assert.match(solar, /unavailable/);
});

test('Astro Map uses bounded viewport margins and a single sheet collapse affordance', () => {
  assert.match(map, /Math\.min\(12, Math\.max\(0\.05, region\.longitudeDelta \* 0\.12\)\)/);
  assert.match(map, /auroraContextLabel/);
  assert.doesNotMatch(map, /<Text style=\{\{ color: 'white', fontWeight: '900', fontSize: 13 \}\}>Collapse<\/Text>/);
});

test('aurora compact labels stay bounded while detailed factors remain separate', () => {
  assert.match(presentation, /function auroraHeadline/);
  assert.match(presentation, /Daylight/);
  assert.match(presentation, /Cloud limited/);
  assert.match(solar, /auroraHeadline\(localAurora\)/);
  assert.match(solar, /numberOfLines=\{2\}/);
  assert.doesNotMatch(solar, /auroraHeroValue[^\n]*>\{localAurora\.summary\}/);
});

test('Space Wx marks the derived storm assessment as proprietary descriptive context', () => {
  assert.match(solar, /OMNIwx Incoming Storm Assessment/);
  assert.match(solar, /not an official NOAA watch or warning/);
});
