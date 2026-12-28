import { MODEL_MANIFEST_URL, parseModelManifest } from '@/config/model'
import type { ModelManifest } from '@/config/model'
import { newEntityId } from '@/lib/id'
import { extractPixels, loadImageFromUrl } from '@/lib/image'
import { analyzePixels } from '@/services/scoring/pixels'
import { suggestionsFromMeasurements } from '@/services/scoring/demoScorer'
import type {
  ConfidenceInfo,
  FundabilityScorer,
  ModelMetadata,
  PreparedImage,
  ScoreProgress,
  ScoreResult,
} from '@/services/scoring/types'

/**
 * Verifies that a model artifact's bytes hash to the manifest's declared
 * SHA-256. Refusing to load on mismatch prevents a swapped or tampered model
 * file from being executed on-device. Pure and testable.
 */
export async function verifyModelArtifact(
  bytes: Uint8Array,
  expectedSha256: string,
  subtle: SubtleCrypto | null | undefined = globalThis.crypto?.subtle,
): Promise<{ ok: boolean; actualSha256: string | null; reason: string | null }> {
  if (!subtle) {
    return {
      ok: false,
      actualSha256: null,
      reason: 'WebCrypto SHA-256 is unavailable in this browser; the model artifact cannot be verified, so it will not be loaded.',
    }
  }
  try {
    const digest = await subtle.digest('SHA-256', bytes as BufferSource)
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
    if (hex.toLowerCase() !== expectedSha256.toLowerCase()) {
      return {
        ok: false,
        actualSha256: hex,
        reason: `Model artifact failed integrity verification: computed SHA-256 ${hex.slice(0, 16)}… does not match the manifest (${expectedSha256.slice(0, 16)}…). The model was NOT loaded.`,
      }
    }
    return { ok: true, actualSha256: hex, reason: null }
  } catch {
    return {
      ok: false,
      actualSha256: null,
      reason: 'The model artifact could not be hashed; the model was NOT loaded.',
    }
  }
}

/**
 * ONNX-backed scorer for the trained Pawlift model.
 *
 * Activation contract (docs/WEB_ARCHITECTURE.md):
 * - `resolveScoringService()` fetches `/models/manifest.json`.
 * - When a valid manifest exists, this scorer lazily imports `onnxruntime-web`
 *   (code-split, so nothing is downloaded in deployments without the model),
 *   verifies the artifact's SHA-256 against the manifest BEFORE executing it,
 *   runs the session fully on-device, and reports metadata straight from the
 *   manifest. Values are never invented here.
 *
 * The Pawpularity model is an ENGAGEMENT proxy. This scorer presents its output
 * as a photo-fundability estimate and the UI keeps the engagement-proxy caveat
 * visible. Confidence stays 'uncalibrated' unless the manifest ships calibration.
 */
export class OnnxModelScorer implements FundabilityScorer {
  readonly kind = 'onnx-model' as const

  private session: import('onnxruntime-web').InferenceSession | null = null

  constructor(private readonly manifest: ModelManifest) {}

  async metadata(): Promise<ModelMetadata> {
    return {
      status: 'connected',
      name: 'Pawlift photo-fundability model (Pawpularity-based)',
      version: this.manifest.version,
      sha256: this.manifest.sha256,
      inputSummary: `${this.manifest.input.width}×${this.manifest.input.height} · ${this.manifest.input.layout} · ${this.manifest.input.norm.kind}`,
      notes: [
        'SHA-256 is as declared in the model manifest; verify it against the training notebook export.',
        'Output is an engagement-proxy estimate, not proof that a photograph causes donations.',
        ...(this.manifest.notes ?? []),
      ],
    }
  }

