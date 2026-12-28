/**
 * Identifier helpers. Share card ids are short, human-shareable codes
 * (e.g. PWL-7K3M9Q) using an unambiguous alphabet.
 */

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no I, L, O, 0, 1

function randomInt(maxExclusive: number): number {
  const c = globalThis.crypto
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1)
    c.getRandomValues(buf)
    return buf[0] % maxExclusive
  }
  // Test-environment fallback (jsdom). Not used for any security purpose.
  return Math.floor(Math.random() * maxExclusive)
}

function randomCode(length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  }
  return out
}

export function newShareCardId(): string {
  return `PWL-${randomCode(6)}`
}

export function newEntityId(prefix: string): string {
  return `${prefix}_${randomCode(10).toLowerCase()}`
}
