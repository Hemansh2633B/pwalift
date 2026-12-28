/**
 * Pure pixel measurements. No DOM, no network — fully unit-testable.
 *
 * These are honest, deterministic image measurements used by the demonstration
 * engine. They are NOT model outputs and are always labelled as such in the UI.
 */

export interface RawMeasurements {
  width: number
  height: number
  /** Mean luminance 0–255. */
  brightnessMean: number
  /** Luminance standard deviation. */
  contrastStd: number
  /** % of pixels below luminance 12. */
  shadowClipPct: number
  /** % of pixels above luminance 243. */
  highlightClipPct: number
  /** 0–1 normalized Laplacian variance (focus/sharpness proxy). */
  sharpness: number
  /** (meanR − meanB) / 80, clamped to −1..1. Positive = warm. */
  warmthIndex: number
  /** 0–1 subject-prominence proxy: how distinct the centre block is from edges. */
  centerProminence: number
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

export function analyzePixels(pixels: Uint8ClampedArray, width: number, height: number): RawMeasurements {
  const n = width * height
  if (n === 0) {
    return {
      width,
      height,
      brightnessMean: 0,
      contrastStd: 0,
      shadowClipPct: 0,
      highlightClipPct: 0,
      sharpness: 0,
      warmthIndex: 0,
      centerProminence: 0,
    }
  }

  // Grayscale luminance buffer
  const gray = new Float32Array(n)
  let sumR = 0
  let sumB = 0
  let sumL = 0
  let shadows = 0
  let highlights = 0
  for (let i = 0; i < n; i++) {
    const r = pixels[i * 4]
    const g = pixels[i * 4 + 1]
    const b = pixels[i * 4 + 2]
    // Rec. 709 luma
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    gray[i] = l
    sumR += r
    sumB += b
    sumL += l
    if (l < 12) shadows += 1
    if (l > 243) highlights += 1
  }
  const brightnessMean = sumL / n
  const contrastStd = Math.sqrt(gray.reduce((acc, l) => acc + (l - brightnessMean) ** 2, 0) / n)

  // Laplacian variance over interior pixels (sharpness proxy)
  let lapSum = 0
  let lapSumSq = 0
  let lapCount = 0
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      const lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width]
      lapSum += lap
      lapSumSq += lap * lap
      lapCount += 1
    }
  }
  const lapMean = lapCount > 0 ? lapSum / lapCount : 0
  const lapVar = lapCount > 0 ? lapSumSq / lapCount - lapMean * lapMean : 0
  const sharpness = clamp(Math.sqrt(Math.max(0, lapVar)) / 42, 0, 1)

  // Warmth from red–blue balance
  const warmthIndex = clamp((sumR / n - sumB / n) / 80, -1, 1)

  // Subject prominence: 3×3 grid stddev, centre vs edge blocks
  const blockStd = (bx: number, by: number, bw: number, bh: number): number => {
    let s = 0
    let s2 = 0
    let c = 0
    for (let y = by; y < by + bh && y < height; y++) {
      for (let x = bx; x < bx + bw && x < width; x++) {
        const l = gray[y * width + x]
        s += l
        s2 += l * l
        c += 1
      }
    }
    if (c === 0) return 0
    const mean = s / c
    return Math.sqrt(Math.max(0, s2 / c - mean * mean))
  }
  const bw = Math.floor(width / 3)
  const bh = Math.floor(height / 3)
  const centerStd = blockStd(bw, bh, bw, bh)
  const edgeBlocks = [
    blockStd(0, 0, bw, bh),
    blockStd(width - bw, 0, bw, bh),
    blockStd(0, height - bh, bw, bh),
    blockStd(width - bw, height - bh, bw, bh),
  ]
  const edgeStd = edgeBlocks.reduce((a, b) => a + b, 0) / edgeBlocks.length
  const centerProminence = clamp((centerStd - edgeStd) / 60 + 0.5, 0, 1)

  return {
    width,
    height,
    brightnessMean,
    contrastStd,
    shadowClipPct: (shadows / n) * 100,
    highlightClipPct: (highlights / n) * 100,
    sharpness,
    warmthIndex,
    centerProminence,
  }
}
