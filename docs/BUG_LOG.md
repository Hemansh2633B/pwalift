# Pawlift — Bug & Security Tracking Log

**This log is the single, permanent record of known bugs, security findings, loopholes and accepted risks.** It starts at Phase 1.1 (2026-12-28) and is maintained from now on.

---

## 1. Protocol (how this log works)

- **Entries are never deleted.** They are added, updated in status, and kept as history. Superseded entries are marked `superseded by <ID>`.
- Every entry carries: **ID, date opened, severity, area, description, impact, status, and either the fix reference (commit/PR) or the accepted-risk rationale.**
- **Security policy — no compromise:** a security finding can only be closed in one of two ways: (a) a verified fix with a regression test or audit-evidence update, or (b) an explicit `accepted-risk` with a written rationale and, where possible, a mitigation deadline. Silence, scope-reduction, or "won't fix" without rationale are not valid closures.
- Severity scheme:

| Severity | Meaning |
| --- | --- |
| `critical` | Exploitable or integrity-breaking now (code execution, tampered artifacts executing, data destruction) |
| `high` | Real weakness or user-facing breakage; no known exploit chain in current deployment |
| `medium` | Correctness/robustness/hardening gap with bounded impact |
| `low` | Cosmetic, ergonomic, or efficiency issue; tracked to keep the zero-dead-ends standard |

- Status vocabulary: `open` → `in-progress` → `fixed` / `accepted-risk` / `deferred` (with target phase).
- IDs: `SEC-###` security, `BUG-###` functional, `A11Y-###` accessibility, `UI-###` interface, `RISK-###` accepted risk/loophole, `BACKLOG-###` planned hardening.
- **Regression rule:** every `fixed` entry must have a test or a repeatable verification step guarding it. If a bug cannot be covered by a test (e.g. canvas rendering in jsdom), the manual verification steps are written down in the entry.

## 2. Verification tooling used by this audit (repeatable checklist)

1. `npm audit` (full dependency tree, fail on any critical/high).
2. Grep sweep: `dangerouslySetInnerHTML`, `innerHTML =`, `eval(`, `new Function`, `document.write`, `javascript:` URLs, `window.open`, `postMessage`, WebSocket, secrets patterns (`api key|secret|password|token =`).
3. `target="_blank"` link audit (must carry `rel="noreferrer"`).
4. Dead/unreachable-code sweep (unused exports, dead Tailwind classes).
5. Integrity-review of ML pipeline: manifest schema validation → artifact hash verification → honest labelling.
6. Persistence review: schema validation on load, corrupt-data recovery, quota behaviour, prune safety.
7. `npm run typecheck` (strict), `npm test`, `npm run build` as gates.

## 3. Log

### Security

#### SEC-001 — Dev toolchain carried 10 npm-audit vulnerabilities (3 critical)
- **Opened:** 2026-12-28 · **Severity:** critical (dev-only scope) · **Area:** dependencies
- **Description:** `npm audit` reported 10 vulnerabilities: critical in `tinypool` (prototype-pollution → RCE gadget, via vitest ≤ 2.1.1), `vitest` ≤ 4.1.10 and `vite` ≤ 6.4.5; high in `jsdom`/`parse5` and `react-router` 6.x; moderate in `esbuild`, `@vitest/mocker`, `react-router-dom`, `vite-node`. All were build/dev-time dependencies — none ship in the production bundle — but the project standard is no known vulnerabilities at all.
- **Impact:** potential toolchain RCE in developer/CI context; no end-user exposure.
- **Resolution:** upgraded `vite` 5.4.21 → 8.x, `vitest` 2.1.9 → 5.x, `jsdom` 25 → 31, `react-router-dom` 6.28.1 → 7.18.8; config migrated to `defineConfig` from `vitest/config`. **`npm audit` now reports 0 vulnerabilities.** All 69 tests and the production build pass after upgrade.
- **Status:** fixed (2026-12-28). **Guard:** `npm audit` must be run each phase; gate re-run in CI/PR checklist.

