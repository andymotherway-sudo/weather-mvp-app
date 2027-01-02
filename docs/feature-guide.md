# OMNIwx Feature Guide

## Purpose

OMNIwx is an Android-first weather workspace for local conditions, forecasts,
maps, marine conditions, aviation context, astronomy, climate history, and
weather extremes. The active location selected on **Land** is used by most
location-aware screens, widgets, and forecasts.

Weather is informational. Aviation and marine features supplement, but do not
replace, official briefings, navigation tools, warnings, or local expertise.
Every observation, forecast, and derived score can be delayed or unavailable.

## Scientific recommendation integrity — Phase 1 source implementation

Scores use explicit 0–100 domains; 1 means one point, and legitimate zero remains zero. Missing or invalid essential inputs produce an unavailable assessment, not favorable weather. Sky Score requires cloud context (valid total cover or all three layers), visibility, humidity, sustained wind, gusts and precipitation context (amount or weather code). Surface stability remains a proxy, not measured astronomical seeing. Optional site/aerosol/moon assumptions remain limitations of the existing methodology.

Activity cards use the same hourly calculation on both faces. Every participating weather factor must be available for a numeric rating; AQ is matched to the forecast hour/day. Flying and boating direct users to specialist guidance instead of issuing generic suitability verdicts. Available underlying forecasts remain visible.

Aurora screens show dated geomagnetic, location, darkness and cloud factors, with NOAA OVATION context where available. They do not calculate local viewing percentages from Kp or multiply OVATION by Sky Score. Offset-free weather hours are matched in the observing site's zone. NWS forecasts are request/location-bound; unavailable or stale responses do not reuse another place's forecast. Official wording and measured zero wind are retained.

Unsupported main-map astronomy estimates and Android Auto placeholder scores/windows are withheld. Sky Score widget caches distinguish unavailable from zero. The corrected Worker and app must be released together after separate deployment/release authorization; source implementation is not production or device acceptance.

## Everyday Weather

### Land

Land is the primary local-weather dashboard. It shows current conditions, a
temperature hero and daily range, high and low temperatures, precipitation,
wind, humidity, sunrise, sunset, daylight, and a daily forecast.

- Save a place to reuse it across the app.
- Use **Simple** for the concise current and daily forecast view.
- Use **wxLab** for the more detailed scientific and trend context.
- wxLab's **Forecaster's Desk** is the advanced local-NWS workspace. It keeps
  the Area Forecast Discussion minimized by default while retaining the complete
  Hazardous Weather Outlook, and separates the source material into a **Big
  Picture** pattern summary, distinct local **What to Expect** developments,
  and expandable **Why It's Happening** mechanisms. A development has one
  timing, locally supported impact, and source reference. Generic or malformed
  timing fragments are omitted; a repeated warm,
  dry, or windy pattern does not become multiple cards. Upstream features are
  not presented as local impacts unless the discussion connects them. Feed
  headers, control text, and source bullet punctuation are not presented as
  forecast events. Tap pattern
  signals and meteorological terms for relevant wxLearn context. The original
  NWS products remain available whenever more detail is useful. The original
  AFD also exposes its available operational sections as navigation chips;
  selecting one changes only the view of the unmodified source text.
  After the app has received two dated AFDs for the same WFO, **What's
  Changed?** compares their structured, source-bound local developments for
  timing, added emphasis, and newly explicit uncertainty. It is omitted until
  that prior source exists; prose-only rewrites do not become forecast changes.
  Conditional wording remains visible as forecaster language, not a numeric
  confidence score. Expanded mechanism rows may link to a currently available,
  keyword-relevant official analysis product with its source and valid time.
- wxLab's **Severe Setup** appears only for an organized SPC severe-weather
  category at the selected location. A broad SPC general-thunderstorm (`TSTM`)
  area is not presented as local severe guidance; active local NWS alerts
  remain available under **Weather Alerts**.
- wxLab's **Atmospheric Analysis** is an image-first workstation for current
  NOAA products. It leads with WPC's Surface Analysis and provides SPC RAP
  Mesoanalysis views for precipitable water, surface-based CAPE, pressure
  tendency, and 700–500 hPa lapse rates when available. Product tiles show
  source and valid time; opening one preserves the original legend and units
  in a pinch-and-pan viewer. Some SPC diagnostic feeds are fixed regional
  sectors rather than location-aware national products; OMNIwx withholds those
  graphics until their coverage is verified for the selected location.
  Unavailable and stale products are never substituted with model output or a
  decorative graphic.
