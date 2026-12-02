# OMNIwx Current Status

Release preparation updated: December 1, 2026 (Arizona time).
Infrastructure observations below retain their original verification scope unless noted.

This is the factual operating snapshot. It is not a backlog. For priority and
sequencing, use [production-readiness-plan.md](production-readiness-plan.md).

## Product And Release

- `1.1.311` / Android version code `10329` is the pending app-only internal
  candidate for the Samsung Astronomy drawer hierarchy repair. It removes the
  duplicate map HUD while Sky Details is visible, gives the inspector one
  explicit Collapse action, and cancels a stale sheet animation before applying
  a new compact or expanded position. The previously repaired measured map
  viewport remains in place. No Worker deployment, D1 migration, radar
  publisher change, entitlement change, or production configuration change is
  part of it. Static type, lint, derived-data, and diff checks passed. Its
  signed production-targeted AAB was built on December 2, 2026: `170887851`
  bytes, SHA-256
  `CCC8A5B38E59D35E6D98831EA110D988DC03227F44DC102CFD0A734D2909B621`.
  Embedded configuration confirms build label `internal-test-aab-10329`, the
  production Worker URL, and version code `10329`; `jarsigner` verified the
  bundle. Read-only production health and radar-status probes returned `200`.
  Physical-device verification on Samsung remains the final acceptance gate.

- `1.1.310` / Android version code `10328` is the pending app-only internal
  candidate for the Samsung Astronomy drawer viewport repair. The Sky Details
  sheet now measures its actual map container instead of global Android window
  metrics, so it meets the bottom-navigation boundary and preserves a usable
  scroll viewport for the full explanation. No Worker deployment, D1 migration,
  radar publisher change, entitlement change, or production configuration
  change is part of it. Static type, lint, and diff checks passed before the
  release build. Its signed production-targeted AAB was built on December 2,
  2026: `170888108` bytes, SHA-256
  `0773E4EC308C80E232658E692B3FE6228D89B8DEF59B39B62E2EA0D69DEEB47B`.
  Embedded configuration confirms build label `internal-test-aab-10328`, the
  production Worker URL, and version code `10328`; `jarsigner` verified the
  bundle. Read-only production health and radar-status probes returned `200`.
  Physical-device verification on Samsung remains the final acceptance gate.

- `1.1.309` / Android version code `10327` is the pending app-only internal
  candidate for the Astronomy drawer repair. It replaces the unusable
  handle-only collapsed Sky Details state with a compact, readable Sky Score
  summary and explicit expand action, and prevents map re-renders from
  restarting the sheet animation. No Worker deployment, D1 migration, radar
  publisher change, entitlement change, or production configuration change is
  part of it. Static type, lint, and diff checks passed before the release
  build. Its signed production-targeted AAB was built on December 1, 2026:
  `170887963` bytes, SHA-256
  `07B3B6A108F24464EC8BC00F649AF6F9D26B22181115D18C70A585DDB16D2BD4`.
  Embedded configuration confirms build label `internal-test-aab-10327`, the
  production Worker URL, and version code `10327`; `jarsigner` verified the
  bundle. Read-only production health and radar-status probes returned `200`.
  Physical-device verification on Samsung remains the final acceptance gate.

- `1.1.308` / Android version code `10326` is the pending app-only internal
  candidate for the completed Phase 2 code pass. It standardizes typography,
  source/freshness metadata, stale states, and compact chip behavior across
  Hourly, Marine, Aviation, and Space Weather, while bounding Sky Details and
  Storm Scope above navigation. No Worker deployment, D1 migration, radar
  publisher change, entitlement change, or production configuration change is
  part of it. Its signed production-targeted AAB was built on December 1, 2026:
  `170887373` bytes, SHA-256
  `5612256DE082A6394DC6F8D4817F90D5C4B09591C663BD0025383496F8C8642C`.
  Its embedded configuration resolves the production Worker URL, build label
  `internal-test-aab-10326`, and version code `10326`; its signing certificate
  matches prior release evidence. Physical-device visual acceptance remains
  required before broader release consideration.
  Read-only production `/v1/health` and `/v1/radar/backend/status` probes
  returned `200` before the build; owned publishers remain inactive and Level
  III stored frames remain stale, unchanged by this app-only candidate.

- `1.1.307` / Android version code `10325` is the previous built app-only
  internal candidate for the Phase 2 design-system foundation. Its signed
  production-targeted AAB was built on December 1, 2026: `170886951` bytes,
  SHA-256 `50C6035C930E7DE3060C71BD68886D4FBDBD7E4A12F4494BDA62E51514F8CB98`.
  It is superseded by the pending `1.1.308` candidate.

