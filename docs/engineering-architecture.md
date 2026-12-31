# Engineering Architecture

WeatherPower shared-delivery protection was deployed with approval on December 30, 2026. See
[provider protection](weatherpower-provider-protection.md) for the named Durable
Object cache/admission design, operational controls and capacity-test limits.

## System Shape

```text
React Native / Expo app
  -> app and component feature code
  -> native Android: widgets, Android Auto, video export
  -> Cloudflare Worker: cache and provider normalization
  -> public and licensed weather providers
```

The app is Android-first. Native code owns Android platform work; React Native
owns shared product flows. The Worker aggregates and caches only where it adds
clear value. Do not rebuild working backend services simply to move code.

## Repository Boundaries

| Area | Responsibility |
| --- | --- |
| `app/` | Expo Router screens, feature state, and user flows. |
| `components/` | Reusable visual primitives, charts, map effects, and screen sections. |
| `app/lib/` | API clients, transforms, feature utilities, map state, and data hooks. |
| `android/` | Widgets, Android Auto, Android video export, Gradle, and release output. |
| `omniwx-api/` | Cloudflare Worker caching, aggregation, and normalized server responses. |

## Data Integrity Contract

Every displayed observation or forecast must identify, directly or through its
feature, a real source, transformation, timestamp, and freshness. Missing,
stale, unavailable, loading, and error states must be explicit.

- Never invent observations, radar imagery, scores, timelines, or intermediate
  animation frames.
- Keep chronological frames in chronological order and preserve source times.
- Use bounded retries and cached successful work for transient failures.
- Separate observed, forecast, modeled, and derived values in UI copy.
- Safety-sensitive aviation and marine views are supplemental informational
  tools, not primary navigation or safety instruments.
- The inactive seven-day Marine Outlook pipeline keeps licensed provider keys
  only in the Worker, caches a selected marine point for one hour with up to
  twelve hours of explicitly stale fallback, and preserves the requested and
  returned grid points separately. The app normalizes the provider response
  through `marine-forecast-v1`; it never infers swell or current components.
- The Marine map forecast timeline is control-only until a licensed spatial
  raster or vector provider is approved. Its seven-day fixture is
  development-only and excluded from release builds. It may scrub actual
  point-forecast valid times for fixture review, but it must not construct a
  colored map or activate a layer from a single returned grid point. Timeline
  state never writes to MapLibre camera state.
- Marine point inspection preserves both the user-selected coordinate and the
  provider-returned grid point. Buoy comparison requires a compatible physical
  variable and a matched valid time; model comparison requires independently
  sourced, alignable fields. Absent either condition, the UI shows an
  unavailable state and no consensus or skill claim.
- Marine weather-window screening is preference-based, not a risk certification.
  It requires wind, gust, wave height, swell period, and direction before an
  interval can be labeled lower demand; missing fields are incomplete. Interval
  selection writes only the existing forecast timeline frame and never changes
  camera, map location, or routing state.

## UI System

Use shared tokens and components instead of screen-specific one-offs:

- Deep navy atmospheric surfaces, semantic accents, sufficient contrast, and
  restrained borders.
- Clear typography hierarchy, compact density, aligned numeric values, and
  consistent unit/rounding rules.
- One scroll owner per sheet or drawer. Bottom sheets begin at the usable bottom
  edge, respect system insets, and leave controls reachable.
- Shared loading, empty, unavailable, error, and stale-data states.
- Source and freshness labels appear when their absence could mislead.

## Performance Rules

- Widget refreshes use cached shared data and do not drive foreground app work.
- Map and animated-background work must pause or throttle when not visible.
- GeoColor and other imagery requests are bounded by concurrency and cache
  rules; use existing cached imagery before requesting a provider again.
- WeatherPower national history requests use 60/120/180 minutes and at most
  15/30/45 timestamped frames. Product and duration identify client/Worker
  caches. Playback retains three raster slots; exports prepare at most two
  frames concurrently. Isolate-local coalescing does not guarantee global
  upstream request deduplication across Cloudflare edge locations.
- Marine forecasts are on-demand only. Activation requires an approved
  commercial provider, Worker secret, rate-limit binding, provider telemetry,
  and a separate deployment decision.
