# WeatherPower delivery capacity and commercial economics

Phase 2B, December 30, 2026. Baseline main `fbc1fc2` plus preserved uncommitted Phase 1/2A work. This is evidence supporting [PEI-2.4 in the authoritative roadmap](product-roadmap.md), not a separate backlog. No deployment, build, provider activation, purchase, commit or push occurred.

## Executive assessment

The delivery architecture is commercially sensible for a controlled alpha: device reuse, edge caching, globally coordinated identical-request coalescing, a persistent bounded cache and provider-wide backoff. It does **not** establish nationwide capacity. A geographically dispersed storm burst can exceed the single gateway's cold-fetch budget well before Worker request charges become expensive. The shared cache is a working set, not a guarantee of one upstream fetch per tile globally forever.

The actual current radar bill and post-protection cache hit ratio remain **unknown**. The existing Cloudflare session returned 401 on the read-only aggregate queries at `2026-12-30T22:20:58.992Z`; subsequent deployment/subscription reads returned 429. No retry storm or authentication refresh was attempted. The diagnostic token was unavailable. This is management API access evidence, **not** WeatherPower rate limiting. Prior deployment identity remains historical evidence, not a fresh readback.

The expected-workload model estimates $5/month at 1,000 MAU, $14.53 at 10,000, and $572.17 at 100,000, assuming the account's included allowances are available. These are radar-only planning estimates. The latter two workloads exceed the configured burst budget and cannot be presented as supported service at those prices. Heavy-use, low-overlap demand is materially more expensive and exceeds protection limits even at small cohorts. No capacity claim should be based solely on MAU or the one-time API purchase.

## Evidence and telemetry

| Category | Evidence | Interpretation |
| --- | --- | --- |
| Current code | Worker services, canonical cache routes, app provider/controller, native source and export plumbing | Architecture inspected; not production behavior verification |
| Live read-only attempt | `builds/phase2b-usage.json`; reproducible `scripts/weatherpower-usage-readonly.mjs` | No usable current usage/CPU/billing data obtained; 401/429 management API responses; no probe token |
| Historical adaptive estimates | [Traffic audit](weatherpower-traffic-audit.md), Dec 29 16:01:18Z–Dec 30 16:01:18Z | 16,019 Worker invocations across all features; 12,570 render-host subrequests: 6,299 HTTP 200, 2,912 429, 3,359 503; 126,268,396 render response bytes. Predates current protection evidence; cannot quantify present relief |
| Historical redirect evidence | Same audit: 13,294 front-door HTTP 307; sample intervals 1.012–1.029 | Redirect and render hops are not distinct tiles/users. Do not add them and call the result unique radar loads |
| Historical severe minute | 1,738 render requests, 1,233 HTTP 429 | Demonstrates why protection was needed; not a post-fix peak measurement |
| Actual local gateway tests | 1,000 concurrent identical requests → one mocked fetch; 32 distinct 50 KB bodies plus 8,000 warm requests → 32 fetches | Tests real gateway code/SQLite under workerd. Reuse/coalescing evidence, not 1,000 concurrent real devices or a latency SLA |
| Calculated simulations | [Results](data/weatherpower-capacity/simulations.json), five cold/warm workflows | Deterministic cache identities/events; no network, provider or infrastructure load |
| Calculated costs | [All 21 capacity rows](data/weatherpower-capacity/capacity.csv), [84 economics rows](data/weatherpower-capacity/economics.csv), [readable tables](data/weatherpower-capacity/tables.md) | Editable hypothetical inputs, not invoices or measured throughput |

Available metrics must not be conflated:

