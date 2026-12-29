# Pawlift Backend Security Audit

**Date:** 2026-12-29 · **Scope:** full server surface (`server/` — Express 4 + `node:sqlite`) as shipped for Phase 2 · **Method:** attack-surface inventory → per-endpoint review → storage/concurrency review → adversarial testing (HTTP-level abuse simulation) → fix → regression-test → document.

Every finding below is either **fixed with a regression test** or **documented as an accepted, bounded demo risk**. Nothing is silently ignored.

---

## 1. Attack surface inventory

| Surface | Entry | Auth model |
| --- | --- | --- |
| `/api/*` (all routes) | HTTP JSON, `X-Device-Id` header | Pseudonymous client-asserted device id (8–64 chars `[A-Za-z0-9_-]`), validated server-side; no accounts by design |
| `/api/admin/security-events` | `Authorization: Bearer ADMIN_TOKEN` | Timing-safe compare, fail-closed (unset ⇒ `403 admin_disabled`), throttled (BUG-011) |
| `/api/demo/reset` | HTTP POST | Env gate (`ALLOW_DEMO_RESET`) + 3-per-window device limit |
| Static SPA | `express.static(dist)` + fixed `sendFile(dist/index.html)` | No filesystem interpolation of request paths |
| Database | SQLite WAL file, `PRAGMA foreign_keys = ON` | Server-only; no client DB access |
| Model manifest sync | `public/models/manifest.json` read at boot | Operator-controlled file; client independently verifies artifact SHA-256 before activation |

**No secrets exist in this project** — no payment provider, no credentials, no user data beyond pseudonymous device ids and labelled demonstration content. `ADMIN_TOKEN` is an operator visibility token, never shipped to the client, and is rejected if shorter than 16 chars.

