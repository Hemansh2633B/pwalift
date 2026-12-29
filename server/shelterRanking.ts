/**
 * Server-side port of the transparent shelter ranking (src/services/ranking.ts).
 *
 * The two implementations MUST produce identical orderings for identical
 * inputs — a vitest parity test (src/services/rankingParity.test.ts) enforces
 * this so the "transparent default" routing can never diverge between client
 * and server. Weights documented on /about and in docs/API.md.
 */

export interface RankShelter {
  id: string
  name: string
  city: string
  region: string
}

export interface RankAnimal {
  id: string
  shelterId: string
  needScore: number
  fundabilityDemo: number
  intakeDate: string
}

export interface RankLedgerEntry {
  status: string
  destinationKind: 'shelter' | 'general-care'
  shelterId: string | null
  amountUsd: number
  createdAt: string
}

export interface RankedShelterRow {
  shelterId: string
  rank: number
  score: number
  components: {
    need: number
    fundability: number
    fairness: number
    supportDeficit: number
  }
}

const DAY_MS = 24 * 60 * 60 * 1000
const FAIRNESS_CAP_DAYS = 28
const RECENT_WINDOW_DAYS = 14
const RECENT_USD_SOFT_CAP = 40

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const round1 = (n: number) => Math.round(n * 10) / 10

export function rankSheltersServer(
  input: {
    shelters: RankShelter[]
    animals: RankAnimal[]
    ledger: RankLedgerEntry[]
    featuredAnimalId: string | null
    featuredSince: string | null
  },
  now: number = Date.now(),
): RankedShelterRow[] {
  const featuredShelterId = input.featuredAnimalId
    ? input.animals.find((a) => a.id === input.featuredAnimalId)?.shelterId ?? null
    : null

  const waitingFairness =
    input.featuredAnimalId && input.featuredSince
      ? clamp(
          ((now - new Date(input.featuredSince).getTime()) / DAY_MS / FAIRNESS_CAP_DAYS) * 100,
          0,
          100,
        )
      : 100

  const recentStart = now - RECENT_WINDOW_DAYS * DAY_MS
  const recentByShelter = new Map<string, number>()
  for (const entry of input.ledger) {
    if (entry.status !== 'simulated') continue
    if (entry.destinationKind !== 'shelter' || !entry.shelterId) continue
    if (new Date(entry.createdAt).getTime() < recentStart) continue
    recentByShelter.set(entry.shelterId, (recentByShelter.get(entry.shelterId) ?? 0) + entry.amountUsd)
  }

  const ranked = input.shelters.map((shelter) => {
    const animals = input.animals.filter((a) => a.shelterId === shelter.id)
    const count = Math.max(1, animals.length)
    const avgNeed = animals.reduce((sum, a) => sum + a.needScore, 0) / count
    const avgFundability = animals.reduce((sum, a) => sum + a.fundabilityDemo, 0) / count
    const fairness = featuredShelterId === shelter.id ? 0 : waitingFairness
    const recentSimulatedUsd = recentByShelter.get(shelter.id) ?? 0
    const supportDeficit = clamp(100 - (recentSimulatedUsd / RECENT_USD_SOFT_CAP) * 100, 0, 100)
    const score = 0.45 * avgNeed + 0.15 * avgFundability + 0.25 * fairness + 0.15 * supportDeficit
    return {
      shelterId: shelter.id,
      rank: 0,
      score: round1(score),
      components: {
        need: round1(avgNeed),
        fundability: round1(avgFundability),
        fairness: round1(fairness),
        supportDeficit: round1(supportDeficit),
      },
    }
  })

  const nameOf = (id: string) => input.shelters.find((s) => s.id === id)?.name ?? ''
  ranked.sort((a, b) => b.score - a.score || nameOf(a.shelterId).localeCompare(nameOf(b.shelterId)))
  ranked.forEach((r, i) => {
    r.rank = i + 1
  })
  return ranked
}

/** Top-ranked shelter id for transparent boost routing ('transparent' target). */
export function topRankedShelterId(
  input: Parameters<typeof rankSheltersServer>[0],
  now: number = Date.now(),
): string | null {
  return rankSheltersServer(input, now)[0]?.shelterId ?? null
}
