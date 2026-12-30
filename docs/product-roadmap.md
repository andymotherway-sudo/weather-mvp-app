# Product Roadmap

WeatherPower priority (December 30): shared delivery and provider protection before
further activation. No arbitrary daily service cutoff; cache reuse and duplicate
coalescing must support growth. Source implementation and mock validation are
complete for the bounded protection release; production deployment and bounded radar delivery checks passed on December 30. Nationwide capacity and authenticated live gateway-counter verification remain open. See
[provider protection](weatherpower-provider-protection.md).

## Product Position

OMNIwx is an Android-first weather workstation: one trustworthy place for
daily weather, radar and satellite, aviation, marine, astronomy, space weather,
climatology, and learning. The product differentiates through source-aware,
decision-ready context rather than unsupported precision or decorative data.

The primary lenses are Land, Hourly, Almanac, Maps, Space, Nautical, Aviation,
Extremes, and wxLearn. Native companion surfaces are Android widgets, Android
Auto, and exported MP4 weather loops.

## Product Evolution And Intelligence Initiative

**Program status: Phase 0 assessed, December 23, 2026.** This is the
independently trackable program for evolving OMNIwx into a personalized,
decision-oriented workstation. It does not replace the baseline, commercial,
release, radar, or acceptance gates below. An item is not user-facing merely
because code or a fixture exists: status explicitly distinguishes implemented,
repository-tested, device-validated, deployed, and commercially available.

### Phase 0 Findings

| Proposed phase | Reusable implementation | Current status and principal dependency |
| --- | --- | --- |
| PEI-1 Scientific accuracy | Sky Score, OVATION/space-weather hooks, NWS/AFD contracts, source metadata, activity cards, tide and marine contracts | **P0 defects confirmed.** Aurora presentation renders a Kp-only percentage; activity score normalization is ambiguous; daily activity scoring treats missing essential inputs as favorable; the NWS-period hook can retain data from a prior location. Correctness work precedes intelligence features. |
| PEI-2 Reliability and providers | Map camera contract, Worker cache helpers, Android release runner, widgets/Auto/export | **Mixed.** Background video saving was confirmed by the user December 29. Five national WeatherPower products are deployed; full device/lifecycle acceptance and aggregate traffic/cost evidence remain pending. See the current release candidate in `release-and-quality.md`. |
| PEI-3 OMNI Briefing | Forecaster's Desk, AFD snapshot history, What's Changed, Forecast vs Reality, alert and wxLearn links | **Partially implemented.** NWS discussion evolution exists. A cross-domain, preference-aware briefing needs a privacy model, deterministic snapshot contract, and responsibility boundaries so it does not duplicate wxLab. |
| PEI-4 Best Sky Tonight | Location astronomy forecast, Sky Score, darkness/moon cards, Astro Map, saved place infrastructure | **Partially implemented.** Best-window and single-location scoring exist. Multi-location comparisons, observing-interest profiles, notifications, smoke/seeing provenance, and aurora integrity remain unbuilt or blocked. |
| PEI-5 Marine intelligence | `marine-forecast-v1`, Open-Meteo adapter, cache policy, tide/NOAA buoy UI, fixture timeline, point inspector, weather-window preferences | **Foundation complete, live activation blocked.** Forecast/timeline/point/window code is fixture-only. Commercial provider approval, Worker secret/limiter, live coverage validation, and spatial rendering rights are required. |
| PEI-6 Storm scope and maps | MapLibre camera contract, radar controller, RainViewer fallback, WeatherPower Worker integration | **Six national product families deployed with approval, including seven precipitation-total periods.** User screenshots confirm Explore/Animate imagery and attribution. Subsequent user reports confirm Tops loading and updated export presentation. Full four-product/fallback/gesture acceptance remains pending. The 30-minute MESH hail product is deployed with approval and passed authenticated delivery checks; the user subsequently reported it looks good; active-event validation remains open. Owned ingestion remains paused. |
| PEI-7 wxLab and specialist depth | Atmospheric viewer, forecast revision comparison, aviation/map inspectors, wxLearn taxonomy | **Mixed.** Forecaster's Desk is mature; verified model agreement, historical verification, interactive sounding/hodograph, flight briefing expansion, and deeper almanac/extremes work need separate source and safety decisions. |
| PEI-8 Personalization and navigation | Saved places, map state, mode toggles, activity cards, widget pins, settings context | **Discovery only.** No approved profile schema, migration, entitlement rule, or navigation proposal exists. Do not hide specialist surfaces before a reviewed prototype. |
| PEI-9 Subscription value | Commercial/privacy gates, future entitlement surface, feature-source metadata | **Discovery only.** No billing activation, entitlement enforcement, retention policy, cost model, or Plus packaging is approved. Essential warnings and core official information remain free. |

### Confirmed Correctness Findings

| ID | Priority | Finding | Evidence | Required acceptance evidence |
| --- | --- | --- | --- | --- |
| PEI-1.1 | P0 | Kp is converted directly to a specific aurora viewing percentage. This omits auroral-oval coverage, latitude, darkness, clouds, moonlight, and local horizon. | `app/(tabs)/solar.tsx` `auroraChancePct()` renders 0-98% from Kp alone. | Replace the percent with source-supported activity/visibility factors; add fixtures for high Kp in daylight/cloud, low-latitude darkness, missing OVATION, and stale space-weather inputs. |
| PEI-1.2 | P0 | Preview normalization converts `1` to `100`, making a valid 0-100 score ambiguous with a fractional score. | `app/(tabs)/index.tsx` `normalizePreviewScore()`. | Explicit typed score domain; tests for `0`, `1`, `0.01`, `1.0`, `50`, `100`, missing, and malformed values. |
| PEI-1.3 | P0 | Generic activity scoring treats absent precipitation, wind, gust, and some other essential inputs as zero penalty. | `scoreGenericDay()` falls back to `0` for missing fields. | Complete/limited/unavailable states; no favorable activity recommendation from incomplete safety-relevant inputs. |
| PEI-1.4 | P0 | NWS detailed-period data is not bound to the requested coordinates, so a prior location's data can remain rendered during a location switch or failed next request. | `app/lib/nws/useNwsForecastPeriods.ts` holds `data` across coordinate changes. | Request-key provenance, abort/race tests, same-location cached-fresh behavior, and stale/failed-next-location states. |

### Suspected Issues Requiring Reproduction

| ID | Priority | Scope | Investigation and dependency |
| --- | --- | --- | --- |
| PEI-1.5 | P0 | Official NWS versus model forecast consistency | Audit Land, Hourly, detailed periods, and Forecast vs Reality for period alignment, wind descriptions, timezone conversion, and source labels. Preserve original narratives and display disagreement only for comparable values. |
| PEI-1.6 | P0 | Cross-screen freshness and location integrity | Build a source/location/valid-time matrix for Land, Hourly, Maps, Nautical, Aviation, Astronomy, Space, Almanac, Extremes, and widgets. Treat suspected stale or wrong-place display as a defect only after a reproducible fixture or live capture. |
| PEI-2.1 | P0 | Android lifecycle reliability | Re-run physical acceptance for MapLibre gestures, background/screen-lock MP4 export, widgets, Android Auto, network recovery, and large font sizes. Automated checks cannot replace this evidence. |
| PEI-2.2 | P0 | WeatherPower paid MRMS activation | Four products and 60/120/180-minute histories are deployed and production-probed. Provider catalog scales/units were matched to identical public/API tiles on December 29; 1.1.365 implements legends, pending device acceptance. Aggregate traffic/cost evidence remains open. |
| PEI-2.3 | P1 | Live marine forecast readiness | Verify provider terms, cost ceiling, Worker secret, rate limiter, payload semantics, coastal/inland coverage, and actual grid displacement before replacing any fixture. |

