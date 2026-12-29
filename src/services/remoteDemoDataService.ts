import { rankAnimals, rankShelters } from '@/services/ranking'
import { computeStats, filterLedgerEntries } from '@/services/stats'
import { apiClient, ApiError } from '@/services/backend/apiClient'
import { ShareCardOverlay } from '@/services/cardOverlay'
import type {
  DemoState,
  DemoStats,
  LedgerEntry,
  RankedAnimal,
  RankedShelter,
  ShareCard,
  ShareCardRecord,
} from '@/types/domain'
import type {
  AnimalPatchInput,
  AnimalWriteInput,
  AnimalWriteResult,
  DemoDataService,
  InitReport,
  LedgerFilter,
  OwnerBoostInput,
  OwnerBoostResult,
  ShareCardInput,
  SponsorShareInput,
  SponsorShareResult,
} from '@/services/dataService'

const LAST_SCORE_EVENT_KEY = 'pwalift.lastScoreEventId'

/** Score event of the most recent on-device analysis, if any (abuse pipeline). */
function lastScoreEventId(): string | null {
  try {
    return globalThis.localStorage.getItem(LAST_SCORE_EVENT_KEY)
  } catch {
    return null
  }
}

export function setLastScoreEventId(id: string): void {
  try {
    globalThis.localStorage.setItem(LAST_SCORE_EVENT_KEY, id)
  } catch {
    // best-effort
  }
}

function newIdempotencyKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * DemoDataService implementation backed by the Pawlift API (docs/API.md).
 *
 * - Business invariants (pending → simulated, budget reservation, transparent
 *   routing, rate limits, duplicate protection) are enforced SERVER-SIDE.
 * - Share cards remain device-local (privacy, RISK-002) via ShareCardOverlay.
 * - Ranking still runs client-side over server data with the published weights,
 *   so the transparent explanation stays live in the UI.
 * - Ranking parity between client and server is enforced by a test
 *   (src/services/rankingParity.test.ts).
 *
 * Any ApiError that is not an explicit action rejection (e.g. network failure
 * mid-mutation) is thrown to the provider, which can fall back to the local
 * service — the demo never dead-ends.
 */
export class RemoteDemoDataService implements DemoDataService {
  private state: DemoState | null = null
  private listeners = new Set<() => void>()
  private readonly overlay = new ShareCardOverlay()
  private serverVersion: string | null = null

  constructor(private readonly onErrorReported?: (message: string) => void) {}

  async init(): Promise<InitReport> {
    const boot = await apiClient.bootstrap()
    this.serverVersion = boot.serverVersion
    this.state = {
      version: 1,
      seededAt: new Date().toISOString(),
      shelters: boot.shelters,
      animals: boot.animals,
      sponsor: boot.sponsor,
      ledger: boot.ledger,
      cards: [],
      featuredAnimalId: boot.campaign.featuredAnimalId,
      featuredSince: boot.campaign.featuredSince,
    }
    // Cards are device-local; refresh from the overlay.
    this.state.cards = this.overlay.list()
    return { seeded: false, warning: null }
  }

  getServerVersion(): string | null {
    return this.serverVersion
  }

  private requireState(): DemoState {
    if (!this.state) throw new Error('RemoteDemoDataService used before init().')
    return this.state
  }

  private applyEntry(entry: LedgerEntry): void {
    const state = this.requireState()
    const rest = state.ledger.filter((e) => e.id !== entry.id)
    this.state = { ...state, ledger: [entry, ...rest] }
    this.notify()
  }

  private notify(): void {
    for (const listener of this.listeners) listener()
  }

