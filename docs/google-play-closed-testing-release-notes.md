# Google Play Closed Testing Release Notes

Release: **OMNIwx 1.1.311**
Android version code: **10329**
Track: **Google Play internal testing (candidate)**
Date: **December 1, 2026**

The currently published internal-track release is `OMNIwx 1.1.305`, version
code `10323`, status `completed`. Earlier `1.1.306` / `10324` and `1.1.307` /
`10325` candidate work has not been uploaded. This `1.1.311` candidate
supersedes them. Physical-device installation and tester acceptance remain the
final release gate.

## Play Console Paste Notes

Repairs the Astronomy map's Sky Details hierarchy on Samsung layouts. The
compact map state now has one Sky Score summary, while the expanded inspector
owns its full header and controls without a duplicate HUD overlapping it. Snap
changes cancel stale layout animations, and the sheet still measures the
mounted map area so its complete explanation remains scrollable. This is an
app-only change: map/export behavior and data sources are unchanged.

## Tester Notes

Please focus on these areas:

- In Astronomy Map on Samsung One UI, confirm the compact state has a single
  Sky Score summary at the bottom of the map. Open Sky Details and confirm the
  top map HUD does not overlap the inspector header, its controls, or its
  scroll content. Collapse it with the handle or `Collapse`, then tap
  `EXPAND`, drag the handle, and pan or refresh the map; the drawer must remain
  reachable and stable. Confirm it meets the top edge of bottom navigation
  with no exposed map gap, clipped final content, or lost scroll gesture.

- In Hourly, Marine, Aviation, and Space Weather, confirm typography, compact
  chips, source/update labels, loading, unavailable, stale, and retry states
  are legible over both quiet and bright animated backgrounds.
- At 1.0x, 1.3x, and 1.5x Android font scale, confirm these controls do not
  clip, overlap, or lose touch targets on a narrow phone and a larger Android
  device.

- In Almanac, use the previous/next buttons and a horizontal swipe to move
  across observed, forecast, and seasonal-normal dates. Confirm the visible
  date mode always matches the selected date, Today returns to the current
  date, and its selected state is clear.
- Test Almanac at default, 1.3x, and 1.5x Android font scale on both a narrow
  phone and a larger device. Confirm station/source metadata is readable,
  wraps without overlap, and all date controls remain reachable.

- Add Current + Radar as a new 2x2 widget and resize it to larger dimensions.
  Confirm the picker and the installed widget never crop the expanded
  dashboard, no API-key watermark appears, and the geographic basemap stays
  aligned with live radar as the saved location changes. A temporary basemap
  failure must leave a dark background while live radar still renders; it must
  not block the widget or affect foreground app responsiveness.
- Add Current Conditions, Current + Radar, and Sky Score widgets for different
  saved locations. Confirm each refreshes with daily high/low, visibility, and
  hourly temperature context without a direct provider error; disable
  connectivity and confirm cached data is clearly not presented as live.

- Move among Land, Hourly, Almanac, Maps, Space, Nautical, Aviation, and
  Extremes. Verify shared loading, unavailable, and retry states are readable
  and do not overlap navigation or map controls.
- Open Maps, Sky Details, Storm Scope, the layer selector, wxLearn, and weather
  explanations on a small phone and a tablet if available. Confirm every sheet
  clears system bars, stays above bottom navigation, has one predictable scroll
  owner, even side gutters, and reachable controls. Sky Details should begin
  compact; Storm Scope should reveal secondary sections only on request.
- Open Storm Scope. Confirm `Exit` is visible beside `Done` at the top of the
  controller rather than being buried at the bottom of the sheet.
- Open Settings. Confirm the header and cards remain centered and readable on
  both narrow phones and larger screens without edge-clipped controls.
- Start a long GeoColor, infrared, or layered video export, then leave Maps and
  use another tab. Confirm a local notification reports saved or failed when it
  finishes. If notification permission is denied, confirm the in-app result is
  still shown. Force-closing the app is not supported during an active export.
