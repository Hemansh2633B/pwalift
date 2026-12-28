import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import fixtures from '../shared/demo-fixtures.json'

/**
 * SQLite persistence for Pawlift (node:sqlite — no native dependencies).
 *
 * Schema documented in docs/DATABASE.md. The repository-style methods below are
 * the ONLY place SQL lives, so a Postgres migration later touches this file and
 * nothing else.
 */

export interface ShelterRow {
  id: string
  name: string
  city: string
  region: string
  focus: string
  monogram: string
  intake_note: string
}

export interface AnimalRow {
  id: string
  shelter_id: string
  name: string
  species: string
  breed_label: string
  age_months: number
  age_label: string
  photo: string
  photo_alt: string
  bio: string
  need_score: number
  fundability_demo: number
  intake_date: string
}

export interface SponsorRow {
  id: string
  name: string
  kind: string
  disclosure: string
  budget_start_usd: number
  budget_remaining_usd: number
}

export interface ActionRow {
  id: string
  created_at: string
  resolved_at: string | null
  type: 'owner-boost' | 'sponsor-share'
  status: 'pending' | 'simulated' | 'rejected'
  amount_usd: number
  destination_kind: 'shelter' | 'general-care'
  shelter_id: string | null
  animal_id: string | null
  share_card_id: string | null
  sponsor_id: string | null
  payer_label: string
  rejection_reason: string | null
  note: string
  device_id: string
  idempotency_key: string | null
}

export interface CampaignRow {
  featured_animal_id: string | null
  featured_since: string | null
}

const SCHEMA_VERSION = 1

