// @vitest-environment node
import { afterEach, beforeAll, afterAll, describe, expect, it } from 'vitest'
import supertest from 'supertest'
import type { Express } from 'express'
import { createApp } from './app'
import type { PawliftDb } from './db'

const DEVICE = 'test-device-0001'
const DEVICE_2 = 'test-device-0002'

const headers = (device: string = DEVICE) => ({ 'X-Device-Id': device })

let app: Express
let db: PawliftDb

beforeAll(() => {
  const created = createApp({ dbPath: ':memory:', settleTtlMs: 30, allowDemoReset: true, distDir: null })
  app = created.app
  db = created.db
})

afterAll(() => {
  db.close()
})

// Reset the demo data between test groups to isolate rate-limit budgets.
afterEach(async () => {
  await supertest(app).post('/api/demo/reset').set(headers())
})

describe('Pawlift API — contract', () => {
  it('GET /api/health is open without device identification', async () => {
    const res = await supertest(app).get('/api/health')
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)
    expect(res.body.version).toBeTruthy()
  })

  it('GET /api/shelters returns the three fictional demonstration shelters', async () => {
    const res = await supertest(app).get('/api/shelters').set(headers())
    expect(res.status).toBe(200)
    expect(res.body.shelters).toHaveLength(3)
    expect(res.body.shelters.every((s: { fictional: boolean }) => s.fictional === true)).toBe(true)
    expect(res.body.shelters[0].intakeNote).toBeTruthy()
  })

  it('GET /api/animals filters by shelter and rejects unknown shelters', async () => {
    const all = await supertest(app).get('/api/animals').set(headers())
    expect(all.body.animals).toHaveLength(6)
    const filtered = await supertest(app).get('/api/animals?shelter=shl_riverbend').set(headers())
    expect(filtered.body.animals).toHaveLength(2)
    const unknown = await supertest(app).get('/api/animals?shelter=shl_ghost').set(headers())
    expect(unknown.status).toBe(404)
    expect(unknown.body.error.code).toBe('unknown_shelter')
  })

  it('requires a valid device id on /api routes', async () => {
    const missing = await supertest(app).get('/api/animals')
    expect(missing.status).toBe(400)
    expect(missing.body.error.code).toBe('invalid_device')
    const bad = await supertest(app).get('/api/animals').set({ 'X-Device-Id': 'x' })
    expect(bad.status).toBe(400)
  })

  it('GET /api/bootstrap returns the full demo snapshot', async () => {
    const res = await supertest(app).get('/api/bootstrap').set(headers())
    expect(res.status).toBe(200)
    expect(res.body.shelters).toHaveLength(3)
    expect(res.body.animals).toHaveLength(6)
    expect(res.body.sponsor.budgetRemainingUsd).toBe(20)
    expect(res.body.ledger).toEqual([])
    expect(res.body.ranking[0].rank).toBe(1)
    expect(res.body.rateLimits['owner-boost']).toBeGreaterThan(0)
  })
})

describe('Pawlift API — boost actions', () => {
  it('creates a pending boost routed transparently to the top-ranked shelter, then settles it', async () => {
    const created = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 2, shelterId: 'transparent' })
    expect(created.status).toBe(201)
    expect(created.body.entry.status).toBe('pending')
    expect(created.body.entry.destination.kind).toBe('shelter')
    expect(created.body.rankedShelter.rank).toBe(1)
    expect(created.body.replayed).toBe(false)

    // settle before TTL — owner may settle their own entry
    const settled = await supertest(app)
      .post(`/api/actions/${created.body.entry.id}/settle`)
      .set(headers())
    expect(settled.body.entry.status).toBe('simulated')

    const ledger = await supertest(app).get('/api/ledger').set(headers())
    expect(ledger.body.entries).toHaveLength(1)
    expect(ledger.body.entries[0].status).toBe('simulated')
  })

  it('validates amounts and shelter targets', async () => {
    const badAmount = await supertest(app).post('/api/actions/boost').set(headers()).send({ amountUsd: 7 })
    expect(badAmount.status).toBe(400)
    expect(badAmount.body.error.code).toBe('invalid_amount')
    const badShelter = await supertest(app).post('/api/actions/boost').set(headers()).send({ amountUsd: 2, shelterId: 'shl_ghost' })
    expect(badShelter.status).toBe(404)
  })

  it('replays the original response for a repeated idempotency key (duplicate-action protection)', async () => {
    const key = 'idem-abc-123'
    const first = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 5, shelterId: 'transparent', idempotencyKey: key })
    expect(first.status).toBe(201)
    const replay = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 5, shelterId: 'transparent', idempotencyKey: key })
    expect(replay.status).toBe(200)
    expect(replay.body.replayed).toBe(true)
    expect(replay.body.entry.id).toBe(first.body.entry.id)
    // No duplicate ledger entry was created.
    const ledger = await supertest(app).get('/api/ledger').set(headers())
    expect(ledger.body.entries).toHaveLength(1)
  })

  it('throttles devices beyond the boost rate limit (429 + Retry-After)', async () => {
    let lastStatus = 0
    let retryAfter: string | null = null
    for (let i = 0; i < 12; i++) {
      const res = await supertest(app).post('/api/actions/boost').set(headers()).send({ amountUsd: 2 })
      lastStatus = res.status
      if (res.status === 429) {
        retryAfter = res.headers['retry-after']
        expect(res.body.error.code).toBe('rate_limited')
        break
      }
    }
    expect(lastStatus).toBe(429)
    expect(Number.parseInt(retryAfter ?? '0', 10)).toBeGreaterThan(0)
  })

  it('isolates rate limits per device', async () => {
    // Exhaust device 1's boost budget.
    for (let i = 0; i < 10; i++) {
      await supertest(app).post('/api/actions/boost').set(headers()).send({ amountUsd: 2 })
    }
    const blocked = await supertest(app).post('/api/actions/boost').set(headers()).send({ amountUsd: 2 })
    expect(blocked.status).toBe(429)
    // Device 2 is unaffected.
    const other = await supertest(app).post('/api/actions/boost').set(headers(DEVICE_2)).send({ amountUsd: 2 })
    expect(other.status).toBe(201)
  })

  it('forbids settling another device’s entry', async () => {
    const created = await supertest(app).post('/api/actions/boost').set(headers()).send({ amountUsd: 2 })
    const stranger = await supertest(app)
      .post(`/api/actions/${created.body.entry.id}/settle`)
      .set(headers(DEVICE_2))
    expect(stranger.status).toBe(403)
    expect(stranger.body.error.code).toBe('not_owner')
  })
})

