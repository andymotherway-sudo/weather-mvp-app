# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.326` |
| Android version code | `10344` |
| Scope | Removes the unused Data Sync foreground-service permission. User-initiated weather-animation MP4 export retains the Media Processing foreground service and its visible progress notification. Adds NOAA credential health and recovery requirements to the release plan. No billing, entitlement, subscription, or backend deployment change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.326-10344.aab` |
| Built | `2026-12-09 20:56:25 MST` |
| Size | `171,718,797 bytes` |
| SHA-256 | `49E9ECD3EABB2C13F08E54573E4B2A0AF0E6E59B24797E16769DD7580C3D9000` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Android foreground-service declarations now match the user-initiated weather
animation export. NOAA daily-record credential monitoring and recovery are part
of the release plan. No billing or subscription changes.

### Store-Facing Notes (146 characters)

Improved Android compatibility for user-initiated weather animation exports and
strengthened operational checks protecting Almanac climate records.

### Internal Test Focus

1. Verify the release manifest declares `FOREGROUND_SERVICE_MEDIA_PROCESSING`
   but not `FOREGROUND_SERVICE_DATA_SYNC`.
2. Start a user-requested weather animation export, background the app, and
   confirm the visible progress notification remains until it succeeds, fails,
   or is cancelled.
3. Confirm normal widget refresh and Android Auto behavior without a Data Sync
   foreground service.
4. Verify the authenticated production NCEI probe succeeds, then retry Almanac
   daily records on a device.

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