#### SEC-002 — ONNX model artifact integrity was displayed but never verified
- **Opened:** 2026-12-28 · **Severity:** high · **Area:** ML supply chain / on-device inference
- **Description:** the manifest's `sha256` was shown in the UI and on `/about`, but `OnnxModelScorer.ensureSession()` passed the file URL straight to `InferenceSession.create` — a swapped or corrupted artifact would have executed without any integrity check.
- **Impact:** in a compromised/CDN-misconfigured deployment, tampered model weights could run on-device; results would silently be untrustworthy.
- **Resolution:** added `verifyModelArtifact()` — the artifact is fetched once, hashed with WebCrypto SHA-256, compared case-insensitively against the manifest, and only the **exact verified bytes** are handed to `InferenceSession.create` (no second fetch → no TOCTOU window). If WebCrypto is unavailable or the hash mismatches, the model is **not loaded** and the demo scorer is used with the failure surfaced. Unit-tested: matching digest accepted (case-insensitive), mismatched refused with explicit "NOT loaded" reason, missing-WebCrypto refuses rather than skips.
- **Status:** fixed (2026-12-28). **Guard:** `src/services/scoring/artifact.test.ts`.

#### SEC-003 — Model manifest authenticity (signing) is out of scope
- **Opened:** 2026-12-28 · **Severity:** accepted-risk (documented loophole) · **Area:** ML supply chain
- **Rationale:** runtime now *verifies integrity* (SEC-002), but *authenticity* — proving who produced the manifest/artifact — requires a distribution and signing story (Phase 2+, e.g. signed manifests or SRI-pinned releases). Today both files are same-origin static assets, so the trust anchor is the deployment itself.
- **Mitigation path:** BACKLOG-002.

#### SEC-004 — No Content-Security-Policy yet
- **Opened:** 2026-12-28 · **Severity:** medium (hardening gap) · **Area:** headers
- **Description:** no CSP is shipped. A CSP would blunt the impact of any future injection bug. Vite's dev server (HMR inline scripts) makes a dev-parity CSP non-trivial; onnxruntime-web also requires `wasm-unsafe-eval`.
- **Plan:** add a production CSP (headers/meta) in Phase 2, allowing `'self'`, `wasm-unsafe-eval` for the ORT chunk, no `unsafe-inline` for scripts in the production build; add SRI for pinned static assets.
- **Status:** deferred → BACKLOG-001 (tracked, not silently dropped).

#### SEC-005 — Pattern audit clean (baseline record)
- **Opened:** 2026-12-28 · **Severity:** informational · **Area:** codebase
- Result of the checklist sweep at Phase 1.1: no `dangerouslySetInnerHTML`/`innerHTML=`/`eval`/`new Function`/`document.write`; no `javascript:` URLs, `window.open`, `postMessage` or raw sockets; no secrets in source; both `target="_blank"` links carry `rel="noreferrer"`; all URL-derived values are React-escaped text or used only as opaque lookup keys; upload validation enforces type + 8 MB before decode; all image decoding is local `<img>`/canvas (SVG-in-`<img>` cannot execute script; tainted-canvas encode failures are handled with visible errors).
- **Status:** recorded as the audit baseline for future diffs.

### Functional bugs

#### BUG-001 — Quota pruning could dead-end ledger card links
- **Opened:** 2026-12-28 · **Severity:** medium · **Area:** persistence
- **Description:** when localStorage hit quota, the retry dropped the *oldest half* of share cards regardless of references. Ledger entries link to cards (`card PWL-XXXX`); a pruned card turned that link into the "Share card not found" screen — a dead end violating the no-dead-buttons standard.
- **Resolution:** pruning is now reference-aware (`selectCardsToKeep`): cards referenced by ledger entries are always kept; only unreferenced cards are dropped newest-first, and a visible warning states that older unreferenced cards were removed while ledger-linked cards were preserved. Unit-tested (referenced-oldest kept, referenced-set larger than target kept, no-reference truncation order).
- **Status:** fixed (2026-12-28). **Guard:** `src/services/storage.test.ts`.

#### BUG-002 — `reset()` kept a stale init warning
- **Opened:** 2026-12-28 · **Severity:** low · **Area:** state
- **Description:** after corrupt-storage recovery the warning stayed visible even though a reset had restored clean seed data — a stale, misleading signal.
- **Resolution:** `reset()` clears `persistenceWarning`. Regression-tested.
- **Status:** fixed (2026-12-28). **Guard:** dataService test "clears the init warning after a reset".