## 2. Findings and resolutions

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| BUG-010 | **High** | **Idempotency keys were globally unique, not device-scoped.** Any device that obtained another device's key could (a) replay that device's ledger entry and read its payload (payer, animal, score-event linkage), or (b) pre-claim a key the victim would later use, turning the victim's real action into an unhandled `UNIQUE` violation (500, retry blocked). | **Fixed** — schema **v3** migration rebuilds `fundraising_actions` with a *partial* per-device unique index `(device_id, idempotency_key) WHERE idempotency_key IS NOT NULL`; lookup is device-scoped. Tests: cross-device coexistence, same-device replay intact, pre-claim no longer harms the victim, real v2→v3 file upgrade path. |
| BUG-011 | **Medium** | **Admin endpoint had no attempt limit** — `ADMIN_TOKEN` could be brute-forced indefinitely. | **Fixed** — failed attempts are audited (`admin-auth-failed` security events) and throttled (`admin-auth` bucket, 20 per 10-min window ⇒ `429 + Retry-After`); correct tokens never consume the bucket, so an operator can never be locked out by attacker noise. |
| BUG-012 | **Medium** | **Rate-limit store was unbounded and non-transactional.** Device-id rotation grew `rate_limit_hits` forever (abandoned devices' rows were never purged), and the read-then-insert pair could over-admit under interleaving. The concurrency test also exposed a **same-millisecond primary-key collision** that turned one of two parallel requests into a 500. | **Fixed** — admission wrapped in `BEGIN IMMEDIATE` (serialized, race-free); per-`(device, action)` timestamps are now monotonic (no PK collisions); a global sweep (amortized to once per window) purges rows abandoned by rotation; `evaluateWindow` counts future-bumped burst timestamps toward the limit (an upper-bound filter would have let bursts exceed the cap). Tests: 25 rapid consumes admit exactly 10; rotation rows purged; sweep amortized. |
| BUG-013 | **Medium** | **Silent numeric coercion on write paths.** `Number(body.x)` accepted `null → 0`, `"7" → 7`, `true → 1` — e.g. `ageMonths: null` created an animal aged 0 silently; string amounts/scores were coerced. Data-integrity issue on every write endpoint. | **Fixed** — strict JSON-number typing on `amountUsd`, `score`, `durationMs`, `ageMonths` (POST + PATCH), `needScore`, `fundabilityDemo`. Tests cover null/string/boolean rejections end-to-end. |
| OPS-001 | **Low (ops)** | **Auditing gaps:** demo reset (wipes *all* visitors' simulated data) and animal writes (change public rankings) happened without trace. | **Fixed** — both are recorded in `security_events` (`demo-reset`, `animal-write`). Note: reset intentionally clears prior audit rows (fresh demo state); the surviving `demo-reset` row records who/when. |
| OPS-002 | **Low (ops)** | Migrations + hot-reloading dev watcher: the watcher applied a *draft* migration to the dev DB mid-edit. | **Documented + recovered** (dev DB restored; correct v3 applied on boot). Rule added below in §5 — migrations are immutable once deployed. |

## 3. Verified clean (checked, holds, regression-protected)

- **SQL injection:** every query is parameterized; no string-built SQL anywhere (`grep`-audited across `db.ts`, `migrations.ts`, `rateLimit.ts`); query params (`?shelter=`, `?limit=`) parsed with type checks and caps (ledger limit ≤ 500).
- **Path traversal (hardened twice):** static serving uses `express.static` + a fixed `sendFile(dist/index.html)` fallback, and (OPS-003, 2026-12-29) a guard now **rejects traversal-shaped request paths outright** — encoded dots/slashes (`%2e`, `%2f`, `%5c`, `%00`, any case), raw backslashes/null bytes, empty `//` segments, double-encoded (`%252e`) and malformed (`%zz`) encodings — with a structured `404 not_found` + a `path-traversal` audit row, instead of the former silent SPA fall-through. Verified live with `curl --path-as-is` and by unit tests over every raw shape (`isSuspiciousRequestPath`), plus a regression that all legitimate SPA routes and assets still pass untouched. Strictly a narrowing of the fallback — it cannot weaken security.
- **Error hygiene:** no stack traces in any response; internal errors return `500 internal` with a generic message while logging server-side as structured JSON.
- **Budget integrity:** sponsor budget reservation runs inside `BEGIN IMMEDIATE`; **10 concurrent $5 shares against a $20 budget yield exactly 4 accepted + 6 visible rejections + $0 remaining** (concurrency regression test — the Node equivalent of the planned Go harness).
- **Ownership:** score events, ledger settlements and idempotency replays are all device-scoped; share-card metadata is owner-scoped with `409` on foreign claims.
- **Fail-closed admin:** unset `ADMIN_TOKEN` ⇒ `403 admin_disabled`; wrong token ⇒ `403 admin_forbidden` (then throttled); timing-safe comparison.
- **Abuse pipeline:** rate limits on every mutating action (incl. animal writes, share cards, admin failures, resets); duplicate-photo spam is *visibly rejected* in the ledger without consuming budget; spoofed score events (`403 not_owner`) and unknown ids (`404 unknown_score_event`) are refused.
- **Input bounds:** 16 KB body cap; field length caps; enum checks; species/amount/status CHECK constraints at the SQL layer; `JSON.parse` with specific field access (no prototype-pollution sink).
- **Headers/CSP:** production CSP (`frame-ancestors 'none'`, no inline scripts beyond `wasm-unsafe-eval`), `X-Content-Type-Options`, `Referrer-Policy`.
- **Dependencies:** `npm audit` 0 vulnerabilities; minimal dependency set (no native addons).

## 4. Residual risks (documented, bounded — see `docs/BUG_LOG.md` §RISK)

- **Device identity is client-asserted.** Without accounts, anyone can claim any device id. Bounded consequences: they can act *as* that device (spend its rate-limit budget, settle its entries, flag its phash history — all rate-limited, all simulated/labelled) but cannot read secret data (none exists) or gain anything real. IP-level limiting, sessions/real authentication and reputation systems belong to a deployment gateway (Phase 2.3+).
- **`/api/demo/reset` is multi-user destructive** on demo deployments (by design; gated by `ALLOW_DEMO_RESET`, rate-limited, now audited).
- **Public write surface on demonstration records** (animals, featured pick): intentional for the demo; protected only by rate limits; all changes are labelled demonstration data and now audited. A real deployment requires authentication/authorization before any write path.
- **Share-card ids** are 6 chars from a 31-char alphabet (~887M space); the payload is public metadata only (photo never leaves the owner's device).

## 5. Operational rules added by this audit

1. **Migrations are immutable once deployed.** Never edit an applied migration; fix forward with a new version. (The dev watcher applied a draft migration mid-edit — dev DB was reset and the correct v3 applied; production deployments must treat `migrations.ts` entries as append-only.)
2. **Databases are migrated at boot only**, inside `BEGIN IMMEDIATE`, recorded in `migrations` + `meta.schema_version` — restart to upgrade; no runtime migration API exists.
3. **Admin tokens** go in env only (`ADMIN_TOKEN`, ≥16 chars); never in code, logs or the client.

## 6. Tooling note — Go harness (requested, not installable here)

The task requested installing Go for backend attack tooling. Outcome: **not installable in this environment** — `go.dev`/`dl.google.com` (official binaries) and `archive.ubuntu.com` (apt) are network-blocked, PyPI has only a placeholder `golang 0.0.3` squatting package (executing that would itself be a supply-chain backdoor — refused on principle), and the only trusted remaining source (`golang/go` source on GitHub) requires a bootstrap toolchain downloaded from the blocked `go.dev`. An equivalent harness was therefore built **in Node** and shipped as regression tests (`server/api.security.test.ts`): parallel HTTP abuse simulation (budget overspend, idempotency races) plus per-window rate-limit stress. The recipe for the Go version, when tooling is available: a small `attack-harness` module spawning N goroutines of `net/http` clients against `/api/actions/share` with independent score events, asserting budget invariants via `/api/sponsors` — the Node tests define the exact expected outcomes (4 accepted / 6 visible rejections / 0 remaining / no 500s).

## 7. Improvements adopted without a defect (hardening)

- **OPS-003 (2026-12-29):** traversal-shaped paths (`%2e%2e`, `..%2f`, `%252e…`, `//`, malformed encodings) previously fell through to the SPA fallback (safe but scanner-unfriendly 200s). They are now rejected explicitly with a structured 404 + audit event; the decision function is exported and unit-tested over every raw shape, and legit routes/assets are regression-tested to be unaffected.

## 8. Repeatable checklist

1. `npm audit` — must be 0 vulnerabilities.
2. `grep -rn "exec(\`\|\${" server/*.ts` — no dynamic SQL (all `prepare(...)` with bound params).
3. `npm test` — includes `server/api.security.test.ts` (BUG-010…013 regressions, traversal, stack-leak, concurrency).
4. Manual: boot with `ADMIN_TOKEN` set/unset; confirm `admin_disabled` vs authorized 200; 21 wrong tokens ⇒ 429.
5. Manual: `curl --path-as-is` traversal probes against the production bundle — expected: structured `404 not_found` + `path-traversal` audit rows; legit routes stay 200.
6. Re-run the concurrency test after any change to budget/ledger code.
