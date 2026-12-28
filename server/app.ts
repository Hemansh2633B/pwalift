import express, { type Express, type NextFunction, type Request, type Response } from 'express'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { APP_VERSION } from '../src/config/appConfig'
import { BOOST_AMOUNTS_USD, RATE_LIMITS, SPONSOR_SHARE_USD, loadServerConfig } from './config'
import { PawliftDb, type ActionRow, type AnimalRow, type ShelterRow, type SponsorRow } from './db'
import { RateLimitStore } from './rateLimit'
import { evaluatePhash, isValidPhash } from './perceptual'
import { rankSheltersServer, topRankedShelterId } from './shelterRanking'

/**
 * Pawlift API (docs/API.md). Same-origin in production (single service serving
 * the SPA) and proxied via /api in development — no CORS surface by default.
 *
 * Abuse controls (docs/API.md §Abuse controls):
 * - device-based sliding-window rate limits (429 + Retry-After)
 * - idempotency keys for duplicate-action protection
 * - perceptual-hash duplicate detection on score events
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
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLen) {
    throw new ApiError(400, 'invalid_field', `Field “${field}” must be a string of at most ${maxLen} characters.`)
  }
  return value
}

/** Content-Security-Policy for the served SPA (BACKLOG-001, production only). */
export const SPA_CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'"

