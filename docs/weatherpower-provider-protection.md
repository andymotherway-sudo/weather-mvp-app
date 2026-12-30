# WeatherPower shared delivery and protection

Status: Android candidate 1.1.373 / 10391; Worker deployed with explicit approval on December 30, 2026 as `6237b500-17e2-482d-a9dc-d35704b343a1`. No WeatherPower load test, subscription change, ingestion restart or provider contact was performed. The production audit is in [weatherpower-traffic-audit.md](weatherpower-traffic-audit.md).

### Production activation and recovery

The first approved deployment (`b48e8a4a-72ba-43cd-abed-43133b6cd529`, based on `8f96ff2`) failed its radar smoke check. Gateway logs showed status zero and immediate failure before a provider response; subsequent requests honored the shared cooldown. The stored native fetch function was being invoked as a gateway method. A lexical wrapper now calls global fetch without passing the Durable Object as its receiver. The corrective deployment above restored delivery. Diagnostics log only a fixed failure category, never exception text or credentials.

Twelve gateway tests and Worker TypeScript passed before corrective deployment. The local gateway suite needed a longer timeout after a cache-accounting test exceeded the default deadline. Added coverage checks the fetch receiver and exercises native fetch using a data URL without external traffic. Production composite and echo-top histories returned 15 frames each; IWA N0B/N0G returned 13 each. All carried WeatherPower attribution. Representative composite and velocity PNGs returned 200 with PNG signatures; all four repeated histories reported edge-cache hits. RainViewer returned 200, invalid duration 400, disabled CC 503, and unauthenticated gateway stats 401. Evidence: ignored `builds/smoke-protection-10391.json`.

These probes verify bounded delivery and edge reuse, not global sharing ratios or real-user capacity. Authenticated aggregate gateway stats were not read because the diagnostic token was unavailable in this session; no secret was retrieved or rotated. Shared coalescing/cooldown correctness remains supported by the local tests, not a production load test. Android 10391 is unchanged; Play upload and device acceptance remain pending. CC/ZDR remains disabled and ingestion crons remain empty.

## Scaling objective

Thousands of users must reuse imagery rather than cause thousands of independent provider downloads. Preserve visible playback, resolution, history and background export. Do not use an arbitrary daily quota that shuts radar off as adoption grows.

The delivery path is device cache → existing Cloudflare edge cache → shared WeatherPower gateway cache → paced provider fetch. Edge hits bypass the gateway. Gateway cache hits and identical pending requests do not consume upstream admission slots. The shared cache is held by a named SQLite Durable Object in the production namespace; Cache API alone is not globally shared. Development has a separate namespace and must not use the production provider credential.

All normal WeatherPower paths and internal diagnostic probes use this gateway. Missing bindings fail closed. The API key remains a Worker secret, is read inside the gateway and is never included in internal request bodies, cache identities or logs. Diagnostic authorization remains separate.

## Candidate operating controls

- No daily or per-user delivery quota. Daily upstream attempts are counted for operations only.
- Source defaults: eight concurrent cold jobs and sixteen upstream HTTP hops per rolling second. Redirects count as hops. These are provisional staging settings, **not** an agreed WeatherPower allowance or validated production capacity. Overrides `WEATHERPOWER_MAX_CONCURRENT` (1–64) and `WEATHERPOWER_REQUESTS_PER_SECOND` (1–128) allow tuning without changing Android. Malformed overrides reduce the limit to one, never disable protection.
- Up to 128 distinct pending jobs, three-second queue wait and ten-second total job deadline. Duplicate callers share the same pending fetch. A full queue returns explicit temporary unavailability with Retry-After.
- Shared successful-response cache: up to 512 MiB or 20,000 entries, whichever comes first; LRU eviction. Immutable tiles expire after 24 hours, histories after 60 seconds, diagnostics after five minutes. Bodies are limited to 2,000,000 bytes. This is a bounded initial cache, not a guarantee that a national working set fits. Evicted tiles can require another provider fetch.
- Cache byte/count totals are maintained transactionally; expiry uses the expiry index and eviction uses the LRU index. New tiles do not rescan every retained entry. Existing cache totals are initialized once, and tests cover expiry, reconstruction and eviction at 20,000 entries.
- Persisted global cooldown for provider throttling, service failure, authentication/billing failure or network failure. Long Retry-After values, including HTTP dates, are respected. Already-cached imagery remains available. Per-key failures are retained briefly in a bounded table to prevent repeated invalid/missing tiles from reaching upstream.
- Strict approved destination/redirect identity checks, PNG/JSON validation, coordinate bounds and product/time-bound tile identities. Failure is never replaced by a successful transparent radar tile.
- Logs contain aggregate route family, response status, bytes and duration, without credentials, raw URLs, IPs or precise map coordinates. Persistent counters distinguish shared hits, coalescing, attempts and rejected work.

