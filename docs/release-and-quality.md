# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.324` |
| Android version code | `10342` |
| Scope | Explore OMNIwx replaces the screenshot tour with a searchable wxLearn handbook. Maps retain user camera control after selected Extremes and button zoom; widget sizing and picker previews improve. No billing, entitlement, subscription, or backend deployment change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.324-10342.aab` |
| Built | 2026-12-05 11:10 MST |
| Size | 171,715,061 bytes |
| SHA-256 | `6B6822C953E9102440CA853E30A2D56AB8AA2F420F4ADEEC07D1768D6506D06A` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Explore OMNIwx is now a searchable in-app handbook with direct links to app
screens and wxLearn explanations. Maps preserve your chosen camera after
selected Extremes and zoom controls. Widget sizing and picker previews improve.
No billing or subscription changes.

### Store-Facing Notes (246 characters)

Explore OMNIwx adds a searchable in-app handbook with links to relevant weather
screens and wxLearn topics. Maps retain your chosen camera after selected
Extremes and zoom controls. Widget sizing and picker previews improve.

### Internal Test Focus

1. Open Explore OMNIwx from wxLearn. Search, expand every chapter, follow a
   related topic, and use each available Open action on a small Android device.
2. Pan and zoom the map, then select an Extreme. The map may move to the
   selected item once, then the next pan or pinch must remain under user control.
3. Refresh and resize the radar widget through supported launcher sizes. It
   must show live imagery or a recent cached snapshot, never Android's generic
   "Widget unavailable" state.
4. Confirm picker previews visibly distinguish the widget catalog, and Android
   Auto radar refreshes without entering an app-refresh loop.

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
