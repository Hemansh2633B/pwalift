// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { evaluateWindow, RateLimitStore } from './rateLimit'
import { RATE_LIMITS } from './config'

describe('evaluateWindow (sliding-window rate limiting core)', () => {
  const WINDOW = 10 * 60 * 1000

  it('allows the first action and reports remaining budget', () => {
    const d = evaluateWindow(1000, [], WINDOW, 10)
    expect(d.allowed).toBe(true)
    expect(d.remaining).toBe(9)
  })

  it('allows up to the limit within the window', () => {
    const hits = [100, 200, 300, 400, 500]
    const d = evaluateWindow(1000, hits, WINDOW, 5)
    expect(d.allowed).toBe(false)
    expect(d.limit).toBe(5)
    expect(d.retryAfterSec).toBeGreaterThan(0)
  })

  it('ignores hits that fell outside the window', () => {
    const now = 1_000_000
    const hits = [now - WINDOW - 1, now - WINDOW - 500] // outside
    const d = evaluateWindow(now, hits, WINDOW, 2)
    expect(d.allowed).toBe(true)
    expect(d.remaining).toBe(1)
  })

  it('counts in-window hits correctly at the boundary', () => {
    const now = 1_000_000
    const hits = [now - WINDOW, now - WINDOW + 1] // first is exactly at the edge (excluded), second counts
    const d = evaluateWindow(now, hits, WINDOW, 2)
    expect(d.allowed).toBe(true)
  })

  it('computes retry-after from the oldest in-window hit', () => {
    const now = 1_000_000
    const oldest = now - 60_000
    const d = evaluateWindow(now, [oldest, now - 1000], WINDOW, 2)
    expect(d.allowed).toBe(false)
    expect(d.retryAfterSec).toBe(Math.ceil((oldest + WINDOW - now) / 1000))
  })
})

describe('RateLimitStore — BUG-012 hardening', () => {
  const WINDOW = RATE_LIMITS.windowMs

  function makeStore(): { store: RateLimitStore; db: DatabaseSync } {
    const db = new DatabaseSync(':memory:')
    db.exec(`CREATE TABLE rate_limit_hits (device_id TEXT NOT NULL, action TEXT NOT NULL, at_ms INTEGER NOT NULL, PRIMARY KEY (device_id, action, at_ms)) WITHOUT ROWID`)
    return { store: new RateLimitStore(db, () => nowMs), db }
  }

  let nowMs = 1_000_000
  beforeEach(() => {
    nowMs = 1_000_000
  })

  it('admission is transactional: 25 rapid consumes admit exactly 10 (limit)', () => {
    const { store } = makeStore()
    let allowed = 0
    for (let i = 0; i < 25; i++) {
      if (store.consume('device-a', 'owner-boost').allowed) allowed++
    }
    expect(allowed).toBe(RATE_LIMITS['owner-boost'])
  })

  it('global sweep purges rows abandoned by device-id rotation (table growth closed)', () => {
    const { store, db } = makeStore()
    // Abandoned devices leave rows behind (they never call consume again).
    const insert = db.prepare('INSERT INTO rate_limit_hits (device_id, action, at_ms) VALUES (?, ?, ?)')
    for (let i = 0; i < 50; i++) {
      insert.run(`rotated-${i}`, 'owner-boost', nowMs - WINDOW * 3)
    }
    // The first consume triggers the global sweep: abandoned rows are gone,
    // the live device's own row remains.
    store.consume('live-device', 'owner-boost')
    const rotated = (db.prepare(`SELECT COUNT(*) AS n FROM rate_limit_hits WHERE device_id LIKE 'rotated-%'`).get() as { n: number }).n
    expect(rotated).toBe(0)
    const total = (db.prepare('SELECT COUNT(*) AS n FROM rate_limit_hits').get() as { n: number }).n
    expect(total).toBe(1)
    // The sweep is amortized (once per window): an immediate second consume
    // does NOT re-sweep, so a fresh stale row survives until the next window.
    insert.run('fresh-visitor', 'owner-boost', nowMs - WINDOW * 3)
    store.consume('live-device', 'owner-boost')
    const fresh = (db.prepare(`SELECT COUNT(*) AS n FROM rate_limit_hits WHERE device_id = 'fresh-visitor'`).get() as { n: number }).n
    expect(fresh).toBe(1)
  })
})