#### BUG-003 — Modal close icon used a non-existent Tailwind class
- **Opened:** 2026-12-28 · **Severity:** low · **Area:** UI
- **Description:** `h-4.5 w-4.5` is not in Tailwind's spacing scale, so the class silently generated nothing and the lucide icon fell back to its 24px attribute size — inconsistent with other 16px controls.
- **Resolution:** changed to `h-4 w-4`. Sweep for other invalid classes came back clean.
- **Status:** fixed (2026-12-28).

#### BUG-004 — Pending-entry sweep persists/notify loops per entry
- **Opened:** 2026-12-28 · **Severity:** low · **Area:** efficiency (correctness unaffected)
- **Description:** `sweepStalePending()` calls `resolveEntry()` per stale entry, each persisting and notifying subscribers individually. With many stale entries this causes redundant writes/re-renders; results remain correct.
- **Status:** open (batch the sweep into one persist/notify). Target: Phase 2 cleanup.

#### BUG-005 — `@vitejs/plugin-react` emits a build-time deprecation notice on vite 8
- **Opened:** 2026-12-28 · **Severity:** low · **Area:** dev toolchain
- **Description:** vite 8 (rolldown-based) initially logged "esbuild option is deprecated… consider `@vitejs/plugin-react-oxc`"; the oxc plugin's peer range did not accept vite 8.4.
- **Resolution:** the React plugin ecosystem moved — upgraded to `@vitejs/plugin-react@^6.4.0` (the vite-8 line). Deprecation notice gone; build, tests and dev server clean.
- **Status:** fixed (2026-12-28, Phase 2.1).

#### BUG-006 — Refused boosts were silently ignored on the ledger screen
- **Opened:** 2026-12-28 · **Severity:** medium · **Area:** UI / no-silent-failures standard
- **Description:** `LedgerPage.createFirstEntry()` handled only the `created` result of `createOwnerBoost`. Once server-side rate limits and validation existed (Phase 2.1), a refused action would have vanished without feedback — a hidden failure violating the engineering standard.
- **Resolution:** refused results now surface an explicit error toast with the reason.
- **Status:** fixed (2026-12-28). **Guard:** "rapid-fire boosts" step in the judge checklist (`docs/TESTING.md`); rate-limit path covered by `server/api.test.ts`.

#### BUG-007 — Owner re-registering a share card got a false conflict
- **Opened:** 2026-12-29 · **Severity:** medium · **Area:** share workflow / API semantics
- **Description:** `PawliftDb.upsertShareCard` returned the same flag for "updated by owner" and "id claimed by another device", so the endpoint answered the owner's legitimate metadata refresh (e.g. re-registering after an offline card creation) with `409 share_card_conflict`. Found by live-stack smoke, not by reading code.
- **Resolution:** the repository now distinguishes `created | updated | conflict`; the endpoint returns `201` for both create and owner update, `409 share_card_conflict` only for a foreign device.
- **Status:** fixed (2026-12-29). **Guard:** `server/migrations.test.ts` repository upsert test + `server/api.v2.test.ts` register/update/conflict/retrieval flow.

#### BUG-008 — Empty optional strings rejected by the API validator
- **Opened:** 2026-12-29 · **Severity:** low · **Area:** input validation contract
- **Description:** `optString` rejected `""`, so a share card with a cleared message (`message: ""`) — exactly what the client sends — would have been refused with `400 invalid_field`. Found during the Phase 2 smoke pass.
- **Resolution:** empty strings are accepted for optional string fields; required fields (`name`) and the PATCH name guard still reject emptiness explicitly.
- **Status:** fixed (2026-12-29). **Guard:** `server/api.v2.test.ts` owner re-register with `message: ""`; empty-name cases stay `400`.

