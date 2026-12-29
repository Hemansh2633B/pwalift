# Pawlift Database

SQLite via **`node:sqlite`** (`DatabaseSync`) — part of the Node 22 standard library. **Zero native dependencies, zero licence cost, one-file persistence**, which makes the whole platform deployable on the cheapest possible single service. All SQL lives in `server/db.ts`; every other layer (routes, client) depends only on returned shapes, so a Postgres migration later touches exactly one file.

## Schema (v2 — versioned migration runner)

```
shelters            fictional demonstration shelters (fictional=1 enforced by seed)
animals             shelter animals (species enum, 0–100 score constraints, demonstration_only=1)
sponsors            demonstration sponsor + budget (CHECK budget_remaining >= 0)
devices             pseudonymous device registry (first_seen / last_seen)
fundraising_actions ledger entries (status pending|simulated|rejected, destination shelter|general-care,
                    payer_label, rejection_reason, note, device_id, UNIQUE idempotency_key)
score_events        scoring telemetry (no images; optional 16-hex perceptual hash)
campaign            single-row table (id=1) for the featured animal + featured_since
rate_limit_hits     sliding-window hits (device_id, action, at_ms) WITHOUT ROWID
meta                schema version marker
```

Full DDL (constraints, indexes, CHECKs): `server/migrations.ts` → `MIGRATIONS`. Indexes: `idx_actions_created` (newest-first ledger), `idx_actions_shelter` (per-shelter history), `idx_score_events_device` (duplicate detection), `idx_share_cards_device`.

**Migration runner** (`PawliftDb.runMigrations`): creates the `migrations` table, then for each pending `MIGRATIONS` entry (ordered by `version`) applies the SQL inside `BEGIN IMMEDIATE`, records `applied_at`, and finally writes `meta.schema_version`. Opening an existing database applies nothing (idempotent); a fresh database ends at the latest version. `resetDemoData` wipes simulated activity but never touches the `migrations` table or the seed records.

### v3 additions (security audit)

`fundraising_actions` rebuilt (data-preserving) so `idempotency_key` is unique **per device** via the partial index `idx_actions_device_idem (device_id, idempotency_key) WHERE idempotency_key IS NOT NULL` instead of a global `UNIQUE` — cross-device key collisions can no longer leak another device's entry or break a victim's retry. Original indexes recreated. Upgrade path tested against a real v2 file.

### v2 additions

| Table | Purpose | Notable columns / constraints |
| --- | --- | --- |
| `share_cards` | Server-side card **metadata** so confirmations, sponsor attribution and cross-device retrieval work while the photo stays on the owner's device | `id` `PWL-XXXXXX` PK, `device_id` FK (owner), `animal_id`/`shelter_id` FKs, `score`, `score_is_demonstration`, `sponsor_id` FK, `confirmation_count` |
| `model_metadata` | Single row (`id = 1`) describing the scoring model: `connected`, `name`, `version`, `sha256`, `input_summary`, `updated_at` — seeded `connected = 0`, updated only from a verified artifact manifest | Honest `unavailable` state until a real model exists |
| `security_events` | Abuse-pipeline audit trail: `kind` (e.g. `duplicate-phash`, `duplicate-action`, `rate-limit`), `decision` CHECK `allow | throttle | reject`, `detail` | Visible to operators via `GET /api/admin/security-events` |
| `fundraising_actions` | + `score_event_id` FK — every simulated action can cite the verified analysis it was backed by | Exposed on ledger entries as `scoreEventId` |

## Integrity rules enforced by the schema

- `fundraising_actions.status` is constrained to `pending | simulated | rejected` — a "received real funds" state **cannot exist**.
- `amount_usd > 0`; `need_score`/`fundability_demo` are 0–100; species is an enum.
- Foreign keys ON (`PRAGMA foreign_keys = ON`) — actions must reference real devices; destinations must reference real shelters.
- `idempotency_key` is UNIQUE — duplicate-action protection at the storage layer, not just in code.
- Sponsor budget reservation (`UPDATE sponsors … budget_remaining_usd - amount`) runs inside a `BEGIN IMMEDIATE` transaction together with the share insert, so concurrent shares can never overspend.

## Seeding

Both client and server seed from **`shared/demo-fixtures.json`** (single source of truth — fixture drift is structurally impossible). The server seeds on first boot against an empty database; re-seeding never overwrites accumulated simulation data.

## Operations

- **Path:** `DB_PATH` env (default `data/pawlift.db`; `:memory:` in tests). WAL mode enabled.
- **Reset:** `POST /api/demo/reset` (demo deployments) wipes `fundraising_actions`, `score_events`, `rate_limit_hits`, restores the sponsor budget, clears the campaign. Destructive reset = delete the file.
- **Backups:** copy the DB file (WAL checkpoint on clean shutdown).
- **Migrations:** `MIGRATIONS` is an ordered array; v2 migrations append a new entry and bump `SCHEMA_VERSION` in `meta`.

## Postgres migration path (Phase 2.3+)

1. Replace `DatabaseSync` with a Postgres pool in `server/db.ts` only.
2. `INSERT OR … ON CONFLICT` → `INSERT … ON CONFLICT`; `BEGIN IMMEDIATE` → `SELECT … FOR UPDATE` or serializable transactions.
3. `WITHOUT ROWID` window table → a plain table with `(device_id, action, at_ms)` index.
4. Types and route handlers stay untouched (they already speak plain row objects).
