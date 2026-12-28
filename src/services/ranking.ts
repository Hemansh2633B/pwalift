import type { Animal, DemoState, RankedAnimal, RankedShelter, Shelter } from '@/types/domain'

/**
 * Transparent demonstration ranking.
 *
 * IMPORTANT: these are deterministic, documented heuristics over seeded
 * demonstration data — they are NOT outputs of a trained prioritization model
 * (referred to in docs as "Model B", which is not connected in Phase 1).
 *
 * Shelter score (0–100), weights sum to 1:
 *   need            0.45 × mean animal needScore at the shelter
 *   fundability     0.15 × mean fundabilityDemo — photos with weaker fundability
 *                          raise the case for support, not the reverse
 *   fairness        0.25 × waiting time for the spotlight: 100 when nothing has
 *                          been featured yet; 0 for the shelter currently holding
 *                          the featured animal; otherwise days since the current
 *                          featured slot was set, capped at 28 days
 *   supportDeficit  0.15 × 100 − (simulated USD to the shelter in the last 14
 *                          days / 40, capped) — spreads attention across shelters
 *
 * Animal priority (0–100):
 *   need            0.55 × needScore
 *   fundabilityGap  0.20 × (100 − fundabilityDemo)
 *   featuredBonus   0.15 × (60 when currently featured, else 0)
 *   careTenure      0.10 × days in care capped at 365 → 100
 */

const DAY_MS = 24 * 60 * 60 * 1000
const FAIRNESS_CAP_DAYS = 28
const TENURE_CAP_DAYS = 365
const RECENT_WINDOW_DAYS = 14
const RECENT_USD_SOFT_CAP = 40

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const round1 = (n: number) => Math.round(n * 10) / 10

function daysSince(iso: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY_MS))
}

export function rankShelters(state: DemoState, now: number = Date.now()): RankedShelter[] {
  const featuredAnimal = state.featuredAnimalId
    ? state.animals.find((a) => a.id === state.featuredAnimalId) ?? null
    : null
  const featuredShelterId = featuredAnimal?.shelterId ?? null

  const waitingFairness =
    featuredAnimal && state.featuredSince
      ? clamp((daysSince(state.featuredSince, now) / FAIRNESS_CAP_DAYS) * 100, 0, 100)
      : 100 // nothing has been spotlighted yet → every shelter is fully "waiting"

  const recentStart = now - RECENT_WINDOW_DAYS * DAY_MS
  const recentByShelter = new Map<string, number>()
  for (const entry of state.ledger) {
    if (entry.status !== 'simulated') continue
    if (entry.destination.kind !== 'shelter') continue
    if (new Date(entry.createdAt).getTime() < recentStart) continue
    recentByShelter.set(entry.destination.shelterId, (recentByShelter.get(entry.destination.shelterId) ?? 0) + entry.amountUsd)
  }

  const ranked: RankedShelter[] = state.shelters.map((shelter: Shelter) => {
    const animals = state.animals.filter((a: Animal) => a.shelterId === shelter.id)
    const count = Math.max(1, animals.length)
    const avgNeed = animals.reduce((sum, a) => sum + a.needScore, 0) / count
    const avgFundability = animals.reduce((sum, a) => sum + a.fundabilityDemo, 0) / count
    const fairness = featuredShelterId === shelter.id ? 0 : waitingFairness
    const recentSimulatedUsd = recentByShelter.get(shelter.id) ?? 0
    const supportDeficit = clamp(100 - (recentSimulatedUsd / RECENT_USD_SOFT_CAP) * 100, 0, 100)

    const score = 0.45 * avgNeed + 0.15 * avgFundability + 0.25 * fairness + 0.15 * supportDeficit

    return {
      shelter,
      rank: 0,
      score: round1(score),
      components: {
        need: round1(avgNeed),
        fundability: round1(avgFundability),
        fairness: round1(fairness),
        supportDeficit: round1(supportDeficit),
      },
      avgNeed: round1(avgNeed),
      avgFundability: round1(avgFundability),
      daysSinceFeatured: featuredShelterId === shelter.id ? 0 : null,
      recentSimulatedUsd,
    }
  })

  ranked.sort((a, b) => b.score - a.score || a.shelter.name.localeCompare(b.shelter.name))
  ranked.forEach((r, i) => {
    r.rank = i + 1
  })
  return ranked
}

export function rankAnimals(state: DemoState, now: number = Date.now()): RankedAnimal[] {
  const ranked: RankedAnimal[] = state.animals.map((animal: Animal) => {
    const featured = state.featuredAnimalId === animal.id
    const careTenure = clamp((daysSince(animal.intakeDate, now) / TENURE_CAP_DAYS) * 100, 0, 100)
    const priority =
      0.55 * animal.needScore + 0.2 * (100 - animal.fundabilityDemo) + 0.15 * (featured ? 60 : 0) + 0.1 * careTenure
    return {
      animal,
      priority: round1(priority),
      featured,
      components: {
        need: round1(animal.needScore),
        fundabilityGap: round1(100 - animal.fundabilityDemo),
        featuredBonus: featured ? 60 : 0,
        careTenure: round1(careTenure),
      },
    }
  })
  ranked.sort((a, b) => b.priority - a.priority || a.animal.name.localeCompare(b.animal.name))
  return ranked
}

/** Top-ranked shelter (rank 1). Used by boost flows with the transparent default. */
export function topRankedShelter(state: DemoState, now: number = Date.now()): RankedShelter | null {
  const ranked = rankShelters(state, now)
  return ranked[0] ?? null
}
