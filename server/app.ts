import express, { type Express, type NextFunction, type Request, type Response } from 'express'
import path from 'node:path'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { APP_VERSION } from '../src/config/appConfig'
import { BOOST_AMOUNTS_USD, RATE_LIMITS, SPONSOR_SHARE_USD, loadServerConfig } from './config'
import { PawliftDb, type ActionRow, type AnimalRow, type ShareCardRow, type ShelterRow, type SponsorRow } from './db'
import { RateLimitStore } from './rateLimit'
import { evaluatePhash, isValidPhash } from './perceptual'
import { rankSheltersServer } from './shelterRanking'
import { logger } from './logger'

/**
 * Pawlift API (docs/API.md). Same-origin in production (single service serving
 * the SPA) and proxied via /api in development — no CORS surface by default.
 *
 * Abuse controls (docs/API.md §Abuse controls) — every decision (allow /
 * throttle / reject) is recorded in `security_events` for administrative
 * visibility via the token-gated GET /api/admin/security-events:
 * - device-based sliding-window rate limits (429 + Retry-After)
 * - idempotency keys for duplicate-action protection
 * - perceptual-hash duplicate detection on score events
 * - sponsor shares verify their associated score event and are visibly
 *   rejected when the photo hash looks like duplicate spam
 * - strict input validation, 16 KB body cap, no image uploads
 */

export interface ApiErrorShape {
  error: { code: string; message: string }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message)
  }
}

const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/
const SHARE_CARD_ID_PATTERN = /^PWL-[A-Z2-9]{6}$/
const SPECIES = ['dog', 'cat', 'rabbit'] as const

interface AuthenticatedRequest extends Request {
  deviceId?: string
}

export function toClientEntry(row: ActionRow) {
  return {
    id: row.id,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
    type: row.type,
    status: row.status,
    amountUsd: row.amount_usd,
    destination:
      row.destination_kind === 'shelter' && row.shelter_id
        ? ({ kind: 'shelter', shelterId: row.shelter_id } as const)
        : ({ kind: 'general-care' } as const),
    animalId: row.animal_id,
    shareCardId: row.share_card_id,
    scoreEventId: row.score_event_id,
    sponsorId: row.sponsor_id,
    payerLabel: row.payer_label,
    rejectionReason: row.rejection_reason,
    note: row.note,
  }
}

/** Client-shaped entities (camelCase, integrity flags as booleans). */
export function toClientShelter(row: ShelterRow) {
  return { ...row, intakeNote: row.intake_note, fictional: true }
}

export function toClientAnimal(row: AnimalRow) {
  return {
    id: row.id,
    shelterId: row.shelter_id,
    name: row.name,
    species: row.species as 'dog' | 'cat' | 'rabbit',
    breedLabel: row.breed_label,
    ageMonths: row.age_months,
    ageLabel: row.age_label,
    photo: row.photo,
    photoAlt: row.photo_alt,
    bio: row.bio,
    needScore: row.need_score,
    fundabilityDemo: row.fundability_demo,
    intakeDate: row.intake_date,
    demonstrationOnly: true,
  }
}

export function toClientSponsor(row: SponsorRow) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    disclosure: row.disclosure,
    budgetStartUsd: row.budget_start_usd,
    budgetRemainingUsd: row.budget_remaining_usd,
  }
}

export function toClientShareCard(row: ShareCardRow) {
  return {
    id: row.id,
    createdAt: row.created_at,
    animalId: row.animal_id,
    shelterId: row.shelter_id,
    score: row.score,
    scoreIsDemonstration: row.score_is_demonstration === 1,
    message: row.message,
    sponsorId: row.sponsor_id,
    confirmationCount: row.confirmation_count,
    /** Always false from the server: photographs never leave the owner's device. */
    imageAvailable: false,
  }
}

/** "4 yr 3 mo" style age label from months (matches the client's former rule). */
export function ageLabelFromMonths(months: number): string {
  if (months < 1) return 'under 1 mo'
  const years = Math.floor(months / 12)
  const rest = months % 12
  if (years === 0) return `${months} mo`
  if (rest === 0) return `${years} yr`
  return `${years} yr ${rest} mo`
}

type ShelterRankInput = Parameters<typeof rankSheltersServer>[0]

function rankInput(db: PawliftDb): ShelterRankInput {
  const campaign = db.getCampaign()
  return {
    shelters: db.getShelters(),
    animals: db.getAnimals().map((a) => ({
      id: a.id,
      shelterId: a.shelter_id,
      needScore: a.need_score,
      fundabilityDemo: a.fundability_demo,
      intakeDate: a.intake_date,
    })),
    ledger: db.getActions(500).map((a) => ({
      status: a.status,
      destinationKind: a.destination_kind,
      shelterId: a.shelter_id,
      amountUsd: a.amount_usd,
      createdAt: a.created_at,
    })),
    featuredAnimalId: campaign.featured_animal_id,
    featuredSince: campaign.featured_since,
  }
}

