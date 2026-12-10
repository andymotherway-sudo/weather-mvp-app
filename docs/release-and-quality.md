# Release And Quality

## Current Candidate

| Field | Value |
| --- | --- |
| App version | `1.1.327` |
| Android version code | `10345` |
| Scope | Refreshes the Android widget catalog with Tides and representative previews, durable independent Aviation field and route pins, better radar/widget recovery, a smoother Almanac graph, and night-aware condition glyphs. No billing, entitlement, subscription, or backend deployment change. |
| Bundle | `android/app/build/outputs/bundle/release/app-release.aab` |
| Handoff copy | `builds/omniwx-alpha-1.1.327-10345.aab` |
| Built | 2026-12-10 06:00:49 MST |
| Size | 171,723,522 bytes |
| SHA-256 | `57DB4A51B2F8518996E0C1A94464155404F3112BBEFAA3449F5F9B2F559E14AF` |

This is a candidate, not an automatically published release. Play upload and
physical-device acceptance remain independent gates.

## Internal Testing Release Notes

### Tester-Facing Notes

Widgets now include Tides, more representative launcher previews, durable
Airport Board and Route Briefing pins, and more resilient refresh behavior.
Current-condition widgets use moon glyphs at night. No billing or subscription
changes.

### Store-Facing Notes (250 characters)

Improved Android widgets with tide predictions, durable aviation favorites,
more reliable refresh behavior, clearer previews, smoother climate graphs, and
night-aware weather icons.

### Internal Test Focus

1. Add Tides, Airport Board, Route Briefing, Current, and Current + Radar
   widgets from the launcher picker. Verify each preview and supported resize
   state stays valid.
2. Save a favorite airport and route in Aviation, then browse other fields and
   routes. Their widgets must retain their independent pins after reopening the
   app and after a launcher refresh.
3. At night, confirm a clear or partly cloudy Current widget shows a moon-based
   glyph rather than a sun. Confirm daytime refresh changes it back.
4. Refresh the Current + Radar widget during an outage and after recovery. It
   must retain useful cached weather or show an explicit recovery state rather
   than Android's generic unavailable placeholder.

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
