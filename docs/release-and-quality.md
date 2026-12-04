# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.321` |
| Android version code | `10339` |
| Scope | Radar widgets prefer direct live imagery with a proxy fallback and retain a longer last-good snapshot. Airport briefings resolve bundled station data first, render the METAR before the optional TAF, Space Weather links to the real route, and late-year Almanac labels stay in bounds. No backend, billing, entitlement, or subscription change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.321-10339.aab` |
| Built | `2026-12-04 15:51:57 -07:00` via `npm run build:android:prod` |
| Size | `171,714,178` bytes |
| SHA-256 | `040ED4A43E7DA9588DBD7694F02988E94F25EEE74CD58416490857A575EF5B02` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Radar widgets recover from source interruptions more reliably. Airport
briefings show station conditions sooner, Space Weather opens correctly, and
Almanac chart labels stay visible. No billing or subscription changes.

### Store-Facing Notes (226 characters)

Radar widgets recover from source interruptions more reliably. Airport
briefings show station conditions sooner, Space Weather opens correctly, and
Almanac chart labels stay visible. No billing or subscription changes.

### Internal Test Focus

1. Refresh and resize the radar widget through supported launcher sizes. It
   must display direct live imagery or its recent cached snapshot, never
   Android's generic "Widget unavailable" state.
2. Open the Aviation screen with a saved place and a known airport code. The
   METAR should render promptly; a delayed or unavailable TAF must not block it.
3. Tap the Space Weather widget and confirm it opens the Space tab rather than
   Expo Router's unmatched-route page.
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
