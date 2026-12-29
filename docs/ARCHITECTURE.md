# Pawlift Architecture

*Describes the Phase 2 implementation: web client (`src/`) + API server (`server/`) + shared fixtures.*

## Stack

| Concern | Choice | Reason |
| --- | --- | --- |
| Framework | React 18 + TypeScript (strict, `noUnusedLocals`, `noImplicitOverride`) | Component model, ecosystem maturity |
| Build | Vite 5 | Fast dev server, code-splitting for the ONNX runtime |
| Styling | Tailwind CSS 3 with a token-driven config | Design-system enforcement without a runtime |
| Routing | React Router 6 (`BrowserRouter`) | SPA routes incl. `/share/:shareId` |
| Motion | Framer Motion | Restrained page/element transitions |
| Icons | lucide-react | Consistent stroke icons |
| Fonts | Fontsource Variable Inter + Fraunces | Self-hosted, no external requests at runtime |
| ML runtime | onnxruntime-web (dynamic import only) | Client-side inference when the artifact exists |
| Tests | Vitest 2 + Testing Library (jsdom) | 61 tests across 13 files |
| Persistence | localStorage via a storage module | Survives refreshes; swappable |

## Layer map (dependency direction: top → bottom)

```
pages/  components/            (presentation)
  └── state/DemoDataProvider   (React binding + backend auto-detection)
        └── services/dataService.ts   (single data-service interface)
              ├── LocalDemoDataService    (localStorage; offline/judge mode)
              └── RemoteDemoDataService   (backend; same interface)
                    └── services/backend/apiClient.ts
server/                        (Express 4 + node:sqlite — docs/API.md)
  ├── app.ts                   routes, validation, abuse controls
  ├── db.ts                    ALL SQL (repository layer)
  ├── shelterRanking.ts        server routing port of the client formula
  ├── rateLimit.ts             device sliding-window limiter
  └── perceptual.ts            duplicate-photo detection (aHash distance)
shared/demo-fixtures.json      SINGLE source of seed truth (client + server)
services/scoring/*             (scoring engines — client-side only)
lib/                           (format, hash, id, validation, image, perceptualHash — pure)
config/                        (appConfig, model manifest contract)
types/domain.ts                (strict domain model)
```

Nothing above the services layer imports React-only code; the server never imports client runtime code (only `APP_VERSION` and the shared JSON fixtures).

## Key services

### `DemoDataService` (`services/dataService.ts`)

The single data interface: `init / reset / getState / subscribe / setFeaturedAnimal / getShelterRanking / getAnimalRanking / createOwnerBoost / createSponsorShare / resolveEntry / attachSponsorToCard / createShareCard / getShareCard / updateShareCardMessage / createAnimal / updateAnimal / getShareCardRecord? / getStats / filterLedger`.

- `LocalDemoDataService` is the Phase 1 implementation (in-memory state + localStorage persistence, seeded from `data/seed`).
- React components consume it exclusively through `useDemoData()` (context). A backend implementation can replace the class without touching UI code.
- Business rules enforced here: exactly one featured animal; pending entries resolve after `PENDING_TTL_MS` (2.5 s) or on next-init sweep; sponsor budget drawdown happens exactly once per entry; budget exhaustion creates a **visible rejected entry**; cards capped at 8 stored entries; persistence failure surfaces a non-fatal warning instead of data loss.

### Ranking (`services/ranking.ts` + `server/shelterRanking.ts`)

Pure functions over state: `rankShelters` (45% need + 15% fundability gap + 25% spotlight fairness + 15% recent support deficit) and `rankAnimals` (55% need + 20% fundability gap + 15% featured bonus + 10% care tenure). Weights are published in UI copy. Deterministic; tested.

The server keeps its own port of `rankShelters` for transparent boost routing. **Parity is enforced by a test** (`src/services/rankingParity.test.ts`) across five state scenarios — the UI's explanation can never contradict where the server actually routes a boost.

### Backend (`server/`)

