# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.319` |
| Android version code | `10337` |
| Scope | Native radar-widget resilience, a focused Local Storm Reports reader, and a strictly time-bounded MRMS and Level III publishing trial. The trial schedules MRMS every 15 minutes and three-site Level III every 30 minutes, but automatically blocks writes at its configured expiry. No billing, entitlement, or subscription change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.319-10337.aab` |
| Built | `2026-12-04 07:34:53 -07:00` via `npm run build:android:prod` |
| Size | `171,714,386` bytes |
| SHA-256 | `B4C3FA860E8BE522C570BBAC51C3912A07A544E02CDB3D00B0EE561C0FE613FB` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

This build keeps the radar widget usable while resizing, prevents crowded
temperature wrapping, and removes range rings from widget imagery. Local Storm
Reports now open in a focused reader with full official remarks. Radar snapshots
reuse a recent cached image and have an independent live fallback. It also starts
a bounded 24-hour radar data trial with automatic write cut-off.

### Store-Facing Notes (245 characters)

Radar widgets now survive resize, keep clearer temperature text, and avoid range
rings. Local Storm Reports open in a focused reader with official remarks. A
bounded radar-data trial improves freshness checks. No billing or subscription changes.

### Internal Test Focus

1. Resize the radar widget through supported launcher sizes. It must retain a
   fresh or cached layout, never show Android's generic "Widget unavailable",
   and recover live imagery after a manual refresh.
2. Confirm wide, compact, and radar widget temperatures remain on one line at
   normal and large launcher font scales.
3. Confirm widget radar imagery does not show range rings or distance labels;
   the location marker remains visible.
4. Confirm unavailable imagery uses the compact retry copy without clipping.
5. Inspect MRMS and IWA/MPX/DLH Level III timelines during the trial. Verify
   fresh timestamps, bounded products, and a clear stale/unavailable state if
   a publishing cycle fails.
6. Open Local Storm Reports from the wxLab landing card. Confirm the landing
   card stays concise, each tap opens the focused reader, the report switcher is
   usable, and full official remarks remain scrollable.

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
