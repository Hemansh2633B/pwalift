import { SEED_ANIMALS } from '@/data/seed/animals'
import { SEED_SHELTERS } from '@/data/seed/shelters'
import { SEED_SPONSOR } from '@/data/seed/sponsor'
import type { DemoState } from '@/types/domain'

/**
 * Builds the initial demonstration state.
 * The ledger intentionally starts EMPTY: impact statistics are derived only from
 * actions actually performed in the application, never manufactured.
 */
export function createSeedState(now: number = Date.now()): DemoState {
  return {
    version: 1,
    seededAt: new Date(now).toISOString(),
    shelters: structuredClone(SEED_SHELTERS),
    animals: structuredClone(SEED_ANIMALS),
    sponsor: structuredClone(SEED_SPONSOR),
    ledger: [],
    cards: [],
    featuredAnimalId: null,
    featuredSince: null,
  }
}
