# Marine Spatial Forecast Map Assessment

Status: planning only. No provider has been activated, no commercial key has
been deployed, and no map layer is enabled by this assessment.

## Current Boundary

`marine-forecast-v1` and the Open-Meteo Worker adapter provide a forecast for
one requested coordinate and preserve the returned grid coordinate. That is
appropriate for the Nautical dashboard and point inspection, but cannot
produce a scientifically valid wind, wave, swell, or current map. The
seven-day fixture is therefore development-only and excluded from release
builds.

Each live map frame needs a provider/model ID, true valid time and run time,
coverage bounds, grid resolution/projection, explicit units and direction
semantics, and an XYZ/WMTS tile, vector-tile, COG, or explicitly licensed grid
that OMNIwx can render. Wind and waves are *from* true north; currents are
*toward* true north. Missing components stay unavailable.

## Provider Options

| Option | Coverage/capability | Map implementation | Licence and cost position |
| --- | --- | --- | --- |
| Open-Meteo Marine | Global/model-dependent coordinate forecasts for waves, swell, currents, and SST. Published model resolutions range roughly 5-25 km. | **Not a direct map source.** The existing JSON API is point forecast only; a map needs approved grid-processing rights or a separate tile product. | Customer API enables commercial use. Published Standard/Professional call budgets are 1M/5M monthly. Confirm rendered-derivative and caching rights before building tiles. |
| Stormglass Marine | Global API for wind/gust, waves/swell, currents, and water temperature. | Point forecast first. Spatial map use needs an enterprise/tile arrangement or licensed rendering pipeline. | Published commercial plans begin at EUR19/month (500/day), EUR49 (5,000/day), and EUR129 (25,000/day). Confirm redistribution and caching terms. |
| NOAA/NCEP WaveWatch III / GFS Wave | Public global model grids. | Requires OMNIwx-operated GRIB/NetCDF ingestion, reprojection, styling, tiling, storage, and monitoring. | No commercial API fee, but no commercial SLA; this is deliberately out of scope. |
| Specialist tile agreement | Vendor-dependent native tiles or grid-rendering rights. | Best fit: immutable provider tile keys with MapLibre raster/vector sources. | Require written mobile display, Cloudflare cache, retention, attribution, model, coverage, and SLA terms. |

Sources: [Open-Meteo Marine API](https://open-meteo.com/en/docs/marine-weather-api),
[Open-Meteo pricing](https://open-meteo.com/en/pricing), and
[Stormglass Marine API](https://stormglass.io/marine-weather/).

## Worker and Cache Design

1. The app requests a Worker-owned frame manifest; no provider key or private
   upstream URL reaches the client.
2. The Worker validates layer, coverage, valid time, and bounded z/x/y before
   it fetches upstream data.
3. Cache immutable tiles by `{provider}/{model-run}/{validAt}/{layer}/{z}/{x}/{y}`.
   Cache manifests for 5-15 minutes and tiles only for the licensed retention.
4. Keep only active/previous/next frames in MapLibre; cancel stale prefetches.
   Never download a seven-day imagery set during scrubbing.
5. On stale, offline, missing, or out-of-coverage data, disable that layer and
   preserve the camera, selected point, area, buoy, and tide station.

## Capacity Planning

For 256px compressed tiles around 15-50 KB, 40-100 viewport tiles/layer, four
layers, and three resident frames imply roughly 7-60 MB before texture
overhead. Prefetch only the selected layer unless users explicitly switch it.

| MAU | Planning implication |
| --- | --- |
| 100 | Validate freshness, cache correctness, and field provenance first. |
| 1,000 | Add telemetry, abuse controls, and bounded cache keys; tile variants become the main cost risk. |
| 10,000 | Price cache egress/storage, concurrency, provider tile redistribution, and severe-weather burst capacity contractually. |

Do not quote a fixed provider or Cloudflare total until tile format, active
regions, update cadence, cache rights, and retention are selected. The
Open-Meteo point-forecast price is not evidence that a tile service is allowed.

## Activation Blockers

1. Approve a provider with genuine spatial frames or explicit rendering rights.
2. Confirm commercial licence, attribution, cache/retention, redistribution,
   SLA, and regional coverage in writing.
3. Define source-to-layer field mapping, units, direction convention, and
   model provenance for each map layer.
4. Provision Worker secret, rate limiter, telemetry, bounded cache, and a
   non-production validation route.
5. Validate time synchronization, missing frames, offline behavior, playback,
   and Android gesture/camera preservation on a device.