- wxLab's **Forecast vs Reality** compares the selected live model with the
  nearest NWS observation only when the observation is fresh and both the
  selected hourly model value and NWS grid period cover the same observation
  time. It shows temperature, dew point, and wind differences with station,
  distance, timestamp, and forecast-hour context. When those values cannot be
  matched safely, it says so plainly and keeps the station details visible;
  wxLearn explains the method.
- wxLab's **Official Storm Reports** places mappable NWS Local Storm Reports
  on a compact regional map and groups them by weather type. Choose the
  currently supported 24- or 72-hour source window, then tap a marker to read
  the official time, distance, location, magnitude, source, and remarks. A
  no-reports result is distinct from an unavailable NWS feed, with concise
  source attribution. Records without published coordinates remain readable
  but cannot be plotted.

### wxLab Writing Standard

wxLab leads with the weather or result a person needs to understand, then
offers source, freshness, and method details progressively. Explanations use
plain English while preserving meteorological terms that add meaning. NWS
timing, geography, and uncertainty stay attached to the relevant statement;
raw feed control text and internal processing language do not appear in
reader-facing summaries. Original scientific products remain available for
inspection rather than being replaced by generated claims.
- The daily forecast starts with the near-term rows; use **Continue forecast**
  to reveal the remaining available days, up to 15 days when data is supplied.
- Tap a day in the Simple 15-day outlook to expand its forecast details. For
  locations covered by the National Weather Service, the near-term tile shows
  the matching official **detailed forecast** period with its NWS source and
  update time. Longer-range days, and locations outside NWS coverage, retain a
  clearly labeled model outlook rather than presenting generated copy as an
  official forecast.

### Hourly

Hourly focuses on the next hours for the selected place.

- **Simple** prioritizes temperature, precipitation chance, wind, and gusts.
- The timeline initially emphasizes the next 24 hours. **Continue forecast**
  expands through the available forecast, up to 72 hours.
- **wxLab** adds charts, model context, and detailed hourly metrics.
- A condition label is a forecast for its displayed hour. It is not a claim
  that the current sky is observed at that exact future time.

### Almanac

Almanac compares a chosen forecast day with climate normals, observed records,
and historical context for the active place.

- Browse forecast days with the previous/next controls or return to **Today**.
- Read station names and record periods before comparing values; station records
  and gridded archive data are not interchangeable.
- Normals, records, and charts can load independently. The screen identifies
  unavailable or still-loading data rather than filling gaps with estimates.

## Maps And Radar

Maps is the visual exploration surface for radar, weather layers, alerts,
marine features, and specialist overlays.

### Map states

- **Explore** maximizes map visibility.
- **Animate** exposes the timeline, playback, speed, and available history.
- **Inspect** presents selected features, radar products, data sources, and
  layer details.

The layer sheet groups consumer-facing concepts such as national and local
radar, radar station selection, reflectivity, available velocity products,
observation time, and freshness. Advanced provider and diagnostic controls are
kept available without becoming the primary workflow.

### Camera behavior

- Pan and pinch to explore freely.
- `+` and `-` change only the current zoom; they do not recenter the map.
- **Locate** is the only control that recenters on the current location.
- Selecting an Extreme opens its relevant map context without changing the
  camera position or zoom. Pan, pinch, Locate, and the map controls remain
  entirely under the user's control.
- Camera position, active layers, radar selection, and timeline context are
  retained while panels open and close.

Radar can temporarily use cached imagery or show an unavailable/reconnecting
state when an upstream image source is delayed. A radar product is displayed
only when the selected source supports it.

Local radar uses the existing IEM/RIDGE source. The paused owned Level III
pipeline is not offered as a selectable source.

WeatherPower national radar offers 1h, 2h, and 3h requests with up to 45
frames; the timeline reports the duration actually returned. Longer histories
are deployed. Build 1.1.365 adds provider-defined legends for reflectivity (dBZ),
echo tops (kft above mean sea level at 18 dBZ), and rain rate (in/hr). Numeric
color-stop spacing follows the catalog. Fallback and local radar retain their
own legends. New legend device acceptance remains pending.