- Future marine map playback may prefetch only adjacent valid-time frames; it
  must not fetch a seven-day imagery set during timeline scrubbing.
- Long video exports run in native user-initiated background execution with
  progress, durable job state, cached source frames, and completion notices.
- Profile device behavior before attributing app slowness to a visual change.

## Baseline Checks

Run the applicable checks before handoff:

```powershell
npx tsc --noEmit
npm run lint
cd android
.\gradlew.bat :app:compileReleaseKotlin
```

Use `git diff --check` for every change. A successful build alone is not
product acceptance; validate high-risk changes on a representative device.

WeatherPower legends use a dated provider-catalog snapshot with product-specific
units and numeric color-stop positions. The shared WeatherPowerLegend serves
national Inspect and Storm Scope without changing sources, camera state, or
fallback/local legends. It adds no runtime provider requests. See
radar-operations.md for provenance and same-frame tile equivalence evidence.

MapRenderer renders preloaded and visible radar tiles through one
RadarRasterSources list keyed by the full tile URL template. Shared frames keep
their React/native source identity when promoted or demoted; URLs are deduplicated
and sorted to keep shared children in the same relative order. Separate lists
with identical native IDs caused remounts on promotion. Reconciliation tests
cover promotion, demotion, wraparound, and product replacement. Camera ownership
and the existing visible/preload limits are unchanged.

### MRMS initial rendering

The controller holds initial MRMS playback for native map-wide full-render completion, bounded at 12 seconds. The callback never writes the camera and does not certify coverage or successful tiles. Late callbacks from another product context are ignored. A stalled render releases playback but retains loading feedback. Timeline requests coalesce by product/duration/freshness policy and retain at most 12 recent histories; fetch and body reading have a 20-second abort deadline.

The MESH_Max_30min hail candidate maps to WeatherPower hail with a required window=30. Both history keys and tile requests reject other accumulation windows. History cache identity includes that window, separately from playback duration. The UI/export title identifies the 30-minute radar estimate; the legend uses provider inches and a neutral raster color transform. Production hail activation was explicitly approved and deployed as efd91f4f-c4fa-4fe3-bdef-9d23971f1cd0; authenticated history/tile checks passed. The user subsequently reported the result looks good; active-event validation remains open.


### Precipitation accumulation (1.1.369 / 10387)

Seven explicit MultiSensor_QPE_<01|03|06|12|24|48|72>H_Pass2 identifiers map to WeatherPower rain with a required window. Window identity is retained in history coalescing, edge-cache keys, tile requests and frame-prefix validation. The app requests a fixed 180-minute history because Pass2 is delayed and hourly; it preserves actual sparse analyses rather than manufacturing four-minute frames. The latest analysis must be no more than 180 minutes old. This freshness limit does not turn delayed data into live conditions.

Totals has a separate accumulation selector and inch scale from the provider catalog. The map shows delayed-analysis wording and the accumulation end time; export titles retain the accumulation period and estimate label. RainViewer fallback remains reflectivity, with its own legend. Existing 12-entry history caching, loading deadline, raster-source limits and MapLibre camera ownership are unchanged. Production rainfall activation was approved and deployed as c46bb934-fec4-4665-bb1a-544d03aa5ec7. Authenticated histories and same-frame tile parity passed for all seven periods. Six national product families are deployed; rainfall device acceptance remains pending.


### WeatherPower Level III delivery foundation (deployed)

A separate /v1/radar/weatherpower/level3 route family serves the candidate N0B/N0G adapter in weatherPowerLevel3.ts. It is independent of paused owned-Level-III manifests and does not alter client selection. It validates station/product/key/time provenance, enforces a 30-minute latest-scan freshness limit, caps histories at 60 native frames and expires cache entries without indefinite stale fallback. A 12-second deadline covers fetch and body consumption; provider-owned redirect destinations and matching radar paths are enforced before forwarding the Worker-only key. Histories coalesce per isolate and include station/product/duration in cache identity. See radar-operations.md for tests, public samples and deployment gates. Production activation was explicitly approved as 09f207ce-9145-4f11-a00b-bac392e7cc22 from commit 407091c. Authenticated ATX/IWA histories and same-frame PNG parity passed for N0B/N0G; Android integration follows in candidate 1.1.370 / 10388 below.

