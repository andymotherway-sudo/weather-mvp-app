# WeatherPower Traffic And Scaling Audit — December 30, 2026

## Decision

Do not expand the tester cohort or activate CC/ZDR until provider protection is implemented and verified. Existing caching helps repeat access but does not adequately bound cold-tile bursts or retries. Production analytics shows actual throttling, including on the current deployment. No deployment, app rebuild, provider load test, secret change, subscription change or message to Joshua was performed in this audit.

## Measured production traffic

Window: 2026-12-29 16:01:18 UTC through 2026-12-30 16:01:18 UTC (09:01:18 Phoenix to 09:01:18 Phoenix). Queried Cloudflare GraphQL for omniwx-api-production, independently of app screenshots. These are adaptive analytics estimates, not exact billing or origin-compute counts. Observed mean sampling intervals for WeatherPower groups were 1.012–1.029.

| Metric | Cloudflare-reported count |
| --- | ---: |
| All Worker invocations | 16,019 |
| Successful Worker runtime outcomes | 14,096 |
| Client-disconnected runtime outcomes | 1,923 |
| Runtime errors | 0 |
| All Worker subrequests, including unrelated destinations | 29,928 |
| Renderer host requests: render.weatherpower.app | 12,570 |
| Renderer HTTP 200 | 6,299 |
| Renderer HTTP 429 | 2,912 (23.2%) |
| Renderer HTTP 503 | 3,359 (26.7%) |
| Front-door weatherpower.app HTTP 307 redirects | 13,294 |
| Renderer response bytes | 126,268,396 |

Do not add front-door redirects to renderer requests and describe the result as independent rendered tiles. Most upstream fetches traverse both hosts. Runtime success is not HTTP success. Subrequests are not unique app users, unique tiles, origin renders, or WeatherPower CPU consumption. Host-level analytics cannot distinguish histories from tiles. Cached responses at the provider may also appear in these host counters.

The peak observed minute was 2026-12-30 02:47 UTC (December 29, 19:47 Phoenix): 1,738 renderer requests, comprising 422 HTTP 200, 1,233 HTTP 429 and 83 HTTP 503. This is roughly 29 requests/second averaged over that minute, not a measured one-second peak. The daily average of 0.145 renderer requests/second obscures these bursts.

The current deployed version, 09f207ce-9145-4f11-a00b-bac392e7cc22, recorded 1,361 HTTP 200 and 174 HTTP 429 renderer responses in the window. At 08:37 Phoenix today it recorded 722 renderer requests: 548 HTTP 200 and 174 HTTP 429. No renderer HTTP 503 was reported for that version in this window. Most older 503s and throttles came from earlier deployed versions. This establishes that throttling is not solely historical, but does not establish continuous load at the audit instant.

PHX accounted for 12,333 renderer subrequests; ATL for 237. A multi-region customer base will have more independent cold caches than this mostly single-location sample. The seven-day comparison returned 16,968 renderer requests, including 3,974 HTTP 429 and 3,695 HTTP 503, plus 18,136 front-door redirects.

## Findings

1. **P1 — No provider-wide backpressure.** The national tile handler (omniwx-api/src/index.ts:13332) and single-site tile handler (omniwx-api/src/services/weatherPowerLevel3.ts:111) fetch independently on misses. The history in-flight maps only combine identical requests within an isolate; tiles have no equivalent combining. There is no shared WeatherPower concurrency/rate budget, cooldown or circuit breaker. Failure responses are not retained as short cooldown state. New requests can therefore keep reaching a throttled service.
2. **P1 — Retry advice is lost or shortened.** MRMS constructs a fresh tile response without upstream Retry-After (index.ts:13339); Level III replaces upstream error responses without that header (weatherPowerLevel3.ts:51). The Android tile exporter allows three attempts (OmniwxVideoExportModule.kt:797), caps numeric Retry-After at five seconds and does not parse HTTP-date advice (line 1075). The first retry can be immediate when advice is absent (line 1050). Each export has only two preparation threads, but neither that limit nor per-device caching bounds combined load from many devices. These are amplification paths, not proof that exports caused every observed burst.
3. **P1 — Public proxy miss traffic is insufficiently constrained.** MRMS validates numeric coordinate shapes but not x/y < 2^z, and basic frame validation accepts arbitrary opaque keys; most national products do not cross-check product/time identity. Level III has stricter coordinate/key validation but still accepts structurally valid timestamps without checking retained history. No radar-specific caller admission or global provider budget is present. Invalid or novel keys can generate uncached upstream work. No abuse or load test was run.
4. **P2 — Radar refresh lacks explicit visibility/lifecycle gating.** maps.tsx:2386 does not pass focus/app activity to useRadarController; its 60-second provider refreshes depend on the layer being enabled. Other map features explicitly use isFocused. Review and test tab-away/background behavior; do not infer that native suspension always stops timers. Keep persisted background exports independent from interactive-map polling.
5. **P2 — Aggregate telemetry is incomplete.** Only MRMS history fetches emit a dedicated upstream event. Tile and Level III paths do not expose provider-specific aggregate cache-hit/miss/coalesced/throttled counters. Current Cloudflare OAuth can read GraphQL aggregates but the stored telemetry query returned HTTP 403. Browser attachment was unavailable due to the desktop network-policy requirement. Neither access scope nor security settings were changed. This prevents route/product/user-agent attribution of the bursts and calculation of a trustworthy WeatherPower cache-hit ratio from existing evidence.
6. **P2 — Every cache miss currently traverses a redirect.** Both adapters start at weatherpower.app/wpcc-render; analytics reports 13,294 HTTP 307s. Validate and pin the provider-supported canonical authenticated render endpoint to remove the unnecessary hop, while retaining redirect-host checks. This reduces front-door work but does not itself reduce rendered tile demand.