- Start a five-hour export, then lock the screen or switch to another app.
  Confirm the visible "Creating OMNIwx video" notification continues updating
  and that a completion or actionable failure notification arrives without
  reopening Maps.
- Test an export with some source frames unavailable. A usable two-thirds
  chronological timeline should save once; sparse timelines must still fail
  clearly rather than replaying frames or producing a flashing loop.
- Save a five-hour GeoColor plus infrared video. Confirm preparation remains
  fast and country/continent and U.S. state borders track the imagery without
  an offset. No city, ocean, country, or state labels should be baked into it.
- Start that export after reopening the app, before imagery has fully warmed.
  Confirm source preparation waits and retries as needed rather than failing
  immediately with zero ready frames; sparse timelines must still fail clearly.
- Test default and increased Android font/display scaling. Cards, mode toggles,
  buttons, and status messages should remain usable without clipped actions.
- Change saved locations repeatedly and verify forecasts, timestamps, and
  location context update without retaining stale content from the prior place.
- Add Current Conditions, Current + Radar, Sky Score, and Aviation widgets at
  compact, standard, and expanded launcher sizes. Confirm each can be added
  without a launcher error, refreshes after OMNIwx is closed, and renders data
  from the same cache as the app. For Sky Score, confirm the compact picker
  preview is not clipped; its score and observing window must come from Space
  data, with no score or time window invented when that data is unavailable.
- Open several widgets or use their refresh controls, then immediately return
  to OMNIwx and use Maps plus animated weather backgrounds. Confirm map
  gestures, scrolling, and background animation remain responsive while active
  widget refresh work stops and later resumes after OMNIwx is inactive.
- Resize the Current Conditions widget. Confirm the six-point temperature
  curve starts near the current local hour, and wind, humidity, and dew point
  appear only on the expanded layout. Turn off connectivity and confirm cached
  content is not presented as live after refresh fails.
- Add the new Space Weather widget. Confirm it opens Space, refreshes through
  the existing widget refresh action, displays Kp/solar-wind/Bz/X-ray values
  when the cached Worker summary is available, and shows an unavailable state
  rather than stale data presented as current.
- In Maps, pan and zoom before changing products. Verify the camera remains
  stable and missing data is represented as unavailable rather than current.
- Pan away from the selected or GPS location, then use the map `+` and `-`
  buttons repeatedly. Verify only zoom changes and the map never recenters.
- In Aviation, select every product and hazard, then change altitude and valid
  time. Verify CWA and PIREP reports remain discoverable when their filters are
  selected and no product silently falls into an unselectable category.
- Change Settings from Fahrenheit to Celsius, then revisit Land and Hourly.
  Verify temperatures, dew points, wind/gust labels, and forecast graphs use
  Celsius and km/h where shown; switching back must restore Fahrenheit and mph.
- Toggle several overlays while scrolled within the selector. Verify the list
  stays at the same position and no active-layers card appears above it.
- Exercise standard radar and GeoColor playback. Confirm GeoColor does not
  briefly show a soft or stretched preview, the sharp frame is state-scale
  readable when it appears, and the loop continues without blank frames,
  flashing, or stale source labels. It must not remain at one ready frame with
  the remaining frames marked skipped.
- Turn on Infrared and GeoColor independently at several zoom levels. Confirm
  each image retains correct geographic proportions with no vertical stretching.
- While GeoColor or infrared is still buffering, confirm the animation keeps
  moving from its current timestamp rather than jumping back to the first or
  newest catalog frame when another source image finishes loading.
- Turn on GeoColor with infrared, radar, or clouds. Confirm the map advances
  as one clean scene rather than showing an independently timed duplicate
  beneath it. The blue current-location dot must remain visible above imagery.
- Save a layered GeoColor/infrared, radar/GeoColor, and radar/clouds video.
  Confirm the export matches the map's intended relative layer visibility.