### Delivery Register

| ID | Priority | Scope and dependency | Status | Acceptance and test requirements |
| --- | --- | --- | --- | --- |
| PEI-1.1 | P0 | Aurora scientific integrity; requires current OVATION/astronomy contract audit. | Planned | Unit fixtures and device copy review; no fabricated probability. |
| PEI-1.2 | P0 | Typed activity score domain and normalization. | Planned | Unit table for score domains; no `1 -> 100` ambiguity. |
| PEI-1.3 | P0 | Activity data completeness and specialist handoffs. Depends on PEI-1.2. | Planned | Missing-input tests; aviation/marine copy links to specialist screens; no operational authorization language. |
| PEI-1.4 | P0 | Location-bound data hook contract across core surfaces. | Planned | Abort, race, cache, timezone, and active-location regression tests. |
| PEI-1.5 | P0 | Official/model separation and comparable-period disagreement. Depends on PEI-1.4. | Planned | NWS/model fixtures, source labels, and preserved original NWS text. |
| PEI-1.6 | P0 | Cross-application data-integrity matrix. | Planned | Source/observation/forecast/freshness/unit/timezone audit with targeted fixes. |
| PEI-2.1 | P0 | Device and lifecycle acceptance. | Existing process; evidence pending | `release-and-quality.md` matrix completed on actual hardware. |
| PEI-2.2 | P0 | WeatherPower histories, immutable tiles, attribution, fallback, and spend controls. | Production baseline active; candidate hardening | Paid rights and four products approved/deployed. Background export confirmed. Candidate addresses Inspect/export attribution and history controls. Palette calibration, aggregate telemetry, and new-build device proof remain open. |
| PEI-2.3 | P1 | Live marine seven-day point contract. | Commercially gated | Written provider approval, secret/limiter, cache-cost report, live coastal/inland validation. |
| PEI-3.1 | P1 | Deterministic OMNI Briefing. Depends on PEI-1.4 through PEI-1.6. | Design required | Snapshot-diff fixtures, preference disclosure, deep links, and no duplicated wxLab responsibilities. |
| PEI-4.1 | P1 | Best Sky Tonight. Depends on PEI-1.1 and astronomy source audit. | Design required | Explainable factor ledger, one scoring engine, unavailable states, saved-place privacy/caching proposal. |
| PEI-5.1 | P1 | Marine Outlook activation and charts. Depends on PEI-2.3. | Fixture foundation complete | Live provenance, tide/buoy separation, coastal coverage, stale/missing tests, device evidence. |
| PEI-5.2 | P2 | Spatial marine layers, multi-model comparison, and weather windows. Depends on PEI-5.1 and licensed spatial data. | Fixture-only controls complete | Provider rights, synchronized valid times, no synthetic overlays, map gesture/performance evidence. |
| PEI-6.1 | P1 | WeatherPower radar operational rollout. Depends on PEI-2.2. | Four national products deployed | Complete candidate acceptance and telemetry; separately approve any additional MRMS or single-site products. |
| PEI-6.2 | P2 | Advanced radar products, warnings, movement, inspection, and exports. Depends on PEI-6.1. | Design required | Per-product semantics, incompatibility timestamps, Android performance, and safety/provenance review. |
| PEI-7.1 | P2 | Verified wxLab model agreement, historical evolution, soundings, and aviation refinement. | Design required | Independently sourced data, source-valid-time tests, wxLearn, and specialist safety review. |
| PEI-8.1 | P2 | Personalization and navigation proposal. Depends on a reviewed profile/privacy design. | Discovery | Prototype and migration/accessibility review before changing navigation. |
| PEI-9.1 | P2 | OMNIwx Plus value, entitlement, costs, privacy, retention, and support. | Discovery | Written commercial design, no billing activation, and free-warning boundary preserved. |

### Recommended Sequence And Cost Posture

1. Complete PEI-1.1 through PEI-1.4 as the correctness foundation, then PEI-1.5 and PEI-1.6 as a source-integrity sweep.
2. Run PEI-2.1 in parallel only as physical acceptance evidence; it must not be used to mask a correctness failure.
3. Complete the narrow PEI-2.2 WeatherPower validation before any advanced radar scope. Keep owned ingestion paused.
4. Decide live marine provider and budget through PEI-2.3 before enabling PEI-5.1. Do not treat fixture work as customer functionality.
5. Design PEI-3.1 and PEI-4.1 from verified snapshots and existing deterministic data, then revisit navigation and subscriptions only after demonstrated recurring value.

| Workstream | Engineering complexity | Recurring-cost posture |
| --- | --- | --- |
| P0 integrity and hook fixes | Medium; broad regression surface, low infrastructure change | Low; primarily engineering/test cost. |
| Device/lifecycle acceptance | Medium; manual hardware matrix | Low direct cost; requires tester time and devices. |
| WeatherPower national radar | Medium; proxy/cache/attribution/observability | Variable image-request and edge-cache cost; retain fallback and a kill switch. |
| Live marine point forecasts | Medium | Provider subscription plus bounded Worker/cache traffic; spatial maps are a separate commercial cost. |
| OMNI Briefing / Best Sky | Medium | Low if deterministic and cache-backed; notifications add platform/service cost. |
| Personalization / Plus | High | Entitlement, support, privacy, monitoring, and provider-cost exposure require a business case. |

**Phase 1 implementation proposal.** Limit the next approval to `PEI-1.1` through
`PEI-1.4`: remove unsupported aurora percentages in favor of factor-based
availability, make activity-score domains explicit and fail closed on missing
essential inputs, route flying/boating summaries to their specialist context,
and bind NWS-period responses to a coordinate request key. This scope changes
no provider activation, map camera behavior, navigation, commercial entitlement,
or release process. Every changed user-facing rule requires fixtures and
regression coverage; the Explore OMNIwx handbook and feature guide update only
after implementation is approved.

## Phase 1 Baseline Reconciliation - December 2026

This is the current product baseline at `baff033` (release 1.1.327). It
reconciles the feature guide, architecture, radar operations, quality/release,
and commercial/privacy documents with the shipped application, native Android
surfaces, worker contracts, and repository regression checks. The former
standalone audit categories are intentionally maintained through those living
documents, not separate competing plans.

"Tested" below means a repository contract or unit test exists. It does not
mean device-validated: launcher widgets, Android Auto, map gestures, large
font scaling, and visual radar fidelity still require the device evidence in
`release-and-quality.md`.

