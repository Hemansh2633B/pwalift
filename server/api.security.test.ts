// @vitest-environment node
// SECURITY AUDIT SUITE — regression tests for every loophole found in the
// 2026-12-29 backend audit (see docs/SECURITY_AUDIT.md, BUG-010…BUG-013).
// Also contains the Node-native equivalent of the planned Go concurrency
// harness (parallel abuse simulation against the real HTTP app).
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import supertest from 'supertest'
import type { Express } from 'express'
import { createApp, isSuspiciousRequestPath } from './app'
import type { PawliftDb } from './db'

const DEVICE = 'sec-device-000001'
const DEVICE_2 = 'sec-device-000002'
const ADMIN_TOKEN = 'security-audit-admin-token-32'

const headers = (device: string = DEVICE) => ({ 'X-Device-Id': device })

const animalBase = { name: 'Strict', species: 'cat', needScore: 50, fundabilityDemo: 50, shelterId: 'shl_sunrise' }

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

afterAll(() => db.close())

afterEach(async () => {
  await supertest(app).post('/api/demo/reset').set(headers())
})

describe('BUG-010 — idempotency keys are device-scoped', () => {
  it('never replays another device’s entry: the same key on a second device creates its own entry', async () => {
    const key = 'cross-device-key-0001'
    const first = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 2, shelterId: 'shl_sunrise', idempotencyKey: key })
    expect(first.status).toBe(201)

    // Attack: resend the victim's key from a different device.
    const attack = await supertest(app)
      .post('/api/actions/boost')
      .set(headers(DEVICE_2))
      .send({ amountUsd: 2, shelterId: 'shl_sunrise', idempotencyKey: key })
    expect(attack.status).toBe(201)
    expect(attack.body.replayed).toBeFalsy()
    expect(attack.body.entry.id).not.toBe(first.body.entry.id)
  })

  it('still replays idempotently for the SAME device (duplicate-action protection intact)', async () => {
    const key = 'same-device-key-0001'
    const first = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 2, shelterId: 'shl_sunrise', idempotencyKey: key })
    const replay = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 2, shelterId: 'shl_sunrise', idempotencyKey: key })
    expect(replay.status).toBe(200)
    expect(replay.body.replayed).toBe(true)
    expect(replay.body.entry.id).toBe(first.body.entry.id)
    const sponsors = await supertest(app).get('/api/sponsors').set(headers())
    expect(sponsors.body.sponsors[0].budgetRemainingUsd).toBe(20) // no double ledger write
  })

  it('a device that pre-claims a key cannot break the victim’s later action (no 500)', async () => {
    const victimKey = 'victim-future-key-0001'
    const claim = await supertest(app)
      .post('/api/actions/boost')
      .set(headers(DEVICE_2))
      .send({ amountUsd: 2, shelterId: 'shl_sunrise', idempotencyKey: victimKey })
    expect(claim.status).toBe(201)
    const victim = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 5, shelterId: 'shl_hilltop', idempotencyKey: victimKey })
    expect(victim.status).toBe(201)
    expect(victim.body.entry.amountUsd).toBe(5)
  })
})

describe('BUG-011 — admin endpoint cannot be brute-forced', () => {
  it('throttles repeated failed token attempts with 429 + Retry-After and audits them', async () => {
    for (let i = 0; i < 20; i++) {
      const res = await supertest(app)
        .get('/api/admin/security-events')
        .set(headers())
        .set('Authorization', `Bearer wrong-token-${i}`)
      expect(res.status).toBe(403)
    }
    const twentyFirst = await supertest(app)
      .get('/api/admin/security-events')
      .set(headers())
      .set('Authorization', 'Bearer wrong-token-overflow')
    expect(twentyFirst.status).toBe(429)
    expect(twentyFirst.headers['retry-after']).toBeDefined()
    expect(twentyFirst.body.error.code).toBe('rate_limited')
    // Failures are auditable.
    const ok = await supertest(app)
      .get('/api/admin/security-events')
      .set(headers())
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
    expect(ok.status).toBe(200)
    expect(ok.body.events.some((e: { kind: string }) => e.kind === 'admin-auth-failed')).toBe(true)
  })

  it('correct tokens never consume the throttle bucket (operator is never locked out)', async () => {
    for (let i = 0; i < 25; i++) {
      const res = await supertest(app)
        .get('/api/admin/security-events')
        .set(headers())
        .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      expect(res.status).toBe(200)
    }
  })
})