- Open Maps with True Color already enabled. Confirm it loads without a manual
  layer toggle after a cold app launch or tab switch.
- In Aviation, choose All products and scan valid times. Confirm each clock
  label is distinct, PIREPs remain visible as recent reports, and the header
  has a real update time rather than `pending`.
- Save five-hour GeoColor plus infrared and radar videos. Confirm each uses the
  complete chronological timeline once, lasts at least 12 seconds, does not
  jump from the newest scene back to the oldest, and reports incomplete imagery
  rather than saving a flashing two-frame loop.
- Review astronomy seeing and marine condition labels. Confirm they describe
  estimated or derived guidance and remain cautious when inputs are missing.
- Open Profile and confirm the OMNIwx Free status is informational. No purchase,
  restore, account requirement, or premium lock should be active.

## Internal Release Checklist

- App version: `1.1.311`
- Android version code: `10329`
- Intended backend environment: `production`
- AAB path: `android/app/build/outputs/bundle/release/app-release.aab`
- TypeScript check: `npx tsc --noEmit`
- Lint check: `npm run lint -- --quiet`
- Worker tests: `npm test -- --run`
- Android build: `npm run build:android:prod`

## Release Verification Notes

- App lint and TypeScript checks must pass locally before artifact creation.
- Read-only production probes for `/v1/health` and `/v1/radar/backend/status`
  returned `200` before this build. The Worker remains healthy, while owned
  publishers remain inactive and stored Level III frames are stale; this
  app-only release does not alter that posture and continues to use the
  existing fallback behavior.
- Worker tests and the GeoColor renderer syntax check must pass before production promotion.
- The full Worker integration harness cannot run on the local Windows ARM64
  host because `workerd` does not support that platform. A Linux GitHub CI gate
  now runs the full Worker suite before integration.
- The account, preference-sync, entitlement, and RevenueCat webhook code in this
  release is foundation-only. Billing is not activated, no production D1
  migration is applied, and clients remain on the guest/free entitlement.
- Existing free weather remains available without account creation. The client
  contains no local premium override and does not trust client-provided paid
  status.
- This release does not resume MRMS or Level III publishers. A single packed
  MRMS pilot frame is serving through the Worker, but its corrected no-write
  runner has not yet been deployed; schedules remain paused and existing
  fallbacks remain required.
- The Worker shares the home-summary and hourly forecast cache key, reducing
  duplicate Open-Meteo requests. Its failure response remains privacy-safe and
  concise. No D1 migration or radar-publisher activation is part of this release.
- This is an app-only native widget redesign. The existing widget suite now
  shares OMNIwx headers and progressive compact, balanced, and detailed
  layouts. Current + Radar and Sky Score now use separate compact, balanced,
  and detailed native compositions; Aviation can now be placed at 2x2 and uses
  a dedicated balanced dashboard. Current Conditions now renders labeled
  six-hour forecast values from its existing cache. No Worker deploy,
  production configuration change, D1 migration, or radar-publisher activation
  is required. The existing widget refresh path remains serialized and cached.
- This release is app-only. Automatic widget refreshes now cache foreground
  weather updates and defer expensive widget rendering until the app is
  inactive. All widget providers now also cancel queued work and stop refresh
  fan-out when OMNIwx becomes visible, preventing radar/bitmap work from
  contending with the live interface. No Worker deployment, production
  configuration change, D1 migration, or radar-publisher activation is part of
  this release.
- Before Play upload, verify the production Worker and renew `NOAA_NCEI_TOKEN`
  if records are expected to work.

## Production Evidence Before Build

- Worker deployment: `omniwx-api-production` version
  `2eb6b3fc-9fa4-484d-8f76-d3e60a4634da`.
- Production `/v1/health`, `/v1/radar/backend/status`, and a Mesa home-summary
  request returned successful responses after deployment. Radar writers remain
  disabled; no production D1 migration or publisher activation occurred.
