/**
 * SHA-256 over a UTF-8 string using Web Crypto when available.
 * Falls back to a deterministic FNV-1a (64-bit) fingerprint in environments
 * without Web Crypto (e.g. test DOM) — the fallback is always labelled by the
 * caller so it is never presented as a cryptographic digest.
 */

export async function sha256Hex(text: string): Promise<{ hex: string; algorithm: 'sha256' | 'fnv1a-64' }> {
  const subtle = globalThis.crypto?.subtle
  if (subtle) {
    try {
      const data = new TextEncoder().encode(text)
      const digest = await subtle.digest('SHA-256', data)
      const bytes = new Uint8Array(digest)
      let hex = ''
      for (const b of bytes) hex += b.toString(16).padStart(2, '0')
      return { hex, algorithm: 'sha256' }
    } catch {
      // fall through to FNV
    }
  }
  return { hex: fnv1a64(text), algorithm: 'fnv1a-64' }
}

/** Deterministic 64-bit FNV-1a fingerprint, hex-encoded. */
export function fnv1a64(text: string): string {
  let h = 0xcbf29ce484222325n
  const prime = 0x100000001b3n
  for (let i = 0; i < text.length; i++) {
    h ^= BigInt(text.charCodeAt(i))
    h = (h * prime) & 0xffffffffffffffffn
  }
  return h.toString(16).padStart(16, '0')
}
