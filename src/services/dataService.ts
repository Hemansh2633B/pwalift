import { MAX_STORED_CARDS, PENDING_TTL_MS, SPONSOR_SHARE_USD } from '@/config/appConfig'
import { newEntityId, newShareCardId } from '@/lib/id'
import { clearDemoState, loadDemoState, saveDemoState } from '@/services/storage'
import { rankAnimals, rankShelters, topRankedShelter } from '@/services/ranking'
import { createSeedState } from '@/data/seed'
import type {
  DemoState,
  DemoStats,
  LedgerEntry,
  RankedAnimal,
  RankedShelter,
  ShareCard,
} from '@/types/domain'

/**
 * The single data service interface for the demonstration data store.
 * React components never touch localStorage or business logic directly —
 * they depend on this interface, so a backend implementation can replace
 * `LocalDemoDataService` without UI changes (docs/WEB_ARCHITECTURE.md).
 *
 * All money events in this service are SIMULATED. Nothing here represents,
 * moves, or receives real funds.
 */
export interface DemoDataService {
  init(): InitReport
  getInitWarning(): string | null
  reset(): void
  getState(): DemoState
  subscribe(listener: () => void): () => void

  setFeaturedAnimal(animalId: string): void
  getShelterRanking(): RankedShelter[]
  getAnimalRanking(): RankedAnimal[]

  createOwnerBoost(input: OwnerBoostInput): OwnerBoostResult
  createSponsorShare(input: SponsorShareInput): SponsorShareResult
  resolveEntry(entryId: string): void
  /** Marks a card as sponsor-backed once a sponsor share has been simulated for it. */
  attachSponsorToCard(shareId: string, sponsorId: string): void

  createShareCard(input: ShareCardInput): ShareCard
  getShareCard(shareId: string): ShareCard | null
  updateShareCardMessage(shareId: string, message: string): boolean

  getStats(): DemoStats
  filterLedger(filter: LedgerFilter): LedgerEntry[]
}

export type LedgerFilter = 'all' | 'owner-boost' | 'sponsor-share' | 'rejected'

export interface OwnerBoostInput {
  amountUsd: number
  /** Explicit shelter, or 'transparent' to use the top-ranked shelter. */
  shelterId: string | 'transparent'
  animalId?: string | null
  shareCardId?: string | null
}

export interface SponsorShareInput {
  shelterId: string | 'transparent'
  shareCardId?: string | null
  animalId?: string | null
}

export interface ShareCardInput {
  imageDataUrl: string
  imageAlt: string
  animalName: string | null
  species: ShareCard['species']
  score: number | null
  scoreIsDemonstration: boolean
  shelterId: string | null
  message: string
}

export interface InitReport {
  seeded: boolean
  warning: string | null
}

export type OwnerBoostResult =
  | { kind: 'created'; entry: LedgerEntry; rankedShelter: RankedShelter | null }
  | { kind: 'invalid'; reason: string }

export type SponsorShareResult =
  | { kind: 'created'; entry: LedgerEntry; rankedShelter: RankedShelter | null }
  | { kind: 'rejected'; entry: LedgerEntry; reason: string }
  | { kind: 'invalid'; reason: string }

const SIMULATION_NOTE = 'Simulated demonstration action — not real money.'

export class LocalDemoDataService implements DemoDataService {
  private state: DemoState
  private listeners = new Set<() => void>()
  private pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private persistenceWarning: string | null = null

  constructor(private readonly now: () => number = () => Date.now()) {
    this.state = createSeedState(this.now())
  }

  init(): InitReport {
    const { state, warning } = loadDemoState()
    let seeded = false
    if (state) {
      this.state = state
      this.sweepStalePending()
    } else {
      this.state = createSeedState(this.now())
      seeded = true
      this.persist()
    }
    if (warning) this.persistenceWarning = warning
    return { seeded, warning: this.persistenceWarning }
  }

  getInitWarning(): string | null {
    return this.persistenceWarning
  }

  reset(): void {
    for (const t of this.pendingTimers.values()) clearTimeout(t)
    this.pendingTimers.clear()
    this.state = createSeedState(this.now())
    this.persistenceWarning = null
    clearDemoState()
    this.persist()
    this.notify()
  }

