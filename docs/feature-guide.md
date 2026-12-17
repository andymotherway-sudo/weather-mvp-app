# OMNIwx Feature Guide

## Purpose

OMNIwx is an Android-first weather workspace for local conditions, forecasts,
maps, marine conditions, aviation context, astronomy, climate history, and
weather extremes. The active location selected on **Land** is used by most
location-aware screens, widgets, and forecasts.

Weather is informational. Aviation and marine features supplement, but do not
replace, official briefings, navigation tools, warnings, or local expertise.
Every observation, forecast, and derived score can be delayed or unavailable.

## Everyday Weather

### Land

Land is the primary local-weather dashboard. It shows current conditions, a
temperature hero and daily range, high and low temperatures, precipitation,
wind, humidity, sunrise, sunset, daylight, and a daily forecast.

- Save a place to reuse it across the app.
- Use **Simple** for the concise current and daily forecast view.
- Use **wxLab** for the more detailed scientific and trend context.
- wxLab's **Forecaster's Desk** is the advanced local-NWS workspace. It keeps
  the Area Forecast Discussion expanded by default, retains the complete
  Hazardous Weather Outlook, and organizes source-backed weather developments
  by NWS discussion section rather than reducing the discussion to a generic
  sentence timeline. Its conceptual synoptic overview is explicitly derived
  from local AFD/HWO language; it is not a live surface analysis or upper-air
  chart and never infers an unmentioned pattern. Tap pattern signals and
  meteorological terms for relevant wxLearn context.
- wxLab's **Forecast vs Reality** compares the selected live model with the
  nearest NWS observation only when the observation is fresh and both the
  selected hourly model value and NWS grid period cover the same observation
  time. It shows temperature, dew point, and wind differences with station,
  distance, timestamp, and model-hour context. This is a current comparison,
  not a historical model ranking or confidence score.
- wxLab's **Official Storm Reports** places mappable NWS Local Storm Reports
  on a compact regional map and groups them by weather type. Choose the
  currently supported 24- or 72-hour source window, then tap a marker to read
  the official time, distance, location, magnitude, source, and remarks. A
  no-reports result is distinct from an unavailable NWS feed; records without
  published coordinates remain readable but cannot be plotted.
- The daily forecast starts with the near-term rows; use **Continue forecast**
  to reveal the remaining available days, up to 15 days when data is supplied.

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

## Specialty Weather

### Nautical

Nautical separates the current land location from the selected marine area or
station. It presents sea state, wind, waves, swell, water temperature, tides,
and available official marine forecast context.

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

Space Wx combines observing conditions with solar activity and Mars context.

- **Now** and **Hourly** show observing conditions for the active place.
- Sky Score blends supported cloud layers, darkness/Bortle class, transparency,
  moonlight, wind, and other available factors. It is a heuristic, not a
  professional seeing forecast.
- Low, mid, and high cloud values are shown separately when supplied. The
  currently selected time is labeled as forecast context when it is not an
  observation.
- Solar activity and aurora likelihood use their own source freshness and can
  be unavailable independently of local weather.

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
