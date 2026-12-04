# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.320` |
| Android version code | `10338` |
| Scope | Radar-widget rendering now uses a single live centered tile to avoid launcher refresh timeouts, with compact weather copy sized for narrow panes. Aviation opens on the next source-valid advisory window and honors full validity ranges. No backend, billing, entitlement, or subscription change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.320-10338.aab` |
| Built | `2026-12-04 12:39:21 -07:00` via `npm run build:android:prod` |
| Size | `171,713,733` bytes |
| SHA-256 | `216B8A6BD47B11B0F327961D424C7292499365FFE3963B9AFA9F001737674271` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Radar widgets load live imagery more reliably and keep weather details readable
at narrow sizes. Aviation maps now open on the next valid advisory window and
keep hazards visible for their stated validity range. No billing or subscription
changes.

### Store-Facing Notes (245 characters)

Radar widgets load more reliably and keep weather text readable at narrow sizes.
Aviation maps now open on the next valid advisory window and honor each
advisory's validity range. No billing or subscription changes.

### Internal Test Focus

1. Resize the radar widget through supported launcher sizes. It must retain a
   fresh or cached layout, never show Android's generic "Widget unavailable",
   and recover live imagery after a manual refresh.
2. Confirm wide, compact, and radar widget weather details stay readable at
   normal and large launcher font scales, without truncated summary copy.
3. Confirm widget radar imagery has no range rings or distance labels and the
   location marker remains visible.
4. Open Aviation map mode before an upcoming advisory window. Confirm the map
   moves to the next source-valid time after data loads rather than appearing
   empty at the current time.
5. Select times inside an advisory's displayed validity window and confirm its
   hazard remains visible; PIREPs remain observed reports rather than forecasts.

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
