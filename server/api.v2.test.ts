// @vitest-environment node
// Phase 2 endpoint coverage: animals CRUD, share cards, sponsors, admin
// visibility, and the sponsor-share verification pipeline.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import supertest from 'supertest'
import type { Express } from 'express'
import { createApp } from './app'
import type { PawliftDb } from './db'

const DEVICE = 'v2-device-000001'
const DEVICE_2 = 'v2-device-000002'
const ADMIN_TOKEN = 'unit-test-admin-token-32chars'

const headers = (device: string = DEVICE) => ({ 'X-Device-Id': device })

let app: Express
let db: PawliftDb

beforeAll(() => {
  const created = createApp({
    dbPath: ':memory:',
    settleTtlMs: 25,
    allowDemoReset: true,
    distDir: null,
    adminToken: ADMIN_TOKEN,
  })
  app = created.app
  db = created.db
})

afterAll(() => {
  db.close()
})

afterEach(async () => {
  await supertest(app).post('/api/demo/reset').set(headers())
})

async function newScoreEvent(device: string, phash: string | null, score = 60): Promise<string> {
  const res = await supertest(app)
    .post('/api/score-event')
    .set(headers(device))
    .send({ score, source: 'demo-fixtures', engine: 'heuristic', durationMs: 10, phash })
  expect(res.status).toBe(201)
  expect(typeof res.body.id).toBe('string')
  return res.body.id as string
}

describe('GET /api/sponsors', () => {
  it('exposes the demonstration sponsor with budget transparency', async () => {
    const res = await supertest(app).get('/api/sponsors').set(headers())
    expect(res.status).toBe(200)
    const [sponsor] = res.body.sponsors
    expect(sponsor.id).toBe('spn_warm_paws')
    expect(sponsor.budgetStartUsd).toBe(20)
    expect(sponsor.budgetRemainingUsd).toBe(20)
    expect(sponsor.disclosure).toMatch(/simulated ledger events/i)
  })
})

describe('animal management endpoints', () => {
  it('creates an animal, lists it in the shelter and shows its detail', async () => {
    const create = await supertest(app)
      .post('/api/animals')
      .set(headers())
      .send({
        name: 'Maple',
        species: 'cat',
        ageMonths: 7,
        needScore: 64,
        fundabilityDemo: 58,
        shelterId: 'shl_riverbend',
        breedLabel: 'Domestic shorthair',
        bio: 'Demonstration cat.',
      })
    expect(create.status).toBe(201)
    const animal = create.body.animal
    expect(animal.demonstrationOnly).toBe(true)
    expect(animal.photo).toBe('/images/animal-placeholder.svg')
    expect(animal.ageLabel).toBe('7 mo')

    const list = await supertest(app).get('/api/animals?shelter=shl_riverbend').set(headers())
    expect(list.body.animals.some((a: { id: string }) => a.id === animal.id)).toBe(true)

    const detail = await supertest(app).get(`/api/animals/${animal.id}`).set(headers())
    expect(detail.status).toBe(200)
    expect(detail.body.animal.name).toBe('Maple')
    expect(detail.body.animal.shelterId).toBe('shl_riverbend')
  })

  it('patches fields and re-derives the age label', async () => {
    const create = await supertest(app)
      .post('/api/animals')
      .set(headers())
      .send({ name: 'Basil', species: 'rabbit', ageMonths: 6, needScore: 40, fundabilityDemo: 50, shelterId: 'shl_hilltop' })
    const id = create.body.animal.id
    const patch = await supertest(app)
      .patch(`/api/animals/${id}`)
      .set(headers())
      .send({ ageMonths: 30, needScore: 55 })
    expect(patch.status).toBe(200)
    expect(patch.body.animal.ageLabel).toBe('2 yr 6 mo')
    expect(patch.body.animal.needScore).toBe(55)
  })

  it('rejects invalid payloads with 400 invalid_field', async () => {
    const cases: Array<Record<string, unknown>> = [
      { name: '', species: 'cat', ageMonths: 5, needScore: 50, fundabilityDemo: 50, shelterId: 'shl_hilltop' },
      { name: 'Ok', species: 'ferret', ageMonths: 5, needScore: 50, fundabilityDemo: 50, shelterId: 'shl_hilltop' },
      { name: 'Ok', species: 'cat', ageMonths: 900, needScore: 50, fundabilityDemo: 50, shelterId: 'shl_hilltop' },
      { name: 'Ok', species: 'cat', ageMonths: 5, needScore: 150, fundabilityDemo: 50, shelterId: 'shl_hilltop' },
      { name: 'Ok', species: 'cat', ageMonths: 5, needScore: 50, fundabilityDemo: 50, shelterId: 'shl_ghost' },
    ]
    for (const body of cases.slice(0, 4)) {
      const res = await supertest(app).post('/api/animals').set(headers()).send(body)
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('invalid_field')
    }
    // Unknown shelter references 404 with a structured error (same as GET /api/animals?shelter=).
    const unknownShelter = await supertest(app).post('/api/animals').set(headers()).send(cases[4])
    expect(unknownShelter.status).toBe(404)
    expect(unknownShelter.body.error.code).toBe('unknown_shelter')
    const emptyNamePatch = await supertest(app)
      .patch('/api/animals/ani_momo')
      .set(headers())
      .send({ name: '' })
    expect(emptyNamePatch.status).toBe(400)
  })

  it('404s unknown animals on detail and patch', async () => {
    const detail = await supertest(app).get('/api/animals/ani_ghost').set(headers())
    expect(detail.status).toBe(404)
    const patch = await supertest(app).patch('/api/animals/ani_ghost').set(headers()).send({ needScore: 10 })
    expect(patch.status).toBe(404)
  })

  it('rejects unknown routes and malformed JSON with structured errors', async () => {
    const route = await supertest(app).get('/api/definitely-not-a-route').set(headers())
    expect(route.status).toBe(404)
    expect(route.body.error.code).toBe('not_found')
    const badJson = await supertest(app)
      .post('/api/animals')
      .set(headers())
      .set('Content-Type', 'application/json')
      .send('{"name": broken')
    expect(badJson.status).toBe(400)
    expect(badJson.body.error.code).toBe('invalid_json')
  })
})

