import { STORAGE_KEY } from '@/config/appConfig'
import type { DemoState } from '@/types/domain'

/**
 * Thin, testable persistence boundary over localStorage.
 * A future backend implementation can replace this module without touching
 * the data service (see docs/WEB_ARCHITECTURE.md).
 */

export interface PersistenceResult {
  state: DemoState | null
  /** Non-fatal problem recorded while loading (e.g. corrupt or outdated data). */
  warning: string | null
}

function isValidState(value: unknown): value is DemoState {
  if (typeof value !== 'object' || value === null) return false
  const v = value as DemoState
  return (
    v.version === 1 &&
    Array.isArray(v.shelters) &&
    Array.isArray(v.animals) &&
    typeof v.sponsor === 'object' &&
    Array.isArray(v.ledger) &&
    Array.isArray(v.cards) &&
    (v.featuredAnimalId === null || typeof v.featuredAnimalId === 'string') &&
    (v.featuredSince === null || typeof v.featuredSince === 'string')
  )
}

export function loadDemoState(storage: Storage = globalThis.localStorage): PersistenceResult {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return { state: null, warning: null }
    const parsed = JSON.parse(raw) as unknown
    if (!isValidState(parsed)) {
      return { state: null, warning: 'Stored demonstration data was unreadable and has been reset to seed data.' }
    }
    return { state: parsed, warning: null }
  } catch {
    return { state: null, warning: 'Stored demonstration data could not be parsed and has been reset to seed data.' }
  }
}

export function saveDemoState(state: DemoState, storage: Storage = globalThis.localStorage): { ok: boolean } {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state))
    return { ok: true }
  } catch {
    // Quota exceeded or storage disabled. Drop the oldest card images and retry once.
    try {
      const pruned: DemoState = {
        ...state,
        cards: state.cards.slice(0, Math.max(1, Math.floor(state.cards.length / 2))),
      }
      storage.setItem(STORAGE_KEY, JSON.stringify(pruned))
      return { ok: true }
    } catch {
      return { ok: false }
    }
  }
}

export function clearDemoState(storage: Storage = globalThis.localStorage): void {
  try {
    storage.removeItem(STORAGE_KEY)
  } catch {
    // storage unavailable — nothing to clear
  }
}
