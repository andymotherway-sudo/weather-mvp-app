# WeatherPower Rotation Identity Validation

Status: blocked before app integration. Checked 2026-12-30T13:31:47.003Z. Current app remains 1.1.369 / 10387 and production remains Worker c46bb934-fec4-4665-bb1a-544d03aa5ec7. Rainfall device acceptance is still pending; continuing development does not establish device acceptance.

## Finding

The current public catalog and history responses label rotation as low-level and rotation_mid as mid-level. The returned frame keys contradict those labels according to the [NOAA operational product table](https://www.nssl.noaa.gov/projects/mrms/operational/tables.php): RotationTrack30min is the 0–2 km AGL track; RotationTrackML30min is the 3–6 km AGL track.

| Provider code | Provider label | Expected 30-minute prefix | Actual prefix |
| --- | --- | --- | --- |
| rotation | Low-level | RotationTrack30min_ | RotationTrackML30min_ |
| rotation_mid | Mid-level | RotationTrackML30min_ | RotationTrack30min_ |

Both products were requested with window=30 at 60/120/180 minutes of playback history. Counts were 15/30/45 for each. Every returned key conflicted with the advertised layer; the latest sampled valid time was 2026-12-30T13:28:00Z. A second bounded audit reproduced the mismatch. This establishes a metadata/key conflict, not proof that the actual raster contents are swapped. Authenticated rotation delivery has not been tested or integrated.

Reproduce from the repository root:

~~~powershell
node scripts/weatherpower-rotation-audit.mjs --live
~~~

The audit makes six public history requests, writes builds/weatherpower-rotation-audit.json and exits 2 when frame identities conflict. It needs no API credentials and is intentionally not an automatic CI network test. The request shape is:

- https://weatherpower.app/wpcc-render/api/mrms/history?product=rotation&window=30&minutes=60&step=4
- https://weatherpower.app/wpcc-render/api/mrms/history?product=rotation_mid&window=30&minutes=60&step=4

## Provider clarification draft (not sent)

Joshua — while validating the 30-minute MRMS rotation tracks, we found that product=rotation is labeled low-level but returns RotationTrackML30min keys, while product=rotation_mid is labeled mid-level but returns RotationTrack30min keys. This reproduced across 60/120/180-minute histories, latest sampled time 2026-12-30T13:28:00Z. NOAA identifies RotationTrackML30min as 3–6 km AGL and RotationTrack30min as 0–2 km AGL. Could you confirm or correct the product mapping and whether the authenticated /v1 routes use the same mapping? Please also confirm the renderer converts NOAA's field values scaled by 1000 to the advertised s^-1 color scale (0.003–0.024). We are holding integration until the layer identity and scale are established.

## Resume criteria

1. Resolve the provider-label/frame-key conflict without silently swapping application labels or relying only on a catalog name.
2. Validate actual frame identity, 30-minute maximum meaning, altitude layer, units and immutable tile behavior against the resolved mapping.
3. Label rotation as radar-derived azimuthal-shear history, not tornado detection, a verified damage track or an official warning. Missing shading must not imply safe conditions. [NOAA rotation guidance](https://vlab.noaa.gov/web/wdtd/-/rotation-tracks) describes noise, sampling gaps and interpretation limits.
4. Add explicit window/layer validation, product-specific legends and export labels, bounded history/cache behavior and regression tests. Preserve camera gestures and RainViewer fallback.
5. Prepare the normal signed candidate and source CI evidence; obtain separate explicit approval before production activation. Validate authenticated tiles and device behavior afterwards.

No app or Worker behavior was changed by this assessment. Owned ingestion remains paused. The broader product-evolution initiative remains assessment/planning only.