describe('share-card registration and retrieval', () => {
  const cardBody = {
    id: 'PWL-ABC234',
    animalId: 'ani_momo',
    shelterId: 'shl_sunrise',
    score: 72,
    scoreIsDemonstration: true,
    message: 'Meet Momo!',
  }

  it('registers metadata, updates for the owner, conflicts for other devices', async () => {
    const create = await supertest(app).post('/api/share-cards').set(headers()).send(cardBody)
    expect(create.status).toBe(201)
    expect(create.body.card.imageAvailable).toBe(false)

    const update = await supertest(app)
      .post('/api/share-cards')
      .set(headers())
      .send({ ...cardBody, score: 75, message: '' })
    expect(update.status).toBe(201)
    expect(update.body.card.score).toBe(75)
    expect(update.body.card.message).toBe('')

    const conflict = await supertest(app).post('/api/share-cards').set(headers(DEVICE_2)).send(cardBody)
    expect(conflict.status).toBe(409)
    expect(conflict.body.error.code).toBe('share_card_conflict')

    const invalid = await supertest(app)
      .post('/api/share-cards')
      .set(headers())
      .send({ ...cardBody, id: 'not-a-card-id' })
    expect(invalid.status).toBe(400)
  })

  it('serves metadata cross-device without the photograph and resolves sponsor names', async () => {
    await supertest(app).post('/api/share-cards').set(headers()).send(cardBody)
    const scoreEventId = await newScoreEvent(DEVICE, null)
    await supertest(app)
      .post('/api/actions/share')
      .set(headers())
      .send({ shelterId: 'shl_sunrise', animalId: 'ani_momo', shareCardId: 'PWL-ABC234', scoreEventId })

    const foreign = await supertest(app).get('/api/share-cards/PWL-ABC234').set(headers(DEVICE_2))
    expect(foreign.status).toBe(200)
    expect(foreign.body.card.imageAvailable).toBe(false)
    expect(foreign.body.card.sponsorName).toBe('The Warm Paws Collective')
    expect(foreign.body.card.confirmationCount).toBe(1)

    const unknown = await supertest(app).get('/api/share-cards/PWL-ZZZ999').set(headers())
    expect(unknown.status).toBe(404)
    expect(unknown.body.error.code).toBe('unknown_share_card')
  })
})