- `1.1.306` / Android version code `10324` is the pending app-only internal
  candidate for the Current + Radar widget correction. It replaces the
  unauthenticated raster source with the configured MapTiler source and gives
  Android's widget picker the actual compact 2x2 layout. It also removes the
  misregistered live-screen vector border overlay from geostationary satellite
  imagery; the export compositor retains its separately projection-correct
  label-free boundaries. No Worker deployment, D1 migration, radar publisher
  change, entitlement change, or production configuration change is part of
  it. Physical-device acceptance remains required before broader release
  consideration.
- Its signed production-targeted AAB was built on November 30, 2026 and embeds
  the production Worker URL. Read-only production health, radar-frame, and
  radar-backend probes returned `200`; owned publishing remains disabled and
  Level III freshness remains intentionally stale while its publisher is paused.
- `1.1.305` / Android version code `10323` remains the currently published
  internal build and is superseded by the pending `1.1.306` / `10324` candidate.
- The `1.1.305` Current + Radar widget is not accepted for device validation:
  its direct CARTO raster endpoint can return an API-key error image, and its
  launcher metadata previews the expanded layout in a compact 2x2 slot. The
  next app-only candidate replaces that source and corrects the compact
  metadata before another device test.
- The Current + Radar widget basemap uses the app's configured MapTiler public
  token beneath transparent RainViewer tiles. It shares their Web Mercator
  coordinates, is cached for 30 minutes in the isolated widget process, and
  never calls Open-Meteo or the OMNIwx Worker. A build without the token leaves
  a clean dark radar surface rather than rendering a provider error or API-key
  watermark.
- This app-only release moves launcher-widget rendering into an isolated Android
  process. Widget bitmap decoding, radar work, network fetches, and scheduled
  refreshes no longer share OMNIwx's React Native heap or worker threads.
  Returning to OMNIwx sends an explicit cancellation signal to that process;
  the app-to-widget weather snapshot is handed off atomically. No Worker
  deployment, D1 migration, radar publisher change, or production configuration
  change is part of this release.
- This app-only release makes Android widget refreshes lifecycle-safe and keeps
  widget providers in the app process so they read the same cached data as
  OMNIwx. It also corrects the Sky Score widget picker's compact preview and
  compact unavailable state. No Worker deployment, D1 migration, radar
  publisher change, or production configuration change is part of this release.
- This app-only export correction draws label-free country, continent, and U.S.
  state boundaries from geographic geometry in the same map projection as the
  imagery. It removes city, ocean, country, and state labels from saved video
  exports while preserving border alignment and the fast chronological export
  preparation path. The renderer now maps boundaries directly to the imagery's
  exact Mercator bounding box rather than a separately centered approximation.
- This app-only export reliability update matches Android's concurrent image
  preparation to the GeoColor renderer's two-image decode capacity and gives
  cold source renders a bounded 35-second read window with retries. It keeps
  the existing safeguard that refuses to save sparse or fabricated loops.
- This app-only video-export correction accepts a useful two-thirds prepared
  chronological timeline instead of discarding an 8-of-12 export, while still
  rejecting sparse, duplicated, or partial-composite animation scenes.
- This app-only video-export update schedules an Android local notification
  when a user-initiated MP4 save completes or fails, allowing the user to
  navigate through OMNIwx while the native export worker runs.
- This app-only layout and export-progress update makes shared map sheets clear
  system edges consistently, moves Storm Scope exit to the controller header,
  and improves Settings spacing on narrow and large displays. It also keeps
  video-export progress visible while Maps remains usable.
- This app-only animation hotfix preserves the currently displayed timestamp
  while an atmospheric frame catalog refreshes, so playback does not jump back
  to an edge frame merely because the buffer is still filling.
- This app-only export hotfix no longer pads a sparse satellite catalog by
  replaying it. It makes one chronological pass through the selected window,
  waits longer on each source frame when needed, retries bounded transient
  image failures, and refuses to save a video when fewer than two-thirds of
  the required source scenes are ready.
- This hotfix corrects the map-projection units used to request buffered
  atmospheric frames, preventing infrared and GeoColor imagery from rendering
  as vertically stretched stripes.
- This candidate keeps the current-location marker above buffered atmospheric
  imagery, removes duplicate live satellite overlays after the buffered frame
  is ready, and uses deliberate default blends for GeoColor, infrared, clouds,
  and radar. The same per-layer opacity values now feed Android video export.