| Domain | Current state | Reconciled live baseline | Remaining readiness work |
| --- | --- | --- | --- |
| Land and Hourly | 1. Implemented and tested; 2. acceptance pending | Current conditions, a tappable 15-day outlook, 24-72 hour forecast, wxLab detail, saved places, units, and source/freshness states are implemented. Near-term daily expansions use matching official NWS detailed-forecast periods where coverage is available; extended or non-NWS days remain visibly model-derived. Derived sky-data contracts are covered. | Verify live-source consistency, official-period matching, empty/stale states, overnight glyphs, large font scale, and current-vs-forecast wording on representative Android devices. |
| Almanac | 2. Implemented but acceptance pending | Day selection, climate normals, nearby records, archive-grid context, forecast comparison, and explicit unavailable copy are implemented. | Validate record-token expiry/renewal behavior, source labeling, chart readability, and the widget's today indicator on devices. |
| Maps and Storm Scope | 1. Implemented and tested; 2. acceptance pending; 5. operational specialist radar blocked | Explore, Animate, and Inspect views; layers; station/product selection; frame timelines; cached fallbacks; and non-forcing camera contracts exist. Map-camera contract tests protect against forced zoom/centering. | Prove pinch/zoom, selection, playback, and provenance on hardware. Production owned MRMS/Level III ingestion remains gated by source rights, artifacts, retention, telemetry, costs, and health checks. |
| Marine | 3. Partially implemented | Marine observations, tides, bulletins, nautical context, and the native tide widget are present. | Replace the placeholder marine forecast hook with a licensed, normalized wind/wave/current data contract before claiming a PredictWind-style marine weather window or routing decision support. |
| Aviation | 2. Implemented but acceptance pending | Airport and route briefing surfaces, decoded/raw METAR and TAF, advisory overlays, aviation map filters, saved airport/route widget state, and explicit supplemental-use copy are implemented. | Device-validate slow/failed airport loads, long reports, route persistence, and widget recovery. Official operational briefing, NOTAM/TFR, and flight-planning integrations are not implemented and need separate provider, safety, and commercial review. |
| Astronomy | 2. Implemented but acceptance pending | Astronomy timeline, darkness and moon context, location-aware calculations, Astro Map, and forecast-backed observation guidance are implemented. | Validate point/time selection away from the saved location, missing/stale data, and map readability. Multi-location comparison and smoke/seeing data are not implemented. |
| Solar and Space Weather | 1. Implemented and tested; 2. acceptance pending | Solar/space summaries, event context, Mars content, freshness states, and derived Sky Score safeguards are implemented. Sky-score contracts reject missing cloud profiles and block unsuitable precipitation/overcast conditions. | Device-validate provider failures, freshness labeling, widget recovery, and scientific copy; do not market a derived observing score as direct astronomical seeing. |
| Extremes | 2. Implemented but acceptance pending | Land, marine, and space rankings with location/station context and map destinations are implemented. | Confirm every destination preserves the user's camera state, exposes the selected item without synthetic detail, and remains readable with sparse or stale networks. |
| wxLearn | 1. Implemented and tested | wxLearn remains integrated; the searchable, expandable 13-chapter "Explore OMNIwx" handbook has stable IDs, related-topic links, screen links where supported, and no tutorial screenshots. | Device-validate search, deep links, first-open prompt, small screens, and large font scaling. Maintain its content whenever a user-facing feature changes. |
| Android widgets and Android Auto | 1. Implemented and tested; 2. acceptance pending | Native current, radar, almanac/climate, sky, space, tide, airport, and route widgets share bounded cache/lifecycle infrastructure; independent aviation pins persist. Android Auto weather/radar surfaces and unavailable states are implemented. | Validate add/resize/reboot/network-recovery behavior for every widget and Auto. Remove any presentation that could make decorative radar rings appear to be observed precipitation before treating Auto radar as release-ready. |

### What Is Actually Missing

The following are genuine product gaps for the target of approximately 60-80%
of common weather workflows represented by RadarScope, PredictWind, ForeFlight
weather tools, and Astrospheric. The target is a workflow comparison, not a
claim of operational equivalence with those products.

- **Marine decision support:** a real forecast provider and normalized
  time-series contract for wind, waves, swell, currents, source, and freshness.
  The current marine forecast hook is explicitly a placeholder.
- **Operational radar depth:** owned MRMS/Level III production ingestion and
  its operating controls. Existing consumer radar/map workflows are a
  foundation, but specialist workflow parity cannot be claimed while the
  pipeline is gated.
- **Aviation operational scope:** official briefing, NOTAM/TFR, and regulated
  flight-planning integrations are not available. Current airport, route, and
  advisory views remain supplemental weather awareness.
- **Astronomy planning depth:** bounded saved-place comparison and a clearly
  sourced smoke/seeing input are not available. Existing Sky Score remains a
  single-location, derived planning aid.

The following are defects or acceptance gaps, not new product initiatives:

- Real-device radar resilience, cached fallback, map gesture/camera behavior,
  widget add/resize/reboot recovery, and Android Auto behavior.
- Airport-load latency/failure handling, stale/unavailable transparency, and
  preservation of saved airport and route pins.
- No synthetic visual element may look like observed radar. A visible Auto
  radar-ring overlay is therefore a correctness issue, not a feature.

The following are visual or usability improvements, not feature-gap claims:

- Small-screen and large-font clipping, widget-picker preview fidelity,
  overnight weather glyph accuracy, chart labels, and concise report summaries.

The following are commercial launch requirements, not implementation work to
silently activate:

- Data rights and attribution, recurring cost budgets, health/usage telemetry,
  credential rotation, privacy/support materials, and an explicit approval
  before publishers, subscriptions, infrastructure limits, or production
  migrations change.

### Prioritized, Dependency-Aware Execution Checklist

Each work package is intentionally small enough to test and approve on its own.
Later packages do not authorize work in earlier packages or any production
activation.