| Metric | Existing/current visibility | Remaining limitation |
| --- | --- | --- |
| Total radar requests | Edge response `x-omni-cache-hit`; app/public routes identifiable in code | All-Worker GraphQL totals are not radar totals. Need authorized filtered request aggregates |
| Unique tiles | Cache entry count is current retained entries | No historical unique-request metric; do not treat cache size or upstream attempts as unique tiles |
| Upstream work | Persisted `upstream-attempt` counts every HTTP hop; `upstream-status-*`, network error, daily count; cold log includes status/bytes/duration | Authenticated snapshot/deltas unavailable here; redirects included; existing counters are not reset per reporting window |
| Cache/coalescing | Persisted `shared-hit`, `coalesced`; edge hit headers; current cache entries/bytes | Global edge hit rate unknown. Sample matching-window deltas; do not combine process counters and all-time counters as one ratio |
| Requests avoided | Shared-hit + coalesced deltas describe gateway reuse | Not all app/device/edge avoidance and not unique successful tiles; coalesced requests may share a failed result |
| Latency | Cold log duration includes queue, redirects, network, body validation/storage | Not pure provider network latency or end-to-end device/render latency. Need client/edge timing aggregates and p50/p95 before a service claim |
| Product/frame age | New fixed-cardinality `product:kind:frameAge` process aggregates and cold log dimensions | Counts gateway arrivals only, resets on actor reconstruction; site/coordinates/URLs deliberately omitted; accumulated QPE still marked delayed in product metadata |
| CPU/DO usage | Billing/GraphQL could supply authenticated account aggregates; SQL operations inspectable | CPU, billed SQL reads/writes, DO wall-clock duration and actual plan remain unmeasured |
| Bytes | Cold log body bytes; historical render bytes | Redirect bodies, protocol overhead, edge/client/cache transfer and basemap traffic are distinct |

Local-only instrumentation adds `processDiagnostics` to the already authenticated `/internal/weatherpower/gateway-stats` response: instance start, requests/completions, cumulative/max gateway latency, storage/runtime exception count, and bounded product/kind/age counts. It uses no timers, durable writes or per-user records. Counters reset on reconstruction and are not billing telemetry. Stats calls do not contact WeatherPower. Existing secret separation is retained. There is no new public diagnostic route, location logging, URL logging or credential output. Deployment requires separate authorization.

## Request lifecycle and products

| Product | App selection / Worker identity | WeatherPower resource | Scientific constraints |
| --- | --- | --- | --- |
| National base | `ReflectivityAtLowestAltitude` | MRMS `reflectivity` history; frame-key PNG | dBZ; not a local radar tilt |
| National composite | `MergedReflectivityQCComposite` | MRMS `composite` | dBZ; distinct vertical composite quantity |
| Echo tops | `EchoTop_18` | MRMS `echotop` | 18 dBZ threshold; kft above MSL |
| Rain rate | `PrecipRate` | MRMS `rainrate` | in/hr; not an accumulation |
| Rain totals | `MultiSensor_QPE_01/03/06/12/24/48/72H_Pass2` | MRMS `rain`, explicit `window` | Delayed hourly Pass2 analyses, inches; sparse histories are expected |
| Hail | `MESH_Max_30min` | MRMS `hail&window=30` | 30-minute radar estimate, inches; reject default 24-hour product |
| Local reflectivity | App/Worker N0B; normalized three-character radar site | radar N0B | dBZ, scan-specific identity |
| Local radial velocity | App N0U → Worker/provider N0G | radar N0G | Signed knots, base radial velocity, not storm-relative velocity |
| Catalog/sounding diagnostics | Authorized internal probes only | products / sounding | Share provider budget/cache; not normal map polling; sounding coordinates never logged by new metrics |

Code references: `app/lib/maps/radar/providers/{mrms,level3}.ts`, `app/lib/maps/useRadarController.ts`, `components/maps/RadarRasterSources.tsx`, `omniwx-api/src/index.ts`, `omniwx-api/src/services/weatherPower{Mrms,Level3,Gateway,GatewayClient}.ts`. All inspected production WeatherPower entry points default to `protectedWeatherPowerFetch`. Tests can explicitly inject mocks. No app WeatherPower key/direct authenticated provider fetch was found in these paths. WeatherPower service wrappers construct authenticated requests within the Worker; the gateway supplies its own Worker-secret key. Binding absence fails closed.