function validateDeviceId(headerValue: string | undefined): string {
  if (!headerValue || !DEVICE_ID_PATTERN.test(headerValue)) {
    throw new ApiError(400, 'invalid_device', 'A valid X-Device-Id header (8–64 letters, digits, - or _) is required.')
  }
  return headerValue
}

function optString(value: unknown, maxLen: number, field: string): string | null {
  if (value === undefined || value === null) return null
  // Empty strings are legitimate (e.g. an optional message cleared by the user);
  // callers decide whether emptiness is meaningful for their field.
  if (typeof value !== 'string' || value.length > maxLen) {
    throw new ApiError(400, 'invalid_field', `Field “${field}” must be a string of at most ${maxLen} characters.`)
  }
  return value
}

function optScore(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null
  // Strict: no string/boolean/null coercion (BUG-013).
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new ApiError(400, 'invalid_field', `Field “${field}” must be a number between 0 and 100.`)
  }
  return value
}

/** Content-Security-Policy for the served SPA (BACKLOG-001, production only). */

/**
 * SECURITY (OPS-003): detects traversal-shaped request paths so they can be
 * answered with an explicit structured 404 + audit row instead of silently
 * falling through to the SPA fallback. This strictly narrows what the
 * fallback serves — every legitimate SPA route and asset is plain,
 * single-slash ASCII, so nothing real can be caught by this guard.
 * Exported for direct unit testing (HTTP clients normalize many raw shapes).
 */
export function isSuspiciousRequestPath(rawPath: string): boolean {
  const lower = rawPath.toLowerCase()
  // Encoded dots / slashes / backslashes / null bytes (any case).
  if (lower.includes('%2e') || lower.includes('%2f') || lower.includes('%5c') || lower.includes('%00')) return true
  // Raw backslash or null — Windows-style separators and terminator tricks.
  if (rawPath.includes('\\') || rawPath.includes('\0')) return true
  // Empty segments (`//`) — never used by any SPA route; closes
  // protocol-relative/normalization confusion at the edge.
  if (rawPath.includes('//')) return true
  // Multi-round decode: catches double-encoded `%252e`-style probes.
  let decoded = rawPath
  for (let round = 0; round < 3; round++) {
    let next: string
    try {
      next = decodeURIComponent(decoded)
    } catch {
      return true // malformed encoding — nothing legitimate sends those
    }
    if (next === decoded) break
    decoded = next
  }
  const decodedLower = decoded.toLowerCase()
  if (decodedLower.includes('%2e') || decodedLower.includes('%2f') || decoded.includes('\\') || decoded.includes('\0')) return true
  if (decoded.split('/').some((segment) => segment === '..')) return true
  return false
}
export const SPA_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'"

export interface CreateAppOptions {
  dbPath: string
  distDir?: string | null
  settleTtlMs?: number
  allowDemoReset?: boolean
  corsOrigin?: string | null
  adminToken?: string | null
  now?: () => number
}