| Order | Work package | Dependencies | Completion evidence |
| --- | --- | --- | --- |
| P0-A | Device acceptance baseline for Maps, Land/Hourly, Almanac, Widgets, and Auto | Current signed candidate; representative Samsung/Android Auto hardware; controlled online/offline states | Screenshots and a pass/fail matrix for zoom/pinch, camera preservation, radar freshness, text scaling, add/resize/reboot, and Auto unavailable behavior. |
| P0-B | Correct confirmed fidelity and recovery defects | P0-A reproduction evidence; existing shared status/cache components | Regression tests for each defect plus device proof that no radar decoration appears observational, no destination forces a camera, and recovery keeps the last valid data honest. Nautical P0 now withholds unverifiable or expired official bulletins and separates marine-model valid time from buoy observation time; device acceptance remains pending. |
| P0-C | Specialty acceptance sweep | P0-A test harness and populated/loading/stale/unavailable fixtures | Aviation long-report and airport-latency evidence; marine source/age states; Astro Map point/time choices; solar/space provider failure and widget recovery. |
| P1-D | Marine forecast data-contract discovery | Provider rights, cost ceiling, sample payloads, scientific-field definitions | Complete: normalized seven-day `marine-forecast-v1` contract and fixture distinguish total/wind/swell components, current direction convention, grid point, valid time, freshness, and unavailable coverage. Open-Meteo remains a prospective commercial provider; no endpoint is active. |
| P2-A | Seven-day Marine Forecast Foundation | P1-D contract; commercial-provider decision before activation | Complete in code and fixtures: provider-independent Open-Meteo adapter, grid-displacement/missing-field quality context, 60-minute fresh and 12-hour stale cache policy, and weighted-call estimator. The existing one-hour Worker payload now leaves primary swell unavailable unless a true swell component is present. No commercial endpoint, secret, deployment, or new UI is active. |
| P2-B | Marine Outlook presentation preview | P2-A contract and existing glass primitives | Design-review preview complete: a fixture-only Simple Nautical card reuses `Card` glass hierarchy for lead trend, seven-day total-wave chart, and separate primary-swell/wind-wave panels. It names the test grid and does not use active-location, buoy, or provider data. Live UI activation remains pending commercial licensing, provider configuration, and device acceptance. |
| P2-D | Marine Outlook activation | Commercial provider selection, accepted terms, configured non-client secret, cache-cost review | Blocked: the presentation contract exists, but no licensed seven-day forecast provider has been selected or activated. Do not show model-derived waves, currents, or sea-state trends until this gate is complete. |
| P2-E | Nautical map forecast timeline | Verified spatial raster/vector provider with valid-time metadata, licensing, and coverage review | Phase 2B complete: the development-only fixture uses a compact, expandable dock with actual source timestamps, bounded playback, and no camera writes. Release builds hide fixture timeline, point-inspection, comparison, and weather-window controls so point data cannot appear as live spatial guidance. Wind, total-wave, primary-swell, and current layers remain intentionally unavailable because the current contract is a point forecast, not a spatial field. See `docs/marine-spatial-forecast-assessment.md` for provider, licensing, cache, and cost blockers. |
| P2-F | Marine point forecast and comparison | Activated provider plus independently sourced second model and compatible buoy feeds | Fixture-only point inspection is implemented: bare Marine-map taps preserve selected coordinates, returned grid point, distance, valid time, and separate wind/wave/swell/current charts. Strict utilities reject out-of-coverage or stale forecasts and require compatible variables plus a 30-minute time match for buoy comparison. The second-model selector remains unavailable until genuinely independent provider data is licensed and aligned. |
| P2-G | Marine Weather Window explorer | Activated licensed marine forecast data and device acceptance | Fixture-only preference screening is implemented for wind, gusts, wave height, period, direction relationship, and currents when available. It persists personal comparison preferences, marks missing core values incomplete, and selects the matching existing map timeline frame without camera writes. It does not provide routing, vessel calculations, or safety authorization. |
| P3-D | NOAA tide curve | Selected NOAA-compatible tide station and interval prediction availability | Implemented and repository-tested: a 48-hour curve uses actual 15-minute NOAA interval predictions referenced to MLLW, labels only events in its time domain, and retains high/low events if interval data is unavailable. Android visual/network acceptance remains pending. |
| P1-E | Aviation reliability and scope decision | P0-C findings; saved-pin persistence contract; provider/safety review for any new data class | Existing airport/route workflow device proof, followed by a separate approved decision on whether official briefing or NOTAM/TFR integrations are in scope. |
| P1-F | Astronomy planning discovery | P0-C findings; bounded multi-location cache policy; any smoke-provider licensing | Single-location explanation remains correct; approved design for saved-place comparison, with smoke/seeing explicitly unavailable until sourced. |
| P1-G | WeatherPower radar-provider validation | Paid rights and four-product production approval complete | Four national products, timeline metadata, representative PNGs, and cache-hit responses verified. Candidate and remaining calibration/device/telemetry gates are recorded in radar operations. |
| P2-G | Advanced Storm Scope operational decision | P0-A/B evidence plus `radar-operations.md` gates | A go/no-go record for owned MRMS/Level III ingestion covering rights, artifacts, retention, cleanup, storage/cost ceilings, telemetry, health, and device animation evidence. |
| P2-H | Commercial launch gate | All applicable feature packages; `commercial-and-privacy.md` preflight | Attribution, privacy/support, cost, security, and release evidence complete. Publisher, subscription, infrastructure, and migration actions remain explicit approval-only operations. |

### Outdated Planning Assumptions Reconciled

- The earlier roadmap wording treated map camera preservation, widgets, Auto,
  wxLearn, and the principal specialty screens as future outcomes. Their
  implementation now exists; their correct status is **implemented with device
  acceptance pending**, not unbuilt.
- The Phase 5 and Phase 6 validation lists remain current, but now serve as
  P0-A and P0-C acceptance criteria rather than general future aspirations.
- Platform wording that implies every 2x2 widget must exist is superseded by
  the current product decision to keep only useful launcher surfaces. Widget
  usefulness, data fidelity, and resize resilience take precedence over catalog
  count.
- Phase 7 remains discovery work. It must not be presented as shipped product
  capability until its data contracts and operating gates are complete.
- WeatherPower is active for the four approved national MRMS products. Its paid commercial display, caching, and attributed-export rights are recorded in radar operations. Additional products and owned ingestion remain separate decisions; exact palette calibration, aggregate operational telemetry, and candidate device acceptance remain open.

### WxLab Weather Intelligence Center

**Phase 1 complete: Forecaster's Desk.** The Land wxLab briefing is the
advanced local-NWS workspace, not a simplified forecast card. It keeps the
complete Area Forecast Discussion minimized by default and retains the complete
Hazardous Weather Outlook, WFO, issuance metadata, terminology links, hazard
context, and source attribution. The synoptic overview is explicitly labeled
as a conceptual visualization derived only from AFD/HWO language; it never
claims to be a live surface analysis or upper-air chart. Weather developments
are organized from distinct NWS discussion sections (for example Synopsis,
Short Term, Long Term, Aviation, and Marine) rather than a generic sentence
timeline. Missing sections or pattern signals remain unavailable rather than
being inferred. Timeline labels use only meaningful forecast periods rather
than sentence fragments; the full unmodified AFD remains one tap away.

**Phase 5 implemented; device acceptance pending: Forecaster's Desk
Intelligence.** The client retains the two most recent dated AFD/HWO source
snapshots per WFO and compares only structured, source-bound developments.
The compact **What's Changed?** section is shown only when a reliable prior
discussion exists and reports meaningful timing, emphasis, or uncertainty
changes without treating wording edits as forecast revisions. NWS confidence
qualifiers remain qualitative. Expanded atmospheric mechanisms can link to an
available official product only when its verified keywords match the cited
mechanism; product source, valid time, original legend, and units remain
preserved in the analysis viewer.

### Phase 6: Nautical and Forecaster's Desk Acceptance

**Status: ready to run; no feature work authorized.** This is a focused,
moderated usability and data-integrity exercise for the completed Nautical and
Forecaster's Desk work. Developer, automated, fixture, and device checks
remain valuable regression evidence, but they are not evidence that users
understand the product. Findings from this exercise are the gate for further
redesign work in these areas.

#### Participants and Setup

Recruit 6-9 people: 2-3 coastal boaters, 2-3 weather enthusiasts, and 2-3
advanced users who regularly read maps, charts, or official weather products.
Include at least two Android users and record the device model, Android
version, app build/version code, font scale, network type, selected location,
and whether the session used live data or a controlled fixture. Do not coach
participants beyond reading each task verbatim. Encourage think-aloud feedback
and record the first path they attempt before offering help.

Before every session, record the selected land location, selected marine area,
buoy, tide station, forecast-provider mode, forecast valid time, observation
time/age, and NWS product issuance time. For fixture-only Marine timeline,
point-inspector, model comparison, and weather-window states, label the
session as a controlled prototype test and do not treat it as evidence of live
provider coverage or forecast accuracy.