1. Foreground/focused Maps requests selected history; controller refreshes at 60 seconds, suppresses overlapping history fetches, and drops cancelled selections. App history caches are bounded (12 MRMS selections, 8 local selections), 60-second default TTL, with per-selection in-flight sharing. MRMS caches separate product/duration/policy; local separates site/product/duration.
2. Timeline responses produce stable frame-specific public Worker URLs. MapLibre requests visible XYZ tiles, up to product max zoom (national 14, local 16). Stable source identities deduplicate active/preloaded templates; animation promotes sources without remounting. Up to one speculative warm frame while playing. No camera or gesture code changed.
3. Worker validates product/frame/date/XYZ and constructs canonical edge keys, excluding arbitrary host/query details. MRMS keys separate accumulation window and hail scope; local keys normalize K-prefixed sites and uppercase products. Tile identity does not depend on selected history duration. Authentication values are absent from public and internal cache keys. URL query ordering is normalized at gateway.
4. Edge miss routes to the environment's single named `provider-budget-v1` Durable Object. Its persistent cache is shared across edge locations; Cache API itself is POP-local. Pending identical keys coalesce; per-key negative responses and global cooldown prevent repeated failures. Admission limits apply to cold work, not warm hits or a daily user quota.
5. Upstream requests use the provider front door and manually validated matching-path redirects. Every HTTP hop consumes the shared rate budget. Normal calls and diagnostics use consistent front-door paths. Direct-render/path aliases would be separate gateway keys, but no normal-caller alias fragmentation was found; changing hosts without provider confirmation is not justified.
6. PNG signature/size and JSON syntax validation precede shared-cache storage; product/history schema and timestamps are checked by public services. Invalid frames cannot become a different product. PNG validation is not a full decode/CRC/alpha-content guarantee; image-decoder/transparent-tile acceptance remains a device/provider check.
7. Selected time, source and attribution survive rendering/export. `maps.tsx` includes `Data: WeatherPower` in normal/record mode and passes attribution to native export. Background interactive polling/raster playback is stopped; explicitly requested native export continues separately, with existing bounds/backoff. A history already in flight may complete and fill its shared cache after navigation; it cannot overwrite a cancelled selection.

### Cache and freshness contract

| Layer/resource | Lifetime and bounds | Implication |
| --- | --- | --- |
| Device/MapLibre imagery | Native renderer/HTTP cache behavior plus stable immutable URLs | Actual cache size, eviction and OS memory pressure are unmeasured. Do not assume a fixed global hit rate |
| App history | 60s default; bounded selections; newest-frame freshness checked | Repeated animation does not refetch history per frame |
| MRMS edge history | 60s fresh +120s SWR; generic SWR retains historical fallback if physically retained | App rejects newest frames older than 90min for ordinary MRMS, 180min for delayed QPE; historical timestamps stay visible. This is an availability policy, not a claim that a 89-minute-old image is current |
| Local edge history | 60s; newest scan no older than 30min; no old-history fallback | Empty/stale/mismatched histories unavailable |
| MRMS edge tile | 365 days HTTP caching, immutable validated frame key | Public request validity limits frame age to 24h before lookup. Cached immutable content is not “latest” weather |
| Local edge tile | 24h | Public request validity limits scan age to six hours before lookup |
| Shared gateway | Tile 24h, history60s, diagnostic5min; 512MiB **or** 20,000 rows LRU | At assumed 50KB/tile, about 10,737 tiles before byte pressure, fewer with metadata/large tiles; eviction/restart-failure/expiry can require another upstream fetch |
| Failure/backoff | Per-key failures capped at 2,000; global persisted cooldown; Retry-After respected | HTTP429 default60s; 5xx15s; auth/payment300s; timeout/network15s. Cached tiles remain usable under cooldown |

Repeated immutable tile requests generate no new provider work while a usable device/edge/shared copy or in-flight request exists. They **can** generate new work after cache eviction/expiry, on a separate environment/namespace, or for a genuinely different frame/product/XYZ. Zoom/pan and product switching create legitimately different tiles. No timestamp cache-buster or credentials-driven fragmentation was found in current normal radar requests. Metadata history durations intentionally differ; blindly replacing short histories with maximum-history responses would alter contracts and load.