  getState(): DemoState {
    const state = this.requireState()
    return { ...state, cards: this.overlay.list() }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getInitWarning(): string | null {
    return null
  }

  async reset(): Promise<void> {
    await apiClient.reset()
    this.overlay.clear()
    await this.init()
    this.notify()
  }

  async setFeaturedAnimal(animalId: string): Promise<void> {
    const result = await apiClient.setFeatured(animalId)
    const state = this.requireState()
    this.state = { ...state, featuredAnimalId: result.featuredAnimalId, featuredSince: result.featuredSince }
    this.notify()
  }

  getShelterRanking(): RankedShelter[] {
    return rankShelters(this.getState())
  }

  getAnimalRanking(): RankedAnimal[] {
    return rankAnimals(this.getState())
  }

  async createOwnerBoost(input: OwnerBoostInput): Promise<OwnerBoostResult> {
    const state = this.requireState()
    try {
      const res = await apiClient.boost({
        amountUsd: input.amountUsd,
        shelterId: input.shelterId,
        animalId: input.animalId ?? undefined,
        shareCardId: input.shareCardId ?? undefined,
        scoreEventId: lastScoreEventId() ?? undefined,
        idempotencyKey: newIdempotencyKey(),
      })
      this.applyEntry(res.entry)
      const ranked = this.getShelterRanking().find(
        (r) => res.entry.destination.kind === 'shelter' && r.shelter.id === res.entry.destination.shelterId,
      )
      return { kind: 'created', entry: res.entry, rankedShelter: ranked ?? null }
    } catch (err) {
      return this.mapActionError(err, state)
    }
  }

  async createSponsorShare(input: SponsorShareInput): Promise<SponsorShareResult> {
    const state = this.requireState()
    try {
      const res = await apiClient.sponsorShare({
        shelterId: input.shelterId,
        animalId: input.animalId ?? undefined,
        shareCardId: input.shareCardId ?? undefined,
        scoreEventId: lastScoreEventId() ?? undefined,
        idempotencyKey: newIdempotencyKey(),
      })
      this.applyEntry(res.entry)
      if (res.sponsor) {
        this.state = { ...this.requireState(), sponsor: { ...res.sponsor, kind: 'demonstration-sponsor' as const } }
      }
      if (res.entry.status === 'rejected') {
        return { kind: 'rejected', entry: res.entry, reason: res.entry.rejectionReason ?? 'Rejected by the demonstration processor.' }
      }
      const ranked = this.getShelterRanking().find(
        (r) => res.entry.destination.kind === 'shelter' && r.shelter.id === res.entry.destination.shelterId,
      )
      return { kind: 'created', entry: res.entry, rankedShelter: ranked ?? null }
    } catch (err) {
      return this.mapActionError(err, state)
    }
  }

  /** Maps API failures into the interface's result vocabulary (no silent failures). */
  private mapActionError(
    err: unknown,
    _state: DemoState,
  ): { kind: 'invalid'; reason: string } {
    if (err instanceof ApiError) {
      const reason =
        err.code === 'rate_limited'
          ? `Rate limit reached — ${err.retryAfterSec ? `try again in ${err.retryAfterSec}s` : 'try again shortly'}. This device hit the demonstration abuse-control limit${err.retryAfterSec ? '' : ''}.`
          : err.message
      this.onErrorReported?.(`Action refused by backend: ${err.code}`)
      return { kind: 'invalid', reason }
    }
    throw err // network/timeout → provider may fall back to local service
  }

  async resolveEntry(entryId: string): Promise<void> {
    const res = await apiClient.settle(entryId)
    this.applyEntry(res.entry)
  }

  createShareCard(input: ShareCardInput): ShareCard {
    const card = this.overlay.create(input)
    this.notify()
    // Register the card's METADATA with the backend (never the photo) so
    // confirmations, sponsor attribution and cross-device retrieval work.
    void apiClient
      .registerShareCard({
        id: card.id,
        animalId: null,
        shelterId: card.shelterId,
        score: card.score,
        scoreIsDemonstration: card.scoreIsDemonstration,
        message: card.message,
      })
      .catch(() => {
        // Registration is best-effort: the card remains fully usable locally.
        this.onErrorReported?.('Share-card metadata registration failed; the card still works on this device.')
      })
    return card
  }

  getShareCard(shareId: string): ShareCard | null {
    return this.overlay.get(shareId)
  }

  updateShareCardMessage(shareId: string, message: string): boolean {
    return this.overlay.updateMessage(shareId, message)
  }

  attachSponsorToCard(shareId: string, sponsorId: string): void {
    this.overlay.attachSponsor(shareId, sponsorId)
  }

  filterLedger(filter: LedgerFilter): LedgerEntry[] {
    return filterLedgerEntries(this.getState().ledger, filter)
  }

  getStats(): DemoStats {
    return computeStats(this.getState().ledger)
  }

  async createAnimal(input: AnimalWriteInput): Promise<AnimalWriteResult> {
    try {
      const res = await apiClient.createAnimal(input)
      const state = this.requireState()
      this.state = { ...state, animals: [...state.animals, res.animal] }
      this.notify()
      return { kind: 'created', animalId: res.animal.id }
    } catch (err) {
      return this.animalError(err)
    }
  }

  async updateAnimal(id: string, patch: AnimalPatchInput): Promise<AnimalWriteResult> {
    try {
      const res = await apiClient.updateAnimal(id, patch)
      const state = this.requireState()
      this.state = { ...state, animals: state.animals.map((a) => (a.id === id ? res.animal : a)) }
      this.notify()
      return { kind: 'updated', animalId: res.animal.id }
    } catch (err) {
      return this.animalError(err)
    }
  }

  private animalError(err: unknown): { kind: 'invalid'; reason: string } {
    if (err instanceof ApiError) {
      this.onErrorReported?.(`Animal write refused by backend: ${err.code}`)
      return { kind: 'invalid', reason: err.message }
    }
    throw err
  }

  /** Server-side share-card metadata (device-local images excluded). */
  async getShareCardRecord(shareId: string): Promise<ShareCardRecord | null> {
    try {
      const res = await apiClient.shareCardRecord(shareId)
      const { sponsorName, ...card } = res.card
      return { ...card, sponsorName }
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'unknown_share_card' || err.code === 'not_found')) return null
      throw err
    }
  }
}
