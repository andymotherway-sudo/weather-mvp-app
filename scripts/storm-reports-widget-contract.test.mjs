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

test('widget catalog favors actionable radar, tides, and climate views', async () => {
  const [manifest, refresh, radar, tides, widgetData, nautical] = await Promise.all([
    readSource('android/app/src/main/AndroidManifest.xml'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetRefreshReceiver.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxCurrentRadarWidgetProvider.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxTidesWidgetProvider.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetData.kt'),
    readSource('app/(tabs)/nautical.tsx'),
  ]);

  assert.doesNotMatch(manifest, /OmniwxAviationWidgetProvider/);
  assert.match(manifest, /OmniwxTidesWidgetProvider/);
  assert.match(refresh, /OmniwxTidesWidgetProvider::class\.java/);
  assert.doesNotMatch(radar, /if \(OmniwxWidgetRuntime\.isAppVisible\(context\)\) return/);
  assert.match(tides, /never guessed[\s\S]*land-weather location/);
  assert.match(tides, /Prediction times are local/);
  assert.match(nautical, /syncNativeMarineTideStation/);
  assert.match(widgetData, /hourlyTimes: List<String>/);
  assert.match(widgetData, /hourlyLabel\(weather\?\.hourlyTimes/);
  assert.match(widgetData, /smoothClimatePath/);
});

test('aviation widget pins are durable and independent of one another', async () => {
  const [aviation, bridge, widgetData] = await Promise.all([
    readSource('app/(tabs)/aviation.tsx'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetStateModule.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetData.kt'),
  ]);

  assert.match(aviation, /syncNativeAviationAirport/);
  assert.match(aviation, /syncNativeAviationRoute/);
  const loadStation = aviation.slice(aviation.indexOf('const loadStation'), aviation.indexOf('useEffect(() =>', aviation.indexOf('const loadStation')));
  const analyzeFlight = aviation.slice(aviation.indexOf('const analyzeFlight'), aviation.indexOf('const routeLine', aviation.indexOf('const analyzeFlight')));
  assert.doesNotMatch(loadStation, /saveAviationWidgetStation/);
  assert.doesNotMatch(analyzeFlight, /saveAviationWidgetRoute/);
  assert.match(bridge, /fun updateAviationAirport/);
  assert.match(bridge, /fun updateAviationRoute/);
  assert.match(widgetData, /ACTIVE_AVIATION_AIRPORT_JSON/);
  assert.match(widgetData, /ACTIVE_AVIATION_ROUTE_JSON/);
  assert.match(widgetData, /if \(selectedStation != null\)/);
  assert.match(widgetData, /Saved route retained\. Open Aviation and analyze it again/);
});

test('current widgets use the forecast day-night signal for weather glyphs', async () => {
  const [worker, widgetData, currentWidget, radarWidget] = await Promise.all([
    readSource('omniwx-api/src/index.ts'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetData.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxCurrentWidgetProvider.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxCurrentRadarWidgetProvider.kt'),
  ]);

  assert.match(worker, /"is_day"/);
  assert.match(worker, /isDay: typeof cur\?\.is_day === "number"/);
  assert.match(widgetData, /fun weatherIconBitmap\(code: Int, isDay: Boolean\? = null\)/);
  assert.match(widgetData, /if \(night\) drawMoon/);
  assert.match(currentWidget, /weatherIconBitmap\(weather\.weatherCode, weather\.isDay\)/);
  assert.match(radarWidget, /weatherIconBitmap\(weather\.weatherCode, weather\.isDay\)/);
});
