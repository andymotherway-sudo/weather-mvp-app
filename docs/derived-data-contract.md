# OMNIwx Derived Data Contract

Last audited: November 29, 2026

## Purpose

This is the source-of-truth contract for calculated or combined values shown by
OMNIwx. A metric may be displayed only when its source, transformation,
freshness, unit, and unavailable behavior are known. It is not a safety
authorization: aviation and marine products remain supplemental information.

## Shared Rules

- Preserve the upstream observation or forecast timestamp where it exists.
- Do not replace a missing observation with a plausible-looking value.
- Label model-derived data as a forecast or model output, not an observation.
- Keep unavailable fields unavailable (`--`, empty state, or a specific source
  error); do not infer them from unrelated measurements.
- A cached value is eligible for display only within the feature's documented
  freshness window and must identify that it is cached or stale.
- UI rounding is display-only. Calculations retain source precision until the
  final formatted value.

## Sky Score

| Item | Contract |
| --- | --- |
| Canonical calculation | `app/lib/astro/skyScore.ts` computes a 0-100 heuristic score from forecast cloud layers/total cloud, visibility, humidity, surface wind/gusts, darkness, moon, aerosol and site inputs. It is not a direct astronomical observation. |
| Primary source path | `app/lib/astro/locationAstro.ts` reads worker-proxied hourly forecast fields. `app/lib/astro/openMeteoAstro.ts` requests the declared Open-Meteo hourly fields through `/api/openmeteo/hourly`. |
| Cloud layers | Low, mid, and high cloud cover are percentages. The widget uses the best observing window's first hourly timestamp when available; it no longer selects an arbitrary hour merely because it has the same rounded peak score. |
| Quality and missing input | `assessSkyScoreDataQuality` reports `complete`, `partial`, or `insufficient`; missing cloud input makes the result insufficient. Missing visibility, humidity, or wind reduces data quality rather than becoming a claimed observation. |
| Rounding | The widget displays whole percent cloud layers and an integer score. |
| Cache | React Native writes `omniwx:skyScore:v1:<lat>,<lon>`; Android accepts it for six hours. The Android fallback `/api/astro/inspect?...&hour=0` has no verified hourly window and therefore says to open Space rather than inventing one. |
| Limitation | `seeing` is explicitly a surface-stability proxy, not defensible astronomical seeing. Sky Score is an advisory heuristic. |

## Marine

| Item | Contract |
| --- | --- |
| Tide predictions | NOAA CO-OPS predictions are requested for the selected station with `datum=MLLW`, local standard/daylight time, English units, and high/low interval. They are predictions, not observations. |
| Wave, swell, wind, sea temperature and pressure | The worker route `/api/marine/conditions` supplies a typed `MarineConditions` payload with the declared `modelSource` and `observedAt` fields. The source label must remain visible wherever values are combined. |
| Wind fallback | When marine conditions have no wind, the app may use `/api/current` through the worker, converting km/h to knots by dividing by `1.852`. The source is marked `Worker current proxy`; it must not be represented as a buoy observation. |
| Missing source behavior | No coordinates means no marine lookup. A NOAA tide failure returns an empty prediction set, never a synthetic tide curve. Missing marine fields remain null. |
| Issuance time | An official forecast without an upstream issue time is shown as `Issued time unavailable`; device time is never substituted. |
| Safety | Marine metrics are supplemental; official marine forecasts and warnings supersede any OMNIwx summary or heuristic. |

## Aviation

| Item | Contract |
| --- | --- |
| Current conditions | METAR values are current airport observations. The Android widget searches selected ICAO first, then a bounded nearest-station fallback. The station identifier and observation age must be displayed with the result. |
| Forecast conditions | TAF is a forecast product, not a METAR continuation. It is unavailable when no verified TAF is returned. |
| Flight category | VFR/MVFR/IFR/LIFR is an upstream METAR category when provided. OMNIwx does not infer a category from missing ceiling or visibility. |
| Missing source behavior | A failed source or absent field is shown as unavailable. It must not be replaced with a plausible ceiling, visibility, or wind. |
| Safety | Aviation widgets and screens are situational awareness only, not flight planning, navigation, or dispatch authority. |

## Almanac And Climate

| Item | Contract |
| --- | --- |
| Normals | `/api/almanac/climo` returns monthly normal high/low values. The native widget reads the current month and retains all twelve values only for the annual climate arch. |
| Records | Today-record data is read from the app cache and joined only when it is available; it does not alter climatology normals. |
| Display | Normal temperatures are formatted after retrieval; chart data retains the source values. A selected date must state whether it represents observed, forecast, or seasonal-normal context. |
| Missing source behavior | Missing normals or records remain unavailable. No seasonal value may be presented as an observed daily extreme. |

## Verification And Follow-up

- `npm run test:derived-data` covers missing cloud input, tied peak-window
  selection, safe fallback selection, missing marine wind/wave values, and
  missing aviation observation fields. Native cache freshness and provider
  outage states remain covered by source-specific device acceptance below.
- Add device evidence for populated, loading, stale, and unavailable states to
  the relevant product acceptance records before any release claim.
- Review worker endpoint contracts whenever a provider or response shape changes.
