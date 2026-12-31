# WeatherPower Rotation Identity Validation

Status: provider identity correction and approved production Worker activation verified. Public audit checked 2026-12-31T13:22:48Z. Production Worker version `37385811-52cc-4ef0-90ec-a786c48f2c19` was deployed from the reviewed source; live 60-minute timelines returned 15 frames for both products. PNG delivery and physical-device acceptance remain pending.

## Finding

The provider now labels rotation as low-level and rotation_mid as mid-level, and the returned frame keys agree with the [NOAA operational product table](https://www.nssl.noaa.gov/projects/mrms/operational/tables.php): RotationTrack30min is the 0–2 km AGL track; RotationTrackML30min is the 3–6 km AGL track.

| Provider code | Provider label | Expected 30-minute prefix | Actual prefix |
| --- | --- | --- | --- |
| rotation | Low-level | RotationTrack30min_ | RotationTrack30min_ |
| rotation_mid | Mid-level | RotationTrackML30min_ | RotationTrackML30min_ |

Both products were requested with window=30 at 60/120/180 minutes of playback history. Counts were 15/30/45 for each; the latest sampled valid time was 2026-12-31T13:20:00Z. No identity mismatches were found. The Worker now sends the same explicit window=30 parameter, validates both prefixes, and returned 15 production frames per product for a 60-minute request. A sampled PNG tile returned WeatherPower-unavailable during the release probe and still needs a successful delivery/device check.

Reproduce from the repository root:

~~~powershell
node scripts/weatherpower-rotation-audit.mjs --live
~~~

The audit makes six public history requests, writes builds/weatherpower-rotation-audit.json and exits 2 when frame identities conflict. It needs no API credentials and is intentionally not an automatic CI network test. The request shape is:

- https://weatherpower.app/wpcc-render/api/mrms/history?product=rotation&window=30&minutes=60&step=4
- https://weatherpower.app/wpcc-render/api/mrms/history?product=rotation_mid&window=30&minutes=60&step=4

## Provider clarification (resolved)

Joshua's provider-side correction now makes the public product labels and frame identities agree. The app uses the documented 30-minute azimuthal-shear scale in s⁻¹ (0.003–0.024); production route delivery is active, while successful tile parity and device behavior remain acceptance items.

## Resume criteria

1. Verify a successful authenticated Worker tile against the corrected public identity.
2. Validate actual frame identity, 30-minute maximum meaning, altitude layer, units and immutable tile behavior against the resolved mapping.
3. Label rotation as radar-derived azimuthal-shear history, not tornado detection, a verified damage track or an official warning. Missing shading must not imply safe conditions. [NOAA rotation guidance](https://vlab.noaa.gov/web/wdtd/-/rotation-tracks) describes noise, sampling gaps and interpretation limits.
4. Add explicit window/layer validation, product-specific legends and export labels, bounded history/cache behavior and regression tests. Preserve camera gestures and RainViewer fallback.
5. The signed candidate is 1.1.375 / 10393; source CI and physical-device validation remain required before Play distribution.

Owned ingestion remains paused. The broader product-evolution initiative remains assessment/planning only.