#### Scenario Script

| Area | Task | Success evidence | Integrity check |
| --- | --- | --- | --- |
| Nautical | Find a marine area and identify the selected area, buoy, and tide station. | Participant names each source role without equating a remote buoy with the selected location. | Record buoy distance, observation age, and tide-prediction datum/source. |
| Nautical | Explain total wave height, period, direction, and wind from the current view. | Participant identifies the primary condition and distinguishes swell from wind waves when shown. | Confirm unavailable components are not described as zero or observed. |
| Nautical map | Scrub, step, and play forecast frames while retaining map context. | Participant changes time and returns to the intended frame without losing camera or selected location. | Verify the displayed valid time, legend, point values, and layer remain synchronized. |
| Nautical map | Inspect an offshore point. | Participant finds coordinates, provider, actual grid point, grid distance, valid time, and unavailable state where applicable. | Confirm no forecast grid point is described as an exact observation. |
| Nautical map | Compare models and nearby buoy observations when supported. | Participant explains which data are comparable and why a disabled comparison is unavailable. | Confirm model comparison is offered only for independent aligned outputs and buoy matching retains time/distance context. |
| Nautical | Find less demanding periods using personal preferences. | Participant adjusts preferences, identifies a lower-demand interval, and opens that interval on the map. | Confirm language remains preference screening, not a safety or departure recommendation; missing data cannot look favorable. |
| Nautical | Find source, age, and limitations. | Participant can locate provider/source, valid or observed time, freshness, and a relevant limitation. | Record any ambiguity between forecast, buoy observation, tide prediction, or fixture data. |
| Forecaster's Desk | Identify the main weather story and the next material changes. | Participant summarizes the Big Picture and two distinct timeline developments with timing. | Check that the selected AFD is current and no expired development is displayed as upcoming. |
| Forecaster's Desk | Explain why the pattern is changing and inspect evidence. | Participant opens a mechanism, recognizes it as forecaster context, and opens an official product or wxLearn explanation. | Confirm source, valid time, coverage, legend, and observation-versus-forecast status are legible. |
| Forecaster's Desk | Recognize uncertainty and changes between discussions. | Participant distinguishes a qualified forecast from a confirmed statement and correctly interprets What's Changed. | Confirm a revision is shown only when two dated products are available; wording-only differences are not framed as forecast changes. |
| Forecaster's Desk | Access the full NWS discussion and forecast verification. | Participant opens the original AFD/HWO, finds a section, and explains a valid comparison or why it is unavailable. | Confirm source text is unmodified and verification retains station, time, distance, forecast-period alignment, and freshness. |

#### Evidence Record

Create one record for every attempted task:

| Field | Required record |
| --- | --- |
| Session | Participant category, anonymized identifier, date, facilitator, device model, Android version, app version/build code, font scale, and network state. |
| Context | Land location, marine area, buoy, tide station, WFO, provider/fixture mode, forecast valid time, observation time/age, and source issuance/fetch time. |
| Outcome | Success, partial success, failure, completion time, first interaction path, prompts required, and whether the participant self-corrected. |
| Friction | Confusing control, misread label/value, user error, missing information, accessibility/readability issue, and direct participant wording. |
| Integrity | Stale/unavailable state, source mismatch, time-zone issue, forecast-versus-observation ambiguity, grid displacement, map-camera change, or unsupported safety interpretation. |
| Evidence | Redacted screen recording or screenshot, reproduction steps, network state, and relevant source identifiers/timestamps. |

Use median completion time by participant group as a signal, not as a standalone
pass/fail metric. A task is ready to advance only when participants can
complete it without misleading interpretation and the displayed data retain
their correct source, valid time, freshness, and limitations.

#### Triage After Sessions

| Priority | Classification | Required response |
| --- | --- | --- |
| P0 | Incorrect, stale, mismatched, unsafe, or materially misleading weather/marine information; loss of map camera; broken core interaction; source or time provenance failure. | Reproduce, protect with a regression test where practical, correct before release/promotion, and repeat the affected participant scenario. |
| P1 | A supported task is difficult to discover, routinely misunderstood, unreadable at normal/increased font size, or requires facilitator help. | Prioritize a focused usability correction after evidence review; retest with at least two relevant participants. |
| P2 | Enhancement request that does not impair correctness or supported-task comprehension. | Add to this roadmap only after confirming it does not mask a P0/P1 issue. |
| Deferred specialist capability | Requires live licensed spatial marine data, independent model outputs, routing/vessel modeling, new official products, or an unapproved provider/cost decision. | Keep explicitly unavailable; do not simulate it for acceptance or describe it as shipped. |

The final Phase 6 evidence packet must include the completed task records,
aggregated completion/time results, prioritized findings, screenshots or
recordings where consent permits, source-freshness notes, and an explicit list
of scenarios not testable because their provider gate remains closed. No new
Nautical or Forecaster's Desk redesign begins until those findings are reviewed.

**Atmospheric Analysis package implemented; device acceptance pending.** The
Desk now adds a separate graphical workstation without changing the shared
glass system or NWS narrative contract. It renders the official WPC Surface
Analysis as the primary visual and the current SPC RAP Mesoanalysis products
for precipitable water, surface-based CAPE, pressure tendency, and 700–500 hPa
lapse rates in a compact grid. The Worker permits only this source allowlist,
proxies image responses, checks provider timestamps, caches metadata and
imagery with stale-while-revalidate behavior, and labels unavailable products
or non-CONUS SPC coverage explicitly. Product viewers preserve source legends
and units and use isolated pinch/pan gestures. The raw AFD now has section
navigation that filters only the view of the original source text; it does not
rewrite the product.

**Still deferred.** GRIB decoding, live 500 hPa rendering, upper-air soundings
and Skew-T diagrams, temperature-anomaly derivation, historical pressure
tendencies, and model-intelligence verification remain out of scope pending
their separately approved source, storage, operating-cost, and validation
work packages.

**Phase 2 implemented; device acceptance pending: Forecast Verification.** The wxLab comparison now aligns
the NWS grid period and selected-model hourly value to the nearby station's
observation time before it renders temperature, dew point, or wind differences.
It displays station distance, observation age, selected model-hour timing, and
an explicit paused state for stale, missing, or incompatible data. The live
comparison is not labeled as model confidence or historical accuracy.

**Next gated work: Model Intelligence.** Historical model skill, MAE, RMSE,
bias, lead-time performance, and any "best model" claim remain blocked until an
approved forecast-snapshot data contract, retention policy, storage/cost
assessment, and deployment decision exist. A single aligned live observation
must not be treated as historical model superiority.

**Phase 4 implemented; Android acceptance pending: Regional Storm Intelligence.** wxLab now presents official
NWS Local Storm Reports by event type on a compact, marker-selectable regional
map, with an expanded source-record detail view. It offers the supported 24-
and 72-hour WFO query windows and keeps 7-day and 30-day history unavailable
until the upstream coverage and retention policy are expanded. The embedded map
does not accept pan, pinch, rotation, or camera commands, preventing conflicts
with Land-page scrolling and the main Maps camera ownership model.

## Active Priorities

