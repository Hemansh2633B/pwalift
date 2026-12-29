/**
 * Perceptual duplicate detection over 64-bit average hashes (aHash).
 *
 * Privacy property: the client computes the hash ON-DEVICE from the photo and
 * sends only these 16 hex characters — the photograph itself never leaves the
 * browser. The server can tell "this device scored the same-looking image
 * repeatedly" without ever seeing the image.
 */

/** Hamming distance between two equal-length hex strings. Pure + tested. */
export function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY
  let distance = 0
  for (let i = 0; i < a.length; i++) {
    const x = Number.parseInt(a[i], 16)
    const y = Number.parseInt(b[i], 16)
    if (Number.isNaN(x) || Number.isNaN(y)) return Number.POSITIVE_INFINITY
    let diff = x ^ y
    while (diff) {
      distance += diff & 1
      diff >>= 1
    }
  }
  return distance
}

export interface PhashVerdict {
  duplicateSuspected: boolean
  nearestDistance: number | null
  comparedAgainst: number
}

/**
 * Decides whether a score event looks like duplicate-photo spam:
 * an identical (distance 0) hash seen `duplicateThreshold` or more times
 * within the window flags the event.
 */
export function evaluatePhash(
  phash: string,
  recentHashes: string[],
  duplicateThreshold = 3,
): PhashVerdict {
  if (recentHashes.length === 0) {
    return { duplicateSuspected: false, nearestDistance: null, comparedAgainst: 0 }
  }
  let identical = 0
  let nearest = Number.POSITIVE_INFINITY
  for (const other of recentHashes) {
    const d = hammingDistanceHex(phash, other)
    if (!Number.isFinite(d)) continue
    if (d < nearest) nearest = d
    if (d === 0) identical += 1
  }
  return {
    duplicateSuspected: identical >= duplicateThreshold,
    nearestDistance: Number.isFinite(nearest) ? nearest : null,
    comparedAgainst: recentHashes.length,
  }
}

/** Validates a client-supplied phash: 16 lowercase/uppercase hex chars. */
export function isValidPhash(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-fA-F]{16}$/.test(value)
}
