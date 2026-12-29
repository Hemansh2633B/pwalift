# Changelog

All notable changes to Pawlift. This project adheres to [Semantic Versioning](https://semver.org/).

## [0.2.0-phase2] — 2026-12-28 (completion pass 2026-12-29)

### Added — Backend & persistence
- Lightweight API server (`server/`, Express 4 + `node:sqlite`, zero native deps): the six contracted endpoints — `GET /shelters`, `GET /animals?shelter=`, `POST /score-event`, `POST /actions/boost`, `POST /actions/share`, `GET /ledger?shelter=` — plus `GET /animals/:id`, `POST`+`PATCH /animals`, `GET /sponsors`, `POST`+`GET /share-cards`, `GET /model`, `GET /admin/security-events`, `/bootstrap`, `/campaign(/featured)`, `/actions/:id/settle`, `/demo/reset`, `/health` (`docs/API.md`).
- **Versioned migration runner** (`server/migrations.ts`): ordered `MIGRATIONS` applied inside `BEGIN IMMEDIATE`, recorded in a `migrations` table, `meta.schema_version` maintained; survives demo resets.
- SQLite schema for shelters, animals, sponsors, devices, fundraising_actions, score_events, campaign, rate_limit_hits **+ v2 tables `share_cards`, `model_metadata`, `security_events` and the `fundraising_actions.score_event_id` audit link** (`docs/DATABASE.md`); transactional sponsor-budget reservation; server-side pending→simulated settlement sweep; seed source shared with the client via `shared/demo-fixtures.json` (fixture drift impossible).
- Structured JSON logging (`server/logger.ts`, `LOG_LEVEL`): one line per request plus migration/decision/action logs — no `console.*` in the server.
- `RemoteDemoDataService` implementing the existing `DemoDataService` interface; the provider auto-detects the backend at startup and falls back to the local demo service when it is unreachable — the app is fully functional in both modes.

### Added — Shelter management & share workflow (full loop)
- **Animal editor UI** on the shelter desk: add/edit demonstration records (name, species, age, shelter, need/fundability values, bio) through the same service layer in both modes; shared validation; derived age labels; placeholder portrait — no photo upload exists anywhere.
- **Share-card metadata registration**: card creation registers id/score/message with the backend (photo bytes never leave the device); owner re-registers update; foreign devices get `409 share_card_conflict`.
- **Cross-device card retrieval**: an unknown card id now shows the server record (score, sponsor attribution, confirmation count) with an honest "photo stays on the owner's device" explanation, then a proper not-found state only when the server has no record either.
- **Share confirmations**: sponsor shares linked to a card increment its `confirmationCount`; the owner's card view shows the count and the attribution sponsor.
- **Score-event linkage**: score events return a server id which the client stores and attaches to boosts/sponsor shares — actions cite the verified analysis that backed them.

### Added — Abuse controls (server-enforced)
- Device-based sliding-window rate limits (advertised via `/bootstrap.rateLimits`; `429 + Retry-After`), including animal-write and share-card budgets.
- Idempotency keys for duplicate-action protection (unique in the DB).
- On-device 64-bit perceptual hash (aHash) sent with score events for duplicate-photo detection — the photograph never leaves the browser; a sponsor share backed by a flagged photo is **visibly rejected** and logged.
- Score-event device-ownership verification on simulated actions (`403 not_owner`).
- Strict input validation, 16 KB body cap, entry-ownership checks on settle, share-card id pattern + owner-scoped upsert.
- Admin visibility: `GET /admin/security-events` (Bearer token, timing-safe compare) exposes every allow/throttle/reject decision.

### Added — Deployment & ops
- Single-service production topology (API + SPA on one port) with a production **Content-Security-Policy** (`BACKLOG-001` completed for the served app), nosniff + Referrer-Policy headers.
- `Dockerfile` (multi-stage, production-deps-only runtime, `ALLOW_DEMO_RESET=false` baked), `.dockerignore`, `npm run build:server` / `npm start`.
- Dev proxy `/api` → `:8787`.

### Added — Documentation
- `docs/API.md`, `docs/DATABASE.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md`, `docs/USER_GUIDE.md`, this changelog; `docs/ARCHITECTURE.md` superseded by `docs/ARCHITECTURE.md`.

### Security hardening (2026-12-29 audit — `docs/SECURITY_AUDIT.md`)
- **BUG-010 (high):** idempotency keys are now device-scoped (schema **v3** partial unique index + scoped lookups) — another device's key can neither replay someone else's ledger entry nor break a victim's retry via a pre-claimed key. Real v2→v3 upgrade tested and verified live.
- **BUG-011 (medium):** admin endpoint attempts are audited and throttled (20 failures per window ⇒ `429`); correct tokens are never throttled.
- **BUG-012 (medium):** rate limiting is transactional (`BEGIN IMMEDIATE`), per-device timestamps monotonic (same-millisecond collisions no longer produce 500s), and a global sweep bounds table growth from device-id rotation.
- **BUG-013 (medium):** strict JSON-number typing on all write paths (`null`/string/boolean coercion refused).
- Audit trail added for demo resets and animal writes; path traversal, stack-leak and parameterization verified clean; concurrency proof added (parallel shares cannot overspend: 4 accepted / 6 visible rejections / $0 remaining).
- Traversal-shaped paths (`%2e%2e`, `..%2f`, double-encoded, `//`, malformed encodings) are now **rejected explicitly** with a structured 404 + `path-traversal` audit event instead of silently falling through to the SPA — a strict narrowing with all legitimate routes regression-tested unaffected (OPS-003).
- Suite grows 141 → **157 tests / 25 files**; `npm audit` 0; typecheck 0; build clean.

### Fixed
- BUG-006: refused boost actions on the ledger screen were silently ignored — now surfaced with an explicit error toast.
- Share-card registration: an owner refreshing their card's metadata received `409 share_card_conflict` (upsert conflated update with foreign-device conflict) — now `201` with the update applied, conflict only for other devices.
- Empty optional strings (`message: ""`) were rejected by the server's string validator — now accepted; required fields still enforced.
- Tall modal dialogs could clip on short viewports — the panel now scrolls vertically (`max-h` + `overflow-y-auto`).

### Tests
- Suite grows 69 → **108 tests / 20 files**, adding API integration (supertest), rate-limit math, perceptual detection, aHash packing, and the client↔server ranking parity guarantee. `npm audit`: 0 vulnerabilities.
- Phase 2 completion pass grows the suite further to **141 tests / 24 files**, adding the migration runner, API v2 integration (animal CRUD, share cards, sponsor-share verification pipeline incl. duplicate-photo rejection and budget exhaustion, admin token paths), local animal management, the client↔server contract (incl. asserting photo bytes never appear in share-card registration), and the shelter animal-editor workflows.

## [0.1.1-phase1.1] — 2026-12-28
- Security pass: toolchain upgraded to patched majors (vite 8, vitest 5, jsdom 31, react-router 7) — `npm audit` 0; ONNX artifact SHA-256 verified with WebCrypto before execution; quota pruning preserves ledger-referenced cards; mobile-nav focus containment; modal dead-class fix; `docs/BUG_LOG.md` established (permanent log + protocol).

## [0.1.0-phase1] — 2026-12-28
- Initial complete web application: Home, Photo scoring, Share cards, Fundraising ledger, Shelter desk, About/methodology; on-device scoring with demonstration heuristic engine + ONNX adapter; simulated-only fundraising ledger; transparent published-weight rankings; local persistence with refresh survival; 60 tests; docs (product overview, web architecture, design system, features).
