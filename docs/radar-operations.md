# Radar Operations

## Phase 2B capacity and diagnostics

December 30, 2026: [capacity and commercial analysis](weatherpower-capacity-and-cost.md) completed locally under PEI-2.4. Production has **not** received these changes. Phase 1/2A release/device gates remain open. The earlier deployment record below is historical; read-only deployment verification was unavailable in this session.

Local changes reduce persistent LRU touches to once/minute/tile (exact expiry unchanged), return a controlled 503/Retry-After 15 on uncaught gateway storage/runtime failures, and add bounded process-lifetime aggregates to the existing authenticated gateway-stats endpoint. Counters include request/completion counts, summed/max gateway latency, exception count and fixed product/kind/frame-age dimensions. No precise locations, sites, tile URLs, credentials or personal identifiers are recorded. Process counters reset on reconstruction; persisted counters have a different lifetime. Do not divide mismatched reporting windows to estimate hit rate.

Existing provider limits are unchanged: eight concurrent cold jobs, 16 HTTP hops/s, 128 pending jobs, three-second admission wait, ten-second total deadline. Shared tile cache remains 512 MiB or 20,000 rows, 24-hour TTL. Warm hits do not consume upstream pacing. Repeated immutable tiles can refetch after eviction/expiry; edge caches are not globally shared. Two-hop cold delivery yields at most eight resources/s before other constraints; this is a configured ceiling, not provider permission or a benchmark.

Read-only current telemetry attempt at `2026-12-30T22:20:58.992Z`: existing Cloudflare session returned 401 on aggregates and subsequent management reads returned 429; diagnostic token unavailable. These are management API results, not new WeatherPower failures. Actual current cost, cache effectiveness, CPU/SQL usage and post-protection upstream relief remain unknown. Historical traffic audit remains dated evidence only.

Reproduce without live load:

```text
node scripts/weatherpower-capacity.mjs docs/data/weatherpower-capacity
node --test scripts/*.test.mjs
```

Worker validation uses the documented isolated WSL workspace and `vitest --run`, not native Windows Worker tooling. Latest Phase 2B: app 138/138; Worker 144/144; separate unit command 17/17 (included in 144); both type checks and app lint pass. Real gateway tests include 1,000 duplicate requests → one mocked fetch, 32 cold tiles +8,000 warm requests →32 mocked fetches, deadline, persisted cooldown, expiry, storage failure and invalid PNG signature. Logical distributed simulations are not real provider throughput tests. PNG signature validation does not prove full decode/CRC correctness or visible echoes.

For a future authorized telemetry session, `scripts/weatherpower-usage-readonly.mjs <output-json-path>` uses the existing WSL Wrangler session for aggregate-only reads and, only if the diagnostic token already exists in the runtime, the cache-only stats endpoint. Do not paste tokens into commands/files. No auth refresh, deployment or provider fetch is performed by that script. Establish a baseline and comparable elapsed window, recording deployment version, restarts, edge hits, DO hits/coalescing, HTTP-hop attempts, 429/5xx/cooldown, cache bytes/entries, and billed CPU/SQL. Request/frame uniqueness and pure provider/device latency remain separate measurement gaps.

Public-release gates: authenticated ordinary-cohort metrics; verified account pricing/allowances; provider sustained/burst/concurrency and immutable-retention agreement; isolated mocked geography/POP/refresh bursts; exact-build native playback/pan/zoom/background/export/unavailable acceptance. Expected modeled 10,000/100,000-MAU bursts exceed current cold-work limits. Do not “solve” that by multiplying independent gateway budgets, prewarming the whole country, or blindly raising limits. Keep RainViewer/quantity-correct IEM fallback, attribution, CC/ZDR gating and owned-ingestion pause unchanged.

