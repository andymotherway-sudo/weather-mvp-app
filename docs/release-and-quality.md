# Release And Quality

December 30 provider-protection release: 1.1.373 / 10391. See
[delivery design and validation limits](weatherpower-provider-protection.md).
Worker activation, Play upload and device acceptance are recorded separately.

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.373` |
| Android version code | `10391` |
| Scope | Shared WeatherPower cache and request coordination; upstream pacing/cooldowns; offscreen polling and native export protection. CC/ZDR remains disabled. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.373-10391.aab` |
| Built | 2026-12-30 09:40:19 America/Phoenix |
| Size | 171,808,088 bytes |
| SHA-256 | `23145971535663837141C28DEB8CB689D3E9421D7A8898D62541D8FAAD0C7FC3` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

### Build Validation Status

10391 app TypeScript, lint and 29 focused tests passed; the handbook checks passed again after the release copy update. WSL Worker TypeScript, 129 integration/service tests and 17 unit tests passed. The ten gateway tests include 1,000 concurrent requests sharing one fetch and 8,000 warmed mixed-tile reads sharing 32 initial fetches. Windows release Kotlin compilation and production Worker dry-run packaging passed. The canonical Windows build completed in 4m 25s. Fresh canonical/handoff copies match; embedded version, packaged protection copy and native export cooldown code are verified. Jarsigner returned jar verified with the existing certificate-chain/self-signed, timestamp and ZIP-order warnings. GitHub CI is checked on the release commit before handoff. These tests do not establish nationwide capacity. Worker activation is recorded below; Play upload and device acceptance remain pending.

10391 release follow-up: the first CI run passed app checks and gateway tests,
but an existing marine dateline test timed out on a live boundary request. That
geometry test now uses an explicit empty boundary fixture. The Worker cache also
now maintains totals transactionally instead of recounting all retained tiles
on every insertion. The full 129-test local Worker suite passes; one earlier
mixed-viewer run timed out on the local host. The final CI run is checked before
handoff. These follow-up changes affect only Worker code/tests and documentation;
the verified Android source and 10391 AAB are unchanged.

### Approved Protection Worker Deployment — December 30

