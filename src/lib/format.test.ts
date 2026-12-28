import { describe, expect, it } from 'vitest'
import { formatDate, formatRelative, formatUsd } from '@/lib/format'

describe('format helpers', () => {
  it('formats USD with two decimals', () => {
    expect(formatUsd(2)).toBe('$2.00')
    expect(formatUsd(12.5)).toBe('$12.50')
  })

  it('formats dates readably', () => {
    expect(formatDate('2026-12-28T10:00:00.000Z')).toMatch(/Dec 28, 2026|Dec 27, 2026/)
  })

  it('formats relative time', () => {
    const now = Date.now()
    expect(formatRelative(new Date(now - 30_000).toISOString(), now)).toBe('just now')
    expect(formatRelative(new Date(now - 5 * 60_000).toISOString(), now)).toBe('5 min ago')
    expect(formatRelative(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe('3 hr ago')
    expect(formatRelative(new Date(now - 2 * 86_400_000).toISOString(), now)).toBe('2 days ago')
  })
})