`GET /internal/weatherpower/gateway-stats` reads aggregate cache/counter/cooldown state without contacting the provider. It requires the existing diagnostic Bearer token (`WEATHERPOWER_PROBE_TOKEN`), returns no raw cache keys and is never publicly cached. Counters cover the gateway only; edge-cache hits need separate Worker analytics.

The SQLite cache, leases, admission accounting and cooldown survive gateway reconstruction. Pending promises do not; leases bound duplicate work during recovery. These controls are per namespace, not a promise of one upstream fetch globally forever.

## App and export changes

Map focus/app activity suspend interactive polling, playback and raster loading while offscreen; visible Explore/Animate/Inspect playback remains unchanged. At most one speculative warm frame is requested during playback, none while paused. Camera/gesture logic is unchanged.

Native exports continue independently in the background. They reuse downloaded images, request only intersecting WeatherPower tiles, and share cooldown state across frame preparation threads. Retry-After is not shortened to five seconds; cold export requests stop during cooldown while cached tiles remain usable. Incomplete WeatherPower tile scenes are rejected rather than encoded as complete radar coverage. Existing frame-completeness requirements still apply.

CC/ZDR remains disabled in the Worker and unselectable in the protection candidate. This keeps provider protection separate from product activation; N0B/N0G and national products retain their existing scope. Owned ingestion stays paused.

## Evidence and remaining capacity work

Local Cloudflare-runtime tests with mocked upstream demonstrate 1,000 overlapping requests for one tile produce one provider fetch; cache and cooldown survive reconstruction; cached tiles work during cooldown; distinct cold work respects concurrency and rolling-second pacing; repeated failures do not repeatedly fetch. This is a sharing/limiter correctness test, **not** a 1,000-user nationwide performance certification.

A second test warms 32 distinct 50,000-byte synthetic tiles, then simulates 1,000 viewers in ten batches of 100, each requesting eight overlapping tiles. All 8,000 viewer reads succeed with only the original 32 upstream fetches. This verifies reuse of a bounded working set, not cold nationwide demand, geographic network latency or realistic PNG decoding.

Verification: app TypeScript, quiet lint and 29 focused radar/camera/handbook tests passed. Worker TypeScript, all 129 service/integration tests and 17 unit tests passed; the final gateway suite has ten tests including mixed reuse. The last full Worker run used one test worker after a concurrent local runtime run stalled. Windows `:app:compileReleaseKotlin` passed with the documented Java/Gradle socket flags after correcting an export variable-reference error. A fresh 1.1.373 / 10391 AAB is built and its embedded version, native protection code and matching handoff hash are verified; see release-and-quality.md. Physical-device acceptance remains pending; bounded production validation is recorded above.

Before broad rollout, test realistic mixed locations/products/zooms/histories and export overlap using representative synthetic tile sizes. Measure edge/shared hit ratios, unique cold tiles, queue rejection, time to first imagery, eviction rate and gateway latency. If the working set or gateway throughput is insufficient, move bulk immutable tile delivery into a separately reviewed shared storage/tiered delivery design, retaining one provider admission authority. Do not solve saturation by silently reducing resolution or history, or assume larger request limits are safe.

Production activation requires review of the new Durable Object migration, account-supported pricing and the chosen upstream operating envelope. Confirm Joshua's supported concurrency/burst expectations before calling the system ready for thousands of geographically diverse users. No provider message is authorized by this document. After activation, compare actual upstream traffic and 429s with the audit baseline using a bounded cohort; deployment and device validation must be recorded separately.

Release preparation: production Wrangler dry-run packaging passed with the `weatherpower-gateway-v1` SQLite migration and explicit production binding. The existing account reports the standard Workers usage model; subscription inventory returned HTTP 403, so the exact subscribed tier was not independently verified. [Cloudflare's current pricing documentation](https://developers.cloudflare.com/durable-objects/platform/pricing/) supports SQLite Durable Objects on Free and Paid plans, with plan-specific usage limits/charges. No upgrade, payment, budget or subscription command was issued. Do not describe the new cache as free or unlimited infrastructure. Keep `WEATHERPOWER_DUALPOL_ENABLED=0`, existing ingestion flags and empty cron configuration when deploying this protection candidate.
