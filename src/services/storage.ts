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

/**
 * Chooses which share cards survive storage pruning:
 * cards referenced by ledger entries are always kept (a ledger link must never
 * dead-end); remaining slots go to the newest unreferenced cards.
 * Pure and testable.
 */
export function selectCardsToKeep(
  cards: DemoState['cards'],
  referencedIds: ReadonlySet<string>,
  targetCount: number,
): DemoState['cards'] {
  const referenced = cards.filter((c) => referencedIds.has(c.id))
  const unreferenced = cards.filter((c) => !referencedIds.has(c.id))
  const remaining = Math.max(0, targetCount - referenced.length)
  return [...referenced, ...unreferenced.slice(0, remaining)]
}

export function saveDemoState(
  state: DemoState,
  storage: Storage = globalThis.localStorage,
  referencedCardIds: ReadonlySet<string> = new Set(),
): { ok: boolean; prunedCards: boolean } {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state))
    return { ok: true, prunedCards: false }
  } catch {
    // Quota exceeded or storage disabled. Prune card images — newest first,
    // except cards the ledger still references — and retry once.
    try {
      const targetCount = Math.max(1, Math.floor(state.cards.length / 2))
      const pruned: DemoState = {
        ...state,
        cards: selectCardsToKeep(state.cards, referencedCardIds, targetCount),
      }
      storage.setItem(STORAGE_KEY, JSON.stringify(pruned))
      return { ok: true, prunedCards: pruned.cards.length < state.cards.length }
    } catch {
      return { ok: false, prunedCards: false }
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