Production is now `6237b500-17e2-482d-a9dc-d35704b343a1`. The initial approved deployment failed the radar smoke check; a narrow native-fetch receiver fix restored delivery, with twelve gateway tests and Worker TypeScript passing. Four radar timelines, two PNG signatures, repeat edge-cache hits, RainViewer and access/product guards passed. See [deployment and recovery evidence](weatherpower-provider-protection.md#production-activation-and-recovery). Authenticated gateway counters and nationwide capacity remain unverified. No Android source changed; the signed 10391 AAB/hash above remains valid. Play upload and device acceptance remain pending. Source CI `52795363146` passed before activation; the corrective commit receives a new CI run.

### Previous Dual-Pol Candidate

10390 app TypeScript, lint and 29 focused tests pass. WSL Worker TypeScript, 118 integration/service tests and 17 unit tests pass. WSL TypeScript initially exhausted the default 2 GB heap, then passed with a 6 GB limit. Twelve public histories and four decoded tiles passed at ATX/IWA; this does not establish authenticated API parity. The canonical Windows build completed in 4m 37s. Fresh canonical/handoff AAB copies match; the embedded manifest confirms 1.1.372 / 10390 and the packaged JavaScript includes dual-pol legends, unavailable handling, the updated handbook and preserved street-map anchors. Jarsigner returned jar verified with the existing certificate-chain/self-signed, timestamp and ZIP-order warnings. GitHub CI is checked on the release commit before handoff. Production new-product activation, authenticated delivery checks, device acceptance and Play upload remain pending.

### Previous Street-Map Candidate

10389 app TypeScript, lint and 27 focused tests pass, including stable radar sources retaining their road-layer insertion anchor. Both MapTiler street style variants returned successfully with the expected anchor. A Mesa-area dark street raster returned a valid 512×512 PNG and was visually inspected for road names and building detail. The canonical Windows build completed in 4m 7s. Fresh canonical/handoff AAB copies match; the embedded manifest confirms 1.1.371 / 10389 and the JavaScript contains the street style and road insertion anchor. Jarsigner returned jar verified with the existing certificate-chain/self-signed, timestamp and ZIP-order warnings. GitHub CI is checked on the release commit before handoff. No Worker deployment or Play upload is included. Street-map presentation is accepted by the user for the December 30 session; see the acceptance record below.

### Previous Single-Site Candidate

10388 app TypeScript, lint and 27 focused tests pass. The actual client passed four production history requests (ATX/IWA × reflectivity/base velocity), returning 12–14 native scans per 60-minute request and max zoom 16. The canonical Windows build completed in 4m 27s. Both fresh copies match in size/hash; the embedded manifest confirms 1.1.370 / 10388, and the packaged JavaScript includes the new client route and handbook text. Jarsigner returned jar verified with the existing certificate-chain/self-signed, timestamp and ZIP-order warnings. Source commit 218bc35 passed GitHub CI 52767833803. This is an app-only release against the approved, deployed single-site Worker. No new Worker deployment or Play upload is included.

### Previous Candidate Evidence

The canonical Windows build completed in 5m 46s. Jarsigner returned jar verified with the existing certificate-chain/self-signed, timestamp and ZIP-order warnings. Both fresh AAB copies match in size and SHA-256; the embedded manifest confirms 1.1.369 / 10387, and the packaged JavaScript contains the updated totals handbook text. For 10387, app TypeScript, lint and 20 focused tests pass. WSL Worker type checking, 91 integration/service tests and the 17-test unit suite pass. Catalog/history and one public-renderer PNG per period are validated. Production rainfall activation was explicitly approved and deployed as c46bb934-fec4-4665-bb1a-544d03aa5ec7 from source commit 1fce69c. All seven authenticated timelines and decoded PNGs passed; each sample matched the public renderer. Wrong-window checks, existing product regression and RainViewer fallback passed. Source CI 52667980478 passed. Device rainfall acceptance remains pending. The user reported hail looks good; this is session acceptance, without a new screenshot or independently confirmed installed version.

The preceding hail Worker version `efd91f4f-c4fa-4fe3-bdef-9d23971f1cd0` was deployed with explicit user approval from source commit `98d871f`. All five products passed 60/120/180-minute timeline and PNG checks after deployment. Owned-ingestion schedules remain paused. The provider catalog supplies color stops/units; same-frame public-renderer and Worker PNGs matched for all four products (see radar-operations.md). Aggregate upstream volume/cost remains open.

The user confirmed that 1.1.367 / 10385 works, closing the reported Tops initial-loading issue for that session. After being asked to verify export attribution and basemap readability, the user replied "looks good." Record this as user-reported export presentation acceptance; no new exported file, device model, or detailed scenario checklist was supplied. Broader playback/fallback/gesture regression remains separate. Prior commit a72f973 passed GitHub CI 52659103051.

Hail integration is deployed with approval. Public provider histories for an explicit 30-minute accumulation returned 15/30/45 frames for 60/120/180 minutes; the default upstream hail response instead uses a 24-hour maximum. The Worker pins window=30 and rejects mismatched frame keys. Initial public samples were transparent. Post-deployment authenticated hail histories returned the correct 30-minute window and 15/30/45 frames; immutable PNGs decoded, and a same-frame public/API tile matched byte-for-byte. Four z3 production samples had 0/1/0/0 nontransparent pixels. This verifies delivery, not a meaningful active-hail event or ground-truth accuracy. The user subsequently reported it looks good; active-event validation remains pending. For the preceding 10386 release, app TypeScript, lint and 19 focused tests passed. WSL Worker type checking, 75 integration/service tests and the 17-test unit suite passed. The canonical Windows runner completed in 4m 53s; fresh AAB copies match in size/hash, and the embedded manifest confirms 1.1.368 / 10386. Jarsigner returned `jar verified` with the existing certificate/timestamp/ZIP-order warnings. Source commit `98d871f` passed CI run `52662325635`.

## Internal Testing Release Notes

### Tester-Facing Notes

For 10391, verify visible radar playback, pan/pinch/zoom, station/product/history switching, and foreground return after leaving Maps or backgrounding the app. Export a video while using another app; confirm complete imagery, street basemap and credits. Check that unavailable/throttled downloads give an explicit failure instead of incomplete radar. CC/ZDR stays unavailable pending separate activation.

For 10390, first activate and verify the approved Worker candidate. In Storm Scope Local select WeatherPower CC and ZDR at ATX/IWA. Verify unitless CC and dB ZDR legends, 1h/2h/3h history, playback and product/station switching, attribution in map and exports, unavailable behavior and unchanged street-map gestures. CC/ZDR must not substitute reflectivity during failure.

For 10389, zoom from metro view to neighborhood/street view in dark/day modes. Confirm roads/names stay visible above reflectivity and velocity, then test pinch, pan, zoom buttons, playback and export readability/credits.

Open Maps > Inspect > Storm Scope > Local. Test WeatherPower reflectivity and base radial velocity at ATX/IWA; switch stations/products during playback. Check 1h/2h/3h histories, signed knot legend, loading/unavailable states and IEM fallback. Verify pan/pinch/zoom and video attribution/units. This exact build requires device acceptance.

### Store-Facing Notes

Improves radar delivery by sharing cached imagery and avoiding duplicate downloads. Reduces background traffic and export retries while retaining radar detail, playback, history and source credits.

### Internal Test Focus

1. Open Nautical in Simple mode for Lake Superior and a coastal location. Confirm
   no unrelated fixture or Southern California forecast appears below the live
   marine selection; only location-appropriate observations and forecasts may
   be shown.
2. Select a NOAA interval-capable tide station. Confirm the tide curve uses
   actual point values with a 48-hour MLLW label; select an unsupported station
   and confirm the high/low event list remains without a fabricated curve.
3. Open Land in wxLab. Confirm Forecaster's Desk presents the WFO and issuance
   metadata, a concise source-backed lead message, and no raw `&&`, section
   header, delimiter, duplicate-story timeline item, malformed timing label,
   or redundant right-side `Today` label. The full Area Forecast Discussion
   must begin minimized and remain available on demand alongside the HWO.
4. Confirm the synoptic overview uses only current AFD/HWO evidence, contains
   no raw product headers, and expands in place before offering wxLearn.
5. Confirm Forecast vs Reality identifies the station, freshness, and forecast
   hour. A valid comparison should lead with the observed difference; a stale
   or incompatible comparison should use a concise waiting state without
   presenting mismatched values as verified.
6. Switch Official Storm Reports between 24 and 72 hours. Confirm event counts,
   concise no-report and unavailable states, and source text are accurate.
7. Tap a storm marker and verify the selected official record opens. Drag or
   pinch over the embedded map: the Land page must continue scrolling and the
   map must not move. Records without coordinates remain readable but unplotted.
8. In Mesa, confirm Atmospheric Analysis retains the WPC surface analysis but
   does not show the fixed SPC Texas-sector diagnostics as national or local
   products. Confirm unavailable regional graphics are handled plainly, with
   no substitute imagery.
9. In an area with only a TSTM general-thunderstorm designation, confirm there
   is no Severe Setup outlook card. If an NWS alert is active, confirm it is
   shown under Weather Alerts without TSTM shorthand or SPC probability fields.
10. Tap each available product. Confirm pinch and two-finger pan work only in
   the full-screen viewer, `View source` opens the stated NOAA page, wxLearn
   returns to the matching explanation, and non-CONUS locations show concise
   coverage handling rather than blank tiles.
11. In Maps, select National radar and wait for WeatherPower MRMS frames to
   load. Confirm `Data: WeatherPower` is visible in the radar legend beside
   the active imagery; switch to Backup and confirm attribution is not carried
   over to RainViewer imagery.
12. Before accepting time-aligned comparison data as live, deploy the approved
   Worker change separately and verify the production endpoint returns its new
   alignment fields.
13. Run the Phase 6 Nautical and Forecaster's Desk acceptance scenarios with
    real users. Record task outcome, completion time, confusion, device/build,
    and source-freshness evidence. Fixture-only marine controls must remain
    labeled as prototypes and cannot be accepted as live-provider validation.

## MapLibre Camera Incident Runbook

### Symptom

On Android, after using a map `+` or `-` control or opening an explicit map
destination, a subsequent pinch could shake, snap back, or appear locked to the
previous camera position. The same symptom could be mistaken for a map gesture
or animation-timing problem.

### Root Cause

`@maplibre/maplibre-react-native` accepted an imperative camera `stop` through
React Native props. Android retained that native prop and replayed it on later
React/Fabric commits. A zoom command could therefore be reapplied while the
user was pinching, creating competing camera writes.

### Permanent Contract

- Native MapLibre owns the camera during normal pan and pinch interaction.
- React observes camera changes; it must not mirror those observations back as
  controlled camera props.
- Zoom controls calculate from the latest observed native viewport and emit one
  intentional, immediate command.
- GPS recentering and an explicitly chosen destination may issue a one-time
  command, then immediately release the camera. They must never establish a
  location-follow or zoom-follow lock.

### Implementation Safeguard

`patches/@maplibre+maplibre-react-native+10.4.2.patch` makes Android consume a
camera stop once per unique command and ignores targetless replay props. The
React wrapper also clears one-shot stop props after dispatch. `patch-package`
runs from `postinstall`, so a clean dependency install reapplies the safeguard.
Do not hand-edit `node_modules` as a durable fix.

When upgrading `@maplibre/maplibre-react-native`, inspect and regenerate this
patch deliberately. Remove it only after upstream behavior and the Android
acceptance sequence below prove it is no longer needed.

### Required Regression Checks

Run `node scripts/map-camera-contract.test.mjs` and complete on a physical
Android device:

1. Slow, rapid, and off-center pinch-in and pinch-out.
2. `+`, then pinch; `-`, then pinch; pinch, button, then pinch again.
3. Pan immediately after each control action and after an Extremes destination.
4. Repeat with radar/satellite layers, then with marine features and a buoy
   detail panel open.
5. Confirm no shake, snap-back, zoom reversal, implicit recenter, or frozen
   destination state occurs.

Do not attempt to solve a recurrence by tuning gesture sensitivity, camera
animation duration, zoom constraints, or padding first. Reconfirm camera
ownership and one-shot command consumption before changing map behavior.

### Scope Notes

- MRMS and Level III scheduled writes require explicit repository flags and a
  future epoch expiry; after expiry the workflows are invoked but publish
  nothing. See `docs/radar-operations.md`.
- NOAA CDO daily-record access depends on the production Worker secret
  `NOAA_NCEI_TOKEN`. NOAA does not publish a fixed token-expiration interval,
  so maintain availability with a daily authenticated production probe of a
  small NCEI endpoint and alert on `401`, `403`, or an upstream invalid-token
  response. Verify that the secret is configured monthly, retain access to the
  token-owner mailbox, and perform a quarterly manual records check. On a
  failure, request or resend the NOAA token, update the production Worker
  secret, and rerun the production probe before declaring recovery.
- This candidate contains no billing, entitlement, or subscription change.
- Play upload and production promotion remain separate approval gates.

## Release Procedure

### Canonical Android Build Host

This Snapdragon Windows ARM64 workstation has two distinct environments. They
must not be treated as interchangeable for Android releases.

- **Required:** run `npm run build:android:prod` from the Windows checkout at
  `C:\Users\andym_au640pp\weather-app`. This invokes the Windows Node,
  Android SDK, signing configuration, and Gradle wrapper that have produced
  accepted AABs in `android\app\build\outputs\bundle\release`.
- **Allowed:** WSL may supervise or monitor the host build when necessary, but
  it must launch the Windows-compatible command from the Windows checkout.
- **Prohibited:** do not run `npm`, `gradlew`, or `bundleRelease` natively in
  ARM64 WSL for this project. React Native resolves a `linux-arm64` Hermes
  compiler path there, which is unsupported and fails before AAB packaging.
- **Required:** run only one release build at a time. Do not restart, wrap, or
  interrupt Gradle while it is bundling or packaging; inspect the output AAB
  timestamp and build log instead.

The release runner passes `-Djdk.net.unixdomain.tmpdir=NUL` directly to
Gradle on Windows. This avoids the host's Java local-socket failure. Do not
replace this with an environment-only workaround or remove it without a
successful fresh AAB build and device verification on this machine.

If a release build fails, preserve its log and stop. Confirm the artifact was
not updated before trying one clean rerun with the canonical command. Never
copy, rename, or upload an older AAB as the new version.

1. Inspect `git status`, branch, commit, and uncommitted changes. Preserve
   unrelated user files.
2. Decide the scope: app-only, backend-only, or coordinated. Never deploy a
   backend, enable radar ingestion, or alter subscriptions by implication.
3. Update the version consistently in `app.json`,
   `android/app/build.gradle`, `package.json`, and `package-lock.json` when a
   new Play artifact is intended. Choose a unique, increasing `versionCode`.
4. Update this document with candidate facts and scope; update product or
   operational documentation when behavior or policy changes. Prepare the
   store-facing release notes as a separate concise summary of no more than
   400 characters.
5. For releases that affect Almanac, NOAA proxying, or Worker secrets, verify
   the authenticated production NCEI probe before release. A `401`, `403`, or
   invalid-token response blocks release until the Worker secret is renewed and
   the probe succeeds.
6. Run TypeScript, lint, and Android release compilation. Build the signed AAB
   through the documented production build command. It must force a fresh
   package, verify the canonical AAB timestamp, and copy the exact binary to
   the versioned `builds/` handoff path.
7. Capture the AAB path, timestamp, size, SHA-256, version, version code, and
   the exact tests performed.
8. Upload only after the evidence is reviewed. Install on a real device and
   complete the relevant acceptance checks before promoting a track.

## Device Acceptance

### Background Video Export — Confirmed December 29, 2026

The user confirmed that video export downloads and saves successfully while
they are not actively using OMNIwx. Close the background-export acceptance
item for this reported device session. The installed version/device model was
not recorded; screen-lock, repeated-export, and network-recovery scenarios
remain separate checks.

The supplied exported-video screenshot also confirms missing WeatherPower
attribution and an inadequate grid/boundary-only basemap. Source changes now
pass WeatherPower attribution into the persisted native export job and burn
it into every video frame. The exporter uses the existing authenticated
MapTiler dark raster style, including geographic context and place labels,
with map credits and reduced radar opacity for readability. Basemap load
failure reports an error rather than saving a grid-only video. These changes are included in the prior 1.1.364 candidate; the user has since confirmed the updated export presentation looks good for their tested session.

Validation: TypeScript and `git diff --check` passed; Expo lint completed with
0 errors and 170 warnings; Windows `:app:compileReleaseKotlin` passed using
the documented Java socket workaround. A fresh signed 1.1.364 / 10382 AAB
was packaged. The Worker was subsequently deployed with explicit approval as recorded above; no Play upload was performed.

The initial full build ended before packaging with no final error recorded.
After confirming no compiler remained and the AAB was unchanged, the canonical
Windows recovery build (`OMNIWX_GRADLE_RERUN_TASKS=0`) succeeded in 6m 6s.
Both AAB copies match in size and SHA-256; the embedded manifest confirms
1.1.364 / 10382. Jarsigner returned `jar verified` with self-signed certificate,
missing timestamp, and JarInputStream/ZIP-order warnings. Play acceptance
remains a separate validation gate.

- Launch, navigation, and recovery from background on a Samsung-class device.
- Map imagery and border alignment at expected zooms.
- Animation and MP4 export with app foregrounded and screen locked; verify a
  valid saved file or actionable failure reason. Background operation passed
  in the user-reported session above; retain it as a regression check.
- Sheets, drawers, keyboards, and scrolling at normal and large font scales.
- Source, freshness, loading, stale, unavailable, and error states.
- Widgets and Android Auto when their native surface changed.
- Multiple consecutive exports and temporary network failure handling when
  export code changed.

## Release Rules

- A successful build is not a release.
- Do not publish, deploy backend changes, enable subscriptions, or resume
  radar ingestion without explicit approval.
- A release change must not silently change provider usage, operational cost,
  entitlement behavior, or privacy handling.
- Do not rely on calendar-only token rotation. Provider credentials need a
  production health probe, alerting, a recovery runbook, and an accountable
  token-owner mailbox.
- Keep release notes short, factual, and user-facing; keep operational evidence
  in this document.


## Backend-Only Level III Deployment — December 30, 2026

The current signed Android candidate remains 1.1.369 / 10387; it does not include WeatherPower single-site selection. New dedicated Worker routes implement N0B reflectivity and N0G velocity delivery, with strict station/product/time identity, bounded caching, freshness and redirect controls. WSL TypeScript, 112 integration/service tests and the 17-test unit suite passed. Four public PNG samples decoded at ATX/IWA. Production activation was explicitly approved and deployed as 09f207ce-9145-4f11-a00b-bac392e7cc22 from commit 407091c (CI 52763875039 passed). Twelve authenticated history cases and four decoded same-frame public/API PNG pairs passed at ATX/IWA. Invalid requests and existing MRMS/RainViewer timeline regression passed. App integration and a new signed AAB are next; device acceptance remains pending. See radar-operations.md. Rotation is deferred at the user's request. No Android build or Play upload occurred for this backend-only deployment. The initial immediate schema probe failed; the subsequent complete matrix passed, as detailed in radar-operations.md.

### Local Radar Session Acceptance — December 30

The user reported local radar works and resolution looks good on December 30. Screenshots show KIWA/Phoenix WeatherPower base velocity (6 minutes old) and reflectivity (2 minutes old), with attribution. Record this as session acceptance of local imagery; the installed version is inferred from the release sequence, not independently visible. History, fallback, export and full gesture scenarios remain separate checks.

### Street-map acceptance — December 30

On December 30, after receiving 1.1.371 / 10389, the user reported: "It's perfect. Everything checks out." Close the street-basemap/device presentation acceptance item as user-reported session acceptance, including the requested street-detail and road-label checks. This follows the successful KIWA local reflectivity/velocity screenshots. No new detailed test checklist or installed-version capture was supplied; do not infer a Play upload, a multi-device/network soak, or acceptance of unrelated products.