| Priority | Outcome | Completion evidence |
| --- | --- | --- |
| P0 | Maps and GeoColor are reliable on real Android devices. | Smooth playback, correctly aligned borders, accurate timestamps, and no fabricated frames. |
| P0 | Cross-screen readability is dependable. | Real-device review at Samsung font scaling, no clipped sheets, overlays, or inaccessible controls. |
| P1 | Design-system consistency. | Shared typography, spacing, cards, states, and source/freshness treatment across the primary lenses. |
| P1 | Land and Hourly improve daily decision support. | Clear current conditions, timing, alerts, charts, units, and honest empty states. |
| P1 | Specialty views remain useful and sourced. | Aviation, marine, astronomy, space weather, and extremes identify source and freshness. |
| P1 | Widgets and Android Auto provide glanceable companion value. | Cached, independently configured widgets and an Auto-safe radar snapshot with an explicit unavailable state. |

## Phase 5: Maps And Storm Scope

The map uses three presentation states without changing its camera, selected
layer, station, product, or animation frame:

- **Explore** keeps map chrome to the minimum so the geographic surface is
  primary.
- **Animate** exposes the range selector, timeline, playback, speed, history,
  and export controls.
- **Inspect** exposes the source-aware radar inspector, including the selected
  national or local product, observation freshness, legend, and nearby radar
  sites. Provider names remain implementation detail unless their provenance is
  materially relevant to the selected product.

Validation requires a real Android interaction pass: enter each mode while
panned away from the initial location, select a local station and product, move
the playback head, then switch modes and confirm the camera, selection, active
layers, and frame are unchanged. Capture Android screenshots for Explore,
Animate, and Inspect before treating the redesign as visually complete.

## Phase 6: Specialty Product Refinement

The specialty lenses lead with their scientific purpose while making the limits
of each source explicit:

- **Nautical** distinguishes the selected marine area, tide station, and
  sea-state buoy. It labels model fallback, observation age, and the heuristic
  nature of its risk summary; official bulletins remain separate.
- **Aviation** retains the raw METAR and TAF, offers a decoded/raw report view,
  and labels report and forecast times as UTC. Its situational-awareness
  disclaimer remains visible; it is not an operational briefing substitute.
- **Astronomy and Space Weather** distinguish canonical observations from
  derived Sky Score context. Wind, clouds, visibility, and aerosols are
  observing-condition proxies, not a direct seeing forecast.
- **Almanac** identifies station climatology and station records separately
  from gridded forecast and archive estimates.
- **Extremes** names stations and locations where supplied, uses observation
  timestamps, and identifies rankings as the available reporting network rather
  than an absolute global record.

Validation requires populated, loading, stale, unavailable, and model-fallback
states on Android. Aviation and marine review must include long raw reports and
large font scaling; astronomy review must include a map point away from the
saved location and several forecast-time selections.

## Platform Work

### Widgets

Each widget size has its own composition: 2x2 is a single decisive metric,
4x2 adds supporting observations or a compact visualization, and 4x4 adds rich
detail. Widgets use cached data and rendered bitmaps when needed; they must not
turn launcher refreshes into repeated upstream requests. Multiple instances keep
their own location, product, units, and theme choices.

### Android Auto

Auto remains supplemental. The radar surface must present an actual cached
snapshot, its product and timestamp, and an explicit unavailable state when no
snapshot exists. It must never imply a synthetic radar drawing is observed data.

### iOS

iOS work is future-facing. Share contracts, tokens, visual rules, and data
semantics now, but do not promise Android-native widgets or Auto features on a
different platform until an implementation and validation plan exists.

## Phase 7: Differentiating Premium Experiences (P2)

Phase 7 is a discovery and validation phase, not authorization to build or
enable every premium path. A concept can progress only when its data contract,
cost guardrails, source rights, and real-device acceptance criteria are met.
Premium framing must add decision value; it must not hide source limitations or
turn supplemental weather information into a safety claim.

### Best Sky Tonight

**Value proposition.** Help an observer choose the most favorable *supported*
saved or nearby site and time window tonight, with the reason for that choice
visible. The recommendation is a planning aid, not a prediction of telescope
performance or a direct seeing forecast.

**Feature specification.**

- Compare the active location, saved observing locations, and a deliberately
  limited nearby-site set on the same local-time timeline.
- Show the canonical Sky Score at each selected hour, low/mid/high/total cloud,
  darkness, moon phase and altitude/illumination where available, visibility,
  wind, and data freshness.
- Name the best supported window and explain the tradeoff: for example,
  "lowest high-cloud risk after astronomical dusk" rather than a vague score.
- Clearly label data quality as complete, partial, or insufficient; keep the
  existing surface-stability proxy separate from actual astronomical seeing.
- Treat smoke or aerosol context as unavailable until a licensed, validated
  source and model semantics are added. Do not infer it from an unrelated AQI
  value.

**Technical dependencies.** Existing `locationAstro` forecasts, `skyScore`
data-quality rules, `skyScoreCache`, saved-place persistence, and the current
astronomy timeline cover the first release. Nearby-site comparison needs bounded
geospatial selection and a multi-location forecast cache with per-site TTLs.
Smoke needs a separate documented provider, licensing review, normalization,
freshness policy, and unavailable state.

**Estimated effort.** Small discovery slice: 1-2 engineering weeks for a
single-location decision card and explanation. Full saved-place comparison: 3-5
weeks including cache policy, accessibility, Android device review, and
empty/stale-state testing. Smoke is a separate integration, not part of either
estimate.

**Recurring operating-cost implications.** Keep normal app use near the
current astronomy forecast cost by batching only explicitly chosen sites,
caching by location/hour, and avoiding map-wide fan-out. Nearby-site queries
need strict count, radius, TTL, cancellation, and rate limits. A smoke source
could add licensing, worker, egress, and cache-storage cost; no paid entitlement
should promise it until those costs are measured.

**Acceptance criteria.**

- The displayed best window is reproducible from the shown canonical hourly
  values and timestamps.
- A missing cloud profile, stale forecast, failed refresh, or unavailable moon
  value produces an explicit limitation, never an invented recommendation.
- Saved-place comparisons remain responsive and do not issue repeated requests
  during scrolling, backgrounding, or widget refresh.
- Android screenshots cover populated, partial, stale, unavailable, and large
  font-scale states; users can explain why one option is preferred.

### Advanced Storm Scope

**Value proposition.** Give serious weather users a coherent national-to-local
radar workflow: orient to broad precipitation, choose a nearby radar site when
appropriate, inspect a supported product, animate real frames, and understand
freshness and limitations without exposing provider mechanics as the primary
experience.

**Feature specification.**

- Preserve the existing Explore, Animate, and Inspect states, map camera,
  selected station, product, active layers, and playback head across changes.
- Lead with consumer concepts: National radar, Local radar, selected station,
  Reflectivity, and observation time. Surface Velocity only for a verified,
  renderable product with a correct legend and explanation.
- Provide frame-count, observation-time, stale/unavailable, and fallback
  messaging at the point of use. Do not present a provider fallback as owned
  MRMS or Level III.
- Keep warnings and relevant local context adjacent to the map while avoiding
  claims of storm diagnosis, official warning replacement, or unsupported
  specialist products.

