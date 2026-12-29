// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { rankShelters } from '@/services/ranking'
import { createSeedState } from '@/data/seed'
import { rankSheltersServer } from '../../server/shelterRanking'
import type { DemoState, LedgerEntry } from '@/types/domain'

/**
 * PARITY GUARANTEE: the client-side transparent ranking and the server-side
 * routing ranking must produce IDENTICAL results for identical inputs — a
 * visitor's UI explanation can never contradict where the server routes a
 * "transparent" boost.
 */

const NOW = new Date('2026-12-28T12:00:00.000Z').getTime()

function serverInputFromState(state: DemoState) {
  return {
    shelters: state.shelters,
    animals: state.animals.map((a) => ({
      id: a.id,
      shelterId: a.shelterId,
      needScore: a.needScore,
      fundabilityDemo: a.fundabilityDemo,
      intakeDate: a.intakeDate,
    })),
    ledger: state.ledger.map((e) => ({
      status: e.status,
      destinationKind: e.destination.kind,
      shelterId: e.destination.kind === 'shelter' ? e.destination.shelterId : null,
      amountUsd: e.amountUsd,
      createdAt: e.createdAt,
    })),
    featuredAnimalId: state.featuredAnimalId,
    featuredSince: state.featuredSince,
  }
}

function withBoost(state: DemoState, shelterId: string, amountUsd: number, daysAgo: number, status: 'simulated' | 'pending' | 'rejected'): DemoState {
  const entry: LedgerEntry = {
    id: `led_${shelterId}_${amountUsd}_${daysAgo}`,
    createdAt: new Date(NOW - daysAgo * 86_400_000).toISOString(),
    resolvedAt: null,
    type: 'owner-boost',
    status,
    amountUsd,
    destination: { kind: 'shelter', shelterId },
    animalId: null,
    shareCardId: null,
    sponsorId: null,
    payerLabel: 'parity test',
    rejectionReason: null,
    note: 'test',
  }
  return { ...state, ledger: [entry, ...state.ledger] }
}

describe('client/server ranking parity', () => {
  const cases: Array<[string, DemoState]> = [
    ['fresh seed', createSeedState(NOW)],
    [
      'with featured animal',
      { ...createSeedState(NOW), featuredAnimalId: 'ani_biscuit', featuredSince: new Date(NOW - 6 * 86_400_000).toISOString() },
    ],
    ['with recent support', withBoost(createSeedState(NOW), 'shl_sunrise', 40, 2, 'simulated')],
    [
      'with pending + rejected entries',
      withBoost(withBoost(createSeedState(NOW), 'shl_hilltop', 10, 1, 'pending'), 'shl_sunrise', 25, 1, 'rejected'),
    ],
    [
      'with stale support outside the 14-day window',
      withBoost(createSeedState(NOW), 'shl_riverbend', 100, 20, 'simulated'),
    ],
  ]

  for (const [label, state] of cases) {
    it(`matches exactly for: ${label}`, () => {
      const client = rankShelters(state, NOW)
      const server = rankSheltersServer(serverInputFromState(state), NOW)
      expect(client.map((r) => r.shelter.id)).toEqual(server.map((r) => r.shelterId))
      expect(client.map((r) => r.score)).toEqual(server.map((r) => r.score))
      expect(client.map((r) => r.components)).toEqual(server.map((r) => r.components))
    })
  }
})
