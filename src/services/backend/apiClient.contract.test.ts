import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/services/backend/apiClient'
import { RemoteDemoDataService, setLastScoreEventId } from '@/services/remoteDemoDataService'
import { clearDemoState } from '@/services/storage'

/**
 * Client↔server contract tests: request bodies carry exactly what the Phase 2
 * endpoints expect (device header handled by the browser; here stubbed fetch).
 */
function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('apiClient contract', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    clearDemoState()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  it('POSTs score events and returns the server-assigned id', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(201, { id: 'sce_123', accepted: true, duplicateSuspected: false }))
    const res = await apiClient.scoreEvent({ score: 72, source: 'demo-fixtures', engine: 'heuristic', durationMs: 42, phash: 'a1b2c3d4e5f60718' })
    expect(res.id).toBe('sce_123')
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('/api/score-event')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toMatchObject({ score: 72, phash: 'a1b2c3d4e5f60718' })
  })

  it('sends the scoreEventId with owner boosts and sponsor shares', async () => {
    // A Response body can only be read once — build a fresh one per call.
    fetchMock.mockImplementation(async () => jsonResponse(201, { entry: { id: 'act_1' }, replayed: false }))
    await apiClient.boost({ amountUsd: 2, shelterId: 'shl_sunrise', scoreEventId: 'sce_abc', idempotencyKey: 'k1' })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).scoreEventId).toBe('sce_abc')
    await apiClient.sponsorShare({ shelterId: 'shl_hilltop', scoreEventId: 'sce_def', idempotencyKey: 'k2' })
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).scoreEventId).toBe('sce_def')
  })

  it('maps server error envelopes to ApiError with the structured code', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(403, { error: { code: 'not_owner', message: 'Score events belong to the device that created them.' } }))
    await expect(apiClient.sponsorShare({ shelterId: 'shl_hilltop', scoreEventId: 'sce_x', idempotencyKey: 'k3' })).rejects.toMatchObject({
      code: 'not_owner',
      status: 403,
    })
  })

  it('createAnimal/updateAnimal hit the animal endpoints with camelCase payloads', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(201, { animal: { id: 'ani_new', name: 'Maple' } }))
      .mockResolvedValueOnce(jsonResponse(200, { animal: { id: 'ani_new', needScore: 70 } }))
    await apiClient.createAnimal({ name: 'Maple', species: 'cat', ageMonths: 7, needScore: 64, fundabilityDemo: 58, shelterId: 'shl_riverbend' })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/animals')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ name: 'Maple', ageMonths: 7, shelterId: 'shl_riverbend' })
    await apiClient.updateAnimal('ani_new', { needScore: 70 })
    expect(fetchMock.mock.calls[1][0]).toBe('/api/animals/ani_new')
    expect(fetchMock.mock.calls[1][1].method).toBe('PATCH')
  })

  it('registers share-card METADATA only (never a photo) when a card is created', async () => {
    const bootstrap = {
      serverVersion: '0.2.0-phase2',
      shelters: [],
      animals: [],
      sponsor: { id: 'spn_warm_paws', name: 'The Warm Paws Collective', kind: 'demonstration-sponsor', disclosure: 'd', budgetStartUsd: 20, budgetRemainingUsd: 20 },
      campaign: { featuredAnimalId: null, featuredSince: null },
      ledger: [],
      rateLimits: {},
      ranking: [],
      model: { connected: false, name: null, version: null, sha256: null, inputSummary: null, updatedAt: '1970-01-01T00:00:00.000Z' },
    }
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, bootstrap)) // init()
      .mockResolvedValueOnce(jsonResponse(201, { card: { id: 'PWL-XYZ234', createdAt: '2026-12-28T12:00:00.000Z', animalId: null, shelterId: 'shl_hilltop', score: 50, scoreIsDemonstration: true, message: '', sponsorId: null, confirmationCount: 0, imageAvailable: false } }))
    const service = new RemoteDemoDataService()
    service.init()
    const card = service.createShareCard({
      score: 50,
      scoreIsDemonstration: true,
      shelterId: 'shl_hilltop',
      imageDataUrl: 'data:image/png;base64,SECRET',
      imageAlt: 'Demonstration card',
      animalName: null,
      species: 'dog',
      message: '',
    })
    expect(card.imageDataUrl).toBe('data:image/png;base64,SECRET') // stays local
    await vi.waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2)
    })
    const [url, init] = fetchMock.mock.calls[1]
    expect(String(url)).toBe('/api/share-cards')
    const body = JSON.parse(init.body)
    expect(body).toMatchObject({ id: card.id, shelterId: 'shl_hilltop', score: 50 })
    expect(JSON.stringify(body)).not.toContain('SECRET') // photo never leaves the device
  })

  it('passes the persisted score-event id from local storage into sponsor shares', async () => {
    const bootstrap = {
      serverVersion: '0.2.0-phase2',
      shelters: [{ id: 'shl_hilltop', name: 'Hilltop', fictional: true, intakeNote: '', bio: '', city: '', intakePolicy: '' }],
      animals: [],
      sponsor: { id: 'spn_warm_paws', name: 'The Warm Paws Collective', kind: 'demonstration-sponsor', disclosure: 'd', budgetStartUsd: 20, budgetRemainingUsd: 20 },
      campaign: { featuredAnimalId: null, featuredSince: null },
      ledger: [],
      rateLimits: {},
      ranking: [{ shelterId: 'shl_hilltop', rank: 1, score: 50 }],
      model: { connected: false, name: null, version: null, sha256: null, inputSummary: null, updatedAt: '1970-01-01T00:00:00.000Z' },
    }
    fetchMock
      .mockImplementationOnce(async () => jsonResponse(200, bootstrap))
      .mockImplementation(async () =>
        jsonResponse(201, {
          entry: { id: 'act_9', destination: { kind: 'shelter', shelterId: 'shl_hilltop' } },
          sponsor: bootstrap.sponsor,
          replayed: false,
        }),
      )
    const service = new RemoteDemoDataService()
    await service.init()
    setLastScoreEventId('sce_from_score_page')
    await service.createSponsorShare({ shelterId: 'shl_hilltop' })
    const body = JSON.parse(fetchMock.mock.calls[1][1].body)
    expect(body.scoreEventId).toBe('sce_from_score_page')
  })

  it('shareCardRecord surfaces server metadata with sponsor attribution', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        card: { id: 'PWL-XYZ234', createdAt: '2026-12-28T12:00:00.000Z', animalId: null, shelterId: 'shl_hilltop', score: 50, scoreIsDemonstration: true, message: 'hi', sponsorId: 'spn_warm_paws', confirmationCount: 2, imageAvailable: false, sponsorName: 'The Warm Paws Collective' },
      }),
    )
    const res = await apiClient.shareCardRecord('PWL-XYZ234')
    expect(res.card.sponsorName).toBe('The Warm Paws Collective')
    expect(res.card.imageAvailable).toBe(false)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/share-cards/PWL-XYZ234')
  })
})
