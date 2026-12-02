# OMNIwx Premium Product Uplift

Last updated: December 1, 2026

## Purpose And Scope

This is the canonical tracker for the staged product-quality program. It does
not replace the release, radar-safety, commercial, or widget plans. Those
documents remain the owner records for their respective gates; this tracker
links to them and records cross-product priority, acceptance evidence, and
status.

No infrastructure deployment, publisher activation, entitlement change, or
charge is authorized by this document.

## Existing Foundation

The following work already exists and should be extended rather than rebuilt:

- Shared theme, typography, glass/card primitives, status states, mode controls,
  brand assets, and app-chrome accessibility modes are documented in
  [brand-style-guide.md](brand-style-guide.md) and
  [ui-consistency-audit.md](ui-consistency-audit.md).
- The eight-tab product map and feature ownership are documented in
  [omniwx-feature-guide.md](omniwx-feature-guide.md).
- Maps already has buffered satellite/radar playback, source-aware fallbacks,
  and native Android MP4 export. Device acceptance remains required.
- Packed MRMS and Level III pilots, no-write defaults, and scheduler containment
  are documented in [current-status.md](current-status.md) and the radar
  runbooks. No resumed publisher is implied.
- Native Android widget rendering, caching, and refresh isolation have an active
  redesign plan in [android-widget-redesign-plan.md](android-widget-redesign-plan.md).

## Evidence Rules

- **Confirmed** means a defect or limitation is visible in local source, an
  automated result, or dated production/device evidence.
- **Validate** means it originated in a screenshot, design proposal, or prior
  report and still needs reproduction on a representative device.
- A task is complete only when its stated code, test, and device evidence all
  exist. A commit or successful build is not completion by itself.

## Priority Tracker

