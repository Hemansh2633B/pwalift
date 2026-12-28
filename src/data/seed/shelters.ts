import fixtures from '../../../shared/demo-fixtures.json'
import type { Shelter } from '@/types/domain'

/**
 * Seeded demonstration shelters — FICTIONAL organizations created for the
 * Pawlift prototype. Values live in shared/demo-fixtures.json so the client
 * and the backend server seed from the identical source (no drift).
 */
export const SEED_SHELTERS: Shelter[] = fixtures.shelters as unknown as Shelter[]
