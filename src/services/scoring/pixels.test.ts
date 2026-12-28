import { describe, expect, it } from 'vitest'
import { analyzePixels } from '@/services/scoring/pixels'

/** Builds a solid-colour RGBA buffer. */
function solid(width: number, height: number, r: number, g: number, b: number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    px[i * 4] = r
    px[i * 4 + 1] = g
    px[i * 4 + 2] = b
    px[i * 4 + 3] = 255
  }
  return px
}

describe('analyzePixels', () => {
  it('reports zero-variance for a uniform mid-grey image with low sharpness', () => {
    const m = analyzePixels(solid(64, 64, 128, 128, 128), 64, 64)
    expect(m.brightnessMean).toBeCloseTo(128, 0)
    expect(m.contrastStd).toBeCloseTo(0, 1)
    expect(m.sharpness).toBeCloseTo(0, 2)
    expect(m.shadowClipPct).toBe(0)
    expect(m.highlightClipPct).toBe(0)
    expect(m.warmthIndex).toBeCloseTo(0, 2)
  })

  it('measures darkness and shadow clipping on a near-black image', () => {
    const m = analyzePixels(solid(64, 64, 8, 8, 10), 64, 64)
    expect(m.brightnessMean).toBeLessThan(12)
    expect(m.shadowClipPct).toBe(100)
  })

  it('measures highlight clipping on a near-white image', () => {
    const m = analyzePixels(solid(64, 64, 252, 252, 250), 64, 64)
    expect(m.highlightClipPct).toBe(100)
    expect(m.warmthIndex).toBeGreaterThan(0) // slightly warm white
  })

  it('detects strong edges: a checker pattern has high sharpness', () => {
    const w = 64
    const h = 64
    const px = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = ((x >> 2) + (y >> 2)) % 2 === 0 ? 20 : 235
        const i = (y * w + x) * 4
        px[i] = v
        px[i + 1] = v
        px[i + 2] = v
        px[i + 3] = 255
      }
    }
    const m = analyzePixels(px, w, h)
    expect(m.sharpness).toBeGreaterThan(0.8)
    expect(m.contrastStd).toBeGreaterThan(80)
  })

  it('scores a cool image with a negative warmth index', () => {
    const m = analyzePixels(solid(64, 64, 80, 110, 180), 64, 64)
    expect(m.warmthIndex).toBeLessThan(-0.5)
  })

  it('handles empty input without throwing', () => {
    const m = analyzePixels(new Uint8ClampedArray(0), 0, 0)
    expect(m.brightnessMean).toBe(0)
    expect(m.sharpness).toBe(0)
  })
})
