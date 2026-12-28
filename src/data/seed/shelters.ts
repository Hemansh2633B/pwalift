import type { Shelter } from '@/types/domain'

/**
 * Seeded demonstration shelters.
 * These are FICTIONAL organizations created for the Pawlift prototype.
 * They are never presented as verified real organizations.
 */
export const SEED_SHELTERS: Shelter[] = [
  {
    id: 'shl_sunrise',
    name: 'Sunrise Street Animal Shelter',
    city: 'Nagpur',
    region: 'Maharashtra',
    focus: 'Street-dog sterilization and adoption drives',
    monogram: 'SS',
    intakeNote: 'Runs a small intake ward and a community feeding programme.',
    fictional: true,
  },
  {
    id: 'shl_riverbend',
    name: 'Riverbend Rescue Collective',
    city: 'Guwahati',
    region: 'Assam',
    focus: 'Flood-season rescue and foster network',
    monogram: 'RR',
    intakeNote: 'Foster-first collective with a seasonal intake surge.',
    fictional: true,
  },
  {
    id: 'shl_hilltop',
    name: 'Hilltop Haven Sanctuary',
    city: 'Kodaikanal',
    region: 'Tamil Nadu',
    focus: 'Lifetime care for senior and special-needs animals',
    monogram: 'HH',
    intakeNote: 'Sanctuary model with long-term residents.',
    fictional: true,
  },
]
