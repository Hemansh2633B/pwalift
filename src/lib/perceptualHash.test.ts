import { describe, expect, it } from 'vitest'
import { averageHashFromGray } from '@/lib/perceptualHash'

describe('averageHashFromGray (aHash bit packing)', () => {
  it('produces a 16-character hex string', () => {
    const hash = averageHashFromGray(Array.from({ length: 64 }, (_, i) => (i % 2 === 0 ? 200 : 50)))
    expect(hash).toMatch(/^[0-9a-f]{16}$/)
  })

  it('is deterministic for identical input', () => {
    const gray = Array.from({ length: 64 }, () => 128)
    expect(averageHashFromGray(gray)).toBe(averageHashFromGray(gray))
  })

  it('a uniform image hashes with the top bits set above the mean — checkerboard alternation', () => {
    // Strictly alternating bright/dark pixels → alternating hash bits.
    const gray = Array.from({ length: 64 }, (_, i) => (i % 2 === 0 ? 220 : 30))
    const hash = averageHashFromGray(gray)
    const bits = BigInt(`0x${hash}`).toString(2).padStart(64, '0')
    const alternating = bits.split('').every((b, i) => b === (i % 2 === 0 ? '1' : '0'))
    expect(alternating).toBe(true)
  })

  it('rejects the wrong sample count', () => {
    expect(() => averageHashFromGray([1, 2, 3])).toThrow(/64/)
  })
})
