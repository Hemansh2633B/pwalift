/**
 * On-device perceptual hashing (64-bit average hash, "aHash").
 *
 * Privacy property: the photo itself NEVER leaves the device. Only the 16
 * hex characters of this hash are sent to the backend (POST /score-event) so
 * duplicate-photo spam can be detected without storing or seeing the image.
 */

/** Pure bit-packing step: grayscale means (0–255) → 64-bit aHash hex string. */
export function averageHashFromGray(gray: number[]): string {
  if (gray.length !== 64) throw new Error('aHash requires exactly 64 grayscale samples.')
  const mean = gray.reduce((a, b) => a + b, 0) / gray.length
  let bits = 0n
  for (let i = 0; i < 64; i++) {
    if (gray[i] > mean) bits |= 1n << BigInt(63 - i)
  }
  return bits.toString(16).padStart(16, '0')
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The photo could not be decoded for hashing.'))
    img.src = src
  })
}

/** Computes the aHash of an image data URL entirely on-device. */
export async function perceptualHash(dataUrl: string): Promise<string> {
  const img = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = 8
  canvas.height = 8
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is not available for perceptual hashing.')
  ctx.drawImage(img, 0, 0, 8, 8)
  const { data } = ctx.getImageData(0, 0, 8, 8)
  const gray: number[] = []
  for (let i = 0; i < 64; i++) {
    gray.push(0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2])
  }
  return averageHashFromGray(gray)
}
