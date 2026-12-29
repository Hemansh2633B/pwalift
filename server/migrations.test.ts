// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