Build 1.1.366 also keeps preloaded radar sources mounted when they become visible,
addressing a lifecycle defect found during a blank Echo tops investigation.
The user confirmed the blank display and subsequent initial-loading fix worked.

Android MP4 exports include a geographic basemap and map credits. WeatherPower
radar exports retain `Data: WeatherPower` within the video. Background saving
and the updated export presentation have been confirmed by the user for the reported session.

## Specialty Weather

### Nautical

Nautical separates the current land location from the selected marine area or
station. It presents sea state, wind, waves, swell, water temperature, tides,
and available official marine forecast context.

- Official NWS marine forecasts are shown only when their source issue time and
  forecast-valid window can be verified. An expired or unverifiable bulletin is
  withheld rather than presented as current.
- Buoy timestamps are observations. Marine-model timestamps are labeled as the
  forecast hour they represent; model output is never labeled as a live buoy
  observation.
- The seven-day Marine Outlook foundation is specified and tested, but is not
  active in the app. Its provider-neutral adapter keeps total wave, wind wave,
  primary swell, secondary swell, wind, currents, and sea-surface temperature
  separate; missing fields remain unavailable rather than being inferred. A
  commercial-provider selection is still required before live forecast traffic
  is enabled.
- The Worker integration is prepared but disabled by default. It needs an
  approved Open-Meteo commercial plan, an edge-only API-key secret, a
  fail-closed request limiter, and an explicit deployment before the existing
  Marine Outlook can receive live forecasts.
- The design-review **Seven-day preview** is intentionally kept out of the live
  Nautical screen so fixture data cannot be mistaken for the selected marine
  area, a buoy, or a live forecast. Its hierarchy preserves separate total
  wave height, primary swell, and wind-wave displays for the later licensed
  Marine Outlook activation.
- **Nautical map** remains available from Maps Layers selector's **Nautical**
  preset and preserves marine zones, buoys, the selected map context, and
  MapLibre navigation. A live forecast timeline is intentionally not exposed
  in production yet: the existing seven-day fixture is development-only and
  cannot be mistaken for a forecast at the selected location.
- The development-only timeline uses actual fixture valid times, keeps its
  resting dock compact, and expands only to show source, point values, and
  unavailable map-layer controls. It never colors, recenters, or otherwise
  changes the map. Wind, total-wave, primary-swell, and current overlays need
  an approved spatial forecast provider before they can be enabled.
- The Marine Weather Window explorer screens upcoming fixture intervals against
  saved personal preferences for wind, wave height, and wave period, with an
  optional daypart filter. It explains which forecast values exceed a selected
  preference and can move the existing Marine map timeline to that interval.
  This is exploratory decision support only: it does not determine whether a
  vessel may depart, route offshore, or meet a safety standard. Missing wind,
  gust, wave, period, or direction values produce an incomplete interval.
- Where NOAA supports it, Nautical renders a 48-hour tide curve from actual
  15-minute interval predictions in the station's MLLW datum. Stations without
  interval coverage retain their official high/low event list rather than an
  estimated curve. Tidal-current charts remain separate work because current
  stations and bins are station-specific.

- Review observation age and the selected remote buoy or fallback station.
- Prioritize significant wave height, period, direction, wind, and advisories.
- Risk-style summaries are guidance, not passage routing, certification, or a
  substitute for an official marine forecast.

### Aviation

Aviation has two workflows.

- **Airport Briefing** loads a selected airport's decoded METAR/TAF context
    while preserving the raw reports where available.
- **Route Briefing** analyzes a saved route against loaded advisory products and
    can save that route for the Route Briefing widget.
- Saving a favorite field or route, or choosing **Use on Widget**, pins it for
  its corresponding widget independently. Browsing another airport or route
  does not replace an existing widget pin. Airport widgets retain their field
  when a refresh fails; route widgets retain the route but request a new
  analysis once time-sensitive corridor data becomes stale.
- The Aviation Map filters G-AIRMET, SIGMET, Convective SIGMET, CWA, and PIREP
  products by hazard, flight level, and validity time when those fields exist.

