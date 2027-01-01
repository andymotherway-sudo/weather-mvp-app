# Sky Score 2.0 technical reference

This document records the Phase 3A deterministic Sky Score foundation. It is
an observing-suitability heuristic, not a validated optical-seeing forecast.

## Inputs and domains

Sky Score is an explicit 0–100 integer score or `null` when essential weather
inputs are unavailable. Cloud, visibility, humidity, wind, gust and
precipitation context are required by the existing Phase 1 eligibility rules.
Valid zero values remain valid. Invalid and missing values remain unavailable.

Terrain elevation is a nullable number in metres. It is the Open-Meteo
forecast model-grid elevation returned with the requested coordinate, with
provenance `Open-Meteo forecast model grid elevation`. It is not device GPS
altitude, an observer-entered elevation, or a Bortle value. Missing elevation
is retained as `null`; zero and below-sea-level values are preserved.

## Calculation

The existing component weights remain unchanged:

```
weather01 = transparency01 * .40
           + surfaceStability01 * .16
           + darkness01 * .20
           + moon01 * .12
           + aerosols01 * .12
weather01 = weather01 * (1 - cloudPenalty)
site01 = clamp(bortleScore01 + terrainBonus01, 0, 1)
observer01 = weather01 * (.35 + .65 * site01)
score = round(observer01 * 100)
```

Terrain is a bounded site adjustment only:

```
terrainBonus01 = clamp(elevationM / 2500 * .08, 0, .08)
```

Negative elevation receives no bonus and is still retained as source data;
unknown elevation also receives no bonus. The adjustment can add at most eight
score points before the final weather and eligibility gates. Cloud, rain,
smoke, darkness and missing essential inputs continue to dominate; elevation
cannot make an overcast or precipitation-limited hour favorable and does not
claim astronomical seeing quality.

The Worker uses the same bounded relationship and receives the same model-grid
elevation field for location, inspect and grid responses. Grid and location
values can still differ because they represent different forecast samples.

### Cloud and transparency refinement (Phase 3B)

The prior cloud-layer coefficients remain the engineering weighting for the
three model layers: low `.36`, middle `.62`, and high `.96`. They are not
cloud optical-depth measurements. The layer estimate is combined with total
cloud fraction using the conservative maximum:

```
layerPenalty = clamp(.36*low + .62*middle + .96*high, 0, 1)
cloudPenalty = max(totalCloud, layerPenalty)
```

This avoids adding overlapping layers as independent sky fractions. Total
cloud is still the strongest available obstruction signal. Phase 3B removed
the former arbitrary 85/90/95/98/100% caps. Transparency now changes
continuously:

```
visibilityPenalty = clamp((22 - clamp(visibilityKm, 0, 22)) / 22, 0, 1) * .40
humidityPenalty = clamp((RH - 68) / 32, 0, 1) * .24
transparency01 = clamp(1 - visibilityPenalty - humidityPenalty, 0, 1)
weather01 = weather01 * (1 - cloudPenalty)
```

Cloud is deliberately applied once. It is excluded from the horizontal
visibility/humidity transparency proxy and then used as a clear-fraction gate
on the complete weighted weather score. The previous implementation included
cloud in both places, so the same obstruction was penalized twice.