RainViewer remains the existing automatic national-reflectivity fallback, with its own source label. Explicit MRMS specialty failures do not become mislabeled reflectivity. Local IEM fallback requires actual scan time and the same selected quantity; velocity cannot silently become storm-relative velocity. CC/ZDR remain disabled, rotation deferred, and owned ingestion paused.

## Focused corrections

| Finding | Before | Local correction | Evidence |
| --- | --- | --- | --- |
| LRU write amplification | Every shared hit updated tile row plus indexed recency, as well as the persisted hit counter | Update recency at most once per minute per tile; exact expiry and content unchanged; approximate one-minute eviction order | Regression: ten repeated hits leave timestamp/expiry unchanged; >60s-old recency is refreshed; one upstream call |
| Cache/control exception handling | Unhandled storage read exception escaped the gateway method | Controlled 503/no-store/Retry-After15; never bypass pacing or expose exception text | Injected SQL read failure → 503, zero provider calls, diagnostic increment |
| Diagnostic blind spots | No bounded process request/latency/product/age aggregates | In-memory fixed-cardinality dimensions and lifecycle-delimited totals, available only through existing authorized stats; cold logs add product/age buckets | Tests classify local/MRMS and unknown values without leaking keys/sites/raw values |

These fixes do not increase provider limits, reduce resolution/history or change app functionality. They preserve the Phase 1/2A dirty tree. They are **implemented locally, acceptance pending**, not deployed. Persisted hit counters still write; we did not trade exact persisted protection accounting for an unmeasured broad rewrite.

## Reproducible workload and cost model

Run from the repository root:

```text
node scripts/weatherpower-capacity.mjs docs/data/weatherpower-capacity
node --test scripts/weatherpower-capacity.test.mjs
```

Optional third argument supplies an alternate assumptions JSON. The default editable file is `scripts/weatherpower-capacity-assumptions.json`; output includes the assumptions snapshot, 21 capacity rows, 84 subscription rows, ten cold/warm simulations and readable tables. No network is used. Read-only telemetry is a separate explicit command in WSL: `node scripts/weatherpower-usage-readonly.mjs <output-json-path>`; it reads the existing local Wrangler session, never refreshes credentials, and never calls WeatherPower. A probe token, if already supplied by the authorized runtime, is used only for gateway stats; never paste it into arguments/files/chat.

### Session simulations

The simulated tile key includes geography/product/view/immutable frame/XYZ index. A time slot models simultaneous arrivals; responses complete between slots, enabling shared cache reuse and edge fill. Multiple rounds shift the playlist by one new frame. No wall-clock SLA, provider delay, admission queue or rejection behavior is inferred from this logical model; real gateway tests separately cover pacing/deadline/backoff.

| Scenario | Inputs | Cold origin tiles | Shared-cache warm origin tiles | Cold Worker tile demand | Cold reduction versus Worker arrivals |
| --- | --- | ---: | ---: | ---: | ---: |
| A casual | 1 user,15 frames,8 tiles,2 loops | 120 | 0 | 120 | 0% (another120 logical views reuse device cache) |
| B enthusiast | 1 user,30 frames,3 products,2 views,8 tiles,3 loops,2 rounds | 1,488 | 0 | 1,488 | 0% (7,152 device reuses) |
| C heavy | 1 user,45 frames,5 products,4 views,12 tiles,4 loops,3 rounds; deliberately discard device cache between slots | 11,280 | 11,280 | 129,600 | 91.30% |
| D concentrated storm | 1,000 users,one region,8 POPs,15 frames,8 tiles,2 loops,2 rounds | 128 | 0 | 128,000 | 99.90% |
| E distributed | 1,000 users,100 regions,30 POPs,15 frames,2 products,2 views,8 tiles,2 loops | 48,000 | 48,000 | 480,000 | 90.00% |

Warm means initially primed **shared** cache, new device/edge caches. C/E working sets exceed capacity; sequential replay evicts retained items before reuse, so prewarming does not improve those cases. This is a useful worst-case LRU demonstration, not a claim all distributed workloads thrash. D can still flood gateway ingress with coalesced arrivals; coalescing saves upstream work but does not make the DO infinitely concurrent. E's cold slots exceed real admission limits; its origin count is logical work required, not completed production requests. Cache lifetimes do not expire inside these short sessions; monthly models treat hit ratios independently.