- The private GeoColor renderer is production revision
  `omniwx-goes-renderer-00010-f5z`, serving 100% of traffic from image
  `sha256:b61db6dea0e7e76f42ac9e00139fb85976d768e1da264e2dc1e10864c6d58078`.
- Its cap remains two instances; its request deadline is 120 seconds and each
  NOAA source request is capped at 20 seconds across four attempts.
- The production frame catalog returned 11 frames. A fresh cache-v4 512px
  export returned `200 image/png` (446,666 bytes) through the production Worker.
- Radar publishers remain paused; no D1 migration or publisher activation is
  part of this release.
- On November 24, production `/v1/health` returned `ok` and the radar backend
  status confirmed its D1 writes remain disabled. This is an app-only Maps and
  export release, so no Worker deployment was required. Level III remains
  intentionally stale while its publisher is paused and is not represented as
  fresh owned imagery.

## Built Artifact Evidence

### `1.1.311` Artifact

- Built successfully for the production target on December 2, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170887851` bytes. Build timestamp: `2026-12-02T03:18:54Z`.
- SHA-256: `CCC8A5B38E59D35E6D98831EA110D988DC03227F44DC102CFD0A734D2909B621`
- Embedded configuration confirms app version `1.1.311`, Android version code
  `10329`, build label `internal-test-aab-10329`, and the production Worker URL.
- `jarsigner` verified the bundle. The known local self-signed-certificate and
  bundle-container warnings remain unchanged from prior artifacts.
- Read-only production `/v1/health` and `/v1/radar/backend/status` probes
  returned `200` before release preparation completed. No Worker deployment,
  D1 migration, MRMS maintenance, or radar-publisher activation occurred.

### `1.1.310` Artifact

- Built successfully for the production target on December 2, 2026, from a
  clean Android app build directory after rejecting two bundles with stale
  Expo-generated configuration.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170888108` bytes. Build timestamp: `2026-12-02T02:09:42Z`.
- SHA-256: `0773E4EC308C80E232658E692B3FE6228D89B8DEF59B39B62E2EA0D69DEEB47B`
- Embedded configuration confirms app version `1.1.310`, Android version code
  `10328`, build label `internal-test-aab-10328`, and the production Worker URL.
- `jarsigner` verified the bundle. The known local self-signed-certificate and
  bundle-container warnings remain unchanged from prior artifacts.
- Read-only production `/v1/health` and `/v1/radar/backend/status` probes
  returned `200` before release preparation completed. No Worker deployment,
  D1 migration, MRMS maintenance, or radar-publisher activation occurred.

### `1.1.309` Artifact

- Built successfully for the production target on December 1, 2026, after a
  forced Gradle task rerun rejected a freshly timestamped bundle whose embedded
  Expo configuration was stale from `1.1.308`.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170887963` bytes. Build timestamp: `2026-12-02T00:46:08Z`.
- SHA-256: `07B3B6A108F24464EC8BC00F649AF6F9D26B22181115D18C70A585DDB16D2BD4`
- Embedded configuration confirms app version `1.1.309`, Android version code
  `10327`, build label `internal-test-aab-10327`, and the production Worker URL.
- `jarsigner` verified the bundle. The known local self-signed-certificate and
  bundle-container warnings remain unchanged from prior artifacts.
- Read-only production `/v1/health` and `/v1/radar/backend/status` probes
  returned `200` before release preparation completed. No Worker deployment,
  D1 migration, MRMS maintenance, or radar-publisher activation occurred.

### `1.1.308` Artifact

- Built successfully for the production target on December 1, 2026, with the
  one-time Gradle task rerun required after embedded-config verification caught
  a stale Expo-generated config from the prior artifact.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170887373` bytes. Build timestamp: `2026-12-02T00:25:38Z`.
