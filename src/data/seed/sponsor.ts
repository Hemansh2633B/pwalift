import type { Sponsor } from '@/types/domain'

/**
 * Demonstration sponsor. Not a real organization; the budget is a fixed
 * demonstration allowance that sponsor-share actions draw down.
 */
export const SEED_SPONSOR: Sponsor = {
  id: 'spn_warm_paws',
  name: 'The Warm Paws Collective',
  kind: 'demonstration-sponsor',
  disclosure: 'Fictional demonstration sponsor. Sponsor shares are simulated ledger events, not payments.',
  budgetStartUsd: 20,
  budgetRemainingUsd: 20,
}