### Editable monthly assumptions

“Conservative” means a conservative demand/adoption forecast (light usage), **not** a worst-case upper cost bound. Expected is a planning midpoint, not observed behavior. Heavy is an offered-demand stress envelope with degraded overlap.

| Input | Conservative | Expected | Heavy |
| --- | ---: | ---: | ---: |
| DAU / MAU | 15% | 30% | 50% |
| Sessions / DAU / day | 1 | 2 | 4 |
| Logical tile views / session | 120 | 480 | 1,800 |
| Device hit fraction | 60% | 65% | 50% |
| Edge hit fraction of device misses | 90% | 85% | 65% |
| Shared hit fraction of edge misses | 95% | 80% | 50% |
| History requests / session after device reuse | 2 | 6 | 24 |
| History edge / shared hits | 90% /90% | 85% /80% | 70% /60% |
| Peak concurrent / DAU | 5% | 10% | 25% |
| Daily demand within busiest ten minutes | 10% | 20% | 30% |

Common assumptions: 30 days, 50 KB average PNG, 12 KB history, 5 ms Worker CPU/request, two HTTP hops/cold resource, one second total cold-resource service time. These are editable, not sampled distributions. Native export is included in logical tile demand, not separately billed; prolonged repeated exports or basemap requests require separate adjustment. The 50 KB size is illustrative and broadly consistent with historical representative samples, not a measured fleet mean.

Calculated tile-origin avoidance relative to Worker tile arrivals is 99.5% / 97% / 82.5% for conservative / expected / heavy assumptions. These percentages follow directly from the chosen edge/shared hit fractions; they are not measured provider relief. Actual local gateway evidence is narrower: 999 of 1,000 identical requests coalesced, and 8,000 subsequent requests reused the 32-tile cache. No live before/after relief percentage is available.

SQL planning envelope: 30 rows read/DO request,3 rows written/shared hit,40 rows written/cold miss including controls/leases/attempts/cache/index/cleanup work. These are **not measured billed operations**; pacing loops, failed responses, eviction, indexes and retention can change them. New instrumentation does not count billing rows. Storage placeholder0.6GB allows some metadata/index overhead; true disk storage is unknown. Duration is conservatively one always-active128MB actor for30days =331,776GB-s, shared across concurrent requests, not multiplied by users. Other environments/objects are excluded.

Formulas (daily except where stated):

```text
DAU = MAU × daily-active fraction
sessions = DAU × sessions/day
logical tiles = sessions × tiles/session
Worker tiles = logical tiles × (1 − device hit)
DO tiles = Worker tiles × (1 − edge hit)
cold tiles = DO tiles × (1 − shared hit)
histories = sessions × history requests/session
DO histories / cold histories apply their separate hit fractions
Worker requests = Worker tiles + histories
DO requests = DO tiles + DO histories
upstream HTTP hops = (cold tiles + cold histories) × hops/resource
burst hops/s = daily hops × busiest-window fraction / 600
estimated cold service ceiling = min(16 / hops/resource, 8 / service seconds)
monthly CPU = Worker requests × 30 × CPU ms/request
client bytes = (Worker tiles × PNG bytes + histories × history bytes) × 30
shared tile capacity = min(20,000, floor(512MiB / PNG bytes))
cache turnover diagnostic = min(24h, 24h × tile capacity / daily cold tiles)
```

Turnover is a pressure diagnostic, not a model of unique working-set distribution; misses may themselves be refetches. Hit rates should be reduced in sensitivity runs when this pressure appears. Under default two-hop/one-second assumptions, cold capacity is at most eight resources/s, with128 pending jobs,3s admission wait,10s total deadline. Provider policy may be lower; configured limits are not an allowance. Monthly modeled counts can exceed achievable throughput; these rows are flagged in CSV. The reported peak concurrent users and request burst are separate planning assumptions, not an assertion of a measured per-user arrival distribution.

### Pricing basis

Authoritative pages checked December 30,2026: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/). Actual account tier, remaining shared allocations and negotiated pricing were not verified.