describe('Pawlift API — sponsor shares', () => {
  it('draws down the sponsor budget and visibly rejects once exhausted', async () => {
    for (let i = 0; i < 4; i++) {
      const res = await supertest(app).post('/api/actions/share').set(headers()).send({})
      expect(res.status).toBe(201)
      expect(res.body.entry.status).toBe('pending')
      expect(res.body.sponsor.budgetRemainingUsd).toBe(20 - (i + 1) * 5)
    }
    const fifth = await supertest(app).post('/api/actions/share').set(headers()).send({})
    expect(fifth.status).toBe(201)
    expect(fifth.body.entry.status).toBe('rejected')
    expect(fifth.body.entry.rejectionReason).toMatch(/budget exhausted/i)
    expect(fifth.body.sponsor.budgetRemainingUsd).toBe(0)

    const ledger = await supertest(app).get('/api/ledger').set(headers())
    expect(ledger.body.entries.filter((e: { status: string }) => e.status === 'rejected')).toHaveLength(1)
  })
})

describe('Pawlift API — score events & perceptual duplicate detection', () => {
  it('accepts a score event and records metadata without any image payload', async () => {
    const res = await supertest(app)
      .post('/api/score-event')
      .set(headers())
      .send({ score: 64, source: 'demonstration-heuristic', engine: 'demo-heuristic', durationMs: 42, phash: 'a1b2c3d4e5f60718' })
    expect(res.status).toBe(201)
    expect(res.body.accepted).toBe(true)
    expect(res.body.duplicateSuspected).toBe(false)
  })

  it('flags duplicate-photo spam once the same hash repeats', async () => {
    const phash = 'deadbeefdeadbeef'
    for (let i = 0; i < 3; i++) {
      await supertest(app).post('/api/score-event').set(headers()).send({ score: 50, source: 'demo', phash })
    }
    const fourth = await supertest(app).post('/api/score-event').set(headers()).send({ score: 50, source: 'demo', phash })
    expect(fourth.body.duplicateSuspected).toBe(true)
    expect(fourth.body.nearestDistance).toBe(0)
  })

  it('validates the phash format and score range', async () => {
    const badHash = await supertest(app).post('/api/score-event').set(headers()).send({ score: 50, source: 'demo', phash: 'zzzz' })
    expect(badHash.status).toBe(400)
    const badScore = await supertest(app).post('/api/score-event').set(headers()).send({ score: 150, source: 'demo' })
    expect(badScore.status).toBe(400)
  })
})

describe('Pawlift API — campaign (featured animal)', () => {
  it('sets exactly one featured animal and exposes it via /api/campaign', async () => {
    const set = await supertest(app).post('/api/campaign/featured').set(headers()).send({ animalId: 'ani_momo' })
    expect(set.status).toBe(200)
    expect(set.body.featuredAnimalId).toBe('ani_momo')
    expect(set.body.featuredSince).toBeTruthy()
    const get = await supertest(app).get('/api/campaign').set(headers())
    expect(get.body.featuredAnimalId).toBe('ani_momo')
    // The featured shelter's fairness term drops to 0.
    const riverbendOrSunrise = get.body.ranking.find(
      (r: { shelterId: string }) => r.shelterId === 'shl_sunrise',
    )
    expect(riverbendOrSunrise.components.fairness).toBe(0)
  })

  it('rejects unknown animals', async () => {
    const res = await supertest(app).post('/api/campaign/featured').set(headers()).send({ animalId: 'ani_ghost' })
    expect(res.status).toBe(404)
  })
})

describe('Pawlift API — demo reset', () => {
  it('wipes simulated activity and restores the sponsor budget', async () => {
    await supertest(app).post('/api/actions/boost').set(headers()).send({ amountUsd: 2 })
    await supertest(app).post('/api/actions/share').set(headers()).send({})
    const reset = await supertest(app).post('/api/demo/reset').set(headers())
    expect(reset.status).toBe(200)
    const ledger = await supertest(app).get('/api/ledger').set(headers())
    expect(ledger.body.entries).toHaveLength(0)
    const boot = await supertest(app).get('/api/bootstrap').set(headers())
    expect(boot.body.sponsor.budgetRemainingUsd).toBe(20)
  })
})
