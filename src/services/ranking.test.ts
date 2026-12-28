import { describe, expect, it } from 'vitest'
import { rankAnimals, rankShelters, topRankedShelter } from '@/services/ranking'
import { createSeedState } from '@/data/seed'
import type { DemoState, LedgerEntry } from '@/types/domain'

const NOW = new Date('2026-12-28T12:00:00Z').getTime()

function boost(state: DemoState, shelterId: string, amountUsd: number, daysAgo: number): DemoState {
  const entry: LedgerEntry = {
    id: `led_${shelterId}_${daysAgo}`,
    createdAt: new Date(NOW - daysAgo * 86_400_000).toISOString(),
    resolvedAt: null,
    type: 'owner-boost',
    status: 'simulated',
    amountUsd,
    destination: { kind: 'shelter', shelterId },
    animalId: null,
    shareCardId: null,
    sponsorId: null,
    payerLabel: 'test',
    rejectionReason: null,
    note: 'test',
  }
  return { ...state, ledger: [entry, ...state.ledger] }
}

describe('shelter ranking', () => {
  it('produces deterministic ranks over the seed state', () => {
    const state = createSeedState(NOW)
    const a = rankShelters(state, NOW)
    const b = rankShelters(state, NOW)
    expect(a.map((r) => r.shelter.id)).toEqual(b.map((r) => r.shelter.id))
    expect(a).toHaveLength(3)
    expect(a[0].rank).toBe(1)
  })

  it('treats pending or rejected entries as no support (deficit unchanged)', () => {
    const state = createSeedState(NOW)
    const withPending: DemoState = {
      ...state,
      ledger: [
        {
          id: 'led_pending',
          createdAt: new Date(NOW).toISOString(),
          resolvedAt: null,
          type: 'owner-boost',
          status: 'pending',
          amountUsd: 500,
          destination: { kind: 'shelter', shelterId: 'shl_sunrise' },
          animalId: null,
          shareCardId: null,
          sponsorId: null,
          payerLabel: 'test',
          rejectionReason: null,
          note: '',
        },
      ],
    }
    const baseline = rankShelters(state, NOW).find((r) => r.shelter.id === 'shl_sunrise')
    const after = rankShelters(withPending, NOW).find((r) => r.shelter.id === 'shl_sunrise')
    expect(after?.recentSimulatedUsd).toBe(0)
    expect(after?.score).toBe(baseline?.score)
  })

  it('reduces the support-deficit term after real (simulated) recent support', () => {
    const state = createSeedState(NOW)
    const supported = boost(state, 'shl_sunrise', 40, 1)
    const before = rankShelters(state, NOW).find((r) => r.shelter.id === 'shl_sunrise')
    const after = rankShelters(supported, NOW).find((r) => r.shelter.id === 'shl_sunrise')
    expect(after?.recentSimulatedUsd).toBe(40)
    expect(after!.components.supportDeficit).toBeLessThan(before!.components.supportDeficit)
  })

  it('gives zero fairness to the shelter holding the featured animal', () => {
    const state: DemoState = {
      ...createSeedState(NOW),
      featuredAnimalId: 'ani_biscuit', // belongs to Riverbend
      featuredSince: new Date(NOW - 3 * 86_400_000).toISOString(),
    }
    const ranked = rankShelters(state, NOW)
    const riverbend = ranked.find((r) => r.shelter.id === 'shl_riverbend')
    expect(riverbend?.components.fairness).toBe(0)
    expect(riverbend?.daysSinceFeatured).toBe(0)
  })
})

describe('animal ranking', () => {
  it('ranks deterministically and marks exactly zero featured animals when none set', () => {
    const ranked = rankAnimals(createSeedState(NOW), NOW)
    expect(ranked).toHaveLength(6)
    expect(ranked.filter((r) => r.featured)).toHaveLength(0)
    const priorities = ranked.map((r) => r.priority)
    expect([...priorities].sort((a, b) => b - a)).toEqual(priorities)
  })

  it('applies the featured bonus to exactly one animal', () => {
    const state: DemoState = {
      ...createSeedState(NOW),
      featuredAnimalId: 'ani_momo',
      featuredSince: new Date(NOW).toISOString(),
    }
    const ranked = rankAnimals(state, NOW)
    const featured = ranked.filter((r) => r.featured)
    expect(featured).toHaveLength(1)
    expect(featured[0].animal.id).toBe('ani_momo')
    expect(featured[0].components.featuredBonus).toBe(60)
  })

  it('exposes the top-ranked shelter for transparent boost routing', () => {
    const top = topRankedShelter(createSeedState(NOW), NOW)
    expect(top).not.toBeNull()
    expect(top?.rank).toBe(1)
  })
})
