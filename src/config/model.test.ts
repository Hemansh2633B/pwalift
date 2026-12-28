import { describe, expect, it } from 'vitest'
import { parseModelManifest } from '@/config/model'

const VALID = {
  format: 'onnx',
  file: '/models/pawlift-fundability.onnx',
  version: '1.0.0',
  sha256: 'a'.repeat(64),
  input: {
    name: 'input',
    width: 224,
    height: 224,
    layout: 'NCHW',
    norm: { kind: 'mean-std', mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] },
  },
  output: { name: null, index: 0, scale: 1, offset: 0 },
}

describe('model manifest validation', () => {
  it('accepts a well-formed manifest', () => {
    expect(parseModelManifest(VALID)).not.toBeNull()
  })

  it('rejects malformed or incomplete manifests', () => {
    expect(parseModelManifest(null)).toBeNull()
    expect(parseModelManifest('nope')).toBeNull()
    expect(parseModelManifest({ ...VALID, format: 'tflite' })).toBeNull()
    expect(parseModelManifest({ ...VALID, sha256: 'short' })).toBeNull()
    expect(parseModelManifest({ ...VALID, file: 'https://cdn.example.com/model.onnx' })).toBeNull()
    expect(parseModelManifest({ ...VALID, input: { ...VALID.input, layout: 'CHWN' } })).toBeNull()
    expect(parseModelManifest({ ...VALID, input: { ...VALID.input, norm: { kind: 'bogus' } } })).toBeNull()
  })
})