Standard Workers Paid assumption: $5 account minimum;10million requests and30million CPU-ms included; excess $0.30/million requests and $0.02/million CPU-ms; no Worker egress surcharge. DO assumption:1million requests and400,000GB-s included; excess $0.15/million requests and$12.50/million GB-s, rounded per documented compute billing units. SQLite includes25billion reads,50million writes,5GB-month; excess $0.001/million reads,$1/million writes,$0.20/GB-month. Deletes/index writes matter. The single DO's documented1,000requests/s soft limit is not a benchmark for this blob/SQL workload. Free-plan daily request/SQL limits are unsuitable assumptions for broad public service.

Costs allocate the entire $5 minimum to radar and assume included allocations are available. `costAllowancesConsumedUsd` separately models those allocations already used by other app workloads; it is a sensitivity case, not an upper bound on all real costs. If the account already pays the minimum, incremental radar cost may exclude that $5. Bandwidth totals are still reported even though Worker egress has no separate charge. CDN/base-map licensing, other provider/Worker routes and any fallback traffic costs are excluded.

| MAU | Conservative radar/mo | Expected radar/mo | Heavy offered-demand/mo |
| ---: | ---: | ---: | ---: |
| 100 | $5.00 | $5.00 | $5.15 |
| 500 | $5.00 | $5.00 | $170.86 |
| 1,000 | $5.00 | $5.00 | $390.47 |
| 5,000 | $5.00 | $7.96 | $2,146.88 |
| 10,000 | $5.00 | $14.53 | $4,342.51 |
| 50,000 | $6.05 | $261.79 | $21,911.08 |
| 100,000 | $10.70 | $572.17 | $43,895.91 |

These are demand-cost calculations, not quotes or promises. Heavy rows exceed current peak admission capacity at every listed tier; expected rows exceed it from10,000MAU. SQL-write assumptions dominate high-volume costs. Actual throttling would reduce completed upstream/cache writes while causing failed/retried user work, so those counterfactual prices are **not** predictions of invoices on an overloaded gateway.

Expected radar cost/MAU/month: $0.0500,$0.0100,$0.0050,$0.00159,$0.00145,$0.00524,$0.00572 respectively. At1,000/10,000/100,000MAU the consumed-allowances sensitivities are $23.92/$79.90/$639.95. All demand, CPU, bandwidth, DO/SQL and cache ratios for every tier/profile are in the linked CSV/tables; no field is silently measured.

### Subscription economics

$5.99/month at2%,5%,10%,15% conversion; never equate MAU with subscribers. Use an illustrative15% marketplace deduction, consistent with Google's published automatically renewing subscription category, not a verified OMNIwx settlement rate. Regional/program/payment terms may differ. [Google service fees](https://support.google.com/paymentscenter/answer/112622?hl=en).

```text
subscribers = MAU × conversion
gross = subscribers × $5.99
illustrative store deduction = gross × 15%
remaining = gross − store deduction − modeled radar infrastructure
radar cost/subscriber = modeled radar infrastructure / subscribers
```

At1,000MAU/2% conversion:20 subscribers,$119.80 gross,$17.97 deduction,$5 expected radar,$96.83 remainder; radar$0.25/subscriber. At10,000/5%:500 subscribers,$2,995 gross,$449.25 deduction,$14.53 radar,$2,531.22 remainder. At100,000/10%:10,000 subscribers,$59,900 gross,$8,985 deduction,$572.17 radar,$50,342.83 remainder, subject to the unmet capacity assumptions. At1,000 heavy/2%, the hypothetical remainder is negative (about−$288.64). This is why low-overlap heavy workloads cannot be ignored in Free/Plus economics.

The [84-row economics file](data/weatherpower-capacity/economics.csv) includes all seven tiers, three workloads and four conversions, per-MAU/subscriber costs, and both allowance cases. This is **not total profitability**. Open-Meteo, maps/fallback providers, legal,tax,insurance,marketing,support,refunds,development,analytics and other operating costs remain separate. WeatherPower's reported$120 purchase is a sunk acquisition cost, not a new monthly charge. Incremental WeatherPower pricing is **unknown pending contract confirmation**, not assumed zero at arbitrary scale.

