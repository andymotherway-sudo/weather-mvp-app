# Full Release Path

This is the standard OMNIwx release path, reviewed October 9, 2026.

It exists to prevent one easy mistake:

- uploading an internal-testing AAB that still points at a dev backend

Because OMNIwx can only be fully validated through Google Play internal testing, the internal-testing release should be treated as the real staging gate. That means backend and app environment choices must be deliberate.

Before starting a release, compare the intended change against [current-status.md](current-status.md) so stale planning notes do not drive a production build.

## Release States And Build Lessons

Report these states separately: code checked, AAB built, artifact verified, uploaded to Play, installed/tested, and approved for wider release. Never call the full release complete while upload or device acceptance is outstanding.

The October 9 build failed in Java's selector socket setup before app compilation. Changing Java versions and IPv4 flags did not fix it; the process-scoped Windows TCP fallback in the build script did. Before recommending a reinstall or WSL migration, reproduce the failure with `gradlew help`, identify whether it occurs before compilation, and test the documented workaround. WSL has been used for backend tooling; it is not a verified Android build environment for this repository.

After a successful bundle build, verify the actual AAB's embedded `base/assets/app.config`, native version metadata, and upload signing certificate against the previous release. Record the artifact timestamp/hash. An older AAB at the expected filename does not prove the current build succeeded.

If the bundle timestamp changes but its embedded config still contains the prior
version, version code, build label, or API environment, reject the artifact.
This indicates Expo config generation was incorrectly reused by Gradle. Only in
that verified case, rerun the production bundle once with `--rerun-tasks`, then
repeat the embedded-config verification. Do not use `--rerun-tasks` as routine
release hygiene.

Freeze application/native source files while a release build is running. Capture
the build process exit status and final log; a resident Gradle daemon alone is not
evidence that a build is active or stalled. Do not routinely use `--rerun-tasks`
or clean all native outputs: both discard incremental work. The bundle script
rejects an unchanged artifact timestamp, but timestamp checks do not replace
embedded-version, environment, and signing verification. If an identical build is
up to date, verify the existing artifact explicitly rather than starting repeated
full rebuilds. Release evidence/docs can be finalized after verification without
rebuilding an unchanged app.

Radar checks must report frame ages, product coverage, and delivery mode alongside pass/fail. The existing six-hour Level III beta tolerance is not a real-time service target. Packed cutover checks must assert `worker-r2-pack` and fetch real tiles. Confirm the state of every publisher independently; a historical paused-state note is not operational evidence.

## Environment Roles

- `dev`
  - Used for active worker/infrastructure development.
  - Safe place for experimental D1/R2/cron changes.
  - Can back local verification and throwaway internal builds only.
- `production`
  - Used for tester-facing and release-candidate app builds.
  - Must be explicitly deployed.
  - Must be the backend target for any AAB uploaded to internal testing unless there is an intentionally separate staging backend later.

## Current Rule

OMNIwx now resolves its backend target at build time.

That resolution comes from:

- `OMNIWX_API_ENV`
- EAS build profile environment variables
- [app.config.js](../app.config.js)

If the AAB is going to testers, the resolved environment must be `production`, not `development`.

## Hard Rules

- Never deploy to production implicitly.
- Always use explicit production worker commands.
- Never upload a tester build that points at dev.
- Always verify worker bindings in deploy output before moving on.
- Always verify both backend control-plane and data-plane behavior after production deploy.
- Always build the AAB only after the matching production backend is live.

## Full Release Path

### 1. Finish The Change In Dev

Do all worker, app, D1, and R2 work in dev first.

Examples:

- deploy worker changes to top-level/dev
- validate new routes
- verify D1 and R2 posture
- run app and backend checks locally

Typical checks:

```powershell
npx tsc --noEmit
```

```powershell
cd omniwx-api
npm test -- --run
```

### 2. Verify The Dev Behavior Thoroughly

Before promoting anything, verify the actual behavior you changed.

Examples:

