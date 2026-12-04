# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.317` |
| Android version code | `10335` |
| Scope | App-only UX refinement: condition-source consistency, shared headers, progressive forecasts, Maps interaction modes, and specialty source-context improvements. No backend, radar-worker, billing, entitlement, or subscription change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.317-10335.aab` |
| Built | `2026-12-04 00:47:45 UTC` via forced signed `bundleRelease --rerun-tasks` with the production environment and the release-only Windows loopback workaround. |
| Size | `171,713,413` bytes (`163.76 MiB`) |
| SHA-256 | `A0A2CE53AA282CFCF8F2B8AFA8008EB24FE261E74A9A6F42683426F4D2F31AC1` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

This build makes current conditions and forecast periods clearer, standardizes
the compact header mark, and improves Maps and specialty-product context.
Marine, aviation, astronomy, almanac, and extremes now better identify source,
freshness, and data limits.

### Store-Facing Notes (215 characters)

Clearer daily and hourly condition labels distinguish current conditions from
forecast periods. Improved map sheets, shared headers, radar controls, and
specialty weather source and freshness context.

### Internal Test Focus

1. Verify Land shows one consistent current condition across its icon, headline,
   and summary; verify Hourly labels the lead card as a forecast period.
2. Verify the compact square OMNI mark is vertically centered in Land, Hourly,
   Almanac, Space, Nautical, Aviation, and Extremes headers.
3. In Marine, select a remote buoy and confirm area, tide station, buoy/model
   fallback, observation age, official forecast, and risk limitation are clear.
4. In Aviation, compare decoded versus raw METAR/TAF, verify UTC labels, and
   confirm the situational-awareness disclaimer remains visible.
5. In astronomy, inspect several forecast hours and a non-saved map point;
   confirm the 0-100 legend, Bortle context, and proxy limitation are readable.
6. In Almanac and Extremes, verify station/gridded provenance and observation
   timestamps remain readable at normal and large system font settings.

### Scope Notes

- This candidate contains no backend, radar-worker, billing, entitlement, or
  subscription change.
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
5. Run TypeScript, lint, and Android release compilation. Build the signed AAB
   through the production build command. It must force a fresh package, verify
   the canonical AAB timestamp, and copy the exact binary to the versioned
   `builds/` handoff path.
6. Capture the AAB path, timestamp, size, SHA-256, version, version code, and
   the exact tests performed.
7. Upload only after the evidence is reviewed. Install on a real device and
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
- Keep release notes short, factual, and user-facing; keep operational evidence
  in this document.
