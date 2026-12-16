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
  assert.match(maps, /router\.setParams\(\{ source: '', lat: '', lon: '', nav: '' \}\)/);
  assert.match(extremes, /buoyId: b\.id/);
});

test('zoom controls retain the live viewport center without queueing an animation', async () => {
  const maps = await readSource('app/(tabs)/maps.tsx');
  const zoomHandler = maps.slice(maps.indexOf('const handleMapZoomButton'), maps.indexOf('const currentViewTitle'));

  assert.match(zoomHandler, /setCamera\?\.\(\{\s*zoomLevel: nextZoom,\s*animationDuration: 0,/s);
  assert.doesNotMatch(zoomHandler, /zoomTo\?\./);
  assert.doesNotMatch(zoomHandler, /centerCoordinate/);
});

test('Android imperative camera commands are consumed once', async () => {
  const patch = await readSource('patches/@maplibre+maplibre-react-native+10.4.2.patch');

  assert.match(patch, /CameraStop stop = mCameraStop;/);
  assert.match(patch, /mCameraStop = null;/);
  assert.match(patch, /mCameraUpdateQueue\.offer\(stop\);/);
});

test('an Android pinch completion retains its zoom after a button zoom', async () => {
  const renderer = await readSource('components/maps/MapRenderer.tsx');
  const regionHandler = renderer.slice(renderer.indexOf('const handleRegionDidChange'), renderer.indexOf('const localImage'));

  assert.match(regionHandler, /const reportedUserInteraction = !!e\?\.properties\?\.isUserInteraction/);
  assert.match(regionHandler, /const isUser = reportedUserInteraction \|\| userActiveRef\.current/);
  assert.doesNotMatch(regionHandler, /else if \(userActiveRef\.current\) return/);
  assert.match(regionHandler, /liveZoomRef\.current = zoom/);
  assert.match(regionHandler, /onZoomChange\?\.\(zoom\)/);
});

test('a responsive Android map cancels its cold-start remount watchdog', async () => {
  const renderer = await readSource('components/maps/MapRenderer.tsx');
  const willChange = renderer.slice(renderer.indexOf('const handleRegionWillChange'), renderer.indexOf('const handleRegionDidChange'));
  const didChange = renderer.slice(renderer.indexOf('const handleRegionDidChange'), renderer.indexOf('const localImage'));

  assert.match(willChange, /markMapLoaded\(\)/);
  assert.match(didChange, /markMapLoaded\(\)/);
});
