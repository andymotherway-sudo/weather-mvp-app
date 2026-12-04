# OMNIwx Documentation

This directory deliberately contains five living documents. They replace the
former collection of overlapping plans, audits, release notes, and runbooks.

| Document | Purpose |
| --- | --- |
| [product-roadmap.md](product-roadmap.md) | Product direction, priorities, and planned platform work. |
| [engineering-architecture.md](engineering-architecture.md) | System boundaries, data rules, UI system, and performance practices. |
| [radar-operations.md](radar-operations.md) | Radar architecture, cost controls, operational posture, and restart gates. |
| [release-and-quality.md](release-and-quality.md) | Current candidate, build evidence, release procedure, and device acceptance. |
| [commercial-and-privacy.md](commercial-and-privacy.md) | Commercial readiness, launch controls, analytics, and privacy policy. |

## Documentation Rules

- Record verified facts, including dates and evidence. Label plans as plans.
- Keep only the current release candidate in `release-and-quality.md`.
- Treat radar ingestion as paused unless `radar-operations.md` explicitly says
  otherwise. Never enable paid or high-volume data paths by implication.
- Keep secrets, private keys, account credentials, and provider tokens out of
  every document.
- Update the relevant canonical document in the same change as a material
  product, operational, or release decision.
