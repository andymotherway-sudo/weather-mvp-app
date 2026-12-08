# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.325` |
| Android version code | `10343` |
| Scope | Maps no longer recenter or force zoom after navigation or selection. The optional first-launch Explore OMNIwx prompt is available. Storm reports are honest about sparse source records, and widget add/resize lifecycle handling is more resilient. No billing, entitlement, subscription, or backend deployment change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.325-10343.aab` |
| Built | `2026-12-07 18:13:58 MST` |
| Size | `171,718,794 bytes` |
| SHA-256 | `213CD12ADE07D3F0EE0365819A017F035D626826A364DBFA6BD5CBC9A8D4D4B6` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Maps no longer recenter or force zoom after navigation or selection. Storm
reports now distinguish sparse source records, and widgets add or resize more
reliably. New users can optionally open the Explore OMNIwx guide on first
launch. No billing or subscription changes.

### Store-Facing Notes (233 characters)

Maps no longer recenter or force zoom after navigation or selection. Storm
reports clearly distinguish sparse source records, widgets add and resize more
reliably, and new users can optionally open the Explore OMNIwx guide at launch.

### Internal Test Focus

1. On first launch, verify the optional Explore OMNIwx prompt opens the handbook
   and that declining it does not block normal app use.
2. Pan and zoom Maps, then open an Extreme, buoy, cluster, and Astro context.
   None may recenter or change zoom; only Locate and explicit zoom controls may.
3. Inspect storm reports that contain both full and sparse NWS records. Sparse
   records must say when no location, magnitude, or narrative was published.
4. Add and resize Space Weather and other widgets while OMNIwx is foregrounded.
   The launcher must receive a valid placeholder rather than "Couldn't add widget".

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
