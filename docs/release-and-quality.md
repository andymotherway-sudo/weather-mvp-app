# Release and Quality

This document is the release record and acceptance checklist for OMNIwx. The
roadmap remains the authoritative product backlog. Historical candidates are
summarized here only when they explain the current release or an outstanding
acceptance gate.

For the complete feature-preservation register, historical regression evidence,
and geographic Nautical acceptance matrix, see [Historical Feature Preservation
and Regression Audit](historical-regression-audit.md).

## Current release candidate

**Version 1.1.378 · Android code 10396 · Nautical restoration release**

Built December 31, 2026 with the documented Windows production bundle workflow.
This release restores global Nautical areas and Great Lakes map coverage while
preserving the live Open-Meteo Professional marine outlook, independent buoy
observations and NWS bulletins.

| Artifact | Value |
| --- | --- |
| Canonical AAB | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff AAB | `builds/omniwx-alpha-1.1.378-10396.aab` |
| Size | 171,816,733 bytes |
| SHA-256 | `8A6C0DD5F8DE1CDF78BF999031F38239C5169F94093C3ADE113C67D4A26043F1` |
| Build result | `BUILD SUCCESSFUL` |
| Signature | Release signing task completed; physical install remains pending |

The canonical and handoff AABs have the same size and hash. This is a release
candidate, not a Play publication.

## What changed in this candidate

- Nautical now calls the production Worker marine route for the selected zone,
  active place, or selected marine-area center.
- Model guidance reports the actual returned hourly horizon, separate wave and
  swell components, wind, source attribution, and partial/unavailable states.
- A ten-minute coordinate-keyed app cache prevents chart or hour navigation
  from refetching the same forecast. Cancelled requests cannot replace a later
  location selection.
- NOAA buoy observations, official NWS wording, and Open-Meteo model guidance
  remain separate sources.
- NWS marine bulletins remain usable when optional per-period timestamps are
  absent; issue time and official wording are preserved.
- Global marine areas, including all five Great Lakes and international
  Australia, UK, Mediterranean, Indian Ocean and Tasman selections, are
  restored. Curated polygons remain a map fallback when official zones omit
  them; they are not represented as government forecast zones.

## Store release notes (400-character limit)

> Restored global Nautical coverage, including all five Great Lakes and international marine areas. Live forecasts follow the selected point with wind, waves, swell and sea temperature. NOAA buoy observations and official bulletins remain separate.

Character count: `246/400`.

## Validation evidence

| Check | Result |
| --- | --- |
| Full application contract suite | 156/156 passed |
| Focused marine regression suite | 7/7 passed |
| Full Worker suite (WSL) | 170/170 passed |
| TypeScript | Passed with no diagnostics |
| App lint | 0 errors; existing repository warnings remain |
| Android production bundle | `BUILD SUCCESSFUL`; signed AAB freshly written |
| Signature and artifact hashes | `jarsigner -verify` exit 0; canonical/handoff hashes identical |
| GitHub Actions CI | Pending after push |
| Worker deployment | No Worker change or deployment in this candidate |

The focused suite covers adapter field separation, timezone conversion,
missing-field handling, grid displacement, cache policy, live-screen wiring and
fixture exclusion. The CI app job passed lint, type checking and application
contracts. The Worker job passed type checking, unit tests and integration tests.

## Provider and deployment state

The production Worker is `https://omniwx-api-production.omniwx.workers.dev`.
Open-Meteo Professional routing is active there with credentials held only in
Worker secrets. The approved production deployment is
`49c38e6c-1733-4f92-9a64-c17786106ac6`; bounded Hourly and marine smoke checks
returned HTTP 200. This app release does not alter Worker configuration.

WeatherPower radar delivery and attribution remain unchanged. Self-hosted MRMS
and Level III ingestion remain paused. No new provider, product, billing or
Google Play publication was started in this release.

## Physical-device acceptance checklist

Install this exact AAB and record the phone model, Android version, installed
version/code, network, time zone and test time. Do not treat screenshots from an
older build as acceptance of this candidate.

1. Open Nautical for all five Great Lakes, English Channel, North Sea,
   Scottish coast, Mediterranean, Australian east/west coasts, Tasman Sea,
   Indian Ocean, New Zealand, Puget Sound and Southern California, plus an
   inland Arizona location.
2. Confirm the selected coordinates are shown in the model outlook and that a
   distant buoy is labeled as an observation with its station, age and distance.
3. Confirm a missing buoy or missing NWS bulletin does not hide the model
   outlook, and missing model fields do not hide valid buoy or NWS data.
4. Switch locations rapidly and verify a late response cannot overwrite the
   newest selection.
5. Change forecast hours and chart variables; verify the existing forecast is
   reused rather than repeatedly refetched.
6. Confirm official NWS wording, zone identity and issue time remain intact for
   PZZ655 and at least one other marine office.
7. Check units, local valid times, wave/swell separation, wind direction and
   the displayed forecast horizon.
8. Return from background and repeat one location switch. Confirm loading,
   unavailable and recovery states are explicit.

Separate existing acceptance remains required for radar playback, MapLibre
pinch/pan/zoom, WeatherPower attribution in exports, widgets and Android Auto.

## Release procedure

Run from the Windows checkout:

```powershell
Set-Location C:\Users\andym_au640pp\weather-app
npm run build:android:prod
Get-FileHash -Algorithm SHA256 .\android\app\build\outputs\bundle\release\app-release.aab
Get-FileHash -Algorithm SHA256 .\builds\omniwx-alpha-1.1.378-10396.aab
```

Use WSL for Worker tests and Wrangler. Never run native Windows ARM64 Wrangler,
never put provider credentials in the app build, and never report a release from
an old AAB timestamp or hash. After source review, commit and push, wait for
both CI jobs, then perform the exact-build device checklist above.

## Prior release history

| Version | Scope | Status |
| --- | --- | --- |
| 1.1.378 / 10396 | Global Nautical and Great Lakes restoration | Current candidate; device acceptance pending |
| 1.1.377 / 10395 | Live Nautical model outlook and PZZ655 parser fix | Superseded by current candidate |
| 1.1.376 / 10394 | NWS marine bulletin parsing correction | Superseded by current candidate |
| 1.1.374 / 10392 | Open-Meteo routing preparation | Superseded |
| 1.1.373 / 10391 | WeatherPower protection and request coordination | Superseded |

Older radar, astronomy, integrity and provider-validation evidence remains in
the roadmap and specialist operation documents. It is not repeated here as
separate “current candidate” sections.
