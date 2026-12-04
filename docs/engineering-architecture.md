# Engineering Architecture

## System Shape

```text
React Native / Expo app
  -> app and component feature code
  -> native Android: widgets, Android Auto, video export
  -> Cloudflare Worker: cache and provider normalization
  -> public and licensed weather providers
```

The app is Android-first. Native code owns Android platform work; React Native
owns shared product flows. The Worker aggregates and caches only where it adds
clear value. Do not rebuild working backend services simply to move code.

## Repository Boundaries

| Area | Responsibility |
| --- | --- |
| `app/` | Expo Router screens, feature state, and user flows. |
| `components/` | Reusable visual primitives, charts, map effects, and screen sections. |
| `app/lib/` | API clients, transforms, feature utilities, map state, and data hooks. |
| `android/` | Widgets, Android Auto, Android video export, Gradle, and release output. |
| `omniwx-api/` | Cloudflare Worker caching, aggregation, and normalized server responses. |

## Data Integrity Contract

Every displayed observation or forecast must identify, directly or through its
feature, a real source, transformation, timestamp, and freshness. Missing,
stale, unavailable, loading, and error states must be explicit.

- Never invent observations, radar imagery, scores, timelines, or intermediate
  animation frames.
- Keep chronological frames in chronological order and preserve source times.
- Use bounded retries and cached successful work for transient failures.
- Separate observed, forecast, modeled, and derived values in UI copy.
- Safety-sensitive aviation and marine views are supplemental informational
  tools, not primary navigation or safety instruments.

## UI System

Use shared tokens and components instead of screen-specific one-offs:

- Deep navy atmospheric surfaces, semantic accents, sufficient contrast, and
  restrained borders.
- Clear typography hierarchy, compact density, aligned numeric values, and
  consistent unit/rounding rules.
- One scroll owner per sheet or drawer. Bottom sheets begin at the usable bottom
  edge, respect system insets, and leave controls reachable.
- Shared loading, empty, unavailable, error, and stale-data states.
- Source and freshness labels appear when their absence could mislead.

## Performance Rules

- Widget refreshes use cached shared data and do not drive foreground app work.
- Map and animated-background work must pause or throttle when not visible.
- GeoColor and other imagery requests are bounded by concurrency and cache
  rules; use existing cached imagery before requesting a provider again.
- Long video exports run in native user-initiated background execution with
  progress, durable job state, cached source frames, and completion notices.
- Profile device behavior before attributing app slowness to a visual change.

## Baseline Checks

Run the applicable checks before handoff:

```powershell
npx tsc --noEmit
npm run lint
cd android
.\gradlew.bat :app:compileReleaseKotlin
```

Use `git diff --check` for every change. A successful build alone is not
product acceptance; validate high-risk changes on a representative device.
