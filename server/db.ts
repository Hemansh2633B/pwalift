import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import fixtures from '../shared/demo-fixtures.json'
import { MIGRATIONS } from './migrations'
import { logger } from './logger'

/**
 * SQLite persistence for Pawlift (node:sqlite — no native dependencies).
 *
 * Schema documented in docs/DATABASE.md and versioned in server/migrations.ts.
 * The repository-style methods below are the ONLY place SQL lives, so a Postgres
 * migration later touches this file and nothing else.
 *
 * The fundraising ledger is the `fundraising_actions` table itself — actions and
 * ledger entries are one append-mostly, status-tracked entity (never two tables
 * that could drift apart). Share-card *metadata* is stored server-side; the
 * photo pixels stay on the owner's device by design (privacy).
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
  score_event_id: string | null
}

export interface ScoreEventRow {
  id: string
  created_at: string
  device_id: string
  score: number | null
  source: string
  engine: string | null
  duration_ms: number | null
  phash: string | null
}

export interface ShareCardRow {
  id: string
  created_at: string
  device_id: string
  animal_id: string | null
  shelter_id: string | null
  score: number | null
  score_is_demonstration: number
  message: string
  sponsor_id: string | null
  confirmation_count: number
}

export interface SecurityEventRow {
  id: string
  created_at: string
  device_id: string
  kind: string
  decision: 'allow' | 'throttle' | 'reject'
  detail: string | null
}

export interface CampaignRow {
  featured_animal_id: string | null
  featured_since: string | null
}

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
    this.runMigrations()
    this.seedIfEmpty()
    this.seededAt = new Date().toISOString()
  }

  /** Applies pending migrations in order, once each, inside transactions. */
  private runMigrations(): void {
    this.db.exec('CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);')
    const applied = new Set(
      (this.db.prepare('SELECT version FROM migrations').all() as unknown as Array<{ version: number }>).map((r) => r.version),
    )
    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue
      this.db.exec('BEGIN IMMEDIATE')
      try {
        this.db.exec(migration.sql)
        this.db
          .prepare('INSERT INTO migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(migration.version, migration.name, new Date().toISOString())
        this.db.exec('COMMIT')
        logger.info('migration applied', { version: migration.version, name: migration.name })
      } catch (err) {
        this.db.exec('ROLLBACK')
        logger.error('migration failed', { version: migration.version, name: migration.name, err: String(err) })
        throw err
      }
    }
    this.db
      .prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
      .run('schema_version', String(MIGRATIONS[MIGRATIONS.length - 1].version))
  }

  schemaVersion(): number {
    const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get('schema_version') as { value: string } | undefined
    return row ? Number.parseInt(row.value, 10) : 0
  }

  appliedMigrations(): Array<{ version: number; name: string }> {
    return this.db.prepare('SELECT version, name FROM migrations ORDER BY version').all() as unknown as Array<{
      version: number
      name: string
    }>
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
    this.db
      .prepare('INSERT OR IGNORE INTO model_metadata (id, connected, updated_at) VALUES (1, 0, ?)')
      .run(new Date().toISOString())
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

  getAnimal(id: string): AnimalRow | undefined {
    return this.db.prepare('SELECT * FROM animals WHERE id = ?').get(id) as unknown as AnimalRow | undefined
  }

  getSponsor(): SponsorRow {
    return this.db.prepare('SELECT * FROM sponsors LIMIT 1').get() as unknown as SponsorRow
  }

  getSponsors(): SponsorRow[] {
    return this.db.prepare('SELECT * FROM sponsors ORDER BY name').all() as unknown as SponsorRow[]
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

  /**
   * SECURITY (BUG-010): idempotency keys are scoped to the OWNING device.
   * A key sent by a different device must never match — otherwise the
   * endpoint would replay someone else's entry payload to the caller.
   */
  findActionByIdempotencyKey(deviceId: string, key: string): ActionRow | undefined {
    return this.db
      .prepare('SELECT * FROM fundraising_actions WHERE idempotency_key = ? AND device_id = ?')
      .get(key, deviceId) as unknown as ActionRow | undefined
  }

  animalExists(id: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM animals WHERE id = ?').get(id))
  }

  shelterExists(id: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM shelters WHERE id = ?').get(id))
  }

  getScoreEvent(id: string): ScoreEventRow | undefined {
    return this.db.prepare('SELECT * FROM score_events WHERE id = ?').get(id) as unknown as ScoreEventRow | undefined
  }

  getShareCard(id: string): ShareCardRow | undefined {
    return this.db.prepare('SELECT * FROM share_cards WHERE id = ?').get(id) as unknown as ShareCardRow | undefined
  }

  getSecurityEvents(limit = 100): SecurityEventRow[] {
    return this.db
      .prepare('SELECT * FROM security_events ORDER BY created_at DESC LIMIT ?')
      .all(limit) as unknown as SecurityEventRow[]
  }

  getModelMetadata(): { connected: boolean; name: string | null; version: string | null; sha256: string | null; inputSummary: string | null; updatedAt: string } {
    const row = this.db.prepare('SELECT * FROM model_metadata WHERE id = 1').get() as unknown as
      | { connected: number; name: string | null; version: string | null; sha256: string | null; input_summary: string | null; updated_at: string }
      | undefined
    if (!row) {
      return { connected: false, name: null, version: null, sha256: null, inputSummary: null, updatedAt: new Date(0).toISOString() }
    }
    return {
      connected: row.connected === 1,
      name: row.name,
      version: row.version,
      sha256: row.sha256,
      inputSummary: row.input_summary,
      updatedAt: row.updated_at,
    }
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

  // ---------------------------------------------------------------- animals

  insertAnimal(row: AnimalRow): AnimalRow {
    this.db
      .prepare(
        `INSERT INTO animals (id, shelter_id, name, species, breed_label, age_months, age_label, photo, photo_alt, bio, need_score, fundability_demo, intake_date, demonstration_only)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(
        row.id, row.shelter_id, row.name, row.species, row.breed_label, row.age_months, row.age_label,
        row.photo, row.photo_alt, row.bio, row.need_score, row.fundability_demo, row.intake_date,
      )
    return row
  }

  /** Partial animal update; only the provided columns change. */
  updateAnimal(id: string, fields: Partial<Pick<AnimalRow, 'name' | 'breed_label' | 'bio' | 'age_months' | 'age_label' | 'need_score' | 'fundability_demo' | 'shelter_id'>>): AnimalRow | undefined {
    const map: Record<string, string> = {
      name: 'name',
      breed_label: 'breed_label',
      bio: 'bio',
      age_months: 'age_months',
      age_label: 'age_label',
      need_score: 'need_score',
      fundability_demo: 'fundability_demo',
      shelter_id: 'shelter_id',
    }
    const sets = Object.keys(fields)
      .filter((k) => map[k] !== undefined)
      .map((k) => `${map[k]} = ?`)
    if (sets.length === 0) return this.getAnimal(id)
    this.db
      .prepare(`UPDATE animals SET ${sets.join(', ')} WHERE id = ?`)
      .run(...Object.values(fields).filter((v) => v !== undefined), id)
    return this.getAnimal(id)
  }

  // ------------------------------------------------------------ share cards

  upsertShareCard(input: {
    id: string
    createdAt: string
    deviceId: string
    animalId: string | null
    shelterId: string | null
    score: number | null
    scoreIsDemonstration: boolean
    message: string
  }): { card: ShareCardRow; outcome: 'created' | 'updated' | 'conflict' } {
    const existing = this.getShareCard(input.id)
    if (existing) {
      if (existing.device_id !== input.deviceId) {
        return { card: existing, outcome: 'conflict' }
      }
      this.db
        .prepare(
          `UPDATE share_cards SET animal_id = ?, shelter_id = ?, score = ?, score_is_demonstration = ?, message = ? WHERE id = ?`,
        )
        .run(input.animalId, input.shelterId, input.score, input.scoreIsDemonstration ? 1 : 0, input.message, input.id)
      return { card: this.getShareCard(input.id)!, outcome: 'updated' }
    }
    this.db
      .prepare(
        `INSERT INTO share_cards (id, created_at, device_id, animal_id, shelter_id, score, score_is_demonstration, message, sponsor_id, confirmation_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0)`,
      )
      .run(input.id, input.createdAt, input.deviceId, input.animalId, input.shelterId, input.score, input.scoreIsDemonstration ? 1 : 0, input.message)
    return { card: this.getShareCard(input.id)!, outcome: 'created' }
  }

  /** One confirmation per simulated action referencing the card. */
  confirmShareCard(id: string): number | null {
    const card = this.getShareCard(id)
    if (!card) return null
    this.db.prepare('UPDATE share_cards SET confirmation_count = confirmation_count + 1 WHERE id = ?').run(id)
    return this.getShareCard(id)!.confirmation_count
  }

  setShareCardSponsor(id: string, sponsorId: string): void {
    this.db.prepare('UPDATE share_cards SET sponsor_id = ? WHERE id = ?').run(sponsorId, id)
  }

  // ---------------------------------------------------------------- actions

  insertAction(entry: ActionRow): ActionRow {
    this.db
      .prepare(
        `INSERT INTO fundraising_actions
         (id, created_at, resolved_at, type, status, amount_usd, destination_kind, shelter_id, animal_id, share_card_id, sponsor_id, payer_label, rejection_reason, note, device_id, idempotency_key, score_event_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.id, entry.created_at, entry.resolved_at, entry.type, entry.status, entry.amount_usd,
        entry.destination_kind, entry.shelter_id, entry.animal_id, entry.share_card_id, entry.sponsor_id,
        entry.payer_label, entry.rejection_reason, entry.note, entry.device_id, entry.idempotency_key, entry.score_event_id,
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
    scoreEventId: string | null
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
        score_event_id: input.scoreEventId,
      })
      if (input.shareCardId && status === 'pending') {
        this.confirmShareCard(input.shareCardId)
        this.setShareCardSponsor(input.shareCardId, input.sponsorId)
      }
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

  // ------------------------------------------------------------ score events

  insertScoreEvent(input: {
    id: string
    createdAt: string
    deviceId: string
    score: number | null
    source: string
    engine: string | null
    durationMs: number | null
    phash: string | null
  }): ScoreEventRow {
    this.db
      .prepare(
        'INSERT INTO score_events (id, created_at, device_id, score, source, engine, duration_ms, phash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(input.id, input.createdAt, input.deviceId, input.score, input.source, input.engine, input.durationMs, input.phash)
    return this.getScoreEvent(input.id)!
  }

  recentPhashes(deviceId: string, sinceMs: number, limit = 10): string[] {
    const rows = this.db
      .prepare('SELECT phash FROM score_events WHERE device_id = ? AND phash IS NOT NULL AND created_at >= ? ORDER BY created_at DESC LIMIT ?')
      .all(deviceId, new Date(sinceMs).toISOString(), limit) as unknown as Array<{ phash: string }>
    return rows.map((r) => r.phash)
  }

  // ---------------------------------------------------------- security events

  logSecurityEvent(input: { deviceId: string; kind: string; decision: 'allow' | 'throttle' | 'reject'; detail?: string }): void {
    this.db
      .prepare('INSERT INTO security_events (id, created_at, device_id, kind, decision, detail) VALUES (?, ?, ?, ?, ?, ?)')
      .run(`sec_${randomUUID()}`, new Date().toISOString(), input.deviceId, input.kind, input.decision, input.detail ?? null)
  }

  // ------------------------------------------------------------ model metadata

  setModelMetadata(input: { connected: boolean; name: string | null; version: string | null; sha256: string | null; inputSummary: string | null }): void {
    this.db
      .prepare(
        `INSERT INTO model_metadata (id, name, version, sha256, input_summary, connected, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, version = excluded.version, sha256 = excluded.sha256,
           input_summary = excluded.input_summary, connected = excluded.connected, updated_at = excluded.updated_at`,
      )
      .run(input.name, input.version, input.sha256, input.inputSummary, input.connected ? 1 : 0, new Date().toISOString())
  }

  /** Demo reset: wipes simulated activity, restores the seed budget. */
  resetDemoData(): void {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.exec('DELETE FROM fundraising_actions;')
      this.db.exec('DELETE FROM score_events;')
      this.db.exec('DELETE FROM security_events;')
      this.db.exec('DELETE FROM rate_limit_hits;')
      this.db.prepare('UPDATE sponsors SET budget_remaining_usd = budget_start_usd').run()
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