| ID | Product area | Problem and evidence | Priority | Proposed improvement | Dependencies | Acceptance criteria | Test requirements | Status | Completion evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P0-01 | Almanac | **Confirmed:** `app/(tabs)/almanac.tsx` permits dates beyond forecast coverage but presents them through the same brief; the Today control has no selected state and data mode is implicit. **Validate:** reported duplicated/overlapping metadata on narrow devices. | P0 | Make selected-day mode, date range, and Today state explicit; consolidate repeated metadata and constrain narrow layouts. | Existing records, normals, and forecast hooks. | Every selected date identifies Observed, Forecast, or Seasonal normal; Today restores the current date; no overlap at 320dp or 1.5x text. | Type check, lint, small/large Android screenshots, 1.0x/1.3x/1.5x font scale. | Owner accepted; device QA pending | Owner accepted November 29, 2026. Automated checks passed; representative device/font-scale evidence remains an acceptance record. |
| P0-02 | Data integrity | **Confirmed:** Sky Score, marine, aviation, and almanac have multiple independent derived-data paths; domain limitations are scattered across feature copy. | P0 | Inventory formulas, sources, rounding, freshness, missing-data behavior, and safety claims in one defensible data-contract audit. | Provider contracts and existing feature guides. | Every derived metric has source, formula/heuristic status, units, rounding, and unavailable behavior documented. | Unit tests for pure calculations; fixture tests for missing/stale values. | Complete; device evidence pending per surface | Source-backed contract, executable Sky Score tests, no fabricated tides, explicit missing issuance time, and source-specific unavailable states are recorded. Device visual acceptance remains tracked under P0-03/P0-04. |
| P0-03 | Maps and radar | **Confirmed:** Maps/GeoColor physical-device acceptance is still open; owned radar writers and schedules are intentionally paused. | P0 | Close release-device acceptance and perform only contained, no-write radar reliability checks. | [full-release-path.md](full-release-path.md), [radar-cost-safety-runbook.md](radar-cost-safety-runbook.md). | Real-device evidence covers cold start, resume, imagery freshness, fallback, sharpness, and source labels; no writer/schedule changes. | Play-installed Android test on normal and constrained networks. | Blocked on device evidence | 1.1.304 is on internal testing; installation acceptance remains open. |
| P0-04 | Cross-screen readability | **Validate:** screenshots and prior feedback report edge crowding, clipping, and low contrast over animated backgrounds. | P0 | Establish a visual QA matrix and fix reproduced edge, contrast, timestamp, and unit defects through shared primitives first. | Device/emulator screenshot harness. | No clipped text or unreachable controls at target font scales and safe areas. | Android small/large screen and font-scale sweep. | Planned | None. |
| P1-01 | Design system | **Confirmed:** `docs/brand-style-guide.md` records repeated route-local colors, spacing, radii, and component variants. The Phase 2 system now covers semantic elevation/state tokens; density-safe screen, section, card, metadata, and numeric type roles; shared glass/card/status/chip/source primitives; and map-sheet containment. | P1 | Complete code adoption at shared component boundaries; validate the resulting compositions on physical Android devices. | Theme and component APIs. | Refined screens use shared tokens and primitives without visual regression in appearance modes. | Type check, lint, before/after screenshots. | Code complete; device validation pending | Type check, lint, derived-data tests, and whitespace validation pass. Samsung screenshots across appearance modes/font scales remain required before a release can claim visual acceptance. |
| P1-02 | Land and Hourly | **Validate:** hierarchy, background contrast, chart density, and Simple-mode clarity need product review. | P1 | Audit current/forecast hierarchy and 24–72-hour timeline before targeted component changes. | P0-04 visual matrix. | Simple mode surfaces temperature, precipitation, and wind without losing wxLab detail. | Device screenshots and interaction test. | Planned | None. |
| P1-03 | Maps interaction | **Confirmed:** feature guide documents a broad stack of modes, panels, selectors, playback, and inspectors. | P1 | Specify Explore, Animate, and Inspect interaction states; preserve camera, layers, and playback while reducing duplicate controls. | P0-03 device evidence. | Approved incremental spec with interaction regression plan before implementation. | Wireframes/spec review and device tests. | Needs owner approval | No implementation authorized. |
| P1-04 | Specialty screens | **Validate:** marine, aviation, astronomy, and extremes require data-density/readability review beyond static audit. | P1 | Refine each screen after P0 source/freshness audit, prioritizing official observations and plain limitations. | P0-02. | Each screen labels source, age, fallback, and heuristic/safety limitations accurately. | Fixtures plus device review. | Planned | None. |
| P1-05 | Android widgets and Auto | **Confirmed:** native widgets and Auto have separate native renderers and refresh paths; real-device visual and hydration acceptance remain open. | P1 | Continue the incremental widget design plan and validate car-safe radar snapshots against actual head-unit behavior. | [android-widget-redesign-plan.md](android-widget-redesign-plan.md). | Populated, loading, stale, and unavailable states are compact and truthful without harming phone responsiveness. | Launcher/head-unit or emulator screenshots; refresh-volume checks. | Planned | Existing isolation work; no visual acceptance yet. |
| P2-01 | Best Sky Tonight | Concept only. | P2 | Produce value proposition, input/data matrix, operating-cost estimate, and acceptance criteria. | P0-02 astronomy audit. | Approved specification before code. | Prototype/user review. | Planned | None. |
| P2-02 | Advanced Storm Scope | Concept builds on Maps. | P2 | Produce supported-product matrix, source/freshness rules, and staged UX specification. | P0-03 and P1-03. | No claim exceeds actual radar product availability. | Device prototype and reliability tests. | Planned | None. |
| P2-03 | Marine Weather Window | Concept only. | P2 | Specify 24–48-hour wind/wave/swell window with official-warning context and non-navigation disclaimer. | P0-02 marine audit. | Approved specification and cost/data review before code. | Fixtures and user review. | Planned | None. |
| P2-04 | Commercial readiness | Existing proposals in commercial and paid-user documents; no public charging is enabled. | P2 | Reconcile Free/Plus promise, licensing, cost per active user, onboarding, analytics, retention, and ownership. | Gates 1–4 in [production-readiness-plan.md](production-readiness-plan.md). | Owner-approved commercial plan and provider-use evidence before subscriptions. | Security, billing-sandbox, and support readiness review. | Planned | None. |

## Highest-Value Next Work

1. **P0-02:** complete the derived metric contract and remove any reassuring missing
   defaults or unsupported certainty claims.
2. **P0-03:** finish Play-installed Maps/GeoColor acceptance without changing
   radar publishing state.
3. **P0-04:** create a repeatable visual/device acceptance matrix and resolve
   reproduced shared readability defects.
4. **P1-01:** extend the shared foundation to cross-screen typography,
   source/freshness metadata, chart/legend primitives, sheets, inspectors, and
   loading/error/stale states through small component-level migrations.
5. **P1-03:** prepare Maps Explore/Animate/Inspect specifications for owner
   approval; do not change navigation or information architecture yet.

## Progress Log

### November 29, 2026 - P0-01 Almanac date clarity