Times must be read carefully: source reports can use UTC, while device-facing
display context may be local. Aviation information is situational awareness
only, not a regulatory or operational briefing.

### Space Wx

The **Astronomy & Space** screen opens on Tonight and provides secondary navigation to Tonight, Hourly, Astro Map, Space Wx, Solar, and Mars. The bottom tab remains labeled Space.

- **Now** and **Hourly** show observing conditions for the active place.
- Sky Score blends supported cloud layers, darkness/Bortle class, transparency,
  moonlight, wind, and other available factors. It is a heuristic, not a
  professional seeing forecast.
- Low, mid, and high cloud values are shown separately when supplied. The
  currently selected time is labeled as forecast context when it is not an
  observation.
- Solar activity and aurora likelihood use their own source freshness and can
  be unavailable independently of local weather.
- Space Wx keeps the compact current Kp and NOAA G/R/S scales separate from the
  Local Aurora Outlook, solar-wind/IMF measurements, OMNIwx's descriptive
  geomagnetic assessment, and official NOAA alerts. Compact aurora cards use a
  short evidence-bound headline; detailed darkness, cloud, Kp and OVATION
  factors remain available below or through wxLearn.
- Astronomy also provides separate dew/frost, equipment-wind, temperature and
  practical-window findings. Six observing interests and eight equipment
  preferences are stored locally; they interpret the same forecast without
  changing the general Sky Score or adding provider requests. Missing field
  inputs withhold practical recommendations, and target visibility is not
  claimed without the required event-position data.
- The observing setup uses compact interest and equipment selectors. Moon and
  Darkness keeps the core phase and twilight events visible while scientific
  provenance, elevation, aerosols, darkness windows and detailed brightness
  information are available under its expandable details.
- Astro Map's inspector has collapsed, intermediate and expanded sheet states
  with one shared
  collapse affordance. Its heatmap requests a bounded viewport margin to reduce
  visible edge boundaries while preserving null coverage outside supported data.

### Extremes

Extremes offers Marine, Land, and Space comparisons.

- Marine ranks reporting buoy observations, with station name, coordinates, and
  observation timestamp where available.
- Land compares supported hot, cold, and wind extremes and optionally saved
  places. A saved-place comparison is not a global ranking.
- Space surfaces available solar and Mars-related context.

Rankings reflect the participating network and its latest available readings;
they are not verified worldwide records. Tapping a ranked buoy or land item
opens Maps at that selected location once.

## Widgets And Android Auto

Android widgets include current conditions, current-plus-radar, Almanac,
the large climate graph, Sky Score, Space Weather, Tides, Airport Board, and
Route Briefing. The Android launcher picker uses representative previews for
each widget rather than a single generic layout.

- Widgets use cached shared weather data and periodic refresh work to remain
  useful when the foreground app is closed.
- A resize or transient network failure should retain recent data or show an
  explicit unavailable state instead of the launcher’s generic unavailable
  placeholder.
- Widget actions open the relevant OMNIwx feature. Tides follow the station
  selected in Nautical; Airport Board and Route Briefing require their
  corresponding Aviation setup. Their saved pins persist independently of the
  active land-weather location and of each other.
- Tide heights and times are NOAA station predictions, not live water-level
  observations; weather, surge, currents, and local conditions can differ.
- Android Auto offers weather and radar context designed for in-car templates;
  it is not a driver-distraction-safe substitute for official alerts or route
  planning.

## Data, Freshness, And Limits

- Source and freshness labels matter. An observation, a model forecast, and a
  derived score answer different questions.
- Missing, stale, loading, and error states should be treated as meaningful;
  they are not zero values or clear conditions.
- Data availability varies by place, provider coverage, network state, and
  provider operating status.
- For radar operations and upstream-provider posture, see
  [radar-operations.md](radar-operations.md). For release acceptance and
  device checks, see [release-and-quality.md](release-and-quality.md).

## Explore OMNIwx Handbook

**Explore OMNIwx** is the searchable in-app product handbook inside wxLearn.
It links users to the relevant app surface and to focused wxLearn explanations
without duplicating the scientific knowledge library. When a meaningful
user-facing feature changes, update the typed chapter content, route target,
related-topic references, and this guide together.

