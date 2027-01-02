import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';

const source = await fs.readFile(new URL('../app/(tabs)/solar.tsx', import.meta.url), 'utf8');
const setup = await fs.readFile(new URL('../components/astro/ObservingConditionsCard.tsx', import.meta.url), 'utf8');
const map = await fs.readFile(new URL('../app/(tabs)/astro-map.tsx', import.meta.url), 'utf8');
const sheet = await fs.readFile(new URL('../components/common/BottomLauncherSheet.tsx', import.meta.url), 'utf8');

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

test('Tonight renders personalized setup before the compact timeline and Moon section', () => {
  const setupIndex = source.indexOf('<ObservingConditionsCard forecast={astro}');
  const timelineIndex = source.indexOf('<AstroForecastTimeline', setupIndex);
  const moonIndex = source.indexOf('<MoonDarknessCard', timelineIndex);
  assert.ok(setupIndex >= 0 && timelineIndex > setupIndex && moonIndex > timelineIndex);
  assert.match(source.slice(timelineIndex, timelineIndex + 320), /selectAstroForecastHours\(astro, spaceMode === 'hourly' \? 'hourly' : 'tonight'\)/);
  assert.match(setup, /backgroundColor: '#071226'/);
  assert.match(setup, /optionSelected/);
  assert.match(setup, /minHeight: 52/);
});

test('Astronomy Hourly has explicit initialization and insufficient-data states', () => {
  assert.match(source, /Initializing tonight’s forecast/);
  assert.match(source, /Tonight’s forecast has insufficient hourly data/);
  assert.match(source, /astro\.tonightHours\.length > 0/);
  assert.match(source, /enabled: isFocused && !!active && \(spaceMode === 'tonight' \|\| spaceMode === 'hourly' \|\| spaceMode === 'space' \|\| spaceMode === 'solar'\)/);
});

test('Astro Map inspector exposes three intentional sheet states with an opaque surface', () => {
  assert.match(sheet, /'collapsed' \| 'half' \| 'full'/);
  assert.match(sheet, /snap === 'collapsed' \? 'half' : snap === 'half' \? 'full' : 'collapsed'/);
  assert.match(sheet, /backgroundColor: '#071226'/);
  assert.match(map, /snap=\{sheetSnap\}/);
  assert.match(map, /onSnapChange=\{setSheetSnap\}/);
});
