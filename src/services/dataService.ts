import { MAX_STORED_CARDS, PENDING_TTL_MS, SPONSOR_SHARE_USD } from '@/config/appConfig'
import { newEntityId, newShareCardId } from '@/lib/id'
import { ageLabelFromMonths } from '@/lib/ageLabel'
import { validateAnimalInput } from '@/lib/animalValidation'
import { clearDemoState, loadDemoState, saveDemoState } from '@/services/storage'
import { computeStats, filterLedgerEntries } from '@/services/stats'
import { rankAnimals, rankShelters, topRankedShelter } from '@/services/ranking'
import { createSeedState } from '@/data/seed'
import type {
  Animal,
  DemoState,
  DemoStats,
  LedgerEntry,
  RankedAnimal,
  RankedShelter,
  ShareCard,
  ShareCardRecord,
} from '@/types/domain'

/**
 * The single data service interface for the demonstration data store.
 * React components never touch localStorage or business logic directly —
 * they depend on this interface, so a backend implementation can replace
 * `LocalDemoDataService` without UI changes (docs/ARCHITECTURE.md).
 *
 * All money events in this service are SIMULATED. Nothing here represents,
 * moves, or receives real funds.
 */
export interface DemoDataService {
  init(): InitReport | Promise<InitReport>
  getInitWarning(): string | null
  /** Wipes simulated data (local store or backend demo reset). */
  reset(): void | Promise<void>
  getState(): DemoState
  subscribe(listener: () => void): () => void

  setFeaturedAnimal(animalId: string): void | Promise<void>
  getShelterRanking(): RankedShelter[]
  getAnimalRanking(): RankedAnimal[]

  /** Async so a backend implementation can enforce invariants server-side. */
  createOwnerBoost(input: OwnerBoostInput): Promise<OwnerBoostResult>
  createSponsorShare(input: SponsorShareInput): Promise<SponsorShareResult>
  resolveEntry(entryId: string): void | Promise<void>
  /** Marks a card as sponsor-backed once a sponsor share has been simulated for it. */
  attachSponsorToCard(shareId: string, sponsorId: string): void

  createShareCard(input: ShareCardInput): ShareCard
  getShareCard(shareId: string): ShareCard | null
  updateShareCardMessage(shareId: string, message: string): boolean

  /**
   * Shelter management: create/edit a demonstration animal (backend-backed when
   * connected, local demonstration store otherwise).
   */
  createAnimal(input: AnimalWriteInput): Promise<AnimalWriteResult>
  updateAnimal(id: string, patch: AnimalPatchInput): Promise<AnimalWriteResult>
  /** Server-side share-card metadata (device-local images excluded); null when unknown. */
  getShareCardRecord?(shareId: string): Promise<ShareCardRecord | null>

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

export interface AnimalWriteInput {
  name: string
  species: 'dog' | 'cat' | 'rabbit'
  ageMonths: number
  needScore: number
  fundabilityDemo: number
  shelterId: string
  breedLabel?: string
  bio?: string
}

export interface AnimalPatchInput {
  name?: string
  species?: 'dog' | 'cat' | 'rabbit'
  ageMonths?: number
  needScore?: number
  fundabilityDemo?: number
  shelterId?: string
  breedLabel?: string
  bio?: string
}

export type AnimalWriteResult =
  | { kind: 'created' | 'updated'; animalId: string }
  | { kind: 'invalid'; reason: string }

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

  async reset(): Promise<void> {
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

  async setFeaturedAnimal(animalId: string): Promise<void> {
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

  async createOwnerBoost(input: OwnerBoostInput): Promise<OwnerBoostResult> {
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

  async createSponsorShare(input: SponsorShareInput): Promise<SponsorShareResult> {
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
  async resolveEntry(entryId: string): Promise<void> {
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
    return filterLedgerEntries(this.state.ledger, filter)
  }

  getStats(): DemoStats {
    return computeStats(this.state.ledger)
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

  // ------------------------------------------------------------- animals

  async createAnimal(input: AnimalWriteInput): Promise<AnimalWriteResult> {
    const invalid = validateAnimalInput(input)
    if (invalid) return { kind: 'invalid', reason: invalid }
    const animal: Animal = {
      id: newEntityId('ani'),
      name: input.name.trim(),
      species: input.species,
      breedLabel: (input.breedLabel ?? '').trim(),
      ageMonths: Math.round(input.ageMonths),
      ageLabel: ageLabelFromMonths(Math.round(input.ageMonths)),
      shelterId: input.shelterId,
      photo: '/images/animal-placeholder.svg',
      photoAlt: `Demonstration animal ${input.name.trim()}`,
      bio: (input.bio ?? '').trim(),
      needScore: Math.round(input.needScore),
      fundabilityDemo: Math.round(input.fundabilityDemo),
      intakeDate: new Date(this.now()).toISOString().slice(0, 10),
      demonstrationOnly: true,
    }
    this.state = { ...this.state, animals: [...this.state.animals, animal] }
    this.persist()
    this.notify()
    return { kind: 'created', animalId: animal.id }
  }

  async updateAnimal(id: string, patch: AnimalPatchInput): Promise<AnimalWriteResult> {
    const existing = this.state.animals.find((a) => a.id === id)
    if (!existing) return { kind: 'invalid', reason: `No demonstration animal with id ${id}.` }
    const merged: AnimalWriteInput = {
      name: patch.name ?? existing.name,
      species: patch.species ?? existing.species,
      ageMonths: patch.ageMonths ?? existing.ageMonths,
      needScore: patch.needScore ?? existing.needScore,
      fundabilityDemo: patch.fundabilityDemo ?? existing.fundabilityDemo,
      shelterId: patch.shelterId ?? existing.shelterId,
      breedLabel: patch.breedLabel ?? existing.breedLabel,
      bio: patch.bio ?? existing.bio,
    }
    const invalid = validateAnimalInput(merged)
    if (invalid) return { kind: 'invalid', reason: invalid }
    if (!this.state.shelters.some((s) => s.id === merged.shelterId)) {
      return { kind: 'invalid', reason: 'Unknown shelter.' }
    }
    this.state = {
      ...this.state,
      animals: this.state.animals.map((a) =>
        a.id === id
          ? {
              ...a,
              name: merged.name.trim(),
              species: merged.species,
              breedLabel: (merged.breedLabel ?? '').trim(),
              bio: (merged.bio ?? '').trim(),
              ageMonths: Math.round(merged.ageMonths),
              ageLabel: ageLabelFromMonths(Math.round(merged.ageMonths)),
              needScore: Math.round(merged.needScore),
              fundabilityDemo: Math.round(merged.fundabilityDemo),
              shelterId: merged.shelterId,
            }
          : a,
      ),
    }
    this.persist()
    this.notify()
    return { kind: 'updated', animalId: id }
  }
}