## Recommended implementation order

1. Provider protection first, separate from the pending product activation: preserve Retry-After end-to-end; respect seconds and HTTP dates; use bounded exponential backoff with jitter; stop retrying while a shared cooldown is active. Combine identical in-flight tile fetches and keep short bounded failure/cooldown state. Always show explicit unavailable/stale states; never use a transparent tile as a successful substitute.
2. Add a genuinely shared upstream concurrency/rate gate and per-key coordination, with cache hits bypassing the gate. Evaluate a Durable Object coordinator plus the existing R2 immutable-tile storage, or a verified tiered-cache path. An isolate-local limiter or Cache API alone is not a global cap. Bound queue depth, object retention and retries; prefer a clear busy response over unbounded work. Verify plan/cost and separately approve deployment before enabling infrastructure. Do not resume owned ingestion.
3. Add privacy-safe counters for actual upstream attempts, destination/route family, product, status, bytes, duration, cache result, coalescing and budget rejection. No credentials, raw headers, IPs, precise map coordinates or frame payloads. Restore read-only log visibility through an approved account session if needed.
4. Gate interactive polling/preloading by map focus and app activity; preserve saved camera/product/history and background export behavior. Budget exports across requests, reduce unnecessary off-screen tile padding, and test that network recovery does not produce a catch-up burst.
5. Use mocked upstream load tests to prove bounded work across overlapping users, cold keys, failures and separate instances. Follow with a small, agreed live cohort and measure actual upstream requests per session, peak rate, cache reuse and zero sustained throttling. Confirm Joshua's supported burst/concurrency envelope before choosing a production-wide budget. The unlimited commercial offer is not a measured concurrency guarantee. Do not send a message to Joshua without user instruction.

A useful planning example, not a measurement: 40 frames × 20 tiles is 800 distinct cold tile fetches for one viewport. Retries, other viewports and independent edge caches multiply that; repeat playback of cached tiles should not. Scale the shared tile set and admit misses centrally instead of assuming every additional user is free upstream.

## Evidence and limits

Ignored local aggregate snapshots: builds/traffic-audit-initial.json, traffic-hosts24h.json, traffic-hosts7d.json, traffic-weatherpowerMinutes24h.json, traffic-versions.json, traffic-hours.json, traffic-colos.json and traffic-sampling.json. Local query scripts read the existing Cloudflare OAuth token in memory only and send it only to api.cloudflare.com. No WeatherPower key or diagnostic token was read. This audit issued no new WeatherPower data requests.

Read-only code review and aggregate analytics; no source code changes and no new build/tests were required. The prior 33692b1 candidate checks remain separate evidence. We cannot infer Joshua's server load, customer-wide load, exact throttling policy, or whether a specific burst came from map playback, export, probes or another client. HTTP 503 alone does not establish overload; HTTP 429 establishes throttling at the responding service.

References: [Cloudflare metrics query](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/), [Cache API locality and lack of tiered caching](https://developers.cloudflare.com/workers/reference/how-the-cache-works/), [Worker subrequests and limits](https://developers.cloudflare.com/workers/platform/limits/). Use actual account-supported capabilities when implementing; do not enable an unrelated paid service automatically.
