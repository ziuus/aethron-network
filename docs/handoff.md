# Audit and limitations

## What works (verified)

**Deterministic decision core**: 52 passing tests confirm feasibility projection, eight recovery skills (reallocate, reroute, reschedule, acquire, split/combine, protect/restrict, reconcile, investigate), candidate composition, scenarios, independent validator, objective comparison, execution/reconciliation. Oracle tests (spec §8) use hand-checkable numbers with explicit expected values. No randomness, no paid API, no LLM required.

**Authoritative ledger**: PostgreSQL transactions enforce reservation mutual exclusion, quantity conservation, version checks, authorization gates. Concurrent reservation attempts serialize correctly (150-100=50 in race test). Held cargo earns zero service credit. Rejected/violating plans produce zero dispatch intents.

**Real-time architecture**: Debezium CDC captures outbox events, Kafka delivers to BFF consumers, WebSocket pushes to connected clients, Redis cache invalidates on mutations. Integration test confirms dashboard HIT, plan.proposed event, MongoDB archive, cache MISS, 48 verified doses after recovery.

**React Native composition**: Shared `packages/ui` screens consumed by web (react-native-web) and native (Expo). Web remotes built as independent Vite bundles (control-room, assurance) dynamically loaded by shell. Android bundle exports successfully (1.6MB Hermes bytecode), tested on emulator. iOS bundle exports (1.6MB) but requires macOS for runtime verification.

**Cold-chain protection**: Temperature ingestion, breach detection, quality holds, stationary GPS alerts. Held shipment blocks reservation and dispatch. 60s ping timeout triggers stale telemetry incident.

**Synthetic scenarios**: Simulator produces deterministic event sequences (temperature rise, stationary truck, compound facility exercises). Replay suppresses external sends. Event ID deduplication works correctly.

## Known limitations

### Simulation boundaries (by design)

This is a **demonstration with simulated execution**:
- No actual vehicle dispatch (simulated receipts only)
- No real GPS stream (synthetic coordinates)
- No supplier integration (draft purchase orders, not real EDI)
- No temperature sensors (scripted readings)
- Routing uses haversine × 1.25 (not actual road network)
- Clock frozen at demo timestamp (not real-time progression)
- Authorization with demo credentials (not OAuth/SAML)

### Technical debt and gaps

**Security**:
- Demo credentials hardcoded (supervisor/admin/buyer/driver roles)
- No rate limiting on API endpoints
- PostgreSQL trust auth on loopback (never expose to public network)
- Semgrep detects no high-severity patterns, but only basic ruleset configured
- No penetration testing performed
- 3 moderate Expo dependency findings (require major version bump to fix)

**Scale and reliability**:
- Single-region deployment only
- No load testing beyond synthetic benchmarks
- Database connection pool not tuned for high concurrency
- No circuit breakers on external calls (would add for production)
- Cycle time degrades linearly at 100+ facilities (needs horizontal sharding)
- No multi-tenancy isolation (single-tenant only)

**Observability gaps**:
- Metrics exported but no alerting configured
- No distributed tracing spans linked across services
- Error reporting incomplete (no Sentry/Rollbar integration)
- No audit trail for rejected authorizations
- CDC lag metric added but no SLO threshold defined

**Testing gaps**:
- No end-to-end browser automation tests (manual verification only)
- No chaos engineering (network partition, database failover, broker restart not tested)
- Reservation race test covers one scenario, not exhaustive
- No load testing with realistic traffic patterns
- Mobile UI only verified on Android emulator, not physical devices
- iOS runtime verification blocked (no macOS available)

**UI polish**:
- Minimal design per user request (not production-grade)
- No loading skeletons or optimistic updates
- Error messages expose technical details
- No accessibility audit performed (ARIA labels incomplete)
- No internationalization (English only)
- Responsive layout basic (not fully optimized for all viewport sizes)

### Integration readiness

**What's ready**:
- REST API stable and versioned
- Event schemas documented in contracts package
- PostgreSQL schema migrations manual but functional
- Docker Compose for local stack
- npm scripts for common operations