describe('BUG-013 — strict numeric typing on write paths', () => {
  it('rejects null / string / boolean coercion attempts on ageMonths', async () => {
    for (const ageMonths of [null, '7', true]) {
      const res = await supertest(app).post('/api/animals').set(headers()).send({ ...animalBase, ageMonths })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('invalid_field')
    }
    const patch = await supertest(app).patch('/api/animals/ani_momo').set(headers()).send({ ageMonths: null })
    expect(patch.status).toBe(400)
  })

  it('rejects stringly scores and string amounts', async () => {
    const score = await supertest(app)
      .post('/api/score-event')
      .set(headers())
      .send({ score: '72', source: 'demo-fixtures' })
    expect(score.status).toBe(400)
    const duration = await supertest(app)
      .post('/api/score-event')
      .set(headers())
      .send({ score: 70, source: 'demo-fixtures', durationMs: '42' })
    expect(duration.status).toBe(400)
    const boost = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: '2', shelterId: 'shl_sunrise' })
    expect(boost.status).toBe(400)
    expect(boost.body.error.code).toBe('invalid_amount')
    const card = await supertest(app)
      .post('/api/share-cards')
      .set(headers())
      .send({ id: 'PWL-STRICT', score: '50', scoreIsDemonstration: true, message: '' })
    expect(card.status).toBe(400)
  })

  it('still accepts proper JSON numbers end-to-end', async () => {
    const create = await supertest(app).post('/api/animals').set(headers()).send({ ...animalBase, ageMonths: 7 })
    expect(create.status).toBe(201)
    const boost = await supertest(app)
      .post('/api/actions/boost')
      .set(headers())
      .send({ amountUsd: 2, shelterId: 'shl_sunrise' })
    expect(boost.status).toBe(201)
  })
})

describe('audit trail on sensitive operations', () => {
  it('records animal writes; the reset audit row survives the wipe (reset clears prior rows by design)', async () => {
    await supertest(app).post('/api/animals').set(headers()).send({ ...animalBase, ageMonths: 7 })
    await supertest(app).patch('/api/animals/ani_momo').set(headers()).send({ needScore: 60 })

    const before = await supertest(app)
      .get('/api/admin/security-events')
      .set(headers())
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
    expect(before.body.events.filter((e: { kind: string }) => e.kind === 'animal-write').length).toBe(2)

    const reset = await supertest(app).post('/api/demo/reset').set(headers())
    expect(reset.status).toBe(200)

    const after = await supertest(app)
      .get('/api/admin/security-events')
      .set(headers())
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
    const kinds = after.body.events.map((e: { kind: string }) => e.kind)
    expect(kinds).not.toContain('animal-write') // reset intentionally wipes prior audit rows
    expect(kinds).toContain('demo-reset') // the reset itself is recorded, and survives
  })
})

describe('static file serving — path traversal is closed', () => {
  let traversalApp: Express
  let traversalDb: PawliftDb
  let dir: string

  beforeAll(() => {
    // dist root is a subdirectory; the secret sits OUTSIDE it (its sibling) —
    // the classic traversal target. A normal asset lives INSIDE dist to prove
    // legitimate static serving is unaffected by the traversal guard.
    dir = mkdtempSync(join(tmpdir(), 'pwalift-static-'))
    const dist = join(dir, 'dist')
    mkdirSync(join(dist, 'assets'), { recursive: true })
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>spa-fallback</title>')
    writeFileSync(join(dist, 'assets', 'app.js'), 'console.log("legit-asset")')
    mkdirSync(join(dir, 'private'), { recursive: true })
    writeFileSync(join(dir, 'private', 'secret.txt'), 'TOPSECRET-NEVER-SERVE')
    const created = createApp({ dbPath: ':memory:', allowDemoReset: true, distDir: dist, adminToken: ADMIN_TOKEN })
    traversalApp = created.app
    traversalDb = created.db
  })
  afterAll(() => {
    traversalDb.close()
    rmSync(dir, { recursive: true, force: true })
  })

  // NOTE: supertest's HTTP client normalizes some raw traversal shapes before
  // sending (e.g. /%2e%2e/x arrives as /x), so the raw-shape coverage lives in
  // the unit test for isSuspiciousRequestPath below; this integration test
  // uses probes that reach the server unnormalized.
  it('REJECTS traversal-shaped probes with a structured 404 + audit row (no SPA leak, no file leak)', async () => {
    for (const path of [
      '/..%2fprivate%2fsecret.txt',
      '/%252e%252e/private/secret.txt', // double-encoded
      '/..%5cprivate%5csecret.txt', // encoded backslash separators
      '/%2e%2e%2fprivate%2fsecret.txt',
    ]) {
      const res = await supertest(traversalApp).get(path)
      expect(res.status, path).toBe(404)
      expect(res.body.error?.code, path).toBe('not_found')
      const body = typeof res.text === 'string' ? res.text : ''
      expect(body, `path ${path} must never leak file contents`).not.toContain('TOPSECRET')
      expect(body, `path ${path} must never leak system files`).not.toContain('root:')
      expect(body, `path ${path} must never serve the SPA either`).not.toContain('spa-fallback')
    }
    // Every probe is auditable by operators.
    const events = await supertest(traversalApp)
      .get('/api/admin/security-events')
      .set(headers())
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
    expect(events.body.events.some((e: { kind: string; decision: string }) => e.kind === 'path-traversal' && e.decision === 'reject')).toBe(true)
  })

  it('legitimate SPA routes, assets and unknown clean paths pass the guard untouched', async () => {
    for (const path of ['/', '/score', '/ledger', '/shelter', '/about', '/share/PWL-ABC234', '/some/deep/link']) {
      const res = await supertest(traversalApp).get(path)
      expect(res.status, path).toBe(200)
      expect(res.text).toContain('spa-fallback')
    }
    const asset = await supertest(traversalApp).get('/assets/app.js')
    expect(asset.status).toBe(200)
    expect(asset.text).toContain('legit-asset')
    // A clean path to a nonexistent file is normal SPA routing (client-side
    // NotFound) — and never leaks the out-of-root secret.
    const unknown = await supertest(traversalApp).get('/private/secret.txt')
    expect(unknown.status).toBe(200)
    expect(unknown.text).toContain('spa-fallback')
  })
})

