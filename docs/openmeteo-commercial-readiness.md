# Open-Meteo Professional integration and commercial readiness

**Latest evidence, December31 UTC:** owner confirms USD; formal model now uses99USD/month. Supplied18-request verification returned18×502 and no marine contracts. Commercial activation is still unverified. See the latest follow-up below; earlier currency/key-availability findings are historical.

Phase 2C implementation evidence, December 30, 2026. The enhancement backlog remains [product-roadmap.md](product-roadmap.md); this is a provider engineering report, not a second roadmap.

## Outcome and evidence boundaries

Commercial routing is implemented locally for the existing Worker consumers. Android Auto and historical day context now call fixed Worker routes. Seven-day marine preparation uses separate marine and atmospheric requests joined by UTC valid time. Production configuration, infrastructure, provider activation, app version, AAB, commits and remote branches have not been changed.

The owner confirmed **5 million API calls/month** during this phase. Professional purchase is owner-reported. Price, billing quantity, billing anniversary, key entitlement and actual account usage have not been independently verified. No Open-Meteo key was present by binding-name inspection in the process environment or known local development files. The read-only verification command stopped before network access. No offshore, Great Lakes or inland result is represented as live verification.

Production subscription use is **not established**. The previously inspected code used public forecast/AQ/archive/geocoding/marine hosts and direct mobile archive/Auto requests. Local changes do not prove what an undeployed production Worker is doing. Existing installed versions retain their old direct requests until a coordinated app update. Current Cloudflare authentication/telemetry remains an outstanding Phase 2B gate.

## Provider access and terms

