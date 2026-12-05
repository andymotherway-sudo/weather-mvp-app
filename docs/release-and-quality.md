# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.322` |
| Android version code | `10340` |
| Scope | Widgets retain their selected place across app/widget process races and recover safely after launcher resize. Space Weather scores active precipitation and overcast conditions as blockers, labels later cloud values as forecasts, and refreshes its weather enrichment promptly to prevent divergent stale sky claims. No billing, entitlement, or subscription change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.322-10340.aab` |
| Built | 2026-12-04 19:23 MST |
| Size | 171,715,468 bytes |
| SHA-256 | `2D808874F9D88FB7759552BA37E2A38BAD16179892C3C4C21B7C7C5FD4C9D3DE` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Widgets now recover more reliably after refresh and resize. Space Weather
correctly treats overcast skies and precipitation as observing blockers and
labels later cloud values as forecasts. No billing or subscription changes.

### Store-Facing Notes (226 characters)

Widgets recover more reliably after refresh and resize. Space Weather now
handles overcast skies and precipitation correctly and clearly labels later
cloud values as forecasts. No billing or subscription changes.

### Internal Test Focus

1. Refresh and resize the radar widget through supported launcher sizes. It
   must display direct live imagery or its recent cached snapshot, never
   Android's generic "Widget unavailable" state.
2. In Space Weather, compare the same hour against Hourly. During overcast or
   precipitation, the current observing slot must be poor and the dashboard
   must state that later cloud values are forecasts.
3. Confirm the Space Weather widget opens the Space tab rather than Expo
   Router's unmatched-route page.
4. Check the large Almanac widget in late-year dates. Its Today marker and
   label must remain fully within the chart bounds.

### Scope Notes

- MRMS and Level III scheduled writes require explicit repository flags and a
  future epoch expiry; after expiry the workflows are invoked but publish
  nothing. See `docs/radar-operations.md`.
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