#### BUG-010 — Idempotency keys were globally unique, not device-scoped
- **Opened:** 2026-12-29 · **Severity:** high · **Area:** backend / multi-user safety (security audit)
- **Description:** `fundraising_actions.idempotency_key` carried a GLOBAL `UNIQUE` and the replay lookup ignored the device. A device that learned another device's key could (a) replay that device's ledger entry and read its payload, or (b) pre-claim a key the victim would later use — the victim's real action then hit an unhandled `UNIQUE` violation (500) on every retry.
- **Resolution:** schema **v3** migration rebuilds the table with a partial unique index `(device_id, idempotency_key) WHERE idempotency_key IS NOT NULL`; the lookup is device-scoped; the real v2→v3 file upgrade is covered by a test that builds a genuine v2 database and reopens it.
- **Status:** fixed (2026-12-29). **Guard:** `server/api.security.test.ts` (cross-device coexistence, same-device replay intact, pre-claim harmless, upgrade path).

#### BUG-011 — Admin endpoint could be brute-forced without limit
- **Opened:** 2026-12-29 · **Severity:** medium · **Area:** backend / auth (security audit)
- **Description:** `GET /api/admin/security-events` compared the bearer token with no attempt budget — unlimited guessing of `ADMIN_TOKEN`.
- **Resolution:** failed attempts are audited (`admin-auth-failed` security events) and throttled (new `admin-auth` bucket, 20 per window → `429 + Retry-After`); correct tokens never consume the bucket so operators cannot be locked out by noise.
- **Status:** fixed (2026-12-29). **Guard:** `server/api.security.test.ts`.

#### BUG-012 — Rate-limit store grew without bound and could over-admit; same-ms writes collided
- **Opened:** 2026-12-29 · **Severity:** medium · **Area:** backend / abuse controls (security audit)
- **Description:** three defects in `RateLimitStore`: (1) rows of abandoned device ids were never purged — id rotation grew the table forever; (2) read-then-insert was not transactional — interleaved requests could over-admit; (3) two requests in the same millisecond collided on the table's primary key and one returned 500 (exposed by the new concurrency test).
- **Resolution:** admission is wrapped in `BEGIN IMMEDIATE`; per-`(device, action)` timestamps are monotonic (collision impossible); a global sweep amortized to once per window purges rotation debris; `evaluateWindow` counts future-bumped burst timestamps toward the limit (a naive upper-bound filter would have weakened the cap).
- **Status:** fixed (2026-12-29). **Guard:** `server/rateLimit.test.ts` store tests (exactly 10 of 25 admitted; sweep purges; amortized) + `server/api.security.test.ts` concurrency tests.

#### BUG-013 — Silent numeric coercion accepted null/string/boolean writes
- **Opened:** 2026-12-29 · **Severity:** medium · **Area:** backend / data integrity (security audit)
- **Description:** `Number(body.x)` coerced `null → 0`, `"7" → 7`, `true → 1` — e.g. `ageMonths: null` silently created an animal aged 0; string amounts/scores passed validation on write endpoints (POST/PATCH animals, boost amount, score-event fields, share-card score).
- **Resolution:** strict JSON-number typing enforced on all numeric write fields; coercion attempts return `400 invalid_field`.
- **Status:** fixed (2026-12-29). **Guard:** `server/api.security.test.ts` (null/string/boolean matrices end-to-end).

#### OPS-001 — Audit gaps: demo reset and animal writes were untraceable
- **Opened:** 2026-12-29 · **Severity:** low · **Area:** ops / transparency
- **Description:** `POST /api/demo/reset` wipes every visitor's simulated data, and animal writes change public rankings — neither left a trace.
- **Resolution:** both recorded in `security_events` (`demo-reset`, `animal-write`). The reset intentionally clears prior audit rows (fresh demo state); the surviving `demo-reset` row records who/when.
- **Status:** fixed (2026-12-29). **Guard:** `server/api.security.test.ts`.

#### OPS-002 — Hot-reloading watcher applied a draft migration to the dev database
- **Opened:** 2026-12-29 · **Severity:** low · **Area:** ops / migrations discipline
- **Description:** while authoring migration v3, `tsx watch` hot-reloaded mid-edit and applied the draft (missing the v2-added `score_event_id` column) to `data/pawlift.db`, breaking writes until recovery.
- **Resolution:** dev database restored from the committed v2 state; the corrected v3 applied on boot (live upgrade verified). Rule adopted: **migrations are immutable once deployed** — append-only, never edited; see `docs/SECURITY_AUDIT.md §5`.
- **Status:** fixed (2026-12-29) + documented operating rule.