- `/v1/radar/backend/status` returns healthy values without doing default D1 reads
- live tile or API probes show the expected source/header behavior
- app flows most likely to regress still behave normally

For radar/infrastructure work, verify both:

- control plane
  - status route, manifest/timeline posture, bindings, retention, D1 read/write guardrails
- data plane
  - real tile fetches, real timeline responses, real headers

### 3. Prepare The Release Metadata

Update the release surfaces together:

- [package.json](../package.json)
- [app.json](../app.json)
- [android/app/build.gradle](../android/app/build.gradle)
- [docs/google-play-closed-testing-release-notes.md](google-play-closed-testing-release-notes.md)

Keep these aligned:

- app version
- Android version code
- build label
- release notes summary

Docs are part of the release surface. If behavior, infrastructure posture, testing instructions, or user-facing capability changed, update the relevant docs in the same release slice before building the AAB.

At minimum for radar/infrastructure releases, check:

- [docs/google-play-closed-testing-release-notes.md](google-play-closed-testing-release-notes.md)
- [docs/radar-phase-done-checklist.md](radar-phase-done-checklist.md)
- [docs/mrms-owned-radar-plan.md](mrms-owned-radar-plan.md)
- [docs/cloudflare-radar-storage-rollout.md](cloudflare-radar-storage-rollout.md)

If none of those docs need a change, say that explicitly in the release notes or commit message so the omission is intentional.

### 4. Run OMNIwx Sentry Release Review

Before building the AAB, invoke the repo skill:

```text
Use $omniwx-sentry to review the current diff for release safety.
```

Required scope:

- current diff
- release metadata
- backend target
- radar/source changes
- Android/native/package changes
- docs/release notes

Do not proceed to AAB upload with unresolved high-severity findings. If a finding is intentionally accepted for an internal-testing build, document that decision before building.

For backend, Android/native, auth, payment, radar, environment-config, or release-metadata changes, run the review after metadata/docs are updated so the skill can check the whole release slice.

### 5. Promote The Worker To Production

For an app-only change with no Worker/config/migration changes, a new Worker deploy is not required. Record that decision and run the production probes in step 6. Deploy explicitly when the release changes the backend.

Do not assume the last deploy was prod.

Preferred path: use the manual GitHub Action so production deploys do not depend on local WSL.

1. Open GitHub Actions.
2. Select `Deploy Cloudflare Worker`.
3. Run workflow with:

- `target_env=production`
- `smoke_base_url=https://omniwx-api-production.omniwx.workers.dev`
- `message=<short release note>`

The workflow type-checks the Worker, deploys with `--env production --keep-vars`, and smoke-tests `/v1/health` plus `/v1/radar/backend/status`.

Required GitHub repository secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Optional MRMS direct-tile cutover:

- After the public R2 tile domain is attached, run GitHub Actions -> `Configure Worker Variables`.
- Use `target_env=production`.
- Set `mrms_public_tile_base_url` to the HTTPS R2 tile origin, for example `https://radar-assets.omniwx.com`.
- The workflow writes `MRMS_PUBLIC_TILE_BASE_URL` as a normal Worker environment variable, verifies `/v1/radar/backend/status` reports `publicTileDeliveryEnabled=true`, confirms the MRMS timeline emits `public-r2` templates, and smoke-tests a direct public PNG tile.

Fallback path: if GitHub Actions is unavailable and WSL is healthy, use an explicit production deploy command from `omniwx-api/`:

```powershell
wsl bash -lc 'cd "$PWD/omniwx-api" && node ./node_modules/wrangler/bin/wrangler.js deploy --env production --keep-vars --message "your release message"'
```

Then confirm the deploy output shows the production bindings you expect, for example:

- `env.DB (omniwx-prod)`
- `env.RADAR_ASSETS (omniwx-radar-assets-prod)`

### 6. Verify Production Before Building The AAB

This is the most important release gate.

Verify the production worker directly before building the app artifact.

Examples:

- production status route is healthy
- production tile or API probes return expected behavior
- the production backend is serving the data path needed by the release

