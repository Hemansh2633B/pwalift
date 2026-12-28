import type { Animal, Shelter } from '@/types/domain'
import { SEED_SHELTERS } from '@/data/seed/shelters'

/** Pure lookup helpers shared by UI, renderer and services (no React). */

export function getShelterById(id: string | null | undefined): Shelter | undefined {
  if (!id) return undefined
  return SEED_SHELTERS.find((s) => s.id === id)
}

export function getAnimalById(id: string | null | undefined, animals: Animal[]): Animal | undefined {
  if (!id) return undefined
  return animals.find((a) => a.id === id)
}

export function speciesLabel(species: Animal['species']): string {
  switch (species) {
    case 'dog':
      return 'Dog'
    case 'cat':
      return 'Cat'
    case 'rabbit':
      return 'Rabbit'
  }
}
