import { describe, expect, it } from 'vitest'
import { selectCardsToKeep } from '@/services/storage'
import type { ShareCard } from '@/types/domain'

function card(id: string, createdAt: string): ShareCard {
  return {
    id,
    createdAt,
    imageDataUrl: 'data:image/jpeg;base64,x',
    imageAlt: 'alt',
    animalName: null,
    species: null,
    score: 50,
    scoreIsDemonstration: true,
    shelterId: null,
    message: '',
    sponsorId: null,
  }
}

const newestFirst = [card('PWL-AAA001', '2026-12-28'), card('PWL-BBB002', '2026-12-27'), card('PWL-CCC003', '2026-12-26'), card('PWL-DDD004', '2026-12-25')]

describe('selectCardsToKeep (quota pruning)', () => {
  it('always keeps cards referenced by ledger entries, even the oldest', () => {
    const kept = selectCardsToKeep(newestFirst, new Set(['PWL-DDD004']), 2)
    expect(kept.map((c) => c.id)).toContain('PWL-DDD004')
    expect(kept.map((c) => c.id)).toContain('PWL-AAA001')
    expect(kept).toHaveLength(2)
  })

  it('fills remaining slots with the newest unreferenced cards', () => {
    const kept = selectCardsToKeep(newestFirst, new Set(['PWL-CCC003']), 3)
    expect(kept.map((c) => c.id)).toEqual(['PWL-CCC003', 'PWL-AAA001', 'PWL-BBB002'])
  })

  it('keeps every referenced card even when the target is smaller than the reference set', () => {
    const kept = selectCardsToKeep(newestFirst, new Set(['PWL-AAA001', 'PWL-BBB002', 'PWL-DDD004']), 1)
    expect(kept.map((c) => c.id)).toEqual(['PWL-AAA001', 'PWL-BBB002', 'PWL-DDD004'])
  })

  it('with no references, behaves like newest-first truncation', () => {
    const kept = selectCardsToKeep(newestFirst, new Set(), 2)
    expect(kept.map((c) => c.id)).toEqual(['PWL-AAA001', 'PWL-BBB002'])
  })
})