- SHA-256: `5612256DE082A6394DC6F8D4817F90D5C4B09591C663BD0025383496F8C8642C`
- Embedded configuration confirms app version `1.1.308`, Android version code
  `10326`, build label `internal-test-aab-10326`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`
- `jarsigner` verified the bundle. The known local self-signed-certificate and
  bundle-container warnings remain unchanged from prior artifacts.
- Read-only production `/v1/health` and `/v1/radar/backend/status` probes
  returned `200` before the build. No Worker deployment, D1 migration, MRMS
  maintenance, or radar-publisher activation occurred.

### `1.1.307` Artifact

- Built successfully with `npm run build:android:prod` on December 1, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170886951` bytes. Build timestamp: `2026-12-01T23:40:37Z`.
- SHA-256: `50C6035C930E7DE3060C71BD68886D4FBDBD7E4A12F4494BDA62E51514F8CB98`
- Embedded configuration confirms app version `1.1.307`, Android version code
  `10325`, build label `internal-test-aab-10325`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`
- Read-only production `/v1/health` and `/v1/radar/backend/status` probes
  returned `200` before the build. This remains an app-only release: D1 writes,
  MRMS maintenance, and radar publishers were not enabled or changed.

### `1.1.305` Artifact

- Built successfully with the forced Gradle release task on November 30, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170886258` bytes. Build timestamp: `2026-11-30T00:58:10Z`.
- SHA-256: `E67154AF71F43B14F949615CB958A0B480B77D758CD6A6CE6087B2C584D3821F`
- Embedded configuration confirms app version `1.1.305`, Android version code
  `10323`, build label `internal-test-aab-10323`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`
- Production release probes completed before the build: `/v1/health`, the
  radar-frame route, and `/v1/radar/backend/status` each returned `200`. This
  was app-only verification; no Worker deployment or radar-publisher change
  occurred.

### `1.1.304` Artifact

- Built successfully with `npm run build:android:prod` on November 29, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170887509` bytes. Build timestamp: `2026-11-29T18:47:14Z`.
- SHA-256: `16802F03C080B23BACA810962FCBE22AFE58BE1FDB63BF8A009BC63D99D34206`
- Embedded configuration confirms app version `1.1.304`, Android version code
  `10322`, build label `internal-test-aab-10322`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### `1.1.303` Artifact

- Built successfully with `npm run build:android:prod` on November 29, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170889511` bytes. Build timestamp: `2026-11-29T17:27:07Z`.
- SHA-256: `61F7F9E15928BA927E86FD929096BD6C94709C4AD98D25C4CFFE8CC9D99F998F`
- Embedded configuration confirms app version `1.1.303`, Android version code
  `10321`, build label `internal-test-aab-10321`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### `1.1.302` Artifact

- Built successfully with `npm run build:android:prod` on November 29, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170888793` bytes. Build timestamp: `2026-11-29T15:52:27Z`.
- SHA-256: `B4EC8D75E713AF2E11317C41BD9016320AB6B1F93E3A1CAEF5F9326160A1F63B`
- Embedded configuration confirms app version `1.1.302`, Android version code
  `10320`, build label `internal-test-aab-10320`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### `1.1.301` Artifact

- Built successfully with `npm run build:android:prod` on November 29, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170886368` bytes. Build timestamp: `2026-11-29T15:33:12Z`.
- SHA-256: `DD0CC15EA877FA93B7581A126294D3E2876534834F7189448ABDEAE01CB9020E`
- Embedded configuration confirms app version `1.1.301`, Android version code
  `10319`, build label `internal-test-aab-10319`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### `1.1.300` Artifact

- Built successfully with `npm run build:android:prod` on November 29, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170886093` bytes. Build timestamp: `2026-11-29T15:03:50Z`.
- SHA-256: `70D827D2D8E3F977C959D4C3CFDB519B127084DA40A3D4B1EDCFBD923DC557EE`
- Embedded configuration confirms app version `1.1.300`, Android version code
  `10318`, build label `internal-test-aab-10318`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### `1.1.298` Artifact