- Implemented the first safe P0 increment in `app/(tabs)/almanac.tsx`.
- Replaced the four wrapping header metadata pills with a single source,
  coverage, and freshness strip to reduce duplication and narrow-screen crowding.
- Added explicit Observed day, Forecast day, and Seasonal normal states for the
  selected date. The Today control now has a selected/disabled state and the
  day navigation controls expose accessible labels and disabled state.
- `npx tsc --noEmit`, `npm run lint -- --quiet`, and `git diff --check` pass.
- Status remains **in progress** until 320dp, large-screen, and 1.0x/1.3x/1.5x
  Android font-scale screenshots verify the reported overlap is resolved.

### November 29, 2026 - P0-02 Derived-data contract

- Added `docs/derived-data-contract.md` as the code-backed contract for Sky
  Score, marine, aviation, and Almanac source, derivation, rounding, freshness,
  unavailable-state, and safety behavior.
- Removed fabricated NOAA tide fallback values. A failed tide request now has an
  explicit unavailable state instead of a realistic-looking synthetic curve.
- Aligned Sky Score widget cloud layers to the advertised best observing-window
  hour where that canonical timestamp is available.
- Added executable derived-data tests for unavailable Sky Score, marine, and
  aviation values plus Sky Score window selection; `npm run test:derived-data`
  passes.
- Removed the device-time fallback for missing official marine forecast issuance
  timestamps; the UI now says that issuance time is unavailable.

### December 1, 2026 - P1-01 Design-system foundation

- Migrated shared `Glass`, `Card`, and status surfaces plus the Land location,
  segmented-control, conditions, atmospheric-metric, and insights clusters to
  `useAppChrome` semantic colors and `styles/theme.ts` geometry tokens.
- Added named card and floating elevation tokens so content and map overlays
  preserve their existing visual hierarchy without unexplained values.
- Added selected/disabled/pressed accessibility semantics where controls were
  previously purely visual, and tabular numerals to reusable metrics.
- `npx tsc --noEmit`, `npm run lint -- --quiet`, `npm run test:derived-data`,
  and `git diff --check` pass. This is the foundation, not complete app-wide
  adoption: typography, source/freshness, chart/legend, sheet/inspector, and
  full data-state standardization remain active P1 work. Device screenshot
  evidence is required before a release can claim cross-mode visual acceptance.

### December 1, 2026 - P1-01 Map drawer containment

- Sky Details now opens in a compact map-first state. Its full sheet is bounded
  above the tab bar, has one vertical scroll owner, and reveals the detailed
  inspector only after an explicit expansion.
- Storm Scope now keeps its normal console to source, product, and overlay
  controls. Legend, nearby-radar selection, and secondary actions are an
  explicit disclosure rather than a long initial drawer.
- The map layer catalog now opens only active groups plus one default category;
  inactive categories remain collapsed until explicitly opened.
- `npx tsc --noEmit`, `npm run lint -- --quiet`, and `git diff --check` pass.
  Physical-device verification remains required for drag behavior and tab-bar
  clearance on compact and large Android screens.

### December 1, 2026 - P1-01 Cross-screen completion pass

- Expanded the shared type scale with explicit screen, section, card, metadata,
  and tabular-number roles so screens can reduce local one-off text treatment
  without flattening OMNIwx's atmospheric visual hierarchy.
- Added one source/freshness metadata primitive and migrated Hourly forecast
  provenance, Marine observation provenance, and Space Weather source rows to
  it. The primitive keeps source and update language separate from freshness;
  it never manufactures a fresh state when a provider does not supply one.
- Added a semantic stale status treatment to the shared status surface and
  migrated Aviation's repeated segmented/help chips to the shared chip control.
- This closes the Phase 2 code pass. Device validation remains open for Samsung
  One UI at 1.0x, 1.3x, and 1.5x font scales, including drawer drag, tab-bar
  clearance, chart legends, unavailable/stale states, and moving backgrounds.

## Decisions Requiring Owner Approval

- Any five-destination navigation model, tab removal, or deep-link migration.
- Any radar publisher activation, scheduler change, or infrastructure spend.
- Paid entitlement, subscription, licensing, or commercial-data activation.
- Implementation of the P2 concepts beyond specifications and prototypes.

## Update Procedure

After work is completed, update the relevant row with the exact files changed,
automated results, device evidence, unresolved risk, and status. Keep live
production observations in [current-status.md](current-status.md); do not
duplicate them here.
