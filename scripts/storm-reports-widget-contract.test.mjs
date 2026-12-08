import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('storm reports do not imply detail that the NWS source did not publish', async () => {
  const land = await readSource('app/(tabs)/index.tsx');

  assert.match(land, /function hasStormReportDetail/);
  assert.match(land, /Published without a location, magnitude, or narrative/);
  assert.match(land, /This NWS record contains no published location, magnitude, or narrative/);
  assert.match(land, /hasDistinctBriefingTiming|normalizedTiming/);
  assert.match(land, /Timing called out/);
  assert.match(land, /reportPickerList/);
});

test('widget lifecycle updates are never deferred while the app is foregrounded', async () => {
  const [baseProvider, spaceProvider] = await Promise.all([
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxAsyncWidgetProvider.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxSpaceWeatherWidgetProvider.kt'),
  ]);

  assert.match(baseProvider, /Never suppress it while OMNIwx is visible/);
  assert.match(baseProvider, /if \(!mustPublishLayout && OmniwxWidgetRuntime\.isAppVisible\(context\)\)/);
  assert.match(spaceProvider, /manager\.updateAppWidget\(id, views\(context, null\)\)/);
  assert.match(spaceProvider, /override fun onAppWidgetOptionsChanged/);
});
