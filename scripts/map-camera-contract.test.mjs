import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('only an explicit buoy tap may claim the camera once', async () => {
  const [maps, extremes, aviation] = await Promise.all([
    readSource('app/(tabs)/maps.tsx'),
    readSource('app/(tabs)/extremes.tsx'),
    readSource('app/(tabs)/aviation.tsx'),
  ]);

  assert.doesNotMatch(maps, /route-focus|initialPlaceSeedAppliedRef|radarStationSeedRegionRef/);
  assert.match(extremes, /focusBuoy:\s*String\(Date\.now\(\)\)/);
  assert.match(extremes, /focusLocation:\s*String\(Date\.now\(\)\)/);
  assert.match(maps, /consumedBuoyFocusRef/);
  assert.match(maps, /consumedLocationFocusRef/);
  assert.match(maps, /buoy-focus:/);
  assert.match(maps, /extreme-focus:/);
  assert.match(maps, /const recenterToGps/);
  assert.equal((maps.match(/centerCoordinate:/g) ?? []).length, 3);
});

test('zoom controls retain the live viewport center', async () => {
  const maps = await readSource('app/(tabs)/maps.tsx');
  const zoomHandler = maps.slice(maps.indexOf('const handleMapZoomButton'), maps.indexOf('const currentViewTitle'));

  assert.match(zoomHandler, /zoomTo\?\.\(nextZoom\)/);
  assert.doesNotMatch(zoomHandler, /centerCoordinate/);
});