The cloud fraction is a forecast sky-cover proxy. It does not establish cloud
optical thickness, cirrus opacity, or a measured astronomical transparency.
NWS defines sky condition in terms of opaque cloud coverage, and its cloud
levels are separate atmospheric layers ([NWS forecast terms](https://www.weather.gov/ppg/forecast_terms),
[NWS cloud chart](https://www.weather.gov/media/sgf/Education/cloud_chart.pdf)).

### Aerosol interpretation

The Worker reuses the existing Open-Meteo air-quality request. It can receive
aerosol optical depth, PM2.5, PM10, dust and US AQI. Each component has a fixed
source weight (AOD .50, PM2.5 .20, PM10 .08, dust .12, AQI .10). When at least
one component is present, an absent component contributes a conservative
worst-case normalized loading of `1` rather than disappearing through
renormalization. If every component is absent the result is `null`; the score
layer maps that null to its explicit neutral context value (0.5), while the
provider provenance remains unavailable. Missing aerosol is never treated as
clean air. AOD is a
column-oriented aerosol proxy, while PM and AQI are near-surface indicators.

For a controlled loading example (`AOD=.35, PM2.5=28, PM10=60, dust=70,
AQI=110`), the fixed-weight index is `0.7283`. Removing the unfavorable AOD
measurement produces `0.8592` because the missing .50-weight component is
treated as worst-case loading; removing AOD and PM2.5 produces `0.8992`.
Under the former available-only renormalization, both omissions could lower
the index and therefore raise the Sky Score. The corrected behavior makes
missing information conservative rather than silently favorable.
The returned provenance identifies the combination as an `AOD plus surface
PM/dust/AQI proxy`; an AirNow-only result is labelled a surface AQI proxy.
No wildfire smoke claim is inferred from PM2.5 alone, and no result is called
measured astronomical transparency.

### Stability and seeing limitation

Surface wind, gust and humidity remain a stability proxy. They do not produce
arcsecond seeing estimates. Astronomical seeing is atmospheric optical
turbulence, distinct from surface wind; ESO describes seeing as an inherent
property of atmospheric turbulence ([ESO observing conditions](https://www.eso.org/sci/observing/phase2/ObsConditions.SPHERE.html)).
Validated seeing would require vertical temperature structure, wind shear,
pressure-level data and a calibrated turbulence model. That data was not
activated in Phase 3B.

### Controlled sensitivity fixtures

The Phase 3B matrix exercises cloud cover `0, 10, 25, 50, 75, 90, 95, 98,
100%`, elevation `0, 400, 1500, 2500, 5000 m`, humidity `10, 30, 50, 70,
90, 100%`, missing aerosols, precipitation, poor visibility and high winds.
The tests assert monotonic cloud response, score bounds, dominant rain/cloud
limits, missing-data withholding and application/Worker transparency parity.
These are synthetic sensitivity results, not empirical calibration.

For the controlled Mesa fixture (darkness 1, Bortle 4, 30% RH, 24 km
visibility, light wind), the former thresholded implementation versus the
Phase 3B continuous cloud gate is:

| Total cloud | Previous double-counted score | Corrected score |
| ---: | ---: | ---: |
| 0% | 87 | 87 |
| 10% | 83 | 78 |
| 25% | 78 | 65 |
| 50% | 69 | 44 |
| 75% | 60 | 22 |
| 90% | 55 | 9 |
| 95% | 7 | 4 |
| 98% | 7 | 2 |
| 100% | 7 | 0 |

The corrected result is less punitive than the double-counted result while
retaining a linear clear-fraction interpretation: with all other components
ideal, the Mesa observer multiplier is 0.87 and the final score is
`round(87 * (1 - cloudFraction))`. A square-root gate would be more permissive
(`sqrt(1-C)`), while a quadratic gate would be more punitive (`(1-C)^2`);
neither is used because the product has no calibration evidence for a nonlinear
obstruction curve. This remains a synthetic sensitivity comparison, not a claim
of forecast accuracy. Elevation remains bounded: the same clear fixture scores
87 at 0 m, 88 at 400 m, 90 at 1,500 m, 92 at 2,500 m and 92 at 5,000 m.

For the Mesa fixture, transparency is `1.00`, pre-gate weighted weather is
`1.00`, the clear-fraction gate is `1-C`, and the observer multiplier is `0.87`.
The resulting scores are `87, 78, 65, 44, 22, 9, 4, 2, 0` for `0, 10, 25,
50, 75, 90, 95, 98, 100%` cloud. A controlled Flagstaff example (Bortle 3,
model-grid elevation 2,135 m, 25% cloud, 30% RH, 24 km visibility, no rain,
dark and moon-free) has terrain bonus `0.0683`, site score `0.9583`, gate
`0.75`, and final score `73`.

## Local observing windows

Rows are evaluated in the selected observing location's forecast timezone.
The current device instant is converted to that timezone's wall clock. During
the daytime, the candidate interval is sunset through the following sunrise;
after midnight, it is the remaining hours through that morning's sunrise.
Rows outside that interval, rows marked daylight, and rows with unavailable
scores are excluded. Missing solar events withhold a fabricated window.

Window expansion remains contiguous and hour-based; disconnected valid periods
are never bridged. DST and international date changes are handled by the
provider's timezone-labelled wall times rather than the device timezone.

## Phase 3C observing and field conditions

Phase 3C keeps Sky Score as the astronomical sky-quality assessment. Dew,
equipment wind, temperature and practical setup conditions are separate
deterministic findings and do not silently change Sky Score weights.

The primary condensation signal is the air/dew-point spread `T - Td`. A spread
above 5°C is low risk, 3–5°C moderate, 1.5–3°C high, and 1.5°C or less very
high. Relative humidity is used only when dew point is missing. Clear skies and
calm wind can raise a moderate/high category because exposed optics can
radiatively cool below ambient air temperature. Air temperature at or below 0°C
with a small spread is labelled frost potential, distinct from liquid
condensation. The heuristic does not estimate optical surface temperature and
recommends dew shields or a dew heater only for supported elevated-risk cases.
The dew-point and frost distinctions follow National Weather Service
definitions ([dew point glossary](https://forecast.weather.gov/glossary.php?word=DEW),
[dew and frost development](https://www.weather.gov/source/zhu/ZHU_Training_Page/fog_stuff/Dew_Frost/Dew_Frost.htm)).

Wind stability is separate from atmospheric seeing. Below 5 m/s is favorable,
5–8 m/s has minor vibration potential, increasing wind or 8–12 m/s has
increasing risk, and 12 m/s sustained or 15 m/s gusts indicate significant
equipment stability concerns. Missing wind inputs produce insufficient data.
Temperature outlook reports the first, peak, last and minimum hourly
temperatures, total change, rapid cooling steps of at least 3°C per hour, and
freezing-threshold crossings.

The astronomical window remains the existing contiguous local-night selection
based on Sky Score. The practical window is separate and requires an available
score, precipitation, sustained wind and gust inputs; very high condensation
risk and significant wind concerns are excluded. Missing inputs cannot create a
favorable setup recommendation, and disconnected periods are never bridged.
The dashboard presents these findings separately as planning aids, not
equipment-safety guarantees.

No additional provider request is made. The existing hourly response now also
returns dew point, apparent temperature and wind direction. Phase 3E should
calibrate potential overlapping cloud-layer effects and the conservative
missing-aerosol policy using observed outcomes.

## Phase 3D observing and equipment profiles

Profile selection never changes the general Sky Score or its inputs. It creates
a separate qualitative suitability assessment and a recommended practical
window from the same local forecast rows. General astronomy is the baseline;
visual deep sky emphasizes darkness, moon interference, cloud and transparency;
planetary/lunar observing gives darkness and urban light pollution less weight
while retaining cloud, stability and transparency requirements; deep-sky
imaging and Milky Way photography require longer continuous clear periods and
are more sensitive to wind; meteor-shower observing requires darkness, moon,
cloud and duration but does not claim radiant or target visibility without
event-position data.

Equipment choices (naked eye, binoculars, camera/tripod, Dobsonian, refractor,
SCT/Maksutov and tracked imaging) are preferences, not physical guarantees.
They add interpretation of dew, frost, wind, vibration and duration findings;
they do not change the underlying weather or general Sky Score. Manufacturer
limits and universal safety verdicts are deliberately excluded.

The selected interest and equipment are stored locally under the versioned
`omniwx:astro:profiles:v1` key. Defaults are General astronomy and No
equipment, so existing users retain the previous experience without an
account. Profile calculations are pure and therefore reusable for future
saved-location comparison, Briefing and Discovery work without adding network
requests. The Phase 3C hourly expansion added three variables to the existing
location request: dew point, apparent temperature and wind direction. Under the
documented `max(1, variables / 10 * days / 14)` accounting with four forecast
days, the route changes from 11 to 14 unique hourly variables: approximately
`1.0` to `1.4` weighted calls per completely cold location request. Profile
changes themselves add zero calls and zero provider consumption.

## Limitations and calibration

The terrain relationship is deterministic and bounded, not empirically
calibrated. Model-grid elevation is an approximation and may not represent a
specific observing pad. Aerosols, cloud altitude, astronomical seeing,
condensation calibration and local obstructions remain separate future work.
Physical-device verification across
multiple timezones and real provider responses remains required.
