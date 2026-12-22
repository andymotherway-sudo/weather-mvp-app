import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('regional storm intelligence preserves official-source limits and clear result states', async () => {
  const [component, land, worker] = await Promise.all([
    readSource('components/wxlab/RegionalStormIntelligence.tsx'),
    readSource('app/(tabs)/index.tsx'),
    readSource('omniwx-api/src/index.ts'),
  ]);

  assert.match(component, /\[24, 72\]/);
  assert.match(component, /No official storm reports/);
  assert.match(component, /import \{ Card \}/);
  assert.match(component, /<Card style=\{styles\.card\}>/);
  assert.match(component, /theme\.semantic\.glass\.subtle/);
  assert.match(component, /No reports from this NWS office in the past/);
  assert.match(component, /Storm reports unavailable/);
  assert.doesNotMatch(component, /7d\/30d are not available from this live NWS source/);
  assert.doesNotMatch(component, /official NWS records and may be incomplete or delayed/);
  assert.match(component, /mappable coordinates/);
  assert.match(worker, /Math\.min\(72,/);
  assert.match(land, /const \[stormReportHours, setStormReportHours\] = useState<24 \| 72>\(24\)/);
  assert.match(land, /hours: stormReportHours/);
});

test('embedded storm map is marker-interactive without taking ownership of page gestures', async () => {
  const [component, renderer] = await Promise.all([
    readSource('components/wxlab/RegionalStormIntelligence.tsx'),
    readSource('components/maps/MapRenderer.tsx'),
  ]);

  assert.match(component, /<MapLibreGL\.ShapeSource/);
  assert.match(component, /onPress=\{onMarkerPress\}/);
  assert.match(component, /scrollEnabled=\{false\}/);
  assert.match(component, /zoomEnabled=\{false\}/);
  assert.match(component, /pitchEnabled=\{false\}/);
  assert.match(component, /rotateEnabled=\{false\}/);
  assert.match(renderer, /scrollEnabled = true/);
  assert.match(renderer, /scrollEnabled=\{scrollEnabled\}/);
});
