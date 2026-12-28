// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { evaluatePhash, hammingDistanceHex, isValidPhash } from './perceptual'

describe('hammingDistanceHex', () => {
  it('computes per-bit distance between equal-length hex strings', () => {
    expect(hammingDistanceHex('0000', '0000')).toBe(0)
    expect(hammingDistanceHex('f', '0')).toBe(4)
    expect(hammingDistanceHex('ffff', '0000')).toBe(16)
    expect(hammingDistanceHex('8000000000000001', '0000000000000001')).toBe(1)
  })

  it('returns infinity for mismatched lengths or invalid characters', () => {
    expect(hammingDistanceHex('abc', 'ab')).toBe(Number.POSITIVE_INFINITY)
    expect(hammingDistanceHex('zzzz', '0000')).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('evaluatePhash', () => {
  it('does not flag the first occurrences of a hash', () => {
    const verdict = evaluatePhash('abcdabcdabcdabcd', ['abcdabcdabcdabcd', 'abcdabcdabcdabcd'])
    expect(verdict.duplicateSuspected).toBe(false)
    expect(verdict.comparedAgainst).toBe(2)
  })

  it('flags once the identical hash reaches the threshold', () => {
    const recent = ['abcdabcdabcdabcd', 'abcdabcdabcdabcd', 'abcdabcdabcdabcd']
    const verdict = evaluatePhash('abcdabcdabcdabcd', recent)
    expect(verdict.duplicateSuspected).toBe(true)
    expect(verdict.nearestDistance).toBe(0)
  })

  it('treats near-identical but different hashes as distinct photos', () => {
    // Hex d (1101) → e (1110): two bits differ.
    const verdict = evaluatePhash('abcdabcdabcdabce', ['abcdabcdabcdabcd', 'abcdabcdabcdabcd'])
    expect(verdict.duplicateSuspected).toBe(false)
    expect(verdict.nearestDistance).toBe(2)
  })

  it('handles an empty history', () => {
    const verdict = evaluatePhash('abcdabcdabcdabcd', [])
    expect(verdict.duplicateSuspected).toBe(false)
    expect(verdict.nearestDistance).toBeNull()
    expect(verdict.comparedAgainst).toBe(0)
  })
})

describe('isValidPhash', () => {
  it('accepts exactly 16 hex characters', () => {
    expect(isValidPhash('a1b2c3d4e5f60718')).toBe(true)
    expect(isValidPhash('A1B2C3D4E5F60718')).toBe(true)
    expect(isValidPhash('a1b2')).toBe(false)
    expect(isValidPhash('a1b2c3d4e5f6071z')).toBe(false)
    expect(isValidPhash(42)).toBe(false)
    expect(isValidPhash(null)).toBe(false)
  })
})
