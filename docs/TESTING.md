# Pawlift Testing Guide

## Commands

```bash
npm test             # full vitest suite (client + server, 108+ tests)
npm run typecheck    # strict TS: client (tsconfig.json) + server (tsconfig.server.json)
npm run build        # typecheck + vite build + esbuild server bundle
npm audit            # dependency vulnerabilities (must report 0)
```

## What is covered (Phase 2)

| Suite | File | Coverage |
| --- | --- | --- |
| Data service (local) | `src/services/dataService.test.ts` | seeding, boost lifecycle (pending→simulated), transparent routing, sponsor budget drawdown + visible rejection, refresh persistence, corrupt-storage recovery, reset clearing warnings, filters, cards, notifications |
| **Migrations** | `server/migrations.test.ts` | fresh-DB migration to latest version with `meta.schema_version`, idempotent reopen (data survives, nothing re-applies), v2 table round-trips, reset preserves migrations + seeds, share-card upsert/update/conflict at the repository level, **real v2→v3 file upgrade** (per-device key uniqueness replaces the global one, legacy rows survive) |
| **Animal management (local)** | `src/services/animalWrite.test.ts` | create with derived age label + placeholder portrait + `demonstrationOnly`, ranking + persistence across reloads, patch re-derives labels, invalid writes rejected with reasons and zero mutation |
| **Client↔server contract** | `src/services/backend/apiClient.contract.test.ts` | score-event `id` handling, `scoreEventId` attached to boosts/shares (incl. the persisted id from the score page), structured error envelopes → `ApiError`, animal CRUD payloads, share-card registration carries **metadata only** (photo bytes asserted absent), `shareCardRecord` sponsor attribution |
| Ranking (client) | `src/services/ranking.test.ts` | determinism, deficit/fairness terms, featured bonus, pending/rejected excluded from support |
| **Ranking parity** | `src/services/rankingParity.test.ts` | client `rankShelters` ≡ server `rankSheltersServer` across five state scenarios — UI explanations can never contradict server routing |
| API integration | `server/api.test.ts` (supertest) | health, shelters/animals + filters + 404s, device validation, bootstrap, boost lifecycle, amount/target validation, idempotent replay, 429 + Retry-After, per-device isolation, settle ownership (403), sponsor budget + visible rejection, score-event validation, duplicate-phash flagging, campaign featured, demo reset |
| **Security audit** | `server/api.security.test.ts` (supertest) | BUG-010 device-scoped idempotency (cross-device coexistence, same-device replay, pre-claim harmlessness), BUG-011 admin brute-force throttling + audit, BUG-013 strict numeric typing matrices, audit trail on resets/animal writes, **path traversal guard** (raw-shape unit matrix via `isSuspiciousRequestPath`: encoded dots/slashes/backslashes/null bytes, double-encoded, `//`, malformed encodings — plus integration 404s + audit rows + legit-route regression), no stack-trace leaks, **concurrency abuse simulation** (10 parallel shares: exactly 4 accepted / 6 visible rejections / $0 remaining / no 500s; 8 parallel same-key boosts: exactly 1 entry) |
| **Rate limiter (store)** | `server/rateLimit.test.ts` | sliding-window math **plus** BUG-012 store hardening: transactional admission (exactly 10 of 25 admitted), global sweep of rotation debris, amortized sweep |
| **API v2 integration** | `server/api.v2.test.ts` (supertest) | sponsors endpoint, animal CRUD (create → detail → patch → validation matrix → 404s), malformed JSON + unknown routes, share-card register/upsert/conflict/retrieval (`imageAvailable` always false, sponsor name resolution, confirmation counting), sponsor-share pipeline (score-event verification, `403 not_owner`, `404 unknown_score_event`, visible duplicate-photo rejection with no budget consumption, budget exhaustion → visible rejection), settle sweep, admin security-events (`admin_disabled` / `admin_forbidden` / authorized 200), boost replay without double deduction |
| Rate limiting | `server/rateLimit.test.ts` | sliding-window math incl. boundary + retry-after |
| Perceptual detection | `server/perceptual.test.ts` | hamming distance, duplicate threshold, near-identical hashes, phash validation |
| aHash packing | `src/lib/perceptualHash.test.ts` | determinism, checkerboard bit pattern, input guard |
| Scoring honesty | `src/services/scoring/*.test.ts` | demo-engine labelling, deterministic suggestions, weight sum, model always "not connected" |
| Artifact integrity | `src/services/scoring/artifact.test.ts` | SHA-256 verification accepts exact match, refuses tampered bytes + missing WebCrypto |
| Manifest schema | `src/config/model.test.ts` | manifest validation (rejects malformed, wrong format, bad hashes) |
| Storage pruning | `src/services/storage.test.ts` | ledger-referenced cards survive quota pruning |
| Upload validation / formatting | `src/lib/*.test.ts` | 8 MB + MIME rules, USD/date/relative formatting |
| Page interactions | `src/pages/*.test.tsx` | home honesty sections, ledger create/filter/resolve flow, share-card not-found + cross-device metadata view, score disclosure + samples, shelter featured flow (exactly one, modal) **and the animal editor (add with validation, edit, dialog stays open on errors)**, about "Not connected", 404 |

## Testing philosophy

- **Honesty is tested.** Every suite asserts the integrity labels (`simulated`, `fictional`, `demonstration-only`, "Not connected") — a regression that presents simulated data as real would fail CI.
- **Parity is tested.** Client/server ranking divergence would silently break the transparency promise; the parity suite makes it impossible to miss.
- **Abuse controls are tested.** Rate limits, idempotency, duplicate detection and ownership checks have dedicated suites — and every security-audit fix ships with a regression test that fails if the loophole reopens (`docs/SECURITY_AUDIT.md`).
- Canvas rendering (share-card PNG, pixel measurement) needs a real browser: unit tests stub it, browser-level checks are on the backlog (BACKLOG-005, Playwright E2E).
- **Responsive verification (360 / 390 / 768 / 1024 / 1440):** no layout engine in unit tests, so breakpoints are verified by (a) pattern audit — new UI uses the same primitives (`sm:grid-cols-2` single-column fallbacks, `flex-wrap` rows, `max-w-shell` containers, modal panel `w-full max-w-lg` with `max-h` + vertical scroll added so tall dialogs never clip on phones) — and (b) the jsdom workflow tests exercising the same components. Manual check: resize the running app to each width and confirm no horizontal scrolling.

## Judge smoke checklist (5 minutes, fresh browser profile)

1. Home → all four CTAs navigate; impact section shows the honest empty state.
2. Score → drop `sample-dim-cat.jpg` → Run analysis → demonstration banner + diagnostics + suggestions all appear; create the share card.
3. Share → Download PNG works; "Simulate a $2.00 boost" → toast says queued for the top-ranked shelter and says *not real money*.
4. Ledger → entry appears as Pending, flips to Simulated; filters work.
5. Shelter → "Set as featured" on any animal → confirm → exactly one featured; ranking recalculation is visible.
6. About → model version shows **Not connected**; repo link opens.
7. Refresh the page → the ledger entry and featured animal survive.
8. Rapid-fire 10 boosts (or via devtools) → the 11th is refused with a clear "rate limit" toast — and **no** 11th ledger entry exists.
