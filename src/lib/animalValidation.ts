import type { AnimalWriteInput } from '@/services/dataService'

const SPECIES = ['dog', 'cat', 'rabbit'] as const

/** Validation rules shared by the UI form and both service implementations. */
export function validateAnimalInput(input: AnimalWriteInput): string | null {
  if (!input.name || input.name.trim().length === 0 || input.name.trim().length > 60) {
    return 'Name must be 1–60 characters.'
  }
  if (!SPECIES.includes(input.species)) {
    return 'Species must be dog, cat or rabbit.'
  }
  if (!Number.isFinite(input.ageMonths) || input.ageMonths < 0 || input.ageMonths > 480) {
    return 'Age must be between 0 and 480 months.'
  }
  for (const [label, value] of [
    ['Need score', input.needScore],
    ['Fundability (demo)', input.fundabilityDemo],
  ] as const) {
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      return `${label} must be between 0 and 100.`
    }
  }
  if (!input.shelterId) return 'A shelter must be selected.'
  if ((input.breedLabel ?? '').length > 60) return 'Breed label must be at most 60 characters.'
  if ((input.bio ?? '').length > 400) return 'Bio must be at most 400 characters.'
  return null
}
