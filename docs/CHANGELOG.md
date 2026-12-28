# Changelog

All notable changes to Pawlift. This project adheres to [Semantic Versioning](https://semver.org/).

## [0.2.0-phase2] — 2026-12-28

### Added — Backend & persistence
- Lightweight API server (`server/`, Express 4 + `node:sqlite`, zero native deps): the six contracted endpoints — `GET /shelters`, `GET /animals?shelter=`, `POST /score-event`, `POST /actions/boost`, `POST /actions/share`, `GET /ledger?shelter=` — plus `/bootstrap`, `/campaign(/featured)`, `/actions/:id/settle`, `/demo/reset`, `/health` (`docs/API.md`).
- SQLite schema for shelters, animals, sponsors, devices, fundraising_actions, score_events, campaign, rate_limit_hits (`docs/DATABASE.md`); transactional sponsor-budget reservation; server-side pending→simulated settlement sweep; seed source shared with the client via `shared/demo-fixtures.json` (fixture drift impossible).
- `RemoteDemoDataService` implementing the existing `DemoDataService` interface; the provider auto-detects the backend at startup and falls back to the local demo service when it is unreachable — the app is fully functional in both modes.

### Added — Abuse controls (server-enforced)
- Device-based sliding-window rate limits (advertised via `/bootstrap.rateLimits`; `429 + Retry-After`).
- Idempotency keys for duplicate-action protection (unique in the DB).
- On-device 64-bit perceptual hash (aHash) sent with score events for duplicate-photo detection — the photograph never leaves the browser.
- Strict input validation, 16 KB body cap, entry-ownership checks on settle.

### Added — Deployment & ops
- Single-service production topology (API + SPA on one port) with a production **Content-Security-Policy** (`BACKLOG-001` completed for the served app), nosniff + Referrer-Policy headers.
- `Dockerfile` (multi-stage, production-deps-only runtime, `ALLOW_DEMO_RESET=false` baked), `.dockerignore`, `npm run build:server` / `npm start`.
- Dev proxy `/api` → `:8787`.

### Added — Documentation
- `docs/API.md`, `docs/DATABASE.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md`, `docs/USER_GUIDE.md`, this changelog; `docs/ARCHITECTURE.md` superseded by `docs/ARCHITECTURE.md`.

### Fixed
- BUG-006: refused boost actions on the ledger screen were silently ignored — now surfaced with an explicit error toast.

### Tests
- Suite grows 69 → **108 tests / 20 files**, adding API integration (supertest), rate-limit math, perceptual detection, aHash packing, and the client↔server ranking parity guarantee. `npm audit`: 0 vulnerabilities.

## [0.1.1-phase1.1] — 2026-12-28
- Security pass: toolchain upgraded to patched majors (vite 8, vitest 5, jsdom 31, react-router 7) — `npm audit` 0; ONNX artifact SHA-256 verified with WebCrypto before execution; quota pruning preserves ledger-referenced cards; mobile-nav focus containment; modal dead-class fix; `docs/BUG_LOG.md` established (permanent log + protocol).

## [0.1.0-phase1] — 2026-12-28
- Initial complete web application: Home, Photo scoring, Share cards, Fundraising ledger, Shelter desk, About/methodology; on-device scoring with demonstration heuristic engine + ONNX adapter; simulated-only fundraising ledger; transparent published-weight rankings; local persistence with refresh survival; 60 tests; docs (product overview, web architecture, design system, features).
