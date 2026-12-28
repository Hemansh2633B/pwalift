import { newEntityId } from '@/lib/id'
import { sha256Hex } from '@/lib/hash'
import { extractPixels, loadImageFromUrl } from '@/lib/image'
import { MODEL_DISCONNECTED_METADATA } from '@/config/model'
import { analyzePixels } from '@/services/scoring/pixels'
import type {
  EngineInfo,
  FundabilityScorer,
  ModelMetadata,
  PhotoDiagnostic,
  PhotoSuggestion,
  PreparedImage,
  ScoreProgress,
  ScoreResult,
} from '@/services/scoring/types'

/**
 * DEMONSTRATION SCORING ENGINE — rule-based photo diagnostics.
 *
 * Scientific honesty rules this module follows:
 * - It computes REAL, deterministic measurements of the uploaded image.
 * - The composite score is a documented weighted blend of those measurements.
 * - It is NOT a trained model and never claims to be one.
 * - Subject confidence is always null (detection requires the trained model).
 * - Identical input → identical output (no randomness).
 */

const ENGINE_VERSION = '0.1.0'

/** Composite weights. Sum = 1. Published on the About page. */
export const SCORING_WEIGHTS = {
  sharpness: 0.28,
  exposure: 0.2,
  contrast: 0.14,
  subjectProminence: 0.2,
  resolution: 0.08,
  colorBalance: 0.1,
} as const

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const round1 = (n: number) => Math.round(n * 10) / 10

/** Trapezoid curve: 0 below `lo`, 100 above `hi`, linear ramp between. */
function trapezoid(value: number, lo: number, hi: number): number {
  if (value <= lo) return 0
  if (value >= hi) return 100
  return ((value - lo) / (hi - lo)) * 100
}

/** Inverted trapezoid: 100 inside [optLo, optHi], falling outside to `edge`. */
function band(value: number, optLo: number, optHi: number, fallLo: number, fallHi: number): number {
  if (value >= optLo && value <= optHi) return 100
  if (value < optLo) {
    if (value <= fallLo) return 0
    return ((value - fallLo) / (optLo - fallLo)) * 100
  }
  if (value >= fallHi) return 0
  return ((fallHi - value) / (fallHi - optHi)) * 100
}

interface SubscoreResult {
  subscore: number
  valueLabel: string
  summary: string
}

function sharpnessSubscore(m: { sharpness: number }): SubscoreResult {
  const subscore = trapezoid(m.sharpness, 0.18, 0.55)
  return {
    subscore,
    valueLabel: `focus ${Math.round(m.sharpness * 100)} / 100`,
    summary: 'Edge detail measured with a Laplacian variance proxy on a downscaled copy.',
  }
}

function exposureSubscore(m: { brightnessMean: number; shadowClipPct: number; highlightClipPct: number }): SubscoreResult {
  const base = band(m.brightnessMean, 92, 172, 8, 245)
  const clipPenalty = Math.min(38, Math.max(0, m.shadowClipPct - 4) * 5 + Math.max(0, m.highlightClipPct - 4) * 5)
  return {
    subscore: clamp(base - clipPenalty, 0, 100),
    valueLabel: `mean brightness ${Math.round(m.brightnessMean)} · clipped ${round1(m.shadowClipPct + m.highlightClipPct)}%`,
    summary: 'Mean luminance with penalties for crushed shadows and blown highlights.',
  }
}

function contrastSubscore(m: { contrastStd: number }): SubscoreResult {
  return {
    subscore: band(m.contrastStd, 38, 74, 6, 118),
    valueLabel: `tonal spread ${Math.round(m.contrastStd)}`,
    summary: 'Luminance standard deviation across the frame.',
  }
}

function prominenceSubscore(m: { centerProminence: number }): SubscoreResult {
  return {
    subscore: band(m.centerProminence, 0.42, 1, 0.02, 1.01),
    valueLabel: `subject prominence ${Math.round(m.centerProminence * 100)} / 100`,
    summary: 'Centre-versus-edge detail contrast — a framing proxy, not subject detection.',
  }
}

function resolutionSubscore(m: { width: number; height: number }): SubscoreResult {
  const mp = (m.width * m.height) / 1_000_000
  const subscore = m.width < 400 || m.height < 400 ? 25 : trapezoid(mp, 0.25, 1.1)
  return {
    subscore,
    valueLabel: `${m.width}×${m.height} px · ${round1(mp)} MP analysis copy`,
    summary: 'Measured on the on-device downscaled copy; screenshots score lower.',
  }
}

function colorBalanceSubscore(m: { warmthIndex: number }): SubscoreResult {
  // Comfortably warm images score best; strongly cool or extreme casts score low.
  return {
    subscore: band(m.warmthIndex, 0.04, 0.62, -0.55, 1.05),
    valueLabel: `warmth ${Math.round(m.warmthIndex * 100)} / 100`,
    summary: 'Red–blue channel balance. Warm, neutral-cast light reads best for adoption photos.',
  }
}

