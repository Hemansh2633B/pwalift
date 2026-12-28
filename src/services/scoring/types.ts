import type { ScoreEngineKind } from '@/types/domain'

/**
 * Scoring contract. Every consumer (UI, share cards, tests) depends only on
 * these interfaces, so the ONNX-backed scorer can replace the demonstration
 * engine without touching any calling code.
 */

export type ResultSource = 'trained-model' | 'demonstration-heuristic' | 'seeded-fixture'

export interface ModelMetadata {
  status: 'connected' | 'unavailable'
  name: string | null
  version: string | null
  /** SHA-256 as declared in the model manifest (never fabricated here). */
  sha256: string | null
  inputSummary: string | null
  notes: string[]
}

export interface EngineInfo {
  kind: ScoreEngineKind
  label: string
  version: string
  /** Real fingerprint of this engine's configuration (weights/thresholds). */
  revision: string
  revisionAlgorithm: 'sha256' | 'fnv1a-64'
}

export interface ConfidenceInfo {
  kind: 'calibrated' | 'uncalibrated' | 'unavailable'
  label: string
  detail: string
  low: number | null
  high: number | null
}

export type DiagnosticVerdict = 'good' | 'fair' | 'poor'

export interface PhotoDiagnostic {
  id: string
  label: string
  /** What was actually measured, in plain language. */
  summary: string
  /** Human-readable measured value, e.g. "1.9 MP" or "mean brightness 132". */
  valueLabel: string
  /** 0–100 subscore produced by a documented mapping curve. */
  subscore: number
  verdict: DiagnosticVerdict
  /** Weight used in the composite score. */
  weight: number
}

export interface PhotoSuggestion {
  id: string
  title: string
  detail: string
  severity: 'low' | 'medium' | 'high'
  relatedDiagnosticId: string | null
}

export interface PreparedImage {
  dataUrl: string
  width: number
  height: number
  originalFileName: string
}

export interface ScoreProgress {
  phase: 'preparing' | 'measuring' | 'composing' | 'done'
  label: string
  ratio: number
}

export interface ScoreResult {
  id: string
  createdAt: string
  /** 0–100 composite. */
  score: number
  model: ModelMetadata
  engine: EngineInfo
  source: ResultSource
  /** Honest confidence information; 'unavailable' in demonstration mode. */
  confidence: ConfidenceInfo
  /** 0–1 subject-detection confidence; null without the trained model. */
  subjectConfidence: number | null
  durationMs: number
  diagnostics: PhotoDiagnostic[]
  suggestions: PhotoSuggestion[]
  measurement: { width: number; height: number; megapixels: number }
  disclosure: string
}

export interface FundabilityScorer {
  readonly kind: ScoreEngineKind
  metadata(): Promise<ModelMetadata>
  score(
    image: PreparedImage,
    onProgress?: (progress: ScoreProgress) => void,
    signal?: AbortSignal,
  ): Promise<ScoreResult>
}
