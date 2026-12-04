# Radar Operations

## Current Operational Posture

MRMS national ingestion and owned Level III ingestion are paused by default.
The app can use approved existing paths and cached outputs, but no schedule,
worker, or deployment should reactivate radar writes without an explicit
operational decision and the evidence below.

## Time-Bounded Production Trial

A production trial may run only when each pipeline has both its schedule flag
set to `true` and a future epoch expiry configured in its repository variable:

- MRMS: `MRMS_SCHEDULE_ENABLED` and `MRMS_TRIAL_ENDS_AT_EPOCH`.
- Level III: `LEVEL3_SCHEDULE_ENABLED` and `LEVEL3_TRIAL_ENDS_AT_EPOCH`.

The workflows validate the expiry before installing dependencies or writing to
R2. At or after expiry, scheduled invocations finish at the gate and publish
nothing. Manual dispatches remain an explicit, separately auditable operator
action. The default trial cadence is MRMS every 15 minutes and Level III every
30 minutes, offset to avoid overlapping startup load.

The supported product model is:

- National context: MRMS when an owned, validated, cost-bounded path is active.
- Local context: Level III data from an approved provider or an owned,
  validated path.
- Fallbacks: provider-backed radar only when their terms, coverage, and
  freshness are understood.
- Presentation: product name, radar source, image/observation timestamp, and a
  clear unavailable state whenever imagery cannot be obtained.

## Guardrails

- Keep ingest schedule flags disabled by default.
- Use packed or cached artifacts only when their timestamps and provenance are
  retained.
- Set request, storage, egress, and execution budgets before re-enablement.
- Measure worker failures, source availability, artifact count, cache-hit rate,
  and storage growth. Alert before cost ceilings, not after.
- Do not present synthetic precipitation shapes as radar.

## Emergency Stop

1. Disable the scheduler or worker trigger.
2. Prevent new writes while preserving logs and existing evidence.
3. Confirm no downstream process can recreate the trigger.
4. Record the reason, time, affected source, and cost/health impact.
5. Re-enable only through the gate below.

## Re-enablement Gate

Before production operation, confirm all of the following:

- A manual MRMS and Level III run produces timestamped, inspectable artifacts.
- Source licensing, terms, attribution, and intended usage are documented.
- Bounded retries, concurrency, timeouts, cleanup, and failure telemetry work.
- Storage, egress, compute, and request budgets have an owner and thresholds.
- Client behavior is cache-first and does not amplify source traffic.
- A seven-day limited schedule passes without unexpected cost, data gaps, or
  artifact corruption.

## Operator Evidence

Keep the current run identifier, timestamps, source status, artifact samples,
and cost snapshot with the release or operational change that enables a path.
Do not claim radar production readiness from a build, a single HTTP response, or
a screenshot alone.