const MIGRATIONS = [
  `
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
    photo TEXT NOT NULL,
    photo_alt TEXT NOT NULL,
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
]

const SIMULATION_NOTE = 'Simulated demonstration action — not real money.'

export class PawliftDb {
  readonly db: DatabaseSync
  readonly seededAt: string

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true })
    }
    this.db = new DatabaseSync(dbPath)
    this.db.exec('PRAGMA journal_mode = WAL;')
    this.db.exec('PRAGMA foreign_keys = ON;')
    for (const migration of MIGRATIONS) this.db.exec(migration)
    this.db
      .prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
      .run('schema_version', String(SCHEMA_VERSION))
    this.seedIfEmpty()
    this.seededAt = new Date().toISOString()
  }

  private seedIfEmpty(): void {
    const shelterCount = (this.db.prepare('SELECT COUNT(*) AS n FROM shelters').get() as { n: number }).n
    if (shelterCount > 0) return
    const insertShelter = this.db.prepare(
      'INSERT INTO shelters (id, name, city, region, focus, monogram, intake_note, fictional) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
    )
    for (const s of fixtures.shelters) {
      insertShelter.run(s.id, s.name, s.city, s.region, s.focus, s.monogram, s.intakeNote)
    }
    const insertAnimal = this.db.prepare(
      `INSERT INTO animals (id, shelter_id, name, species, breed_label, age_months, age_label, photo, photo_alt, bio, need_score, fundability_demo, intake_date, demonstration_only)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    )
    for (const a of fixtures.animals) {
      insertAnimal.run(
        a.id, a.shelterId, a.name, a.species, a.breedLabel, a.ageMonths, a.ageLabel,
        a.photo, a.photoAlt, a.bio, a.needScore, a.fundabilityDemo, a.intakeDate,
      )
    }
    const sponsor = fixtures.sponsor
    this.db
      .prepare('INSERT INTO sponsors (id, name, kind, disclosure, budget_start_usd, budget_remaining_usd) VALUES (?, ?, ?, ?, ?, ?)')
      .run(sponsor.id, sponsor.name, sponsor.kind, sponsor.disclosure, sponsor.budgetStartUsd, sponsor.budgetRemainingUsd)
    this.db.prepare('INSERT OR IGNORE INTO campaign (id, featured_animal_id, featured_since) VALUES (1, NULL, NULL)').run()
  }

  // ------------------------------------------------------------------ reads

  getShelters(): ShelterRow[] {
    return this.db.prepare('SELECT * FROM shelters ORDER BY name').all() as unknown as ShelterRow[]
  }

  getAnimals(shelterId?: string): AnimalRow[] {
    if (shelterId) {
      return this.db.prepare('SELECT * FROM animals WHERE shelter_id = ? ORDER BY name').all(shelterId) as unknown as AnimalRow[]
    }
    return this.db.prepare('SELECT * FROM animals ORDER BY name').all() as unknown as AnimalRow[]
  }

  getSponsor(): SponsorRow {
    return this.db.prepare('SELECT * FROM sponsors LIMIT 1').get() as unknown as SponsorRow
  }

  getCampaign(): CampaignRow {
    return this.db.prepare('SELECT featured_animal_id, featured_since FROM campaign WHERE id = 1').get() as unknown as CampaignRow
  }

  getActions(limit = 200): ActionRow[] {
    return this.db
      .prepare('SELECT * FROM fundraising_actions ORDER BY created_at DESC LIMIT ?')
      .all(limit) as unknown as ActionRow[]
  }

  getAction(id: string): ActionRow | undefined {
    return this.db.prepare('SELECT * FROM fundraising_actions WHERE id = ?').get(id) as unknown as ActionRow | undefined
  }

  findActionByIdempotencyKey(key: string): ActionRow | undefined {
    return this.db.prepare('SELECT * FROM fundraising_actions WHERE idempotency_key = ?').get(key) as unknown as ActionRow | undefined
  }

  animalExists(id: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM animals WHERE id = ?').get(id))
  }

  shelterExists(id: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM shelters WHERE id = ?').get(id))
  }

  // ---------------------------------------------------------------- devices

  upsertDevice(id: string, nowIso: string): void {
    this.db
      .prepare(
        `INSERT INTO devices (id, first_seen, last_seen) VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen`,
      )
      .run(id, nowIso, nowIso)
  }

  // ---------------------------------------------------------------- writes

  insertAction(entry: Omit<ActionRow, 'id'> & { id: string }): ActionRow {
    this.db
      .prepare(
        `INSERT INTO fundraising_actions
         (id, created_at, resolved_at, type, status, amount_usd, destination_kind, shelter_id, animal_id, share_card_id, sponsor_id, payer_label, rejection_reason, note, device_id, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.id, entry.created_at, entry.resolved_at, entry.type, entry.status, entry.amount_usd,
        entry.destination_kind, entry.shelter_id, entry.animal_id, entry.share_card_id, entry.sponsor_id,
        entry.payer_label, entry.rejection_reason, entry.note, entry.device_id, entry.idempotency_key,
      )
    return entry
  }

  /**
   * Sponsor share creation with budget reservation, in one transaction:
   * rejected (visibly recorded) when the remaining budget is insufficient.
   */
  createSponsorShareTxn(input: {
    id: string
    createdAt: string
    amountUsd: number
    destination: { kind: 'shelter' | 'general-care'; shelterId: string | null }
    animalId: string | null
    shareCardId: string | null
    sponsorId: string
    sponsorName: string
    deviceId: string
    idempotencyKey: string | null
  }): ActionRow {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const sponsor = this.getSponsor()
      let status: 'pending' | 'rejected' = 'pending'
      let rejectionReason: string | null = null
      let resolvedAt: string | null = null
      if (sponsor.budget_remaining_usd < input.amountUsd) {
        status = 'rejected'
        rejectionReason = 'Demonstration sponsor budget exhausted — no simulated funds remained.'
        resolvedAt = input.createdAt
      } else {
        this.db
          .prepare('UPDATE sponsors SET budget_remaining_usd = budget_remaining_usd - ? WHERE id = ?')
          .run(input.amountUsd, sponsor.id)
      }
      const entry = this.insertAction({
        id: input.id,
        created_at: input.createdAt,
        resolved_at: resolvedAt,
        type: 'sponsor-share',
        status,
        amount_usd: input.amountUsd,
        destination_kind: input.destination.kind,
        shelter_id: input.destination.shelterId,
        animal_id: input.animalId,
        share_card_id: input.shareCardId,
        sponsor_id: input.sponsorId,
        payer_label: `${input.sponsorName} (demonstration sponsor)`,
        rejection_reason: rejectionReason,
        note: SIMULATION_NOTE,
        device_id: input.deviceId,
        idempotency_key: input.idempotencyKey,
      })
      this.db.exec('COMMIT')
      return entry
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }

  /** Settles a pending entry (demo processor completion). */
  settleAction(id: string, nowIso: string): ActionRow | undefined {
    this.db
      .prepare(`UPDATE fundraising_actions SET status = 'simulated', resolved_at = ? WHERE id = ? AND status = 'pending'`)
      .run(nowIso, id)
    return this.getAction(id)
  }

  /** Settles every pending entry older than the TTL. Returns settled count. */
  settleStale(nowMs: number, ttlMs: number): number {
    const cutoff = new Date(nowMs - ttlMs).toISOString()
    const stale = this.db
      .prepare(`SELECT id FROM fundraising_actions WHERE status = 'pending' AND created_at <= ?`)
      .all(cutoff) as unknown as Array<{ id: string }>
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const nowIso = new Date(nowMs).toISOString()
      for (const row of stale) {
        this.db
          .prepare(`UPDATE fundraising_actions SET status = 'simulated', resolved_at = ? WHERE id = ? AND status = 'pending'`)
          .run(nowIso, row.id)
      }
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
    return stale.length
  }

  setFeaturedAnimal(animalId: string | null, sinceIso: string | null): void {
    this.db
      .prepare('UPDATE campaign SET featured_animal_id = ?, featured_since = ? WHERE id = 1')
      .run(animalId, sinceIso)
  }

  insertScoreEvent(input: {
    id: string
    createdAt: string
    deviceId: string
    score: number | null
    source: string
    engine: string | null
    durationMs: number | null
    phash: string | null
  }): void {
    this.db
      .prepare(
        'INSERT INTO score_events (id, created_at, device_id, score, source, engine, duration_ms, phash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(input.id, input.createdAt, input.deviceId, input.score, input.source, input.engine, input.durationMs, input.phash)
  }

  recentPhashes(deviceId: string, sinceMs: number, limit = 10): string[] {
    const rows = this.db
      .prepare('SELECT phash FROM score_events WHERE device_id = ? AND phash IS NOT NULL AND created_at >= ? ORDER BY created_at DESC LIMIT ?')
      .all(deviceId, new Date(sinceMs).toISOString(), limit) as unknown as Array<{ phash: string }>
    return rows.map((r) => r.phash)
  }

  /** Demo reset: wipes simulated activity, restores the seed budget. */
  resetDemoData(): void {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.exec('DELETE FROM fundraising_actions;')
      this.db.exec('DELETE FROM score_events;')
      this.db.exec('DELETE FROM rate_limit_hits;')
      this.db
        .prepare('UPDATE sponsors SET budget_remaining_usd = budget_start_usd')
        .run()
      this.db.prepare('UPDATE campaign SET featured_animal_id = NULL, featured_since = NULL WHERE id = 1').run()
      this.db.exec('COMMIT')
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }

  close(): void {
    this.db.close()
  }
}