  getState(): DemoState {
    return this.state
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notify(): void {
    for (const listener of this.listeners) listener()
  }

  private persist(): void {
    // Cards referenced by ledger entries must never be pruned (dead links).
    const referencedCardIds = new Set(
      this.state.ledger.map((e) => e.shareCardId).filter((id): id is string => id !== null),
    )
    const result = saveDemoState(this.state, globalThis.localStorage, referencedCardIds)
    if (!result.ok) {
      this.persistenceWarning =
        'Local storage is unavailable or full — demonstration changes will not survive a refresh.'
    } else if (result.prunedCards) {
      this.persistenceWarning =
        'Local storage filled up, so older unreferenced share cards were removed from this device. Ledger entries and their linked cards were preserved.'
    }
  }

  // ---------------------------------------------------------------- featured

  setFeaturedAnimal(animalId: string): void {
    const animal = this.state.animals.find((a) => a.id === animalId)
    if (!animal) throw new Error(`Unknown animal: ${animalId}`)
    // Exactly one featured animal at a time.
    this.state = {
      ...this.state,
      featuredAnimalId: animal.id,
      featuredSince: this.state.featuredAnimalId === animal.id ? this.state.featuredSince : new Date(this.now()).toISOString(),
    }
    this.persist()
    this.notify()
  }

  getShelterRanking(): RankedShelter[] {
    return rankShelters(this.state, this.now())
  }

  getAnimalRanking(): RankedAnimal[] {
    return rankAnimals(this.state, this.now())
  }

  // ------------------------------------------------------------------ ledger

  private resolveDestination(
    shelterId: string | 'transparent',
  ): { destination: LedgerEntry['destination']; ranked: RankedShelter | null } {
    if (shelterId === 'transparent') {
      const ranked = topRankedShelter(this.state, this.now())
      if (!ranked) return { destination: { kind: 'general-care' }, ranked: null }
      return { destination: { kind: 'shelter', shelterId: ranked.shelter.id }, ranked }
    }
    const exists = this.state.shelters.some((s) => s.id === shelterId)
    if (!exists) return { destination: { kind: 'general-care' }, ranked: null }
    const ranked = this.getShelterRanking().find((r) => r.shelter.id === shelterId) ?? null
    return { destination: { kind: 'shelter', shelterId }, ranked }
  }

  createOwnerBoost(input: OwnerBoostInput): OwnerBoostResult {
    if (!Number.isFinite(input.amountUsd) || input.amountUsd <= 0) {
      return { kind: 'invalid', reason: 'Boost amount must be a positive number.' }
    }
    const { destination, ranked } = this.resolveDestination(input.shelterId)
    const entry: LedgerEntry = {
      id: newEntityId('led'),
      createdAt: new Date(this.now()).toISOString(),
      resolvedAt: null,
      type: 'owner-boost',
      status: 'pending',
      amountUsd: input.amountUsd,
      destination,
      animalId: input.animalId ?? null,
      shareCardId: input.shareCardId ?? null,
      sponsorId: null,
      payerLabel: 'Photo owner (visitor)',
      rejectionReason: null,
      note: SIMULATION_NOTE,
    }
    this.insertEntry(entry)
    return { kind: 'created', entry, rankedShelter: ranked }
  }

  createSponsorShare(input: SponsorShareInput): SponsorShareResult {
    const { destination, ranked } = this.resolveDestination(input.shelterId)
    const sponsor = this.state.sponsor
    if (sponsor.budgetRemainingUsd < SPONSOR_SHARE_USD) {
      // Transparent, traceable rejection — recorded in the ledger on purpose.
      const entry: LedgerEntry = {
        id: newEntityId('led'),
        createdAt: new Date(this.now()).toISOString(),
        resolvedAt: new Date(this.now()).toISOString(),
        type: 'sponsor-share',
        status: 'rejected',
        amountUsd: SPONSOR_SHARE_USD,
        destination,
        animalId: input.animalId ?? null,
        shareCardId: input.shareCardId ?? null,
        sponsorId: sponsor.id,
        payerLabel: `${sponsor.name} (demonstration sponsor)`,
        rejectionReason: 'Demonstration sponsor budget exhausted — no simulated funds remained.',
        note: SIMULATION_NOTE,
      }
      this.insertEntry(entry)
      this.notify()
      return { kind: 'rejected', entry, reason: entry.rejectionReason! }
    }
    const entry: LedgerEntry = {
      id: newEntityId('led'),
      createdAt: new Date(this.now()).toISOString(),
      resolvedAt: null,
      type: 'sponsor-share',
      status: 'pending',
      amountUsd: SPONSOR_SHARE_USD,
      destination,
      animalId: input.animalId ?? null,
      shareCardId: input.shareCardId ?? null,
      sponsorId: sponsor.id,
      payerLabel: `${sponsor.name} (demonstration sponsor)`,
      rejectionReason: null,
      note: SIMULATION_NOTE,
    }
    this.insertEntry(entry)
    return { kind: 'created', entry, rankedShelter: ranked! }
  }

  /** Moves a pending entry to 'simulated' (demo processor completion). */
  resolveEntry(entryId: string): void {
    const entry = this.state.ledger.find((e) => e.id === entryId)
    if (!entry || entry.status !== 'pending') return
    const nowIso = new Date(this.now()).toISOString()
    if (entry.type === 'sponsor-share') {
      // Draw down the demonstration sponsor budget exactly once.
      const sponsor = this.state.sponsor
      this.state = {
        ...this.state,
        sponsor: { ...sponsor, budgetRemainingUsd: Math.max(0, sponsor.budgetRemainingUsd - entry.amountUsd) },
      }
    }
    this.state = {
      ...this.state,
      ledger: this.state.ledger.map((e) =>
        e.id === entryId ? { ...e, status: 'simulated' as const, resolvedAt: nowIso } : e,
      ),
    }
    this.persist()
    this.notify()
  }

  private insertEntry(entry: LedgerEntry): void {
    this.state = { ...this.state, ledger: [entry, ...this.state.ledger] }
    this.persist()
    this.notify()
    if (entry.status === 'pending') {
      const timer = setTimeout(() => {
        this.pendingTimers.delete(entry.id)
        this.resolveEntry(entry.id)
      }, PENDING_TTL_MS)
      this.pendingTimers.set(entry.id, timer)
    }
  }

  /** Entries left pending by a refresh are resolved on init (demo processor sweep). */
  private sweepStalePending(): void {
    const cutoff = this.now() - PENDING_TTL_MS
    const stale = this.state.ledger.filter(
      (e) => e.status === 'pending' && new Date(e.createdAt).getTime() <= cutoff,
    )
    for (const entry of stale) this.resolveEntry(entry.id)
  }

  filterLedger(filter: LedgerFilter): LedgerEntry[] {
    const entries = [...this.state.ledger].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    switch (filter) {
      case 'all':
        return entries
      case 'owner-boost':
        return entries.filter((e) => e.type === 'owner-boost')
      case 'sponsor-share':
        return entries.filter((e) => e.type === 'sponsor-share')
      case 'rejected':
        return entries.filter((e) => e.status === 'rejected')
    }
  }

  getStats(): DemoStats {
    let totalSimulatedUsd = 0
    let completedActions = 0
    let pendingActions = 0
    let rejectedActions = 0
    const animals = new Set<string>()
    const shelters = new Set<string>()
    let lastEventAt: string | null = null
    for (const entry of this.state.ledger) {
      if (!lastEventAt || entry.createdAt > lastEventAt) lastEventAt = entry.createdAt
      if (entry.status === 'pending') pendingActions += 1
      if (entry.status === 'rejected') rejectedActions += 1
      if (entry.status === 'simulated') {
        completedActions += 1
        totalSimulatedUsd += entry.amountUsd
        if (entry.animalId) animals.add(entry.animalId)
        if (entry.destination.kind === 'shelter') shelters.add(entry.destination.shelterId)
      }
    }
    return {
      totalSimulatedUsd,
      completedActions,
      pendingActions,
      rejectedActions,
      animalsSupported: animals.size,
      sheltersSupported: shelters.size,
      lastEventAt,
    }
  }

  // -------------------------------------------------------------- share cards

  createShareCard(input: ShareCardInput): ShareCard {
    const card: ShareCard = {
      id: newShareCardId(),
      createdAt: new Date(this.now()).toISOString(),
      imageDataUrl: input.imageDataUrl,
      imageAlt: input.imageAlt,
      animalName: input.animalName,
      species: input.species,
      score: input.score,
      scoreIsDemonstration: input.scoreIsDemonstration,
      shelterId: input.shelterId,
      message: input.message,
      sponsorId: null,
    }
    const cards = [card, ...this.state.cards].slice(0, MAX_STORED_CARDS)
    this.state = { ...this.state, cards }
    this.persist()
    this.notify()
    return card
  }

  getShareCard(shareId: string): ShareCard | null {
    return this.state.cards.find((c) => c.id === shareId) ?? null
  }

  updateShareCardMessage(shareId: string, message: string): boolean {
    const trimmed = message.trim().slice(0, 180)
    const exists = this.state.cards.some((c) => c.id === shareId)
    if (!exists) return false
    this.state = {
      ...this.state,
      cards: this.state.cards.map((c) => (c.id === shareId ? { ...c, message: trimmed } : c)),
    }
    this.persist()
    this.notify()
    return true
  }

  /** Marks a card as sponsor-backed once a sponsor share has been simulated for it. */
  attachSponsorToCard(shareId: string, sponsorId: string): void {
    this.state = {
      ...this.state,
      cards: this.state.cards.map((c) => (c.id === shareId ? { ...c, sponsorId } : c)),
    }
    this.persist()
    this.notify()
  }
}