const verdictFor = (subscore: number): PhotoDiagnostic['verdict'] =>
  subscore >= 70 ? 'good' : subscore >= 45 ? 'fair' : 'poor'

export function suggestionsFromMeasurements(input: {
  sharpness: number
  brightnessMean: number
  shadowClipPct: number
  highlightClipPct: number
  contrastStd: number
  centerProminence: number
  megapixels: number
  warmthIndex: number
}): PhotoSuggestion[] {
  const suggestions: PhotoSuggestion[] = []
  if (input.sharpness < 0.18) {
    suggestions.push({
      id: 'sharpen-focus',
      title: 'Hold steadier and focus on the eyes',
      detail: 'Edge detail is very low, which usually means camera shake or missed focus. Rest your elbows, tap to focus on the animal’s eyes, and take the shot again.',
      severity: 'high',
      relatedDiagnosticId: 'diag_sharpness',
    })
  } else if (input.sharpness < 0.3) {
    suggestions.push({
      id: 'sharpness-fair',
      title: 'Slight softness detected',
      detail: 'The photo is usable but a touch soft. Steadier hands or better light will sharpen it noticeably.',
      severity: 'low',
      relatedDiagnosticId: 'diag_sharpness',
    })
  }
  if (input.brightnessMean < 62) {
    suggestions.push({
      id: 'brighten',
      title: 'Shoot in more light',
      detail: 'The frame is dark. Move the animal toward a window or outdoors in shade — bright, even light reads far better.',
      severity: input.brightnessMean < 50 ? 'high' : 'medium',
      relatedDiagnosticId: 'diag_exposure',
    })
  } else if (input.brightnessMean > 196 || input.highlightClipPct > 8) {
    suggestions.push({
      id: 'reduce-harsh-light',
      title: 'Soften the light',
      detail: 'Bright areas are washing out. Avoid direct midday sun; shoot in open shade or during golden hour.',
      severity: input.highlightClipPct > 16 ? 'high' : 'medium',
      relatedDiagnosticId: 'diag_exposure',
    })
  }
  if (input.shadowClipPct > 10) {
    suggestions.push({
      id: 'avoid-backlight',
      title: 'Turn away from strong backlight',
      detail: 'A large part of this photo is crushed shadow, often caused by shooting into a bright background. Put the light behind you instead.',
      severity: 'medium',
      relatedDiagnosticId: 'diag_exposure',
    })
  }
  if (input.contrastStd < 22) {
    suggestions.push({
      id: 'more-contrast',
      title: 'Find light with direction',
      detail: 'The photo is very flat, typical of dim or overcast rooms. Side light from a window adds depth instantly.',
      severity: 'medium',
      relatedDiagnosticId: 'diag_contrast',
    })
  }
  if (input.centerProminence < 0.32) {
    suggestions.push({
      id: 'frame-subject',
      title: 'Move closer and centre the animal',
      detail: 'The subject does not stand out from the background. Fill more of the frame with the animal at eye level.',
      severity: 'medium',
      relatedDiagnosticId: 'diag_prominence',
    })
  }
  if (input.megapixels < 0.35) {
    suggestions.push({
      id: 'higher-resolution',
      title: 'Use the original photo file',
      detail: 'This image is very small — likely a screenshot or heavily compressed export. The original file will measure much better.',
      severity: 'medium',
      relatedDiagnosticId: 'diag_resolution',
    })
  }
  if (input.warmthIndex < -0.22) {
    suggestions.push({
      id: 'warm-white-balance',
      title: 'Correct the cool colour cast',
      detail: 'The photo leans blue. Shoot near warm indoor light or raise the white balance slightly for a friendlier tone.',
      severity: 'low',
      relatedDiagnosticId: 'diag_color',
    })
  }
  if (suggestions.length === 0) {
    suggestions.push({
      id: 'photo-clean',
      title: 'No structural issues detected',
      detail: 'Focus, exposure, framing and colour all measure well. Late-afternoon window light adds extra warmth if you want to experiment.',
      severity: 'low',
      relatedDiagnosticId: null,
    })
  }
  return suggestions
}

const MEASUREMENT_TEMPLATE = {
  sharpness: 0.5,
  brightnessMean: 130,
  shadowClipPct: 0,
  highlightClipPct: 0,
  contrastStd: 55,
  centerProminence: 0.6,
  megapixels: 1.2,
  warmthIndex: 0.2,
} as const

export class DemoHeuristicScorer implements FundabilityScorer {
  readonly kind = 'demo-heuristic' as const

  private revision: string | null = null

