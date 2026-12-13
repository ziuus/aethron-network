# Takeover baseline
At 0fe4957 plus the uncommitted application files, 41 tests passed and both web remotes built. The UI called two missing BFF routes. Empty JSON commands, the simulator response shape and below-range readings prevented a credible recovery run. Startup and scan scripts were missing. The root Compose file lacked logical replication and Connect. Previous Android, broker and alert evidence covered separate fixtures. Priorities are execution safety, reproducible recovery, current runtime evidence and submission materials.

## Current status (`d8b4d14`)
All takeover baseline gaps above are resolved: `npm run check` passes 68 tests across 9 suites, Docker Compose runs Postgres (logical replication), Redis, MongoDB, Redpanda, Debezium Connect, and Prometheus, and both Simulation (`4601`) and Live (`4611`) environments are verified end-to-end with `NetworkReconfigGraph` and PWA support.

Remaining external/production gaps:
- Live Operations blocks unconfigured external carrier/ERP dispatch with HTTP `409` and stores reorder drafts locally.
- Real IoT temperature probes and truck GPS/ELD hardware streams are not connected (authenticated telemetry HTTP ingestion and simulator exist).
- Local-only single-node HTTP deployment with file-seeded bootstrap credentials (needs TLS/HTTPS, OIDC/SSO, and HA hosting for commercial use).
- iOS native runtime execution is unverified on Linux (Expo iOS bundle exported only).
