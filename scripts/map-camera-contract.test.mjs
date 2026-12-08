import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('navigation and map selections open context without claiming the camera', async () => {
  const [maps, extremes, aviation, marineLayers, astroMap] = await Promise.all([
    readSource('app/(tabs)/maps.tsx'),
    readSource('app/(tabs)/extremes.tsx'),
    readSource('app/(tabs)/aviation.tsx'),
    readSource('components/maps/MarineMapLayers.tsx'),
    readSource('app/(tabs)/astro-map.tsx'),
  ]);

  assert.doesNotMatch(maps, /route-focus|initialPlaceSeedAppliedRef|radarStationSeedRegionRef/);
  assert.doesNotMatch(extremes, /focusBuoy|focusLocation|centerCoordinate|zoomLevel/);
  assert.doesNotMatch(maps, /focusBuoy|focusLocation|buoy-focus:|extreme-focus:/);
  assert.doesNotMatch(marineLayers, /setCamera|zoomIntoCluster|mapCameraRef|mapZoom/);
  assert.doesNotMatch(astroMap, /\.setCamera|centerCoordinate:/);
  assert.match(maps, /const recenterToGps/);
  assert.match(extremes, /buoyId: b\.id/);
});

test('zoom controls retain the live viewport center', async () => {
  const maps = await readSource('app/(tabs)/maps.tsx');
  const zoomHandler = maps.slice(maps.indexOf('const handleMapZoomButton'), maps.indexOf('const currentViewTitle'));

  assert.match(zoomHandler, /zoomTo\?\.\(nextZoom\)/);
  assert.doesNotMatch(zoomHandler, /centerCoordinate/);
});
