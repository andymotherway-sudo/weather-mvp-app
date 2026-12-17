import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('storm reports do not imply detail that the NWS source did not publish', async () => {
  const [land, briefing] = await Promise.all([
    readSource('app/(tabs)/index.tsx'),
    readSource('components/wxlab/MeteorologistBriefing.tsx'),
  ]);

  assert.match(land, /function hasStormReportDetail/);
  assert.match(land, /Published without a location, magnitude, or narrative/);
  assert.match(land, /This NWS record contains no published location, magnitude, or narrative/);
  assert.match(briefing, /buildMeteorologistTimeline/);
  assert.match(briefing, /Upcoming weather narrative/);
  assert.match(land, /reportPickerList/);
});

test('widget lifecycle updates are never deferred while the app is foregrounded', async () => {
  const [baseProvider, spaceProvider] = await Promise.all([
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxAsyncWidgetProvider.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxSpaceWeatherWidgetProvider.kt'),
  ]);

  assert.match(baseProvider, /Never suppress it while OMNIwx is visible/);
  assert.match(baseProvider, /if \(mustPublishLayout\) \{[\s\S]*super\.onReceive\(context, intent\)[\s\S]*return/);
  assert.match(baseProvider, /if \(!mustPublishLayout && OmniwxWidgetRuntime\.isAppVisible\(context\)\)/);
  assert.match(spaceProvider, /manager\.updateAppWidget\(id, views\(context, null\)\)/);
  assert.match(spaceProvider, /override fun onAppWidgetOptionsChanged/);
});

test('widget catalog favors actionable radar, tides, and climate views', async () => {
  const [manifest, refresh, radar, radarLayout, tides, widgetData, nautical] = await Promise.all([
    readSource('android/app/src/main/AndroidManifest.xml'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetRefreshReceiver.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxCurrentRadarWidgetProvider.kt'),
    readSource('android/app/src/main/res/layout/omniwx_widget_current_radar.xml'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxTidesWidgetProvider.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetData.kt'),
    readSource('app/(tabs)/nautical.tsx'),
  ]);

  assert.doesNotMatch(manifest, /OmniwxAviationWidgetProvider/);
  assert.match(manifest, /OmniwxTidesWidgetProvider/);
  assert.match(refresh, /OmniwxTidesWidgetProvider::class\.java/);
  assert.doesNotMatch(radar, /if \(OmniwxWidgetRuntime\.isAppVisible\(context\)\) return/);
  assert.match(radar, /loading = true,[\s\S]*includeVisualBitmaps = false/);
  assert.doesNotMatch(radar, /override fun onReceive/);
  assert.match(radar, /refreshWidgets\(context\.applicationContext, appWidgetManager, appWidgetIds\)/);
  assert.doesNotMatch(radar, /AlarmManager|ACTION_HYDRATE_RADAR_WIDGET/);
  assert.match(refresh, /if \(!force && OmniwxWidgetRuntime\.isAppVisible\(context\)\)/);
  assert.match(refresh, /if \(force\) OmniwxWidgetData\.beginManualRefresh\(context\)/);
  assert.match(refresh, /if \(!force && OmniwxWidgetRuntime\.isAppVisible\(context\)\) \{[\s\S]*OmniwxWidgetExecutor\.cancelPendingWork/);
  assert.match(refresh, /providerClass\.getDeclaredConstructor\(\)\.newInstance\(\)\.onReceive\([\s\S]*ACTION_APPWIDGET_UPDATE/);
  assert.match(radar, /if \(includeVisualBitmaps\) \{[\s\S]*radarSnapshotBitmap/);
  assert.doesNotMatch(radarLayout, /<(?:android\.view\.)?View\b|<Space\b/);
  assert.match(tides, /never guessed[\s\S]*land-weather location/);
  assert.match(tides, /Prediction times are local/);
  assert.match(tides, /NOAA six-minute prediction curve/);
  assert.match(tides, /Interval predictions unavailable; showing high \/ low events/);
  assert.match(refresh, /fun refreshTidesWidget/);
  assert.match(nautical, /syncNativeMarineTideStation/);
  assert.match(widgetData, /hourlyTimes: List<String>/);
  assert.match(widgetData, /data class WidgetTidePoint/);
  assert.match(widgetData, /interval=6/);
  assert.match(widgetData, /fun tideCurveBitmap\(tides: WidgetTides\)/);
  assert.match(widgetData, /hourlyLabel\(weather\?\.hourlyTimes/);
  assert.match(widgetData, /smoothClimatePath/);
  assert.match(widgetData, /lastYearHighsF: List<Double\?>/);
  assert.match(widgetData, /lastYearLowsF: List<Double\?>/);
  assert.match(widgetData, /fun normalAt\(monthly: List<Double\?>, dayOfYear: Int\)/);
  assert.match(widgetData, /if \(priorHighs\.size >= 30 && priorLows\.size >= 30\)/);
  assert.match(widgetData, /context\.noBackupFilesDir/);
  assert.match(widgetData, /WIDGET_RADAR_BITMAP_WIDTH = 720/);
  assert.match(widgetData, /WIDGET_RADAR_BITMAP_HEIGHT = 360/);
  assert.match(widgetData, /Bitmap\.Config\.ARGB_8888/);
  assert.match(widgetData, /radarBasemapTile\(zoom, centerWrappedX, centerTileY\)/);
  assert.match(widgetData, /fun beginManualRefresh\(context: Context\)/);
  assert.match(widgetData, /MANUAL_REFRESH_REQUESTED_AT_MS/);
  assert.match(widgetData, /it\.savedAtMs >= manualRefreshAt/);
  assert.match(widgetData, /&path=\$\{Uri\.encode\(path\)\}/);
  assert.match(widgetData, /The worker is the preferred widget boundary/);
  const activeRadarRenderer = widgetData.slice(
    widgetData.indexOf('private fun fetchRadarTileComposite'),
    widgetData.indexOf('private fun readCachedWeatherPlace'),
  );
  assert.doesNotMatch(activeRadarRenderer, /drawCircle\(360f, 180f, 29f/);
});

test('every OMNIwx widget layout exposes the shared manual refresh action', async () => {
  const providerPaths = [
    'OmniwxAirportBoardWidgetProvider.kt',
    'OmniwxClimateArchWidgetProvider.kt',
    'OmniwxClimatologyWidgetProvider.kt',
    'OmniwxCurrentRadarWidgetProvider.kt',
    'OmniwxCurrentWidgetProvider.kt',
    'OmniwxRouteBriefingWidgetProvider.kt',
    'OmniwxSkyScoreWidgetProvider.kt',
    'OmniwxSpaceWeatherWidgetProvider.kt',
    'OmniwxTidesWidgetProvider.kt',
  ];
  const layoutPaths = [
    'omniwx_widget_airport_board.xml',
    'omniwx_widget_climate_arch.xml',
    'omniwx_widget_climatology.xml',
    'omniwx_widget_current.xml',
    'omniwx_widget_current_radar.xml',
    'omniwx_widget_current_radar_compact.xml',
    'omniwx_widget_current_radar_wide.xml',
    'omniwx_widget_route_briefing.xml',
    'omniwx_widget_sky_score.xml',
    'omniwx_widget_sky_score_compact.xml',
    'omniwx_widget_sky_score_wide.xml',
    'omniwx_widget_space_weather.xml',
    'omniwx_widget_tides.xml',
  ];
  const [providers, layouts] = await Promise.all([
    Promise.all(providerPaths.map((name) => readSource(`android/app/src/main/java/com/anonymous/weatherapp/widget/${name}`))),
    Promise.all(layoutPaths.map((name) => readSource(`android/app/src/main/res/layout/${name}`))),
  ]);

  providers.forEach((source) => {
    assert.match(source, /setOnClickPendingIntent\(R\.id\.widget_refresh, OmniwxWidgetData\.refreshIntent\(context\)\)/);
  });
  layouts.forEach((source) => {
    assert.match(source, /android:id="@\+id\/widget_refresh"/);
  });
});

test('aviation widget pins are durable and independent of one another', async () => {
  const [aviation, bridge, widgetData] = await Promise.all([
    readSource('app/(tabs)/aviation.tsx'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetStateModule.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetData.kt'),
  ]);

  assert.match(aviation, /syncNativeAviationAirport/);
  assert.match(aviation, /syncNativeAviationRoute/);
  assert.match(aviation, /await syncNativeAviationRoute\(payload\)/);
  assert.match(aviation, /<View style=\{s\.segmentRow\}>/);
  const loadStation = aviation.slice(aviation.indexOf('const loadStation'), aviation.indexOf('useEffect(() =>', aviation.indexOf('const loadStation')));
  const analyzeFlight = aviation.slice(aviation.indexOf('const analyzeFlight'), aviation.indexOf('const routeLine', aviation.indexOf('const analyzeFlight')));
  assert.doesNotMatch(loadStation, /saveAviationWidgetStation/);
  assert.doesNotMatch(analyzeFlight, /saveAviationWidgetRoute/);
  assert.match(bridge, /fun updateAviationAirport/);
  assert.match(bridge, /fun updateAviationRoute/);
  assert.match(bridge, /OmniwxWidgetRefreshReceiver\.refreshAviationWidgets/);
  assert.match(bridge, /OmniwxWidgetRefreshReceiver\.refreshTidesWidget/);
  assert.match(widgetData, /ACTIVE_AVIATION_AIRPORT_JSON/);
  assert.match(widgetData, /ACTIVE_AVIATION_ROUTE_JSON/);
  assert.match(widgetData, /if \(selectedStation != null\)/);
  assert.match(widgetData, /Saved route retained\. Open Aviation and analyze it again/);
});

test('current widgets use the forecast day-night signal and graph-capable hourly data', async () => {
  const [worker, widgetData, currentWidget, radarWidget, currentInfo, land, widgetBridge] = await Promise.all([
    readSource('omniwx-api/src/index.ts'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetData.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxCurrentWidgetProvider.kt'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxCurrentRadarWidgetProvider.kt'),
    readSource('android/app/src/main/res/xml/omniwx_widget_current_info.xml'),
    readSource('app/(tabs)/index.tsx'),
    readSource('android/app/src/main/java/com/anonymous/weatherapp/widget/OmniwxWidgetStateModule.kt'),
  ]);

  assert.match(worker, /"is_day"/);
  assert.match(worker, /isDay: typeof cur\?\.is_day === "number"/);
  assert.match(widgetData, /fun weatherIconBitmap\([\s\S]*isDay: Boolean\? = null,[\s\S]*place: WidgetPlace\? = null/);
  assert.match(widgetData, /locallyDaylight = place\?\.let\(::isLocalDaylight\)/);
  assert.match(widgetData, /locallyDaylight != null -> !locallyDaylight/);
  assert.match(widgetData, /if \(night\) drawMoon/);
  assert.match(currentWidget, /weatherIconBitmap\(weather\.weatherCode, weather\.isDay, weather\.place\)/);
  assert.match(radarWidget, /weatherIconBitmap\(weather\.weatherCode, weather\.isDay, weather\.place\)/);
  assert.match(currentInfo, /android:minWidth="292dp"/);
  assert.match(currentInfo, /android:targetCellWidth="4"/);
  assert.match(widgetData, /fun hasHourlyTrend\(weather: WidgetWeather\?\): Boolean/);
  assert.match(widgetData, /\.takeIf\(::hasHourlyTrend\)/);
  assert.match(currentWidget, /val hasHourlyTrend = !compact && OmniwxWidgetData\.hasHourlyTrend\(weather\)/);
  assert.match(currentWidget, /setViewVisibility\(R\.id\.widget_trend, if \(hasHourlyTrend\)/);
  assert.match(land, /hourlyTemperaturesF: widgetHourlyTrend\.map/);
  assert.match(widgetBridge, /hourlyTemperaturesF = readDoubleArray/);
});

test('extreme map handoffs center once without changing the active place or zoom', async () => {
  const [extremes, maps] = await Promise.all([
    readSource('app/(tabs)/extremes.tsx'),
    readSource('app/(tabs)/maps.tsx'),
  ]);

  assert.match(extremes, /source: 'extremes'/);
  assert.match(extremes, /nav: String\(Date\.now\(\)\)/);
  assert.match(extremes, /lat: String\(item\.lat\)/);
  assert.match(extremes, /lon: String\(item\.lon\)/);
  assert.match(extremes, /lat: String\(b\.lat\)/);
  assert.match(extremes, /lon: String\(b\.lon\)/);
  assert.match(maps, /handledExtremeTargetRef/);
  assert.match(maps, /String\(params\?\.source \?\? ''\)\.toLowerCase\(\) !== 'extremes'/);
  assert.match(maps, /active place, request device location, or override the user's zoom/);
  assert.match(maps, /centerCoordinate: \[longitude, latitude\]/);
  assert.match(maps, /locateSeedRegionRef\.current = targetRegion;[\s\S]*setMapResetKey\(\(value\) => value \+ 1\)/);
  assert.doesNotMatch(maps.slice(maps.indexOf('const targetKey'), maps.indexOf('const {', maps.indexOf('const targetKey'))), /zoomLevel/);
});
