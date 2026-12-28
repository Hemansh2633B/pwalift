import { describe, expect, it } from 'vitest'
import { verifyModelArtifact } from '@/services/scoring/onnxScorer'

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

describe('verifyModelArtifact', () => {
  it('accepts bytes whose SHA-256 matches the manifest declaration', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4, 250, 251])
    const expected = await sha256Hex(bytes)
    const result = await verifyModelArtifact(bytes, expected)
    expect(result.ok).toBe(true)
    expect(result.actualSha256).toBe(expected.toLowerCase())
    expect(result.reason).toBeNull()
  })

  it('is case-insensitive about the expected digest format', async () => {
    const bytes = new Uint8Array([9, 8, 7])
    const expected = (await sha256Hex(bytes)).toUpperCase()
    const result = await verifyModelArtifact(bytes, expected)
    expect(result.ok).toBe(true)
  })

  it('refuses bytes that do not match the declared hash — never loads a tampered model', async () => {
    const bytes = new Uint8Array([1, 1, 1, 1])
    const wrong = 'f'.repeat(64)
    const result = await verifyModelArtifact(bytes, wrong)
    expect(result.ok).toBe(false)
    expect(result.actualSha256).not.toBeNull()
    expect(result.reason).toMatch(/integrity verification/i)
    expect(result.reason).toMatch(/NOT loaded/i)
  })

  it('refuses to load when WebCrypto is unavailable rather than skipping verification', async () => {
    const result = await verifyModelArtifact(new Uint8Array([1]), 'a'.repeat(64), null)
    expect(result.ok).toBe(false)
    expect(result.reason).toMatch(/cannot be verified/i)
  })
})
