# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.323` |
| Android version code | `10341` |
| Scope | Maps preserve the existing camera while changing layers, opening Extremes or Aviation context, and using zoom controls; only Locate may recenter. Widget picker previews better represent each widget, and Android Auto radar reconnects through the production service. No billing, entitlement, or subscription change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.323-10341.aab` |
| Built | 2026-12-05 08:28 MST |
| Size | 171,715,035 bytes |
| SHA-256 | `812ED37A49696DB99D4A50F8840234E756B0C4853B0A48036916B5AAE2BB2FE0` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Maps now preserve the camera while switching layers, opening Extremes or
Aviation views, and zooming; only Locate recenters. Widget previews better
represent each widget, and Android Auto radar reconnects through production.
No billing or subscription changes.

### Store-Facing Notes (238 characters)

Maps preserve the camera while switching layers, opening Extremes or Aviation
views, and zooming; only Locate recenters. Widget previews better represent
each widget, and Android Auto radar reconnects through production.

### Internal Test Focus

1. Pan and zoom the map, then switch layers, open an Extreme or Aviation item,
   and return. The camera must remain exactly where it was; only Locate may
   recenter.
2. Refresh and resize the radar widget through supported launcher sizes. It
   must show live imagery or a recent cached snapshot, never Android's generic
   "Widget unavailable" state.
3. Confirm picker previews visibly distinguish the widget catalog, and Android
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
