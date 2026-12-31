# Release And Quality

## Current Release Candidate — 1.1.377 / 10395

December 31, 2026. This candidate connects the existing Open-Meteo Professional
marine bridge to Nautical, while preserving independent NOAA buoy observations
and official NWS marine bulletins. It also includes the PZZ655 parser fix for
bulletins that omit optional per-period validity timestamps.

| Field | Value |
| --- | --- |
| App version | `1.1.377` |
| Android version code | `10395` |
| Canonical AAB | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff AAB | `builds/omniwx-alpha-1.1.377-10395.aab` |
| Built | `2026-12-31 15:41:41 America/Phoenix` |
| Size | `171,815,075` bytes |
| SHA-256 | `BAAA57E1ADBB875BE9B549A99D5C540777298055EFF50C054537481B0A9D480F` |

### Live Nautical model outlook — December 31, 2026

`useLiveMarineForecast` now requests the selected zone coordinates, active
place, or marine-area center through the production Worker. A point-keyed
ten-minute cache means changing chart variables or forecast hours reuses the
same response. The screen shows the actual returned hourly horizon, separate
wave and swell components, wind and source attribution, with explicit partial
and unavailable states. Model guidance remains separate from buoy observations
and NWS wording. Physical-device acceptance across representative coastal,
offshore, Great Lakes and inland points is still required.

### NOAA marine bulletin parsing fix — December 31, 2026

NWS marine-zone responses such as `PZZ655` include a valid `updated` issue
time and official forecast wording but commonly omit `startTime` and
`endTime` on individual periods. The previous client treated that optional
metadata omission as “no bulletin,” which produced the empty zone screen shown
in device testing. The parser now preserves the official periods, retains the
issue timestamp, and leaves the validity window explicitly unknown when NWS
does not supply it. The fix is in `app/lib/nautical/marineForecast.ts`.

### WeatherPower rotation Worker activation — December 31, 2026

The approved production deployment for the corrected low-level and mid-level
rotation history integration is `37385811-52cc-4ef0-90ec-a786c48f2c19` from the
reviewed source. The Worker now requests the provider's explicit 30-minute
rotation window, validates the corrected `RotationTrack30min_` and
`RotationTrackML30min_` identities, and preserves the existing WeatherPower
attribution. Live production timeline checks returned 15 frames for each
rotation product over a 60-minute request. A PNG tile check was unavailable on
the sampled frame and remains a device/provider-delivery acceptance item.

The canonical and handoff copies have identical size, timestamp and SHA-256.
`jarsigner -verify` returned exit 0; the existing self-signed certificate-chain
and ZIP-order warnings remain expected. Local validation for this candidate
passed application TypeScript, lint, 9 focused app tests, and 36 Worker unit
tests. Remote CI, physical-device acceptance and Play upload remain pending.

### Open-Meteo production activation — December 31, 2026

The owner approved production activation after provisioning the hidden
`OPEN_METEO_API_KEY` secret through WSL Wrangler. Production now uses
commercial/professional routing, cache namespace `phase2d2-prod`, and live
Open-Meteo marine routing. Deployment `49c38e6c-1733-4f92-9a64-c17786106ac6`
returned HTTP 200 for bounded Hourly and marine smoke checks. This is Worker
activation evidence; exact-build phone acceptance and Play upload remain
separate gates.

December 30 provider-protection release: 1.1.373 / 10391. See
[delivery design and validation limits](weatherpower-provider-protection.md).
Worker activation, Play upload and device acceptance are recorded separately.

