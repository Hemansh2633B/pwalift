/**
 * Pawlift domain types.
 *
 * Integrity rules encoded in the type system:
 * - Fictional entities are marked `fictional: true` / `demonstrationOnly: true` so
 *   the UI can never accidentally present seeded data as real.
 * - Money in this prototype is always simulated; ledger entries carry an explicit
 *   status ('pending' | 'simulated' | 'rejected') and are never "received funds".
 */

export type ISODateString = string

export interface Shelter {
  id: string
  name: string
  city: string
  region: string
  focus: string
  monogram: string
  intakeNote: string
  /** All shelters in the demo data set are fictional. */
  fictional: true
}

export type Species = 'dog' | 'cat' | 'rabbit'

export interface Animal {
  id: string
  name: string
  species: Species
  breedLabel: string
  ageMonths: number
  ageLabel: string
  shelterId: string
  /** Public asset path of the portrait. */
  photo: string
  photoAlt: string
  bio: string
  /** 0–100. Seeded, hand-authored illustration of need. Not a model output. */
  needScore: number
  /** 0–100. Demonstration placeholder until Model A is connected. */
  fundabilityDemo: number
  /** Date the (fictional) animal entered care. Used for fairness terms. */
  intakeDate: ISODateString
  demonstrationOnly: true
}

export interface Sponsor {
  id: string
  name: string
  kind: 'demonstration-sponsor'
  disclosure: string
  budgetStartUsd: number
  budgetRemainingUsd: number
}

export type LedgerEntryType = 'owner-boost' | 'sponsor-share'

/**
 * Status vocabulary is deliberately explicit:
 * - 'pending'   : demo processor has not yet resolved the entry.
 * - 'simulated' : the demo action completed. This is NOT money received.
 * - 'rejected'  : the demo action could not proceed (e.g. sponsor budget exhausted).
 */
export type LedgerEntryStatus = 'pending' | 'simulated' | 'rejected'

export type LedgerDestination =
  | { kind: 'shelter'; shelterId: string }
  | { kind: 'general-care' }

export interface LedgerEntry {
  id: string
  createdAt: ISODateString
  resolvedAt: ISODateString | null
  type: LedgerEntryType
  status: LedgerEntryStatus
  amountUsd: number
  destination: LedgerDestination
  animalId: string | null
  shareCardId: string | null
  sponsorId: string | null
  payerLabel: string
  rejectionReason: string | null
  note: string
}

/**
 * Server-side share-card METADATA record. The photographic layer never leaves
 * the owner's device — `imageAvailable` is always false for other viewers.
 */
export interface ShareCardRecord {
  id: string
  createdAt: string
  animalId: string | null
  shelterId: string | null
  score: number | null
  scoreIsDemonstration: boolean
  message: string
  sponsorId: string | null
  /** Number of simulated share confirmations recorded for this card. */
  confirmationCount: number
  /** Display name of the attribution sponsor, resolved server-side; null when none. */
  sponsorName: string | null
  /** Always false from the server: the photo lives only on the owner's device. */
  imageAvailable: boolean
}

export interface ShareCard {
  /** Human-friendly identifier, e.g. PWL-7K3M9Q. */
  id: string
  createdAt: ISODateString
  /** Downscaled, on-device copy of the photo used for the card render. */
  imageDataUrl: string
  imageAlt: string
  animalName: string | null
  species: Species | null
  /** Score shown on the card, or null when unavailable. */
  score: number | null
  /** True whenever the score was produced by the demonstration engine. */
  scoreIsDemonstration: boolean
  shelterId: string | null
  message: string
  sponsorId: string | null
}

export interface DemoState {
  version: 1
  seededAt: ISODateString
  shelters: Shelter[]
  animals: Animal[]
  sponsor: Sponsor
  ledger: LedgerEntry[]
  cards: ShareCard[]
  featuredAnimalId: string | null
  /** When the current featured-animal slot was set. Powers the fairness term. */
  featuredSince: ISODateString | null
}

export interface DemoStats {
  totalSimulatedUsd: number
  completedActions: number
  pendingActions: number
  rejectedActions: number
  animalsSupported: number
  sheltersSupported: number
  lastEventAt: ISODateString | null
}

export interface RankedShelter {
  shelter: Shelter
  rank: number
  score: number
  components: {
    need: number
    fundability: number
    fairness: number
    supportDeficit: number
  }
  avgNeed: number
  avgFundability: number
  daysSinceFeatured: number | null
  recentSimulatedUsd: number
}

export interface RankedAnimal {
  animal: Animal
  priority: number
  featured: boolean
  components: {
    need: number
    fundabilityGap: number
    featuredBonus: number
    careTenure: number
  }
}

export type ScoreEngineKind = 'demo-heuristic' | 'onnx-model'