- Built successfully with `npm run build:android:prod` on November 28, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170884780` bytes. Build timestamp: `2026-11-28T16:50:02Z`.
- SHA-256: `29B5A01FE5A595DE27A0FEE4B82802341ABDB58ADD00CDC60B5BF03938B8D757`
- Embedded configuration confirms app version `1.1.298`, Android version code
  `10316`, build label `internal-test-aab-10316`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### `1.1.297` Artifact

- Built successfully with `npm run build:android:prod` on November 28, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170884085` bytes. Build timestamp: `2026-11-28T15:55:17Z`.
- SHA-256: `F663356DC899AF977F774820D5F3589DDCFEAB273AC615C162B851C54545010D`
- Embedded configuration confirms app version `1.1.297`, Android version code
  `10315`, build label `internal-test-aab-10315`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### `1.1.296` Artifact

- Built successfully with `npm run build:android:prod` on November 27, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170879554` bytes. Build timestamp: `2026-11-27T23:42:32Z`.
- SHA-256: `89E9C35B63E5FC7D937117D265DE904F8F08358AD79D6972D8258B0B44AC4ED6`
- Embedded configuration confirms app version `1.1.296`, Android version code
  `10314`, build label `internal-test-aab-10314`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### `1.1.295` Artifact

- Built successfully with `npm run build:android:prod` on November 27, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170877152` bytes. Build timestamp: `2026-11-27T23:10:52Z`.
- SHA-256: `824BFE566CE2D35F4B798B3A8545067B35F4533A452AB3D80B65AAC38B921BE3`
- Embedded configuration confirms app version `1.1.295`, Android version code
  `10313`, build label `internal-test-aab-10313`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### `1.1.294` Artifact

- Built successfully with `npm run build:android:prod` on November 26, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `110335526` bytes. Build timestamp: `2026-11-27T04:48:13Z`.
- SHA-256: `195DB5FF74FBF8E1BC62AADDE7326AA49DAA164FDD92D05EA241102EE6D9E28F`
- Embedded configuration confirms app version `1.1.294`, Android version code
  `10312`, build label `internal-test-aab-10312`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76:6B`

### Previous `1.1.293` Artifact

- Built successfully with `npm run build:android:prod` on November 26, 2026.
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Size: `170865743` bytes. Build timestamp: `2026-11-27T04:18:44Z`.
- SHA-256: `EDD4FECBB0B893FFBFC209A7D16701ABC78A2EC917EE8235A692A94093BF362B`
- Embedded configuration confirms app version `1.1.293`, Android version code
  `10311`, build label `internal-test-aab-10311`, and the production Worker URL.
- Signing certificate SHA-256:
  `46:F8:21:65:2A:F8:43:54:F1:34:25:F4:27:E0:74:3F:A2:CE:1C:C9:B4:2A:AA:F6:71:BE:6D:74:EE:1F:76`

## `1.1.296` Tester Focus

- Add Current Conditions, Current + Radar, Sky Score, Aviation, Airport Board,
  Route Briefing, Climatology, Climate Arch, and Space Weather widgets on a
  Pixel and Samsung launcher. Resize each through its supported sizes and
  confirm compact widgets retain the decision metric without clipped text.
- Confirm Airport Board, Route Briefing, Climatology, and Climate Arch refresh
  after resize and retain their existing active-place or aviation selection.
- Confirm tapping each widget still deep-links to the intended OMNIwx screen.

## Remaining Acceptance

- Upload only version code `10316` to the intended Play internal-testing track.
- Install the Play-delivered build on physical Android devices.
- Complete the tester checks above, with Maps and imagery playback treated as
  the highest-risk acceptance area. Specifically verify a five-hour GeoColor
  plus infrared recording contains the full forward timeline and no repeated
  two-frame loop.
