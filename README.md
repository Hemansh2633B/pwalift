# Pawlift

**ML-powered photo-fundability insights and transparent shelter fundraising — a competition prototype for the PetFinder.my AI Fur Good challenge.**

Pawlift turns a pet photograph into measured photo-fundability insights, directs simulated support through a published, transparent ranking mechanism, and records every action in a traceable ledger. It is an ML-powered fundraising product — not a donation website, not a chatbot, not a social network.

> **Status: Phase 1 — working web prototype.** Simulation only. No real payments. The trained model artifact is not connected yet; every score is an honestly-labelled rule-based demonstration result.

---

## What is real, what is simulated, what is not connected

| Layer | Status | Notes |
| --- | --- | --- |
| On-device photo processing | ✅ Real | Decode, resize, measurement and rendering all happen in your browser. Photos are never uploaded. |
| Photo diagnostics | ✅ Real measurements | Sharpness (Laplacian variance), exposure (mean luma + clipping), contrast (luma σ), subject prominence (centre-vs-edge), resolution, colour balance. |
| Fundability score | ⚠️ Demonstration | Weighted blend of the diagnostics above — deterministic and published on `/about`. **Not** the trained model. |
| Trained model (ONNX) | ❌ Not connected | Adapter is implemented and activates automatically when `public/models/manifest.json` exists (see `public/models/README.md`). |
| Shelter & animal data | ⚠️ Fictional demo data | Seeded, labelled `fictional` / `demonstrationOnly` in code and UI. Never presented as real organizations. |
| Ranking mechanism | ⚠️ Transparent heuristic | Published weights over seeded data. This is the documented predecessor of "Model B". |
| Money (boosts, sponsor shares, ledger) | ⚠️ Simulated only | Every entry is labelled *simulated / pending / rejected*. No payment provider, no transfers, no real sponsor payouts. |
| Pawpularity-derived model semantics | ✅ Honest framing | An engagement proxy — never claimed to predict donations. |

## Quick start

```bash
npm install
npm run server:dev  # terminal 1 — API + SQLite on :8787
npm run dev         # terminal 2 — web app on :5173 (proxies /api)
```

The app auto-detects the backend: if `:8787` is unreachable it falls back to the fully functional local demonstration mode. Other scripts:

```bash
npm run build        # typecheck + vite build + esbuild server bundle
npm start            # production single-service run (API + SPA) on :8787
npm test             # vitest suite (108 tests, 20 files)
npm run typecheck    # strict TypeScript (client + server configs)
docker build -t pawlift . && docker run -p 8787:8787 pawlift
```

## The six screens

| Route | Screen | What it does |
| --- | --- | --- |
| `/` | Home | Hero, how-it-works, featured demonstration animals, transparency section, ledger-derived impact stats (honest empty state on fresh install). |
| `/score` | Photo scoring | Drag-and-drop / file picker / camera capture, 8 MB + JPEG/PNG/WebP validation, on-device resize, on-device analysis, diagnostics, suggestions, share-card creation. |
| `/share/:shareId` | Share card | Locally-rendered 1080×1350 PNG card, download / Web Share / copy link, message editing, simulated boost tiers, simulated sponsor-backed share. |
| `/ledger` | Fundraising ledger | Totals, filters (all / owner boosts / sponsor shares / rejected), status vocabulary, mobile-stacked list, first-entry flow. |
| `/shelter` | Shelter desk | Overview, featured-animal campaign selection (exactly one at a time), animal + shelter rankings with published components, fundraising history, recent events, sponsor budget. |
| `/about` | Methodology | Ten documented sections including model version/SHA-256 ("Not connected"), synthetic-data disclosure, abuse prevention, on-device inference. |

## Architecture in one paragraph

Strict TypeScript React 18 + Vite + Tailwind, layered as `types → lib → services → state → components/pages`, backed since Phase 2 by a lightweight Node/Express API with SQLite (`node:sqlite`, zero native deps) implementing the six contract endpoints plus shelter-management writes, share-card metadata and an admin security-events view, a versioned migration runner, server-enforced abuse controls (device rate limits, device-scoped idempotency keys, perceptual-hash duplicate detection, score-event ownership) and a documented security audit with regression-tested fixes (`docs/SECURITY_AUDIT.md`). React components depend only on the `DemoDataService` interface; two implementations exist — `LocalDemoDataService` (localStorage, offline/judge-proof) and `RemoteDemoDataService` (backend) — and the provider auto-detects which to use at startup. Inference is client-side by design (ONNX Runtime Web, code-split so nothing model-related loads until a manifest exists).

Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · API: [`docs/API.md`](docs/API.md) · Database: [`docs/DATABASE.md`](docs/DATABASE.md) · Deployment: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) · Testing: [`docs/TESTING.md`](docs/TESTING.md) · User guide: [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) · Changes: [`docs/CHANGELOG.md`](docs/CHANGELOG.md).

## Connecting the trained model (Phase 2 entry point)

1. Export the model from the Kaggle notebook to ONNX and place it in `public/models/`.
2. Create `public/models/manifest.json` (format documented in `public/models/README.md`) with the file's **real** SHA-256.
3. Rebuild. `resolveScoringService()` picks the ONNX scorer automatically; the About page then displays the declared version and hash. No UI code changes.

## Integrity guarantees baked into the code

- `Shelter.fictional: true` and `Animal.demonstrationOnly: true` are required by the type system.
- Ledger entries can only have status `pending | simulated | rejected` — there is no "received" state.
- The demo engine reports `source: 'demonstration-heuristic'` and null subject confidence; the UI repeats the label at every surface (result panel, share card, About page).
- Impact statistics are computed only from ledger actions performed in the app. Fresh install ⇒ honest empty state.
- The repository contains no scraped PetFinder.my data; portraits are AI-generated for fictional animals.

## Security & bug tracking

Security is treated as non-negotiable:

- **Model artifacts are hash-verified before execution** — the ONNX file is fetched once, its SHA-256 is computed with WebCrypto and compared against the manifest; a mismatch refuses to load (`src/services/scoring/artifact.test.ts`).
- **`npm audit` is clean (0 vulnerabilities)** — toolchain upgraded to vite 8 / vitest 5 / jsdom 31 / react-router 7 at Phase 1.1.
- No `eval`-family APIs, no `dangerouslySetInnerHTML`, no secrets in source, `rel="noreferrer"` on all external links, schema-validated persistence with corrupt-data recovery.
- All known bugs, loopholes and accepted risks — and the protocol for filing new ones — live in **[`docs/BUG_LOG.md`](docs/BUG_LOG.md)**, which is maintained from Phase 1.1 onward. Entries there are never deleted; security findings are only closed by a verified fix or a written accepted-risk rationale.

## Repository

https://github.com/Hemansh2633B/pwalift