### Single-site Android client — 1.1.370 / 10388

The internal level3 provider ID now uses only the dedicated WeatherPower Worker routes, not owned ingestion. N0B and the app N0U selection map to provider N0B/N0G. The client validates source, site, product, units and exact immutable key/time identity, rejects future/old or duplicate frames, caps at 60, and requires the latest scan within 30 minutes. History is 60/120/180 minutes. A bounded eight-entry 60-second cache isolates station/product/history; identical requests coalesce and have a 15-second abort deadline.

Controller selections mask stale asynchronous station/product responses and reset playback context on provider/fallback/history changes. IEM fallback retains only compatible timestamped scans; base and storm-relative velocity no longer substitute for one another. WeatherPower tiles use a neutral raster transform and the dated single-site catalog scale; exports capture the current provider credit and quantity/units. Initial-render playback hold also covers WeatherPower single-site imagery. Existing camera code is unchanged. Worker deployment 09f207ce-9145-4f11-a00b-bac392e7cc22 supplies these routes; this increment is app-only.

### Street basemap — 1.1.371 / 10389

MapRenderer uses MapTiler streets-v4-dark / streets-v4 from the existing public app key. Both live styles were checked for the No access road outline insertion anchor on December 30. Tile and local-image radar layers use belowLayerID at that anchor, keeping road hierarchy and labels above radar while preserving the existing stable raster source lifecycle and camera props. The existing CARTO no-key fallback remains unchanged. Android MP4 export uses the matching streets-v4-dark raster basemap (radar is still composited over that raster). No claim of exact live/export layer-order parity is made.

Style reference: https://www.maptiler.com/maps/streets/ . Street detail emerges with zoom; the metro-wide view does not show every residential road.

### Dual-pol extension — candidate 1.1.372 / 10390

The dedicated WeatherPower Level III allowlist now includes N0C and N0X in source. N0C requires empty provider wire units and displays unitless; N0X requires dB. Client and Worker reject cross-product identities and mismatched units. Both reuse the existing bounded histories, caches, coalescing, deadlines and freshness checks. IEM automatic fallback is limited to compatible reflectivity/base velocity; CC/ZDR have explicit unavailable states. Manual IEM selection resets a dual-pol selection to reflectivity. Known dual-pol legends remain available during loading, while imagery attribution and exported quantity follow the actual selected source. Production activation and authenticated parity are pending approval; the deployed adapter still supports N0B/N0G only.

### Phase 2C — centralized Open-Meteo access (local, not activated)

All Open-Meteo builders in the legacy Worker now use a lexical provider transport backed by request-local AsyncLocalStorage. The reusable `services/openMeteoProvider.ts` maps only known HTTPS endpoints, authenticates with a Worker header, validates bounded requests and caches credential-free identities. Pending requests share buffered data rather than request-owned response streams. Per-isolate admission/coalescing/backoff is explicitly not a global quota guarantee. No infrastructure binding was provisioned.

Android Auto and historical day context migrate to fixed Worker routes; existing forecast/model/astro/AQ/current/widget routes retain contracts. Seven-day marine uses UTC marine+atmospheric responses with distinct grid provenance. Production configuration remains unchanged; coordinated Worker acceptance must precede a new app release. See [Phase 2C provider report](openmeteo-commercial-readiness.md) for the complete inventory, controls, model and acceptance gates.


### Phase2D.1 collection reuse

Open-Meteo fixed Extremes batches now use one metric source and900s raw retention, with unit conversion at presentation and canonical fixed-dataset response identities. Astronomy exact-coordinate inputs use120s point caches retaining full UTC-day fields; selection/scoring still uses exact valid hour, existing sampling resolution and missing-data guards. Per-point retention is bounded by the raw response's original remaining TTL. Overlapping batches fetch only missing points. Background astronomy and nonselected Land collection are suppressed. These are POP-local/isolate-local savings; there is no global coordinator or account-wide semaphore. No new infrastructure/binding was added. See the provider report for CPU/bytes tradeoffs and the separately scoped shared-collection proposal.
