# Pawlift API (v0.2.0)

Base URL: **`/api`** (same origin). In development, vite proxies `/api` → `http://localhost:8787`. In production the API server serves the SPA itself, so there is no CORS surface by default. If you host the SPA separately, set `CORS_ORIGIN` on the server and `VITE_API_BASE_URL` on the client.

**Transport rules**
- JSON only; request bodies are capped at **16 KB** — photographs are never uploaded (on-device inference; see `docs/ARCHITECTURE.md`).
- Every `/api` route except `GET /health` requires an `X-Device-Id` header (8–64 chars of `[A-Za-z0-9_-]`; the client sends a pseudonymous UUID stored locally).
- Errors return `{ "error": { "code": string, "message": string } }` with an appropriate HTTP status. The client never silently swallows an error: refused actions surface as toasts, and rate-limited actions explain the wait.

---

## Endpoints (required contracts)

### `GET /shelters`
All demonstration shelters. Response: `{ shelters: Shelter[] }` — camelCase, `fictional: true` always.

### `GET /animals?shelter={id}`
Animals, optionally filtered by shelter. Unknown shelter → `404 unknown_shelter`. Response: `{ animals: Animal[] }`.

### `GET /animals/:id`
One demonstration animal with its shelter association and derived `ageLabel`. Unknown id → `404 unknown_animal`.

### `POST /animals` · `PATCH /animals/:id`
Shelter-desk writes for demonstration records (rate limit: 15 per 10 min).
```json
{ "name": "Maple", "species": "cat", "ageMonths": 7, "needScore": 64, "fundabilityDemo": 58, "shelterId": "shl_riverbend", "breedLabel": "Domestic shorthair", "bio": "…" }
```
`name` 1–60 chars, `species` ∈ `dog|cat|rabbit`, `ageMonths` 0–480, `needScore`/`fundabilityDemo` 0–100, `shelterId` must exist (else `404 unknown_shelter`). `PATCH` accepts any subset; `name` cannot be emptied. New records use the shared placeholder portrait — **no photo upload exists**. `fundabilityDemo` is a demonstration value, never a real adoption prediction. Records are created `demonstrationOnly: true`.

### `POST /score-event`
Telemetry for abuse controls. **No image data.**
```json
{ "score": 64, "source": "demonstration-heuristic", "engine": "demo-heuristic", "durationMs": 42, "phash": "a1b2c3d4e5f60718" }
```
`score` 0–100 or null; `source` required; `phash` optional 16-hex on-device perceptual hash.
Response `201`: `{ "id": "sce_…", "accepted": true, "duplicateSuspected": boolean, "nearestDistance": number|null }` — the client persists `id` (device-local) and sends it as `scoreEventId` on subsequent simulated actions, tying them to a verified analysis. `duplicateSuspected` becomes true once the same device sends an **identical** hash ≥3 times inside the window.

### `POST /actions/boost`
```json
{ "amountUsd": 2, "shelterId": "transparent", "animalId": null, "shareCardId": "PWL-7K3M9Q", "idempotencyKey": "uuid" }
```
- `amountUsd` must be one of **2, 5, 10**.
- `shelterId` `"transparent"` (default) routes to the server-computed top-ranked shelter under the published formula; a concrete id must exist.
- `idempotencyKey` enables **duplicate-action protection**: a repeated key **from the same device** returns the original entry (`{ entry, replayed: true }`, HTTP 200) instead of creating a second entry. Keys are device-scoped — the same key from a different device creates its own entry and never reveals another device's data.
- `scoreEventId` (optional) must reference a score event **owned by this device** — otherwise `403 not_owner`; unknown ids → `404 unknown_score_event`.

Response `201`: `{ entry, rankedShelter: { shelterId, rank, score }, replayed: false }`. Entries start `pending`; the demo processor settles them after `SETTLE_TTL_MS` (default 2.5 s) or on the next read sweep.

### `POST /actions/share`
Sponsor-backed share of `SPONSOR_SHARE_USD` ($5). Same shape as boost (no amount) plus the same `scoreEventId` ownership rules. Verification pipeline, in order: idempotent replay → rate limit → field validation → score-event existence + device ownership → duplicate-photo gate → transactional budget reservation + ledger insert + share-card confirmation. An exhausted budget or a flagged photo produces a **visibly recorded rejected entry** (HTTP 201, `entry.status: "rejected"`, `rejectionReason` set) — never a silent failure; rejections consume no budget.
Response: `{ entry, sponsor: { …, budgetRemainingUsd }, replayed }`. Ledger entries expose `scoreEventId` for auditability.