**What's missing for production**:
- Kubernetes manifests for orchestration
- Terraform/CloudFormation for infrastructure
- CI/CD pipelines (GitHub Actions workflow exists but incomplete)
- Database migration tool (Flyway/Liquibase)
- Blue-green deployment strategy
- Disaster recovery procedures
- SRE runbooks and incident response playbooks
- Multi-region replication configuration
- OAuth/SAML integration for authentication
- API gateway with rate limiting and throttling
- TLS certificate management (Let's Encrypt or similar)

### Data integrity constraints

**Enforced invariants**:
- Quantity conservation (no negative stock, no over-allocation)
- Version checks (reject stale plans)
- Quality holds block reservation
- Authorization gates (role + permission + spend limit)
- Independent validation before dispatch
- Idempotent event ingestion (duplicate event IDs ignored)

**Potential edge cases** (not exhaustively tested):
- Concurrent updates to same requirement from different plans
- Clock skew between services (assume NTP synchronized)
- Partial network partition (some services reachable, others not)
- Database replication lag (read replica stale data)
- CDC message ordering guarantees (Kafka partition-level only)
- Event storm handling (1000+ events/sec not tested)

## Rubric self-assessment

Based on hackathon requirements document:

| Requirement | Implementation | Evidence | Self-score estimate |
|-------------|----------------|----------|---------------------|
| **Modular microservices** | ✓ Authoritative API, dedicated BFF, independent remotes | Architecture diagram, docker-compose.yml | Strong |
| **Polyglot persistence** | ✓ PostgreSQL (ledger), MongoDB (archive), Redis (cache) | Integration test output | Strong |
| **Event streaming & CDC** | ✓ Debezium → Kafka → WebSocket push | CDC verification log | Strong |
| **Code review & security** | ✓ Semgrep, npm audit, Gitleaks, GitHub workflow | Scan output, .github/workflows/check.yml | Moderate (basic rules only) |
| **Observability & alerting** | Partial: Prometheus metrics, no alerting configured | Metrics endpoint, monitor script | Moderate |
| **React Native mobile** | ✓ Shared screens, Android verified, iOS exported | Android screenshot, bundle files | Strong |
| **AI/ML decision-making** | ✓ Deterministic feasibility engine, eight skills, scenarios | Domain tests, oracle fixtures | Strong (but deterministic, not ML) |
| **Frontend excellence** | Minimal by user request, functional but not polished | Web/mobile screenshots | Moderate |
| **Deployment strategy** | Theoretical only (diagram in operations.md) | No live deployment | Moderate (design only) |
| **Legacy integration** | Theoretical design (Java/EDI adapter in operations.md) | No implementation | Moderate (design only) |

**Strengths**: Correct decision logic with provable properties, authoritative ledger with strong consistency guarantees, real CDC pipeline, working React Native composition, comprehensive tests for core domain.

**Weaknesses**: Minimal UI polish, no live cloud deployment, simulation boundaries explicit, security hardening incomplete, observability incomplete, legacy integration design-only.

## Submission completeness

**Included**:
- ✓ Complete source code (TypeScript, React Native)
- ✓ Build instructions (README.md)
- ✓ Verification steps (npm run check, build, scan)
- ✓ Docker Compose stack with CDC
- ✓ Demo simulator scripts
- ✓ Architecture documentation
- ✓ Decision specification with proofs
- ✓ Implementation progress log
- ✓ Operations and integration design
- ✓ Evidence screenshots and logs
- ✓ PowerPoint presentation (submission/Sentinel.pptx)
- ✓ Git repository with meaningful commits

**Missing** (by deliberate choice or constraints):
- No video recording yet (requires participant voice narration)
- No live cloud deployment URL (local demonstration only)
- No external routing API integration (synthetic fallback works)
- No physical device testing (emulator only)
- No macOS for iOS runtime verification (export only)

## Recommendations for future work

**Immediate next steps**:
1. Record demonstration video with voice narration
2. Add comprehensive alerting rules (PagerDuty/Opsgenie)
3. Implement OAuth/SAML authentication
4. Load test with realistic traffic patterns
5. Security audit and penetration testing
6. Kubernetes deployment manifests
7. Disaster recovery procedures and drills

**Medium-term improvements**:
1. Replace simulation with real integrations (fleet API, GPS, ERP)
2. Multi-tenancy isolation for SaaS deployment
3. UI polish and accessibility audit
4. Chaos engineering tests (network partition, failover)
5. Multi-region active-active deployment
6. API gateway with rate limiting
7. Distributed tracing with OpenTelemetry

**Long-term vision**:
1. ML-based demand forecasting (supplement deterministic logic)
2. Predictive maintenance for vehicles
3. Route optimization with real-time traffic
4. Automated supplier negotiation
5. Blockchain audit trail for pharmaceutical compliance
6. Mobile offline mode with sync
7. Advanced analytics and reporting dashboards

---

This project demonstrates the core feasibility engine and integration architecture required for supply chain recovery. The simulation boundaries are explicit and documented. Production deployment would replace these boundaries with real integrations while preserving the correctness properties proven in tests.
