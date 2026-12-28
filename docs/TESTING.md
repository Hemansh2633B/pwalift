# Pawlift Testing Guide

## Commands

```bash
npm test             # full vitest suite (client + server, 108+ tests)
npm run typecheck    # strict TS: client (tsconfig.json) + server (tsconfig.server.json)
npm run build        # typecheck + vite build + esbuild server bundle
npm audit            # dependency vulnerabilities (must report 0)
```

## What is covered (Phase 2.1)

| Suite | File | Coverage |
| --- | --- | --- |
| Data service (local) | `src/services/dataService.test.ts` | seeding, boost lifecycle (pending→simulated), transparent routing, sponsor budget drawdown + visible rejection, refresh persistence, corrupt-storage recovery, reset clearing warnings, filters, cards, notifications |
| Ranking (client) | `src/services/ranking.test.ts` | determinism, deficit/fairness terms, featured bonus, pending/rejected excluded from support |
| **Ranking parity** | `src/services/rankingParity.test.ts` | client `rankShelters` ≡ server `rankSheltersServer` across five state scenarios — UI explanations can never contradict server routing |
| API integration | `server/api.test.ts` (supertest) | health, shelters/animals + filters + 404s, device validation, bootstrap, boost lifecycle, amount/target validation, idempotent replay, 429 + Retry-After, per-device isolation, settle ownership (403), sponsor budget + visible rejection, score-event validation, duplicate-phash flagging, campaign featured, demo reset |
| Rate limiting | `server/rateLimit.test.ts` | sliding-window math incl. boundary + retry-after |
| Perceptual detection | `server/perceptual.test.ts` | hamming distance, duplicate threshold, near-identical hashes, phash validation |
| aHash packing | `src/lib/perceptualHash.test.ts` | determinism, checkerboard bit pattern, input guard |
| Scoring honesty | `src/services/scoring/*.test.ts` | demo-engine labelling, deterministic suggestions, weight sum, model always "not connected" |
| Artifact integrity | `src/services/scoring/artifact.test.ts` | SHA-256 verification accepts exact match, refuses tampered bytes + missing WebCrypto |
| Manifest schema | `src/config/model.test.ts` | manifest validation (rejects malformed, wrong format, bad hashes) |
| Storage pruning | `src/services/storage.test.ts` | ledger-referenced cards survive quota pruning |
| Upload validation / formatting | `src/lib/*.test.ts` | 8 MB + MIME rules, USD/date/relative formatting |
| Page interactions | `src/pages/*.test.tsx` | home honesty sections, ledger create/filter/resolve flow, share-card not-found, score disclosure + samples, shelter featured flow (exactly one, modal), about "Not connected", 404 |

## Testing philosophy

- **Honesty is tested.** Every suite asserts the integrity labels (`simulated`, `fictional`, `demonstration-only`, "Not connected") — a regression that presents simulated data as real would fail CI.
- **Parity is tested.** Client/server ranking divergence would silently break the transparency promise; the parity suite makes it impossible to miss.
- **Abuse controls are tested.** Rate limits, idempotency, duplicate detection and ownership checks have dedicated suites.
- Canvas rendering (share-card PNG, pixel measurement) needs a real browser: unit tests stub it, browser-level checks are on the backlog (BACKLOG-005, Playwright E2E).

## Judge smoke checklist (5 minutes, fresh browser profile)

1. Home → all four CTAs navigate; impact section shows the honest empty state.
2. Score → drop `sample-dim-cat.jpg` → Run analysis → demonstration banner + diagnostics + suggestions all appear; create the share card.
3. Share → Download PNG works; "Simulate a $2.00 boost" → toast says queued for the top-ranked shelter and says *not real money*.
4. Ledger → entry appears as Pending, flips to Simulated; filters work.
5. Shelter → "Set as featured" on any animal → confirm → exactly one featured; ranking recalculation is visible.
6. About → model version shows **Not connected**; repo link opens.
7. Refresh the page → the ledger entry and featured animal survive.
8. Rapid-fire 10 boosts (or via devtools) → the 11th is refused with a clear "rate limit" toast — and **no** 11th ledger entry exists.
