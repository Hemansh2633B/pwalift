import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalDemoDataService } from '@/services/dataService'
import { clearDemoState } from '@/services/storage'

describe('LocalDemoDataService — animal management', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
    clearDemoState()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('creates, ranks and persists the animal across reloads', async () => {
    const service = new LocalDemoDataService()
    service.init()
    const result = await service.createAnimal({
      name: 'Maple',
      species: 'cat',
      ageMonths: 7,
      needScore: 64,
      fundabilityDemo: 58,
      shelterId: 'shl_riverbend',
    })
    expect(result.kind).toBe('created')
    const created = service
      .getState()
      .animals.find((a) => result.kind === 'created' && a.id === result.animalId)
    expect(created).toBeDefined()
    expect(created!.name).toBe('Maple')
    expect(created!.ageLabel).toBe('7 mo')
    expect(created!.photo).toBe('/images/animal-placeholder.svg')
    expect(created!.demonstrationOnly).toBe(true)
    expect(created!.intakeDate).toBe('2026-12-28')

    // Appears in the shelter-filtered ranking immediately.
    const ranking = service.getAnimalRanking()
    expect(ranking.some((e) => e.animal.id === created!.id)).toBe(true)

    // Survives a fresh service instance (persisted local state).
    const reloaded = new LocalDemoDataService()
    reloaded.init()
    expect(reloaded.getState().animals.some((a) => a.id === created!.id)).toBe(true)
  })

  it('updates name, shelter and scores, re-deriving the age label', async () => {
    const service = new LocalDemoDataService()
    service.init()
    const created = await service.createAnimal({
      name: 'Basil',
      species: 'rabbit',
      ageMonths: 6,
      needScore: 40,
      fundabilityDemo: 50,
      shelterId: 'shl_hilltop',
    })
    expect(created.kind).toBe('created')
    const id = (created as { animalId: string }).animalId

    const updated = await service.updateAnimal(id, { ageMonths: 30, needScore: 55, shelterId: 'shl_sunrise' })
    expect(updated.kind).toBe('updated')
    const animal = service.getState().animals.find((a) => a.id === id)!
    expect(animal.ageLabel).toBe('2 yr 6 mo')
    expect(animal.needScore).toBe(55)
    expect(animal.shelterId).toBe('shl_sunrise')
    expect(animal.name).toBe('Basil')
  })

  it('rejects invalid writes with a reason and never mutates state', async () => {
    const service = new LocalDemoDataService()
    service.init()
    const before = service.getState().animals.length
    const invalid = await service.createAnimal({
      name: '',
      species: 'cat',
      ageMonths: 5,
      needScore: 50,
      fundabilityDemo: 50,
      shelterId: 'shl_hilltop',
    })
    expect(invalid.kind).toBe('invalid')
    expect((invalid as { reason: string }).reason).toMatch(/name/i)
    expect(service.getState().animals.length).toBe(before)

    const badAge = await service.createAnimal({
      name: 'Ok',
      species: 'dog',
      ageMonths: 900,
      needScore: 50,
      fundabilityDemo: 50,
      shelterId: 'shl_hilltop',
    })
    expect(badAge.kind).toBe('invalid')

    const unknown = await service.updateAnimal('ani_ghost', { needScore: 10 })
    expect(unknown.kind).toBe('invalid')
    expect((unknown as { reason: string }).reason).toMatch(/no demonstration animal/i)
  })
})