### `GET /ledger?shelter={id}&limit=`
Ledger entries, newest first (≤ 500). Statuses: `pending | simulated | rejected`. Every entry carries `note: "Simulated demonstration action — not real money."` and a `payerLabel`. Stale pending entries are settled by the read sweep.

---

## Supporting endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Liveness + version. No device id required. |
| `GET /sponsors` | Demonstration sponsors with `budgetStartUsd` / `budgetRemainingUsd` and the simulation disclosure. |
| `GET /model` | Model metadata (`connected`, name/version/sha256/input summary) — `connected: false` until a real artifact exists; the client renders an honest unavailable state. |
| `POST /share-cards` | Registers a card's **metadata** (id `PWL-XXXXXX`, score, message, links) — the photographic layer never leaves the owner's device. Owner re-registers update the record (`201`); the same id from another device → `409 share_card_conflict`. |
| `GET /share-cards/:id` | Cross-device card record: metadata + resolved `sponsorName` + `confirmationCount`; `imageAvailable` is always `false`. Unknown id → `404 unknown_share_card`. |
| `GET /admin/security-events` | Bearer `ADMIN_TOKEN` (timing-safe compare). Abuse-pipeline decisions (`allow | throttle | reject`) for deployment operators. `403 admin_disabled` when no token is configured, `403 admin_forbidden` on a wrong token; **failed attempts are audited and throttled** (20 per 10-min window ⇒ `429`), correct tokens are never throttled. |
| `GET /bootstrap` | One round-trip: shelters + animals + sponsor + campaign + ledger(200) + public rate limits + server ranking. Used by the client on startup. |
| `GET /campaign` | Featured animal, `featuredSince`, sponsor budget, server ranking. |
| `POST /campaign/featured` | `{ animalId }` → sets the single featured animal. |
| `POST /actions/:id/settle` | Owner settles their own pending entry early (403 `not_owner` for other devices). |
| `POST /demo/reset` | Demo-only: wipes simulated activity, restores the sponsor budget. Disabled with `ALLOW_DEMO_RESET=false` (Docker default) → `403 reset_disabled`. |

---

## Abuse controls (server-enforced)

| Control | Mechanism | Client experience |
| --- | --- | --- |
| Device rate limits | Sliding window per `X-Device-Id` per action (10 boosts / 10 shares / 30 score-events / 10 featured / 15 animal writes / 20 share-cards / 3 resets per 10 min, advertised via `/bootstrap.rateLimits`) | `429` + `Retry-After`; UI toast explains the wait; **no ledger entry** is created |
| Duplicate actions | `idempotencyKey` (UNIQUE in DB) — retries and double-clicks return the original response | Transparent replay; no duplicate ledger entry |
| Duplicate-photo spam | On-device 64-bit aHash sent with score events; identical hash ≥3× in window flags `duplicateSuspected` at score time, and a sponsor share tied to a flagged event is **visibly rejected** with a security event recorded | Flagged shares surface as `rejected` ledger entries explaining the decline (photo never leaves the device) |
| Score-event ownership | `scoreEventId` on simulated actions must belong to the sending device | `403 not_owner`; the UI only ever sends its own stored event id |
| Share-card takeover | Card ids are owner-scoped; foreign re-registration is refused | `409 share_card_conflict` |
| Admin visibility | Every throttle/reject decision lands in `security_events`, incl. failed admin attempts and demo resets | Inspectable via `GET /admin/security-events` with the deployment's admin token |
| Input validation | Strict schema checks on every field; 16 KB body cap; enum-constrained amounts; foreign-key constraints | `400 invalid_field` / `invalid_amount` with a clear message |
| Entry ownership | Settle restricted to the creating device | `403 not_owner` |

Known limitation (tracked RISK-003 in `docs/BUG_LOG.md`): limits are device-id based, so clearing site data rotates the id. IP-level limiting and server-side reputation belong to a real deployment gateway (Phase 2.3).

## Ledger status semantics

`pending` → accepted, demo processor has not resolved it yet → `simulated` (demo action completed; **not real money**) or `rejected` (recorded, e.g. sponsor budget exhausted). There is intentionally no "received funds" state.
