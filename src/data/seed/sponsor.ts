import fixtures from '../../../shared/demo-fixtures.json'
import type { Sponsor } from '@/types/domain'

/**
 * Demonstration sponsor. Not a real organization; the budget is a fixed
 * demonstration allowance that sponsor-share actions draw down.
 * Source of truth: shared/demo-fixtures.json.
 */
export const SEED_SPONSOR: Sponsor = fixtures.sponsor as unknown as Sponsor
