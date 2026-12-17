# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.343` |
| Android version code | `10361` |
| Scope | Refines Wx Lab's local-NWS briefing into an advanced Forecaster's Desk: complete AFD text expanded by default, section-based weather developments, source-bound conceptual synoptic signals, and contextual wxLearn links. No Worker, billing, entitlement, subscription, or production backend deployment change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.343-10361.aab` |
| Built | `2026-12-16 20:39:32 -07:00` |
| Size | `171,743,072 bytes` |
| SHA-256 | `EDD8CCCB376F522F1FCE5A3BF8D25B273AF8FA091216203DC5EE9580E7B3AC06` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Wx Lab's local NWS briefing is now an advanced Forecaster's Desk: read the full
Area Forecast Discussion by default, inspect source-bound conceptual pattern
signals, and follow development phases without losing scientific context.
Forecast Verification and official regional storm reports remain available.
The historical model-intelligence phase is deferred. No billing or subscription
changes.

### Store-Facing Notes (250 characters)

Wx Lab's Forecaster's Desk keeps complete local NWS discussions visible,
organizes forecast phases, and adds source-bound conceptual pattern context.

### Internal Test Focus

1. Open Land in wxLab. Confirm Forecaster's Desk presents the WFO and issuance
   metadata, full Area Forecast Discussion expanded by default, and complete
   HWO text on demand. Check short-term, long-term, aviation, marine, or other
   office sections remain readable in their original context.
2. Confirm each conceptual pattern signal quotes current AFD/HWO evidence and
   opens the related wxLearn topic. It must state that it is not a live surface
   analysis or upper-air chart, and it must not show unmentioned signals.
3. Confirm Forecast vs Reality identifies the station, freshness, and model
   hour. It must pause rather than compare stale or time-incompatible data.
4. Switch Official Storm Reports between 24 and 72 hours. Confirm event counts,
   no-report and unavailable states, and source text are accurate.
5. Tap a storm marker and verify the selected official record opens. Drag or
   pinch over the embedded map: the Land page must continue scrolling and the
   map must not move. Records without coordinates remain readable but unplotted.
6. Before accepting time-aligned comparison data as live, deploy the approved
   Worker change separately and verify the production endpoint returns its new
   alignment fields.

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
   through the production build command. It must force a fresh package, verify
   the canonical AAB timestamp, and copy the exact binary to the versioned
   `builds/` handoff path.
7. Capture the AAB path, timestamp, size, SHA-256, version, version code, and
   the exact tests performed.
8. Upload only after the evidence is reviewed. Install on a real device and
   complete the relevant acceptance checks before promoting a track.

## Device Acceptance

- Launch, navigation, and recovery from background on a Samsung-class device.
- Map imagery and border alignment at expected zooms.
- Animation and MP4 export with app foregrounded, backgrounded, and screen
  locked; verify a valid saved file or actionable failure reason.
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