The pricing and API documentation describe Professional access to forecast, marine, air quality, elevation, geocoding and archive. Standard is insufficient for archive; the router requires `OPEN_METEO_PLAN=professional` there. Existing model selections remain best-match, GFS, ECMWF and ICON; model-specific field/region availability still requires bounded authenticated acceptance. No ensemble, climate projection, satellite or terrain feature is activated. See [pricing](https://open-meteo.com/en/pricing), [forecast documentation](https://open-meteo.com/en/docs), [marine schema](https://github.com/open-meteo/open-meteo/blob/main/openapi/marine.yml), [air-quality schema](https://github.com/open-meteo/open-meteo/blob/main/openapi/air-quality.yml) and [geocoding documentation](https://open-meteo.com/en/docs/geocoding-api).

Customer allowances count weighted calls, not HTTP requests. Per location: `max(1, variables / 10 * max(1, days / 14))`; sum locations, count selected models and repeated variables in separate temporal groups. The 5M plan documents two concurrently processing requests, distinct from the 256 pending-request limit. Customer accounts have a subscription-anniversary monthly reset rather than the free API's daily quota. `x-api-key` is supported; `X-RateLimit-Cost` is the measured request weight. Concurrency can return 429 and quota exhaustion 403. No automatic retries or public fallback occur. [Provider rate-limit specification](https://raw.githubusercontent.com/open-meteo/open-meteo/main/docs/api-rate-limiting.md).

The marketing pricing page describes fixed pricing and lenient overages, while the technical limit specification describes quota rejection. Confirm actual account behavior with the owner/provider; code handles rejection rather than assuming unlimited service. The invoice amount/currency and upgrade pricing remain unknown.

Data is CC BY 4.0, permitting attributed reuse and adaptation, including cached display; API access/account rights remain subscription-bound and credentials must not be shared. Retain Open-Meteo credit, links and applicable upstream attribution. This is not permission to resell credentials or offer an unrestricted provider proxy. Confirm any additional account-specific distribution terms and keep the published privacy inventory aligned. [Open-Meteo terms](https://open-meteo.com/en/terms).

## Endpoint and consumer inventory

Inventory method: tracked source search plus current app, components, native, Worker, shared and scripts directories; inspected URL builders, transport calls and consuming hooks. Tests, fixture source links, educational text and historical documentation are not runtime API calls. All Worker builders below are in `omniwx-api/src/index.ts` unless another path is given. Their public URL literals are logical endpoint identifiers intercepted by the lexical `openMeteoAwareFetch` import; they do not bypass commercial routing. All rows are **migrated locally; authenticated provider/device acceptance pending** unless marked dormant.

Host mapping (fixed allowlist; no user-selectable base URL):

| Family | Old/public identifier | Commercial destination | Paths |
| --- | --- | --- | --- |
| Forecast/models | `api.open-meteo.com` | `customer-api.open-meteo.com` | `/v1/forecast`, `/v1/gfs`, `/v1/ecmwf`, `/v1/dwd-icon` |
| Marine | `marine-api.open-meteo.com` | `customer-marine-api.open-meteo.com` | `/v1/marine` |
| Air quality | `air-quality-api.open-meteo.com` | `customer-air-quality-api.open-meteo.com` | `/v1/air-quality` |
| Archive/reanalysis | `archive-api.open-meteo.com` | `customer-archive-api.open-meteo.com` | `/v1/archive` |
| Location search | `geocoding-api.open-meteo.com` | `customer-geocoding-api.open-meteo.com` | `/v1/search` |
| Elevation | `api.open-meteo.com` | `customer-api.open-meteo.com` | `/v1/elevation`; allowed internally, no new client route/feature |

TTL below describes existing outer response caches. Central raw caches add 120 seconds for forecast, 300 seconds marine/AQ, 24 hours archive/geocoding. Edge caches are POP-local; they do not guarantee one upstream request globally. Screen load, location change and explicit refresh are event-driven unless noted. TTL is not a periodic polling rate. Existing stale windows/headers remain; a cache fetch time is not a model issue time.

| Consumer and source evidence | Inputs / period and units | Cache / refresh and commercial usage |
| --- | --- | --- |
| Land/Hourly/Almanac forecasts, activities, forecast model comparison: `app/lib/openmeteo/hooks.ts:fetchForecastFromApi`, `api.ts:fetchOpenMeteoForecast`; Worker `buildOmHourlyUpstream` | 13 hourly +16 daily variables: temperature/apparent/dew/RH/cloud/precipitation probability/visibility/pressure/wind/gust/direction/weather/UV; daily extrema, sunrise/set and durations. Days/model/units bounded. Forecast/model hosts above. | Shared hook cache and in-flight requests, 4 min; Worker 10 min +6 h stale. 2.9 weighted calls per cold point for full 29-field <=14-day selection; each comparison model separate. Units/location/model remain in identity. |
| Current/land fallback and Home: `app/lib/weather/hooks.ts`; Worker `toOpenMeteoUrlCurrentSingle`, `toOpenMeteoUrlCurrentFallback`, `toOpenMeteoHazardsUrl` | Current 10 +daily max/min +hourly temperature/visibility; fallback hourly temperature/RH/dew/cloud/pressure/weather/wind/visibility/precipitation; hazards 10 fields. 1-2 days, explicit temperature/wind/precip units. | Current 3 min +30 min stale; Home/other outer routes retain their TTL. Cold selected-variable weight 1-1.4 per point, not one per displayed card. NWS wording/source preserved; model fallback remains labeled. |
| Batch current, Home saved previews: `toOpenMeteoUrlCurrentFallbackMulti`, `buildFavoritePreviewBatchUpstream`, `buildHomeSummaryCacheKey`; Home tabs | Hourly 10 fields day1 fallback; favorite hourly weather +3 daily weather/temp fields; coordinate batches. | Shared response caches, cache identity by coordinates/units; event-driven saved-location views. Every location counts, even inside a single HTTP request. |
| Astronomy detail and Sky Score: `app/lib/astro/locationAstro.ts`; `/api/astro/location`, `buildAstroInspectPayload`, `fetchAerosolSnapshot` | Clouds total/layers, visibility, wind/gust, RH, precipitation, weather code; detail current/daily sun fields, four days; inspect exact UTC 2-hour window; AQ/AOD enrichment. | Astro 120 sec +10 min stale; no extended stale score fallback. Shared central cache deduplicates identical fields/order; different model/hour/location never merged. Missing clouds still produce no usable score. AirNow remains a distinct optional source. |
| Astronomy map grids: `fetchSkyImageGridPointsPass`, `buildSkyScoreGridPayload`; `app/(tabs)/astro-map.tsx` | 10 hourly fields, UTC two-hour windows; 16-point sequential blocks, fallback blocks8. Regional caps120-360; hero adds180-420 before deduplication (maximum780). | Existing map bounds/hour/density cache; central exact block reuse. One weighted call per sampled point, **not per batch or output pixel**. Fallback may add requests. Raw cache is 120 sec. Grid density and camera behavior unchanged. |
| Legacy astronomy helper: `app/lib/astro/openMeteoAstro.ts:fetchAstroInputsGrid` | Same10 fields through `/api/openmeteo/hourly`, UTC, metric. | Local10 min cache. No current import/caller found; retained, not a new active feature. Public route already caps coordinate lists60. |
| AQ/aerosols: `buildAirQualityHourlyUpstream`, `fetchAerosolSnapshot` | AQ hourly7: AQI/PM2.5/PM10/ozone/NO2/CO/SO2, 1-168 hours +0-24 past; aerosol current/hourly AOD/PM/dust/AQI/ozone. | AQ15 min +6 h stale; aerosol reused through astro. Usually1 call/point, current+hourly six each cost1.2. AQI/dust/AOD remain distinct, no invented conversions. |
| Seven-day Outlook preparation: `services/marineForecast.ts`; `app/lib/nautical/sevenDayMarineForecast.ts`, `openMeteoMarineAdapter.ts` | Marine15: total/wind/primary/secondary wave height/period/direction, SST/current speed/direction; separate atmospheric3 wind/gust/direction. GMT, seven days; ms/metres/Celsius. | Worker60 min +12 h stale; app policy1 h fresh/12 h stale. 2 HTTP requests, **2.5 weighted calls** per cold point. Provider +central commercial key +existing limiter required. UI bridge remains dormant. |
| Existing marine conditions/extremes: `toOpenMeteoMarineUrl`, `toOpenMeteoMarineWindFallbackUrl`, `buildMarineConditionsPayload` | Total wave3, SST/current2/sea level, separate atmospheric wind3, one day UTC. | Conditions15 min +12 h stale; marine extremes15 min +6 h stale. Separate points multiply cost; winds now join exact valid timestamp. No marine spatial grids/tide navigation service added. |
| Historical selected day: `app/lib/almanac/dayContextHook.ts:useOpenMeteoDayContext` | Former direct archive call; now fixed `/api/openmeteo/day-context`, five hourly variables, one date, F/mph/mm and location timezone. | AsyncStorage24 h plus raw archive24 h. One weighted call/point. Historical archive labeled **reanalysis**, not observation; precipitation mm ->inch preserved. Availability lag remains a provider limitation. |
| Historical series/climatology fallback: `fetchPriorYearSeriesFromOpenMeteo`, `fetchMonthlyNormalsFromOpenMeteoArchive` | Archive daily temp max/min/precipitation sum, one year or **10 years**, F/inch/local timezone. | Almanac24 h +7 d stale. About7.82 calls/year/point or78.3 for10 years. The latter is a model-derived fallback, not station observations or a new 30-year climate API. |
| Wind map: `fetchWindVectorsResponse`, `buildWindVectorPoints` | Current wind speed/direction, ms/UTC, up to220 points. |10 min +30 min stale; viewport events. Central allowlist permits220 forecast locations to preserve this existing contract, elevation100. One weighted call/point despite one HTTP batch. |
| Global Extremes: `landExtremePoints`, `fetchOpenMeteoCurrentBatch` | Temperature/precipitation/wind/gust current; 925 locations (152 generated +curated +707 scan, deduped by ID); chunks75. |15 min +6 h stale. **925 weighted calls and13 HTTP requests per completely cold scan**. Existing four-way caller queue is bounded by central two-active admission. Fixed scan reuse is a prime candidate for measured shared caching. |
| Location search: `buildOpenMeteoGeocodeRequest` | Query text, language,1-20 results; no weather variables. |24 h +7 d stale, user search. Fixed customer geocoding host; authenticated header behavior still needs provider verification. |
| Widgets/background: `android/.../widget/OmniwxWidgetData.kt` and widget executor/providers | Already Worker current/astro routes and persisted app values; no direct OM host. | Weather cache10 min, manual/scheduled lifecycle refresh through existing executor. No new background loop. Shared current/Sky Score integrity retained. |
| Android Auto: `android/.../car/OmniWeatherCarAppService.kt:fetchCurrentWeather` | Former direct forecast; fixed `/api/openmeteo/car` now returns same current6/hourly4/daily4 JSON, five days F/mph/local timezone. | Existing screen/cache/deduplication logic; central2 min cache. 1.4 weighted calls per cold location. Native compile passed; car/device acceptance pending. |
| Elevation, climate/ensembles, Discovery | Provider-returned elevation metadata used by existing forecast code; optional elevation endpoint allowlisted but no standalone runtime caller. No climate/ensemble API URL or new destination comparison consumer found. | No additional provider activation or terrain branch merge. Future workloads excluded from baseline and must be explicitly budgeted. |

No direct public provider URL remains in current mobile/native runtime source. WeatherPower/radar/RainViewer/MapLibre, NOAA/NWS and other providers remain separate. Existing public logical URL builders remain only behind the Worker boundary; tests contain fixture URLs. Production still needs coordinated migration. Older installed apps cannot be remotely rewritten by this phase.

## Engineering changes and limitations

`services/openMeteoProvider.ts` uses request-local AsyncLocalStorage under existing `nodejs_compat`, not mutable global credentials or global fetch monkey-patching. Only known HTTPS host/path combinations pass. Keys travel in upstream headers only; caller-supplied keys, hosts, unknown fields, duplicate parameters, invalid dates/units/ranges and excessive requests are rejected. Coordinates are validated; up to220 forecast locations preserves the wind map. A single request is bounded to1000 estimated weighted calls; hourly archive requests to366 days; response bodies8 MB. No unrestricted proxy route was added.

Modes: absent/`disabled` fails closed; `commercial` needs the central secret; `development-public` additionally needs `OPEN_METEO_DEVELOPMENT=local-only` and a loopback Worker request context. Production cannot silently fall back to public service. The test runtime explicitly supplies an artificial commercial credential with mocked transport; it never needs production secrets. Legacy marine-only key/base-URL bindings are no longer sufficient or used for routing; no actual secret was removed or replaced.

Central caches use credential-free canonical request identities, sorted/deduplicated field lists, mode and operator-controlled namespace. Mixed OM outer response caches are partitioned on activation; radar cache identity is untouched. Exact requests coalesce within an isolate. Two active upstream requests,32 pending identities,2-second admission wait and8.5-second full-response deadline bound local work. Each subscriber can cancel independently; upstream cancels when the final subscriber detaches. 403/429/5xx backoff uses sanitized errors and Retry-After. Redirects are not followed. Partial JSON preserves zero/null; echoed credentials, malformed JSON and oversized bodies are withheld. Usage logs contain family/count/estimated and measured weight/status/bytes/duration, never coordinates, URLs or keys.

**These controls are not a global quota reservation or globally shared concurrency gate.** Multiple Worker isolates/POPs can still reach the same subscription concurrently. No new DO, KV, queue, limiter binding or paid service was provisioned. Provider concurrency limits remain authoritative. Review account-wide admission/cache requirements against telemetry before a large rollout; do not equate a monthly quota calculation with scalable delivery.

Existing Land/Hourly shared hook cache is retained. Low-risk savings come from canonical variable order/deduplication, central exact-request cache/coalescing, mode-separated caches, and eliminating mobile bypasses. Requests with different models, times, units or grids are deliberately not combined. Broad geographical rounding or lower resolution was not introduced. Model issue times unavailable from the API remain null; fetch timestamps and valid times are different concepts. Native/public attribution layouts still require exact-build acceptance.

Marine corrections: verified customer marine host; removed atmosphere fields from marine queries; UTC timestamp join instead of positional matching; retained both returned grids and fetch timestamps; null for unmatched/duplicate wind times; all-null marine coverage cannot become favorable because atmospheric wind exists. Unit conversion supports ms/kmh/mph/kn winds, metres/feet waves and Celsius/Fahrenheit SST. Unknown explicit units are withheld; omitted marine length/period/temperature units retain documented provider defaults for older payload compatibility. Coverage checks inspect the entire horizon. Existing conditions currents requested in ms now convert as ms (previously treated as kmh); total-wave period/direction no longer masquerade as swell. Forecasts remain distinct from buoy observations and NOAA tide predictions.

The existing bridge still does not turn the Nautical fixture preview into live production data. Marine limiter is fail-closed and currently not configured here. No physical marine coverage claim is made. The read-only verifier separately reports each requested field's finite-value coverage, units, returned grid and valid interval for Pacific offshore, Atlantic offshore, Great Lakes and inland locations, with a maximum of8 sequential requests and immediate stop on403/429.

## Reproducible usage and combined economics

Run `node scripts/openmeteo-capacity.mjs` to regenerate [tables](data/openmeteo-capacity/tables.md), [capacity CSV](data/openmeteo-capacity/capacity.csv), detailed JSON, [economics CSV](data/openmeteo-capacity/economics.csv) and the 1,000-subscriber case. Edit `scripts/openmeteo-capacity-assumptions.json` or pass a copied assumptions file as the third argument. All values are assumptions except owner-confirmed 5M quota and cited price schedules. No live load test occurred.

Eight tiers:100/500/1k/5k/10k/20k/50k/100k MAU. Light/expected/heavy use DAU ratios15/30/50%,1/2/4 sessions, device reuse50/35/20%, edge reuse80/60/30%. Each category has explicit views/session, locations, variables, duration and HTTP expansion. Astronomy grid profiles use64/180/780 sampled points; weighted usage does not decrease just because those points are batched. The model includes925-point Extremes,150-point wind views,10-year archive fallback, one-year history, marine+wind, AQ, saved locations and widgets. Three personal locations per DAU is an explicit unique-location planning assumption; grid location evaluations include repeats and are not measured unique people/locations. Current/fallback usage is included in the forecast category rather than added again as a second mandatory screen request.

Quota-only ceilings are approximately1.52M light,40,027 expected,710 heavy MAU. The light extrapolation is far beyond tested scale. First sampled quota upgrade tier: none through 100k light,50k expected,1k heavy. With the separate assumed1-second transport latency and10% of daily upstream requests arriving over10 minutes, the two-processing concurrency allowance is approached around24,560 expected MAU, before its monthly quota ceiling. No tier is certified. Existing radar constraints can bind earlier.

At10k expected MAU: **1.249M weighted calls/month,25% of quota**. Extremes34.7%, astronomy grids33.7%, wind grids11.2%, ordinary forecast10.9%; remaining categories each below3%. This supersedes the preliminary narrower estimate before the full grid inventory. Heavy usage is a deliberately intensive offered workload, not an observation of existing users. Cache hit assumptions, geography, viewport churn, device refreshes, archive retries and provider latency require measured calibration. A completely cold925-point scan every15 minutes consumes2.664M calls/month for one cache population; independent POPs can multiply it. This makes shared fixed-scan reuse and grid telemetry higher priority than shortening everyday forecast horizons.

Combined model imports Phase 2B radar assumptions and adds OM Worker invocations/CPU into the **same** account pools. One$5 monthly Workers minimum,10M requests and30M CPU-ms included; excess$0.30/M requests and$0.02/M CPU-ms. DO usage remains the radar allocation, counted once. No OM DO was added. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) checked December30. Other account workloads may consume allowances first; Phase 2B allowance sensitivity still applies.

WeatherPower's$120 purchase is owner-reported sunk cost, not a recurring bill or proof of zero future charges. Open-Meteo monthly price is `P`, unknown. MapTiler/other provider bills, taxes, refunds and business expenses are unverified/excluded; they are not asserted zero. Over-quota rows need an unknown upgrade price. Model nulls propagate these unknowns rather than inventing total expenses or profit.

For1,000 paying subscribers at$5.99: gross$5,990; illustrative15% marketplace deduction$898.50; pre-infrastructure remainder$5,091.50:

| Paid conversion | Implied MAU | OM quota | Combined CF estimate | Remainder before other costs | Capacity caveat |
| --- | --- | --- | --- | --- | --- |
|2%|50,000|124.9%|$262.42|$4,829.08 minus upgraded OM price and unknown providers|OM quota/concurrency and radar overload; hypothetical offered demand|
|5%|20,000|50.0%|$75.78|$5,015.72 minus P and unknown providers|Radar burst limit exceeded|
|10%|10,000|25.0%|$14.66|$5,076.84 minus P and unknown providers|Radar burst limit exceeded|
|15%|6,667|16.7%|$10.29|$5,081.21 minus P and unknown providers|Within modeled limits, still untested|

Known-scope infrastructure cost/subscriber is `(CF+P)/1000`; break-even is `ceil((CF+P)/(5.99*0.85))`. Full break-even adds unknown provider expenses. CSV fields remain null until price is supplied. No unsupported scenario is described as delivered capacity or remaining revenue as business profit.

## Owner actions and coordinated activation

1. Confirm subscription amount/currency, billing anniversary and actual account concurrency/overage terms. The5M allowance is already confirmed; no need to resend it.
2. Make the existing commercial key available securely for local read-only verification. Do not paste it into chat, command arguments, source or app environment files. A local PowerShell session can read it without echo, pass it only to the child environment, then clear it:

```powershell
$omSecure = Read-Host 'Open-Meteo key (hidden)' -AsSecureString
$omPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($omSecure)
try {
  $env:OPEN_METEO_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($omPointer)
  node scripts/openmeteo-verify-readonly.mjs
} finally {
  Remove-Item Env:OPEN_METEO_API_KEY -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($omPointer)
  $omSecure.Dispose()
}
```

This verifier is an explicit owner-run bounded provider check, not production activation. Do not enable shell tracing. It prints field coverage and sanitized statuses, never the key. Tests use fixtures and remain independent of this step.

3. Review local changes and field results. Resolve header authentication/model availability, marine inland/lake behavior, timestamps and source/attribution gaps. Decide whether shared account admission is required before the first cohort.
4. Only after separate approval: securely bind the **existing** key as `OPEN_METEO_API_KEY` to the production Worker using the Cloudflare secret UI or interactive WSL `wrangler secret put OPEN_METEO_API_KEY --env production`; never use a value in arguments. Set reviewed `OPEN_METEO_MODE=commercial`, `OPEN_METEO_PLAN=professional`, `OPEN_METEO_CACHE_NAMESPACE=phase2c-v1`. These settings have **not** been written to production or wrangler configuration here. Do not replace an existing secret blindly.
5. Deploy the compatible Worker first, then perform a small request matrix across current/hourly/models/astro/AQ/archive/geocoding/car and retain old route aliases. Inspect sanitized usage, errors, source times and account quota. No free endpoint fallback on failure. Explicitly disabled mode is an outage state, not a commercial fallback strategy.
6. Separately approve and provision/verify the existing marine limiter contract, then enable `MARINE_FORECAST_PROVIDER=open-meteo` only after coverage acceptance. Keep the current fixture-preview/live UI boundary until the existing Outlook is separately approved to use live data.
7. After Worker acceptance, use the separately authorized full release workflow for updated mobile/Auto calls; verify old installed clients, new routes, widgets and exact-build device behavior. No new artifact was produced during this phase.

## Phase 2D acceptance recommendation

Bounded authenticated capability matrix and plan dashboard reconciliation; measured cost headers versus formulas; POP/cache/concurrency observations from ordinary cohorts; quotas and403/429 behavior; four-location marine field matrix; UTC/DST, mismatched grids and missing fields; old/new app compatibility; Land/Hourly/model changes, Astro null scores, current/widgets/Auto, historical reanalysis labels, attribution and existing radar/export lifecycle. Preserve Phase 2A/2B outstanding device/telemetry gates. Decide shared fixed-grid cache/admission changes from measured evidence, with separate infrastructure approval. No Discovery, Briefing, terrain, new radar, billing or notifications implied.

## Local validation and files

Final results: **146/146 application tests**, **163/163 full Worker tests** (includes31 unit tests), both TypeScript checks, app lint and native `:app:compileReleaseKotlin` passed. This retains the138/144 Phase 2B baselines and adds8/19 tests. Regression scope and exact evidence boundaries are recorded in [release-and-quality.md](release-and-quality.md#phase-2c-validation-record). No authenticated provider verification or physical-device acceptance occurred. Native compilation does not imply a new AAB; the existing signed bundle timestamp is unchanged.

Implementation files: `omniwx-api/src/services/openMeteoProvider.ts`, `services/marineForecast.ts`, `src/index.ts`, `src/types/env.ts`; app `lib/almanac/dayContextHook.ts`, `(tabs)/almanac.tsx`, `lib/nautical/{marineForecastContract,openMeteoMarineAdapter}.ts`; Android Auto `OmniWeatherCarAppService.kt`. Tests: `openMeteoProvider.unit.spec.ts`, `openMeteoRoutes.spec.ts`, marine unit tests, commercial host/cache fixture updates and test bindings; `scripts/phase2c-openmeteo.test.mjs`, `openmeteo-capacity.test.mjs`. Planning and verification scripts: `openmeteo-capacity.mjs`, its assumptions JSON, `openmeteo-verify-readonly.mjs`. Documentation: this report, generated `docs/data/openmeteo-capacity/`, authoritative roadmap, architecture, commercial/privacy and release evidence. All earlier dirty work is retained.

Direct answers: purchased subscription use in production is unverified; current source no longer needs direct mobile free calls, but deployed/old versions do until migration. Local engineering is ready for bounded authenticated acceptance, not unconditional production or fleet certification. Expected quota-only capacity is about40k MAU, with concurrency/radar constraints earlier; grid-heavy use changes that radically. First likely bottlenecks are global/astro/wind grid work and account-wide concurrency. For1,000 subscribers, the table above provides conversion-dependent Cloudflare costs plus unknown OM price and other expenses. Owner involvement is needed for secure existing-key access, price/terms confirmation, field/device acceptance and separate coordinated deployment/activation approval.


## Phase 2D.1 — development preparation, consumption optimization and rollout gates

December 30, 2026. This section supersedes Phase 2C's credential/billing/telemetry findings where explicitly updated. Earlier implementation and evidence remain historical. No deployment, remote configuration change, secret replacement, paid build, signed release, commit or push occurred.

### Executive outcome and provider status

Local optimizations and release preparation are implemented; **authenticated Open-Meteo activation remains blocked on a protected local credential**. The development Worker is `omniwx-api`, production is `omniwx-api-production`, on account `a1561bb2f8e98807e19f7ba727a55612`, verified through WSL Wrangler identity and secret-name queries. Development currently has WeatherPower API and diagnostic bindings. Production has `WEATHERPOWER_API_KEY` but **no `WEATHERPOWER_PROBE_TOKEN` and no `OPEN_METEO_API_KEY`**. Development also lacks the Open-Meteo binding. Neither required value exists in the current process or inspected local development files. Cloudflare lists names but cannot return stored secret values.

Authorized mailbox evidence: the December 26 receipt identifies **API Professional, quantity 1, $99.00 paid, December 26, 2026–January 26, 2027**. The welcome email independently confirms **5 million calls/month** and commercial activation of the account. This establishes a monthly billed period, not an annual $99 charge. The receipt text does not explicitly establish the ISO dollar currency; **USD remains unverified**, as does the next renewal amount after any future account changes. The formal USD model retains `openMeteoUsd: null` and records the verified amount/period separately. No address, payment-card details, API key or customer-portal token was copied into repository evidence. Evidence: Gmail message IDs `1a2b09bf71654f48` (receipt), `1a2b09ab4c4db34f` (welcome); these are account evidence, not public price claims.

### Personal steps and secure development activation

In a PowerShell terminal in the Windows checkout, run:

```powershell
powershell -NoProfile -File scripts/verify-openmeteo-interactive.ps1
```

Enter the Open-Meteo key only at the hidden prompt. The script sets a process-only environment binding, restores the previous environment afterward, clears the unmanaged credential buffer and writes no credential file. It does not upload/replace any Worker secret. Do not enter a key in chat, a command argument, a source file, an Expo variable or an Android build variable. The provider key is in the account welcome email; retrieve it privately. Confirm the invoice's explicit currency code separately. Current development exercise is the same commercial transport in a controlled local Node process; it is **not a deployed development Worker** or a production activation claim.

`openmeteo-verify-readonly.mjs` now covers 18 maximum sequential HTTP requests: four city forecast requests (current/hourly/daily/astronomy), four city AQ/aerosol requests, one four-city elevation batch, one one-day Mesa archive request, and marine plus atmospheric wind at four water/inland locations. Estimated maximum weight **25.8** using the documented formula (four ×1.7 forecast, four ×1 AQ, four elevation locations, one archive, four ×2.5 marine/wind). Successes replay through the local cache without a second HTTP call. Stop immediately on401/403/429; no deliberate rate-limit stress. Each report records host, status, returned coordinates, horizon, units, finite/string field availability, estimated/measured weight when provided, and cache reuse. Marine/wind responses also pass through the real UTC join and app adapter, reporting normalized availability, missing fields, grids and matched wind hours. A network-free verifier regression confirms the18-request/25.8-weight ceiling and four normalized marine contracts. Cache replay proves local transport behavior, not Cloudflare POP or fleet-wide reuse. At implementation time this verifier made **zero authenticated requests** because the process binding is absent.

| Verification group | Locations | Current evidence / remaining gate |
| --- | --- | --- |
| Current, hourly, daily, astronomy | Mesa, Payson, Flagstaff, Seattle | Allowlisted customer routing and mocked contracts pass; actual authentication/variables/units/horizons pending hidden-prompt run |
| AQ and aerosols | Same four cities | Bounded five-field request prepared; actual AOD/dust availability pending |
| Elevation | Same four cities, one batch | Existing customer endpoint allowlisted; no terrain enhancement or UI activated; live values pending |
| Historical weather | Mesa, one day seven days before verification | Professional route/reanalysis labels implemented; actual response pending |
| Seven-day marine and UTC wind | Pacific32/-125, Atlantic36/-70, Great Lakes44/-87, inland Mesa | Fifteen marine variables plus three atmospheric fields; live seven-day duration, primary/secondary swell, currents/SST, inland null coverage and returned grids pending |

Existing marine adapter and preview controls consume the normalized contract under automated fixtures, including partial fields, null/zero values, units and unmatched UTC intervals. This is **not live marine operational acceptance**. No new Nautical UI, fixture-to-live switch or production limiter was added. Production marine remains fail-closed until its existing limiter binding and provider configuration are explicitly approved.

Cloudflare OAuth currently works for identity, secret names, deployment metadata and GraphQL analytics; **reauthentication is not needed for those reads**. Billing subscription access returns403, and the separate production diagnostic binding is missing. If the OAuth session later expires, use Ubuntu WSL in the existing supported Worker environment: `../node_modules/.bin/wrangler login`, complete browser authorization, then `../node_modules/.bin/wrangler whoami` and verify the account ID above before proceeding. In the prepared environment the working directory is `/tmp/omniwx-phase1/omniwx-api`; do not use unsupported native Windows Wrangler. Login does not grant billing access automatically. The owner must inspect the authenticated Cloudflare billing dashboard or provide a least-privilege account billing/analytics read token through a protected terminal. Do not replace an existing WeatherPower diagnostic secret. A production diagnostic binding is a separately approved Phase2D.2 configuration step, not something performed here.

### Global Extremes: actual architecture and changes

`index.ts:landExtremePoints`, `fetchOpenMeteoCurrentBatch`, `/land-extremes`; `app/(tabs)/extremes.tsx:useLandExtremes`:

- 925 fixed curated/scan locations, four current variables (temperature, wind, gust, precipitation), deterministic geographic catalog order, 75-point batches:13 HTTP calls and925 weighted calls per cold scan. Every location counts; batching is not a billing discount.
- Shared outer response cache:15-minute fresh plus6-hour stale window; client10-minute reuse. Refresh is demand-driven, not a scheduled collector. Cached responses carry original provider valid times, dataset fetched time, and cache-age/stale headers. Existing stale presentation must be included in device acceptance.
- Previously Celsius/Fahrenheit used different upstream datasets, raw cache lived120s, arbitrary extra query parameters fragmented outer identity, and mounting the screen fetched Land even while Marine was selected.
- Now collect metric once, convert Fahrenheit/mph/inches locally with null and true zero preserved. Raw fixed-collection batches retain900s freshness, matching the existing15-minute collection policy; selected-unit presentation remains separate. Unknown query parameters no longer fragment the fixed outer dataset. Existing full scan coverage and four variables are unchanged. Local batch concurrency is2, matching the transport's two active requests; previously four batches competed for those two slots.
- Land only initiates its initial/refresh effect when the Extremes screen is focused and Land is selected. Cache includes the temperature unit; generation guards reject obsolete responses. Fetching during render was removed. Existing Marine/Space screens are preserved.
- Same-identity cold requests coalesce **within an isolate**, and raw edge caches share scans among users at a POP. Separate unit requests can reuse the same collection. Partial failures remain missing and are not converted to favorable weather; completely empty collections still fail. No globally exclusive collector was provisioned.

Concrete weighted comparisons: cold C then F within15minutes: **1,850→925**. One fully cold population refreshed every15minutes all month remains **2.664M**, before and after, because geographic coverage and freshness are preserved. Unknown-query churn previously could cause repeated120-second raw refreshes; canonical identity and900-second policy remove that extra amplification. Multiple POPs can still multiply collection. Do not call this globally constant cost.

Larger recommendation: a separately approved, demand-driven fixed-dataset coordinator with shared persisted snapshot, one active scan, two provider requests at a time,15-minute freshness, source timestamps, bounded stale/error states, and operator-visible aggregate accounting. Avoid adding a cron that collects925 locations all month when nobody opens the screen. Global cost at continuously active15-minute collection is still2.664M/month (53.3% of5M), with13×96×30=37,440 HTTP requests. At hourly collection it would be666,000, but **hourly freshness is not adopted**: current conditions change within the hour. Incremental model-aware refresh needs actual provider issue/update metadata; guessing model cycles would weaken freshness. Estimate3–5 engineering days plus deployment/device acceptance for a coordinator using existing Cloudflare primitives; actual SQL/storage/CPU charges require payload and namespace measurements. No additional service or infrastructure was purchased/provisioned.

### Astronomy: exact inputs reused without changing geography

`fetchSkyImageGridPointsPass`, `fetchOpenMeteoPointBatch`, `app/(tabs)/astro-map.tsx`:

Existing regional grid120–360 points and hero180–420 points are aligned by the existing sampling algorithm, then deduplicated; maximum780 before deduplication, sequential16-point batches with8-point/coarser fallback. Existing density/zoom decisions, elevation inputs, light pollution, camera, gestures and selected-hour scoring are unchanged. There is no new terrain data source. Grid output dimensions are chosen by existing bounds/density logic rather than a fixed provider image resolution; provider cost follows sampled points, not raster pixels.

Atmospheric requests now cover the selected **UTC calendar day,00:00–23:00**, retaining the same ten fields. Under documented weighting this remains1 weighted call/point. Exact requested-coordinate inputs are individually cached for up to120seconds, keyed by coordinates, full canonical query/day/model/units, access mode and namespace. Only missing points are batched on subsequent overlaps. Row order is restored for the caller; incomplete provider batches are rejected to avoid misattribution. Null clouds stay null and true zeros stay valid. Cache retention never extends beyond the originating raw response's remaining120-second lifetime. A new selected hour still performs its own time-dependent scoring; cloud values are selected by exact UTC hour, never a fallback hour.

| Interaction | Result / limitation |
| --- | --- |
| First opening | Same spatial samples; up to24hours rather than a short window returned. Weighted point cost unchanged; response bytes and cache operations increase. |
| Pan / overlapping users at same POP | Exact cached coordinates reused despite different batch composition/order. Shifted coordinates or expired cells require fresh inputs. |
| Zoom / location change | Existing resolution preserved; only exactly matching coordinates reused. No broad geographic rounding. |
| Timeline within same UTC day | Reuses atmospheric inputs within120seconds while calculating the selected hour locally in Worker. Cross-day selection uses a separate identity. |
| Repeated visit | Existing client/raster/outer caches plus exact point reuse; expiry still governs. |
| Background / resume | New AppState gate cancels/suppresses astronomy requests when backgrounded, resuming the existing focus/freshness flow on foreground. Device acceptance pending. |
| Concurrent overlapping misses | Identical remaining batches coalesce; differently shaped simultaneous cold batches can still duplicate points. No global single-flight claim. |

For180 points and three uncached output-hour selections within one warm input window: **540→180** weighted calls (67% saved), provided all selections fall in the same UTC day and POP/cache retention. For a50%-overlapping180-point pan:180 new calls→90; complete first load still180. Repeated point-hash/cache reads and24-hour payload parsing add CPU and bytes; no CPU-speedup claim is made. The combined model retains its8ms/Worker-request assumption pending measurements; evaluate16/32ms sensitivity before rollout. Client-side scoring would require a shared versioned algorithm/provenance contract and compatibility tests; not moved in this phase. A global atmospheric-cell store/batched admission layer could share across POPs but requires new storage/concurrency design, roughly5–10 engineering days plus validation. Preserve precise coordinates/elevation semantics; do not snap different mountains to a common weather sample merely for cache hits.

### Revised capacity: explicit sensitivity, not measured savings

`node scripts/openmeteo-capacity.mjs` regenerates baseline plus `optimization-comparison.{json,csv}` and `1000-subscribers-optimized.json`. Existing Phase2B radar allocations/Cloudflare shared allowance calculations remain. New expected sensitivity assumes25% additional Extremes reuse/avoided hidden loads and50% additional astronomy input reuse **after the prior edge-hit assumption**. These are uncertain workload assumptions, not observations; set both to0 to recover the original baseline. Other features receive no speculative savings.

| MAU | Baseline weighted/month | Reuse scenario weighted/month | 5M utilization |
| --- | ---: | ---: | ---: |
| 100 | 12,491 | 9,303 | 0.19% |
| 500 | 62,457 | 46,516 | 0.93% |
| 1,000 | 124,915 | 93,032 | 1.86% |
| 5,000 | 624,574 | 465,162 | 9.30% |
| 10,000 | 1,249,148 | 930,323 | 18.61% |
| 20,000 | 2,498,296 | 1,860,646 | 37.21% |
| 40,000 | 4,996,593 | 3,721,293 | 74.43% |
| 50,000 | 6,245,741 | 4,651,616 | 93.03% |
| 100,000 | 12,491,482 | 9,303,232 | 186.06% |

At10,000 MAU, category comparisons:

| Category | Baseline | Reuse scenario |
| --- | ---: | ---: |
| extremes | 432,900 | 324,675 |
| astroGrid | 421,200 | 210,600 |
| forecast | 135,720 | 135,720 |
| marine | 11,700 | 11,700 |
| historical | 10,981 | 10,981 |
| widget | 32,760 | 32,760 |

Total expected reduction25.5%; quota-only ceiling **40,027→53,744 MAU**. Retain30% headroom: approximately28,019 baseline or37,621 reuse-scenario MAU, not a release cohort size. The5M plan still permits only two processing requests account-wide; per-isolate admission cannot enforce that across a fleet. Existing radar burst constraints already fail the model at10k expected MAU. First practical constraint is burst/concurrency and shared delivery, not just monthly quota. Baseline sampled quota upgrade starts50k; optimized sampled quota exceedance100k, but50k already uses93% and violates30% headroom. No subscription upgrade was purchased; seek measured headroom before growth, not automatic throttling of normal users.

At1,000 paying subscribers, gross$5,990 and illustrative15% store deduction leave$5,091.50. At2%/5%/10%/15% paid conversion, implied MAU50k/20k/10k/6,667 consumes93.03%/37.21%/18.61%/12.40% in the reuse scenario. Combined modeled Cloudflare cost remains$262.42/$75.78/$14.66/$10.29; the caching work has not established a lower CPU bill. Add the verified99 in its still-unconfirmed invoice currency and other unknown provider costs. If and only if the invoice is confirmedUSD99/month, known-scope infrastructure is$361.42/$174.78/$113.66/$109.29 and break-even is71/35/23/22 paid subscribers at$5.0915 net each. These conditional calculations exclude taxes, refunds, other provider bills and business costs; they are not profit projections or formal verified USD totals. The50k/20k/10k cases still fail radar/burst assumptions despite quota savings.

### Available WeatherPower evidence

WSL OAuth read-only analytics succeeded December30 around23:36UTC. Production deployment remains `6237b500-17e2-482d-a9dc-d35704b343a1`, deployed17:43UTC. No WeatherPower provider request was made for this review. The last two-hour window has238 Worker requests,436 subrequests, zero reported Worker errors and no WeatherPower hostname rows. The24-hour window has about13,696 Worker requests (11,948 success and1,748 client-disconnected),25,156 subrequests and zero reported Worker runtime errors. Client disconnects are not counted as successful user experiences. Historical renderer429/503 rows are attached to older deployment versions; current version has six renderer200 requests and six redirect307 hops in the queried window. This quiet sample cannot establish active radar performance, cache-hit rate or scalability.

Worker CPU quantiles returned raw1,177 atP50 and17,379 atP99; retain the raw analytics values until dataset unit/schema confirmation before converting or pricing. Account-wide Durable Object analytics returned11 requests,7,797 response bytes and raw46,083 CPU-time units; these are not exclusively attributed to WeatherPower. Legacy storage dataset returned no rows, not proof of zero SQLite storage. SQL storage query returned an analytics schema error; no row-read/write or storage charge measurement is claimed. Billing subscriptions endpoint403 prevents verification of account tier/current charges. Sanitized evidence is in ignored `builds/phase2d1-usage.json`.

Production gateway counters are inaccessible without the missing diagnostic binding and a securely supplied matching token. The local Phase2B product/frame-age dimensions, process diagnostics, cache-failure behavior and reduced LRU writes remain **unshipped**, so do not describe them as production telemetry. Existing deployed protection is distinct from that instrumentation. After separately authorized rollout, collect gateway shared-hit/miss/coalesced/upstream/error counters, CPU, DO duration/storage/SQL, status and billing at low-volume normal use; never infer cache reuse simply by dividing all Worker requests by provider requests.

### Accumulated diff review and logical commits

Reviewed the tracked/untracked inventory, changed provider/native/cache/score/location contracts, tests and documentation; static scan covered89 files at the review point, with no conflict markers, recognized real credential literals or secret-file paths in the diff. This is a scoped scan, not a guarantee of secret absence. `.env` exists locally and remains outside the change inventory; generated billing/telemetry account detail stays in ignored builds. Do not stage the whole workspace blindly. No unrelated production config, version/package-lock, terrain merge or new radar-product change was introduced in this phase.

One additional release-review fix: `/api/current/batch` set its integrity cache marker before clearing the query; moved it after query clearing so the intended Phase1 cache invalidation actually persists. One existing marine regression fixture depended on being run before the half-hour; it now anchors to the nearest hour so UTC-join expectations are stable. Test correction does not alter marine forecast selection.

Suggested reviewable commit sequence (none created): (1) shared scientific domains, eligibility, location/aurora fixes and app/Worker/native regression contracts; (2) lifecycle/backward-compatibility/CI hardening; (3) WeatherPower diagnostics/storage protections and model; (4) central Open-Meteo commercial routing, fixed mobile/native routes and marine normalization; (5) these collection/lifecycle optimizations and verifier; (6) authoritative roadmap/provider economics/release evidence. `index.ts`, astronomy and roadmap files span several groups: stage reviewed hunks deliberately, and keep each intermediate commit type-correct or combine dependent groups. Preserve all existing uncommitted work. Large roadmap consolidation was pre-existing accepted Phase0 work, not discarded content in this phase.

### Exact Phase 2D.2 rollout recommendation

1. **Before authorization:** owner runs the hidden-prompt verifier, confirms currency and account billing/tier, and reviews field/horizon/source coverage. Test actual marine normalized output in the existing preview bridge; no fixtures may be labeled live. Confirm purchased endpoint capabilities and response-cost headers. Resolve SQL schema/billing access. Agree a small internal cohort and global concurrency monitoring; do not advertise53k capacity.
2. **Development Worker first, only after separately authorized deployment:** verify account/dev target; securely add only missing `OPEN_METEO_API_KEY` via interactive WSL `wrangler secret put OPEN_METEO_API_KEY --name omniwx-api` after re-listing names. Never replace an existing credential. Configure `OPEN_METEO_MODE=commercial`, `OPEN_METEO_PLAN=professional`, `OPEN_METEO_CACHE_NAMESPACE=phase2d2` in the isolated target. Keep marine provider disabled unless its limiter and live acceptance are explicitly approved. Deploy the reviewed Worker and verify fixed Auto/day-context routes, old/new astronomy contracts and all existing radar routes. Do not deploy to production merely because these commands are documented.
3. **Production Worker before app, explicit Phase2D.2 approval:** record current version/config/binding names and rollback candidate. Configure missing central key, commercial mode/plan/namespace, and separately approved diagnostic token using hidden terminal inputs. Ensure mode/key/config and code are ready together: the candidate fails closed if commercial settings are missing. Keep WeatherPower API key unchanged, owned MRMS/L3 ingestion paused, existing fallback/product flags unchanged. Do not activate CC/ZDR, rotation, billing or unrelated providers.
4. **Cache and compatibility:** namespace separates old public and commercial outer/raw caches; new raw policy identities/point-cache version avoid mixed TTL reuse. NWS/current integrity and marine UTC versions already changed in earlier phases; preserve them. Current-batch marker fix included. Older astronomy apps receive the existing missing-data compatibility guard; newer apps send `integrity=1`. Fixed native Auto and archive routes must exist before app rollout. Older installed apps retain their direct calls until updated. Do not globally purge radar caches.
5. **Smoke checks:** bounded one-location current/hourly/daily/AQ/archive/astro, C/F Extremes repeat without repeating925-point scans unnecessarily, two-hour astronomy same-day reuse, marine only if enabled; status/headers/units/valid times/attribution and explicit failures on missing key/unsupported data. Verify old app compatibility, MRMS/local radar/RainViewer, cache repeats and no accidental provider fallback. Keep synthetic errors and rate-limit stress local.
6. **Android:** recommend next unused **1.1.374 /10392**, recheck Play/local history before assigning. Update all documented version sources together. Native Auto/widget changes require a fresh native release; OTA-only is insufficient. Use Windows `npm run build:android:prod` with the documented Java socket workaround, WSL only for supported Worker tooling. Track the process; verify fresh timestamp, embedded version/code, signature and SHA-256; copy the new signed AAB under builds and verify identical hash. Do not treat the old10391 bundle as this release.
7. **Distribution/acceptance:** after review and allowed commit/push/green CI, owner-controlled Play internal testing first. On exact build verify rapid saved/GPS transitions, null/zero score cases, NWS text, C/F Extremes switching and no hidden load, astronomy pan/zoom/hour/day/background/resume, expired data, marine partial/inland state if enabled, AQ/history, widget migration, parked Android Auto, provider credits, radar gestures/history and attributed background/screen-lock export. Previous user-confirmed export/street-map behavior is useful prior evidence, not acceptance of this candidate.
8. **Observe before expansion:** compare24h normal-use request/weighted cost, hit ratios, cooldown/429/5xx, active/pending demand, CPU/DO/SQL and invoice usage. Alert/review at70% quota consumption and on sustained provider concurrency rejection. No new notifications feature or monitoring infrastructure activated here. Use measured mix to replace model reuse assumptions.
9. **Rollback:** stop internal promotion; restore recorded last-good Worker version/config after assessing older/newer client route compatibility. Newly shipped Auto/archive clients need those routes, so prefer a tested commercial-routing-compatible rollback candidate rather than blindly restoring the old public-only Worker. Restore cache namespace with the matching code/config; retain secrets, do not rotate/delete them as rollback. Keep Android candidate unpromoted or ship a higher-code corrective build; never reuse a version code. Existing radar DO schema is unchanged in this phase. Validate rollback smoke checks before broad distribution.

Validation record:150 application tests and168 Worker tests, app/Worker TypeScript and app lint passed; Windows Kotlin compile succeeded in2m20s (383 tasks,5 executed). Additional final validation is recorded in release-and-quality.md. No live provider result, development deployment, physical-device acceptance, signed AAB or remote CI result is implied. **Owner actions still required:** hidden-prompt provider verification, ISO currency and Cloudflare billing confirmation, later explicit Phase2D.2 rollout approval, and exact-build device checks.


## December31 follow-up — currency confirmed, verification failed

The owner confirmed **USD**, resolving the receipt's currency ambiguity. Professional quantity1 is now modeled at **99USD/month**, with5M weighted calls per subscription month. Regenerated all existing baseline/optimization/economics artifacts; quota and concurrency assumptions are unchanged. At1,000 paying subscribers and2%/5%/10%/15% conversion, the optimized known-scope infrastructure estimate is361.42/174.78/113.66/109.29USD per month, corresponding to71/35/23/22 break-even subscribers at the assumed5.99USD price and15% store deduction. Other provider charges remain unknown; capacity warnings still apply. No upgrade or billing change occurred.

Owner-supplied verification timestamp2026-12-31T01:32:31.846Z:18 attempts, all502, no returned grids/fields, no measured request-cost headers, no normalized marine contracts. Planned25.8 weight is **not evidence of billed consumption**. Authentication, provider capabilities, marine readiness and development activation therefore remain unverified. The previous verifier suppressed the cause; the result does not distinguish upstream502, rejected response, redirect, TLS/DNS/socket failure or other transport error. It does not prove an incorrect key. Sanitized summary: `docs/data/openmeteo-capacity/verification-status.json`.

A separate key-free Windows Node connectivity check reached the customer host (HEAD200), and a forecast request without a key returned401 JSON without redirect. The sandbox itself initially denied networking; an authorized unsandboxed check succeeded. This diagnoses the agent's restricted environment only, not the owner's original authenticated failure. No credential was supplied or logged by these checks.

The local verifier now reports allowlisted failure categories and transport codes, never raw exception text, credentials, URLs containing credentials or provider error bodies. It stops on the first unsuccessful response; a failing first request now makes one attempt instead of18. A network-free regression verifies that error text containing a fake secret never reaches the report and that a socket failure stops immediately. Successful runs still cover18 requests and the existing marine normalized contract.

**Owner next step:** rerun `powershell -NoProfile -File scripts/verify-openmeteo-interactive.ps1` in the project terminal; enter the key only at its hidden prompt and provide the sanitized output. This is diagnosis, not another deployment approval. No production/development secrets, Worker code or infrastructure changed in this follow-up. Nine focused capacity/verifier regressions passed; unchanged app/native/Worker runtime retains the preceding validation record.


December31 diagnostic follow-up (owner report 01:39:04.693Z): the updated verifier stopped after one attempt (estimated weight1.7, measured billing unknown), with local502/unavailable and no HTTP response. This is not an upstream502 response or evidence of invalid credentials. Authentication and marine acceptance remain pending. The verifier now examines bounded nested causes/AggregateError entries and reports only allowlisted codes or fixed header/abort categories, never raw exception details. Ten focused capacity/verifier tests passed, including nested errors, secret redaction and cyclic causes. A fresh owner hidden-prompt run is needed to identify the underlying failure. No runtime, deployment, infrastructure or credential changes.


01:41:16Z owner follow-up: still one local502 with no HTTP response and no recognized codes. A separate agent request using an explicitly invalid fixture key reached the provider (HTTP400), so the verifier can perform real network I/O outside its sandbox. Native Node fetch rejects control characters in header credentials with UND_ERR_INVALID_ARG, previously absent from the diagnostic allowlist. This reproduces a possible cause, not proof about owner input. Added printable-ASCII/no-whitespace credential input preflight (zero requests on rejection), allowlisted error type and invalid-argument code, and real native-fetch regression without network I/O. Twelve focused tests passed. Owner should rerun the hidden prompt, using right-click paste if Ctrl+V inserts a control character. Authentication remains unverified; no deployment or credential persistence.


## December31 successful customer-endpoint verification (partial owner report)

Owner supplied a report fragment with marine fetch timestamps01:43:38–01:43:39UTC. It contains12 complete response records, allHTTP200, across forecast, air-quality, elevation, archive, marine and marine-wind. This provides live owner-run evidence of customer endpoint access; the previous pre-response failure is no longer present in these results. The exact earlier failure cause remains unconfirmed. The report begins within an earlier air-quality record and omits run metadata and preceding records: do not claim all18 requests or all four forecast locations were reviewed.

Seattle returned168 hourly/7 daily forecast periods and24 air-quality hours; four-city elevation and Mesa archive also succeeded. Pacific and Atlantic marine samples each returned168 hours, all requested marine fields present and168 matching atmospheric wind hours. Great Lakes returned168 wave/wind hours but no currents or sea-surface temperature, correctly normalized as partial. Inland Mesa returned no marine values despite available wind, correctly normalized as out_of_coverage. Separate marine/atmospheric grid provenance is retained. Provider model update time remains null; fetch time is not model issuance time. Model currents retain their coastal-navigation limitation.

Visible provider-reported cost headers total17.7 weighted units for the12 complete records, matching those records' estimates. This is a subtotal, not full-run or invoice consumption. All12 local in-memory cache replays succeeded; no deployed/global caching or scalability conclusion follows. Sanitized evidence is in docs/data/openmeteo-capacity/verification-status.json. No further provider requests were made to review this attachment.

PEI-2.5 customer access and PEI-2.3 marine sample-contract verification now have positive owner-run evidence. Overall status remains Implemented — acceptance pending: omitted report metadata/earlier locations, deployed routing/secret/configuration checks and physical-device acceptance remain. No Worker deployment, secret changes, live app activation or release was performed. Next step is the scoped development rollout review; the missing beginning of the existing report can complete the audit without rerunning provider requests.

## Phase 2D.2 — controlled development activation

December31, 2026. The isolated development Worker `omniwx-api` is commercially configured and deployed at [https://omniwx-api.omniwx.workers.dev](https://omniwx-api.omniwx.workers.dev). Deployment version: `5935d0e6-9d23-4705-b673-137dc9234376`. The development secret list contains `OPEN_METEO_API_KEY`; no secret value was read or emitted. Production `omniwx-api-production` was not deployed or modified.

Development isolation was verified before deployment: D1 `omniwx-dev`, R2 `omniwx-radar-assets-dev`, rate-limit namespace `2026111301`, and dedicated marine limiter namespace `2026111303` are separate from production D1 `omniwx-prod`, production R2 and production rate-limit namespaces. Development vars are commercial/professional with cache namespace `phase2d2-dev` and `MARINE_FORECAST_PROVIDER=open-meteo`. Production source configuration explicitly remains disabled for Open-Meteo and marine activation.

The first deployment correctly kept marine fail-closed because the dedicated limiter was absent. After adding `MARINE_FORECAST_LIMITER` at30 requests/60seconds, the Worker was redeployed. Bounded smoke checks returned HTTP200 for health, current conditions, air quality, astronomy location and live marine forecast. A small Sky Score grid returned HTTP503 `sky-grid-insufficient-data`, preserving the scientific missing-data guard. Offshore marine returned live seven-day data with joined atmospheric winds; inland handling remains explicit. No provider fallback or production request was used.

The full Worker suite passes **168/168 tests across17 files**. Two activation-era fixture assumptions were corrected: local test bindings no longer enable marine without a test limiter, and the astronomy compatibility cache key uses `phase2d2-dev`. These are test-environment corrections only.

Phase2D.2 remains development-only. Physical Android validation, native rebuild decision, production rollout, and exact-build release work remain pending. No commit or push was made.

## Production activation — December 31, 2026

Production activation was approved and completed after the owner provisioned
`OPEN_METEO_API_KEY` through the WSL Wrangler prompt. The production variables
are now commercial/professional with cache namespace `phase2d2-prod` and
`MARINE_FORECAST_PROVIDER=open-meteo`. The deployed production version is
`49c38e6c-1733-4f92-9a64-c17786106ac6`.

Bounded smoke checks returned HTTP 200 for the Mesa Hourly route and the
Southern California marine forecast route. The Hourly response contained
temperature, cloud cover, precipitation probability and wind arrays; the
marine response contained wave, swell, current, sea-surface-temperature and
joined atmospheric wind fields. Secret values were not read or logged.

The app release candidate remains suitable for endpoint testing because the
route contract is unchanged. Physical-device acceptance should now confirm
Hourly recovery, marine forecast rendering, attribution, cache behavior and
background/resume handling.

Android preparation note: `npm run build:android:dev` intentionally stops before producing a release AAB because `android/app/build.gradle` requires release AABs to use the production API. This is a release-safety guard, not a build failure in the Worker integration. For physical development testing, use a debug APK with `OMNIWX_API_ENV=development` and the development API base, or use the existing development client; do not use the production release AAB builder for a development endpoint.