## Optimization and scale decisions

| Classification | Action and reason |
| --- | --- |
| Implement immediately — done locally | One-minute LRU touches; controlled storage-failure response; bounded aggregate diagnostics; reproducible model and regression coverage |
| Implement before public release | Obtain authorized telemetry/billing access; sample matching-window edge/shared/cold/429/latency/SQL deltas during normal cohorts; verify provider sustained/burst/redirect policy and immutable retention; test real native cache/device lifecycle/export; assess freshness thresholds during outage |
| Implement before public release | Validate single-gateway ingress and queue behavior on an isolated mock staging target, including synchronized new frames and mixed-region cold tiles. No uncontrolled production/provider load. Establish alerts from existing aggregate logging where authorized |
| Implement when usage justifies | Reduce residual per-hit metric SQL writes via bounded batches only after measured write costs and lifecycle loss semantics; combine mutable metadata only with explicit product/duration contracts; evaluate provider-approved direct render routing to avoid a redirect hop |
| Implement when usage justifies | Larger/shared immutable storage or tiered delivery if eviction/refetch data justifies it. Any sharding must retain one coherent provider-wide admission budget; blindly sharding the current gateway multiplies provider exposure |
| Unnecessary at current scale | Per-user daily radar quotas, speculative global cache warming, polling every animation frame, new infrastructure platform, more aggressive all-history prefetch, restarting owned ingestion |

Existing bounded prefetch, stable raster keys, device history deduplication, background gating, canonical edge keys, backoff and immutable lifetimes are retained. Enlarging TTL alone cannot fix LRU working-set pressure. Global warming can create many never-viewed tiles and consume the provider budget; prefer demand-driven fill. Moving to direct render may halve hop demand but requires verified support and still does not remove bandwidth/concurrency constraints.

**1,000 MAU:** real code proves identical-key coalescing and bounded mixed-tile reuse; expected model burst 2.088 hops/s, below 16, with assumed cache overlap. This supports a measured pilot, not a fleet acceptance claim. Heavy 1,000-MAU demand is unsupported.

**10,000 MAU:** expected burst 20.88 hops/s exceeds 16 and cold demand 10.44 resources/s exceeds eight at one-second latency. Expected cold tiles 30,240/day exceed the nominal 10,737-tile cache; turnover diagnostic ~8.52 hours. Need live cache/latency/SQL measurements, provider capacity agreement, and evidence-backed reuse/hop/capacity improvements before advertising support. Raising limits alone is not recommended.

**100,000 MAU:** expected burst 208.8 hops/s, DO burst 522 requests/s, and cold demand 104.4 resources/s; working set pressure is far above the current cache. Demand assumptions, cache delivery topology and global provider coordination must be validated and redesigned as justified. Heavy demand also exceeds the DO ingress soft limit. No credible 100,000-user claim follows from this alpha architecture without representative staged tests and contractual provider capacity.

The first bottleneck is likely cold tile admission/provider latency during synchronized frames, followed by shared-cache eviction and single-actor SQL/blob throughput. Depending on geography/edge effectiveness, ingress or SQL cost could precede provider bandwidth. We cannot rank them definitively without production measurements.

## Resilience and verification

Full application suite: **138/138** (+7 from Phase2A131). Full Worker suite: **144/144** (+6 from138), final clean exit26.30s; separate unit command **17/17** (already included in144). App and Worker TypeScript and app lint pass. Existing cache contracts, provider fallback, frame identity, stale histories, source lifecycle, scientific integrity and Phase2A tests remain included. The first Worker run also passed144, but its shell wrapper returned an empty exit-variable error; a clean full rerun established exit0. No native code changed in Phase2B; Phase2A Kotlin evidence remains historical for the same native sources. No fresh AAB or remote CI run.

