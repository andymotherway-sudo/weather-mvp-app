# OMNIwx Historical Feature Preservation and Regression Audit

**Audit date:** December 31, 2026  
**Repository:** `main`, local HEAD `d492a04`  
**Scope:** complete reachable Git history, current app/Worker/native sources, tests, and canonical documentation. No build, deploy, commit, or push was performed for this audit.

## Executive assessment

OMNIwx has a broad, integrated alpha surface. The historical review found one clear accidental regression with a single root commit and two related map-coverage gaps. Commit `d91e319` (June 10, 2026, “Stabilize global map performance”) removed twelve global Nautical areas and removed the model-area station fallback. That change explains the loss of Australia, England, North Sea, Mediterranean, and other global selections. The local restoration commits `1c4cd52` and `d492a04` restore the catalog, model-point behavior, and a conservative polygon fallback; both are preserved in the current tree.

The review also found several deletions that were deliberate migrations rather than customer regressions: the old nautical map, mock weather API, legacy radar layer files, tutorial surface, and aviation widget provider all have current replacements. Great Lakes buoy data remains sourced from the global NDBC feed, but official NWS zone coverage and map polygons are provider-dependent; the fallback now makes the curated areas visible while live acceptance is still required. No source inspection can substitute for exact-build device and live-provider verification.

## Evidence and method

- Inspected all reachable commits and deletion summaries, including more than 500 commits after `d91e319`, release-like history, branches, current app/Worker/native code, tests, and canonical docs.
- Used `git log -S`, parent/child comparisons, file history, and current references to distinguish a deletion from an intentional replacement.
- Current local validation: focused marine foundation suite **7/7** and `npm run lint` **0 errors, 108 existing warnings**. The prior repository baseline of **100 application tests** and the Phase 2 records remain historical evidence; they were not reclassified as new audit runs.
- No physical device, live provider, Play, Worker deployment, or production traffic acceptance was performed here.

## Confirmed regressions

| ID | Feature | Last known good | First bad | Current state | Priority |
| --- | --- | --- | --- | --- | --- |
| REG-NAUT-01 | Global Nautical area catalog | `d91e319^` contains Australia, England/North Sea, Mediterranean, Caribbean, Indian Ocean, Southern Ocean, and other model areas | `d91e319` deletes twelve `MARINE_AREAS` entries | Restored by `1c4cd52`; catalog and selection tests pass | P0 |
| REG-NAUT-02 | Model-area station fallback | `d91e319^` creates a model station at the area center when no tide station exists | `d91e319` removes the fallback and falls through to Newport | Restored by `1c4cd52`; live model-point acceptance pending | P0 |
| REG-NAUT-03 | Great Lakes map visibility | Historical static area catalog and later named-lake expansion (`9479da4`) provide lake coverage | Map migration/official-zone dependence can leave lakes without returned polygons | `d492a04` merges curated viewport polygons with Worker results; buoy feed remains global NDBC | P1 |
| REG-MAP-01 | Old map layer implementation | Legacy layers existed before `d91e319` | `d91e319` deletes old files during a map architecture migration | Current MapLibre controller/provider/layer stack is present; this is an improved replacement, not an accidental loss | P2 |

## Geographic Nautical preservation matrix

`Code present` means the current source has a catalog or route. `Runtime pending` means a live provider and exact-build device check is still required. The polygon fallback is a display aid derived from curated area bounds; it does not fabricate official bulletins or buoy observations.

