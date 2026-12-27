# Radar Operations

## WeatherPower MRMS activation

The development Worker now maps four verified WeatherPower national MRMS products behind the existing radar routes: composite reflectivity (`composite`), base reflectivity (`reflectivity`), echo tops (`echotop`), and rain rate (`rainrate`). Each returned 15 immutable history frames, correct product/source metadata, and `Data: WeatherPower`; repeat timeline requests were Cloudflare cache hits. The paid catalog also confirms hail, low/mid-level rotation, and multi-sensor rainfall products, but OMNIwx does not expose those products yet. `WEATHERPOWER_API_KEY` remains a Cloudflare Worker secret and must never be placed in the app, repository, logs, or client requests. The Worker requests each active product history at most once per minute, then serves immutable frame tiles through Cloudflare's edge cache for up to one year.

The default and production Wrangler environments enable this route with `WEATHERPOWER_MRMS_ENABLED=1` for the four verified products only. Production deployment `e64b4411-6276-48dd-9985-274877028d3d` returned valid metadata and immutable PNG tiles for each approved product. The Maps radar legend renders `Data: WeatherPower` whenever this provider supplies the active frames. RainViewer remains the fallback. Do not re-enable the retired self-hosted MRMS or Level III publishing pipelines for this integration.

## Current Operational Posture

MRMS national ingestion and owned Level III ingestion are paused by default.
The app can use approved existing paths and cached outputs, but no schedule,
worker, or deployment should reactivate radar writes without an explicit
operational decision and the evidence below.

## Prospective WeatherPower Provider

WeatherPower is a paid external radar provider. Phase 1 validated a
Worker-held API credential against its free sounding endpoint. Paid MRMS
histories and immutable tiles for four national products are validated through
the development Worker. Production activation is limited to those same routes;
it does not reactivate owned pipelines or enable additional WeatherPower data
products.

- Store `WEATHERPOWER_API_KEY` only as a Cloudflare Worker secret. It must not
  appear in the Android app, source tree, local `.dev.vars`, browser requests,
  or logs.
- A diagnostic may return only a redacted result: status, latency, content type,
  and a structural response summary. It must not return the API key or upstream
  response body.
- An authenticated sounding probe must be protected by an internal access
  control before it is deployed. Do not expose a general-purpose WeatherPower
  proxy or use a fixed public URL as a substitute for access control.
- Written terms received from WeatherPower on December 16, 2026 authorize
  commercial Android/iOS display to free and paid users, Cloudflare Worker and
  app caching, and screenshots/MP4 exports when `Data: WeatherPower` remains
  visible. OMNIwx must not resell raw access or share provider keys.
- The quoted $120 one-time unlimited-use offer is reported paid and the key is
  active for development validation. Production promotion still requires the
  operational evidence below.

### Proposed Frame Cache Strategy

WeatherPower confirmed that immutable frame tile keys may be cached through the
Worker and in the app. The Worker obtains a shared MRMS timeline once per
minute with `/v1/mrms/history?product={code}&minutes=60&step=4`, then caches
256 px tiles under `/v1/mrms/tile/{key}/{z}/{x}/{y}.png`. A tile for a given
key never changes. The Worker writes its own public cache policy and preserves
`Data: WeatherPower`, scan time, and freshness metadata.

Do not cache a mutable `latest` tile using an immutable key. Historical loops
are available for one to 180 minutes for mosaics and single radars. Build the
client animation from one raster source per immutable frame and fade between
sources; do not reload a single layer. Preserve the returned frame validity
time so a newer image can never be labelled as an older scan.

### Confirmed Product Envelope

- National mosaics update every two minutes: base reflectivity, composite
  reflectivity, and rain rate.
- MRMS also includes MESH hail size, low/mid-level rotation tracks, one to
  72-hour rainfall totals, and echo tops. MRMS native resolution is about
  1 km, with tiles through zoom 14.
- Level III includes every NEXRAD site, four lowest tilts, reflectivity,
  velocity, storm-relative velocity, dual-polarization products, echo tops,
  and VIL. It follows volume scans, typically four to six minutes in
  precipitation mode, with tiles through zoom 16.
- The vendor has no formal uptime SLA. Treat its public status page and direct
  email support as operational dependencies, retain current fallbacks, and
  keep source and freshness visible.

### Cost And Dependency Watchpoints

- Monitor Worker request volume, Cache API hit rate, cache writes, egress,
  execution time, and upstream 401/429/5xx results before enabling client
  traffic.
- Apply per-product concurrency and timeout limits, and retain current
  provider-backed fallbacks until WeatherPower has passed an operational trial.
- Treat WeatherPower availability, rate limits, product coverage, scan cadence,
  and commercial terms as external dependencies. Surface an accurate source and
  freshness label rather than synthesizing a replacement image when unavailable.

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