Phase 2A stability source is now prepared; see [acceptance and build preparation](#phase-2a-acceptance-and-build-preparation). The 10391 artifact below remains the previous artifact and does not contain Phase 1/2A changes.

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

## Phase 2A acceptance and build preparation

December 30, 2026. This runbook supports the existing [authoritative roadmap](product-roadmap.md#phase-2a--release-stability-and-acceptance-december-30-2026); it is not a second backlog. All phone tests below are **pending**. Earlier accepted radar/export sessions remain recorded above, but do not validate the next binary.

### Candidate and environment

Current checked-in app metadata remains **1.1.373 / 10391** in app.json, package.json and Android Gradle. Recommended next internal candidate: **1.1.374 / 10392**, after checking no other release has reserved that code. No version bump or new AAB was performed. The existing 10391 AAB retains its earlier timestamp; Kotlin compilation does not turn it into a new artifact.

A **native rebuild is required**: Phase 1/2A change Kotlin widget/Auto models and Sky Score cache handling. JavaScript-only delivery cannot validate these changes. The intended acceptance pair is the updated Worker and updated native app. Production Worker plus new app intentionally withholds old grid/inspect scores; it is not the final astronomy acceptance target.

Use the Windows checkout, its existing Android SDK/JDK/NDK and signing configuration. Worker tests/tooling run in WSL; do not package Android with Linux ARM64 Hermes. The canonical runner sets OMNIWX_API_ENV=production, both public API-base variables to the production Worker, and EXPO_PUBLIC_MRMS_RADAR_PREVIEW=1. The script applies the Java socket workaround both to the JVM environment and Gradle invocation. Neither WeatherPower secret belongs in any app build environment. Do not print signing or provider secrets while checking configuration.

Commands for a **future separately authorized** internal artifact, after consistent version/code updates and Worker compatibility verification:

```powershell
Set-Location C:\Users\andym_au640pp\weather-app
npm run build:android:prod
Get-FileHash -Algorithm SHA256 .\android\app\build\outputs\bundle\release\app-release.aab
Get-FileHash -Algorithm SHA256 .\builds\omniwx-alpha-1.1.374-10392.aab
```

The runner must finish successfully and produce a new timestamp. Verify embedded version/code, production API target, signature and matching canonical/handoff hashes before delivery. `build:android:dev` is not the correct signed release-bundle command: Gradle's release-signing guard requires the production target. No paid cloud build is necessary or initiated.

Local validation performed during Phase 2A:

```powershell
node --test scripts/*.test.mjs
npx tsc --noEmit
npm run lint -- --quiet
Set-Location android
$env:JAVA_TOOL_OPTIONS = '-Djdk.net.unixdomain.tmpdir=NUL'
.\gradlew.bat :app:compileReleaseKotlin '-Djdk.net.unixdomain.tmpdir=NUL' --no-daemon --console=plain
```

Worker equivalent in a Linux source checkout with installed Linux dependencies (not Windows node_modules):

```bash
cd omniwx-api
NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit
npm run test:unit
npm test -- --run
```

The local isolated workspace `/tmp/omniwx-phase1` reused the existing Linux dependency installation and copied source/tests/config only. Do not copy secret files into a validation workspace. The full suite now uses one runtime worker and sequential files, with normal failure reporting. It needs no skip list, longer test deadlines or manual partitioning.

Validation record: application **131/131 passed**, application TypeScript and lint passed. Worker **138/138 passed twice** (16.82 s, 17.76 s); separate unit command **17/17 passed**, already included in 138. Final Worker TypeScript passed. Android Kotlin compilation passed initially in 3m 39s and again against final source in **2m 4s**, 383 actionable tasks, with existing Gradle deprecation warnings. Final `git diff --check` passed; all 71 authoritative backlog IDs and their allowed statuses were retained. Local evidence is in `tmp/phase2a-app-tests.log`, `tmp/phase2a-app-types.log`, `tmp/phase2a-lint.log`, `tmp/phase2a-kotlin-final.log` and temporary WSL `/tmp/phase2a-full-final1.log`, `/tmp/phase2a-full-final2.log`, `/tmp/phase2a-unit.log`, `/tmp/phase2a-worker-types.log`. CI covers app and Worker checks, but native compilation remains an explicit local gate; no remote CI run occurred because commit/push is outside this phase.

Configuration-only verification resolved the canonical production target, existing 1.1.373 / 10391 metadata and radar-preview flag as expected. package.json, both package-lock version entries, app.json and Gradle remain aligned. The canonical AAB was last modified at 09:40:19 on December 30 and remains 171,808,088 bytes; no new artifact is claimed.

### Phone checklist — ordinary workflows

Before testing, record phone model, Android version, installed OMNIwx version/code, Worker candidate identity, date/time zone, network and font size. Capture a screenshot/video for failures, including selected place, source and valid time. Prioritize P0 before promotion. Times are hands-on estimates; exporting/network delays may add time. Airplane mode alone does not create missing provider fields: recently cached data may remain valid with its source/time.

| ID / screen | Exact actions | Expected result | Failure indicators | Priority / time |
| --- | --- | --- | --- | --- |
| A01 Startup | Force-stop OMNIwx in Android Settings; reopen on Wi-Fi. Visit Land, Space, Maps. Repeat three times, then resume from Recents three times. | No crash or endless loading; selected place and source remain correct. Record time to first useful forecast, individual trials and median. | Wrong place, unresponsive launch, persistent spinner or blank screen. | P0 / 3 min |
| A02 Land / NWS | Save Phoenix and Seattle. Select Phoenix → Seattle → Phoenix rapidly. Read the official detailed forecast after each settled load. | Heading, forecast period, local time and NWS wording correspond to the selected place; loading is explicit. | One city's wording under the other city's heading, or late response replacing the latest selection. | P0 / 2 min |
| A03 Land / offline recovery | From Phoenix enable airplane mode, switch to Seattle, then restore network and refresh. | No Phoenix forecast relabeled Seattle. Matching cached data may retain its original time; unavailable/new request recovers after network return. | Incorrect-location text, missing values shown as calm/dry, or no recovery after refresh. | P0 / 2 min |
| A04 Land / activities | Open available running/hiking/fishing/camping cards and their hourly details. Open boating/flying cards. | Scores/explanations agree across faces; missing required data is unavailable. Boating/flying direct to specialist information, without universal safety claims. | Unavailable inputs yield a favorable number; contradictory front/back values; invented sea or flight suitability. | P0 / 2 min |
| A05 Space / astronomy | Open Sky Score, hourly strip/chart and Best Window; open Astro Map and inspect a point. | Real usable scores agree with their period; gaps are unavailable and cannot win rankings. Source/time and map loading/error states remain legible. | Clear-sky recommendation from missing clouds, invented 100-point tiles, or stale map silently presented as current. | P0 / 2 min |
| A06 Space / aurora | During daylight open aurora factors; select a saved location in another time zone. | Geomagnetic activity is distinct from local darkness/clouds; no Kp-derived viewing percent. Dates/factors follow the observing location. | Numerical viewing odds, local darkness copied from phone zone, or absent OVATION represented as zero activity. | P0 / 1 min |
| A07 Maps / radar | Inspect National base/composite/Tops/rain rate; then Local reflectivity/velocity at an available station. Animate 1h/2h/3h and change product once during playback. | Correct labels, units, WeatherPower attribution, bounded frames and explicit loading/unavailable. No silent cross-product substitution. | Wrong legend/source, stuck old frames after selection, endless loading or missing attribution. | P0 / 3 min |
| A08 Maps / camera | While playback runs, pinch in/out, pan, press +/− once, then pinch again; recenter once and pan away. | Smooth gestures; no snap-back or persistent camera lock; street labels remain readable. | Shaking, zoom resets, forced following or blocked pan. | P0 / 1 min |
| A09 Background / resume | On Maps switch to another app for 30 s, return; repeat on Land and Space. Interrupt network once before returning. | Refresh/recovery is explicit, selected place/product preserved; no stale unrelated location or runaway retries. | Frozen spinner, old-place data, continuing hidden radar work visible in diagnostics, or lost selections. | P0 / 2 min |
| A10 Export | Export a short radar video; use another app during one export. Export again, lock the screen for 60 s, unlock and open the saved video. | Complete playable video, correct imagery/units, readable basemap and Data: WeatherPower attribution. | Aborted/missing/incomplete video, blank frames, missing credits or UI lock. Record battery/background restrictions. | P0 / 3–5 min |
| A11 Location permission | In Android Settings deny location, reopen OMNIwx and use a saved place. Grant permission again, explicitly request current location. Start GPS refresh, then search Seattle before it finishes. | Saved-place use still works; denied GPS does not invent a location; late GPS cannot replace the explicit search. | Crash, 0°,0° location, stale GPS label or Seattle overwritten. | P0 / 2 min |
| A12 Widgets | Keep an existing Sky Score widget across the update. Open Space, return Home, refresh widget; add a second widget and repeat offline. | New cache format used; source age preserved; unavailable score displays --, never fake zero/100. Existing launcher/widget behavior remains usable. | Old placeholder survives migration, widget crashes, or rewriting cache makes an old forecast look new. | P0 / 2 min |
| A13 Time zones | Select a saved site outside the phone's time zone. Compare local periods/factors. Change phone zone temporarily in Settings, reopen, then restore it. | Selected-site forecast interpretation remains location-correct; valid instants do not shift twice. | Hour/day mismatch or darkness following the device instead of observing site. Full DST/polar cases are separate. | P1 / 2 min |

### Conditional checks — fixtures, weather or hardware required

| ID / requirement | Exact actions | Expected result | Failure indicators | Priority / time |
| --- | --- | --- | --- | --- |
| F01 Controlled missing-data replay | In a separately prepared local test candidate, replay complete overcast data, then the same data with all cloud fields null; repeat with required wind/precipitation missing. Inspect Land, Space, chart, map and widget. | Complete overcast probe remains 7; missing essential inputs are unavailable everywhere. Other measured fields stay visible. | Missing data improves score or becomes a favorable ranked window. | P0 / 3 min once fixture is supplied |
| F02 Controlled numeric/unit replay | Replay score 1/100, fraction .25 explicitly converted to 25/100, real zero wind/PoP and null wind/PoP. Replay NWS 9.252 km/h observation and official text “North wind 0 to 5 mph.” | 1 remains 1; fraction conversion is explicit; zeros remain valid; nulls unavailable; observation ≈5.7 mph; official words unchanged. | 1→100, null→0, ≈20.7 mph or rewritten official wording. | P0 / 3 min once fixture is supplied |
| F03 Controlled expiry/provider failure | Replay expired astronomy grid/inspect/location plus failed provider, and stale/undated OVATION. Resume app and refresh widget. | No usable expired score/overlay; local factors show stale/unavailable; modern partial cells stay transparent. | Old numeric recommendation or fabricated probability survives failed refresh. | P0 / 2 min once fixture is supplied |
| W01 Active-weather radar | During actual echoes, compare current source/product/valid time; inspect Tops/rain rate and available local velocity. | Product-specific imagery matches the selected source/time; absence of echoes is not automatically an outage. | Wrong product identity/legend or persistent loading while source is demonstrably available. | P1 / 3 min; weather dependent |
| H01 Android Auto | In a parked vehicle or approved Desktop Head Unit, connect phone and open OMNIwx. Change place on phone, reconnect; inspect astronomy/weather, then retry offline. | No crash; correct place; unavailable astronomy remains unavailable, with no fixed 80 score or invented 9 PM window. | Placeholder score/window, wrong location, unreadable or stuck screen. | P0 / 3 min; compatible head unit required |

F01–F03 describe required controlled scenarios, not a claim that a phone replay UI has been built. Automated fixtures already cover their core contracts; a separate local test-target replay setup is needed for deterministic visual acceptance. Never inject fixture weather into production. H01 is pending hardware availability; no driving interaction is requested.

Release blockers: candidate packaging/signature/hash and embedded-version verification; coordinated Worker rollout and endpoint smoke checks; P0 phone/fixture/Auto acceptance; remote CI on the reviewed source. Deployment/rollback order is in the roadmap. Phase 2B starts only after review and these acceptance gates, with purchased-provider routing/usage verification rather than new products.

## Phase 2C validation record

December 30, 2026, local candidate on main with earlier Phase 1/2A/2B changes preserved. **146/146 application tests** (baseline138 +8) and **163/163 full Worker tests** (baseline144 +19) passed. Worker total includes its31 unit tests; do not add those a second time. App TypeScript, Worker TypeScript and app lint passed. Windows `:app:compileReleaseKotlin` completed successfully in4m23s with the documented Java socket workaround; existing deprecation warnings remain. WSL was used for Worker tooling. No tests needed production credentials.

Coverage includes: disabled/missing key, unverified hosts/variables/dates, commercial and local-development controls, header-only credential isolation, echoed-secret/redirect/error sanitization, rate backoff, timeout/cancellation, cross-request workerd stream ownership, canonical cache/coalescing, full Land/Hourly and Auto/archive contracts, UTC marine joins, missing/zero/negative/invalid inputs, wave/wind/SST unit conversion, marine coverage and cost-model shared allowances. Existing Phase 1/2A/2B regression assertions remain. Test-runtime commercial bindings are artificial fixtures, not activation.

The bounded read-only provider verifier exited before network access because no local key binding was available. Live provider capability/field/usage and physical-device acceptance remain pending; neither tests nor a successful native compile establish them. Existing signed AAB remains171,808,088 bytes with unchanged December30 09:40:19 timestamp, version1.1.373/code10391; no new signed artifact, deployment, commit or push. Local test/native logs are retained under ignored `builds/phase2c-validation/`. Worker test output is `/tmp/phase2c-worker.log` in the isolated WSL validation environment.

Coordinated Worker-before-app activation and Phase 2D checklist: [Open-Meteo commercial readiness](openmeteo-commercial-readiness.md). Do not release the app's new fixed routes before Worker capability acceptance. Do not turn marine fixtures into live UI or resume owned radar ingestion as part of this phase.


## Phase 2D.1 preparation and validation

December30,2026. Local provider collection/lifecycle optimizations retained all Phase1–2C work.150 application tests and168 Worker tests passed (36 unit tests included, not additional), app and Worker TypeScript and app lint passed. Windows `:app:compileReleaseKotlin` passed in2m20s with the documented direct Java socket flag,383 tasks (5 executed). Existing Gradle warnings remain. WSL Worker test evidence: `/tmp/phase2d1-worker.log`; local application/native evidence: ignored `builds/phase2d1-*.log`. No signed AAB, version bump, deployment, commit/push or remote CI run occurred.

A marine UTC-join regression fixture was corrected to choose the nearest hour rather than accidentally changing expectations after the half-hour. Provider row-order/null/unit tests still exercise real behavior. Review also fixed the current-batch integrity cache marker being cleared immediately after assignment. All other previously accepted Phase1–2C changes remain.

The complete Phase2D.2 recommendation, compatibility/cache/rollback order and owner credential steps are in [commercial readiness](openmeteo-commercial-readiness.md#exact-phase-2d2-rollout-recommendation). Next candidate recommendation1.1.374/10392 is not assigned yet. Native Auto/widget changes require a fresh native release and Worker fixed-route acceptance before app distribution. Production has no central Open-Meteo or WeatherPower diagnostic binding; development also lacks Open-Meteo. No credential values were retrieved from Cloudflare or written to files.

Release blockers: bounded live commercial verification with owner's hidden terminal input; currency/account billing and SQL metrics confirmation; reviewed isolated Worker configuration/route acceptance; coordinated production approval; fresh signed AAB/hash/embedded versions/green CI; exact-build phone/widget/parked Auto, attribution, maps and export acceptance. Existing user confirmations remain prior evidence. Phase2D.1 does not authorize deployment or Play publishing.


December31 follow-up: owner-confirmed USD now closes the invoice currency gate (99USD/month). Supplied provider verifier output returned18×502 and no marine contracts, so authenticated endpoint acceptance remains a release blocker. Diagnostic script now stops at first failure with allowlisted error categories and no raw secret-bearing errors. Nine focused model/verifier tests passed; no runtime/native changes require rebuilding. No rollout occurred.


December31 diagnostic follow-up (owner report 01:39:04.693Z): the updated verifier stopped after one attempt (estimated weight1.7, measured billing unknown), with local502/unavailable and no HTTP response. This is not an upstream502 response or evidence of invalid credentials. Authentication and marine acceptance remain pending. The verifier now examines bounded nested causes/AggregateError entries and reports only allowlisted codes or fixed header/abort categories, never raw exception details. Ten focused capacity/verifier tests passed, including nested errors, secret redaction and cyclic causes. A fresh owner hidden-prompt run is needed to identify the underlying failure. No runtime, deployment, infrastructure or credential changes.