describe('isSuspiciousRequestPath — raw-shape coverage (unit, OPS-003)', () => {
  const suspicious = [
    '/%2e%2e/private/secret.txt',
    '/%2E%2E/etc/passwd',
    '/..%2fprivate%2fsecret.txt',
    '/%2e%2e%2fetc%2fpasswd',
    '/%252e%252e/etc/passwd',
    '/a/../../etc/passwd',
    '/../../etc/passwd',
    '/..%5cprivate%5csecret.txt',
    '/..\\private\\secret.txt',
    '/x%00',
    '/%00/',
    '//score',
    '/x//y',
    '/x/%zz/y', // malformed encoding
    '/a/../b',
    '/%2e%2e',
  ]
  it.each(suspicious)('flags %s', (path) => {
    expect(isSuspiciousRequestPath(path)).toBe(true)
  })

  const legit = [
    '/',
    '/score',
    '/ledger?shelter=shl_sunrise'.split('?')[0],
    '/shelter',
    '/about',
    '/share/PWL-ABC234',
    '/assets/index-abc123.js',
    '/images/animal-placeholder.svg',
    '/favicon.svg',
    '/a.b/c-d_e/f',
    '/score/',
  ]
  it.each(legit)('passes %s', (path) => {
    expect(isSuspiciousRequestPath(path)).toBe(false)
  })
})

describe('error responses never leak internals', () => {
  it('malformed JSON returns a structured 400 without stack traces', async () => {
    const res = await supertest(app)
      .post('/api/animals')
      .set(headers())
      .set('Content-Type', 'application/json')
      .send('{"name": broken')
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('invalid_json')
    expect(JSON.stringify(res.body)).not.toMatch(/stack|at \w+ \(|node_modules/i)
  })
})

describe('concurrency abuse simulation (Go-harness equivalent, in-process)', () => {
  it('parallel sponsor shares cannot overspend the budget — exactly $20 is drawn, never more', async () => {
    // Ten concurrent $5 shares against a $20 budget. Each has its own verified
    // score event; the budget reservation must remain transactional under
    // interleaving — 4 succeed, 6 are VISIBLY rejected, none error, none
    // overspend.
    const scoreIds: string[] = []
    for (let i = 0; i < 10; i++) {
      const res = await supertest(app)
        .post('/api/score-event')
        .set(headers())
        .send({ score: 60, source: 'demo-fixtures', engine: 'heuristic', durationMs: 10, phash: null })
      scoreIds.push(res.body.id)
    }
    const results = await Promise.all(
      scoreIds.map((scoreEventId) =>
        supertest(app)
          .post('/api/actions/share')
          .set(headers())
          .send({ shelterId: 'shl_hilltop', scoreEventId }),
      ),
    )
    const statuses = results.map((r) => r.status)
    expect(new Set(statuses)).toEqual(new Set([201])) // no 500s under race
    const accepted = results.filter((r) => r.body.entry.status === 'pending')
    const rejected = results.filter((r) => r.body.entry.status === 'rejected')
    expect(accepted.length).toBe(4)
    expect(rejected.length).toBe(6)
    rejected.forEach((r) => expect(r.body.entry.rejectionReason).toMatch(/budget exhausted/i))
    const sponsors = await supertest(app).get('/api/sponsors').set(headers())
    expect(sponsors.body.sponsors[0].budgetRemainingUsd).toBe(0)
  })

  it('parallel submissions of the SAME idempotency key produce exactly one ledger entry', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        supertest(app)
          .post('/api/actions/boost')
          .set(headers())
          .send({ amountUsd: 2, shelterId: 'shl_sunrise', idempotencyKey: 'race-key-0001' }),
      ),
    )
    // Exactly one created (201); the interleaved rest replay (200).
    expect(results.filter((r) => r.status === 201).length).toBe(1)
    expect(results.filter((r) => r.status === 200).length).toBe(7)
    const entryIds = new Set(results.map((r) => r.body.entry.id))
    expect(entryIds.size).toBe(1)
    // Owner boosts never draw the sponsor budget; no double ledger write happened.
    const sponsors = await supertest(app).get('/api/sponsors').set(headers())
    expect(sponsors.body.sponsors[0].budgetRemainingUsd).toBe(20)
    expect(db.getActions(50).length).toBe(1)
  })
})