#### BUG-009 — Tall modal dialogs could clip on short viewports
- **Opened:** 2026-12-29 · **Severity:** low · **Area:** responsive / a11y
- **Description:** the modal panel had no max-height or vertical scroll; the new animal editor (8 fields) overflows a short landscape phone viewport, hiding the header and the submit button.
- **Resolution:** panel is now a vertically scrollable column capped at `calc(100dvh - 2rem)`; width behaviour unchanged (`w-full max-w-lg` fits 360 px).
- **Status:** fixed (2026-12-29). **Guard:** manual width check 360–1440 (`docs/TESTING.md`); modal-based page suites still pass.

### Detection-semantics resolutions

#### Perceptual-hash semantics — documented, test corrected (not a bug)
- **Opened:** 2026-12-28 · **Resolved:** 2026-12-29 · **Area:** abuse detection
- The duplicate detector intentionally uses **2-bit tolerance** (near-identical hashes count as identical) and flags only at **≥3 identical hashes inside the window** (`duplicateThreshold = 3`). An earlier test expected a hard exact-match rejection — the test was wrong, the semantics are correct for spam-burst detection (one honest re-share must stay possible).
- **Guard:** `server/perceptual.test.ts` asserts the threshold behaviour; `server/api.v2.test.ts` proves a same-photo share burst produces a *visible* rejected ledger entry (with no budget consumption) once the threshold trips.

### Accessibility
- **Opened:** 2026-12-28 · **Severity:** medium · **Area:** a11y
- **Description:** the mobile nav moved focus into the panel on open and restored it on Escape, but Tab/Shift+Tab could escape the panel into background content while it was open.
- **Resolution:** Tab now cycles within the open panel (first↔last), Escape and route changes restore focus to the trigger — matching the Modal's behaviour.
- **Status:** fixed (2026-12-28).

#### A11Y-002 — Canvas-rendered share card is image-only
- **Opened:** 2026-12-28 · **Severity:** low · **Area:** a11y
- **Description:** the downloadable PNG card carries text as pixels; screen readers get the `alt` text only. The on-page experience provides the same information as accessible HTML, so the gap is limited to the exported artifact.
- **Status:** open, accepted for Phase 1 (artifact is a share image by design). Revisit if cards gain non-decorative info not present on the page.

### Accepted risks / loopholes (documented, not fixable client-side)

#### RISK-001 — Demo ledger is client-trust data (mitigated for backend mode)
- **Opened:** 2026-12-28 · **Updated:** 2026-12-28 (Phase 2.1) · **Area:** data integrity
- A user can edit `localStorage` (`pwalift.demo.state.v1`) to inflate simulated totals. **Bounded impact:** only their own device and only simulated (labelled) values; no payment, transfer or real-world claim exists.
- **Mitigation (Phase 2.1):** when the backend is reachable, the ledger is server-authoritative — SQLite with schema constraints, transactional budget reservation, idempotency and rate limiting; local tampering no longer affects the shared record. Residual risk remains only in static/local-only deployments, which are honest fallback mode.
- **Status:** accepted-risk, reduced (server-authoritative path live; Postgres-grade hardening in Phase 2.3).

#### RISK-002 — Share links are device-local
- **Opened:** 2026-12-28 · **Updated:** 2026-12-29 (Phase 2) · **Area:** product behaviour
- The **photo layer** is still device-local by guarantee; in backend mode the card's *metadata* (id, score, message, sponsor attribution, confirmation count) is registered server-side, so `…/share/PWL-XXXXXX` opened on another device now shows an honest record view — explicitly stating the photo stays on the owner's device — instead of a bare not-found.
- **Status:** reduced (cross-device metadata retrieval live; the photo never leaves the creating device, and `imageAvailable` is always `false` in server responses).

#### RISK-003 — Rate limits are device-id based (mitigation started Phase 2.1)
- **Opened:** 2026-12-28 · **Updated:** 2026-12-28 · **Area:** abuse prevention
- **Implemented (server-enforced):** sliding-window device rate limits on boosts/shares/score-events/featured/reset (429 + Retry-After), idempotency keys against duplicate actions, perceptual-hash duplicate-photo flagging, strict input validation, 16 KB body cap. Covered by `server/api.test.ts`.
- **Residual:** a visitor can rotate their device id by clearing site data; IP-level limiting and reputation systems belong to a deployment gateway (Phase 2.3). Tracked, not hidden.

