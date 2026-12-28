import type { DemoStats, LedgerEntry } from '@/types/domain'
import type { LedgerFilter } from '@/services/dataService'

/**
 * Pure ledger filtering used by both data service implementations.
 */
export function filterLedgerEntries(entries: LedgerEntry[], filter: LedgerFilter): LedgerEntry[] {
  const sorted = [...entries].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )
  switch (filter) {
    case 'all':
      return sorted
    case 'owner-boost':
      return sorted.filter((e) => e.type === 'owner-boost')
    case 'sponsor-share':
      return sorted.filter((e) => e.type === 'sponsor-share')
    case 'rejected':
      return sorted.filter((e) => e.status === 'rejected')
  }
}

/**
 * Pure ledger statistics used by both the local and the backend-backed data
 * services (single definition, no drift).
 */
export function computeStats(entries: LedgerEntry[]): DemoStats {
  let totalSimulatedUsd = 0
  let completedActions = 0
  let pendingActions = 0
  let rejectedActions = 0
  const animals = new Set<string>()
  const shelters = new Set<string>()
  let lastEventAt: string | null = null
  for (const entry of entries) {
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