export function createApp(options: { dbPath: string; distDir?: string | null; settleTtlMs?: number; allowDemoReset?: boolean; corsOrigin?: string | null; now?: () => number }): { app: Express; db: PawliftDb } {
  const cfg = {
    settleTtlMs: options.settleTtlMs ?? loadServerConfig().settleTtlMs,
    allowDemoReset: options.allowDemoReset ?? loadServerConfig().allowDemoReset,
    corsOrigin: options.corsOrigin ?? null,
    now: options.now ?? (() => Date.now()),
  }
  const db = new PawliftDb(options.dbPath)
  const limiter = new RateLimitStore(db.db, cfg.now)
  const app = express()

  app.disable('x-powered-by')
  app.use(express.json({ limit: '16kb' }))
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    if (cfg.corsOrigin) {
      res.setHeader('Access-Control-Allow-Origin', cfg.corsOrigin)
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Device-Id, Idempotency-Key')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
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

  const consume = (req: Request, action: Parameters<RateLimitStore['consume']>[1]): void => {
    const decision = limiter.consume(requireDevice(req), action)
    if (!decision.allowed) {
      throw new ApiError(429, 'rate_limited', `Too many ${action.replace('-', ' ')} actions from this device. Try again in ${decision.retryAfterSec}s.`, {
        'Retry-After': String(decision.retryAfterSec),
      })
    }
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
    const score = body.score === null || body.score === undefined ? null : Number(body.score)
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) {
      throw new ApiError(400, 'invalid_field', 'Field “score” must be a number between 0 and 100, or null.')
    }
    const source = optString(body.source, 40, 'source')
    if (!source) throw new ApiError(400, 'invalid_field', 'Field “source” is required.')
    const engine = optString(body.engine, 60, 'engine')
    const durationRaw = body.durationMs === undefined ? null : Number(body.durationMs)
    const durationMs = durationRaw === null ? null : Math.round(durationRaw)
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
    db.insertScoreEvent({
      id: `sce_${randomUUID()}`,
      createdAt: new Date(cfg.now()).toISOString(),
      deviceId,
      score,
      source,
      engine,
      durationMs,
      phash,
    })
    res.status(201).json({ accepted: true, duplicateSuspected: duplicate?.duplicateSuspected ?? false, nearestDistance: duplicate?.nearestDistance ?? null })
  })

  app.post('/api/actions/boost', (req, res) => {
    const deviceId = requireDevice(req)
    const body = req.body as Record<string, unknown>
    const idempotencyKey = optString(body.idempotencyKey, 64, 'idempotencyKey')
    if (idempotencyKey) {
      const existing = db.findActionByIdempotencyKey(idempotencyKey)
      if (existing) {
        res.json({ entry: toClientEntry(existing), replayed: true })
        return
      }
    }
    consume(req, 'owner-boost')

    const amountUsd = Number(body.amountUsd)
    if (!BOOST_AMOUNTS_USD.includes(amountUsd as (typeof BOOST_AMOUNTS_USD)[number])) {
      throw new ApiError(400, 'invalid_amount', `Field “amountUsd” must be one of ${BOOST_AMOUNTS_USD.join(', ')}.`)
    }
    const animalId = optString(body.animalId, 64, 'animalId')
    if (animalId && !db.animalExists(animalId)) throw new ApiError(404, 'unknown_animal', `No animal with id “${animalId}”.`)
    const shareCardId = optString(body.shareCardId, 24, 'shareCardId')

    const shelterTarget = body.shelterId === undefined ? 'transparent' : body.shelterId
    let destination: { kind: 'shelter' | 'general-care'; shelterId: string | null }
    let ranked: { shelterId: string; rank: number; score: number } | null = null
    if (shelterTarget === 'transparent') {
      const rankedAll = rankSheltersServer(rankInput(db), cfg.now())
      const top = rankedAll[0]
      destination = top ? { kind: 'shelter', shelterId: top.shelterId } : { kind: 'general-care', shelterId: null }
      if (top) ranked = { shelterId: top.shelterId, rank: top.rank, score: top.score }
    } else if (typeof shelterTarget === 'string' && db.shelterExists(shelterTarget)) {
      destination = { kind: 'shelter', shelterId: shelterTarget }
      const rankedAll = rankSheltersServer(rankInput(db), cfg.now())
      const match = rankedAll.find((r) => r.shelterId === shelterTarget)
      if (match) ranked = { shelterId: match.shelterId, rank: match.rank, score: match.score }
    } else {
      throw new ApiError(404, 'unknown_shelter', `No shelter with id “${String(shelterTarget)}”.`)
    }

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
    })
    res.status(201).json({ entry: toClientEntry(entry), rankedShelter: ranked, replayed: false })
  })

  app.post('/api/actions/share', (req, res) => {
    const deviceId = requireDevice(req)
    const body = req.body as Record<string, unknown>
    const idempotencyKey = optString(body.idempotencyKey, 64, 'idempotencyKey')
    if (idempotencyKey) {
      const existing = db.findActionByIdempotencyKey(idempotencyKey)
      if (existing) {
        res.json({ entry: toClientEntry(existing), replayed: true })
        return
      }
    }
    consume(req, 'sponsor-share')

    const animalId = optString(body.animalId, 64, 'animalId')
    if (animalId && !db.animalExists(animalId)) throw new ApiError(404, 'unknown_animal', `No animal with id “${animalId}”.`)
    const shareCardId = optString(body.shareCardId, 24, 'shareCardId')

    const shelterTarget = body.shelterId === undefined ? 'transparent' : body.shelterId
    let destination: { kind: 'shelter' | 'general-care'; shelterId: string | null }
    if (shelterTarget === 'transparent') {
      const top = topRankedShelterId(rankInput(db), cfg.now())
      destination = top ? { kind: 'shelter', shelterId: top } : { kind: 'general-care', shelterId: null }
    } else if (typeof shelterTarget === 'string' && db.shelterExists(shelterTarget)) {
      destination = { kind: 'shelter', shelterId: shelterTarget }
    } else {
      throw new ApiError(404, 'unknown_shelter', `No shelter with id “${String(shelterTarget)}”.`)
    }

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
    })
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

  app.post('/api/demo/reset', (req, res) => {
    if (!cfg.allowDemoReset) {
      throw new ApiError(403, 'reset_disabled', 'Demonstration reset is disabled on this deployment.')
    }
    consume(req, 'demo-reset')
    db.resetDemoData()
    res.json({ ok: true })
  })

  // ------------------------------------------------------- static SPA + errors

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
    console.error('[pawlift-api] unhandled error:', err)
    res.status(500).json({ error: { code: 'internal', message: 'Unexpected server error. Nothing was recorded.' } } satisfies ApiErrorShape)
  })

  return { app, db }
}
