import fixtures from '../../../shared/demo-fixtures.json'
import type { Animal } from '@/types/domain'

/**
 * Seeded demonstration animals — FICTIONAL animals with AI-generated portraits.
 * needScore and fundabilityDemo are hand-authored illustration values, NOT model
 * outputs. Values live in shared/demo-fixtures.json (single source of truth for
 * client and server seeds).
 */
export const SEED_ANIMALS: Animal[] = fixtures.animals as unknown as Animal[]