- **Interface continuity:** `RemoteDemoDataService` implements the same `DemoDataService` as the local service; `DemoDataProvider` probes `GET /api/health`/`bootstrap` at startup and switches implementations transparently (offline → local mode, silently).
- **Server-side invariants:** budget reservation in a `BEGIN IMMEDIATE` transaction; pending→simulated settlement sweep (on TTL, on boot, on reads); idempotency keys unique **per device** (partial index — cross-device keys coexist, replays never leak other devices' data); device rate limits via a **transactional** `rate_limit_hits` sliding window with a global sweep against device-id rotation; entry ownership on settle; score-event device-ownership verification; share-card owner-scoped upsert. Full methodology + findings: `docs/SECURITY_AUDIT.md`.
- **Migrations:** `server/migrations.ts` holds the ordered schema (`v1` core tables, `v2` adds `share_cards`, `model_metadata`, `security_events` and `fundraising_actions.score_event_id`); `PawliftDb` applies pending migrations transactionally at open and records `meta.schema_version` (`docs/DATABASE.md`).
- **Structured logging:** `server/logger.ts` emits one JSON line per request and per significant decision (migration applied, animal created, throttle/reject), level-filtered by `LOG_LEVEL`; no `console.*` in the server.
- **Admin visibility:** every allow/throttle/reject decision lands in `security_events`, readable with the deployment's `ADMIN_TOKEN` via `GET /api/admin/security-events` (timing-safe compare; absent token → the endpoint reports `admin_disabled` rather than pretending).
- **Async interface:** action methods on `DemoDataService` return Promises so both implementations share one contract; UI handlers await them and surface refusals as toasts (no silent failures).
- **Static + API in one process:** production serves `dist/` with a CSP (`server/app.ts` → `SPA_CSP`) and the API on the same origin; dev uses the vite proxy.
- **Abuse controls & privacy:** score events carry score metadata + a 16-hex on-device aHash — never the photo; details in `docs/API.md §Abuse controls`.

### Scoring (`services/scoring/`)

- `types.ts` — `FundabilityScorer`, `ScoreResult`, `PhotoDiagnostic`, `PhotoSuggestion`, `ModelMetadata`, `ConfidenceInfo`.
- `pixels.ts` — pure RGBA measurement (luma, clipping, Laplacian sharpness, warmth, centre-vs-edge prominence). Unit-tested with synthetic buffers.
- `demoScorer.ts` — `DemoHeuristicScorer`: documented trapezoid/band curves → weighted composite; deterministic; SHA-256-fingerprinted engine revision; subject confidence always `null`; source always `demonstration-heuristic`.
- `onnxScorer.ts` — `OnnxModelScorer` + `resolveScoringService()`. The resolver fetches `/models/manifest.json` (JSON content-type enforced against SPA fallbacks), validates it with `parseModelManifest`, and activates ONNX inference. The dynamic import code-splits onnxruntime-web (≈30 MB wasm) out of the main bundle — deployments without a model never download it. Confidence stays `uncalibrated` until real calibration ships.
- Consumers depend only on the interface, so swapping engines requires zero UI changes.

### Integrity encoded in types (`types/domain.ts`)

- `Shelter.fictional: true`, `Animal.demonstrationOnly: true` — literal `true` required.
- `LedgerEntryStatus = 'pending' | 'simulated' | 'rejected'` — no success-with-real-money state exists.
- `ScoreResult.source` and `ShareCard.scoreIsDemonstration` force every display surface to decide how to label a number.

## Rendering & canvas pipeline (`lib/image.ts`)

`prepareImageFile` decodes the upload, downscales to ≤1280 px JPEG (quality 0.86) — this is the only copy kept. `renderShareCardPng` draws the 1080×1350 card (brand mark, photo, Fraunces/Inter text, shelter line, italic message, sponsor + simulation footer) and returns a PNG blob; nothing is uploaded. `extractPixels` feeds measurements.

## State & reactivity

`DemoDataProvider` instantiates the service once (module-level singleton per page load), subscribes on mount, and exposes `{ service, revision, initWarning, stats }`. Components re-render on `revision` bumps; `stats` is memoized off it.

## Error handling & resilience

- Top-level `ErrorBoundary` renders an honest failure screen (never a blank page); it logs the error.
- Toasts carry validation errors, camera failures, clipboard denials, sponsor rejections, storage warnings.
- Corrupt/unparseable stored state resets to seed data **with a visible warning**.
- The scoring resolver treats any manifest problem (404, HTML fallback, malformed JSON, bad schema) as "not connected" and always yields a working demo scorer.
- Abort signals cancel in-flight analysis; refresh-swept pending entries keep the ledger coherent.

## Asset strategy

AI-generated editorial portraits for the six fictional animals + hero + one deliberately poor sample photo (`public/images/`, optimized with ImageMagick, ≤ 250 KB each). `public/models/` ships only a README — no fabricated artifacts.

## Testing map

| File | Covers |
| --- | --- |
| `dataService.test.ts` | seeding, boosts, pending→simulated, sponsor drawdown & rejection, refresh persistence, corrupt-state recovery, filters, cards, notifications |
| `ranking.test.ts` | determinism, deficit/fairness terms, featured bonus, transparent routing |
| `pixels.test.ts` | measurement correctness on synthetic images |
| `demoScorer.test.ts` | weight sum, honesty labels, deterministic suggestions, thresholds |
| `model.test.ts` | manifest schema validation |
| `validation/format` | upload rules, formatting |
| `*Page.test.tsx` | render + interaction flows for Home, Ledger (create/filter/resolve), Share (not-found), Score (disclosure & samples), Shelter (single-featured flow, modal), About (Not connected), NotFound |

## Known limitations

The authoritative, continuously maintained list of bugs, loopholes and accepted risks is **[`docs/BUG_LOG.md`](docs/BUG_LOG.md)** — entries there supersede any summary here. Highlights at Phase 1.1:

1. Canvas-dependent rendering is exercised in real browsers, not jsdom (tests stub canvas).
2. The demo ledger is client-trust data (RISK-001): tampering only affects the tinkerer's own simulated values; the server-authoritative ledger lands in Phase 2 at the same `DemoDataService` boundary.
3. Share links resolve only on the creating device (RISK-002) — a consequence of the on-device privacy guarantee.
4. Model artifact integrity is enforced at load time (SEC-002); authenticity/signing awaits a distribution story (SEC-003 / BACKLOG-002).
5. No CSP yet (SEC-004 / BACKLOG-001); pending-entry sweep is inefficient (BUG-004).