**Technical dependencies.** The current map state, station resolver,
`useRadarController`, IEM path, timestamped animation cache, and map inspector
are a foundation. A production specialist path additionally requires the
operational gates in `radar-operations.md`: validated MRMS/Level III artifacts,
source rights, bounded ingestion, cleanup, telemetry, storage ceilings,
health checks, and real-device animation evidence. MRMS national ingestion and
owned Level III ingestion remain paused today; a preview toggle is not proof of
production readiness.

**Estimated effort.** App-only inspector and interaction hardening: 3-5
engineering weeks after regression screenshots establish a baseline. A
production-owned radar path is 6-10 additional weeks spanning worker,
operations, observability, and controlled cohort validation. The latter cannot
be scheduled responsibly until the paused-operation gates are approved.

**Recurring operating-cost implications.** This is the highest-risk concept:
upstream acquisition, worker CPU, object storage, tile egress, cache misses,
retry storms, and alerting all grow with products, frames, zooms, and users.
Require a per-product retention policy, concurrency cap, cache-hit objective,
budget alarm, and immediate kill switch before public use. Existing provider
fallbacks remain subject to their own terms and coverage limits.

**Acceptance criteria.**

- Every visible frame has a chronological source timestamp, product, source
  identity, and usable legend; unavailable imagery is plainly unavailable.
- National/local switching, site selection, product selection, and mode
  changes preserve camera and playback state on Android.
- Animation succeeds with bounded retry and cached frames under normal network
  interruption, or reports a specific actionable failure without fabricated
  imagery.
- Before any owned path is promoted, manual runs, artifact inspection,
  health/age telemetry, cost snapshots, retention cleanup, and device captures
  satisfy every gate in `radar-operations.md`.

### Marine Weather Window

**Value proposition.** Provide a plain-language 24-48 hour decision view for a
selected marine area: how wind, waves, period, and swell direction are expected
to change, how that compares with the latest buoy observation, and whether an
authoritative warning applies. It is not certified passage routing or a
replacement for professional marine forecasts.

**Feature specification.**

- Keep the land location, selected marine area, selected tide station, and
  selected buoy distinct and visible.
- Present a compact time series for sustained wind/gust, significant wave
  height, wave period, wave direction, and swell direction only when the
  source actually supplies each field.
- Pair forecast values with latest observed buoy data, observation age, model
  source/valid time, and official warning or bulletin context.
- Highlight trend changes such as rising winds or shortening period using
  descriptive language and units, not a navigation-go/no-go score.
- Provide loading, no-nearby-buoy, out-of-coverage, stale-model, and missing
  component states without filling gaps with synthetic values.

**Technical dependencies.** Existing zone/buoy/tide selection, NOAA buoy
hooks, official marine forecast hook, and marine-area UI provide the context.
The current generic `useMarineConditions` model contract is intentionally a
placeholder, so a production window first needs a validated, timestamped
seven-day hourly marine time-series API with field-level provenance. Forecast
zones, global coverage, model licensing, unit normalization, and warning
attribution must be settled before broader rollout.

**P1-D provider and contract decision record (implementation pending).**

- `marine-forecast-v1` is the normalized contract. Each hourly row preserves
  total wave, wind wave, primary swell, optional secondary swell, wind/gust,
  optional current, and sea-surface temperature independently. Wave directions
  are *from* true north; current direction is *toward* true north. No component
  may be inferred from another component.
