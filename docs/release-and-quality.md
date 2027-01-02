# Release and Quality

This document is the release record and acceptance checklist for OMNIwx. The
roadmap remains the authoritative product backlog. Historical candidates are
summarized here only when they explain the current release or an outstanding
acceptance gate.

For the complete feature-preservation register, historical regression evidence,
and geographic Nautical acceptance matrix, see [Historical Feature Preservation
and Regression Audit](historical-regression-audit.md).

## Current release candidate

**Version 1.1.382 · Android code 10400 · Internal physical-device testing candidate**

This candidate consolidates Sky Score 2.0 Phases 3A–3D, Pass E interactive
astronomy charts, and the NASA DONKI endpoint migration. It preserves the
existing Nautical, radar, marine and provider contracts. It is intended for
internal physical-device testing.

The prior 1.1.381 candidate consolidated Sky Score 2.0 Phases 3A–3D and the final Space Wx
presentation corrections: terrain-aware scoring,
corrected cloud/aerosol handling, observing field conditions and local astronomy
profiles. It also preserves the existing Nautical, radar, marine and provider
contracts. Build and deployment evidence will be recorded after validation.

| Artifact | Value |
| --- | --- |
| Canonical AAB | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff AAB | `builds/omniwx-alpha-1.1.382-10400.aab` |
| Size | 171,827,618 bytes |
| SHA-256 | `DF5D48317F0664F68FFA40F0F37E63BF649FDB9D31049C2DA5CE63E964021273` (canonical and handoff match) |
| Build result | Fresh signed production build completed 2027-01-01 19:23:41 MST |
| Signature | `jarsigner -verify`: jar verified; physical install remains pending |

This is an internal release candidate, not a Play publication.

## What changed in this candidate

- Consolidated Sky Score 2.0 Phases 3A–3D while preserving the general Sky Score
  meaning and missing-data protections.
- Added dew/frost, equipment-wind, overnight-temperature and practical-window
  findings using the existing hourly forecast response.
- Added six observing interests and eight local equipment preferences with
  deterministic profile assessments and no additional profile network calls.
- Preserved Nautical, Great Lakes, radar, marine, attribution and provider
  contracts from 1.1.378.
- Added the six-section Astronomy & Space information architecture, compact
  profile controls, sanitized NASA event failures, and consistent local units.
- Corrected Space Wx aurora hero sizing and separated compact headlines from
  detailed local factors and OMNIwx geomagnetic assessments.

## Store release notes (400-character limit)

> Sky Score 2.0 adds interactive hourly astronomy charts, profile-aware observing windows, and clearer Space Wx and Solar views. NASA event retrieval now uses the current official DONKI service. Existing radar, marine, and Nautical coverage are preserved.

Character count: `231/400`.

## Validation evidence

| Check | Result |
| --- | --- |
| Full application contract suite | 209/209 passed, including Pass E |
| Phase 3A–3D focused suites | Passed |
| Worker unit suite | 36/36 passed |
| Full Worker integration suite | 171/171 passed across 18 test files |
| TypeScript | Passed with no diagnostics |
| App lint | 0 errors; existing repository warnings remain |
| Android production bundle | Fresh signed 1.1.382/10400 AAB built locally |
| Signature and artifact hashes | Passed; canonical and handoff artifacts are byte-identical |
| GitHub Actions CI | PR #14 passed; post-merge main CI run `53235493385` was queued at record update |
| Worker deployment | Deployed version `4a326375-8483-4d7b-8f85-68ccdcacfff7` at `2027-01-02T02:25:34Z`; rollback `0b803d5e-a98b-41da-b964-cb88bd71636c` |

The focused suite covers adapter field separation, timezone conversion,
missing-field handling, grid displacement, cache policy, live-screen wiring and
fixture exclusion. GitHub Actions must repeat the app lint/type/contract checks
and run the full Worker integration suite because Wrangler's workerd runtime is
not available on this Windows ARM64 host.

## Provider and deployment state

The production Worker is `https://omniwx-api-production.omniwx.workers.dev`.
The 1.1.382 source routes DONKI through the official CCMC public base
`https://ccmc.gsfc.nasa.gov/DONKI-API/get/`, which NASA documents as preserving
the existing paths, parameters and JSON schemas. The public CCMC route does not
receive `NASA_API_KEY`; that secret remains exclusively available to legacy NASA
routes such as APOD.
Open-Meteo Professional routing is active there with credentials held only in
Worker secrets. The prior known-good deployment was
`49c38e6c-1733-4f92-9a64-c17786106ac6`. The immediate pre-deployment rollback
version was `c27c2d06-5da1-4cf7-946d-13bd499878c9`. The 1.1.382 deployment is
`4a326375-8483-4d7b-8f85-68ccdcacfff7`, created at `2027-01-02T02:25:34Z`;
the immediate known-good rollback remains `0b803d5e-a98b-41da-b964-cb88bd71636c`.

