import { describe, expect, it } from 'vitest'
import { validateImageFile } from '@/lib/validation'

function makeFile(name: string, type: string, sizeBytes: number): File {
  const blob = new Blob([new Uint8Array(sizeBytes)], { type })
  return new File([blob], name, { type })
}

describe('validateImageFile', () => {
  it('accepts a JPEG within the size limit', () => {
    const result = validateImageFile(makeFile('photo.jpg', 'image/jpeg', 1024))
    expect(result.ok).toBe(true)
  })

  it('accepts PNG and WebP', () => {
    expect(validateImageFile(makeFile('photo.png', 'image/png', 1024)).ok).toBe(true)
    expect(validateImageFile(makeFile('photo.webp', 'image/webp', 1024)).ok).toBe(true)
  })

  it('rejects files above 8 MB with a clear message', () => {
    const result = validateImageFile(makeFile('big.jpg', 'image/jpeg', 8 * 1024 * 1024 + 1))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.code).toBe('too-large')
      expect(result.message).toContain('8 MB')
    }
  })

  it('rejects unsupported formats like HEIC and GIF', () => {
    const heic = validateImageFile(makeFile('photo.heic', 'image/heic', 1024))
    const gif = validateImageFile(makeFile('anim.gif', 'image/gif', 1024))
    expect(heic.ok).toBe(false)
    expect(gif.ok).toBe(false)
    if (!heic.ok) expect(heic.message).toContain('JPEG, PNG and WebP')
  })

  it('rejects empty files', () => {
    const result = validateImageFile(makeFile('empty.jpg', 'image/jpeg', 0))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe('empty')
  })

  it('rejects null input', () => {
    expect(validateImageFile(null).ok).toBe(false)
  })
})