#### RISK-004 — "Reset demonstration data" is available to any visitor
- **Opened:** 2026-12-28 · **Updated:** 2026-12-28 · **Area:** product behaviour
- Intentional for demos; local-only in local mode. In backend mode the server reset is **rate-limited** (3 per 10 min per device) and gated by `ALLOW_DEMO_RESET` — the Docker image defaults it to `false` for semi-public deployments, returning `403 reset_disabled` which the UI surfaces.
- **Status:** accepted-risk (demo-scoped), mitigated for backend deployments.

## 4. Hardening backlog (planned, tracked)

| ID | Item | Target |
| --- | --- | --- |
| BACKLOG-001 | ~~Production CSP + security headers~~ **Done (2026-12-28):** `SPA_CSP` with `wasm-unsafe-eval`, nosniff, Referrer-Policy on the production server. Remaining: SRI for pinned assets, dev-config parity | Phase 2.2 |
| BACKLOG-002 | Signed model manifests / pinned release artifacts once a distribution story exists | Phase 2+ |
| BACKLOG-003 | ~~Server-side rate limits, audit trail, authoritative ledger~~ **Done (Phase 2.1):** device rate limits, idempotency, perceptual-hash checks, SQLite ledger at the `DemoDataService` boundary. Remaining: IP-level limiting + durable audit log | Phase 2.3 |
| BACKLOG-004 | Dependency audit automation (CI job failing on new critical/high) | Phase 2.2 |
| BACKLOG-005 | Browser E2E (Playwright) covering canvas scoring + card render + full ledger flow | Phase 2.2 |

## 5. Verification log

| Date | Checks | Result |
| --- | --- | --- |
| 2026-12-28 | `npm audit` | **0 vulnerabilities** (after SEC-001 upgrades) |
| 2026-12-28 | Pattern sweep (checklist §2 items 2–4) | Clean; BUG-003 and A11Y-001 found and fixed |
| 2026-12-28 | `npm run typecheck` (strict) | Clean |
| 2026-12-28 | `npm test` | 69 tests / 15 files passing (incl. new artifact-integrity and pruning tests) |
| 2026-12-28 | `npm run build` (vite 8) | Clean production build |
| 2026-12-29 | Backend security audit (`docs/SECURITY_AUDIT.md`) | 4 findings fixed with regression tests (BUG-010 device-scoped idempotency via schema v3, BUG-011 admin throttling, BUG-012 transactional/bounded rate limiter, BUG-013 strict numeric typing) + 2 ops fixes (audit trail, migration discipline) · traversal/stack-leak/parameterization verified clean · concurrency proof: 10 parallel shares → exactly 4 accepted, 0 overspend, 0×500 · `npm audit` 0 · **157 tests / 25 files passing** · typecheck 0 · build clean · live v2→v3 upgrade verified |
| 2026-12-29 | Phase 2 completion audit | `npm audit` 0 · typecheck (client+server) 0 errors · **141 tests / 24 files passing** · production build + server bundle clean (prod smoke: migrations v1+v2 logged, CSP header, animal create 201) · live-stack smoke re-run post-rewrite covering every new endpoint, the sponsor-share verification pipeline (score-event ownership, duplicate-photo visible rejection, budget exhaustion), share-card upsert/conflict/retrieval and admin token paths · BUG-007/008/009 found & fixed, RISK-002 reduced |
| 2026-12-28 | Phase 2.1 full audit re-run | `npm audit` 0 · typecheck (client+server) 0 errors · **108 tests / 20 files passing** · production build + server bundle clean · live stack smoke-tested end-to-end (bootstrap, transparent boost routing, idempotent replay, budget drawdown, settle sweep, featured campaign, SPA + CSP headers) · BUG-005 fixed, BUG-006 found & fixed, RISK-001/003 mitigations landed |

*Next review: at the start of Phase 2, and after any dependency change.*