| Region | Catalog | Polygon/map | Model point | Buoy/observation | Official bulletin | Acceptance |
| --- | --- | --- | --- | --- | --- | --- |
| Great Lakes (Superior, Michigan, Huron, Erie, Ontario) | Code present | Fallback restored | Code present | Global NDBC path | NWS/provider-dependent | Runtime pending |
| Puget Sound / Pacific NW | Code present | Worker + fallback | Code present | NDBC | NWS | Runtime pending |
| California coast | Code present | Worker + fallback | Code present | NDBC | NWS | Runtime pending |
| Gulf / Atlantic US | Code present | Worker + fallback | Code present | NDBC | NWS | Runtime pending |
| English Channel / UK shipping | Code present (`a11e6cf`) | Worker + fallback | Code present | NDBC where available | Met Office/provider-dependent | Runtime pending |
| North Sea / Baltic / Mediterranean | Code present | Fallback restored | Code present | NDBC where available | Provider-dependent | Runtime pending |
| Australia east/west, Tasmania, New Zealand | Code present | Fallback restored | Code present | NDBC where available | BOM/provider-dependent | Runtime pending |
| Indian Ocean / Arabian Sea / Bay of Bengal | Code present | Fallback restored | Code present | Sparse NDBC coverage | Provider-dependent | Runtime pending |
| Inland Arizona | Code present | Map context only | Model point supported | No marine buoy expected | No marine bulletin expected | Correct unavailable state |

## Feature-preservation matrix

| ID | Domain/workflow | Current entry points | Provider/source | Status | Required acceptance |
| --- | --- | --- | --- | --- | --- |
| LAND-01 | Current, hourly, daily weather | `app/(tabs)/index.tsx`, `hourly.tsx` | Worker/Open-Meteo/NWS | Preserved | Exact-build location and lifecycle checks |
| MAP-01 | Explore/Animate/Inspect radar | `app/(tabs)/maps.tsx`, `app/lib/maps/*` | WeatherPower, MRMS, Level III, IEM, RainViewer | Preserved replacement | Product legends, fallback, export and device checks |
| ASTRO-01 | Astronomy and Sky Score | `astro-map.tsx`, `astronomer.tsx`, `app/lib/astro/*` | Open-Meteo/astronomy services | Partially implemented | Missing-data eligibility and site-local window validation |
| SPACE-01 | Solar/aurora/space weather | `solar.tsx`, `app/lib/aurora/*`, `spaceweather/*` | NOAA/OVATION and related feeds | Preserved with integrity work pending | Remove unsupported viewing percentages; verify factor freshness |
| NAUT-01 | Area selection and marine map | `nautical.tsx`, `areas.ts`, `useMarineMapLayer.ts` | NWS, BOM, Met Office, ECCC, NDBC | Restored/acceptance pending | Global and Great Lakes device matrix |
| NAUT-02 | Marine point/model outlook | `liveMarineForecast.ts`, `MarinePointForecastInspector.tsx` | Open-Meteo Professional plus NDBC | Mixed: live bridge plus fixture inspector | Confirm live route, field labels, and remove fixture from operational path |
| AVI-01 | Airport and route awareness | `aviation.tsx`, `aviation-map.tsx`, Android widgets | METAR/TAF and Worker sources | Preserved replacement | Widget, Auto, METAR/TAF, route checks |
| WXLAB-01 | AFD/HWO and forecast analysis | `components/wxlab/*`, `app/lib/nws/*` | NWS official text/graphics | Preserved | Source wording, valid time and location checks |
| ALM-01 | Almanac, records, extremes | `almanac.tsx`, `extremes.tsx` | Worker/Open-Meteo/climatology | Preserved | Provider and cache acceptance |
| APP-01 | Widgets, Android Auto, export, notifications | `android/*`, `app/lib/notifications/*`, export modules | App state plus provider routes | Preserved with device gates | Background, parked Auto, lock-screen, export and notification opt-in checks |

## Intentional retirement or improved replacement

| Historical deletion | Evidence | Classification |
| --- | --- | --- |
| `28e6dcc` deleted `app/(tabs)/nautical-map.tsx` | Map capability is integrated into current `maps.tsx` and `useMarineMapLayer` | Improved replacement |
| `7aab0cb` deleted mock `app/lib/weather/api.ts` | Current weather reads use Worker/provider hooks | Intentional provider migration |
| `d91e319` deleted legacy radar/satellite layer files | Current radar controller/providers and MapLibre layers exist | Architecture migration; verify behavior, not file presence |
| `baff033` deleted legacy aviation widget provider/layouts | `OmniwxAirportBoardWidgetProvider`, route briefing provider, and shared data exist | Improved replacement; device acceptance pending |
| `355757a` deleted old tutorial component/assets | `app/lib/learn/tutorial.ts` and handbook surface exist | Improved replacement |
| `d6c1f40` removed stale planning documents | Current canonical docs remain | Documentation consolidation |
| `6ec3680` deleted `forecastNuance.ts` | Current NWS/land insight modules provide successor behavior | Replacement; no evidence of customer regression |

