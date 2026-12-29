import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalDemoDataService } from '@/services/dataService'
import { createSeedState } from '@/data/seed'
import { clearDemoState, loadDemoState, saveDemoState } from '@/services/storage'

describe('LocalDemoDataService', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
    clearDemoState()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('seeds an empty ledger on first init and persists it', () => {
    const service = new LocalDemoDataService()
    const report = service.init()
    expect(report.seeded).toBe(true)
    const state = service.getState()
    expect(state.ledger).toHaveLength(0)
    expect(state.animals).toHaveLength(6)
    expect(state.shelters).toHaveLength(3)
    expect(state.shelters.every((s) => s.fictional)).toBe(true)
    expect(state.animals.every((a) => a.demonstrationOnly)).toBe(true)
    expect(loadDemoState().state).not.toBeNull()
  })

  it('resets to the seed state and wipes stored data', async () => {
    const service = new LocalDemoDataService()
    service.init()
    await service.createOwnerBoost({ amountUsd: 5, shelterId: 'transparent' })
    expect(service.getState().ledger.length).toBeGreaterThan(0)
    await service.reset()
    expect(service.getState().ledger).toHaveLength(0)
  })

  describe('owner boosts', () => {
    it('creates a pending entry routed to the top-ranked shelter, then resolves it', async () => {
      const service = new LocalDemoDataService()
      service.init()
      const result = await service.createOwnerBoost({ amountUsd: 2, shelterId: 'transparent' })
      if (result.kind !== 'created') throw new Error('expected created')
      expect(result.entry.status).toBe('pending')
      expect(result.entry.note).toMatch(/simulated/i)
      expect(result.rankedShelter?.rank).toBe(1)
      expect(result.entry.destination.kind).toBe('shelter')

      // Pending entry is not counted as completed.
      expect(service.getStats().pendingActions).toBe(1)
      expect(service.getStats().completedActions).toBe(0)

      vi.advanceTimersByTime(3000)
      const stats = service.getStats()
      expect(stats.completedActions).toBe(1)
      expect(stats.pendingActions).toBe(0)
      expect(stats.totalSimulatedUsd).toBe(2)
    })

    it('rejects non-positive amounts', async () => {
      const service = new LocalDemoDataService()
      service.init()
      expect((await service.createOwnerBoost({ amountUsd: 0, shelterId: 'transparent' })).kind).toBe('invalid')
      expect((await service.createOwnerBoost({ amountUsd: -2, shelterId: 'transparent' })).kind).toBe('invalid')
    })

    it('routes an explicit shelter id', async () => {
      const service = new LocalDemoDataService()
      service.init()
      const explicit = await service.createOwnerBoost({ amountUsd: 5, shelterId: 'shl_hilltop' })
      if (explicit.kind !== 'created') throw new Error('expected created')
      expect(explicit.entry.destination).toEqual({ kind: 'shelter', shelterId: 'shl_hilltop' })
    })
  })

  describe('sponsor shares', () => {
    it('draws down the demonstration sponsor budget exactly once per entry', async () => {
      const service = new LocalDemoDataService()
      service.init()
      const first = await service.createSponsorShare({ shelterId: 'transparent' })
      if (first.kind !== 'created') throw new Error('expected created')
      expect(service.getState().sponsor.budgetRemainingUsd).toBe(20)
      vi.advanceTimersByTime(3000)
      expect(service.getState().sponsor.budgetRemainingUsd).toBe(15)

      await service.createSponsorShare({ shelterId: 'transparent' })
      vi.advanceTimersByTime(3000)
      expect(service.getState().sponsor.budgetRemainingUsd).toBe(10)
    })

    it('rejects — visibly in the ledger — once the budget is exhausted', async () => {
      const service = new LocalDemoDataService()
      service.init()
      // Budget is $20; exhaust it with four $5 shares.
      for (let i = 0; i < 4; i++) {
        const r = await service.createSponsorShare({ shelterId: 'transparent' })
        expect(r.kind).toBe('created')
        vi.advanceTimersByTime(3000)
      }
      expect(service.getState().sponsor.budgetRemainingUsd).toBe(0)

      const fifth = await service.createSponsorShare({ shelterId: 'transparent' })
      expect(fifth.kind).toBe('rejected')
      if (fifth.kind === 'rejected') {
        expect(fifth.entry.status).toBe('rejected')
        expect(fifth.entry.rejectionReason).toMatch(/budget exhausted/i)
        expect(service.filterLedger('rejected')).toHaveLength(1)
      }
    })
  })

  describe('persistence and sweeps', () => {
    it('survives a refresh: state reloads from localStorage', async () => {
      const service = new LocalDemoDataService()
      service.init()
      await service.setFeaturedAnimal('ani_momo')
      await service.createOwnerBoost({ amountUsd: 2, shelterId: 'transparent' })
      vi.advanceTimersByTime(3000)

      const secondService = new LocalDemoDataService()
      secondService.init()
      expect(secondService.getState().featuredAnimalId).toBe('ani_momo')
      expect(secondService.getStats().completedActions).toBe(1)
    })

    it('sweeps entries left pending by a refresh', () => {
      const seeded = createSeedState(Date.now())
      const stale = {
        ...seeded,
        ledger: [
          {
            id: 'led_stale',
            createdAt: new Date(Date.now() - 60_000).toISOString(),
            resolvedAt: null,
            type: 'owner-boost' as const,
            status: 'pending' as const,
            amountUsd: 2,
            destination: { kind: 'shelter' as const, shelterId: 'shl_sunrise' },
            animalId: null,
            shareCardId: null,
            sponsorId: null,
            payerLabel: 'Photo owner (visitor)',
            rejectionReason: null,
            note: 'Simulated demonstration action — not real money.',
          },
        ],
      }
      saveDemoState(stale)

      const service = new LocalDemoDataService()
      service.init()
      expect(service.getStats().completedActions).toBe(1)
      expect(service.getState().ledger[0].status).toBe('simulated')
    })

    it('resets gracefully when stored data is corrupt', () => {
      globalThis.localStorage.setItem('pwalift.demo.state.v1', '{not-json')
      const service = new LocalDemoDataService()
      const report = service.init()
      expect(report.warning).toMatch(/reset to seed data/i)
      expect(service.getState().ledger).toHaveLength(0)
    })

    it('clears the init warning after a reset', async () => {
      globalThis.localStorage.setItem('pwalift.demo.state.v1', '{not-json')
      const service = new LocalDemoDataService()
      service.init()
      expect(service.getInitWarning()).not.toBeNull()
      await service.reset()
      expect(service.getInitWarning()).toBeNull()
    })
  })

  describe('featured animal and filters', () => {
    it('allows exactly one featured animal at a time', async () => {
      const service = new LocalDemoDataService()
      service.init()
      await service.setFeaturedAnimal('ani_momo')
      await service.setFeaturedAnimal('ani_pecan')
      const state = service.getState()
      expect(state.featuredAnimalId).toBe('ani_pecan')
      expect(state.animals.filter((a) => a.id === state.featuredAnimalId)).toHaveLength(1)
    })

    it('throws for unknown animals', async () => {
      const service = new LocalDemoDataService()
      service.init()
      await expect(service.setFeaturedAnimal('ani_ghost')).rejects.toThrow(/unknown animal/i)
    })

    it('filters the ledger by type and rejection', async () => {
      const service = new LocalDemoDataService()
      service.init()
      await service.createOwnerBoost({ amountUsd: 2, shelterId: 'transparent' })
      await service.createSponsorShare({ shelterId: 'transparent' })
      expect(service.filterLedger('all')).toHaveLength(2)
      expect(service.filterLedger('owner-boost')).toHaveLength(1)
      expect(service.filterLedger('sponsor-share')).toHaveLength(1)
      expect(service.filterLedger('rejected')).toHaveLength(0)
    })

    it('stores and retrieves share cards by id', () => {
      const service = new LocalDemoDataService()
      service.init()
      const card = service.createShareCard({
        imageDataUrl: 'data:image/jpeg;base64,xyz',
        imageAlt: 'test photo',
        animalName: null,
        species: null,
        score: 63.4,
        scoreIsDemonstration: true,
        shelterId: 'shl_sunrise',
        message: 'Hello from Pawlift',
      })
      expect(card.id).toMatch(/^PWL-[A-Z2-9]{6}$/)
      expect(service.getShareCard(card.id)?.score).toBeCloseTo(63.4, 5)
      expect(service.updateShareCardMessage(card.id, 'Updated message')).toBe(true)
      expect(service.getShareCard(card.id)?.message).toBe('Updated message')
      expect(service.getShareCard('PWL-NOPE00')).toBeNull()
    })

    it('notifies subscribers on mutations', async () => {
      const service = new LocalDemoDataService()
      service.init()
      let calls = 0
      const unsub = service.subscribe(() => (calls += 1))
      await service.createOwnerBoost({ amountUsd: 2, shelterId: 'transparent' })
      expect(calls).toBeGreaterThan(0)
      unsub()
      await service.createOwnerBoost({ amountUsd: 2, shelterId: 'transparent' })
      expect(calls).toBe(1) // no further notifications after unsubscribe
    })
  })
})