Bounded post-deploy astronomy smoke requests returned `ok: true`, 96 hourly
rows and site-local time zones for Mesa (`America/Phoenix`), Payson
(`America/Phoenix`), Flagstaff (`America/Phoenix`), Seattle
(`America/Los_Angeles`), Edinburgh (`Europe/London`) and Sydney
(`Australia/Sydney`). Responses included dew point, apparent temperature and
wind direction fields. Elevation remains an application-side lookup and is
allowed to be null when the provider does not return it.

Fresh direct checks on 2027-01-01 returned HTTP 200 from CCMC for CME, FLR, SEP,
GST and IPS, with the documented DONKI JSON shapes and empty-result responses.
The legacy `api.nasa.gov/DONKI` gateway returned HTTP 403 for the same uncached
requests. The deployed Worker was verified independently from the release build.

The post-deployment cache-busted smoke pass returned 200 for health, astronomy,
Great Lakes and ocean marine forecasts, MRMS radar timeline, and Space Weather.
The Space Weather response uses the revised OMNIwx assessment wording and no
longer returns `Storm likely` or the obsolete `Elevated signal from Kp` wording.
Production DONKI requests currently receive sanitized 502 responses from the
CCMC upstream path (the direct bounded CCMC checks used for release returned
HTTP 200 for CME, FLR, SEP, GST and IPS). This provider-side production issue
remains unresolved; the Worker does not expose credentials or raw upstream
payloads.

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
Get-FileHash -Algorithm SHA256 .\builds\omniwx-alpha-1.1.383-10401.aab
```

Use WSL for Worker tests and Wrangler. Never run native Windows ARM64 Wrangler,
never put provider credentials in the app build, and never report a release from
an old AAB timestamp or hash. After source review, commit and push, wait for
both CI jobs, then perform the exact-build device checklist above.

## Prior release history

| Version | Scope | Status |
| --- | --- | --- |
| 1.1.383 / 10401 | DONKI migration and interactive astronomy chart release candidate | Current internal candidate; device acceptance pending |
| 1.1.381 / 10399 | Consolidated Astronomy & Space and Space Wx corrections | Superseded; device acceptance pending |
| 1.1.380 / 10398 | Consolidated Astronomy & Space | Superseded; device acceptance pending |
| 1.1.379 / 10397 | Sky Score 2.0 internal release candidate | Superseded by current candidate |
| 1.1.378 / 10396 | Global Nautical and Great Lakes restoration | Superseded |
| 1.1.377 / 10395 | Live Nautical model outlook and PZZ655 parser fix | Superseded by current candidate |
| 1.1.376 / 10394 | NWS marine bulletin parsing correction | Superseded by current candidate |
| 1.1.374 / 10392 | Open-Meteo routing preparation | Superseded |
| 1.1.373 / 10391 | WeatherPower protection and request coordination | Superseded |

Older radar, astronomy, integrity and provider-validation evidence remains in
the roadmap and specialist operation documents. It is not repeated here as
separate “current candidate” sections.

## 1.1.383 / 10401 internal candidate

Pass F chart-selection, responsive Space Wx, astronomy data-sharing, image lifecycle and DONKI client compatibility corrections are included. Local validation: application 209/209, Worker unit 36/36, Worker integration 171/171, TypeScript passed, lint 0 errors, and diff checks passed. The Worker User-Agent correction requires a fresh production deployment after CI; no deployment is claimed yet. Direct CCMC checks for CME, FLR, SEP, GST and IPS returned HTTP 200; pre-deployment production DONKI requests timed out while health and Space Weather remained healthy.

Production rollback remains `0b803d5e-a98b-41da-b964-cb88bd71636c`. Build, deployment evidence, CI and physical-device acceptance remain release gates.

Google Play release notes (under 400 characters): Sky Score 2.0 adds interactive hourly astronomy charts, profile-aware observing windows, and clearer Space Wx and Solar views. NASA event retrieval now uses the current official DONKI service. Existing radar, marine, and Nautical coverage are preserved.

## Final 1.1.383 evidence

- Version: 1.1.383 / 10401; merge commit `321b370`; PR #16.
- AABs: `builds/omniwx-alpha-1.1.383-10401.aab` and `android/app/build/outputs/bundle/release/app-release.aab`; both are 171,827,977 bytes and byte-identical. SHA-256: `2C8605C74D2561501BA61AA741D5B657CA7937A27A2310C3579F92599152CE38`.
- Worker: `22711529-d025-4516-8e81-aee0a6f225e5`, created `2027-01-02T02:58:17Z`. Health, astronomy, Great Lakes marine, radar and Space Weather smoke tests returned 200.
- Direct CCMC DONKI CME/FLR/SEP/GST/IPS returned 200. Production Worker categories returned sanitized 502 after deployment; this remains unresolved without exposing credentials or raw payloads.
- PR #16 app and Worker jobs passed. Final documentation CI remains to be verified.