  async metadata(): Promise<ModelMetadata> {
    return {
      status: MODEL_DISCONNECTED_METADATA.status,
      name: MODEL_DISCONNECTED_METADATA.name,
      version: MODEL_DISCONNECTED_METADATA.version,
      sha256: MODEL_DISCONNECTED_METADATA.sha256,
      inputSummary: MODEL_DISCONNECTED_METADATA.inputSummary,
      notes: [...MODEL_DISCONNECTED_METADATA.notes],
    }
  }

  private engineInfo(): EngineInfo {
    return {
      kind: 'demo-heuristic',
      label: 'Rule-based photo diagnostics (demonstration)',
      version: ENGINE_VERSION,
      revision: this.revision ?? 'pending',
      revisionAlgorithm: 'sha256',
    }
  }

  async score(
    image: PreparedImage,
    onProgress?: (progress: ScoreProgress) => void,
    signal?: AbortSignal,
  ): Promise<ScoreResult> {
    const started = performance.now()
    onProgress?.({ phase: 'preparing', label: 'Reading photo on this device', ratio: 0.15 })
    if (signal?.aborted) throw new DOMException('Scoring cancelled', 'AbortError')

    if (!this.revision) {
      const { hex, algorithm } = await sha256Hex(JSON.stringify(SCORING_WEIGHTS))
      this.revision = `${hex.slice(0, 16)}${algorithm === 'sha256' ? '' : '-fnv'}`
    }

    onProgress?.({ phase: 'measuring', label: 'Measuring focus, exposure, framing and colour', ratio: 0.5 })
    const img = await loadImageFromUrl(image.dataUrl)
    const { pixels, width, height } = extractPixels(img, 512)
    const m = analyzePixels(pixels, width, height)
    if (signal?.aborted) throw new DOMException('Scoring cancelled', 'AbortError')

    onProgress?.({ phase: 'composing', label: 'Composing diagnostics and suggestions', ratio: 0.85 })
    const megapixels = (image.width * image.height) / 1_000_000
    const parts: Array<{ id: string; label: string; weight: number; data: SubscoreResult }> = [
      { id: 'diag_sharpness', label: 'Sharpness & focus', weight: SCORING_WEIGHTS.sharpness, data: sharpnessSubscore(m) },
      { id: 'diag_exposure', label: 'Exposure', weight: SCORING_WEIGHTS.exposure, data: exposureSubscore(m) },
      { id: 'diag_contrast', label: 'Contrast', weight: SCORING_WEIGHTS.contrast, data: contrastSubscore(m) },
      { id: 'diag_prominence', label: 'Subject prominence', weight: SCORING_WEIGHTS.subjectProminence, data: prominenceSubscore(m) },
      { id: 'diag_resolution', label: 'Resolution', weight: SCORING_WEIGHTS.resolution, data: resolutionSubscore({ width: image.width, height: image.height }) },
      { id: 'diag_color', label: 'Colour balance', weight: SCORING_WEIGHTS.colorBalance, data: colorBalanceSubscore(m) },
    ]

    const diagnostics: PhotoDiagnostic[] = parts.map((p) => ({
      id: p.id,
      label: p.label,
      summary: p.data.summary,
      valueLabel: p.data.valueLabel,
      subscore: round1(p.data.subscore),
      verdict: verdictFor(p.data.subscore),
      weight: p.weight,
    }))

    const score = clamp(
      parts.reduce((sum, p) => sum + p.weight * p.data.subscore, 0),
      0,
      100,
    )

    const suggestions = suggestionsFromMeasurements({
      ...MEASUREMENT_TEMPLATE,
      sharpness: m.sharpness,
      brightnessMean: m.brightnessMean,
      shadowClipPct: m.shadowClipPct,
      highlightClipPct: m.highlightClipPct,
      contrastStd: m.contrastStd,
      centerProminence: m.centerProminence,
      megapixels,
      warmthIndex: m.warmthIndex,
    })

    onProgress?.({ phase: 'done', label: 'Done', ratio: 1 })

    return {
      id: newEntityId('scr'),
      createdAt: new Date().toISOString(),
      score,
      model: await this.metadata(),
      engine: this.engineInfo(),
      source: 'demonstration-heuristic',
      confidence: {
        kind: 'unavailable',
        label: 'Confidence: not available in demonstration mode',
        detail:
          'Confidence intervals require a calibrated model. The trained Pawlift model is not connected in this deployment, so no confidence is shown rather than a fabricated one.',
        low: null,
        high: null,
      },
      subjectConfidence: null,
      durationMs: Math.round(performance.now() - started),
      diagnostics,
      suggestions,
      measurement: { width: image.width, height: image.height, megapixels },
      disclosure:
        'Demonstration result — rule-based photo diagnostics computed on this device. This is not the trained Pawlift model and not a real fundability prediction.',
    }
  }
}