For radar releases or map changes, run GitHub Actions -> `Radar health report` against `production` with `fail_on_required_stale=true`. This reads live Worker timelines only; it does not publish tiles, delete R2 objects, or dispatch recovery jobs.

For packed-radar cutovers, also set `expected_delivery=worker-r2-pack`. Do not treat owned radar as fully cut over while required MRMS or Level III timelines still report `worker-r2`.

If the backend is wrong, stop here and fix it before building.

### 7. Confirm The App Resolves To Production

Before building the AAB, verify the resolved Expo config points at the intended production API.

Check:

```powershell
$env:OMNIWX_API_ENV='production'
$env:EXPO_PUBLIC_API_BASE='https://omniwx-api-production.omniwx.workers.dev'
$env:EXPO_PUBLIC_OMNIWX_API_BASE='https://omniwx-api-production.omniwx.workers.dev'
$env:EXPO_PUBLIC_MRMS_RADAR_PREVIEW='1'
npx expo config --json
```

Confirm:

- `extra.apiEnvironment` is `production`
- `extra.apiBaseUrl` is `https://omniwx-api-production.omniwx.workers.dev`

If the resolved config is wrong, do not build the release AAB yet.

Also confirm the native Android Gradle metadata matches the release. Google Play reads
the native bundle metadata, not just `app.json`.

```powershell
Select-String -Path android/app/build.gradle -Pattern 'versionCode|versionName'
```

Confirm:

- `versionCode` matches `expo.android.versionCode` in `app.json`
- `versionName` matches `expo.version` in `app.json`

### 8. Build The Release AAB

Run the production-targeted release build:

```powershell
npm run build:android:prod
```

On Windows, the build script sets `jdk.net.unixdomain.tmpdir=NUL` for its Java child processes unless an explicit override is already present. This makes Java use its local TCP fallback for selector pipes and avoids the `Unable to establish loopback connection` error observed when Gradle runs from a Windows desktop app host. It does not change system Java settings or the app's networking. For a direct Gradle diagnostic in PowerShell, set `$env:JAVA_TOOL_OPTIONS='-Djdk.net.unixdomain.tmpdir=NUL'` in that shell first.

Artifact:

- [android/app/build/outputs/bundle/release/app-release.aab](../android/app/build/outputs/bundle/release/app-release.aab)

### 9. Upload To Internal Testing

Internal testing is the real end-to-end staging gate for OMNIwx.

That means this upload should represent:

- the production backend you intend to test
- the exact app build wired to that backend
- the release notes and tester asks for this slice

### 10. Validate Through Internal Testing

Use internal testing to validate what cannot be proven locally.

Examples:

- app behavior on real devices
- Play-distributed release behavior
- end-to-end map/radar behavior after install/update
- regression checks for high-sensitivity features like Astro and Maps

### 11. Only Then Consider Wider Release

If internal testing passes, the same backend/app pairing becomes the candidate for wider rollout.

## Release Checklist

- Dev work validated locally
- Worker tests passed
- TypeScript passed
- Versions/docs bumped
- Release notes and affected docs updated or explicitly marked unchanged
- `$omniwx-sentry` release-safety review completed
- High-severity findings resolved or explicitly accepted
- Worker explicitly deployed to production when changed, or app-only deployment omission documented
- Production bindings confirmed
- Production backend probes passed
- `npx expo config --json` confirmed production resolution
- Release AAB built
- Internal-testing notes updated
- Commit pushed after the release slice is coherent

## Anti-Patterns

- Deploying worker changes without knowing whether the target was dev or prod
- Building the AAB first and planning to fix backend later
- Uploading an internal-testing build that still points at dev
- Treating internal testing as disposable when it is actually the only real end-to-end gate
- Changing app and backend separately without verifying the pair

## Build Targets

The app now has explicit Android bundle commands:

- `npm run build:android:dev`
- `npm run build:android:prod`

Use the production command for any internal-testing AAB you intend to trust.