- A signed production-targeted `1.1.298` AAB has been built and verified:
  `170884780` bytes, SHA-256
  `29B5A01FE5A595DE27A0FEE4B82802341ABDB58ADD00CDC60B5BF03938B8D757`.
  Its embedded configuration resolves the production Worker URL and Android
  version code `10316`; its upload certificate matches prior releases. Play
  upload and physical-device acceptance remain outstanding.
- This candidate keeps the overlay catalog stationary when
  layers are toggled and makes map zoom buttons change zoom only, never center
  or location-follow state. The aviation filter now retains PIREP metadata and
  exposes CWA/observation categories; Land and Hourly now honor Celsius display
  selection. It also retries a focused GeoColor catalog fetch once after a
  transient failure, keeps zoom controls aligned with pinch gestures, and
  separates advisory validity times from PIREP observation reports. GeoColor no
  longer paints the temporary 1808px preview: the map waits for the sharp
  renderer output so state-scale
  imagery is never presented as ready while soft. GeoColor now retries failed
  sharp-frame downloads before skipping them and serializes its expensive
  prefetch queue. This release additionally bounds each NOAA source request at
  20 seconds so the renderer can use all four retries within its 120-second
  service deadline. GeoColor now always renders from NOAA's 5424px source, and
  cache version 4 prevents lower-resolution frames from being reused. Its Land
  summary now shares the bounded hourly forecast cache rather than making a
  separate upstream forecast call on each home-summary cache miss; rate-limit
  responses remain concise and never expose nested upstream payloads. Artifact
  evidence is recorded in the release notes.
- Artifact evidence, signing caveat, and tester steps are recorded in
  [release notes](google-play-closed-testing-release-notes.md).
- Internal testing is the active release channel. A build is not release-ready
  until it is uploaded, installed from Play, and accepted on physical devices.
- Maps and GeoColor remain the highest-risk user-facing area. Validate blank
  first-open behavior, imagery availability, sharpness at state zoom, timeline
  controls, and seamless frame motion on every maps-related release.
- The fresh Windows build used the documented Java local-TCP fallback
  (`jdk.net.unixdomain.tmpdir=NUL`) through `npm run build:android:prod`.
  Direct raw Gradle invocations can still fail on this host's local IPC path;
  use the documented release script rather than treating that direct failure as
  an application build failure.
- The authoritative release procedure is
  [full-release-path.md](full-release-path.md).

## Request-Serving Infrastructure

- The production Cloudflare Worker is the app-facing backend. It serves cached
  and normalized weather/radar endpoints; it is not a radar publisher.
- Production Worker version `2eb6b3fc-9fa4-484d-8f76-d3e60a4634da` serves the
  `1.1.280` cache-reuse release. A live Mesa home-summary probe returned `200`
  after deployment.
- GeoColor frames and rendered images are cached at the Worker. Production
  render misses are bounded by the `GEOCOLOR_RENDER_LIMITER`; cached responses
  do not consume that allowance.
- `omniwx-goes-renderer` is capped at two Cloud Run instances with concurrency
  four. This is a deliberate cost and upstream-protection limit, not a scale
  target. See [scaling-and-cost-controls.md](scaling-and-cost-controls.md).
- On November 22, the production GeoColor frame catalog returned 11 frames and
  a fresh cache-v4 512px render returned `200 image/png` through the production
  Worker after the sharp-source deployment. Device acceptance remains required
  for cold-start, sharpness, and animation behavior.
- The user confirmed MRMS imagery is visible in the app. This is device
  acceptance of the retained pilot data path, not authorization to resume a
  radar publisher.

## Radar And Automation

- MRMS is the owned national radar path for supported US coverage. RainViewer
  remains its fallback; IEM/RIDGE remains the local Storm Scope fallback.
- On November 22, 2026, the packed MRMS pilot rendered and published one fresh
  `MergedReflectivityQCComposite` frame (`20261122T180800`) at zooms 3-8. The
  artifact was about 1.81 MB and the bounded publish used three Class A writes:
  the pack, latest manifest, and rollback manifest.
- The production Worker served the published packed artifact through the real
  MRMS tile route with `200 image/png` and
  `x-omni-radar-source: r2-mrms-pack`. This proves the compact delivery path,
  not a continuously operating national radar service.
- Cloud Scheduler radar jobs are paused. The checked GitHub variables were
  `MRMS_SCHEDULE_ENABLED=false` and `LEVEL3_SCHEDULE_ENABLED=false`; no queued
  or running publisher job was observed in the verification window.
