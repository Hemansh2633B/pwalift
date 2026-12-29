// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { PawliftDb } from './db'
import { MIGRATIONS } from './migrations'

const dirs: string[] = []

function tempDb(): PawliftDb {
  const dir = mkdtempSync(join(tmpdir(), 'pwalift-migrations-'))
  dirs.push(dir)
  return new PawliftDb(join(dir, 'test.db'))
}

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})

describe('migration runner', () => {
  it('applies all migrations to a fresh database and records schema_version', () => {
    const db = tempDb()
    try {
      const versions = MIGRATIONS.map((m) => m.version)
      expect(db.schemaVersion()).toBe(versions[versions.length - 1])
      const rows = db.appliedMigrations()
      expect(rows.map((r) => r.version)).toEqual(versions)
    } finally {
      db.close()
    }
  })

  it('is idempotent — reopening the same file applies nothing new and keeps data', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pwalift-migrations-'))
    dirs.push(dir)
    const path = join(dir, 'reopen.db')
    const first = new PawliftDb(path)
    const animalCount = first.getAnimals().length
    first.close()
    const second = new PawliftDb(path)
    try {
      expect(second.schemaVersion()).toBe(MIGRATIONS[MIGRATIONS.length - 1].version)
      expect(second.appliedMigrations().length).toBe(MIGRATIONS.length)
      // Seed only happens on an empty database; data survives the reopen.
      expect(second.getAnimals().length).toBe(animalCount)
    } finally {
      second.close()
    }
  })

  it('v2 tables exist and are queryable (share_cards, model_metadata, security_events)', () => {
    const db = tempDb()
    try {
      // Every v2 table accepts the repository round-trip without SQL errors.
      db.upsertDevice('migration-device', new Date().toISOString())
      const card = db.upsertShareCard({
        id: 'PWL-MIGR01',
        createdAt: new Date().toISOString(),
        deviceId: 'migration-device',
        animalId: null,
        shelterId: 'shl_sunrise',
        score: 50,
        scoreIsDemonstration: true,
        message: 'Migration smoke',
      })
      expect(card.outcome).toBe('created')
      expect(db.getModelMetadata().connected).toBe(false)
      expect(db.getSecurityEvents(10)).toEqual([])
    } finally {
      db.close()
    }
  })

  it('resetDemoData clears simulated activity but preserves migrations and seeded records', () => {
    const db = tempDb()
    try {
      db.logSecurityEvent({ deviceId: 'd1', kind: 'duplicate-phash', decision: 'reject', detail: 'x' })
      db.resetDemoData()
      expect(db.getSecurityEvents(10)).toEqual([])
      expect(db.getAnimals().length).toBeGreaterThan(0)
      expect(db.getShelters().length).toBe(3)
      const versions = MIGRATIONS.map((m) => m.version)
      expect(db.schemaVersion()).toBe(versions[versions.length - 1])
      expect(db.appliedMigrations().length).toBe(versions.length)
    } finally {
      db.close()
    }
  })
})

describe('share_cards repository (schema v2)', () => {
  let db: PawliftDb
  beforeEach(() => {
    db = tempDb()
  })
  afterAll(() => {
    db.close()
  })

  it('registers, updates (same device) and conflicts (foreign device)', () => {
    db.upsertDevice('device-a', new Date().toISOString())
    db.upsertDevice('device-b', new Date().toISOString())
    const base = {
      createdAt: new Date().toISOString(),
      animalId: 'ani_momo' as string | null,
      shelterId: 'shl_sunrise' as string | null,
      score: 72 as number | null,
      scoreIsDemonstration: true,
      message: 'Meet Momo!',
    }
    const created = db.upsertShareCard({ id: 'PWL-UPSER1', deviceId: 'device-a', ...base })
    expect(created.outcome).toBe('created')
    const updated = db.upsertShareCard({ id: 'PWL-UPSER1', deviceId: 'device-a', ...base, score: 80, message: 'Updated' })
    expect(updated.outcome).toBe('updated')
    expect(updated.card.score).toBe(80)
    const conflict = db.upsertShareCard({ id: 'PWL-UPSER1', deviceId: 'device-b', ...base })
    expect(conflict.outcome).toBe('conflict')
    // Original metadata is untouched by the conflicting write.
    expect(db.getShareCard('PWL-UPSER1')!.message).toBe('Updated')
  })
})

