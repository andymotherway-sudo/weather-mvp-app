# WeatherPower Rotation Identity Validation

Status: provider identity correction verified; app and Worker integration prepared, authenticated production activation still pending. Public audit checked 2026-12-31T13:22:48Z. The six bounded requests returned the corrected frame identities at 60/120/180 minutes (15/30/45 frames per product).

## Finding

The provider now labels rotation as low-level and rotation_mid as mid-level, and the returned frame keys agree with the [NOAA operational product table](https://www.nssl.noaa.gov/projects/mrms/operational/tables.php): RotationTrack30min is the 0–2 km AGL track; RotationTrackML30min is the 3–6 km AGL track.

| Provider code | Provider label | Expected 30-minute prefix | Actual prefix |
| --- | --- | --- | --- |
| rotation | Low-level | RotationTrack30min_ | RotationTrack30min_ |
| rotation_mid | Mid-level | RotationTrackML30min_ | RotationTrackML30min_ |

Both products were requested with window=30 at 60/120/180 minutes of playback history. Counts were 15/30/45 for each; the latest sampled valid time was 2026-12-31T13:20:00Z. No identity mismatches were found. This verifies public history identity; authenticated Worker delivery, tile rendering and physical-device behavior remain acceptance items.

Reproduce from the repository root:

~~~powershell
node scripts/weatherpower-rotation-audit.mjs --live
~~~

The audit makes six public history requests, writes builds/weatherpower-rotation-audit.json and exits 2 when frame identities conflict. It needs no API credentials and is intentionally not an automatic CI network test. The request shape is:

- https://weatherpower.app/wpcc-render/api/mrms/history?product=rotation&window=30&minutes=60&step=4
- https://weatherpower.app/wpcc-render/api/mrms/history?product=rotation_mid&window=30&minutes=60&step=4

## Provider clarification (resolved)

Joshua's provider-side correction now makes the public product labels and frame identities agree. The app uses the documented 30-minute azimuthal-shear scale in s⁻¹ (0.003–0.024); authenticated route and tile parity must still be checked before production activation.

## Resume criteria

1. Verify authenticated Worker history and tile parity against the corrected public identities.
2. Validate actual frame identity, 30-minute maximum meaning, altitude layer, units and immutable tile behavior against the resolved mapping.
3. Label rotation as radar-derived azimuthal-shear history, not tornado detection, a verified damage track or an official warning. Missing shading must not imply safe conditions. [NOAA rotation guidance](https://vlab.noaa.gov/web/wdtd/-/rotation-tracks) describes noise, sampling gaps and interpretation limits.
4. Add explicit window/layer validation, product-specific legends and export labels, bounded history/cache behavior and regression tests. Preserve camera gestures and RainViewer fallback.
5. Prepare the normal signed candidate and source CI evidence; obtain separate explicit approval before production activation. Validate authenticated tiles and device behavior afterwards.

No app or Worker behavior was changed by this assessment. Owned ingestion remains paused. The broader product-evolution initiative remains assessment/planning only.
