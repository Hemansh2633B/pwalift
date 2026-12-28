/**
 * Trained-model connection point.
 *
 * The web app never fabricates model outputs. At runtime it tries to fetch
 * `/models/manifest.json`. If the manifest (and therefore the trained artifact)
 * is absent, every consumer receives the "unavailable" metadata below and the
 * application falls back to the clearly-labelled demonstration engine.
 */

export interface ModelManifest {
  format: 'onnx'
  file: string
  version: string
  sha256: string
  input: {
    name: string
    width: number
    height: number
    layout: 'NCHW' | 'NHWC'
    norm:
      | { kind: 'mean-std'; mean: [number, number, number]; std: [number, number, number] }
      | { kind: 'scale'; scale: number }
  }
  output: { name: string | null; index: number; scale: number; offset: number }
  notes?: string[]
}

export const MODEL_MANIFEST_URL = '/models/manifest.json'

export const MODEL_DISCONNECTED_METADATA = {
  status: 'unavailable' as const,
  name: null,
  version: null,
  sha256: null,
  inputSummary: null,
  notes: [
    'No trained model artifact is present in this deployment, so no ML inference runs.',
    'Scores shown in this state come from rule-based photo diagnostics, labelled as a demonstration.',
    'Subject detection requires the trained model, so subject confidence is not available.',
  ],
}

/** Runtime-validates a manifest object. Returns null when malformed. */
export function parseModelManifest(value: unknown): ModelManifest | null {
  if (typeof value !== 'object' || value === null) return null
  const m = value as Record<string, unknown>
  if (m.format !== 'onnx') return null
  if (typeof m.file !== 'string' || !m.file.startsWith('/models/')) return null
  if (typeof m.version !== 'string' || m.version.length === 0) return null
  if (typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(m.sha256)) return null
  const input = m.input as Record<string, unknown> | undefined
  const output = m.output as Record<string, unknown> | undefined
  if (!input || !output) return null
  if (
    typeof input.name !== 'string' ||
    typeof input.width !== 'number' ||
    typeof input.height !== 'number' ||
    (input.layout !== 'NCHW' && input.layout !== 'NHWC')
  ) {
    return null
  }
  const norm = input.norm as Record<string, unknown> | undefined
  if (!norm) return null
  if (
    norm.kind !== 'mean-std' &&
    norm.kind !== 'scale'
  ) {
    return null
  }
  if (norm.kind === 'mean-std') {
    const mean = norm.mean
    const std = norm.std
    if (
      !Array.isArray(mean) ||
      !Array.isArray(std) ||
      mean.length !== 3 ||
      std.length !== 3 ||
      !mean.every((n) => typeof n === 'number') ||
      !std.every((n) => typeof n === 'number')
    ) {
      return null
    }
  } else if (typeof norm.scale !== 'number' || norm.scale <= 0) {
    return null
  }
  if (
    typeof output.index !== 'number' ||
    typeof output.scale !== 'number' ||
    typeof output.offset !== 'number'
  ) {
    return null
  }
  if (output.name !== null && typeof output.name !== 'string') return null
  return value as ModelManifest
}