describe('v2 → v3 upgrade path (BUG-010 fix on existing databases)', () => {
  it('migrates a real v2 database file: data survives, per-device key uniqueness replaces the global one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pwalift-upgrade-'))
    dirs.push(dir)
    const path = join(dir, 'legacy-v2.db')

    // Build a genuine v2 database with the shipped v1+v2 migration SQL.
    const legacy = new DatabaseSync(path)
    legacy.exec('PRAGMA foreign_keys = ON')
    // The runner creates the migrations bookkeeping table before anything else.
    legacy.exec('CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);')
    // Apply v1+v2 exactly as the runner would — including recording them —
    // so the resulting file is indistinguishable from a real v2 deployment.
    for (const migration of MIGRATIONS.slice(0, 2)) {
      legacy.exec(migration.sql)
      legacy
        .prepare('INSERT INTO migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(migration.version, migration.name, new Date().toISOString())
    }
    const nowIso = new Date().toISOString()
    for (const d of ['legacy-device-a', 'legacy-device-b']) {
      legacy.prepare('INSERT INTO devices (id, first_seen, last_seen) VALUES (?, ?, ?)').run(d, nowIso, nowIso)
    }
    // Raw migration SQL does not seed; add the FK targets the rows need.
    legacy
      .prepare(
        'INSERT INTO shelters (id, name, city, region, focus, monogram, intake_note) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run('shl_sunrise', 'Sunrise Street Animal Shelter', 'Guwahati', 'Assam', 'street-animal care', 'SS', 'Fictional demonstration shelter.')
    const insertAction = legacy.prepare(
      `INSERT INTO fundraising_actions (id, created_at, resolved_at, type, status, amount_usd, destination_kind, shelter_id, animal_id, share_card_id, sponsor_id, payer_label, rejection_reason, note, device_id, idempotency_key)
       VALUES (?, ?, NULL, 'owner-boost', 'pending', 2, 'shelter', 'shl_sunrise', NULL, NULL, NULL, 'Photo owner (visitor)', NULL, 'Simulated demonstration action — not real money.', ?, ?)`,
    )
    insertAction.run('act_legacy_1', nowIso, 'legacy-device-a', 'key-a')
    insertAction.run('act_legacy_2', nowIso, 'legacy-device-b', 'key-b')
    legacy.close()

    // Reopen with the current code: v3 must apply transparently.
    const upgraded = new PawliftDb(path)
    try {
      expect(upgraded.schemaVersion()).toBe(3)
      const actions = upgraded.getActions(50)
      expect(actions.map((a) => a.id).sort()).toEqual(['act_legacy_1', 'act_legacy_2'])
      // Old distinct keys are intact…
      expect(actions.every((a) => a.idempotency_key !== null)).toBe(true)
      // …and the NEW per-device uniqueness holds: same key, different device → allowed.
      expect(() =>
        upgraded.insertAction({
          id: 'act_legacy_3',
          created_at: nowIso,
          resolved_at: null,
          type: 'owner-boost',
          status: 'pending',
          amount_usd: 2,
          destination_kind: 'shelter',
          shelter_id: 'shl_sunrise',
          animal_id: null,
          share_card_id: null,
          sponsor_id: null,
          payer_label: 'Photo owner (visitor)',
          rejection_reason: null,
          note: 'Simulated demonstration action — not real money.',
          device_id: 'legacy-device-a',
          idempotency_key: 'key-b', // taken by device-b under v2 — legal per-device now
          score_event_id: null,
        }),
      ).not.toThrow()
      // Same device reusing a key is still rejected (real idempotency protection).
      expect(() =>
        upgraded.insertAction({
          id: 'act_legacy_4',
          created_at: nowIso,
          resolved_at: null,
          type: 'owner-boost',
          status: 'pending',
          amount_usd: 2,
          destination_kind: 'shelter',
          shelter_id: 'shl_sunrise',
          animal_id: null,
          share_card_id: null,
          sponsor_id: null,
          payer_label: 'Photo owner (visitor)',
          rejection_reason: null,
          note: 'Simulated demonstration action — not real money.',
          device_id: 'legacy-device-b',
          idempotency_key: 'key-b',
          score_event_id: null,
        }),
      ).toThrow()
    } finally {
      upgraded.close()
    }
  })
})
