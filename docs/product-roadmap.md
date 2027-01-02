# OMNIwx Product Roadmap

**Authoritative Master Enhancement Initiative / Product Evolution and Intelligence Initiative (PEI) backlog. Phase 0 assessment, December 30, 2026. Baseline: main at `fbc1fc220bd6c1b6533dc5f5e76e9da60d7f1022`.**

This revision consolidates the former overlapping roadmap sections. PEI-1 through PEI-9 and all previously allocated PEI sub-IDs retain their subjects. [Radar operations](radar-operations.md), [release and quality](release-and-quality.md), [architecture](engineering-architecture.md) and [commercial/privacy](commercial-and-privacy.md) remain evidence/runbooks, not competing enhancement backlogs. Historical statements there must be read with their dates, not assumed current.

The historical preservation register is maintained in [Historical Feature Preservation and Regression Audit](historical-regression-audit.md). It is the supporting evidence for feature continuity, geographic Nautical coverage, intentional replacements, and release acceptance; it does not create a competing backlog.

Phase 0 changed only this roadmap. The user subsequently accepted Phase 0 and authorized Phase 1 source implementation; see the implementation record below. The working tree was clean at assessment start. Remote references and the two requested branches were inspected without checkout or merge. During Phase 0 no application functionality, release artifact, production configuration, subscription or infrastructure was changed, and no credentials were retrieved. The following assessment findings describe the Phase 0 baseline.

## Mandate and operating principles

OMNIwx is an Android-first weather workstation spanning everyday weather, radar, astronomy, space weather, marine, aviation, climatology and atmospheric science. Its differentiator should be explainable environmental planning across those disciplines.

- No generative AI or external LLM in the app. Use deterministic rules, physical relationships and appropriately validated statistics.
- Preserve shared glass, tokens, typography, navigation, Simple/wxLab/wxLearn, saved selections and MapLibre camera ownership. Reuse existing capabilities.
- Never fabricate observations, probabilities, confidence or spatial data. Missing inputs cannot improve recommendations. A quality flag is insufficient if an unsupported favorable score remains visible or ranked.
- Preserve original NWS wording, attribution, source/grid location and observation/issue/valid/fetch times. Keep observations, forecasts, tide predictions and derived indicators distinct.
- Marine and aviation remain supplemental awareness, not clearance/navigation certification. Sky Score is an observing-suitability heuristic, not validated optical seeing.
- WeatherPower and Open-Meteo Professional are **purchased, per owner confirmation**. Purchase does not establish correct configuration, available fields, production activation or acceptance.
- Keep owned MRMS/Level III ingestion paused. CC/ZDR activation and deferred rotation are separate decisions. No billing/paywall activation, additional purchases or provider contact is authorized here.

## Executive maturity assessment

OMNIwx is a substantial integrated alpha with a broad implemented surface, signed Android releases, automated checks and useful specialist foundations. It is not yet a commercially validated, scientifically consistent planning product: confirmed integrity defects remain, paid Open-Meteo migration is incomplete, marine planning remains largely fixture-backed, and nationwide radar capacity and the customer subscription lifecycle are unproven.

| Program | Status | Reconciled position |
| --- | --- | --- |
| PEI-1 Scientific accuracy and data integrity | Partially implemented | Provenance contracts exist; aurora percentages, score domains, missing inputs, location retention and Sky Score eligibility need correction. |
| PEI-2 Providers, infrastructure and reliability | Partially implemented | WeatherPower authenticated delivery/protection deployed; Open-Meteo purchased but not comprehensively integrated; device/cost evidence incomplete. |
| PEI-3 OMNI Briefing and shared intelligence | Partially implemented | Desk narratives, source-linked changes and live verification reusable; no shared cross-domain snapshot/briefing engine. |
| PEI-4 Sky Score 2.0 and Best Sky Tonight | Partially implemented | Single-location astronomy and Astro Map exist; terrain/window changes on a separate branch; multi-site ranking and calibrated seeing not shipped. |
| PEI-5 Marine intelligence | Partially implemented | Official bulletins, buoy/tide context and tested contracts exist; seven-day Outlook, point/timeline/windows remain development previews. |
| PEI-6 Storm Scope and advanced maps | Partially implemented | Six national MRMS families and local N0B/N0G deployed; streets/legends/exports exist; dual-pol gated; corrected rotation integration is prepared locally pending authenticated Worker activation and device acceptance. |
| PEI-7 Forecaster's Desk and specialist depth | Partially implemented | AFD/HWO, evolution, official graphics, live verification and airport/route awareness exist; historical skill/profile analysis incomplete. |
| PEI-8 Personalization, discovery and alerts | Partially implemented | Saved locations, settings and notification preferences exist; shared interest profiles/opportunity detection not operational. |
| PEI-9 Commercial and subscription value | Partially implemented | Free/Plus catalog, guest context, server entitlement logic/tests exist; purchase/restore/account and launch governance unfinished. |

### Evidence levels and release baseline