export function createApp(options: CreateAppOptions): { app: Express; db: PawliftDb } {
  const cfg = {
    settleTtlMs: options.settleTtlMs ?? loadServerConfig().settleTtlMs,
    allowDemoReset: options.allowDemoReset ?? loadServerConfig().allowDemoReset,
    corsOrigin: options.corsOrigin ?? null,
    adminToken: options.adminToken ?? null,
    now: options.now ?? (() => Date.now()),
  }
  const db = new PawliftDb(options.dbPath)
  const limiter = new RateLimitStore(db.db, cfg.now)
  const app = express()

  app.disable('x-powered-by')
  app.use(express.json({ limit: '16kb' }))

  // Structured request logging (one JSON line per completed request).
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = process.hrtime.bigint()
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1_000_000
      logger.info('http', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        ms: Math.round(ms * 10) / 10,
        device: (req as AuthenticatedRequest).deviceId,
      })
    })
    next()
  })

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    if (cfg.corsOrigin) {
      res.setHeader('Access-Control-Allow-Origin', cfg.corsOrigin)
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Device-Id, Idempotency-Key')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
    }
    next()
  })
  if (cfg.corsOrigin) app.options('/api/*', (_req, res) => res.status(204).end())

  // Device identification + registration (every /api route except health).
  app.use('/api', (req: Request, _res: Response, next: NextFunction) => {
    if (req.path === '/health') return next()
    try {
      const deviceId = validateDeviceId(req.header('x-device-id'))
      ;(req as AuthenticatedRequest).deviceId = deviceId
      db.upsertDevice(deviceId, new Date(cfg.now()).toISOString())
      next()
    } catch (err) {
      next(err)
    }
  })

  const requireDevice = (req: Request): string => {
    const id = (req as AuthenticatedRequest).deviceId
    if (!id) throw new ApiError(400, 'invalid_device', 'Missing device identification.')
    return id
  }

  /** Rate-limit gate that records throttle decisions as security events. */
  const consume = (req: Request, action: Parameters<RateLimitStore['consume']>[1]): void => {
    const deviceId = requireDevice(req)
    const decision = limiter.consume(deviceId, action)
    if (!decision.allowed) {
      db.logSecurityEvent({
        deviceId,
        kind: `rate-limit:${action}`,
        decision: 'throttle',
        detail: `retry-after ${decision.retryAfterSec}s`,
      })
      throw new ApiError(429, 'rate_limited', `Too many ${action.replace('-', ' ')} actions from this device. Try again in ${decision.retryAfterSec}s.`, {
        'Retry-After': String(decision.retryAfterSec),
      })
    }
  }

  const resolveDestination = (shelterTarget: unknown): { destination: { kind: 'shelter' | 'general-care'; shelterId: string | null }; ranked: { shelterId: string; rank: number; score: number } | null } => {
    if (shelterTarget === undefined || shelterTarget === 'transparent') {
      const rankedAll = rankSheltersServer(rankInput(db), cfg.now())
      const top = rankedAll[0]
      return {
        destination: top ? { kind: 'shelter', shelterId: top.shelterId } : { kind: 'general-care', shelterId: null },
        ranked: top ? { shelterId: top.shelterId, rank: top.rank, score: top.score } : null,
      }
    }
    if (typeof shelterTarget === 'string' && db.shelterExists(shelterTarget)) {
      const rankedAll = rankSheltersServer(rankInput(db), cfg.now())
      const match = rankedAll.find((r) => r.shelterId === shelterTarget)
      return {
        destination: { kind: 'shelter', shelterId: shelterTarget },
        ranked: match ? { shelterId: match.shelterId, rank: match.rank, score: match.score } : null,
      }
    }
    throw new ApiError(404, 'unknown_shelter', `No shelter with id “${String(shelterTarget)}”.`)
  }

  // ------------------------------------------------------------- contract

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, version: APP_VERSION, uptimeSec: Math.round(process.uptime()) })
  })

  app.get('/api/shelters', (_req, res) => {
    res.json({ shelters: db.getShelters().map(toClientShelter) })
  })

  app.get('/api/animals', (req, res) => {
    const shelter = optString(req.query.shelter, 64, 'shelter')
    if (shelter && !db.shelterExists(shelter)) {
      throw new ApiError(404, 'unknown_shelter', `No shelter with id “${shelter}”.`)
    }
    res.json({ animals: db.getAnimals(shelter ?? undefined).map(toClientAnimal) })
  })

  app.get('/api/animals/:id', (req, res) => {
    const id = optString(req.params.id, 64, 'id')
    const animal = id ? db.getAnimal(id) : undefined
    if (!animal) throw new ApiError(404, 'unknown_animal', `No animal with id “${id}”.`)
    res.json({ animal: toClientAnimal(animal) })
  })

  app.post('/api/animals', (req, res) => {
    consume(req, 'animal-write')
    const deviceId = requireDevice(req)
    const body = req.body as Record<string, unknown>
    const name = optString(body.name, 60, 'name')
    if (!name) throw new ApiError(400, 'invalid_field', 'Field “name” is required.')
    const species = body.species
    if (typeof species !== 'string' || !SPECIES.includes(species as (typeof SPECIES)[number])) {
      throw new ApiError(400, 'invalid_field', `Field “species” must be one of ${SPECIES.join(', ')}.`)
    }
    if (typeof body.ageMonths !== 'number' || !Number.isFinite(body.ageMonths) || body.ageMonths < 0 || body.ageMonths > 480) {
      throw new ApiError(400, 'invalid_field', 'Field “ageMonths” must be a number between 0 and 480.')
    }
    const ageMonths = body.ageMonths
    const needScore = optScore(body.needScore, 'needScore')
    const fundabilityDemo = optScore(body.fundabilityDemo, 'fundabilityDemo')
    if (needScore === null || fundabilityDemo === null) {
      throw new ApiError(400, 'invalid_field', 'Fields “needScore” and “fundabilityDemo” are required.')
    }
    const shelterId = optString(body.shelterId, 64, 'shelterId')
    if (!shelterId || !db.shelterExists(shelterId)) {
      throw new ApiError(404, 'unknown_shelter', 'Field “shelterId” must reference a known shelter.')
    }
    const breedLabel = optString(body.breedLabel, 60, 'breedLabel') ?? ''
    const bio = optString(body.bio, 400, 'bio') ?? ''
    const row = db.insertAnimal({
      id: `ani_${randomUUID().slice(0, 12)}`,
      shelter_id: shelterId,
      name,
      species,
      breed_label: breedLabel,
      age_months: Math.round(ageMonths),
      age_label: ageLabelFromMonths(Math.round(ageMonths)),
      photo: `/images/animal-placeholder.svg`,
      photo_alt: `Demonstration animal ${name}`,
      bio,
      need_score: Math.round(needScore),
      fundability_demo: Math.round(fundabilityDemo),
      intake_date: new Date(cfg.now()).toISOString().slice(0, 10),
    })
    logger.info('animal created', { animalId: row.id, device: requireDevice(req) })
    db.logSecurityEvent({ deviceId, kind: 'animal-write', decision: 'allow', detail: `${row.id} created` })
    res.status(201).json({ animal: toClientAnimal(row) })
  })

  app.patch('/api/animals/:id', (req, res) => {
    consume(req, 'animal-write')
    const deviceId = requireDevice(req)
    const id = optString(req.params.id, 64, 'id')
    if (!id || !db.animalExists(id)) throw new ApiError(404, 'unknown_animal', `No animal with id “${id}”.`)
    const body = req.body as Record<string, unknown>
    const fields: Parameters<PawliftDb['updateAnimal']>[1] = {}
    if (body.name !== undefined) {
      const name = optString(body.name, 60, 'name')
      if (!name) throw new ApiError(400, 'invalid_field', 'Field “name” must be a non-empty string.')
      fields.name = name
    }
    if (body.breedLabel !== undefined) fields.breed_label = optString(body.breedLabel, 60, 'breedLabel') ?? undefined
    if (body.bio !== undefined) fields.bio = optString(body.bio, 400, 'bio') ?? undefined
    if (body.ageMonths !== undefined) {
      if (typeof body.ageMonths !== 'number' || !Number.isFinite(body.ageMonths) || body.ageMonths < 0 || body.ageMonths > 480) {
        throw new ApiError(400, 'invalid_field', 'Field “ageMonths” must be a number between 0 and 480.')
      }
      fields.age_months = Math.round(body.ageMonths)
      fields.age_label = ageLabelFromMonths(Math.round(body.ageMonths))
    }
    if (body.needScore !== undefined) fields.need_score = optScore(body.needScore, 'needScore') ?? undefined
    if (body.fundabilityDemo !== undefined) fields.fundability_demo = optScore(body.fundabilityDemo, 'fundabilityDemo') ?? undefined
    if (body.shelterId !== undefined) {
      const shelterId = optString(body.shelterId, 64, 'shelterId')
      if (!shelterId || !db.shelterExists(shelterId)) throw new ApiError(404, 'unknown_shelter', 'Field “shelterId” must reference a known shelter.')
      fields.shelter_id = shelterId
    }
    const updated = db.updateAnimal(id, fields)
    if (!updated) throw new ApiError(404, 'unknown_animal', `No animal with id “${id}”.`)
    // Audit trail: edits to public demonstration records are security events.
    db.logSecurityEvent({ deviceId, kind: 'animal-write', decision: 'allow', detail: `${id} updated` })
    res.json({ animal: toClientAnimal(updated) })
  })

  app.get('/api/sponsors', (_req, res) => {
    res.json({ sponsors: db.getSponsors().map(toClientSponsor) })
  })

  app.get('/api/bootstrap', (_req, res) => {
    db.settleStale(cfg.now(), cfg.settleTtlMs)
    const campaign = db.getCampaign()
    res.json({
      serverVersion: APP_VERSION,
      shelters: db.getShelters().map(toClientShelter),
      animals: db.getAnimals().map(toClientAnimal),
      sponsor: toClientSponsor(db.getSponsor()),
      campaign: { featuredAnimalId: campaign.featured_animal_id, featuredSince: campaign.featured_since },
      ledger: db.getActions(200).map(toClientEntry),
      rateLimits: RATE_LIMITS,
      ranking: rankSheltersServer(rankInput(db), cfg.now()),
      model: db.getModelMetadata(),
    })
  })

  app.get('/api/ledger', (req, res) => {
    db.settleStale(cfg.now(), cfg.settleTtlMs)
    const shelter = optString(req.query.shelter, 64, 'shelter')
    const limitRaw = Number.parseInt(String(req.query.limit ?? '100'), 10)
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 500) : 100
    if (shelter && !db.shelterExists(shelter)) {
      throw new ApiError(404, 'unknown_shelter', `No shelter with id “${shelter}”.`)
    }
    const rows = db.getActions(500).filter((a) => !shelter || (a.destination_kind === 'shelter' && a.shelter_id === shelter))
    res.json({ entries: rows.slice(0, limit).map(toClientEntry) })
  })

  app.post('/api/score-event', (req, res) => {
    const deviceId = requireDevice(req)
    consume(req, 'score-event')
    const body = req.body as Record<string, unknown>
    const score = body.score === null || body.score === undefined ? null : optScore(body.score, 'score')
    const source = optString(body.source, 40, 'source')
    if (!source) throw new ApiError(400, 'invalid_field', 'Field “source” is required.')
    const engine = optString(body.engine, 60, 'engine')
    const durationRaw = body.durationMs
    if (durationRaw !== undefined && durationRaw !== null && (typeof durationRaw !== 'number' || !Number.isFinite(durationRaw))) {
      throw new ApiError(400, 'invalid_field', 'Field “durationMs” must be a number.')
    }
    const durationMs = durationRaw === undefined || durationRaw === null ? null : Math.round(durationRaw)
    if (durationMs !== null && (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 3_600_000)) {
      throw new ApiError(400, 'invalid_field', 'Field “durationMs” must be between 0 and 3,600,000.')
    }
    const phash = body.phash === undefined || body.phash === null ? null : (() => {
      if (!isValidPhash(body.phash)) throw new ApiError(400, 'invalid_field', 'Field “phash” must be 16 hex characters.')
      return body.phash as string
    })()

    let duplicate: ReturnType<typeof evaluatePhash> | null = null
    if (phash) {
      const since = cfg.now() - RATE_LIMITS.windowMs
      duplicate = evaluatePhash(phash, db.recentPhashes(deviceId, since))
    }
    const event = db.insertScoreEvent({
      id: `sce_${randomUUID()}`,
      createdAt: new Date(cfg.now()).toISOString(),
      deviceId,
      score,
      source,
      engine,
      durationMs,
      phash,
    })
    if (duplicate?.duplicateSuspected) {
      db.logSecurityEvent({
        deviceId,
        kind: 'duplicate-phash',
        decision: 'reject',
        detail: `score event ${event.id} flagged (distance ${duplicate.nearestDistance})`,
      })
    }
    res.status(201).json({
      id: event.id,
      accepted: true,
      duplicateSuspected: duplicate?.duplicateSuspected ?? false,
      nearestDistance: duplicate?.nearestDistance ?? null,
    })
  })

  app.post('/api/actions/boost', (req, res) => {
    const deviceId = requireDevice(req)
    const body = req.body as Record<string, unknown>
    const idempotencyKey = optString(body.idempotencyKey, 64, 'idempotencyKey')
    if (idempotencyKey) {
      const existing = db.findActionByIdempotencyKey(deviceId, idempotencyKey)
      if (existing) {
        db.logSecurityEvent({ deviceId, kind: 'duplicate-action', decision: 'allow', detail: `idempotent replay of ${existing.id}` })
        res.json({ entry: toClientEntry(existing), replayed: true })
        return
      }
    }
    consume(req, 'owner-boost')

    // Strict numeric typing: Number() coercion would silently accept null → 0,
    // "2" → 2 or true → 1 (BUG-013) — writes must come as real JSON numbers.
    const amountUsd = body.amountUsd
    if (typeof amountUsd !== 'number' || !Number.isFinite(amountUsd) || !(BOOST_AMOUNTS_USD as readonly number[]).includes(amountUsd)) {
      throw new ApiError(400, 'invalid_amount', `Field “amountUsd” must be one of ${BOOST_AMOUNTS_USD.join(', ')} as a number.`)
    }
    const animalId = optString(body.animalId, 64, 'animalId')
    if (animalId && !db.animalExists(animalId)) throw new ApiError(404, 'unknown_animal', `No animal with id “${animalId}”.`)
    const shareCardId = optString(body.shareCardId, 24, 'shareCardId')
    if (shareCardId && !db.getShareCard(shareCardId)) {
      throw new ApiError(404, 'unknown_share_card', `No share card with id “${shareCardId}”.`)
    }
    const scoreEventId = optString(body.scoreEventId, 64, 'scoreEventId')
    if (scoreEventId) {
      const event = db.getScoreEvent(scoreEventId)
      if (!event) throw new ApiError(404, 'unknown_score_event', 'Field “scoreEventId” does not reference a known score event.')
      if (event.device_id !== deviceId) throw new ApiError(403, 'not_owner', 'Score events belong to the device that created them.')
    }

    const { destination, ranked } = resolveDestination(body.shelterId)

    const entry = db.insertAction({
      id: `act_${randomUUID()}`,
      created_at: new Date(cfg.now()).toISOString(),
      resolved_at: null,
      type: 'owner-boost',
      status: 'pending',
      amount_usd: amountUsd,
      destination_kind: destination.kind,
      shelter_id: destination.shelterId,
      animal_id: animalId,
      share_card_id: shareCardId,
      sponsor_id: null,
      payer_label: 'Photo owner (visitor)',
      rejection_reason: null,
      note: 'Simulated demonstration action — not real money.',
      device_id: deviceId,
      idempotency_key: idempotencyKey,
      score_event_id: scoreEventId,
    })
    if (shareCardId) {
      db.confirmShareCard(shareCardId)
    }
    db.logSecurityEvent({ deviceId, kind: 'owner-boost', decision: 'allow', detail: entry.id })
    res.status(201).json({ entry: toClientEntry(entry), rankedShelter: ranked, replayed: false })
  })

  app.post('/api/actions/share', (req, res) => {
    const deviceId = requireDevice(req)
    const body = req.body as Record<string, unknown>
    const idempotencyKey = optString(body.idempotencyKey, 64, 'idempotencyKey')
    if (idempotencyKey) {
      const existing = db.findActionByIdempotencyKey(deviceId, idempotencyKey)
      if (existing) {
        db.logSecurityEvent({ deviceId, kind: 'duplicate-action', decision: 'allow', detail: `idempotent replay of ${existing.id}` })
        res.json({ entry: toClientEntry(existing), replayed: true })
        return
      }
    }
    consume(req, 'sponsor-share')

    const animalId = optString(body.animalId, 64, 'animalId')
    if (animalId && !db.animalExists(animalId)) throw new ApiError(404, 'unknown_animal', `No animal with id “${animalId}”.`)
    const shareCardId = optString(body.shareCardId, 24, 'shareCardId')
    if (shareCardId && !db.getShareCard(shareCardId)) {
      throw new ApiError(404, 'unknown_share_card', `No share card with id “${shareCardId}”.`)
    }

    // Verify the associated score event (required for the verification pipeline
    // when provided; must exist and belong to this device).
    const scoreEventId = optString(body.scoreEventId, 64, 'scoreEventId')
    let scoreEvent = null
    if (scoreEventId) {
      scoreEvent = db.getScoreEvent(scoreEventId) ?? null
      if (!scoreEvent) throw new ApiError(404, 'unknown_score_event', 'Field “scoreEventId” does not reference a known score event.')
      if (scoreEvent.device_id !== deviceId) throw new ApiError(403, 'not_owner', 'Score events belong to the device that created them.')
    }

    // Duplicate-photo abuse gate: a sponsor share tied to a flagged score event
    // is REJECTED — visibly in the ledger, never silently.
    if (scoreEvent?.phash) {
      const since = cfg.now() - RATE_LIMITS.windowMs
      const verdict = evaluatePhash(scoreEvent.phash, db.recentPhashes(deviceId, since))
      if (verdict.duplicateSuspected) {
        const { destination } = resolveDestination(body.shelterId)
        const sponsor = db.getSponsor()
        const entry = db.insertAction({
          id: `act_${randomUUID()}`,
          created_at: new Date(cfg.now()).toISOString(),
          resolved_at: new Date(cfg.now()).toISOString(),
          type: 'sponsor-share',
          status: 'rejected',
          amount_usd: SPONSOR_SHARE_USD,
          destination_kind: destination.kind,
          shelter_id: destination.shelterId,
          animal_id: animalId,
          share_card_id: shareCardId,
          sponsor_id: sponsor.id,
          payer_label: `${sponsor.name} (demonstration sponsor)`,
          rejection_reason: 'Duplicate photo suspected — sponsor share declined by abuse controls.',
          note: 'Simulated demonstration action — not real money.',
          device_id: deviceId,
          idempotency_key: idempotencyKey,
          score_event_id: scoreEvent.id,
        })
        db.logSecurityEvent({ deviceId, kind: 'duplicate-phash', decision: 'reject', detail: `sponsor share ${entry.id} declined` })
        res.status(201).json({
          entry: toClientEntry(entry),
          sponsor: { ...toClientSponsor(sponsor), budgetRemainingUsd: db.getSponsor().budget_remaining_usd },
          replayed: false,
        })
        return
      }
    }

    const { destination } = resolveDestination(body.shelterId)
    const sponsor = db.getSponsor()
    const entry = db.createSponsorShareTxn({
      id: `act_${randomUUID()}`,
      createdAt: new Date(cfg.now()).toISOString(),
      amountUsd: SPONSOR_SHARE_USD,
      destination,
      animalId,
      shareCardId,
      sponsorId: sponsor.id,
      sponsorName: sponsor.name,
      deviceId,
      idempotencyKey,
      scoreEventId: scoreEventId,
    })
    db.logSecurityEvent({ deviceId, kind: 'sponsor-share', decision: 'allow', detail: `${entry.id} (${entry.status})` })
    res.status(201).json({
      entry: toClientEntry(entry),
      sponsor: { ...toClientSponsor(sponsor), budgetRemainingUsd: db.getSponsor().budget_remaining_usd },
      replayed: false,
    })
  })

  app.post('/api/actions/:id/settle', (req, res) => {
    const deviceId = requireDevice(req)
    const id = optString(req.params.id, 64, 'id')
    const entry = id ? db.getAction(id) : undefined
    if (!entry) throw new ApiError(404, 'unknown_action', 'No such ledger entry.')
    if (entry.device_id !== deviceId) throw new ApiError(403, 'not_owner', 'Entries can only be settled by the device that created them.')
    const settled = db.settleAction(id!, new Date(cfg.now()).toISOString())
    res.json({ entry: settled ? toClientEntry(settled) : toClientEntry(entry) })
  })

  app.get('/api/campaign', (_req, res) => {
    db.settleStale(cfg.now(), cfg.settleTtlMs)
    const campaign = db.getCampaign()
    res.json({
      featuredAnimalId: campaign.featured_animal_id,
      featuredSince: campaign.featured_since,
      sponsor: toClientSponsor(db.getSponsor()),
      ranking: rankSheltersServer(rankInput(db), cfg.now()),
    })
  })

  app.post('/api/campaign/featured', (req, res) => {
    consume(req, 'campaign-featured')
    const animalId = optString((req.body as Record<string, unknown>).animalId, 64, 'animalId')
    if (!animalId || !db.animalExists(animalId)) throw new ApiError(404, 'unknown_animal', 'Field “animalId” must reference a known animal.')
    db.setFeaturedAnimal(animalId, new Date(cfg.now()).toISOString())
    const campaign = db.getCampaign()
    res.json({ featuredAnimalId: campaign.featured_animal_id, featuredSince: campaign.featured_since })
  })

  // ---------------------------------------------------------- share cards

  app.post('/api/share-cards', (req, res) => {
    consume(req, 'share-card')
    const deviceId = requireDevice(req)
    const body = req.body as Record<string, unknown>
    const id = optString(body.id, 24, 'id')
    if (!id || !SHARE_CARD_ID_PATTERN.test(id)) {
      throw new ApiError(400, 'invalid_field', 'Field “id” must be a share-card identifier of the form PWL-XXXXXX.')
    }
    const animalId = optString(body.animalId, 64, 'animalId')
    if (animalId && !db.animalExists(animalId)) throw new ApiError(404, 'unknown_animal', `No animal with id “${animalId}”.`)
    const shelterId = optString(body.shelterId, 64, 'shelterId')
    if (shelterId && !db.shelterExists(shelterId)) throw new ApiError(404, 'unknown_shelter', `No shelter with id “${shelterId}”.`)
    const score = optScore(body.score, 'score')
    const scoreIsDemonstration = body.scoreIsDemonstration !== false
    const message = optString(body.message, 180, 'message') ?? ''

    const { card, outcome } = db.upsertShareCard({
      id,
      createdAt: new Date(cfg.now()).toISOString(),
      deviceId,
      animalId,
      shelterId,
      score,
      scoreIsDemonstration,
      message,
    })
    if (outcome === 'conflict') {
      throw new ApiError(409, 'share_card_conflict', `Share card ${id} already belongs to another device.`)
    }
    // created AND updated (owner refreshing metadata) both succeed idempotently.
    res.status(201).json({ card: toClientShareCard(card) })
  })

  app.get('/api/share-cards/:id', (req, res) => {
    const id = optString(req.params.id, 24, 'id')
    const card = id ? db.getShareCard(id) : undefined
    if (!card) throw new ApiError(404, 'unknown_share_card', `No share card with id “${id}”.`)
    const sponsor = card.sponsor_id ? db.getSponsors().find((s) => s.id === card.sponsor_id) ?? null : null
    res.json({
      card: { ...toClientShareCard(card), sponsorName: sponsor?.name ?? null },
    })
  })

  // ---------------------------------------------------------------- model

  app.get('/api/model', (_req, res) => {
    res.json({ model: db.getModelMetadata() })
  })

  // ---------------------------------------------------------------- admin

  app.get('/api/admin/security-events', (req, res) => {
    const deviceId = requireDevice(req)
    if (!cfg.adminToken) {
      throw new ApiError(403, 'admin_disabled', 'Administrative visibility is disabled on this deployment (no ADMIN_TOKEN configured).')
    }
    const header = req.header('authorization') ?? ''
    const presented = Buffer.from(header.replace(/^Bearer\s+/i, ''))
    const expected = Buffer.from(cfg.adminToken)
    if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) {
      // SECURITY (BUG-011): failed attempts are audited and throttled so the
      // token cannot be brute-forced. Correct tokens never consume the bucket.
      db.logSecurityEvent({ deviceId, kind: 'admin-auth-failed', decision: 'reject', detail: 'invalid bearer token' })
      consume(req, 'admin-auth')
      throw new ApiError(403, 'admin_forbidden', 'Invalid admin token.')
    }
    const limitRaw = Number.parseInt(String(req.query.limit ?? '100'), 10)
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 500) : 100
    res.json({ events: db.getSecurityEvents(limit) })
  })

  app.post('/api/demo/reset', (req, res) => {
    if (!cfg.allowDemoReset) {
      throw new ApiError(403, 'reset_disabled', 'Demonstration reset is disabled on this deployment.')
    }
    const deviceId = requireDevice(req)
    consume(req, 'demo-reset')
    db.resetDemoData()
    // Logged after the wipe so the audit row itself survives it: the reset
    // clears EVERY visitor's simulated data (documented blast radius).
    db.logSecurityEvent({ deviceId, kind: 'demo-reset', decision: 'allow', detail: 'all simulated data cleared' })
    res.json({ ok: true })
  })

  // ------------------------------------------------------- static SPA + errors

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) return next()
    if (isSuspiciousRequestPath(req.path)) {
      let actor = 'anonymous'
      try {
        actor = validateDeviceId(req.header('x-device-id'))
      } catch {
        // Unidentified scanner — keep the anonymous marker.
      }
      db.logSecurityEvent({
        deviceId: actor,
        kind: 'path-traversal',
        decision: 'reject',
        detail: req.path.slice(0, 120),
      })
      // Generic shape + code: no fingerprinting of the detection logic.
      res.status(404).json({ error: { code: 'not_found', message: 'Not found.' } })
      return
    }
    next()
  })

  if (options.distDir) {
    const dist = path.resolve(options.distDir)
    app.use(express.static(dist, { index: false, setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) res.setHeader('Content-Security-Policy', SPA_CSP)
    } }))
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next()
      res.setHeader('Content-Security-Policy', SPA_CSP)
      res.sendFile(path.join(dist, 'index.html'))
    })
  }

  app.use((req: Request, res: Response) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: { code: 'not_found', message: 'Unknown API route.' } } satisfies ApiErrorShape)
      return
    }
    res.status(404).json({ error: { code: 'not_found', message: 'Not found.' } })
  })

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      for (const [k, v] of Object.entries(err.headers)) res.setHeader(k, v)
      res.status(err.status).json({ error: { code: err.code, message: err.message } } satisfies ApiErrorShape)
      return
    }
    if (err instanceof SyntaxError && 'body' in (err as object)) {
      res.status(400).json({ error: { code: 'invalid_json', message: 'Request body is not valid JSON.' } } satisfies ApiErrorShape)
      return
    }
    logger.error('unhandled error', { err: String(err) })
    res.status(500).json({ error: { code: 'internal', message: 'Unexpected server error. Nothing was recorded.' } } satisfies ApiErrorShape)
  })

  return { app, db }
}

/**
 * Syncs the trained-model manifest (if the deployment ships one) into the
 * model_metadata table so GET /model and /bootstrap can report it.
 */
export function syncModelMetadataFromManifest(db: PawliftDb, cwd: string = process.cwd()): boolean {
  const manifestPath = path.join(cwd, 'public', 'models', 'manifest.json')
  if (!existsSync(manifestPath)) return false
  try {
    const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
    const input = raw.input as { width?: number; height?: number } | undefined
    db.setModelMetadata({
      connected: true,
      name: typeof raw.version === 'string' ? 'Pawlift photo-fundability model (Pawpularity-based)' : null,
      version: typeof raw.version === 'string' ? raw.version : null,
      sha256: typeof raw.sha256 === 'string' ? raw.sha256 : null,
      inputSummary: input ? `${input.width}×${input.height}` : null,
    })
    logger.info('model manifest synced', { version: String(raw.version ?? '') })
    return true
  } catch (err) {
    logger.warn('model manifest unreadable', { err: String(err) })
    return false
  }
}