December 30 protection activation: approved Worker `6237b500-17e2-482d-a9dc-d35704b343a1` is deployed with the shared SQLite gateway. An initial native-fetch receiver failure was corrected and bounded national/local timeline, PNG and edge-cache smoke checks passed. See [deployment evidence and remaining validation](weatherpower-provider-protection.md#production-activation-and-recovery). CC/ZDR stays disabled; ingestion remains paused. Live authenticated gateway metrics and nationwide capacity remain open.

## WeatherPower MRMS activation

Production now serves six WeatherPower national MRMS product families behind the existing radar routes: composite reflectivity (`composite`), base reflectivity (`reflectivity`), echo tops (`echotop`), rain rate (`rainrate`), the explicitly scoped 30-minute hail maximum (`hail`, window=30), and seven precipitation-total periods (`rain`, windows 01/03/06/12/24/48/72). The original four-product validation follows; see the approved hail deployment section for the fifth product. On December 29, all four returned HTTP 200, 15 chronological frames, and `Data: WeatherPower`. A representative composite PNG returned HTTP 200; two repeat timeline requests were cache hits with age 32 seconds. These bounded probes do not measure global upstream volume. Rainfall totals were subsequently deployed with approval as recorded below; corrected rotation integration is prepared locally and awaits authenticated Worker activation. Single-site N0B/N0G Worker delivery was subsequently deployed as recorded below; Android integration is included in candidate 1.1.370 / 10388; device acceptance remains pending. `WEATHERPOWER_API_KEY` remains exclusively a Worker secret; `WEATHERPOWER_PROBE_TOKEN` is a separate internal diagnostic authorization secret.

The 1.1.364 candidate requests 60, 120, or 180 minutes with a four-minute step, caps responses at 15/30/45 frames, and reports actual returned duration. Product and duration are part of both cache identities. The matching Worker was explicitly approved and deployed on December 29, 2026 as version `b4551ee6-11ac-44c1-a4ca-1a858af92be6` from commit `47a6111`. Production probes returned HTTP 200 for all 12 product/duration combinations. Composite, base reflectivity, and echo tops returned 15/30/45 frames spanning 56/116/176 minutes; rain rate returned 14/29/44 available frames spanning 52/112/172 minutes. All four representative PNGs passed signature checks. Invalid 300-minute requests returned 400, two repeat requests hit the cache (age 6 seconds), and RainViewer fallback returned 200 with 12 frames. Both GitHub owned-ingestion schedule flags remain false; Worker cron schedules remain empty. Device playback acceptance and aggregate upstream volume remain unverified.

### Verified provider legends (December 29, 2026)

The public [MRMS catalog](https://weatherpower.app/wpcc-render/api/mrms/products) supplies color stops and display units for all four products. WeatherPower's public radar client consumes these stops for its MRMS colorbar. Same-frame PNGs from that renderer and the API through our Worker were byte-for-byte identical for all four products at z7/x20/y44. This is bounded evidence for the catalog-to-renderer mapping, not validation of every pixel or future palette changes.

Build 1.1.365 / 10383 uses a dated catalog snapshot in `app/lib/maps/radar/weatherPowerScales.ts`. Composite and base reflectivity use 5–75 dBZ; echo tops use 5–65 kft above mean sea level at the 18 dBZ threshold; rain rate uses 0.01–6 in/hr. Numeric gradient positions preserve uneven threshold intervals. These are display-scale limits, not physical limits. No missing-data interpretation or pixel-derived reading is fabricated. Unsupported products retain the unavailable state. Device verification of these legends is pending.

Same-frame PNG SHA-256 evidence (public and Worker copies matched):
- Composite: `d620a8d6fd6519cf7501400b1c424e6d5c72e450b333d4aa2080d60bc6b7f254` (68,980 bytes).
- Base: `f8aec155dff68c5388d1a1d4ae31a6f7b95b95653f52c2539ff99b7b6fa9c9cf` (57,739 bytes).
- Echo tops: `f7d9c41ae3a892b151d5c978a81b825bfc84ab4c8642c9829f72a1fe17303cfb` (41,399 bytes).
- Rain rate: `e261cf95733610feb4baa10dfbdda761eeb216b740013c058f0dac6fc7b1d9a2` (39,053 bytes).

No runtime catalog request or Worker deployment is needed for these legends. Revalidate the catalog and tile mapping when provider rendering changes.

The default and production Wrangler environments enable this route with `WEATHERPOWER_MRMS_ENABLED=1` for the five explicitly mapped products only. Production deployment `e64b4411-6276-48dd-9985-274877028d3d` returned valid metadata and immutable PNG tiles for each approved product. The Maps radar legend renders `Data: WeatherPower` whenever this provider supplies the active frames. RainViewer remains the fallback. Do not re-enable the retired self-hosted MRMS or Level III publishing pipelines for this integration.

## Current Operational Posture

MRMS national ingestion and owned Level III ingestion are paused by default.
The app can use approved existing paths and cached outputs, but no schedule,
worker, or deployment should reactivate radar writes without an explicit
operational decision and the evidence below.

## Approved WeatherPower Provider

### Blank Echo tops investigation (1.1.366 / 10384)

The user reported blank imagery with the Echo tops legend visible at zoom 4.3.
Live probes of the latest EchoTop_18 frame at 2026-12-30T01:14:37Z returned
HTTP 200 and nontransparent pixels at z4/x2/y5 (3,730), x2/y6 (2,018), x3/y5
(2), and x3/y6 (105), out of 65,536 pixels each. Reflectivity tiles also
contained data. PNG success alone is insufficient; these checks inspected alpha.
Older echo-top frames at 00:26:36Z and 00:54:37Z also contained 2,020 and 2,028
nontransparent pixels respectively at z4/x2/y6.

The app rendered preloaded and visible frames in separate keyed React lists,
allowing the same native source ID to be removed/recreated on promotion.
React reconciliation tests reproduce that remount. The new shared source list
deduplicates URLs and keeps their relative order stable; promotion changes
opacity without unmounting. Existing frame limits, camera behavior, and provider
selection remain intact. The user subsequently confirmed that Tops displayed again, while reporting slow loading. This is user-reported acceptance of the blank-display fix, not full lifecycle/device validation.


WeatherPower is a paid external radar provider. Phase 1 validated a
Worker-held API credential against its free sounding endpoint. Paid MRMS
histories and immutable tiles for the original four national products were validated through
the development and production Workers. Production activation uses those same routes, now including approved hail;
it does not reactivate owned pipelines or enable other WeatherPower data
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
- The $120 one-time unlimited-use offer is reported paid. Joshua approved
  commercial Android/iOS display, caching, and attributed exports. The four
  national products were explicitly approved and deployed. This does not
  approve additional products or reactivate owned ingestion.

### Frame Cache Strategy

WeatherPower confirmed that immutable frame tile keys may be cached through the
Worker and in the app. Histories use a 60-second fresh TTL plus 120 seconds
of stale-while-revalidate, keyed by product and requested duration. The candidate
coalesces concurrent history calls inside one Worker isolate only. Separate
isolates/edge locations, stale revalidation, and eviction can cause additional
upstream calls; there is no once-per-minute global guarantee. The request is
`/v1/mrms/history?product={code}&minutes={60|120|180}&step=4`. The Worker caches
256 px tiles under `/v1/mrms/tile/{key}/{z}/{x}/{y}.png`. A tile for a given
key never changes. The Worker writes its own public cache policy and preserves
`Data: WeatherPower`, scan time, and freshness metadata.

Candidate history telemetry logs only product, requested minutes, status,
frame count, and elapsed milliseconds per actual upstream history fetch.
Never log request headers, credentials, frame payloads, or probe tokens. Use
the existing cache headers plus Worker request/egress analytics to measure tile
traffic. Aggregate production volume/cost evidence is still pending. Playback
retains the existing three raster slots, and native export uses two preparation
workers; a longer history does not mount 45 map sources at once.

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

### Initial-load follow-up (1.1.367 / 10385)

A desktop probe measured 1,044 ms for the Echo tops history (15 frames) and 2,152 ms for one z4/x2/y6 PNG (8,558 bytes), both HTTP 200. Playback previously advanced after as little as 350 ms. The app now holds the initial MRMS frame until MapLibre reports a fully rendered map frame, with a 12-second maximum hold. Loading feedback remains visible if that limit is reached. This signal is map-wide and does not establish tile success or meteorological coverage. Histories retain the existing freshness checks, use a bounded 12-entry product/duration/policy cache, coalesce concurrent identical requests, and abort timeline fetch/body reading after 20 seconds. Worker caches, secrets, routes and paused ingestion are unchanged. Device timing validation is pending.

### Hail integration (1.1.368 / 10386; deployed with approval)

User authorized continuing with the next product after confirming Tops loading and export presentation. Catalog code hail uses inches and eleven stops from 0.25 to 4 inches. The explicit product is MESH_Max_30min: the maximum radar-estimated hail size during the 30 minutes ending at each scan, not a ground observation. See [NOAA MESH](https://vlab.noaa.gov/web/wdtd/-/maximum-estimated-size-of-hail-mes-2) and [NOAA MESH tracks](https://vlab.noaa.gov/web/wdtd/-/mesh-tracks).

The public history default returned window=1440 and MESH_Max_1440min keys. Explicit window=30 returned 15/30/45 chronological frames spanning 56/116/176 minutes, newest 2026-12-30T02:10:00Z. The Worker now pins window=30, includes the accumulation in the history cache identity, and rejects other accumulation keys in history and tile requests. The app label/export title preserve the 30-minute maximum and radar-estimate meaning. Provider colors are rendered without reflectivity contrast/saturation tuning. No point hail values are inferred.

Four latest-frame public PNGs at z3/x1/y2, x1/y3, x2/y2, x2/y3 returned HTTP 200 and decoded, but all pixels were transparent. This does not verify active hail or establish no-hail conditions. Public API evidence is not authenticated API parity. The subsequent approved deployment and authenticated checks are recorded below; active-event and device acceptance remain open. Owned ingestion remains paused.

### Approved hail deployment — December 29, 2026

User explicitly approved deployment. WSL Wrangler deployed matching source commit 98d871f as production version efd91f4f-c4fa-4fe3-bdef-9d23971f1cd0. All five products returned HTTP 200 for 60/120/180-minute histories with 15/30/45 frames spanning 56/116/176 minutes. Hail explicitly reports accumulationMinutes=30 and units=in, with MESH_Max_30min keys. Latest sampled hail frame: 2026-12-30T02:26:00Z. Representative PNGs for every product passed signature checks. Four hail PNGs decoded at z3/x1/y2, x1/y3, x2/y2, x2/y3 with nontransparent counts 0/1/0/0. Active-event visual validation remains open.

The z3/x1/y3 hail tile matched the public renderer byte-for-byte (1,236 bytes; SHA-256 832d187ba16a9a3a37feaede7e15879f531caa9982244f4c34f67412966cf79b). Repeat hail histories hit cache at age 3 seconds; composite repeats hit at age 12 seconds. These are local response observations, not a global upstream-fetch guarantee. Wrong-window hail tile requests and invalid 300-minute history requests returned 400. RainViewer fallback returned 200. GitHub MRMS_SCHEDULE_ENABLED and LEVEL3_SCHEDULE_ENABLED both remain false; Wrangler crons remain empty and MRMS maintenance disabled. No app rebuild was required: the signed 10386 artifact already contains the matching client.


### Precipitation totals — 1.1.369 / 10387 (deployed with approval)

Following the user reporting that the hail result looks good, the next increment integrates rain windows 01/03/06/12/24/48/72. User feedback is presentation acceptance for that session, not verification of an active hail event or an independently established device version.

The [public MRMS catalog](https://weatherpower.app/wpcc-render/api/mrms/products) identifies inches and twelve color stops from 0.01 to 10 inches. Frame keys identify MultiSensor_QPE_<window>H_Pass2. [NOAA Multi-Sensor QPE guidance](https://vlab.noaa.gov/web/wdtd/-/multi-sensor-qpe-2) describes delayed hourly analyses; [NOAA operational tables](https://www.nssl.noaa.gov/projects/mrms/operational/tables.php) distinguish accumulation products. Labels describe liquid-equivalent precipitation estimates, not rain rate, individual gauge reports or a live observation.

At the December 29 probe, a 60-minute public history request returned no frames. All seven 180-minute requests returned two actual hourly analyses ending 2026-12-30T00:00:00Z and 01:00:00Z. The app therefore always requests 180 minutes for totals, retains the sparse cadence and rejects a newest analysis older than 180 minutes. The selector controls accumulation, independently of recent-analysis playback. History and tile requests pin the selected window, reject mismatched frame prefixes and include the window in cache/coalescing identity.

One public-renderer PNG per period at z7/x20/y44 decoded successfully. For 1/3/6/12/24/48/72 hours, nontransparent pixel counts were 45,447 / 47,753 / 48,395 / 49,910 / 61,247 / 61,297 / 64,939 of 65,536. The 24-hour tile was 63,504 bytes, SHA-256 93A3750A710A13928A4DA5482A2C7D2A666B21F2212C78F4B340365A391A8954. These samples establish public-renderer delivery, not measured precipitation accuracy or authenticated API parity. No secrets were read or copied. Authenticated API access remains through the Worker only.

Production activation was explicitly approved and completed; results follow. Totals selection, timing, attribution, exports and gestures still need device acceptance. Existing owned pipelines stay paused; this change adds no schedules, paid integrations or billing changes. Edge-cache hits and per-isolate request coalescing do not guarantee a single global upstream fetch.


### Approved precipitation-total deployment — December 29, 2026

The user explicitly approved activation. WSL source and Wrangler configuration matched source commit 1fce69c before deployment. Production Worker version c46bb934-fec4-4665-bb1a-544d03aa5ec7 is live. Source CI run 52667980478 passed before deployment. No rebuild was needed: the signed 1.1.369 / 10387 AAB already contains the matching client.

All seven 180-minute rainfall timelines returned HTTP 200 with two chronological hourly analyses, newest 2026-12-30T02:00:00Z, correct accumulationMinutes, inches, delayed=true and 60-minute cadence metadata. Each period's z7/x20/y44 PNG returned 200, decoded, and matched the same-frame public renderer byte-for-byte. Nontransparent pixel counts for 1/3/6/12/24/48/72 hours were 45,944 / 50,432 / 51,668 / 51,968 / 61,695 / 61,757 / 65,204. The 24-hour tile was 64,050 bytes; SHA-256 4c850123c0ff53755dacbb3bcf68e500cb8f9f6b7ad5bccfe6468999cbdb3360. These checks verify delivery and palette parity, not rainfall accuracy or device rendering.

All seven wrong-window tile probes returned 400. An unsupported 5-hour accumulation and 300-minute playback history also returned 400. Two repeated 24-hour timelines returned cache-hit=1 at age 14 seconds; this is a local cache observation, not a global request-volume guarantee. Existing composite/base reflectivity, echo tops, rain rate and hail timelines and representative PNGs passed; their 180-minute histories returned 45/45/45/44/45 frames respectively. RainViewer fallback returned 200. GitHub MRMS_SCHEDULE_ENABLED and LEVEL3_SCHEDULE_ENABLED remain false, Wrangler crons are empty and MRMS maintenance remains disabled. No secrets, billing settings or unrelated providers changed.


### Rotation readiness — December 31, 2026

Joshua corrected the WeatherPower rotation mapping. The six bounded public-history probes return `RotationTrack30min_` for low-level `rotation` and `RotationTrackML30min_` for mid-level `rotation_mid`, with 15/30/45 frames at 60/120/180 minutes. Production Worker version `37385811-52cc-4ef0-90ec-a786c48f2c19` now requests the required `window=30` parameter and live 60-minute checks returned 15 frames for both products. Android integration is included in candidate 1.1.375 / 10393 with explicit frame-prefix validation and s⁻¹ legends. PNG delivery and physical-device acceptance remain pending. See [reproducible evidence and rotation validation](weatherpower-rotation-validation.md).


### Single-site Level III delivery — December 30, 2026 (deployed with approval)

The user deferred rotation and asked to continue. Rotation remains unintegrated; the next increment is a Worker-only delivery foundation for WeatherPower N0B base reflectivity and N0G base radial velocity. Do not restore the paused Owned L3 UI option. No Android version bump or AAB rebuild is needed for this server-only stage, and no client uses these routes yet.

Approved deployed routes:

- /v1/radar/weatherpower/level3/timeline?site=KATX&product=N0B&minutes=60
- /v1/radar/weatherpower/level3/tiles/{z}/{x}/{y}.png?site=ATX&product=N0B&frame={scan-key}

Only N0B and N0G are allowed. Site input accepts three-character radar identifiers or their K-prefixed form, normalizing the latter. History duration is 60/120/180 minutes, retaining at most 60 real chronological scans. Response site, product and units must match the request; each immutable key must contain the same station/product and encode exactly the supplied scan time. Future timestamps beyond a one-minute clock tolerance, stale latest scans older than 30 minutes, empty histories and mismatched frames return explicit errors. The candidate does not fabricate scans or infer clear conditions.

Histories cache for 60 seconds; immutable PNGs cache for one day. Canonical keys include station, product, duration or immutable frame and coordinates. Concurrent history misses coalesce only within one isolate, bounded to 32 in-flight selections. A stale cache cannot become indefinite outage fallback. The 12-second upstream timeout includes body consumption. PNG signatures and a 2 MB body limit are checked before caching. Redirects may only target matching radar paths on weatherpower.app or render.weatherpower.app; no credentials are forwarded to arbitrary hosts. Upstream error bodies and credentials are never returned. Cache headers identify hits and age; no global single-fetch guarantee is claimed.

Public catalog checks identify N0B in dBZ and N0G in knots. At the public probe, ATX reflectivity returned 14 one-hour scans, newest 2026-12-30T13:44:13Z; ATX velocity returned 13 scans, newest 13:40:17Z. IWA returned 13 scans for each product, newest 13:40:10Z. Four representative 256x256 PNGs decoded and contained nontransparent pixels: ATX N0B/N0G at z7/x20/y44 had 669/1,468; IWA N0B/N0G at z7/x23/y51 had 55/60. Public delivery redirected to render.weatherpower.app. These are two-station samples, not nationwide coverage or authenticated API parity. See [provider endpoint documentation](https://weatherpower.app/developers/).

WSL Worker type checking, 112 integration/service tests and the 17-test unit suite passed. Tests cover route validation, identity/units, stale/future scans, bounded history, coalescing/cache isolation, expired-cache outage behavior, PNG rejection, credential isolation across redirects and a stalled response body. Production deployment was explicitly approved and passed the authenticated checks recorded below. Next, wire Storm Scope attribution, native product colors/units, freshness and exports into a fresh Android candidate. Velocity must be described as radial motion toward/away from the radar, not surface wind or storm-relative velocity.

Owned MRMS/Level III ingestion, existing radar routes and the Android camera/gesture contracts remain unchanged. No billing, provider-secret or rotation changes were made.


### Approved single-site delivery deployment — December 30, 2026

User explicitly approved the Worker deployment. WSL source and configuration matched source commit 407091c; source CI 52763875039 passed. Production version 09f207ce-9145-4f11-a00b-bac392e7cc22 is live. No Android rebuild or Play upload was performed; the current 1.1.369 / 10387 app does not yet consume these routes.

The first immediate probe received HTTP 200 without the required station field and failed validation. A follow-up returned the expected schema; the complete 12-case matrix then passed. The initial response's cause is unconfirmed and must not be represented as proven deployment propagation.

Authenticated N0B and N0G histories returned HTTP 200 at ATX and IWA for 60/120/180 minutes. ATX returned 13/27/47 chronological frames for both products, newest 2026-12-30T13:52:59Z. IWA returned 13/27/41 frames for both, newest 13:53:35Z. Site/product identity, units, attribution and latest-scan freshness passed. Each representative PNG decoded to 256x256 and matched its same-frame public renderer byte-for-byte. Nontransparent counts were ATX N0B 704, ATX N0G 1,470, IWA N0B 42 and IWA N0G 66. ATX velocity was 6,987 bytes, SHA-256 f1846d412aaf5238830cbb542b6e7a849bfda406d9e724ea1f389cd32a136e26. This is bounded two-station delivery validation, not nationwide coverage, meteorological accuracy or device acceptance.

All tested wrong-site, wrong-product, zoom-17 and out-of-range tile requests returned 400, as did unsupported N0S and 300-minute histories. Repeated ATX velocity histories reported cache-hit=1 at age 3 seconds; no global request-volume guarantee is implied. All six existing MRMS product-family timelines returned 200 (composite/base/tops/rate/hail/24h-total counts 45/45/45/44/45/3); RainViewer frames returned 200. GitHub MRMS_SCHEDULE_ENABLED and LEVEL3_SCHEDULE_ENABLED remain false; Wrangler crons remain empty and MRMS maintenance disabled. Secrets, billing and rotation integration were unchanged.

### Android single-site integration — 1.1.370 / 10388

The new app candidate consumes the approved deployed N0B/N0G routes. WeatherPower is the default local source, with IEM selectable and automatic compatible fallback. No Owned L3 option, ingestion schedule, secret, billing or Worker deployment changes are included. Provider catalog units/palettes are reflected in the single-site legend; velocity is base radial velocity in knots. Local history requests are 60/120/180 minutes, capped at 60 native scans, with a 30-minute freshness limit. Attribution is included in map chrome and persisted export jobs.

Acceptance still required on the fresh candidate: ATX and IWA reflectivity/velocity, station and product switches during playback, all three histories, IEM fallback/unavailable states, initial loading on slow networks, pan/pinch/zoom, and export attribution/product units. Prior Worker delivery checks are not Android device acceptance. Rotation remains deferred; self-hosted ingestion remains paused.

### December 30 local-radar device report and street-map follow-up

The user reported local radar works and resolution looks good on December 30. Screenshots show KIWA/Phoenix WeatherPower base velocity (6 minutes old) and reflectivity (2 minutes old), with attribution. Record this as session acceptance of local imagery; the installed version is inferred from the release sequence, not independently visible. History, fallback, export and full gesture scenarios remain separate checks.

Candidate 1.1.371 / 10389 uses the existing MapTiler provider with Streets v4 dark/day styling and places radar below roads and labels. Native MP4 basemaps use the matching dark street raster style. No Worker, provider credentials, billing or ingestion changes. Street-map presentation is accepted by the user for the December 30 session; see the acceptance record below.

### Street-map acceptance — December 30

On December 30, after receiving 1.1.371 / 10389, the user reported: "It's perfect. Everything checks out." Close the street-basemap/device presentation acceptance item as user-reported session acceptance, including the requested street-detail and road-label checks. This follows the successful KIWA local reflectivity/velocity screenshots. No new detailed test checklist or installed-version capture was supplied; do not infer a Play upload, a multi-device/network soak, or acceptance of unrelated products.

## Dual-polarization candidate — December 30, 2026

User selected the next-product option and deferred the broader reliability/usage review. Candidate 1.1.372 / 10390 adds WeatherPower N0C correlation coefficient and N0X differential reflectivity to Storm Scope Local and the existing dedicated Worker routes. Production still runs 09f207ce-9145-4f11-a00b-bac392e7cc22 with N0B/N0G only. New-product activation requires explicit approval; authenticated API parity and physical-device checks remain pending.

The public audit script is scripts/weatherpower-dualpol-audit.mjs. ATX/IWA each passed N0C/N0X histories at 60/120/180 minutes. ATX returned 13/26/40 scans for both products, newest 2026-12-30T15:38:56Z; IWA returned 13/27/41, newest 15:41:48Z. Site/product/key/time and units matched. Four PNGs decoded to 256x256; ATX z7/x20/y44 had 12,133 nontransparent pixels for each product, and IWA z7/x23/y51 had 690. The ATX CC sample was visually inspected. These are bounded public delivery samples, not authenticated API parity, nationwide coverage or meteorological ground truth. Ignored raw evidence is under builds/weatherpower-dualpol/.

The December 30 provider catalog defines CC with empty wire units (displayed as unitless), stops 0.2–1.05 and ticks 0.2/0.9/1.05. ZDR uses dB, stops -4–8 and ticks -4/0/8. Provider colors and nonuniform intervals are preserved. CC is not a confidence percentage; ZDR is not dBZ or rainfall intensity. Neither product alone identifies hail or tornado debris. Interpretation copy follows [NWS dual-pol product descriptions](https://www.weather.gov/jan/dualpolupgrade-products) and the [NOAA dual-pol quick reference](https://training.weather.gov/wdtd/courses/dualpol/documents/QuickReference-MediaGuide.pdf).

Both products reuse the 60-frame cap, 30-minute freshness limit, immutable identities, bounded caches/deadlines and neutral raster rendering. IEM fallback remains for compatible reflectivity/base velocity; CC/ZDR stay unavailable when WeatherPower fails, with no quantity substitution. Selecting IEM explicitly returns a dual-pol selection to reflectivity. Exports capture the actual source credit and quantity/units through the existing persisted job. Street basemaps, camera behavior, RainViewer fallback and paused owned ingestion are unchanged. Aggregate upstream volume remains open; edge caching does not imply one global upstream fetch.

After approved activation: check ATX/IWA × N0C/N0X × 60/120/180 histories, decoded same-frame public/API PNG parity, cache repeats, wrong-product/units rejection and existing MRMS/N0B/N0G/RainViewer regression. Then verify CC/ZDR switching, history/playback, unavailable states, legends, gestures and attributed exports on device before Play promotion.

### December 30 traffic audit — expansion on hold

Follow-up source candidate: [shared delivery and protection](weatherpower-provider-protection.md).
The candidate removes arbitrary daily cutoffs and combines/cache-shares requests
before pacing cold upstream work. CC/ZDR remains off. No new production deployment
or change to owned ingestion has occurred.

The user reopened the provider-load/scalability review before CC/ZDR activation. Production host-level analytics for the preceding 24 hours reports about 12,570 WeatherPower renderer requests, including 2,912 HTTP 429 and 3,359 HTTP 503; the current deployed version also had 174 HTTP 429. The busiest minute had about 1,738 renderer requests. These are adaptive estimates, not origin-render counts. Prioritize shared provider backpressure, retry/cooldown handling, tile request coordination, stricter miss admission and upstream telemetry before further product/cohort expansion. See [traffic audit and implementation sequence](weatherpower-traffic-audit.md). No Worker deployment or paid activation occurred.


### Phase2D.1 telemetry reconciliation

Read-only Cloudflare access recovered December30; production remains `6237b500-17e2-482d-a9dc-d35704b343a1`. Current-version sample is six renderer200 responses, no basis for capacity certification. Prior429/503 traffic belongs to older deployments. Production lacks `WEATHERPOWER_PROBE_TOKEN` although development has that binding; no token was replaced or added. Phase2B local diagnostics are not deployed measurements. Billing access403 and SQL metrics remain gates. See [current capacity evidence](weatherpower-capacity-and-cost.md#phase2d1-read-only-telemetry-update). No radar flags/products/camera/fallback or owned-ingestion state changed.