| Evidence | Verified scope / limitation |
| --- | --- |
| Code inspection this assessment | Main app, Worker, native sources, tests, canonical documents, named branches/commit. Findings concern inspected code, not newly observed weather. |
| Local validation this assessment | `node --test scripts/*.test.mjs`: **100 passed, 0 failed**. `npx tsc --noEmit` and `npm run lint -- --quiet`: passed. Some contracts are source assertions, not end-to-end tests. |
| Local diagnostic probes | Current normalization: input 1 gives 100; .01 gives 1; 50 gives 50. Same otherwise-clear site: the revised continuous cloud gate gives overcast Sky Score 0; all cloud fields absent is `insufficient`. `Number(null)=0` confirms parser hazard. Synthetic test inputs, not weather or calibration. |
| Existing CI, rechecked | [52805561231](https://github.com/andymotherway-sudo/weather-mvp-app/actions/runs/52805561231) passed on exact baseline `fbc1fc2`, including Worker type/unit/integration checks and selected app contracts. Worker suites were not rerun locally in this documentation phase. |
| Existing production evidence | Approved Worker `6237b500-17e2-482d-a9dc-d35704b343a1` recorded in preceding deployment session. Initial native-fetch failure corrected; four timelines, two PNG signatures, repeat edge hits, fallback and guards passed. No new live weather-provider calls in Phase 0. |
| Android artifact | Signed 1.1.373 / 10391, `builds/omniwx-alpha-1.1.373-10391.aab`, SHA-256 `23145971535663837141C28DEB8CB689D3E9421D7A8898D62541D8FAAD0C7FC3`. Existing release evidence; no new build. Play upload/exact-build device acceptance unconfirmed. |
| Physical-device/user reports | Prior background export, updated export presentation, Tops loading, IWA local imagery and street-map presentation accepted for reported sessions. Do not reopen them as unbuilt or extrapolate to 10391 screen-lock/network/reboot/all-device acceptance. |
| External research | Official Open-Meteo/Cloudflare documentation reviewed. Account invoice, subscription remaining quota, production secret/config readback not verified. |

## Branch reconciliation

Both requested remote heads exist. Their common base with main is `2c491f807f25763ab2ac7f6a0e6e869f12769a57`. Each adds one unique commit outside main. `git cherry` reports `+ d69876e`, not an equivalent merged patch.

| Reference | Actual content | Disposition |
| --- | --- | --- |
| `docs/omniwx-provider-handoff`, `6bea4ff05bbd57c5c478f2b86888738c7a732f29` | Only `docs/omniwx-codex-handoff.md`: provider activation cautions, PEI correctness and Sky Score review. | Not merged; documentation only. Requirements consolidated here. Its four-product/15-frame radar baseline is superseded by main. Paid Open-Meteo/customer-host checks, live marine and integrity tasks remain. Historical commands are not current authorization. |
| `feature/sky-score-terrain-and-field-conditions`, `d69876efc387c3b3c3cf38930e2073d9e36ea836` | Seven files: Land/Space screens; `locationAstro.ts`, `openMeteoAstro.ts`, `skyScore.ts`; Worker `index.ts`; sky contract tests. Adds finite terrain propagation, bounded elevation, cloud taper, missing-cloud withholding, site-local tonight/contiguous windows, exact-hour precipitation and setup advice. | **Implemented on separate branch**, not deployed/accepted. Main's five app files still match this branch's base; these changes were not independently incorporated. Main's Worker has newer radar changes; do not replace it wholesale. |
| Later main work | `218bc35` local radar; `823a63d` streets; `33692b1` dual-pol candidate; `2ecb7d2`, `8f96ff2`, `fbc1fc2` protection/recovery. | Independent later implementation. Preserve it all. CC/ZDR source exists but is intentionally disabled. |
| Existing main astronomy | Bounded elevation helper, quality metadata, precipitation/overcast limits already present; grid elevation null and `bortleLookup` terrain null. | Partial foundation. Branch completes plumbing and changes selection/limits. Neither baseline nor branch establishes calibrated optical seeing. |

Selective branch review must cover DST folds/gaps, pre-dawn/polar cases, stale current inputs, site/device zones, missing map/widget masks, finite values and app/Worker parity. Branch field advice hardcodes mph/metres, so unit preferences need reconciliation. Branch tests exist but were not executed here. No blind merge.

## Phase 0 findings versus investigations — historical baseline

| Finding / ID | Severity and repository evidence | Required outcome |
| --- | --- | --- |
| Kp-only viewing percentages — PEI-1.1 | P0; `app/(tabs)/solar.tsx:70` maps Kp to 0–98%, reused across cards. OVATION points in `app/lib/aurora/ovation.ts` omit a full provider issue/valid-time contract. Astro Map labels sampled values probability. | Separate activity, provider oval semantics and local darkness/cloud/geography; missing feed is not zero aurora. No invented viewing odds. |
| Score 1 becomes 100 — PEI-1.2 | P0; `app/(tabs)/index.tsx:926`, reproduced by local probe. | Explicit producer domain; no scale guessing by magnitude. |
| Missing weather improves suitability — PEI-1.3 | P0; `scoreGenericDay` at `index.tsx:1004` defaults missing precipitation/wind/gust to zero penalty. Generic flying/boating cards reuse it. | Essential-input eligibility and specialist context; no favorable recommendation from incomplete inputs. |
| Prior-location NWS periods retained — PEI-1.4 | P0; `app/lib/nws/useNwsForecastPeriods.ts:45` aborts old requests but retains data through new-location loading/failure. | Key rendered data to active coordinates; audit similar hooks without declaring every one defective. |
| Null grid values coerced to zero — PEI-1.7 | P0; `app/lib/astro/openMeteoAstro.ts:139`, `Number(v)` without null guard. Branch supplies guard. | Preserve null/invalid versus measured zero, including cloud/wind/precipitation. |
| Insufficient Sky Score still favorable — PEI-1.8 | P0; the historical missing-cloud probe returned 73 versus overcast 7; current eligibility withholds the missing case and the revised cloud gate drives complete overcast to 0. | Eligibility must control displayed scores/rankings/windows, not merely show a caveat. |
| Tonight selects multiple nights — PEI-4.3 | P1 correctness; `locationAstro.ts:922` filters all `isNight` rows from a four-day payload; current-condition correction can zero a nearest row within 90 minutes. | Site-local current/next night, contiguous hours and freshness; branch implementation still needs acceptance. |
| Marine provider acceptance — PEI-2.3 | Original adapter defects corrected locally in Phase 2C: verified marine host, separate UTC winds, destination/redirect/body/error controls. | Authenticated field/coverage and existing provider/key/limiter acceptance remain required before activation. See Phase 2C below. |
| NWS zero mph — PEI-1.5 | Unresolved investigation. Worker `parseNwsWindMph` at `index.ts:6570` preserves actual 0 mph, averages ranges, returns null for unsupported prose; original strings preserved. | Trace raw payload → parser → period selection → UI. Distinguish calm, missing, unit and stale-location effects; no invented correction. |
| Rotation identity/scale — PEI-6.4 | Provider correction verified by six bounded public-history probes on 2026-12-31. Worker/app support now validates low-level `RotationTrack30min_` and mid-level `RotationTrackML30min_` identities with explicit s⁻¹ legends. | Authenticated Worker history/tile parity, production deployment and physical-device acceptance remain required. Rotation must remain radar-derived azimuthal-shear context, never a tornado confirmation or warning. |

Passing tests do not negate these findings. CI currently runs selected radar app contracts, not every local script suite. Phase 1 must add its regression checks to CI. No physical or provider acceptance is inferred from code inspection.

## Evidence index used by the register

References below name exact existing files or directories/symbols. Lines refer to the inspected baseline and may drift.

| Ref | Existing evidence / reusable files |
| --- | --- |
| E01 | `app/(tabs)/solar.tsx`, `app/lib/aurora/ovation.ts`, `app/(tabs)/astro-map.tsx`. |
| E02 | `app/(tabs)/index.tsx`: `normalizePreviewScore`, `scoreGenericDay`, flying/boating/astronomy activity cards. |
| E03 | `app/lib/nws/{useNwsForecastPeriods,useNwsDesk,useAtmosphericAnalysis}.ts`; Worker `index.ts`: NWS wind/period normalization, observations and desk routes. |
| E04 | `app/lib/astro/{skyScore,locationAstro,openMeteoAstro,skyScoreCache,skyGrid}.ts`; `omniwx-api/src/{index,bortleLookup}.ts`; `scripts/sky-score-contract.test.mjs`. |
| E05 | `omniwx-api/src/services/{weatherPowerMrms,weatherPowerLevel3,weatherPowerGateway,weatherPowerGatewayClient,weatherPower}.ts`; matching `test/weatherPower*.spec.ts`; `wrangler.jsonc`. |
| E06 | `app/lib/maps/{useRadarController,videoExport}.ts`, `radar/{providers,weatherPowerScales.ts}`; `components/maps/{MapRenderer,RadarRasterSources,WeatherPowerLegend}.tsx`; `app/(tabs)/maps.tsx`; camera/radar/client tests. |
| E07 | `android/app/src/main/java/com/anonymous/weatherapp/video/{OmniwxVideoExportModule,OmniwxVideoExportForegroundService}.kt`; release runbook. |
| E08 | `omniwx-api/src/services/marineForecast.ts`, `src/types/env.ts`, `src/index.ts` marine forecast route, `wrangler.jsonc`, `test/marineForecast.unit.spec.ts`. |
| E09 | `app/lib/nautical/{marineForecastContract,openMeteoMarineAdapter,marineForecastCachePolicy,marineForecastPreviewFixture}.ts`; marine contract/adapter tests. |
| E10 | `components/nautical/{MarineOutlookPreview,MarineForecastSeriesChart}.tsx`; `app/(tabs)/nautical.tsx:1241`; `app/lib/maps/{marineForecastPreview,marineForecastTimeline,marinePointForecast}.ts`; matching components/tests. |
| E11 | `app/lib/nautical/{marineWeatherWindow,marineWeatherWindowPreferences,marineForecast}.ts`; `components/maps/MarineWeatherWindowExplorer.tsx`; marine-window/nautical/tide tests; `app/lib/widgets/marineTides.ts`. |
| E12 | `app/lib/nws/{forecastersDeskNarrative.js,forecastersDeskIntelligence.js,useNwsDeskHistory.ts}`; `components/wxlab/{ForecastVerification,AtmosphericAnalysisBoard}.tsx`; `app/lib/maps/atmosphericComposition.ts`; desk/verification/analysis/storm tests. |
| E13 | `app/(tabs)/{aviation,aviation-map}.tsx`; `app/lib/aviation/`, `app/lib/maps/useAviationMapData.ts`, `components/maps/aviation/`, `app/lib/widgets/aviationFavorites.ts`. |
| E14 | `app/lib/climatology/`, `app/lib/almanac/dayContextHook.ts:120`, `app/(tabs)/extremes.tsx`; Worker archives/normals/record routes. |
| E15 | `app/context/{PlaceContext,SettingsContext,LocationContext}.tsx`, `app/profile.tsx`, `app/lib/notifications/{preferences,useNotificationPreferences}.ts`, marine preferences. |
| E16 | `app/lib/entitlements/catalog.ts`, `app/context/EntitlementContext.tsx`, Worker `services/subscriptions.ts`, `middleware/authentication.ts`, `security/webhookAuthorization.ts`, `migrations/0001_commercial_foundation.sql`, subscription/webhook tests. |
| E17 | `android/app/src/main/java/com/anonymous/weatherapp/widget/`, `car/OmniWeatherCarAppService.kt`; widget tests; release/commercial documents. |
| E18 | `app/lib/openmeteo/api.ts`, `app/lib/almanac/dayContextHook.ts`; Worker free forecast/AQ/geocode/archive/astro/marine fallback URLs. |
| E19 | `docs/{weatherpower-rotation-validation,weatherpower-traffic-audit,weatherpower-provider-protection,marine-spatial-forecast-assessment,radar-operations}.md`: dated evidence, not current price/availability guarantees. |
| E20 | `.github/workflows/ci.yml`, `scripts/*.test.mjs`, `omniwx-api/test/`, shared components/theme and `app/lib/learn/tutorial.ts`. |

## Register conventions

Statuses: **Complete and verified**, **Implemented — acceptance pending**, **Partially implemented**, **Implemented on separate branch**, **Provider blocked**, **Research required**, **Planned**, **Intentionally deferred**. Complete means only the row's bounded scope/evidence, not the whole discipline.

Priority: P0 misleading production data; P1 reliability/pre-release value; P2 differentiation; P3 optional/research. Classification: **C1 production correctness defects; C2 release blockers; C3 pre-release enhancements; C4 flagship differentiating features; C5 post-release enhancements; C6 long-term research and development**. C2 may block a particular paid feature/cohort rather than every private build.

Cost: **C0** no new recurring dependency expected, excluding engineering/existing usage; **Cq** existing provider/Worker queries; **Ci** imagery/CPU/storage/egress/SQL; **Cs** snapshots/analytics storage; **Cx** unpriced data/licensing/service approval. These are incremental considerations, not promised zero bills. S0–S6 is the recommended sequence defined below. Evidence refs resolve to files above. Every row has a unique ID, status, priority, dependencies/provider/cost and acceptance gate.

### PEI-1 — Scientific accuracy and data integrity

| ID / description | Status | Priority / class | Files | Dependencies; provider / cost | Acceptance criteria | Sequence |
| --- | --- | --- | --- | --- | --- | --- |
| PEI-1.1 Local aurora integrity | Implemented — acceptance pending | P0 / C1 | E01,E04 | OVATION, darkness, clouds, geography; NOAA/weather / C0,Cq | No Kp viewing percentage; dated source factors; daylight/cloud/latitude/missing/stale/dateline fixtures; no data is not zero activity. | S1 |
| PEI-1.2 Explicit score domains | Implemented — acceptance pending | P0 / C1 | E02,E04 | Typed producer/consumer boundary / C0 | 0,1,.01,1.0,50,100,null,invalid/out-of-range tests; domain never inferred from magnitude. | S1 |
| PEI-1.3 Activity completeness/specialist handoffs | Implemented — acceptance pending | P0 / C1 | E02,E11,E13 | 1.2; existing weather / C0 | Removing essential input cannot improve suitability; limited/unavailable states; no generic boating/flying authorization. | S1 |
| PEI-1.4 Location-bound forecast state | Implemented — acceptance pending | P0 / C1 | E03,E15 | Request key, cancellation/cache / C0 | A→B→A, failed/aborted B, disabled hook and same-location cache fixtures; no previous place under new label. | S1 |
| PEI-1.5 Official/model consistency and zero-wind diagnosis | Partially implemented | P1 / C1 | E03,E12,E18 | 1.4,1.6; NWS/model / Cq | Original wording preserved; raw-to-UI calm/zero/range/unit trace; comparable quantity/location/period only; disagreement not confidence. | S1 diagnosis; S2 comparison |
| PEI-1.6 Freshness, units, local time and provenance policy | Partially implemented | P1 / C2 | E03,E04,E09,E13,E14,E17 | Existing sources / C0 | Source-specific issue/valid/fetch/expiry matrix; UTC and site-zone/DST fixtures; observation/forecast/tide distinctions; stale cannot imply favorable. | S1 contract; S2 sweep |
| PEI-1.7 Astronomy null/finite-value preservation | Implemented — acceptance pending | P0 / C1 | E04; d69876e | Selective reconciliation / C0 | Null/undefined/NaN stay missing; true zero retained; cloud/wind/map consumer/unit regression. | S1 |
| PEI-1.8 Sky Score eligibility and missing-data masks | Implemented — acceptance pending | P0 / C1 | E02,E04,E17; d69876e | 1.2,1.7 / C0 | Insufficient hours excluded from favorable numbers/rankings/windows across cards/maps/widgets; explicit quality ledger. | S1 |

### PEI-2 — Providers, infrastructure and reliability

| ID / description | Status | Priority / class | Files | Dependencies; provider / cost | Acceptance criteria | Sequence |
| --- | --- | --- | --- | --- | --- | --- |
| PEI-2.1 Android lifecycle/performance/companions | Implemented — acceptance pending | P1 / C2 | E06,E07,E17 | Signed 10391 and physical Android/Auto / C0,Ci | Exact-build playback/gesture/return, screen-lock/background export, network recovery, widget add/resize/reboot, Auto stale/unavailable matrix. Preserve earlier session acceptance. | S2 |
| PEI-2.2 WeatherPower histories, fallback and attribution | Partially implemented | P1 / C2 | E05–E07,E19 | Purchased rights/Worker secrets / Cq,Ci | Retain six deployed national families and N0B/N0G, real timestamps/scales, compatible fallback and all-view/export credit; wider coverage and 2.4 closure. | S0 baseline; S2 |
| PEI-2.3 Paid seven-day marine readiness | Implemented — acceptance pending | P1 / C2 | E08–E11,E18 | Purchased Open-Meteo, verified host/fields, secret/limiter, separate activation / Cq | Allowlisted HTTPS, redirects/errors/body timeout, UTC wind/wave join, disabled/missing/throttled tests; Pacific/Atlantic/inland live coverage before release. | S2 prepare; S3 activation |
| PEI-2.4 Shared WeatherPower protection and scale | Implemented — acceptance pending | P1 / C2 | E05,E19 | Authenticated metrics/account tier / Ci | Measure edge/shared hits, coalescing, cold tiles, attempts, cooldown, 429/5xx, evictions and latency; synthetic mixed-region load then bounded cohort; no arbitrary daily/user quota. | S2 |
| PEI-2.5 Complete Open-Meteo customer routing | Implemented — acceptance pending | P1 / C2 | E08,E18 | Owner endpoint instructions; no client key / Cq | Inventory forecast/AQ/archive/geocode/marine/astro/widget paths; verified customer hosts, bounded inputs/cache/limits, redacted URLs; resolve direct/free bypasses. | S2 prepare; S3 activation |
| PEI-2.6 Other providers, rights and recovery | Partially implemented | P1 / C2 | E03,E05,E13,E14,E18,E19 | NOAA/NWS, aviation, maps, IEM/RainViewer, imagery / Cq,Ci,Cx | Source-owner/rights/retention/attribution register, compatible fallback, health/credential runbooks; no secret values in evidence. | S2 |
| PEI-2.7 Owned MRMS/Level III ingestion | Intentionally deferred | P3 / C5 | E05,E19, radar scripts/workflows | Explicit restart/cost approval / Ci | Remain paused; restart requires rights, valid artifacts, retention/cleanup, cost and health evidence. | S6 if justified |
| PEI-2.8 iOS/native parity | Intentionally deferred | P3 / C5 | E07,E17 | Android readiness; platform-specific scope / Cx | Share contracts/design; separately validate iOS widgets/export/background; no implied parity. | S6 |

### PEI-3 — OMNI Briefing and shared intelligence

| ID / description | Status | Priority / class | Files | Dependencies; provider / cost | Acceptance criteria | Sequence |
| --- | --- | --- | --- | --- | --- | --- |
| PEI-3.1 Deterministic OMNI Briefing | Partially implemented | P2 / C4 | E12,E15,E20 | 1.x,3.2; existing source feeds / Cq,Cs | Morning/evening summaries, significant changes, alerts/activity insights and deep links; reproducible templates, unavailable inputs, original AFD/HWO preserved. | S4 |
| PEI-3.2 Shared snapshots/evidence contract | Planned | P1 / C3 | E03,E04,E09,E12 | 1.6; cache/AsyncStorage / C0,Cs | Versioned location/model/run/valid time/units/source/missingness and derivation ledger; bounded retention; no new per-user cloud store required initially. | S2 design; S4 use |
| PEI-3.3 Comparable forecast changes/disagreement | Partially implemented | P2 / C4 | E12,E18 | 3.2,1.5; independent models / Cq,Cs | Meaningful parameter/timing differences at matched leads/locations; do not count same upstream model twice or call spread calibrated probability. | S4 |
| PEI-3.4 Opportunities and climatological context | Planned | P2 / C4 | E04,E11–E15 | 3.2,4.1,7.7,8.2 / Cq,Cs | Source-backed reason codes/windows; compatible normals/site/period; missing evidence suppresses recommendations. | S4–S5 |

### PEI-4 — Sky Score 2.0 and Best Sky Tonight

| ID / description | Status | Priority / class | Files | Dependencies; provider / cost | Acceptance criteria | Sequence |
| --- | --- | --- | --- | --- | --- | --- |
| PEI-4.1 Best Sky Tonight saved-site comparison | Partially implemented | P2 / C4 | E04,E15,E20 | 1.x,4.3,3.2; astronomy/weather / Cq | Bounded saved-site rankings and optimal local windows; reproducible reasons/source ages/unavailable exclusions; one canonical engine. Existing single-site baseline is not multi-site completion. | S4 |
| PEI-4.2 Terrain, bounded elevation and cloud-limit improvements | Implemented — acceptance pending | P1 / C3 | E04; d69876e; Phase 3A | Open-Meteo forecast model-grid elevation is nullable, provenance-labelled and reused; bounded +8% site adjustment; app/Worker parity; missing and below-sea-level tests. | Live provider and device validation across representative elevations; no empirical seeing calibration. |
| PEI-4.3 Local observing windows and field/setup conditions | Implemented — acceptance pending | P1 / C1 | E02,E04; d69876e; Phase 3A | Site-timezone wall-clock selection for current remaining night, tonight only, contiguous valid hours and missing-solar withholding. | DST/polar/live-provider and physical-device matrix remain. |
| PEI-4.4 Transparency, smoke and aerosol provenance | Partially implemented | P2 / C3 | E04,E18 | Paid AQ routing/validated fields / Cq | Separate cloud/visibility/humidity/aerosol proxy, resolution/validity; no AQI-to-seeing or unsupported smoke inference. | S3–S4 |
| PEI-4.5 Astronomical seeing validation | Research required | P3 / C6 | E04 | Optical-turbulence/profile data and observer reference set / Cx | Keep surface-stability-proxy label; no arcsecond seeing/confidence claims without independent calibration/holdout validation. | S6 |
| PEI-4.6 Dew, condensation and cloud-height/observer context | Research required | P2 / C4 | E04,E18 | Temperature/dew point, cloud-base/top and terrain datum / Cq,Cx | Validate dew-risk relationship, distinguish MSL/AGL; no above-cloud recommendation from cloud percentage alone. | S4 research; S5 |
| PEI-4.7 Moon interference, darkness and light pollution | Implemented — acceptance pending | P1 / C3 | E04 | Astronomy calculations/Bortle / C0 | Rise/set/altitude/illumination/twilight and light-pollution source labels; absent-moon, bright/dark/polar tests; profile weights separate. | S2–S4 |
| PEI-4.8 Observing profiles, model agreement and calibration | Planned | P2 / C4 | E04,E15 | 3.2,4.1; independent model samples / Cq,Cs | Planetary/deep-sky/meteor interests expose weights; monotonic/missing tests, observer feedback and out-of-sample validation before accuracy claims. | S4–S5 |
| PEI-4.9 Nearby observing destinations | Planned | P3 / C5 | E04,E15 | 4.1,8.2; terrain/access/travel rights / Cq,Cx | Bounded candidates and explicit access/travel uncertainty; no private/closed-land recommendation or map-wide forecast fan-out. | S5 |

### PEI-5 — Marine intelligence

| ID / description | Status | Priority / class | Files | Dependencies; provider / cost | Acceptance criteria | Sequence |
| --- | --- | --- | --- | --- | --- | --- |
| PEI-5.1 Live seven-day Marine Outlook | Partially implemented | P1 / C3 | E08–E10 | 2.3,2.5; paid marine/weather / Cq | Connect existing charts to verified live fields; requested/grid locations, issue/valid/fetch times, partial/stale/coastal/inland states; no release fixture. | S3 |
| PEI-5.2 Spatial layers, model comparison and weather windows umbrella | Partially implemented | P2 / C4 | E09–E11,E19 | 5.1, sub-items 5.4–5.8 / Cq,Ci,Cx | Incremental scoped delivery; point series cannot masquerade as spatial imagery or independent models. | S3–S5 |
| PEI-5.3 Component contract: wind/gust, seas/swell, period/direction, SST | Complete and verified | P1 / C3 | E09 | Local contract/adapter tests; live schema 2.3 / C0 | Tested contract preserves total/wind wave, primary/secondary swell, currents, units, grid displacement and missing values. Completion applies to contract/fixtures only. | S0; live S3 |
| PEI-5.4 Tide/current and buoy comparisons | Partially implemented | P1 / C3 | E09–E11 | NOAA tide/buoy; paid model currents / Cq | Preserve actual 48-hour interval curve/MLLW and event domain; distinguish prediction/model sea level/current; matched quantity/time/location comparison, device proof. | S3 |
| PEI-5.5 Personalized windows and departure comparison | Partially implemented | P2 / C4 | E11 | 5.1,1.6; real hourly fields / Cq | Reuse persisted thresholds/incomplete states; compare departure windows with gust/height/period/direction/timezone; no passage-routing or safety authorization. | S3–S4 |
| PEI-5.6 Synchronized timeline and tap-anywhere forecast | Partially implemented | P2 / C4 | E10 | 5.1; real selected-point coverage / Cq | Replace fixture lookup with on-demand points; selected/grid coordinates, common valid time and camera preserved; bounded prefetch; stale/coverage explicit. | S3 |
| PEI-5.7 Independent marine model comparison | Provider blocked | P2 / C4 | E09,E10 | Verified distinct model fields/rights; 5.1 / Cq,Cx | UTC/unit alignment, model/run/resolution provenance; no fake second model/consensus/skill. Same vendor may supply distinct models. | S4 |
| PEI-5.8 Animated wind/wave/swell/current spatial layers | Provider blocked | P2 / C5 | E10,E19 | Licensed grid/tile delivery, retention/coverage/rendering / Ci,Cx | Real spatial fields with synchronized times/honest gaps; Android performance/gesture/cache evidence; no invented overlays from point data. | S5 |
| PEI-5.9 Bathymetry | Research required | P3 / C6 | E10,E19 | Dataset resolution/datum/rights and tiles / Ci,Cx | Non-navigational context, scale/coverage/vertical datum; no bottom-clearance precision claims. | S6 |

### PEI-6 — Storm Scope and advanced maps

| ID / description | Status | Priority / class | Files | Dependencies; provider / cost | Acceptance criteria | Sequence |
| --- | --- | --- | --- | --- | --- | --- |
| PEI-6.1 National WeatherPower operational rollout | Implemented — acceptance pending | P1 / C2 | E05–E07,E19 | 2.2,2.4 / Ci | Retain base/composite, echo tops, rain rate, 30-minute MESH and seven Pass2 totals; real sparse times/scales/delay labels; broader event/device/telemetry acceptance. | S0 baseline; S2 |
| PEI-6.2 Advanced products, warnings, inspection and exports umbrella | Partially implemented | P2 / C4 | E05–E07 | 6.1; sub-items below / Ci,Cx | Preserve Explore/Animate/Inspect, camera/selection/streets, bounded loading, compatible fallback and attribution on every increment. | S2–S5 |
| PEI-6.3 Local Level III reflectivity/radial velocity | Implemented — acceptance pending | P1 / C3 | E05,E06 | N0B/N0G; compatible IEM fallback / Ci | Preserve station/scan identity, signed knots, 60/120/180-minute history/60-frame cap; broader site/export/network proof. User IWA imagery success retained. | S0 baseline; S2 |
| PEI-6.4 Low-/mid-level rotation tracks | Intentionally deferred | P2 / C5 | E05,E19 | Provider identity/scaling clarification / Ci | Resolve altitude/key mapping and x1000-to-s^-1 conversion; authenticated same-frame parity; azimuthal-shear history, never tornado confirmation. | S5 after resolution |
| PEI-6.5 CC and ZDR | Implemented — acceptance pending | P2 / C3 | E05,E06 | 2.4; separate production approval / Ci | N0C ratio/N0X dB source/public samples exist; flag stays 0/app unselectable. Require authenticated parity, scale/export/unavailable/device evidence before enabling. | S3 gated |
| PEI-6.6 Warning/SPC outlook integration | Implemented — acceptance pending | P1 / C3 | E06,E12,E13 | Official NWS/SPC / Cq | Source/polygon/issue/expiry/legend preserved; no warning inferred from radar; cross-view regression and device proof. | S2 |
| PEI-6.7 Storm tracking/movement | Research required | P2 / C4 | E06,E12 | Suitable timestamped numeric fields/raster or licensed tracks / Ci,Cx | Validate motion, age/uncertainty/termination; no manufactured future echoes or warning replacement. | S5–S6 |
| PEI-6.8 Numeric radar inspection | Provider blocked | P2 / C4 | E05,E06 | Verified numeric endpoint/data or documented invertible palette / Cq,Cx | Quantity/scan/height/time/bins/no-data identified; rendered alpha-blended PNG is not an exact measurement. | S4–S5 |
| PEI-6.9 Split-screen and radar/satellite comparisons | Planned | P2 / C5 | E06,E12 | Existing imagery; 6.10 / Ci | Independently labeled valid times and mismatch/no-data; optional linked camera without forcing gestures; measured memory/request budget. | S5 |
| PEI-6.10 Unified map time contract | Partially implemented | P2 / C4 | E06,E10,E13 | Existing separate timelines / C0,Ci | Shared intent, cadence-aware real frames, explicit asynchronous sources; retain existing controllers rather than invent simultaneous observations. | S4 design; S5 |
| PEI-6.11 Export presentation/lifecycle | Implemented — acceptance pending | P1 / C2 | E06,E07 | 2.1,2.4 / Ci | Retain burned-in attribution/streets/background saving; 10391 cooldown/completeness, screen-lock/recovery/consecutive-export checks. Accepted presentation is not unbuilt. | S2 |

### PEI-7 — Forecaster's Desk and specialist depth

| ID / description | Status | Priority / class | Files | Dependencies; provider / cost | Acceptance criteria | Sequence |
| --- | --- | --- | --- | --- | --- | --- |
| PEI-7.1 Model intelligence, soundings and aviation umbrella | Partially implemented | P2 / C4 | E05,E12–E14 | 1.5,1.6,3.2 / Cq,Cs,Cx | Preserve Desk and distinguish narrative interpretation/live comparison/historical skill; scoped source-backed increments. | S3–S5 |
| PEI-7.2 AFD/HWO, forecast evolution and graphics links | Implemented — acceptance pending | P1 / C3 | E03,E12 | NWS/SPC/WPC / Cq | Full original products, office/time/area, two dated snapshots, source-cited qualitative changes and verified image links/legends; moderated acceptance. | S0 baseline; S2 |
| PEI-7.3 Aligned live Forecast vs Reality | Implemented — acceptance pending | P1 / C3 | E03,E12 | Comparable station observations/forecasts / Cq | Maintain matched variable/time/location and stale withholding; one live comparison is not historical accuracy/model superiority. | S2 |
| PEI-7.4 Historical accuracy/bias/MAE/RMSE/lead-time skill | Planned | P2 / C4 | E12,E14 | 3.2, as-issued snapshots/observations/retention budget / Cs,Cq | No look-ahead leakage; adequate sample size, missingness/coverage, matched leads and statistical uncertainty before ranking models. | S4 collect; S5 evaluate |
| PEI-7.5 Skew-T, hodographs, CAPE/CIN and winds aloft | Provider blocked | P2 / C4 | E05 (weatherPower.ts),E12 | Validated sounding profiles/model/run/physics / Cq,Cx | Current probe is diagnostic only. Normalize levels/units, parcel/integration conventions, pressure/height/wind; reference cases before interactive diagrams. | S4 |
| PEI-7.6 Surface/upper-air analysis and storm reports | Implemented — acceptance pending | P1 / C3 | E12 | Official imagery/report coverage / Cq,Ci | Preserve image board/SBCAPE/lapse/PW and 24/72h LSR; conceptual diagrams distinguished from actual analysis; imagery not computed profile data. | S2 |
| PEI-7.7 Climatology, records and extremes | Partially implemented | P2 / C4 | E14 | NCEI/NOAA, paid archive; 2.5 / Cq,Cs | Station normals/period versus grid estimates explicit; reporting-network coverage, not absolute global records; contextual anomalies without fabricated rarity. | S3–S5 |
| PEI-7.8 Airport briefings, METAR/TAF, ceilings/visibility/categories | Implemented — acceptance pending | P1 / C3 | E13 | AviationWeather/NWS / Cq | Raw reports/UTC validity, decoded categories/change periods, latency/missing/expired handling; airport comparison remains future work. | S2 |
| PEI-7.9 Time-aware routes and supported icing/turbulence context | Partially implemented | P1 / C3 | E13 | Existing ETA/altitude samples/advisories / Cq | Route/time/altitude matching; no coverage is not no hazard; preserve supplemental use, no unsupported continuous hazard forecast. | S2–S4 |
| PEI-7.10 Crosswinds, airport comparisons and flight timelines | Planned | P2 / C5 | E13 | Runway bearings, gust/variable winds, TAF validity; 7.8 / Cq,Cx | Explicit runway-relative assumptions, change-group timelines, actual winds aloft; no pilot-specific safe threshold invented. | S5 |
| PEI-7.11 Official briefing, NOTAM/TFR and regulated planning | Intentionally deferred | P3 / C6 | E13,E17 | Separate data rights/safety/scope decision / Cx | Define authoritative integration/validation before operational equivalence claims. | S6 |

### PEI-8 — Personalization, discovery and alerts

| ID / description | Status | Priority / class | Files | Dependencies; provider / cost | Acceptance criteria | Sequence |
| --- | --- | --- | --- | --- | --- | --- |
| PEI-8.1 Profiles, activity thresholds and navigation preferences | Partially implemented | P2 / C4 | E11,E15 | Privacy schema/migrations; local settings / C0,Cs | Reuse saved places/thresholds; explicit interests/default map settings; preserve specialist access; opt-in/deletion/migration controls. | S4 |
| PEI-8.2 OMNI Discovery framework | Planned | P2 / C4 | E04,E11–E15 | 3.2–3.4,8.1 / Cq,Cs | Same evidence/ranking engine as briefing; explicit intent/place/window/reasons, no duplicate opaque scores. | S4–S5 |
| PEI-8.3 Sunrise/sunset, photography, meteor and aurora opportunities | Planned | P2 / C4 | E01,E04,E15 | 1.1,4.1,4.4,4.7; validated event catalog / Cq,Cx | Explain moon/darkness/cloud geometry/air-quality constraints; event planning may reuse data, visual-quality ratings need calibration; no success odds. | S4–S5 |
| PEI-8.4 Above-clouds, inversions and mountain opportunities | Research required | P3 / C6 | E04,E12 | Vertical temperature/moisture/clouds, terrain datum/access / Cq,Cx | Validate inversion/cloud-relative height; surface RH/cloud percent alone insufficient; locality and uncertainty explicit. | S6 |
| PEI-8.5 Anchorage outlooks and unusual atmospheric events | Research required | P3 / C5 | E11–E14 | 5.1, local exposure/current/bathymetry or relevant observations / Cq,Cx | Separate regional weather from site exposure; rules evidence-based, no navigational shelter guarantee. | S5–S6 |
| PEI-8.6 Smart notifications and scheduled briefings | Partially implemented | P2 / C5 | E15 | 3.1, consent/quiet hours/background delivery / Cs,Cq | Category/permission/token UI is not an operational opportunity detector; event/location/time deduplication/expiry, opt-out and delivery tests; no alerts on missing data. | S5 |

### PEI-9 — Commercial and subscription value

| ID / description | Status | Priority / class | Files | Dependencies; provider / cost | Acceptance criteria | Sequence |
| --- | --- | --- | --- | --- | --- | --- |
| PEI-9.1 Free/Plus value and launch gate | Partially implemented | P1 / C2 | E16,E17 | 2.4–2.6, demonstrated recurring value / Cq,Cs | Free comprehensive current information/official warnings; Plus analysis/comparisons/personalization/planning. Review current catalog conflicts before any paywall. | S2 design; S5 launch |
| PEI-9.2 Entitlement/account/purchase/restore lifecycle | Partially implemented | P1 / C2 | E16 | Server auth/store receipts/webhooks / Cs,Cx | Existing server expiry/revocation retained; authenticated snapshots, purchase/restore/refund/revoke/reinstall/support tests. App currently always guest; no activation. | S5 |
| PEI-9.3 Privacy, analytics, retention and economics | Partially implemented | P1 / C2 | E15–E19 | Data/provider inventory / Cs | Defined retention/deletion/consent/support, aggregate cost/failure metrics, no precise-location logging by default; measure cost/active user. | S2 baseline; S5 |
| PEI-9.4 Google Play/release readiness | Implemented — acceptance pending | P1 / C2 | E07,E17,E20 | Signed artifact/device/store declarations / C0,Cx | Retain fresh build/sign/hash/CI path; actual upload/track acceptance/exact-build device proof separate; no publication inferred. | S2 candidate; S5 paid |
| PEI-9.5 Retention through planning value | Planned | P2 / C4 | E12,E15,E16 | 3.1,4.1,5.5, privacy-safe analytics / Cs | Measure repeat saved-window/briefing/comparison use and willingness to pay before arbitrary gating. | S4–S5 |

## Current provider and operational reconciliation

### WeatherPower

Owner-recorded agreement with Joshua permits commercial Android/iOS display, Worker caching and attributed exports. Required credit remains `Data: WeatherPower`. `WEATHERPOWER_API_KEY` authenticates upstream; `WEATHERPOWER_PROBE_TOKEN` authorizes internal diagnostics. Neither belongs in app configuration, logs or published evidence.

Production routes histories, tiles and diagnostics through a named SQLite Durable Object behind edge caches. Defaults: 8 concurrent cold jobs, 16 upstream HTTP hops/second including redirects, 128 pending distinct jobs, 3-second queue wait and 10-second deadline. Cache: 512 MiB/20,000 entries, successful tiles 24 hours, histories 60 seconds; persistent provider cooldown. No daily/per-user cutoff. These are engineering defaults, not Joshua-confirmed allowances or nationwide capacity certification. A single gateway can become a throughput bottleneck; evicted tiles can refetch. Edge caching alone never guarantees one global upstream request.

Deployed national families: base/composite reflectivity, 18-dBZ echo tops, rain rate, 30-minute maximum MESH hail, and 1/3/6/12/24/48/72-hour Pass2 totals. Normal history uses 60/120/180 minutes, up to 15/30/45 frames; delayed hourly totals preserve sparse analyses and accumulation/end times. Local N0B/N0G is deployed. CC/N0C and ZDR/N0X exist in source, but `WEATHERPOWER_DUALPOL_ENABLED=0` and app selection is disabled.

Rotation audit recorded `rotation` returning `RotationTrackML30min` and `rotation_mid` returning `RotationTrack30min`. This establishes metadata/key conflict, not swapped raster contents; physical scaling is unresolved. Sounding support is a status/shape diagnostic, not a profile API/UI ready for customers.

Pre-protection 24-hour analytics reported about 12,570 renderer requests, 2,912 HTTP 429, 3,359 HTTP 503 and a busiest minute near 1,738 requests. These adaptive estimates are historical, not current load or unique renders. Live authenticated gateway counters were not read in the preceding deployment session. Measure current upstream relief, cache reuse and latency before tuning limits/expanding products. No live provider probes occurred in this Phase 0.

### Open-Meteo Professional

Purchase is confirmed by the owner; **comprehensive paid customer routing is not implemented**. Worker forecast/AQ/geocoding/archive/astro/grid paths still target free hosts. `app/lib/almanac/dayContextHook.ts` directly requests the archive host. `app/lib/openmeteo/api.ts` uses the Worker, which still targets the free forecast endpoint. The one-hour marine model fallback uses free marine/weather URLs. A marine key alone does not migrate these paths.

Seven-day marine requires `MARINE_FORECAST_PROVIDER`, `OPEN_METEO_MARINE_API_KEY` and `MARINE_FORECAST_LIMITER`. Inspected Wrangler config has no marine provider flag/limiter in either scope. This is source/config evidence, not a claim about unseen deployed secrets. Release UI preview gates remain development-only. Replace the stale blocker “not selected/purchased” with endpoint, fields, protected credentials, limiter, coverage, quota and approved activation.

The handoff calls for checking `customer-marine-api.open-meteo.com/v1/marine`, rather than assuming the adapter's generic customer host works for marine. Official docs specify a `customer-` prefix, model-dependent secondary swell and coastal limits for model tides/currents. The specific marine hostname is an inference requiring account instructions and bounded authenticated verification. Marine field documentation does not establish support for the adapter's 10 m wind/gust request; join customer weather data by UTC valid time if required, not array position. [Marine documentation](https://open-meteo.com/en/docs/marine-weather-api).

Professional is currently described as a 5-million-call monthly plan; multi-variable/location/model requests can count as multiple calls. The actual invoice/tariff/remaining quota was not inspected. Do not budget solely from HTTP counts or old prospective prices. [Pricing and call accounting](https://open-meteo.com/en/pricing).

### Remaining dependencies and commercial scope

NOAA/NWS narratives/warnings, SPC/WPC graphics, NDBC/CO-OPS, SWPC, astronomy/Bortle, aviation sources, MapTiler/CARTO, IEM/RainViewer and satellite routes remain dependencies. WeatherPower purchase does not replace or license them. Direct NOAA/aviation requests also exist in OVATION, official marine bulletins and nearest-airport fallback; evaluate caching/recovery rather than automatically replacing working paths. MapTiler client-key restrictions/allowances are a separate issue from secret-bearing API credentials.

Marine spatial rights, bathymetry, numeric radar inspection and sounding/profile data require explicit coverage/rights review. No new vendor purchase is recommended in Phase 0. Prices in older spatial-assessment documents are historical, not verified current offers.

The Free/Plus catalog already marks advanced radar, sky maps, marine, extended climatology, video export and extremes as premium candidates. The owner now prefers Free comprehensive current information and Plus advanced planning/comparison/personalization. Reconcile those boundaries with actual value and provider costs before enforcement. The app entitlement context always returns guest/Free; server expiry/grandfather/revocation logic and webhook authorization tests are foundations, not an enabled store lifecycle. No billing SDK/customer purchase/restore flow was established by this inspection.

## Shared intelligence architecture recommendation

Use existing app/Worker boundaries and pure shared domain functions. No LLM, new microservice, per-user cloud scheduler or duplicate forecast system is needed initially.

1. **Source facts:** adapters preserve original semantics and emit provider/model/run, requested versus source/grid location, observation/issue/valid interval/fetch times, units, expiry, coverage and missing reasons. UTC instants are canonical; selected-site zones drive presentation. Keep original narrative and numeric facts separate.
2. **Comparable snapshots:** key by location/source/model/run/lead/variable. Start with bounded local latest/previous snapshots, reusing the Desk storage pattern. Historical model skill needs separately approved as-issued retention; current feeds cannot reconstruct an authentic forecast archive.
3. **Pure calculations:** explicit unit/domain inputs, required-field eligibility, derivation version, contributions/exclusions and evidence IDs. Completeness is not calibrated confidence. Domain logic retains scientific meaning rather than producing one universal “safe weather” score.
4. **Window/change engine:** align real valid times, contiguous eligible periods, matched snapshots and genuinely independent models. No favorable interpolation across missing intervals.
5. **Template presentation:** concise morning/evening briefings, significant changes, opportunities and deep links with reasons/limitations/source timestamps. Reuse Desk grammar; preserve full AFD/HWO. User interests rank relevant opportunities, not official warnings out of sight.
6. **Optional delivery later:** opt-in, quiet hours, event/location/time deduplication, expiry and privacy. Prefer local reminders/refresh-driven insight until an actual off-device push requirement justifies backend scheduling.

Keep view state and camera outside the intelligence engine. Avoid a broad Worker-entry-point rewrite: extract pure, tested calculations only at touched boundaries when implementation is approved.

### Existing capabilities to reuse

- Desk narratives, two snapshots per WFO, structured changes/qualitative uncertainty, live Forecast vs Reality and official atmospheric links.
- Sky Score components/quality, local astronomy, Bortle/sky cache and selectively reviewed terrain branch; eligibility/time correctness precedes ranking.
- Marine contract/adapter/call estimator, Outlook charts, timeline, point inspection, independent-model utilities and persisted windows. Activate verified data rather than recreating controls.
- Radar raster slots, histories, gateway, provider legends, street styles, source-aware native export and camera contracts.
- Saved places/settings/widget pins, notification categories, guest catalog and server entitlement logic. These are scaffolding, not completed personalization or billing.
- Almanac normal/record/archive separation for anomaly context. Longitudinal accuracy storage remains additional work.

## Infrastructure and cost assessment

**Phase 1 requires no new purchased service or production infrastructure.** Target incremental service commitment: $0 for local correctness work, excluding engineering/testing and existing subscriptions/hosting. No plan change is authorized.

| Work | Incremental estimate / explicit planning assumptions | Unknowns / gate |
| --- | --- | --- |
| Correctness/shared contract design | $0 new recurring service; existing code/local storage. | Engineering and device effort, no new database/daemon. |
| Paid marine/sky queries | $0 additional subscription if within purchased rights/quota. Example: 1,000 active users × 4 requests/day × 30 days × assumed 2 weighted calls/request = 240,000 monthly units before caching; five sites = 1.2M. Scenarios, not measurements. | Actual weighting/variables/models, invoice and other feature load. Batch queries are not automatically one billable unit. |
| WeatherPower source access | Owner reports $120 one-time offer; no new provider subscription proposed. | Commercial unlimited access is not infinite burst throughput; operating envelope not agreed here. |
| Shared radar gateway | Existing resources. Illustrative paid-plan request component: 10M DO requests/month costs $1.35 beyond 1M included, excluding duration/SQL/Worker/other account usage. | Tier unconfirmed; hits after edge misses still incur work. Measure duration, indexed writes, evictions and latency. Insufficient evidence for a complete monthly bill. |
| Snapshot history | Local two-snapshot storage needs no new cloud service. Example future archive: 1,000 canonical sites × 4/day × 30 × 20 KB ≈ 2.4 GB/month uncompressed before indexes/replication. | Retention/dedup/privacy/observation alignment; existing D1/R2 only after workload review. |
| Spatial marine/bathymetry/seeing/profiles | Unpriced data/licensing plus rendering/storage. | Need dataset/rights/quote. No reliable dollar total available yet. |
| Smart push/subscriptions | Existing preferences/platform scaffolding; support/store/backend costs unestimated until scope. | Users/cadence/consent/store terms/support; no activation. |

Cloudflare meters Durable Objects requests, duration and SQLite operations separately; Free has hard daily limits. The example is request-only, not a hosting quote. [Official Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/). Prefer operator alerts and measured resource bounds; do not solve growth by silently reducing resolution/history or arbitrary daily app shutdown.

## Recommended phased sequence

| Sequence | Outcome | Entry / exit gate |
| --- | --- | --- |
| S0 Preserve baseline | Deployed WeatherPower/streets/Desk/export and tested marine foundations. | No rewrite, blind branch merge or ingestion restart; preserve acceptance history. |
| S1 Phase 1 correctness | Score domains/eligibility, local aurora factors, location-bound periods, null preservation and bounded source/wind diagnosis. | Approved scope below; regression evidence; no activation/new algorithm claims. |
| S2 Reliability/provider preparation | Exact-build acceptance, authorized gateway metrics, customer endpoint readiness, terrain/local-night reconciliation, source matrix and shared snapshot design. | Real use/cost evidence and validated contracts; deployment not implied. |
| S3 Specialist completion | Separately approved paid routing/live marine and point timeline; consider dual-pol only after radar telemetry. | Production approval, applicable release path, live fields and device acceptance. |
| S4 Flagship intelligence | Shared snapshots → OMNI Briefing → saved-site Best Sky Tonight → marine departure comparison/Discovery. | Reproducible evidence-led output, bounded sites, privacy and user validation. |
| S5 Post-release/commercial | Accuracy history, comparisons, licensed spatial layers, notifications, customer lifecycle and Plus. | Data rights/calibrated claims/cost/value and launch approval. |
| S6 Research/platforms | Seeing, inversions, bathymetry, motion validation, official aviation and iOS. | Scientific/data/business feasibility; owned ingestion stays deferred. |

### Ten highest-value next development tasks

1. **PEI-1.2:** explicit score domains; close `1 → 100`.
2. **PEI-1.3/1.7/1.8:** missing-input eligibility from parsers through displayed/ranked scores.
3. **PEI-1.4:** location-bound NWS state, including failed transitions.
4. **PEI-1.1:** remove unsupported aurora odds and show truthful dated local factors.
5. **PEI-2.4:** authenticated gateway metrics and normal-use upstream relief before radar expansion.
6. **PEI-2.1/6.11:** exact-build 10391 lifecycle/export/widget/Auto evidence, preserving previous accepted sessions.
7. **PEI-2.3/2.5:** verified customer routing, marine/weather field joins and quota inventory; purchase already complete.
8. **PEI-4.2/4.3:** selective terrain/local-night reconciliation with time/units/parity tests.
9. **PEI-5.1/5.6:** connect existing Outlook/point controls to real seven-day data after approved activation.
10. **PEI-3.2/3.1:** bounded snapshot/briefing slice reusing Desk after correctness gates.

### Exact Phase 1 scope — authorized December 30, 2026

**Objective: truthful existing recommendations before increasing breadth.** Implementation was authorized after Phase 0 acceptance. Deployment and device acceptance remain separate.

Included, in order:

1. PEI-1.2 score-domain and eligibility types at current producer/consumer boundaries.
2. PEI-1.7 null/finite preservation and PEI-1.8 insufficient-sky masking. Selectively reuse branch null/withholding logic only; carry unavailable through Land/Space/Astro Map/widget contracts without camera/navigation changes.
3. PEI-1.3 generic activity completeness and specialist boating/flying context; preserve actual measurements and avoid positive claims from absent essential inputs.
4. PEI-1.4 request-keyed NWS periods, cancellation/cache/race handling and truthful failure states.
5. PEI-1.1 remove viewing percentages; use dated geomagnetic/OVATION context and available darkness/cloud/geography. If timing/coverage is untrustworthy, withhold assessment instead of inventing a replacement percentage.
6. Bounded PEI-1.5/1.6 diagnosis of NWS zero wind, source/period/units/time and observation/forecast labels. Fix only reproduced errors in touched paths; broader findings require separate scope.

Exit evidence: zero/one/domain and null/NaN/array tests; removal of adverse inputs cannot upgrade eligibility; high Kp in daylight/cloud and missing/stale OVATION; A→B→A, aborted/failed transitions; unchanged official wording and genuine zero wind; site/device-zone tests; map/widget missing-state parity. Add relevant suites to CI. Run app type/lint/contracts and Worker suites if its logic changes. Record device acceptance separately. Feature-guide/handbook updates follow actual approved implementation, not this proposal.

Excluded: wholesale terrain merge, new elevation/cloud calibration or full tonight rewrite (S2); Open-Meteo/marine activation; dual-pol/rotation activation; new briefing UI, notifications, billing, navigation, infrastructure or ingestion. Applicable build/release/deployment approval remains separate. No new paid dependency.

## Legacy reconciliation and preserved acceptance

Old numerical feature “Phase 1/2/5/6/7” headings are not authorization of Master Initiative S1.

| Legacy work | Current home |
| --- | --- |
| P0-A/B/C device/fidelity/specialty | PEI-2.1,1.6,6.11; populated/loading/stale/failed/large-font matrix retained. |
| P1-D/P2-A marine contract/foundation | PEI-5.3 complete for contracts/fixtures; live activation 2.3/5.1. |
| P2-B/D Outlook preview/activation | PEI-5.1: preview built, live not established. |
| P2-E/F timeline/point/model | PEI-5.6–5.8; spatial licensing separate. |
| P2-G Marine Weather Window | PEI-5.5, preference logic retained. |
| Duplicate P2-G Advanced Storm Scope | PEI-6.2/2.7; duplicate retired. Owned ingestion not prerequisite for deployed WeatherPower. |
| P3-D NOAA tide curve | PEI-5.4; real interval predictions implemented, device evidence separate. |
| P1-E/F/G aviation/astro/radar | PEI-7.8/7.9,4.x,2.2/6.1. |
| P2-H commercial launch | PEI-9.1–9.4. |
| Desk narrative/graphics/live comparison/storm reports/change intelligence | PEI-7.2/7.3/7.6 and 3.1; existing assets. Historical skill remains 7.4. |
| Former premium discovery concepts | PEI-4.1,5.2/5.5,6.2,9.1; dependent on integrity, real data and measured value/cost. |

Preserve moderated Nautical/Desk acceptance: 6–9 participants across coastal boaters, weather enthusiasts and advanced users; record build/device/font/network/location and live-versus-fixture context. Ask users to identify observation versus forecast, source/time/area, incomplete-window reasons, discussion changes and original evidence. Record first attempt, wrong inference, completion and assistance. No recruiting/session performed here. Pending usability evidence is not reason to redesign established glass/navigation.

**Phase 1 was accepted subject to regression, compatibility and device acceptance. The following records the authorized Phase 2A stability work; deployment and release packaging remain pending. Phase 2B was subsequently authorized separately and is recorded below.**

## Phase 1 implementation record — December 30, 2026

Source implementation on the existing checkout preserves the accepted Phase 0 roadmap. The terrain branch's null/withholding logic was inspected, not merged; this implementation uses nullable scores rather than a zero placeholder. No elevation enhancement, full local-night rewrite, new radar product, provider activation, paid service, billing, notification or production infrastructure change is included.

### Status transitions and implementation evidence

| ID | Previous → new status | Implementation / files | Regression evidence and remaining acceptance |
| --- | --- | --- | --- |
| PEI-1.1 | Planned → Implemented — acceptance pending | `app/lib/aurora/assessment.ts`, `ovation.ts`, Space/Astro Map/main Maps screens, `AstroForecastTimeline.tsx`, space-weather types, Worker index. Removed Kp viewing percentages and OVATION×Sky multiplication. Separate location, darkness, cloud and dated geomagnetic factors; OVATION valid/observation timestamps retained; stale/undated data withheld. Kp uses its own source observation time. | Daylight/cloud/missing/stale/source-zone/dateline tests. Live source timing and device layout pending. No calibrated local viewing probability claimed. |
| PEI-1.2 | Planned → Implemented — acceptance pending | `shared/scientificValues.ts`, Land preview/activity consumers, `NerdyHourlyTimeline.tsx`, Sky Score/chart consumers. Explicit Score100/Fraction01 constructors; remove magnitude guessing for scores and provider weather percentages. | 1→1, percentage .5→.5, explicit fraction .25→25; null/undefined/empty/invalid/out-of-domain tests. Cross-surface device acceptance pending. |
| PEI-1.3 | Planned → Implemented — acceptance pending | Land daily/hourly formulas/cards; `app/lib/nautical/conditionSignal.ts`; hourly fog signal. All participating factors required; forecast AQ matched to the day/hour. One hourly calculation reused on both card faces. Flying/boating direct to specialists. Incomplete low marine exposure becomes Unknown, while adverse available observations remain visible. | Essential/configured-factor removal, true calm/dry zeros, hourly eligibility and marine/fog cases. Device readability and availability rates pending. No operational safe/unsafe verdict. |
| PEI-1.4 | Planned → Implemented — acceptance pending | `app/lib/nws/locationForecastState.ts`, `useNwsForecastPeriods.ts`, Worker NWS cache key, astronomy hook masking. Render-time location key prevents old-location flashes; request generations reject late completions. Errors clear data; resume/15-minute refresh recheck. NWS cache uses requested four-decimal coordinates instead of shared 0.05° buckets. | Actual-hook mocked transport covers resolved A→failed B, immediate masking, rapid/out-of-order requests, disabled hook and resume. Gate covers A→B→A. Worker nearby-location cache regression. GPS/saved-place/background device acceptance pending. |
| PEI-1.5 | Partially implemented → Partially implemented | Worker safeNum/nwsValueUnit/parseNwsWindMph/normalizeNwsForecastPeriod and official Land rendering traced. Confirmed shared null→0 conversion fixed. Declared NWS observation wind units now convert explicitly to m/s before display-unit conversion; unknown units are unavailable. Raw official wind and detailed text unchanged; range midpoint remains a derived comparison value. | Zero/range/unsupported-text/direction/original narrative/missing temperature/PoP/offset-period tests. No live evidence proves the original reported zero-mph event erroneous; broader comparison remains S2. |
| PEI-1.6 | Partially implemented → Partially implemented | NWS issue/valid checks, UTC grid matching, site-zone aurora-hour selection, dated OVATION and Kp context. Missing requested grid hour no longer substitutes the first hour. | Expiry, offset/time-zone and km/h→m/s fixtures. Policies: NWS issue ≤24h plus future valid period, refresh 15m/resume; OVATION valid time ±90m; local aurora weather fetched ≤90m; Kp observed ≤4h. Full source/DST/polar sweep remains S2. |
| PEI-1.7 | Implemented on separate branch → Implemented — acceptance pending | Shared parser, Worker normalization, `openMeteoAstro.ts`, Open-Meteo client normalization. Classify missing/invalid/valid parsing; unusable nullable values never become clear, calm or dry by coercion. | Actual grid parsing, invalid strings, true zero, unit conversion, wrong-hour and Worker route tests. Production Worker rollout pending. |
| PEI-1.8 | Partially implemented → Implemented — acceptance pending | `skyScore.ts`, `locationAstro.ts`, Sky Score cache, Land/Space/Astro Map, astronomy components, Worker grid/inspect, Android widget/Auto. Required cloud context, visibility, humidity, wind/gust and precipitation context. Null scores excluded from ranking/windows; charts gap, missing map cells transparent. Unsupported main-map synthetic scores/overlays and Auto fixed score/window withheld. | Historical probe was 7→73; Phase 1 withheld missing data, and Phase 3B now gives complete overcast 0 through a continuous cloud gate. Widget cache v2 prevents old placeholder reuse. Exact-build device acceptance pending. |

PEI-2.1 companion acceptance remains **Implemented — acceptance pending**; truthful unavailable handling does not establish full widget/Auto acceptance. PEI-4.2/4.3 terrain/local-night work remains separate. Unrelated roadmap entries and identifiers are retained.

### Contracts and architectural decisions

- A percentage-domain value of 1 is one point; fractional factors require explicit conversion. Invalid, missing and valid-zero parsing are separate states. Existing source freshness states remain distinct from usable zero values.
- Sky Score minimum weather inputs: valid total cloud cover or all three layers; visibility; humidity; sustained wind; gusts; precipitation amount or weather code. Missing scores are null, not zero placeholders. Existing weights remain unchanged for usable inputs; optional site/aerosol/lunar assumptions remain methodology limitations, not calibrated astronomical seeing.
- Running/hiking require temperature, PoP, wind/gusts, UV and forecast-matched AQ. Fishing also uses cloud targets. Camping requires overnight temperature, PoP, wind/gusts, dryness and available fire context. Configured factors are required even if optional in the object type. Flying/boating withhold generic suitability and direct to appropriate specialist information. Underlying forecasts remain visible.
- NWS response identity is masked before effects run, with cancellation plus request generations. Useful data is retained only for the matching place and current source/valid period; failed refreshes cannot show another place.
- Corrected Worker grid/inspect use `integrityVersion: 1`; updated Astro Map and widgets withhold legacy unverified scores. Astro/NWS cache namespaces change. A coordinated, separately approved Worker/app rollout is required. No Worker deployment occurred.
- Tests execute real parsers, calculators and the NWS hook with mocked transport; Worker route fixtures cover normalization and caching. Source contracts cover native/presentation wiring. These evidence levels are distinct from live provider and physical-device verification.

### Validation and acceptance

Local validation completed against the Phase 1 source:

- Application: **121 passing tests**, compared with the Phase 0 baseline of 100; the 21 added integrity cases exercise real calculators/parsers and mocked-hook transitions. Application TypeScript and lint passed.
- Worker: **133 distinct tests passed across partitioned runs**: 121 outside `weatherPowerGateway.spec.ts`, then all 12 gateway cases in complementary seven-case and five-case runs. The 17 domain unit tests are included in the 121, not additional to this total. The two new scientific-integrity route tests also passed independently. Final Worker TypeScript passed.
- Validation limitation: repeated combined Worker runs stalled around the unchanged gateway test sequence. Isolated partitions all completed successfully; this is not evidence of a clean single-process full-suite run. The cause remains unconfirmed and the combined CI run must be checked before release. No gateway production behavior was changed to bypass the stall.
- Android `:app:compileReleaseKotlin` passed using the documented Windows Java socket workaround; compilation took approximately four minutes. This validates compilation, not physical-device behavior or release packaging.
- `git diff --check` passed. CI now includes the complete application script test suite. Remote CI was not executed.

Local application evidence is in `tmp/phase1-app-tests.log`, `tmp/phase1-app-types.log` and `tmp/phase1-kotlin.log`; temporary WSL Worker evidence is in `/tmp/omniwx-phase1-rest-final.log`, `/tmp/omniwx-phase1-gateway-first.log` and `/tmp/omniwx-phase1-gateway-last.log`. These are local validation artifacts, not committed release artifacts.

No fresh AAB, version/code change, commit/push, remote CI execution, provider activation or deployment is included. Implementation statuses remain acceptance pending until coordinated rollout and the device checks below.

Physical-device checklist for a future authorized candidate:
1. Confirm 1/100 stays 1 and missing scores show unavailable across Land, Space, charts, Astro Map and widgets; genuine zero cloud/wind/PoP remains visible.
2. Compare complete and missing-cloud/wind/precipitation inputs. Preserve underlying weather, avoid favorable rankings, and show chart/map gaps.
3. Switch GPS/saved places rapidly; fail the next request; background/resume. Verify official wording, source and times never belong to another place.
4. Check daylight/cloudy/remote-zone aurora factors, stale/undated OVATION and valid time; preserve Kp functionality without invented viewing percentages.
5. Verify specialist handoffs, incomplete marine badges, widget cache migration and Auto unavailable states; preserve map zoom/gestures/saved selections.
6. Verify corrected Worker/app compatibility and existing WeatherPower radar/export behavior after separately approved rollout. Prior device acceptance does not validate these changes.

### Recommended Phase 2 scope

After review and a separately authorized release path: measure WeatherPower gateway relief under representative use, complete lifecycle/device acceptance, verify purchased Open-Meteo customer endpoints/field joins/quota exposure without automatic activation, and selectively reconcile local-night/terrain work with DST/polar/time/unit/parity tests. Live marine activation and briefing/discovery remain separately gated. No new radar products or owned-ingestion restart are implied.

NWS unit source check: one read of https://api.weather.gov/stations/KPHX/observations/latest returned observation time 2026-12-30T11:55:00-07:00, wind 9.252 with unitCode wmoUnit:km_h-1 and a null gust. The old m/s assumption would display about 20.7 mph; corrected conversion gives about 5.7 mph and an unavailable gust. This is a public-source unit check, not production OMNIwx or device validation. Official forecast wind prose remains untouched. NWS Desk/current cache versions are invalidated for this correction.

## Phase 2A — release stability and acceptance, December 30, 2026

Phase 1 source is accepted subject to the checks below. Existing uncommitted Phase 0/1 work is preserved. This is source implementation and local validation, not production or physical-device acceptance. The current recorded production baseline is Worker `6237b500-17e2-482d-a9dc-d35704b343a1` / source `fbc1fc2`, with Android candidate 1.1.373 / 10391. Production deployment identity and the version actually installed on the phone were not independently reverified in this phase.

### Worker stall diagnosis and repeatable execution

The blocking operation was outside the gateway callback, while workerd opened storage for a later named SQLite Durable Object. Instrumentation printed fixture entry but not callback entry. A minimal twelve-actor reproduction containing only `runInDurableObject` and `SELECT 1` reproduced a 4.56-second actor-creation delay, without upstream requests, gateway pacing, fetch mocks or response bodies. The failing full gateway run timed out at cache-accounting actor creation, not an assertion; other runs stopped at a nearby later actor.

Native evidence on ARM64 WSL kernel `6.6.87.2-microsoft-standard-WSL2`: the workerd main thread waited in `__wait_rcu_gp`, syscall 56 (`openat`), opening `.` relative to `/tmp/miniflare-…/do/vitest-pool-workers-runner--WeatherPowerGateway`. This identifies native runtime/storage creation and accumulated actor resources as the triggering boundary. The deeper kernel reason for the RCU delay is not proven; no claim is made that a production gateway timer or provider request caused it. No network dependency exists in the minimal reproduction. A default parallel full run also stalled during runtime startup.

Corrections:

- `omniwx-api/test/weatherPowerGateway.spec.ts`: sequential scenarios reuse one actor, with awaited `storage.deleteAll()` before and in `finally` after each scenario. Each scenario still constructs a new gateway; reconstruction tests preserve storage within that scenario. The native-fetch receiver tests retain their own actors. No assertion, load volume, or test was removed; timeout thresholds were not increased.
- `omniwx-api/vitest.config.mts`: `maxWorkers: 1`, `fileParallelism: false` bound runtime creation while preserving normal test-file isolation. The ordinary `npm test -- --run` command executes every file and propagates any failure. No test-name partition or skip list is required.
- `.github/workflows/ci.yml`: the same config applies in CI; the Worker job explicitly uses the already documented 6 GB TypeScript heap allowance. Complete app contract/regression tests remain included. Separate Worker unit execution is retained; its tests are also discovered by the full suite and must not be double-counted.

Evidence: the original 133 tests passed together in 18.39 seconds after the fixture/config correction. With five new compatibility tests, **138/138 passed twice in complete runs**, in 16.82 and 17.76 seconds. Local timing is not an end-user latency or provider-capacity benchmark. Diagnostics reside in temporary `/tmp/phase2a-*` logs; diagnostic-only source was not added to the repository.

### Compatibility matrix and delivery contract

| Worker / app | Behavior and limits | Release judgment |
| --- | --- | --- |
| Recorded production / installed 10391 candidate | Original wire shapes; existing null coercion, score and local recommendation defects remain. Actual phone version must be recorded. | Historical baseline only; not scientific-integrity acceptance. |
| Recorded production / updated app | Local score-domain/eligibility and NWS location guards work. Legacy Worker grid/inspect scores are withheld by integrity checks. Worker-normalized missing values already converted to zero cannot be recovered reliably by the app. | Deliberately degraded astronomy; insufficient for final acceptance. |
| Updated Worker / installed 10391 candidate | Complete numeric grids remain compatible. Partial grids return an explicit no-store 503 to legacy clients because their `null ?? 100` renderer is unsafe. Legacy inspect/widget parsing rejects null scores. Official NWS strings and field names remain stable; nulls replace fabricated zero values. Old app-local scoring and existing client caches remain old behavior. | Suitable as the brief Worker-first rollout step; update the app to obtain full corrections. No promise that a server update repairs old client calculations/caches. |
| Updated Worker / updated app | `integrity=1` grid requests receive nullable cells; `integrityVersion:1` validates the contract. Valid zero and 1/100 remain valid. Null maps/charts/windows/widget/Auto handling and source freshness protections apply. | Intended test pair; local automated checks passed, phone acceptance pending. |

`omniwx-api/src/services/astroCompatibility.ts` negotiates delivery after canonical cache retrieval. Complete grids and existing error responses are unchanged. Partial/invalid legacy responses carry `Cache-Control: no-store`, an explicit unavailable error and bounded Retry-After. Both client generations share the same canonical cache, so negotiation does not duplicate upstream fetches. `/api` and `/v1` route aliases share the guard. `astroCompatibility.spec.ts` exercises actual cached routing without provider traffic, plus helper boundaries and expiry. No sentinel zero/100 is introduced.

Phase 1 namespaces remain grid v5, inspect v3, location v11, NWS forecast v2, Desk v11/current integrity=1 and native/app Sky Score v2. No whole-cache purge or saved-location reset is required. Old namespaces expire naturally. New widget cache writes preserve source fetch time rather than resetting age on every write; the native reader now rejects future/older-than-90-minute entries. Native code changes require a new installed binary, not only JavaScript delivery.

### Reliability and resource corrections

| Tracking scope | Previous → current status | Confirmed correction and files | Evidence / remaining acceptance |
| --- | --- | --- | --- |
| PEI-1.4, PEI-2.1 location/lifecycle | Implemented — acceptance pending → Implemented — acceptance pending | `useNwsForecastPeriods.ts` aborts and stops its 15-minute polling in background, refreshes on resume. `useLocations.tsx` coalesces overlapping GPS refreshes and prevents a late GPS response replacing an explicit search. Cached null/invalid/out-of-range coordinates are rejected instead of becoming 0°,0°. | Actual hook/request tests cover failed/switching/resume and background cancellation; real location callback test covers two callers/one GPS request and search precedence; permission-denied test performs no GPS fetch. Phone permission/settings and GPS accuracy remain pending. |
| PEI-1.6, PEI-1.8 freshness | Partially implemented / Implemented — acceptance pending → same program statuses | Astro location/inspect/grid opt out of expired SWR fallback after the existing 2-minute fresh + 10-minute stale window. `locationAstro.ts`, `freshness.ts`, `skyScoreCache.ts`, native widget reader add 90-minute source age, request cancellation/timeout, resume and foreground refresh. Astro Map evicts expired/legacy memory grids, rejects stale inspection and clears expired overlays on focus/resume or its 30-second local age check, without camera commands. Original weather remains available when usable; expired recommendations are withheld. | Actual offline-expired-cache Worker route and source-age/offset/client-fetch/map-cache tests; widget source-age wiring. Full source/DST/polar audit remains outside this slice. |
| PEI-2.1 transport | Implemented — acceptance pending → Implemented — acceptance pending | `fetchWithTimeout.ts` forwards an already-aborted caller signal even on runtimes lacking AbortSignal.any; listeners/timers clean up. | Pre-abort fallback, timeout/caller independence and successful listener removal tests. |
| PEI-1.7, PEI-1.8 client compatibility | Implemented — acceptance pending → Implemented — acceptance pending | New legacy grid guard, explicit app capability query, shared canonical cache. | Five new Worker tests; actual cached route covers old/new clients and no additional provider fetch. Device update/cache migration pending. |
| PEI-2.1 validation | Implemented — acceptance pending → Implemented — acceptance pending | Bounded test runtime and explicit gateway fixture cleanup described above. | Two complete 138-test runs; remote CI and native/device acceptance remain separate gates. |

No camera props, gestures, navigation, radar ingestion, product activation, export service or provider configuration were changed in Phase 2A. Existing radar/lifecycle/export contract tests remain in the complete app suite. User-reported previous background export acceptance is retained; it does not establish screen-lock behavior for the next binary.

### Measured performance versus open measurements

- Existing gateway tests still demonstrate 1,000 overlapping same-tile requests → one upstream call, and 8,000 warm mixed-tile reads after 32 cold upstream fetches. These are mocked-provider cache/coalescing measurements, not nationwide capacity or provider allowance.
- New location test demonstrates two concurrent refresh callers → one GPS request; the prior code initiated both. NWS background polling is now cancelled instead of continuing its interval. The cached compatibility integration makes zero upstream calls for old/new requests against one cached grid.
- Existing Worker gateway duration/counter/cache/cooldown instrumentation is in `weatherPowerGateway.ts`; authenticated production counters were not retrieved in Phase 2A. Do not infer global upstream volume from edge cache hits.
- No controlled phone cold/warm startup, screen transition, FPS, process-memory or background-energy measurements were available. No defensible improvement percentage or latency SLA is claimed. Repeated hydration reads and multiple astronomy consumers are candidates for measurement, not justification for speculative refactoring here.
- Record cold start (force stop → first useful forecast), warm resume, screen-switch time, first radar frame/full loop, maximum memory and export elapsed time on the acceptance phone. Use the same location/network/history and three trials; retain individual results and median. For future authorized gateway observation, record counter deltas over a fixed foreground/background workflow and cache state, without logging keys or precise user locations. No new analytics service is introduced.

### Automated validation and remaining release gates

- Application **131/131 passed** (121 Phase 1 + ten new Phase 2A tests). Phase 1 NWS hook test additionally verifies background abort/no request. TypeScript and lint passed; final source checks are recorded in the release runbook.
- Worker **138/138 passed twice**, plus the separate **17/17 unit command** (already included in 138). Worker TypeScript passed. Five added tests cover complete/partial/invalid legacy grids, updated clients, cache negotiation and expired-provider fallback.
- Native Kotlin compilation and final repository checks are recorded in [Phase 2A acceptance and build preparation](release-and-quality.md#phase-2a-acceptance-and-build-preparation). Neither compilation nor source-contract tests establish on-device success.
- CI exercises app TS/lint/all script tests and Worker TS/unit/full integration suite. Android Kotlin/device validation is not currently automated in CI and remains an explicit local release gate. No push or remote CI run occurred in this phase.

Remaining release blockers: new native binary not packaged/signed/verified; coordinated Worker/app deployment not authorized or executed; physical acceptance matrix pending; remote CI on the reviewed commit pending. The former combined Worker suite stall is resolved for the documented bounded local configuration; unexplained deeper host-kernel behavior remains an environmental limitation, not a reason to weaken tests.

### Recommended deployment and rollback sequence — not executed

1. Review this working tree, then authorize the release path separately. Preserve the currently deployed Worker version and signed 10391 artifact as historical rollback references; record actual deployed/app versions before changes.
2. After authorization, deploy the updated Worker first, with existing secrets/bindings unchanged. Smoke-check old-client complete grid, old-client partial-grid unavailable, new-client null grid, inspect zero/null, NWS wording/units/location and existing radar/RainViewer endpoints. Check cache/version headers. No owned-ingestion activation.
3. Package 1.1.374 / 10392 from Windows using the canonical production-target runner, verify fresh timestamps/embedded versions/signature/hash, and deliver through the approved internal channel. Execute the phone checklist against the updated Worker.
4. If app regression occurs, halt promotion; keep the compatible updated Worker and prepare a corrected app with a new increasing version code. An old app retains local scientific defects, so reverting it is not scientific acceptance. Do not wipe saved places to resolve a score-cache issue.
5. If Worker regression occurs, prefer a forward fix retaining the integrity and legacy guard. Emergency rollback to the recorded prior Worker requires separate approval and retesting: updated clients will withhold legacy grid/inspect scores, but the old Worker's null/unit normalization defects return elsewhere. Do not describe that rollback as equivalent correctness. Versioned caches prevent new/old canonical payload mixing; monitor unavailable behavior and make the degraded state explicit.

### Follow-on sequence revised by the Phase 2B authorization

The owner accepted Phase 2A local work with device/release gates pending and selected WeatherPower performance/capacity for Phase 2B. The earlier Open-Meteo recommendation moves to proposed Phase 2C under PEI-2.3/2.5 and PEI-5.1; no migration or provider activation occurred.

## Phase 2B — WeatherPower performance, capacity and commercial scalability

December 30, 2026. **Local implementation and validation complete; production acceptance pending.** Preserve all Phase 1/2A work and their device/release gates. No build, deployment, infrastructure change, provider activation, branch merge, commit or push. [Capacity/economics evidence](weatherpower-capacity-and-cost.md) and [operations runbook](radar-operations.md#phase-2b-capacity-and-diagnostics) support this backlog.

| Existing ID | Previous status | Current status | Implementation/evidence | Remaining acceptance |
| --- | --- | --- | --- | --- |
| PEI-2.4 Shared protection and scale | Implemented — acceptance pending | Implemented — acceptance pending | Gateway recency writes bounded to one/minute/tile; storage exceptions fail closed; process diagnostics use fixed product/kind/age dimensions. Real gateway coalescing/expiry/outage/slow/corrupt/storage-failure tests. Five cold/warm workload simulations, seven MAU tiers, three demand assumptions, four subscription conversions; reproducible CSV/formulas. | Authenticated post-protection metrics, account allocations/SQL/CPU costs, provider throughput agreement, staged mock burst and bounded ordinary production cohorts. Modeled 10k/100k expected bursts exceed current limits; not capacity certification. |
| PEI-2.2 Histories, fallback and attribution | Partially implemented | Partially implemented | Traced six national families and local N0B/N0G through app, MapLibre, edge, DO and provider; no normal-path gateway bypass or arbitrary-query fragmentation found. Existing source/fallback/export contracts pass. | Exact-build phone/outage/cache-pressure/attribution acceptance; preserve previous accepted sessions. |
| PEI-6.11 Export presentation/lifecycle | Implemented — acceptance pending | Implemented — acceptance pending | Existing background/export attribution tests retained; no export/native functionality changed. Included logical export tile demand in editable radar assumptions. | Existing Phase 2A screen-lock/network/recovery checklist remains pending; no new physical-device claim. |
| PEI-9.3 Privacy, analytics, retention and economics | Partially implemented | Partially implemented | $5.99 subscription economics distinguish MAU, DAU, concurrency and subscribers; current official infrastructure prices researched; allowance sensitivity and excluded business costs explicit. | Account bill, real workload ratios, marketplace terms and incremental provider fees unverified; no billing activated. |

Phase 2B files: `omniwx-api/src/services/weatherPowerGateway.ts`, new `weatherPowerMetrics.ts`, gateway regression tests; `scripts/weatherpower-capacity{.mjs,-assumptions.json,.test.mjs}`, `scripts/weatherpower-usage-readonly.mjs`; `docs/weatherpower-capacity-and-cost.md`, generated `docs/data/weatherpower-capacity/*`, and this roadmap/radar operations. Application/native functionality unchanged in this phase.

Validation: **138/138 application tests** (Phase 2A baseline 131 +7 model contracts); **144/144 full Worker tests** (baseline 138 +6 regressions); separate unit command **17/17**, already included in the full Worker total. App/Worker TypeScript and app lint passed; all suites retain prior Phase 1/2A coverage. Production telemetry reads returned 401 (management session) and later 429; probe token unavailable. Historical pre-protection traffic is not substituted for current usage. No WeatherPower live load test occurred.

Recommended sequence: review local changes → separately authorized release/deployment and Phase 2A device acceptance → authenticated telemetry/billing and provider-capacity confirmation → ordinary measured cohorts and isolated mock burst validation → justify any shared-cache/delivery changes from evidence. Keep owned ingestion paused, CC/ZDR disabled and rotation deferred. Do not raise provider limits merely to satisfy modeled demand.

Proposed Phase 2C: inventory purchased Open-Meteo Professional endpoints/direct free calls, customer host/secret isolation, UTC weather/marine joins, scientific integrity and fixture/live gates; test cache/rate-limit/error contracts and model separate provider costs. Agree activation/migration scope before implementation; no Briefing, Discovery, terrain, new radar, billing or notifications implied.

## Phase 2C — Open-Meteo Professional routing and commercial readiness

December 30, 2026. Phase 2B local work accepted subject to telemetry/device gates. The owner confirmed **5 million API calls/month**. Commercial price and actual account entitlement/usage remain unverified. [Provider implementation report and full inventory](openmeteo-commercial-readiness.md) and [reproducible capacity tables](data/openmeteo-capacity/tables.md) are evidence for this authoritative backlog.

| Existing ID | Previous status | Current status | Implementation and regression evidence | Remaining acceptance |
| --- | --- | --- | --- | --- |
| PEI-2.3 Paid seven-day marine readiness | Partially implemented | Implemented — acceptance pending | Correct customer marine host; separate 15-field marine and three-field wind requests; UTC timestamp join, separate grids, central header-only key, redirects/body timeout/error controls. Existing provider/limiter gate retained. Null/zero, timestamp/DST, units, missing/duplicate wind, all-null inland fixtures covered. | Existing key availability; bounded Pacific/Atlantic/Great Lakes/inland field verification; limiter binding and separately approved activation. No live coverage claim. |
| PEI-2.5 Complete Open-Meteo customer routing | Planned | Implemented — acceptance pending | Reusable request-local provider transport for all legacy Worker OM calls. Fixed Auto/archive routes replace direct mobile calls. Allowlists, canonical cache/coalescing, local bounded admission, backoff, credential sanitization and production/public separation. Existing client contracts and full Land/Hourly variable set tested. | Authenticated endpoint/model/header acceptance; coordinated Worker-before-app deployment; old/new app, widgets/Auto/device acceptance; account-wide concurrency/cache decision before large cohorts. Production configuration unchanged. |
| PEI-5.1 Live seven-day Marine Outlook | Partially implemented | Partially implemented | Existing dormant bridge now receives joined UTC fields and source-grid metadata; coverage checks span horizon. Existing conditions current-unit and total-wave/swell labeling defects corrected. | Production provider/limiter/coverage acceptance and separately authorized live UI connection; previews remain fixtures. |
| PEI-9.3 Privacy, analytics, retention and economics | Partially implemented | Partially implemented | Confirmed 5M allowance; safe family/count/weight telemetry; eight MAU tiers, three workload profiles and four conversion rates. Combined model shares Cloudflare allowances/minimum once; unknown provider prices remain null. | Monthly price, actual account billing/telemetry, marketplace terms, existing privacy/device gates; no billing activation. |

Important capacity finding: existing Global Extremes evaluates 925 locations per cold refresh; astronomy regional+hero grids can reach 780 points before deduplication; wind views reach 220. Model batching does not reduce location weighting. Expected scenario uses about 1.249M calls/month at 10k MAU (25% of allowance), with quota-only ceiling about 40k MAU; assumed two-request processing capacity binds around 24.6k under the selected burst/latency model, and radar limits can bind earlier. Heavy-grid scenario reaches quota around 710 MAU. These are explicit assumptions, not tested fleet capacity. Shared fixed-scan caching/admission merits Phase 2D measurement before broad rollout.

Phase 2C files: new `omniwx-api/src/services/openMeteoProvider.ts`; scoped Worker `index.ts`, `types/env.ts`, `services/marineForecast.ts`; `app/lib/almanac/dayContextHook.ts`, historical reanalysis labels in `app/(tabs)/almanac.tsx`, marine contract/adapter and Android Auto service; provider/route/marine fixtures and test-runtime bindings; new `scripts/openmeteo-capacity{.mjs,-assumptions.json,.test.mjs}`, `scripts/openmeteo-verify-readonly.mjs`, `scripts/phase2c-openmeteo.test.mjs`; provider report/generated data, architecture/commercial/release documentation and this roadmap. All prior Phase 1/2A/2B work retained.

No production changes, provider activation, paid services, terrain merge, new radar products, UI feature, billing, commit or push. Native Kotlin compilation succeeded with the documented Windows Java workaround; no signed AAB was built. The read-only provider verifier stopped with no requests because the credential binding was absent. Public host literals remaining in Worker builders are intercepted logical identifiers; older installed apps retain their old public calls until updated.

Recommended Phase 2D scope: secure bounded customer API verification; invoice/dashboard and cost-header reconciliation; marine field/grid/time coverage matrix; ordinary-cohort cache and account concurrency telemetry; existing-client compatibility; exact-build Land/Hourly/Astro/AQ/archive/widget/Auto and attribution acceptance, plus outstanding Phase 2A/2B gates. Review shared fixed-grid cache/admission proposals using measurements; approve any infrastructure changes separately. No Briefing, Discovery, terrain, radar expansion or billing implied.

Phase 2C validation complete: **146/146 app tests**, **163/163 Worker tests** (31 unit tests included), app/Worker TypeScript, app lint and Windows native Kotlin compilation passed. Provider verification made zero requests because a local key was unavailable; production and physical-device acceptance remain pending. See the release validation record and provider report for exact files and gates.


## Phase 2D.1 — commercial verification preparation and consumption optimization

December30,2026. Phase2C accepted locally; implementation retained. Controlling evidence and exact Phase2D.2 sequence: [updated provider report](openmeteo-commercial-readiness.md#phase-2d1--development-preparation-consumption-optimization-and-rollout-gates). No production/development deployment, configuration change, secret replacement, new service, signed release, commit or push.

| ID | Previous status | Current status | Implementation / evidence | Remaining acceptance |
| --- | --- | --- | --- | --- |
| PEI-2.5 | Implemented — acceptance pending | Implemented — acceptance pending | Metric shared925-point Extremes collection,900s raw retention, canonical fixed dataset key,2-way batch collection, focused Land loading; exact-coordinate astronomy input cache and shared UTC-day queries; bounded18-request verifier and hidden terminal prompt. New point/collection/unit/hour regressions. | Owner supplies key through protected terminal; actual commercial endpoint/cost/field acceptance; isolated Worker rollout; cross-POP concurrency decision and measured reuse. |
| PEI-2.3 | Implemented — acceptance pending | Implemented — acceptance pending | Pacific/Atlantic/GreatLakes/inland live verification plan prepared; existing UTC adapter/control fixtures retained; no live activation represented. | Actual seven-day horizon, supported fields, returned grids, UTC wind joins, missing intervals/inland state, configured limiter and separately approved activation. |
| PEI-2.4 | Implemented — acceptance pending | Implemented — acceptance pending | Cloudflare OAuth analytics restored; current deployment and adaptive request/CPU/DO evidence obtained. Existing WeatherPower production key retained. | Production diagnostic token absent; billing403, SQL schema unavailable; Phase2B instrumentation remains unshipped. Low observed traffic is not scalability proof. |
| PEI-2.1 | Implemented — acceptance pending | Implemented — acceptance pending | Astronomy AppState suppresses background requests; accumulated native code compiles. Native/current-batch cache compatibility reviewed. | Exact-build lifecycle/gesture/widget/Auto/export acceptance; Phase2D.2 release candidate only after provider readiness. |
| PEI-9.3 | Partially implemented | Partially implemented | Receipt verifies Professional quantity1,$99 monthly Dec26-Jan26 period; welcome verifies5M. Baseline and additional-reuse sensitivity retained through40k and100k tiers. | ISO currency, actual renewal/billing/Cloudflare tier, account-wide provider/CPU/SQL cost and measured workload. USD model remains null until currency verified. |

No terrain branch, radar catalog, intelligence, entitlement or billing scope added. Primary accepted backlog IDs/statuses and unrelated content retained. Optimization scope is provider/lifecycle correctness, not a new Sky Score methodology.

Modeled expected quota-only ceiling40,027 baseline vs53,744 with assumed25% additional Extremes and50% astronomy reuse;30% headroom reduces those to28,019/37,621. Neither is certified capacity; two account-wide processing slots and existing radar burst limits bind sooner. One always-active925-location collector every15minutes costs2.664M/month even when globally shared, so a future coordinator must remain demand-driven. No new global coordinator was deployed or provisioned.

Regression evidence:150 application tests and168 Worker tests; app/Worker TypeScript, lint and native Kotlin compile passed. Tests cover metric conversion/null/zero/source time, exact coordinate/day/model/namespace cache boundaries, overlapping batches, incomplete batches, originating TTL retention policy, selected-hour null preservation, and economic sensitivity. Live Open-Meteo verification remains unavailable pending protected input. Exact rollout/manual steps and logical commit grouping are in the provider report. Recommended next version is1.1.374/10392, subject to rechecking unused code; version files are unchanged.


### Phase2D.1 owner verification follow-up — December31 UTC

PEI-9.3: currency requirement resolved by owner confirmation; formal recurring provider input is99USD/month. Regenerated baseline/optimized commercial models; current status remains Partially implemented because other bills/usage/capacity still need evidence. PEI-2.3/2.5 remain Implemented — acceptance pending: supplied2026-12-31T01:32:31.846Z report contains18×502 and zero usable marine contracts. This is a failed verification attempt, not commercial activation. Planned25.8 calls is not measured billed consumption. No claim that the key is invalid.

Verifier now stops at the first failure and emits only sanitized failure/transport categories; rerun via the existing hidden terminal prompt. Nine focused model/verifier regressions passed. No Worker/app/native source, deployment, secrets or billing changes. See the [latest provider follow-up](openmeteo-commercial-readiness.md#december31-follow-up--currency-confirmed-verification-failed).


Phase2D.1 verification follow-up: PEI-2.5/PEI-2.3 acceptance remains pending. Owner output at2026-12-31T01:39:04.693Z shows one transport failure before any HTTP response, not verified provider rejection. Bounded nested-error diagnostics added to the local verifier;10 focused tests pass. See openmeteo-commercial-readiness.md for evidence and remaining hidden-prompt verification. No deployment or activation.


Phase2D.1 evidence update — PEI-2.5 and PEI-2.3 remain Implemented — acceptance pending, now with successful owner-run customer API and marine contract evidence. Partial output includes12 complete HTTP200 records, offshore168-hour forecasts with matched winds, Great Lakes partial coverage and inland out_of_coverage. Visible weighted-cost subtotal17.7 matches estimates; local cache replays pass. Full-run metadata/earlier rows omitted; production/development deployment and device acceptance are not established. See openmeteo-commercial-readiness.md and docs/data/openmeteo-capacity/verification-status.json. No functionality or infrastructure changed.

Phase2D.2 controlled development activation completed. PEI-2.5 now has a deployed isolated development Worker using the verified Open-Meteo Professional secret, commercial mode, `phase2d2-dev` cache namespace and dedicated marine limiter. PEI-2.3 live marine forecast is enabled in development with explicit partial and out-of-coverage states. Version `5935d0e6-9d23-4705-b673-137dc9234376` is deployed at `https://omniwx-api.omniwx.workers.dev`; production remains unchanged. Full Worker regression suite:168/168. Physical-device acceptance, Android endpoint preparation and production rollout remain pending. See `docs/openmeteo-commercial-readiness.md`.

Production activation follow-up — December31, 2026. Owner approval was received and `OPEN_METEO_API_KEY` was provisioned as a production Worker secret through WSL Wrangler. Production is now commercial/professional with `phase2d2-prod` cache namespace and live marine provider routing. Deployment `49c38e6c-1733-4f92-9a64-c17786106ac6` passed bounded HTTP200 Hourly and marine smoke checks. Secret values were not read or emitted. Physical-device acceptance, app lifecycle checks and Play distribution remain pending.

Release candidate 1.1.374 / 10392 packaged successfully from the reviewed tree.
The canonical and handoff AABs are identical (171,812,730 bytes;
SHA-256 `3F3E75F9EE9B586BB0F061220E2717D0DAC80D6CBD1DB8E8855137F8B24D7D55`)
and signature verification returned exit 0. Local application and Worker
regressions pass (154 and 168 respectively). Remote CI, exact-build phone,
widget, parked Android Auto and export acceptance, Play upload, and any
production Worker activation remain release gates.
GitHub Actions CI run `52889263920` for commit `abd9727` passed both jobs.

### Phase 2D.3 — Live Nautical forecast integration

PEI-5.1 moved from Partially implemented to Implemented — acceptance pending. The existing Open-Meteo Professional marine bridge is now connected to the customer Nautical screen through `useLiveMarineForecast`; selected zone coordinates, active-place coordinates, or the selected marine-area center are sent to the Worker without substituting a buoy location. A ten-minute point-keyed app cache prevents chart/hour navigation from refetching the dataset, and cancelled requests cannot overwrite a later location.

The UI now keeps three sources separate: NOAA buoy observations, official NWS marine bulletin wording, and the seven-day Open-Meteo model outlook. The model card reports the requested point, actual hourly horizon, partial-field state, separate wave/swell values, wind, and source attribution. No production fixture is rendered as a live forecast. Regression evidence: focused marine suite 10/10, TypeScript no diagnostics, and lint 0 errors (repository warnings remain). Remaining acceptance is exact-build physical-device validation across PZZ655, Puget Sound, Seattle, Newport, offshore Pacific/Atlantic, Great Lakes and inland Arizona, including location switching and cache reuse.

### Phase 3A — Sky Score 2.0 terrain and local observing windows

PEI-4.2 and PEI-4.3 moved from **Implemented on separate branch** to **Implemented — acceptance pending**. The historical terrain branch was reviewed selectively; its unrelated activity and provider regressions were not merged. Open-Meteo forecast responses now retain nullable model-grid elevation with provenance for location, inspect and grid scoring. The deterministic terrain adjustment remains bounded to +0.08 site score, preserves zero and below-sea-level values, and cannot overcome rain, heavy cloud or missing essential inputs. The location astronomy client now selects only the current remaining or upcoming local night in the selected site's timezone, with missing solar events withholding a fabricated window.

Changed files: `app/lib/astro/openMeteoAstro.ts`, `app/lib/astro/locationAstro.ts`, `app/lib/astro/skyScore.ts`, `omniwx-api/src/index.ts`, `scripts/phase3a-sky-score.test.mjs`, `package.json`, and `docs/sky-score-2.0-technical-reference.md`. Regression evidence is 160 passing application contract tests (including four Phase 3A tests), 36/36 Worker unit tests, passing app and Worker TypeScript, and passing focused Sky Score tests. No Worker deployment, Android build, commit, push, or physical-device acceptance is included in Phase 3A.

### Phase 3B — Sky Score 2.0 atmospheric scoring refinement

PEI-4.2/4.3 remain **Implemented — acceptance pending**; Phase 3B refines their shared scoring foundation without changing provider routing or adding services. The previous algorithm's main weaknesses were arbitrary cloud threshold caps, undocumented layer assumptions, and an aerosol composite that could change when a component was absent. Cloud obstruction now uses the existing layer coefficients with a conservative max against total cloud and a continuous clear-fraction gate applied once; the focused validation removed the former cloud double count. Aerosol normalization now uses fixed source weights and treats partially missing components as conservative worst-case loading, while all-missing data remains null with explicit proxy provenance. Surface stability remains a proxy and no optical seeing estimate is claimed.

Changed files: `app/lib/astro/skyScore.ts`, `app/lib/astro/locationAstro.ts`, `omniwx-api/src/index.ts`, `scripts/phase3b-sky-score.test.mjs`, `package.json`, and `docs/sky-score-2.0-technical-reference.md`. Phase 3B focused tests now cover six controlled groups, including application/Worker transparency parity, cloud boundary sensitivity, partial aerosol omissions, and valid zero versus all-missing aerosol inputs; the full application suite passes 167 tests. No production deployment, Android build, commit or push was performed. Full Worker integration regression remains an operational gate because Windows ARM64 cannot start `workerd` locally.

### Phase 3C — Cross-disciplinary observing and field conditions

PEI-4 observing support is **Implemented — acceptance pending** for the bounded Phase 3C scope. Sky Score remains unchanged. New reusable deterministic calculations in `app/lib/astro/observingConditions.ts` assess dew/condensation risk, frost potential, wind/equipment stability, overnight temperature changes, practical contiguous windows and concise supported outlook findings. Dew risk uses air/dew-point spread with humidity fallback, cloud/calm radiative-cooling context and explicit insufficient-data states; wind findings are equipment heuristics separate from astronomical seeing. The existing hourly Worker contract now carries dew point, apparent temperature and wind direction without adding a request or provider family.

The Astronomy dashboard adds `ObservingConditionsCard` while preserving the existing Sky Score timeline and Moon/Darkness cards. Missing precipitation, wind or gust inputs cannot create a practical window, and disconnected periods are not bridged. Phase 3C tests cover dry desert, near-saturation, frost, increasing wind, rapid cooling, missing fields and deterministic outlook text. Regression evidence: 174 application tests, 7 focused Phase 3C tests, 36 Worker unit tests, and passing app/Worker TypeScript. Full Worker integration and physical-device acceptance remain outstanding. No deployment, release build, commit or push was performed. Phase 3E should calibrate overlapping cloud-layer effects and conservative missing-aerosol handling; Phase 3D may add user equipment profiles without changing these base calculations.

### Phase 3D — Personalized astronomy and equipment profiles

PEI-4.8 is **Implemented — acceptance pending** for the bounded profile scope. The Astronomy dashboard now offers six observing interests (general, visual deep sky, planetary/lunar, deep-sky imaging, Milky Way photography and meteor showers) and eight equipment preferences. Profile assessments are separate from the general Sky Score and use deterministic profile-specific interpretation of darkness, moonlight, cloud, transparency, stability, aerosols, wind, condensation and continuous duration. Planetary/lunar profiles do not automatically fail because of moonlight or urban light pollution; meteor-shower profiles explicitly withhold target-visibility claims without event-position data. Equipment choices do not alter physical weather or claim manufacturer safety limits.

Preferences persist locally under `omniwx:astro:profiles:v1`, default to General astronomy / No equipment and require no account. Profile changes perform no network requests. Phase 3C's hourly route expansion is documented as 11→14 unique variables, approximately 1.0→1.4 weighted calls per completely cold four-day location request under the purchased accounting formula; profile changes add zero additional calls. New regression coverage includes profile invariance, imaging wind/dew limitations, missing-data withholding, unsupported meteor visibility and equipment independence. Regression evidence: 174 full application tests, 5 focused Phase 3D tests, 36 Worker unit tests, app/Worker TypeScript passing, lint with 0 errors. Full Worker integration and physical-device acceptance remain outstanding. No deployment, release build, commit or push was performed.

### Phase 3D.1 — Physical-device acceptance corrections

Phase 3D.1 is **Implemented locally — physical-device acceptance pending**. Profile assessments now use the declared atmospheric factors, equipment sensitivity tiers and continuous profile-duration windows while leaving the general Sky Score unchanged; planetary/lunar profiles do not apply darkness or light-pollution penalties. Practical windows require valid dry precipitation, use separate sustained/gust thresholds, and expose the actual local start/end interval. Bz presentation now distinguishes signed south, north and near-neutral values. DONKI gateway failures are sanitized to concise retry/unavailable states and the incoming storm card identifies its assessment as derived rather than an official NOAA watch. Astronomy map validity timestamps are localized, and observing temperature changes show correct Celsius-to-Fahrenheit deltas.

Changed files: `app/lib/astro/observingProfiles.ts`, `app/lib/astro/observingConditions.ts`, `components/astro/ObservingConditionsCard.tsx`, `app/lib/spaceweather/bz.ts`, `app/(tabs)/solar.tsx`, `app/(tabs)/astro-map.tsx`, `app/lib/spaceweather/api.ts`, `omniwx-api/src/index.ts`, and `scripts/phase3d1-physical-corrections.test.mjs`. Regression evidence: 184 application tests (including five Phase 3D.1 tests), 36 Worker unit tests, app and Worker TypeScript passing, lint passing with zero errors. Cold/warm astronomy timing, provider credential validity, full DONKI live category verification, and physical-device checks remain outstanding. No deployment, secret replacement, build, commit or push was performed.

### Phase 3D.2 — Astronomy information architecture and premium UX

Phase 3D.2 is **Implemented locally — device acceptance pending**. The Space screen is now titled **Astronomy & Space** and provides secondary navigation for Tonight, Hourly, Astro Map, Space Wx, Solar and Mars. Tonight is the default landing section; specialist data hooks are enabled only for relevant sections, and Astro Map continues through its existing route. Observing interest and equipment are compact selectors with modal choice lists, preserving all six interests, eight equipment profiles and local preference persistence without changing scoring mathematics. Existing timeline, Moon/Darkness, space-weather, solar imagery, DONKI, Earth View and Mars content remain reachable.

Changed files: `app/(tabs)/solar.tsx`, `components/astro/ObservingConditionsCard.tsx`, `scripts/phase3d2-navigation.test.mjs`, and this roadmap. Regression evidence: 184 application tests, two Phase 3D.2 navigation tests, app TypeScript and lint passing. Worker unit tests remain 36/36 from Phase 3D.1. Physical validation for small/large screens, text scaling, rotation, modal clipping, localized times and cold/warm section loading remains required. No deployment, release build, commit or push was performed.

### Phase 3D.3 — Astronomy completion, Astro Map and Space Weather refinement

Phase 3D.3 is **Implemented locally — device and provider acceptance pending**. The compact timeline now links directly to full Hourly and Astro Map views; Moon and Darkness defaults to core events with scientific details expandable. Astro Map uses one sheet collapse affordance, clearer derived aurora wording, localized source times, and a bounded viewport margin for proactive heatmap coverage without fabricating values. Space Weather scale summaries identify G0/R0/S0 meanings and preserve unavailable states; solar-wind history reports its measured duration and keeps scientific units together.

Changed files: `app/(tabs)/astro-map.tsx`, `app/(tabs)/solar.tsx`, `components/astro/AstroForecastTimeline.tsx`, `components/astro/MoonDarknessCard.tsx`, `components/astro/ObservingConditionsCard.tsx`, `docs/feature-guide.md`, and `scripts/phase3d3-astronomy-refinement.test.mjs`. Regression evidence: 186 existing application tests plus two Phase 3D.3 tests before this refinement; app/Worker TypeScript and Worker unit coverage remain passing. Live DONKI credential verification, physical map-boundary comparison, section timing measurements and device layout acceptance remain outstanding. No deployment, release build, commit or push was performed.

### Consolidated Astronomy & Space release — 1.1.380 / 10398

The accumulated Phase 3D.1–3D.3 work is release-scoped for version 1.1.380 /
10398. Local regression evidence is 188/188 application tests, 36/36 Worker
unit tests, passing application and Worker TypeScript, and lint with zero
errors. Bounded production DONKI verification accepted the replacement NASA
credential for CME, SEP, GST and IPS; FLR returned a sanitized 502 wrapping a
NASA 404 for the current upstream path and remains a provider compatibility
follow-up rather than a fabricated empty result. No credential values are
stored in the repository or app bundle. Physical-device acceptance, CI, exact
artifact verification and any Worker deployment remain release gates.

### Nautical geographic coverage completion — local follow-up

PEI-5.1 remains **Implemented — acceptance pending**. Historical review of `28c2cd9`, `a13aa82`, `86cfc6c`, and `d91e319` found that New Zealand's prior coverage was METAREA-scale context, not a deleted detailed coastal polygon dataset. Official Australian BOM and UK Met Office generated polygons remain available. MetService documents 18 large coastal areas and a secured commercial Marine API; Maritime NZ publishes oceanic bulletin coordinates; neither supplied a reusable, authoritative coastal GIS feed suitable for local integration in this pass. No new service was purchased and no geometry was invented.

The map context filter is now geographically scoped: coarse METAREA context is removed only when its bounds overlap a precise official regional area, so a detailed Australian or UK viewport cannot suppress unrelated New Zealand or Pacific context. Polygon taps now carry their map coordinates into Nautical, with the official zone centroid as a verified fallback. The production Worker returned 168-hour model responses for all five Great Lakes and representative UK, North Sea, Mediterranean, Australian, Tasman, and New Zealand points; partial wave fields remain explicitly unavailable where the model provides no marine wave values.

Changed files: `app/(tabs)/maps.tsx`, `components/maps/MarineMapLayers.tsx`, `app/lib/maps/useMarineMapLayer.ts`, `scripts/marine-forecast-foundation.test.mjs`, `docs/historical-regression-audit.md`, and this roadmap. Local commits are `f4d58b9`, `5ae5628`, plus the current coordinate-preservation follow-up. Full application regression, TypeScript, lint, and live-provider matrix evidence remain required before another release; no Worker deploy or Android build is authorized in this phase.

### Consolidated 1.1.381 release preparation

The accumulated Pass A–D astronomy corrections and Nautical preservation work
are release-scoped for version **1.1.381 / 10399** on the dedicated
`codex/release-1.1.381` branch. Current local evidence is 201 application tests,
36 Worker unit tests, passing application and Worker TypeScript, and lint with
zero errors. Fresh CI, Android artifact verification, production Worker smoke
tests, and physical-device acceptance remain release gates. The prior known-good
Worker deployment remains `49c38e6c-1733-4f92-9a64-c17786106ac6`; no new
deployment or artifact is claimed until independently verified.

### Internal physical-device candidate — 1.1.382 / 10400

Phase E interactive astronomy chart work and the NASA DONKI compatibility fix
are implemented locally for this candidate. The chart is a single synchronized,
scrollable timeline with snap-to-hour selection, compact metric rows, local
daylight shading and best-window highlighting; it does not make additional
network requests while scrolling. The Worker now uses NASA's documented CCMC
DONKI public API base, preserving the existing route and sanitized error
contract without forwarding `NASA_API_KEY` to that endpoint.

Regression evidence currently includes the Pass E chart/presentation tests and
the Worker routing guard. Direct fresh provider checks returned HTTP 200 for
CME, FLR, SEP, GST and IPS from CCMC, while the legacy gateway returned 403.
Final application/Worker suites, CI, production deployment verification, signed
artifact checks and physical-device acceptance remain release gates.

### Internal physical-device candidate — 1.1.383 / 10401

Pass F corrections are implemented locally: chart selection uses one canonical offset/snap origin, preserves forecast timestamps across rerenders and refreshes, exposes direct graph/label/metric taps, shares astronomy data for Space Wx and Solar, and makes Earth View refresh cache-busting explicit with bounded loading recovery. DONKI requests now send an explicit client User-Agent. Automated evidence is 209/209 application tests, 36/36 Worker unit tests, 171/171 Worker integration tests, TypeScript passed, lint 0 errors, and diff checks passed. Direct CCMC DONKI CME/FLR/SEP/GST/IPS checks returned 200; production pre-deployment DONKI requests timed out while health and Space Weather remained available. Worker deployment, Android artifact verification and physical-device acceptance remain open gates.