- The production MRMS job was restored to `RADAR_RUNNER_APPLY=false` and
  `RADAR_RUNNER_CONFIRM=disabled` immediately after the pilot. Level III was
  not included in this pilot and its legacy frames remain stale.
- Do not re-enable a publisher based only on a green build or old frame data.
  Use the containment and re-enablement evidence in
  [radar-cost-safety-runbook.md](radar-cost-safety-runbook.md).
- Packed artifacts are the only acceptable direction for resumed owned-radar
  writes. Legacy tile-per-object publishing is not an approved scheduled path.
- The pilot execution's final status was failed because it invoked the old
  tile-prefix cleanup after the packed publish had already succeeded. The
  runner now skips that incompatible cleanup for packed delivery. On November
  22, the corrected image
  `sha256:19f02873936342b23893afaae70128ca53c3b192c97776c918fe8b2e9f2c77cf`
  was deployed with writes disabled and its one-task dry-run succeeded. No
  follow-up publish, Level III run, or scheduler activation is authorized by
  that verification alone.
- A second, manually approved packed MRMS publish then succeeded at
  `20261122T190000` while bounded by the four-operation cap. The live timeline
  retained both that newest frame and the prior `20261122T180800` frame; Worker
  probes for each returned `200 image/png` with `r2-mrms-pack`. The MRMS job
  was restored to no-write mode immediately afterward, and all five scheduler
  jobs were rechecked as `PAUSED`.
- On November 28, 2026, GitHub Actions manual pilots again proved fresh packed
  delivery without enabling a schedule. MRMS published frame `20261128T205200`
  (669 tiles rendered, approximately 1.47 MB pack) and the production Worker
  served an in-coverage tile with `200 image/png` and
  `x-omni-radar-source: r2-mrms-pack`. IWA Level III N0B published frame
  `20261128T205209` (67 tiles, approximately 104 KB pack), and an in-coverage
  Worker tile returned `200 image/png` with
  `x-omni-radar-source: r2-level3-pack`.
- The MRMS pilot required five bounded publisher operations because it retired
  two whole packed artifacts. The separate, read-only legacy cleanup inventory
  identified only two unreferenced October 10 proof-frame prefixes (1,488
  objects, 4,106,947 bytes). The explicitly applied maintenance run
  `46189749651` deleted those objects and then reported zero stale proof
  objects. That cleanup did not touch the current packed MRMS artifact.
- GitHub repository variables remain `MRMS_SCHEDULE_ENABLED=false` and
  `LEVEL3_SCHEDULE_ENABLED=false`. The MRMS cycle workflow was disabled again
  after the manual pilot. On November 28, the five direct GCP Cloud Scheduler
  jobs were rechecked as `PAUSED`. The older Level III regional jobs and the
  combined legacy job were migrated to runner image
  `sha256:bc56f118a3ccc3552c20ce7bc13268943abf9d36952a6a6e281afe1d542788ac`
  with `RADAR_RUNNER_APPLY=false`, disabled confirmation, packed delivery, and
  a four-operation cap. The existing MRMS job already had the same guardrails.
- A direct no-write run of `omniwx-radar-level3-runner` then completed
  successfully in 5m13s. It fetched fresh NOAA Level III inputs, rendered and
  packed the configured frames, and reported `dryRun: true` with two planned
  writes per packed frame. It did not upload an artifact. This validates the
  current Level III runner and containment configuration, not an unattended
  Level III cadence or authorization to enable any scheduler.

## Active Gates

1. Complete Maps/GeoColor device acceptance with evidence from a Play-installed
   build before expanding imagery scope or marketing the feature.
2. Existing GCP budget alerts were shown in the user's November 14 screenshot.
   Confirm recipients and delivery before raising Cloud Run capacity or enabling
   shared-source caching; alerts must not be treated as a hard spending cap.
3. Re-enable any radar writer only through a corrected one-publisher packed
   pilot with a measured aggregate operations and runtime budget. The November
   22 single-frame MRMS pilot is evidence, not authorization for a schedule.
4. Complete security, provider-use, account ownership, and entitlement gates
   before paid subscriptions.

## Evidence Discipline

Record release version, production deployment version, test device/OS, route or
job, UTC timestamp, outcome, and relevant frame age/cache/delivery metadata.
If a console, scheduler, billing, or provider state has not been checked, mark
it unknown rather than carrying forward a previous claim.