describe('sponsor-share verification pipeline', () => {
  it('accepts a share backed by the device\'s own score event and settles it', async () => {
    const scoreEventId = await newScoreEvent(DEVICE, 'aabbccdd00112233')
    const share = await supertest(app)
      .post('/api/actions/share')
      .set(headers())
      .send({ shelterId: 'shl_hilltop', animalId: 'ani_roo', scoreEventId })
    expect(share.status).toBe(201)
    expect(share.body.entry.status).toBe('pending')
    expect(share.body.entry.scoreEventId).toBe(scoreEventId)

    // Small settle TTL → the entry resolves to simulated.
    await new Promise((r) => setTimeout(r, 40))
    await supertest(app).get('/api/bootstrap').set(headers())
    const ledger = await supertest(app).get('/api/ledger').set(headers())
    const settled = ledger.body.entries.find((e: { id: string }) => e.id === share.body.entry.id)
    expect(settled.status).toBe('simulated')
    expect(settled.note).toMatch(/not real money/i)
  })

  it('403s shares backed by another device\'s score event and 404s unknown ones', async () => {
    const scoreEventId = await newScoreEvent(DEVICE, null)
    const notOwner = await supertest(app)
      .post('/api/actions/share')
      .set(headers(DEVICE_2))
      .send({ shelterId: 'shl_hilltop', scoreEventId })
    expect(notOwner.status).toBe(403)
    expect(notOwner.body.error.code).toBe('not_owner')

    const unknown = await supertest(app)
      .post('/api/actions/share')
      .set(headers())
      .send({ shelterId: 'shl_hilltop', scoreEventId: 'se_missing' })
    expect(unknown.status).toBe(404)
    expect(unknown.body.error.code).toBe('unknown_score_event')
  })

  it('visibly REJECTS a share when the photo hash looks like duplicate spam', async () => {
    // evaluatePhash flags a phash once `duplicateThreshold` (3) identical
    // recent hashes are on record — so a burst of same-photo shares trips it.
    const phash = 'fedcba9876543210'
    let lastAccepted: Record<string, unknown> | null = null
    for (let i = 0; i < 4; i++) {
      const scoreEventId = await newScoreEvent(DEVICE, phash)
      const share = await supertest(app)
        .post('/api/actions/share')
        .set(headers())
        .send({ shelterId: 'shl_sunrise', scoreEventId })
      if (share.status === 201 && share.body.entry.status === 'rejected') {
        lastAccepted = share.body
        break
      }
    }
    expect(lastAccepted).not.toBeNull()
    const entry = lastAccepted!.entry as { status: string; rejectionReason: string; amountUsd: number }
    expect(entry.status).toBe('rejected')
    expect(entry.rejectionReason).toMatch(/duplicate photo/i)
    expect(entry.amountUsd).toBe(5)

    // Two shares were allowed (1 and 2 identical hashes on record), the third
    // trips the threshold. Rejections consume no budget.
    const sponsors = await supertest(app).get('/api/sponsors').set(headers())
    expect(sponsors.body.sponsors[0].budgetRemainingUsd).toBe(20 - 5 * 2)
  })

  it('visibly REJECTS shares once the sponsor budget is exhausted', async () => {
    // Spend the whole $20 budget with four successful $5 shares.
    for (let i = 0; i < 4; i++) {
      const scoreEventId = await newScoreEvent(DEVICE, null)
      const share = await supertest(app)
        .post('/api/actions/share')
        .set(headers())
        .send({ shelterId: 'shl_riverbend', scoreEventId })
      expect(share.body.entry.status).toBe('pending')
    }
    const scoreEventId = await newScoreEvent(DEVICE, null)
    const exhausted = await supertest(app)
      .post('/api/actions/share')
      .set(headers())
      .send({ shelterId: 'shl_riverbend', scoreEventId })
    expect(exhausted.status).toBe(201)
    expect(exhausted.body.entry.status).toBe('rejected')
    expect(exhausted.body.entry.rejectionReason).toMatch(/budget exhausted/i)
    const sponsors = await supertest(app).get('/api/sponsors').set(headers())
    expect(sponsors.body.sponsors[0].budgetRemainingUsd).toBe(0)
  })
})

describe('admin security-event visibility', () => {
  it('403 admin_disabled when no token is configured', async () => {
    const bare = createApp({ dbPath: ':memory:', allowDemoReset: true, distDir: null })
    try {
      const res = await supertest(bare.app).get('/api/admin/security-events').set(headers())
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('admin_disabled')
    } finally {
      bare.db.close()
    }
  })

  it('403 admin_forbidden for a wrong token and 200 with the right one', async () => {
    const wrong = await supertest(app)
      .get('/api/admin/security-events')
      .set(headers())
      .set('Authorization', 'Bearer wrong-token-wrong-token')
    expect(wrong.status).toBe(403)
    expect(wrong.body.error.code).toBe('admin_forbidden')

    // Generate a security event: the idempotent replay path logs an 'allow'.
    await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 2, shelterId: 'shl_sunrise', idempotencyKey: 'admin-replay-key' })
    await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 2, shelterId: 'shl_sunrise', idempotencyKey: 'admin-replay-key' })

    const ok = await supertest(app)
      .get('/api/admin/security-events')
      .set(headers())
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
    expect(ok.status).toBe(200)
    expect(ok.body.events.length).toBeGreaterThan(0)
    expect(ok.body.events[0]).toMatchObject({ decision: expect.stringMatching(/allow|throttle|reject/) })
  })
})

describe('owner boost routing and idempotency', () => {
  it('routes the boost to the server-computed top-ranked shelter and replays idempotently', async () => {
    const first = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 2, shelterId: 'shl_sunrise', animalId: 'ani_momo', idempotencyKey: 'boost-key-1' })
    expect(first.status).toBe(201)
    expect(first.body.entry.amountUsd).toBe(2)
    expect(first.body.entry.destination.shelterId).toBe('shl_sunrise')

    const replay = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 2, shelterId: 'shl_sunrise', animalId: 'ani_momo', idempotencyKey: 'boost-key-1' })
    expect(replay.status).toBe(200)
    expect(replay.body.entry.id).toBe(first.body.entry.id)
    expect(replay.body.replayed).toBe(true)
    // No double deduction.
    const sponsors = await supertest(app).get('/api/sponsors').set(headers())
    expect(sponsors.body.sponsors[0].budgetRemainingUsd).toBe(20)

    const invalidAmount = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 3, shelterId: 'shl_sunrise' })
    expect(invalidAmount.status).toBe(400)
    expect(invalidAmount.body.error.code).toBe('invalid_amount')
  })
})