  private async ensureSession(): Promise<import('onnxruntime-web').InferenceSession> {
    if (this.session) return this.session
    const ort = await import('onnxruntime-web')
    ort.env.wasm.numThreads = 1
    // Integrity gate: fetch the artifact once, verify its SHA-256 against the
    // manifest, and only then execute the exact bytes that were verified.
    const res = await fetch(this.manifest.file, { cache: 'no-store' })
    if (!res.ok) throw new Error(`Model artifact could not be fetched (HTTP ${res.status}); the model was NOT loaded.`)
    const bytes = new Uint8Array(await res.arrayBuffer())
    const verification = await verifyModelArtifact(bytes, this.manifest.sha256)
    if (!verification.ok) {
      throw new Error(verification.reason ?? 'Model artifact failed integrity verification; the model was NOT loaded.')
    }
    this.session = await ort.InferenceSession.create(bytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    })
    return this.session
  }

  async score(
    image: PreparedImage,
    onProgress?: (progress: ScoreProgress) => void,
    signal?: AbortSignal,
  ): Promise<ScoreResult> {
    const started = performance.now()
    onProgress?.({ phase: 'preparing', label: 'Loading model on this device', ratio: 0.2 })
    const ort = await import('onnxruntime-web')
    const session = await this.ensureSession()
    if (signal?.aborted) throw new DOMException('Scoring cancelled', 'AbortError')

    onProgress?.({ phase: 'measuring', label: 'Running on-device model inference', ratio: 0.6 })
    const img = await loadImageFromUrl(image.dataUrl)
    const input = this.manifest.input
    const canvas = document.createElement('canvas')
    canvas.width = input.width
    canvas.height = input.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D unavailable for model preprocessing.')
    ctx.drawImage(img, 0, 0, input.width, input.height)
    const raw = ctx.getImageData(0, 0, input.width, input.height).data

    const size = input.width * input.height
    const tensorData = new Float32Array(input.layout === 'NCHW' ? size * 3 : size * 3)
    const norm = input.norm
    const at = (c: number, i: number): number => raw[i * 4 + c]
    const normalize = (v: number, c: number): number => {
      if (norm.kind === 'mean-std') return (v / 255 - norm.mean[c]) / norm.std[c]
      return (v / 255) * norm.scale
    }
    if (input.layout === 'NCHW') {
      for (let c = 0; c < 3; c++) {
        for (let i = 0; i < size; i++) tensorData[c * size + i] = normalize(at(c, i), c)
      }
    } else {
      for (let i = 0; i < size; i++) {
        for (let c = 0; c < 3; c++) tensorData[i * 3 + c] = normalize(at(c, i), c)
      }
    }
    const shape: number[] = input.layout === 'NCHW' ? [1, 3, input.height, input.width] : [1, input.height, input.width, 3]
    const tensor = new ort.Tensor('float32', tensorData, shape)
    const feeds: Record<string, import('onnxruntime-web').Tensor> = { [input.name]: tensor }
    const output = await session.run(feeds)
    const outputName = this.manifest.output.name ?? session.outputNames[0]
    const result = output[outputName]
    if (!result) throw new Error('Model output missing — check the manifest output name.')
    const rawScore = (result.data as Float32Array)[this.manifest.output.index]
    const score = Math.min(100, Math.max(0, rawScore * this.manifest.output.scale + this.manifest.output.offset))
    if (signal?.aborted) throw new DOMException('Scoring cancelled', 'AbortError')

    // Rule-based diagnostics still run alongside the model so the UI can show
    // transparent, measured explanations plus real improvement suggestions.
    onProgress?.({ phase: 'composing', label: 'Composing diagnostics and suggestions', ratio: 0.85 })
    const { pixels, width, height } = extractPixels(img, 512)
    const m = analyzePixels(pixels, width, height)
    const megapixels = (image.width * image.height) / 1_000_000
    const suggestions = suggestionsFromMeasurements({
      sharpness: m.sharpness,
      brightnessMean: m.brightnessMean,
      shadowClipPct: m.shadowClipPct,
      highlightClipPct: m.highlightClipPct,
      contrastStd: m.contrastStd,
      centerProminence: m.centerProminence,
      megapixels,
      warmthIndex: m.warmthIndex,
    })
    const confidence: ConfidenceInfo = {
      kind: 'uncalibrated',
      label: 'Confidence: uncalibrated',
      detail: 'The model output is a point estimate. No calibration data ships with the manifest, so no interval is shown.',
      low: null,
      high: null,
    }
    onProgress?.({ phase: 'done', label: 'Done', ratio: 1 })

    return {
      id: newEntityId('scr'),
      createdAt: new Date().toISOString(),
      score,
      model: await this.metadata(),
      engine: {
        kind: 'onnx-model',
        label: 'Pawlift ONNX model (on-device)',
        version: this.manifest.version,
        revision: this.manifest.sha256.slice(0, 16),
        revisionAlgorithm: 'sha256',
      },
      source: 'trained-model',
      confidence,
      subjectConfidence: null,
      durationMs: Math.round(performance.now() - started),
      diagnostics: [],
      suggestions,
      measurement: { width: image.width, height: image.height, megapixels },
      disclosure:
        'Trained-model estimate computed on this device (ONNX Runtime Web). The model is an engagement proxy trained on PetFinder.my Pawpularity data — it does not prove that a photograph causes donations.',
    }
  }
}

export interface ScoringServiceResolution {
  scorer: FundabilityScorer
  modelConnected: boolean
  /** Reason shown in the UI when the model is not connected. */
  disconnectedReason: string
}

let cached: Promise<ScoringServiceResolution> | null = null

/** Resolves the active scorer: ONNX when a valid manifest exists, demo otherwise. */
export function resolveScoringService(fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<ScoringServiceResolution> {
  if (!cached) {
    cached = (async () => {
      try {
        const res = await fetchImpl(MODEL_MANIFEST_URL, { cache: 'no-store' })
        if (!res.ok) throw new Error(`manifest ${res.status}`)
        // SPA fallbacks can serve HTML with 200; only parse genuine JSON.
        const contentType = res.headers.get('content-type') ?? ''
        if (!contentType.includes('application/json')) throw new Error('manifest not JSON')
        const json: unknown = await res.json()
        const manifest = parseModelManifest(json)
        if (!manifest) throw new Error('manifest malformed')
        return {
          scorer: new OnnxModelScorer(manifest),
          modelConnected: true,
          disconnectedReason: '',
        } satisfies ScoringServiceResolution
      } catch {
        return {
          scorer: new (await import('@/services/scoring/demoScorer')).DemoHeuristicScorer(),
          modelConnected: false,
          disconnectedReason:
            'No trained model artifact is present in this deployment. Scores come from rule-based photo diagnostics and are labelled as a demonstration.',
        } satisfies ScoringServiceResolution
      }
    })()
  }
  return cached
}
