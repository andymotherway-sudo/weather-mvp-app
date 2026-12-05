import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('map navigation never claims the camera from a route or data selection', async () => {
  const [maps, extremes, aviation] = await Promise.all([
    readSource('app/(tabs)/maps.tsx'),
    readSource('app/(tabs)/extremes.tsx'),
    readSource('app/(tabs)/aviation.tsx'),
  ]);

  for (const source of [maps, extremes, aviation]) {
    assert.doesNotMatch(source, /focus:\s*['"]once['"]/);
  }

  assert.doesNotMatch(maps, /route-focus|initialPlaceSeedAppliedRef|radarStationSeedRegionRef/);
  assert.match(maps, /const recenterToGps/);
  assert.equal((maps.match(/centerCoordinate:/g) ?? []).length, 1);
});

test('zoom controls retain the live viewport center', async () => {
  const maps = await readSource('app/(tabs)/maps.tsx');
  const zoomHandler = maps.slice(maps.indexOf('const handleMapZoomButton'), maps.indexOf('const currentViewTitle'));

  assert.match(zoomHandler, /setCamera\?\.\(\{ zoomLevel: nextZoom, animationDuration: 0 \}\)/);
  assert.doesNotMatch(zoomHandler, /centerCoordinate/);
});
