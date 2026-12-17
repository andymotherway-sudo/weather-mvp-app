# Product Roadmap

## Product Position

OMNIwx is an Android-first weather workstation: one trustworthy place for
daily weather, radar and satellite, aviation, marine, astronomy, space weather,
climatology, and learning. The product differentiates through source-aware,
decision-ready context rather than unsupported precision or decorative data.

The primary lenses are Land, Hourly, Almanac, Maps, Space, Nautical, Aviation,
Extremes, and wxLearn. Native companion surfaces are Android widgets, Android
Auto, and exported MP4 weather loops.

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
| Land and Hourly | 1. Implemented and tested; 2. acceptance pending | Current conditions, daily outlook, 15-day forecast, 24-72 hour forecast, wxLab detail, saved places, units, and source/freshness states are implemented. Derived sky-data contracts are covered. | Verify live-source consistency, empty/stale states, overnight glyphs, large font scale, and current-vs-forecast wording on representative Android devices. |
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
| P0-B | Correct confirmed fidelity and recovery defects | P0-A reproduction evidence; existing shared status/cache components | Regression tests for each defect plus device proof that no radar decoration appears observational, no destination forces a camera, and recovery keeps the last valid data honest. |
| P0-C | Specialty acceptance sweep | P0-A test harness and populated/loading/stale/unavailable fixtures | Aviation long-report and airport-latency evidence; marine source/age states; Astro Map point/time choices; solar/space provider failure and widget recovery. |
| P1-D | Marine forecast data-contract discovery | Provider rights, cost ceiling, sample payloads, scientific-field definitions | Written provider comparison, normalized contract, TTL/freshness/missing-data policy, and a prototype test fixture. Do not build a PredictWind-style surface before this is approved. |
| P1-E | Aviation reliability and scope decision | P0-C findings; saved-pin persistence contract; provider/safety review for any new data class | Existing airport/route workflow device proof, followed by a separate approved decision on whether official briefing or NOTAM/TFR integrations are in scope. |
| P1-F | Astronomy planning discovery | P0-C findings; bounded multi-location cache policy; any smoke-provider licensing | Single-location explanation remains correct; approved design for saved-place comparison, with smoke/seeing explicitly unavailable until sourced. |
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

### WxLab Weather Intelligence Center

**Phase 1 complete: Forecaster's Desk.** The Land wxLab briefing is the
advanced local-NWS workspace, not a simplified forecast card. It keeps the
complete Area Forecast Discussion expanded by default and retains the complete
Hazardous Weather Outlook, WFO, issuance metadata, terminology links, hazard
context, and source attribution. The synoptic overview is explicitly labeled
as a conceptual visualization derived only from AFD/HWO language; it never
claims to be a live surface analysis or upper-air chart. Weather developments
are organized from distinct NWS discussion sections (for example Synopsis,
Short Term, Long Term, Aviation, and Marine) rather than a generic sentence
timeline. Missing sections or pattern signals remain unavailable rather than
being inferred.

**Investigated NOAA product path: deferred integration.** The existing Maps
catalog already includes official NOAA/WPC National Forecast Chart front
layers, so a no-paid-dependency route exists for a future Desk-to-Map synoptic
product. Surface-analysis and upper-air products are not currently supplied by
the NWS Desk contract. Any direct integration must first define product
availability, source timestamp parsing, cache duration, projection/rendering,
and an explicit unavailable state; it must not use an unlabeled static image or
present stale imagery as current analysis.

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
24-48-hour marine time-series API with field-level provenance. Forecast zones,
global coverage, model licensing, unit normalization, and warning attribution
must be settled before broader rollout.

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