## Dormant, fixture-backed, or provider-blocked functionality

- `MarinePointForecastInspector` and `MarineForecastTimeline` contain explicit fixture-data states. They must not be described as live spatial marine forecasts until a provider-backed point route is accepted.
- The Worker marine route is fail-closed when provider/limiter prerequisites are absent. Production status must be checked from deployment evidence, not source comments.
- Plus/account screens explicitly defer purchases and charges. Billing remains intentionally inactive.
- Notifications are user-controlled and off by default; no automatic activation is implied.

## Permanent preservation guideline

Every feature restoration or replacement must record the last known good commit, first bad commit (if known), current replacement, source/provider, and acceptance evidence. A feature is not considered preserved because a file or label exists. Release review must exercise each high-value workflow through its visible entry point, including hidden routes, widgets, Android Auto, exports, map fallbacks, location changes, and unavailable states. Provider-dependent coverage must be tested in representative geographic fixtures and on an exact release artifact. Retiring a feature requires an explicit product decision and a documented replacement or user-facing removal; performance refactors may not silently delete coverage.

## Recommended next release scope

1. Add the geographic matrix above to exact-build device acceptance, with Great Lakes polygons and buoys explicitly checked.
2. Verify global model-point requests do not substitute Newport or another stale US station.
3. Confirm live Worker/Open-Meteo marine route status and fixture/live separation.
4. Run the existing radar, Nautical, widget, Android Auto, export, and location-transition regression suites on the release candidate.
5. Keep all further catalog or provider changes out of the release until the matrix passes.

## Phase 2 priorities

First complete the Nautical coverage/device matrix and provider-backed point forecast acceptance. Next close the Sky Score and aurora integrity gaps, then perform a cross-surface release audit for widgets, Android Auto, exports, and background lifecycle. New radar products, Briefing/Discovery, billing, and terrain work should remain outside this restoration phase.

## Nautical coverage follow-up — January 1, 2027

The additional history review covered `28c2cd9`, `a13aa82`, `86cfc6c`, and `d91e319`. Earlier New Zealand coverage is METAREA-scale geometry (especially METAREA XIV) and global model-area context; no deleted New Zealand coastal polygon dataset or machine-readable coastal-zone asset was found in reachable history. `a13aa82` adds generated Australian BOM polygons, while `86cfc6c` adds generated UK Shipping Forecast polygons. `d91e319` removed the older catalog from the app and introduced the Worker manifest migration; it did not remove a detailed New Zealand coastal dataset.

MetService publicly documents 18 large New Zealand coastal forecast areas and offers a secured commercial Marine API. Maritime New Zealand's Radio Handbook publishes coordinate descriptions for five oceanic bulletin areas, not a redistributable coastal GIS dataset. LINZ publishes maritime boundaries under its own data licensing, which are legal limits rather than MetService forecast areas. No authoritative, reusable New Zealand coastal forecast polygon feed was identified in this pass; no geometry has been fabricated.

The map now suppresses a coarse METAREA context area only when its own bounds overlap a precise official regional area in the current response. This keeps New Zealand and unrelated Pacific context when detailed Australian, UK, NWS, or ECCC coverage is elsewhere in a mixed viewport.

The latest local corrections are `f4d58b9` (selected marine-zone coordinates reach the model forecast) and `5ae5628` (coarse context hidden over precise official polygons). This follow-up adds exact map-tap coordinates to polygon navigation and records the geographic limitation above; no Worker or release change is included.
