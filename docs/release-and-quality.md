# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.329` |
| Android version code | `10347` |
| Scope | Restores the Current widget's real hourly temperature line by persisting verified hourly data through the app-to-widget bridge and makes its default footprint graph-capable. Adds an honest NOAA six-minute tide-prediction curve with high/low-event fallback. Includes the prior widget lifecycle fixes. No billing, entitlement, subscription, or backend deployment change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.329-10347.aab` |
| Built | 2026-12-10 6:41:30 PM MST |
| Size | 171,729,407 bytes |
| SHA-256 | `61A547EE7EFB10FCBD52F10EFB50DCC3DA20455DBDD271AD3CBC6BED41E80335` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

The Current widget now preserves its verified hourly temperature line and
starts at a graph-capable size. Tides now renders NOAA's six-minute prediction
curve when available and falls back to labeled high/low events when it is not.
No billing or subscription changes.

### Store-Facing Notes (250 characters)

Improved Android widgets: Current now shows its hourly temperature line, and
Tides now uses NOAA six-minute prediction curves with an honest event fallback.

### Internal Test Focus

1. Add the Current widget at its default 4x2 size. Confirm the chart renders
   six labeled hourly points after a successful refresh; shrink only if the
   launcher supports it and confirm the compact state remains readable.
2. Add Tides at the default 4x3 size after selecting a tide station in
   Nautical. Confirm the curve follows NOAA predictions and the next high/low
   labels agree with the listed station forecast.
3. Disable network access after a successful tide render, refresh, and confirm
   the widget either retains its cached curve or plainly falls back to high/low
   events. It must never draw a synthetic curve.
4. Add Current + Radar and resize it. Confirm a fresh radar snapshot loads
   through the OMNIwx worker and the launcher does not show "Couldn't add widget."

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
