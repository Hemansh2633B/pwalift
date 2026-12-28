// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { evaluateWindow } from './rateLimit'

describe('evaluateWindow (sliding-window rate limiting core)', () => {
  const WINDOW = 10 * 60 * 1000

  it('allows the first action and reports remaining budget', () => {
    const d = evaluateWindow(1000, [], WINDOW, 10)
    expect(d.allowed).toBe(true)
    expect(d.remaining).toBe(9)
  })

  it('allows up to the limit within the window', () => {
    const hits = [100, 200, 300, 400, 500]
    const d = evaluateWindow(1000, hits, WINDOW, 5)
    expect(d.allowed).toBe(false)
    expect(d.limit).toBe(5)
    expect(d.retryAfterSec).toBeGreaterThan(0)
  })

  it('ignores hits that fell outside the window', () => {
    const now = 1_000_000
    const hits = [now - WINDOW - 1, now - WINDOW - 500] // outside
    const d = evaluateWindow(now, hits, WINDOW, 2)
    expect(d.allowed).toBe(true)
    expect(d.remaining).toBe(1)
  })

  it('counts in-window hits correctly at the boundary', () => {
    const now = 1_000_000
    const hits = [now - WINDOW, now - WINDOW + 1] // first is exactly at the edge (excluded), second counts
    const d = evaluateWindow(now, hits, WINDOW, 2)
    expect(d.allowed).toBe(true)
  })

  it('computes retry-after from the oldest in-window hit', () => {
    const now = 1_000_000
    const oldest = now - 60_000
    const d = evaluateWindow(now, [oldest, now - 1000], WINDOW, 2)
    expect(d.allowed).toBe(false)
    expect(d.retryAfterSec).toBe(Math.ceil((oldest + WINDOW - now) / 1000))
  })
})