- Open-Meteo Marine is the leading candidate for a global model forecast. Its
  documented API provides the required hourly wave components, SST, currents,
  and a seven-day default forecast. Its grid varies by selected model; currents
  and modeled tides are roughly 0.08 degrees and explicitly unsuitable for
  coastal navigation. Secondary swell is model-dependent. See
  [Marine API documentation](https://open-meteo.com/en/docs/marine-weather-api).
- The current free Open-Meteo endpoint is **not eligible** for OMNIwx
  commercial distribution. Commercial use requires a paid subscription and the
  `customer-api.open-meteo.com` endpoint with a Worker-held key. The published
  Standard plan allowance is 1M calls/month; actual subscription cost and an
  acceptable spend ceiling must be approved before activation. See
  [terms](https://open-meteo.com/en/terms) and
  [pricing](https://open-meteo.com/en/pricing).
- NOAA CO-OPS remains the first-party US station source for interval tide
  predictions and station-specific current predictions. It is not a global
  wave/current model and availability is station/product/bin dependent. Query
  only selected stations and respect its throttling guidance. See the
  [CO-OPS Data Retrieval API](https://api.tidesandcurrents.noaa.gov/api/prod/).
- NOAA/NDBC remains the preferred observation source where a reporting buoy is
  available. It supplements a model forecast; it does not replace it outside
  the station's observation set.

**Proposed cache and freshness policy.** Request a 168-hour payload only for a
selected marine area or explicitly selected buoy context. Cache by provider,
selected model, requested coordinate, returned grid coordinate, local timezone,
and forecast-cycle validity. A fresh payload may be served for 60 minutes; a
previous payload may be presented for up to 12 hours only with its stale state
and original valid time visible. Do not schedule speculative background fetches
or retry storms. If the provider reports no usable marine grid, return
`out_of_coverage`; do not silently substitute an inland or distant-ocean grid.
Provider request count, cache hit rate, upstream error rate, response age, and
selected grid displacement are required telemetry before public activation.

**Phase 2A foundation status.** `openMeteoMarineAdapter.ts` maps only explicit
provider fields into `marine-forecast-v1`: `wave_*` remains total significant
wave height, `wind_wave_*` is wind sea, and `swell_wave_*` is primary swell.
The adapter preserves a missing secondary swell or current as unavailable,
records returned grid displacement, and treats an empty hourly series as
`out_of_coverage`. Its pure fixture boundary deliberately performs no fetches.
The cache helper generates a 0.01-degree coordinate identity without replacing
the original requested point in provenance, serves data fresh for 60 minutes,
and permits a visibly stale response for at most 12 hours.

**Worker activation preparation.** The dormant `/api/marine/forecast` route
uses the same 60-minute fresh and 12-hour stale-while-revalidate policy and
keys cache entries by provider plus a 0.01-degree requested coordinate. It
will not make an upstream call until all three activation controls exist: the
approved `MARINE_FORECAST_PROVIDER=open-meteo` setting, the Worker-only
`OPEN_METEO_MARINE_API_KEY` secret, and a fail-closed
`MARINE_FORECAST_LIMITER` binding. Its seven-day request asks for explicit
total-wave, wind-wave, swell, secondary-swell, wind, current, and SST fields;
the existing app adapter remains the single place that normalizes that payload
into `marine-forecast-v1`. The live Nautical screen still does not import this
client or show model forecast data.

**Planning call estimates.** The estimates below assume eight Marine Outlook
opens per monthly active user, on-demand requests only, one 168-hour request
per cache miss, and cache-hit rates of 70%, 85%, and 92% as locality increases.
They are planning ranges, not provider billing commitments: Open-Meteo’s
weighted accounting depends on the final variable set and plan.

| MAU | Forecast views/month | Cached upstream requests | Weighted-call range at 1x–2x | No-cache range at 1x–2x |
| --- | ---: | ---: | ---: | ---: |
| 100 | 800 | 240 | 240–480 | 800–1,600 |
| 1,000 | 8,000 | 1,200 | 1,200–2,400 | 8,000–16,000 |
| 10,000 | 80,000 | 6,400 | 6,400–12,800 | 80,000–160,000 |

**Phase 2B proposal — Marine Outlook UI (approval required).** Reuse the
existing `Card` glass primitive and Astronomy dashboard hierarchy: a single
Marine Outlook lead card with selected area, forecast model, valid time,
freshness, and source grid context; a full-width seven-day total-wave trend;
then compact paired cards for primary swell and wind waves. A source-backed
hourly detail sheet can show direction, period, wind/gust, current, and SST
only where supplied. Latest buoy observations stay in their existing separate
surface and are visually labeled as observations, never blended into the model
curve. `out_of_coverage`, partial component, stale, and distant-grid states
will use the existing status-card treatments. No map changes are proposed.

**Estimated effort.** Data-contract and provider spike: 1-2 weeks. A US-first,
source-aware window with observation comparison: 3-5 weeks after the spike.
Global expansion is separately scoped because source coverage and terms are not
interchangeable.

**Recurring operating-cost implications.** Moderate when forecast zones and
buoy responses are cached per area and forecast cycle. Costs rise with
point-by-point marine model queries, historical series, global provider
licensing, and high-frequency refresh. Bound active areas, fetch cadence,
history depth, and retry behavior; monitor cache hit rate and provider errors
before entitlement expansion.

**Acceptance criteria.**

- A user can identify the selected marine area, forecast valid time, latest
  buoy observation time, and official warning source without opening a debug
  screen.
- Wave, period, wind, and direction values preserve source units and timestamp;
  unavailable fields stay unavailable.
- Trend language agrees with the underlying ordered time series and never
  implies safety, certification, or routing approval.
- Android review covers a coastal site, an inland/no-marine-coverage site, a
  remote buoy fallback, stale data, official-warning context, and large font
  scaling.

### Recommended Sequence

1. Validate the existing map/export and cross-screen readability P0 gates on
   real Android devices before adding a new premium surface.
2. Run the Best Sky Tonight single-location discovery slice because it reuses
   canonical, cache-aware data and has the lowest operations risk.
3. Fund the Marine Weather Window provider/data-contract spike before designing
   a paid promise around forecast trends.
4. Keep Advanced Storm Scope in discovery until the radar-operation gates,
   source rights, cost ceiling, and production health evidence are explicitly
   approved.

## Launch Sequence

1. Meet maps, background export, and visual-readability acceptance on devices.
2. Keep provider usage, cache health, and radar costs within documented limits.
3. Run a controlled tester cohort with actionable feedback and crash monitoring.
4. Clear commercial gates for provider rights, accounts, billing, support, and
   privacy before enabling paid access.
5. Expand only after the evidence supports the next cohort.

WeatherPower follow-up, December 29: user reports Tops loading and export presentation working. A fifth product, 30-minute maximum MESH hail size, was deployed with explicit approval and passed authenticated history/tile checks. The user subsequently reported the result looks good; active-event validation remains pending. No PEI implementation phase is activated by this radar work.


WeatherPower precipitation-total increment, December 29: 1.1.369 / 10387 adds seven precipitation accumulation periods, with explicit hourly Pass2 timing, provider units/colors, window-separated caches and mismatched-key rejection. Public catalog, histories and representative tiles validated; local automated checks pass. Production rainfall deployment was explicitly approved and completed as c46bb934-fec4-4665-bb1a-544d03aa5ec7; all seven authenticated timelines, tiles and public-renderer parity checks passed. Device acceptance remains pending. This is the next radar product increment, not authorization for a broader PEI implementation phase or owned ingestion.


### Rotation readiness — December 30, 2026

The next-product audit found that WeatherPower rotation/rotation_mid labels conflict with returned low-/mid-level frame identities in all six bounded public-history probes. Rotation integration is blocked pending identity and unit clarification; no new release or deployment was made. See [reproducible evidence and provider clarification draft](weatherpower-rotation-validation.md). Rainfall device acceptance remains pending.


### Next increment after deferred rotation — December 30, 2026

User explicitly chose to skip rotation for now. The next candidate is Worker-only single-site N0B reflectivity and N0G velocity delivery. Two-station public samples and local automated tests pass. Production deployment was explicitly approved as 09f207ce-9145-4f11-a00b-bac392e7cc22; authenticated ATX/IWA timelines and tiles passed. Broader coverage, Storm Scope client integration, product-specific legends/attribution/exports and device validation remain pending. The current Android artifact remains 1.1.369 / 10387. This does not activate owned ingestion or a broader PEI implementation phase.

### December 30 continuation — local radar Android integration

The approved N0B/N0G WeatherPower Worker foundation is connected in Android candidate 1.1.370 / 10388. This adds local reflectivity/base radial velocity, signed knot legend, bounded native histories, source-aware export attribution and compatible IEM fallback. Release validation is recorded in release-and-quality.md. Device acceptance remains pending; rotation stays deferred. This increment does not authorize additional Product Evolution and Intelligence Initiative implementation.

### December 30 local-radar device report and street-map follow-up

The user reported local radar works and resolution looks good on December 30. Screenshots show KIWA/Phoenix WeatherPower base velocity (6 minutes old) and reflectivity (2 minutes old), with attribution. Record this as session acceptance of local imagery; the installed version is inferred from the release sequence, not independently visible. History, fallback, export and full gesture scenarios remain separate checks.

Candidate 1.1.371 / 10389 uses the existing MapTiler provider with Streets v4 dark/day styling and places radar below roads and labels. Native MP4 basemaps use the matching dark street raster style. No Worker, provider credentials, billing or ingestion changes. Street-map presentation is accepted by the user for the December 30 session; see the acceptance record below.

### Street-map acceptance — December 30

On December 30, after receiving 1.1.371 / 10389, the user reported: "It's perfect. Everything checks out." Close the street-basemap/device presentation acceptance item as user-reported session acceptance, including the requested street-detail and road-label checks. This follows the successful KIWA local reflectivity/velocity screenshots. No new detailed test checklist or installed-version capture was supplied; do not infer a Play upload, a multi-device/network soak, or acceptance of unrelated products.

### December 30 continuation — dual-pol selected

User chose option two (WeatherPower correlation coefficient and differential reflectivity) and is satisfied with current behavior under option one; the broader reliability/aggregate usage review is deferred, not closed. Candidate 1.1.372 / 10390 integrates N0C/N0X with provider units/colors, bounded native histories, explicit unavailable behavior and source-aware exports. Public ATX/IWA histories and decoded tile samples pass; authenticated parity, production activation and physical-device acceptance remain separate gates. Rotation remains deferred, owned ingestion stays paused, and no broader PEI implementation is authorized. See radar-operations.md and release-and-quality.md for evidence and remaining gates.

### December 30 traffic audit — expansion on hold

The user reopened the provider-load/scalability review before CC/ZDR activation. Production host-level analytics for the preceding 24 hours reports about 12,570 WeatherPower renderer requests, including 2,912 HTTP 429 and 3,359 HTTP 503; the current deployed version also had 174 HTTP 429. The busiest minute had about 1,738 renderer requests. These are adaptive estimates, not origin-render counts. Prioritize shared provider backpressure, retry/cooldown handling, tile request coordination, stricter miss admission and upstream telemetry before further product/cohort expansion. See [traffic audit and implementation sequence](weatherpower-traffic-audit.md). No Worker deployment or paid activation occurred.
