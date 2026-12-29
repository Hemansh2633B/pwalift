import { APP_VERSION } from '@/config/appConfig'
import { getDeviceId } from '@/lib/deviceId'
import type { LedgerEntry } from '@/types/domain'

/**
 * Typed fetch wrapper for the Pawlift API (docs/API.md).
 *
 * Base URL defaults to the SAME ORIGIN (`/api`) — in development vite proxies
 * /api to the backend, in production the API serves the SPA itself. No
 * credentials, tokens or secrets are ever attached; device identification is
 * a pseudonymous UUID header used solely for abuse controls.
 */

export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api'
export const BACKEND_DISABLED = (import.meta.env.VITE_DISABLE_BACKEND as string | undefined) === '1'

export type ApiErrorCode =
  | 'invalid_device'
  | 'invalid_field'
  | 'invalid_amount'
  | 'invalid_json'
  | 'unknown_shelter'
  | 'unknown_animal'
  | 'unknown_action'
  | 'unknown_score_event'
  | 'unknown_share_card'
  | 'share_card_conflict'
  | 'unknown_route'
  | 'not_owner'
  | 'rate_limited'
  | 'reset_disabled'
  | 'admin_disabled'
  | 'admin_forbidden'
  | 'not_found'
  | 'internal'
  | 'network'
  | 'timeout'

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly status: number,
    readonly retryAfterSec: number | null = null,
  ) {
    super(message)
  }
}

export interface ApiLedgerEntryResponse {
  entry: LedgerEntry
  rankedShelter?: { shelterId: string; rank: number; score: number } | null
  sponsor?: { id: string; name: string; budgetRemainingUsd: number; budgetStartUsd: number; disclosure: string }
  replayed?: boolean
}

export interface ApiBootstrapResponse {
  serverVersion: string
  shelters: import('@/types/domain').Shelter[]
  animals: import('@/types/domain').Animal[]
  sponsor: import('@/types/domain').Sponsor
  campaign: { featuredAnimalId: string | null; featuredSince: string | null }
  ledger: LedgerEntry[]
  rateLimits: Record<string, number>
  ranking: Array<{ shelterId: string; rank: number; score: number }>
}

export interface ApiShareCardRecord {
  id: string
  createdAt: string
  animalId: string | null
  shelterId: string | null
  score: number | null
  scoreIsDemonstration: boolean
  message: string
  sponsorId: string | null
  confirmationCount: number
  imageAvailable: boolean
}

const TIMEOUT_MS = 6000

async function request<T>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Id': getDeviceId(),
        'X-Pawlift-Version': APP_VERSION,
        ...(init.headers ?? {}),
      },
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('timeout', 'The backend did not respond in time.', 0)
    }
    throw new ApiError('network', 'The backend is unreachable.', 0)
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    let code: ApiErrorCode = 'internal'
    let message = `Request failed (HTTP ${res.status}).`
    let retryAfter: number | null = null
    try {
      const body = (await res.json()) as { error?: { code?: string; message?: string } }
      if (body.error?.code) code = body.error.code as ApiErrorCode
      if (body.error?.message) message = body.error.message
    } catch {
      // non-JSON error body — keep defaults
    }
    if (res.status === 429) {
      const ra = Number.parseInt(res.headers.get('Retry-After') ?? '', 10)
      retryAfter = Number.isFinite(ra) ? ra : null
      code = 'rate_limited'
    }
    if (res.status === 404 && code === 'internal') code = 'unknown_route'
    throw new ApiError(code, message, res.status, retryAfter)
  }
  return (await res.json()) as T
}

export const apiClient = {
  health(timeoutMs = 2500): Promise<{ ok: boolean; version: string }> {
    return request('/health', { method: 'GET', timeoutMs })
  },
  bootstrap(): Promise<ApiBootstrapResponse> {
    return request('/bootstrap', { method: 'GET' })
  },
  ledger(shelterId?: string): Promise<{ entries: LedgerEntry[] }> {
    const query = shelterId ? `?shelter=${encodeURIComponent(shelterId)}` : ''
    return request(`/ledger${query}`, { method: 'GET' })
  },
  boost(input: { amountUsd: number; shelterId: string | 'transparent'; animalId?: string | null; shareCardId?: string | null; scoreEventId?: string | null; idempotencyKey: string }): Promise<ApiLedgerEntryResponse> {
    return request('/actions/boost', { method: 'POST', body: JSON.stringify(input) })
  },
  sponsorShare(input: { shelterId: string | 'transparent'; animalId?: string | null; shareCardId?: string | null; scoreEventId?: string | null; idempotencyKey: string }): Promise<ApiLedgerEntryResponse> {
    return request('/actions/share', { method: 'POST', body: JSON.stringify(input) })
  },
  settle(entryId: string): Promise<ApiLedgerEntryResponse> {
    return request(`/actions/${encodeURIComponent(entryId)}/settle`, { method: 'POST', body: JSON.stringify({}) })
  },
  campaign(): Promise<{ featuredAnimalId: string | null; featuredSince: string | null; sponsor: ApiBootstrapResponse['sponsor'] }> {
    return request('/campaign', { method: 'GET' })
  },
  setFeatured(animalId: string): Promise<{ featuredAnimalId: string | null; featuredSince: string | null }> {
    return request('/campaign/featured', { method: 'POST', body: JSON.stringify({ animalId }) })
  },
  scoreEvent(input: { score: number | null; source: string; engine?: string | null; durationMs?: number | null; phash?: string | null }): Promise<{ id: string; accepted: boolean; duplicateSuspected: boolean }> {
    // Telemetry for abuse controls (docs/API.md): score metadata + optional
    // on-device perceptual hash only. Failures never disturb the UX.
    return request('/score-event', { method: 'POST', body: JSON.stringify(input) })
  },
  reset(): Promise<{ ok: boolean }> {
    return request('/demo/reset', { method: 'POST', body: JSON.stringify({}) })
  },
  async createAnimal(input: {
    name: string
    species: 'dog' | 'cat' | 'rabbit'
    ageMonths: number
    needScore: number
    fundabilityDemo: number
    shelterId: string
    breedLabel?: string
    bio?: string
  }): Promise<{ animal: import('@/types/domain').Animal }> {
    return request('/animals', { method: 'POST', body: JSON.stringify(input) })
  },
  async updateAnimal(id: string, patch: Partial<{ name: string; species: 'dog' | 'cat' | 'rabbit'; ageMonths: number; needScore: number; fundabilityDemo: number; shelterId: string; breedLabel: string; bio: string }>): Promise<{ animal: import('@/types/domain').Animal }> {
    return request(`/animals/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) })
  },
  async registerShareCard(input: {
    id: string
    animalId: string | null
    shelterId: string | null
    score: number | null
    scoreIsDemonstration: boolean
    message: string
  }): Promise<{ card: ApiShareCardRecord }> {
    return request('/share-cards', { method: 'POST', body: JSON.stringify(input) })
  },
  async shareCardRecord(id: string): Promise<{ card: ApiShareCardRecord & { sponsorName: string | null } }> {
    return request(`/share-cards/${encodeURIComponent(id)}`, { method: 'GET' })
  },
}