On first launch, OMNIwx offers to open Explore OMNIwx. Choosing **Not now**
keeps the app usable immediately; the handbook remains available through
wxLearn.

National radar displays history/map loading feedback in Explore, Animate and Inspect. The first MRMS frame gets a bounded opportunity to render before playback advances. Slow or missing imagery does not indicate clear conditions. Recent product histories are reused when still fresh.

Hail (backend deployed; user reports it looks good, active-event validation pending): Hail size shows a 30-minute maximum radar estimate in inches, ending at the displayed frame time. It is not a ground report. A 1h/2h/3h loop is a history of these overlapping 30-minute maxima. Missing shading does not establish no hail.


Precipitation Totals (1.1.369; backend deployed and delivery validated, device acceptance pending): In Maps > Inspect, open the national product picker and choose Totals. Select 1, 3, 6, 12, 24, 48 or 72 hours under Accumulation. The default is 24 hours. These are delayed hourly multi-sensor estimates of liquid-equivalent precipitation in inches, ending at the displayed analysis time. They are not individual gauge observations. Animate steps through the available hourly analyses; fewer frames are expected and the accumulation period does not determine playback length. Missing/stale totals do not mean no precipitation. Explore OMNIwx includes this distinction.

### WeatherPower single-site radar — 1.1.370 / 10388

Storm Scope Local defaults to WeatherPower N0B base reflectivity and N0G base radial velocity. The existing app base-velocity selection maps explicitly to provider N0G; IEM uses N0U. Advanced source offers WeatherPower and IEM, never Owned L3. Select IEM for its other products. WeatherPower histories request 1/2/3 hours and retain up to 60 actual chronological scans; available duration depends on station cadence.

The provider legend shows dBZ or signed knots. Negative velocity is toward the radar, positive away; it is neither surface wind nor storm-relative velocity. Source attribution follows active imagery in Explore, Animate, Inspect, recording mode and native MP4 jobs. Automatic IEM fallback accepts compatible timestamped scans, without relabeling reflectivity or storm-relative velocity as base velocity. Missing/stale data does not mean clear conditions. Device acceptance of this candidate remains pending.

### Street-level map detail — 1.1.371 / 10389

The dark/day basemap now uses street mapping with roads, road names and neighborhood detail as you zoom in. Live radar sits below roads and labels so geographic references remain legible. Camera, pinch/pan and saved map selections retain their existing behavior. Exports use the matching dark street basemap, with existing radar opacity and source credits. Native device/export appearance still requires acceptance.

### Dual-pol radar — candidate 1.1.372 / 10390, activation pending

The subsequent provider-protection source candidate keeps CC/ZDR unselectable
until a separate activation. Existing radar playback and resolution are retained;
interactive background polling is suspended, while native exports remain independent.

Storm Scope Local adds CC (correlation coefficient, unitless) and ZDR (differential reflectivity, dB) under WeatherPower. CC describes target consistency, not forecast confidence. ZDR is a particle-shape clue, not rainfall intensity. Neither alone identifies hail or tornado debris. Legends use WeatherPower's actual colors and scale intervals, including CC up to 1.05. Native histories and exports retain scan times and source credits. No compatible fallback is offered for these two products; unavailable imagery is explicit. The app and Worker source are integrated, but the new production products and device acceptance remain pending. Existing reflectivity/base velocity and street-map acceptance are recorded separately.

### Astronomy forecast chart and DONKI provider note — 1.1.382

Tonight and Full Hourly share a synchronized horizontal forecast chart with
compact Sky Score, cloud, wind, temperature and moon rows. Selecting or snapping
to an hour updates one detail panel without another network request. The Worker
routes NASA DONKI through the official CCMC public API base; the application
continues to use the existing `/api/nasa/donki/<TYPE>` contract and sanitized
unavailable states.

### Astronomy chart and image refresh behavior — 1.1.383 candidate

Tonight and Full Hourly use one synchronized horizontal chart. Slow drags, taps and snaps select the nearest available forecast hour without additional requests; selection is retained by forecast timestamp through ordinary rerenders and refreshes. Solar Disk and Earth View use bounded loading/error states, and manual Earth View refresh adds a cache-busting query so a stable image URL can still obtain updated imagery. Device validation remains required for drag feel, orientation persistence and image refresh.
