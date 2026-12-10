# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.328` |
| Android version code | `10346` |
| Scope | Makes the Current + Radar widget use the managed radar path with durable last-valid snapshots and no decorative rings. Makes the large Almanac widget use daily-interpolated normals and real cached prior-year traces when available. Includes the product-readiness baseline reconciliation. No billing, entitlement, subscription, or backend deployment change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.328-10346.aab` |
| Built | 2026-12-10 07:43:52 MST |
| Size | 171724942 bytes |
| SHA-256 | `D822ADD696B6683EAD8F5D131EC49241A93A0AE1AD62784DF0E1A5EF46081450` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Current + Radar now prefers the managed radar snapshot path, retains the last
valid image after launcher cache eviction, and has no decorative radar rings.
The large Almanac widget follows the app's daily normal curve and shows
prior-year traces only when real cached data is available. No billing or
subscription changes.

### Store-Facing Notes (250 characters)

Improved Current + Radar recovery and Almanac charts. Radar widgets now retain
the last valid snapshot, and climate charts use daily normal curves with real
prior-year data when available.

### Internal Test Focus

1. Add Current + Radar at 4x2 and 4x4. Confirm a fresh radar snapshot loads
   through the OMNIwx worker and contains no decorative rings.
2. Turn off network access after a successful radar render, then resize,
   reboot, and refresh the launcher. Confirm the last valid snapshot remains
   visible with honest stale/recovery copy instead of Android's unavailable
   placeholder.
3. Add the 4x4 Almanac widget after opening Almanac once. Confirm the normal
   range follows the app chart and that red/blue traces appear only when
   cached prior-year data is available.
4. Verify the December Today indicator remains fully visible and every widget
   can be added and resized on the target launcher.

### Scope Notes

- MRMS and Level III scheduled writes require explicit repository flags and a
  future epoch expiry; after expiry the workflows are invoked but publish
  nothing. See `docs/radar-operations.md`.
- NOAA CDO daily-record access depends on the production Worker secret
  `NOAA_NCEI_TOKEN`. NOAA does not publish a fixed token-expiration interval,
  so maintain availability with a daily authenticated production probe of a
  small NCEI endpoint and alert on `401`, `403`, or an upstream invalid-token
  response. Verify that the secret is configured monthly, retain access to the
  token-owner mailbox, and perform a quarterly manual records check. On a
  failure, request or resend the NOAA token, update the production Worker
  secret, and rerun the production probe before declaring recovery.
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
5. For releases that affect Almanac, NOAA proxying, or Worker secrets, verify
   the authenticated production NCEI probe before release. A `401`, `403`, or
   invalid-token response blocks release until the Worker secret is renewed and
   the probe succeeds.
6. Run TypeScript, lint, and Android release compilation. Build the signed AAB
   through the production build command. It must force a fresh package, verify
   the canonical AAB timestamp, and copy the exact binary to the versioned
   `builds/` handoff path.
7. Capture the AAB path, timestamp, size, SHA-256, version, version code, and
   the exact tests performed.
8. Upload only after the evidence is reviewed. Install on a real device and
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
- Do not rely on calendar-only token rotation. Provider credentials need a
  production health probe, alerting, a recovery runbook, and an accountable
  token-owner mailbox.
- Keep release notes short, factual, and user-facing; keep operational evidence
  in this document.
