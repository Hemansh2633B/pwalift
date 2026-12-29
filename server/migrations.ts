/**
 * Versioned database migrations.
 *
 * Each entry runs once, in order, inside a transaction, and is recorded in the
 * `migrations` table (name + applied_at). Fresh databases apply everything;
 * existing databases apply only what is new. `schema_version` in `meta` mirrors
 * the highest applied version for quick introspection.
 */

export interface Migration {
  version: number
  name: string
  sql: string
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'core-schema',
    sql: `
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS shelters (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    region TEXT NOT NULL,
    focus TEXT NOT NULL,
    monogram TEXT NOT NULL,
    intake_note TEXT NOT NULL,
    fictional INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS animals (
    id TEXT PRIMARY KEY,
    shelter_id TEXT NOT NULL REFERENCES shelters(id),
    name TEXT NOT NULL,
    species TEXT NOT NULL CHECK (species IN ('dog','cat','rabbit')),
    breed_label TEXT NOT NULL DEFAULT '',
    age_months INTEGER NOT NULL,
    age_label TEXT NOT NULL,
    photo TEXT NOT NULL DEFAULT '',
    photo_alt TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    need_score INTEGER NOT NULL CHECK (need_score BETWEEN 0 AND 100),
    fundability_demo INTEGER NOT NULL CHECK (fundability_demo BETWEEN 0 AND 100),
    intake_date TEXT NOT NULL,
    demonstration_only INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS sponsors (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    disclosure TEXT NOT NULL DEFAULT '',
    budget_start_usd REAL NOT NULL CHECK (budget_start_usd >= 0),
    budget_remaining_usd REAL NOT NULL CHECK (budget_remaining_usd >= 0)
  );
  CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY,
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS fundraising_actions (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    resolved_at TEXT,
    type TEXT NOT NULL CHECK (type IN ('owner-boost','sponsor-share')),
    status TEXT NOT NULL CHECK (status IN ('pending','simulated','rejected')),
    amount_usd REAL NOT NULL CHECK (amount_usd > 0),
    destination_kind TEXT NOT NULL CHECK (destination_kind IN ('shelter','general-care')),
    shelter_id TEXT REFERENCES shelters(id),
    animal_id TEXT REFERENCES animals(id),
    share_card_id TEXT,
    sponsor_id TEXT REFERENCES sponsors(id),
    payer_label TEXT NOT NULL,
    rejection_reason TEXT,
    note TEXT NOT NULL,
    device_id TEXT NOT NULL REFERENCES devices(id),
    idempotency_key TEXT UNIQUE
  );
  CREATE INDEX IF NOT EXISTS idx_actions_created ON fundraising_actions (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_actions_shelter ON fundraising_actions (shelter_id, status);
  CREATE TABLE IF NOT EXISTS score_events (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    device_id TEXT NOT NULL REFERENCES devices(id),
    score REAL,
    source TEXT NOT NULL,
    engine TEXT,
    duration_ms INTEGER,
    phash TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_score_events_device ON score_events (device_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS campaign (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    featured_animal_id TEXT REFERENCES animals(id),
    featured_since TEXT
  );
  CREATE TABLE IF NOT EXISTS rate_limit_hits (
    device_id TEXT NOT NULL,
    action TEXT NOT NULL,
    at_ms INTEGER NOT NULL,
    PRIMARY KEY (device_id, action, at_ms)
  ) WITHOUT ROWID;
  `,
  },
  {
    version: 2,
    name: 'share-cards-model-metadata-security-events',
    sql: `
  CREATE TABLE IF NOT EXISTS share_cards (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    device_id TEXT NOT NULL REFERENCES devices(id),
    animal_id TEXT REFERENCES animals(id),
    shelter_id TEXT REFERENCES shelters(id),
    score REAL,
    score_is_demonstration INTEGER NOT NULL DEFAULT 1,
    message TEXT NOT NULL DEFAULT '',
    sponsor_id TEXT REFERENCES sponsors(id),
    confirmation_count INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_share_cards_device ON share_cards (device_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS model_metadata (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT,
    version TEXT,
    sha256 TEXT,
    input_summary TEXT,
    connected INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS security_events (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    device_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    decision TEXT NOT NULL CHECK (decision IN ('allow','throttle','reject')),
    detail TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_security_events_device ON security_events (device_id, created_at DESC);
  ALTER TABLE fundraising_actions ADD COLUMN score_event_id TEXT REFERENCES score_events(id);
  `,
  },
  {
    version: 3,
    name: 'idempotency-key-device-scoping',
    // SECURITY (BUG-010): the global UNIQUE on idempotency_key let any device
    // (a) replay another device's entry by resending its key — leaking that
    // entry's payload — and (b) pre-claim a key the victim will use, turning
    // their real action into an unhandled UNIQUE violation (500). The key is
    // now unique PER DEVICE via a partial index; cross-device keys coexist.
    sql: `
  CREATE TABLE fundraising_actions_v3 (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    resolved_at TEXT,
    type TEXT NOT NULL CHECK (type IN ('owner-boost','sponsor-share')),
    status TEXT NOT NULL CHECK (status IN ('pending','simulated','rejected')),
    amount_usd REAL NOT NULL CHECK (amount_usd > 0),
    destination_kind TEXT NOT NULL CHECK (destination_kind IN ('shelter','general-care')),
    shelter_id TEXT REFERENCES shelters(id),
    animal_id TEXT REFERENCES animals(id),
    share_card_id TEXT,
    sponsor_id TEXT REFERENCES sponsors(id),
    payer_label TEXT NOT NULL,
    rejection_reason TEXT,
    note TEXT NOT NULL,
    device_id TEXT NOT NULL REFERENCES devices(id),
    idempotency_key TEXT,
    score_event_id TEXT REFERENCES score_events(id)
  );
  INSERT INTO fundraising_actions_v3
    (id, created_at, resolved_at, type, status, amount_usd, destination_kind, shelter_id, animal_id, share_card_id, sponsor_id, payer_label, rejection_reason, note, device_id, idempotency_key, score_event_id)
  SELECT
    id, created_at, resolved_at, type, status, amount_usd, destination_kind, shelter_id, animal_id, share_card_id, sponsor_id, payer_label, rejection_reason, note, device_id, idempotency_key, score_event_id
  FROM fundraising_actions;
  DROP TABLE fundraising_actions;
  ALTER TABLE fundraising_actions_v3 RENAME TO fundraising_actions;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_actions_device_idem ON fundraising_actions (device_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_actions_created ON fundraising_actions (created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_actions_shelter ON fundraising_actions (shelter_id, status);
  `,
  },
]