| Failure / contract | Automated evidence |
| --- | --- |
| Provider503/outage | New gateway test: cold503 becomes bounded502/cooldown; different cold product denied; retained tile still200 |
| Slow response | Real10-second abort deadline with mock upstream; controlled503, no provider network |
| 429 | Existing persisted global cooldown, long numeric/date Retry-After, cached-data availability and reconstruction tests |
| Missing frame404 | Existing negative-cache repeat test: one provider call; no fabricated image |
| Invalid tile | New wrong-signature body test: negative-cached502; another product can succeed. Existing service signature rejection retained; full PNG decoding not claimed |
| Partial product availability | Existing product/site/unit mismatches rejected; independent available product remains usable; CC/ZDR gates unchanged |
| Expired imagery | App/Worker history freshness and frame-calendar/retention tests retained; cache expiry refetch test retained |
| Cache failure | New injected SQL read error: no provider bypass,503Retry-After15, no exception leakage |
| Duplicates | Real gateway1,000 same-key and32-tile/8,000 warm tests; client history in-flight sharing; deterministic distributed simulation |
| Attribution/fallback | Existing export-attribution, exact scan/quantity, IEM velocity separation and source lifecycle tests; device acceptance still required |

Production acceptance still requires separately authorized deployment, matching-window authenticated telemetry, confirmed account pricing/allowances, ordinary cohorts across POPs, p50/p95 render and response latency, provider429/5xx/cooldown rates, SQL/CPU billing samples, and retained-cache turnover. Physical device checks: cold/warm playback, pan/zoom/product switch, foreground/background/resume, network loss/recovery, unavailable/stale source labels, attribution in every view/export, screen-lock export and memory-pressure behavior. Preserve earlier user acceptance; do not claim it validates this unshipped Worker instrumentation or the Phase1/2A binary.

## Provider clarification and next phase

Questions to confirm before public scaling (not sent): permitted sustained/burst HTTP rates and concurrent renders; whether redirect hops count; supported direct-render host/auth semantics; immutable frame retention and corrections/versioning; preferred history cadence; shared cache/CDN retention limits; expected429Retry-After semantics; geographic coverage/outage support; applicability of the one-time license to tens of thousands of free/paid users and commercial exports, including any fair-use or future service fees. Existing display/caching/export permission is retained; it is not throughput evidence.

Recommended **Phase2C**: bounded Open-Meteo Professional readiness under PEI-2.3/2.5 and PEI-5.1. Inventory forecast,astronomy,AQ,marine,widget/Auto and direct/free calls; verify purchased customer endpoints/credential isolation and account quotas; test UTC field joins, null/unit/provenance consistency, cache/rate-limit behavior and fixture-vs-live marine gates; model its costs separately. Activation/migration/deployment remain subject to explicit scope approval. Do not start new radar products, terrain, Briefing/Discovery, subscriptions or notifications as part of this follow-on audit.


## Phase2D.1 read-only telemetry update

December30 around23:36UTC: WSL OAuth analytics access now works; no authentication refresh or provider load test was needed. Deployment metadata confirms `6237b500-17e2-482d-a9dc-d35704b343a1` remains production. Two-hour window:238 Worker requests,436 subrequests,no WeatherPower host rows. Twenty-four-hour adaptive total about13,696 Worker requests, including1,748 client-disconnected; current version has six renderer200 responses plus six307 redirect hops. Earlier versions account for the historical429/503 rows. This quiet sample is not active-playback, provider-origin-render or fleet capacity proof.

Worker CPU rawP50=1,177/P99=17,379; account-wide DO11 requests,7,797 response bytes,rawCPU46,083. Dataset unit confirmation is required before converting/pricing those CPU values. No legacy storage rows does not establish zero SQLite cost; SQL query/schema unavailable. Billing read403 means account tier/current charges remain unverified. Production secret-name inspection shows no diagnostic-token binding, so gateway shared-hit/upstream/SQL counters remain unavailable. The Phase2B dimensions/process instrumentation is local and unshipped.

[Phase2D.1 full evidence, combined model and rollout](openmeteo-commercial-readiness.md#phase-2d1--development-preparation-consumption-optimization-and-rollout-gates). Raw sanitized account aggregates remain ignored under builds, not committed. Do not raise WeatherPower limits or resume owned ingestion based on this sample.
