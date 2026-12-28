import { describe, expect, it } from 'vitest'
import { DemoHeuristicScorer, SCORING_WEIGHTS, suggestionsFromMeasurements } from '@/services/scoring/demoScorer'

describe('demonstration scoring engine integrity', () => {
  it('publishes weights that sum to 1', () => {
    const sum = Object.values(SCORING_WEIGHTS).reduce((a, b) => a + b, 0)
    expect(sum).toBeCloseTo(1, 10)
  })

  it('always reports the model as not connected and subject confidence as null', async () => {
    const scorer = new DemoHeuristicScorer()
    const meta = await scorer.metadata()
    expect(meta.status).toBe('unavailable')
    expect(meta.version).toBeNull()
    expect(meta.sha256).toBeNull()
    expect(meta.notes.join(' ')).toMatch(/no trained model artifact/i)
    expect(scorer.kind).toBe('demo-heuristic')
  })

  it('is deterministic: identical measurements produce identical suggestions', () => {
    const input = {
      sharpness: 0.5,
      brightnessMean: 130,
      shadowClipPct: 0,
      highlightClipPct: 0,
      contrastStd: 55,
      centerProminence: 0.6,
      megapixels: 1.2,
      warmthIndex: 0.2,
    }
    const a = suggestionsFromMeasurements(input)
    const b = suggestionsFromMeasurements(input)
    expect(a.map((s) => s.id)).toEqual(b.map((s) => s.id))
    expect(a.map((s) => s.id)).toEqual(['photo-clean'])
  })

  it('suggests brightening for a dark photo', () => {
    const suggestions = suggestionsFromMeasurements({
      sharpness: 0.5,
      brightnessMean: 40,
      shadowClipPct: 18,
      highlightClipPct: 0,
      contrastStd: 30,
      centerProminence: 0.6,
      megapixels: 1.2,
      warmthIndex: 0.2,
    })
    const ids = suggestions.map((s) => s.id)
    expect(ids).toContain('brighten')
    expect(ids).toContain('avoid-backlight')
    const brighten = suggestions.find((s) => s.id === 'brighten')
    expect(brighten?.severity).toBe('high')
  })

  it('suggests focus correction for a blurry photo', () => {
    const suggestions = suggestionsFromMeasurements({
      sharpness: 0.05,
      brightnessMean: 130,
      shadowClipPct: 0,
      highlightClipPct: 0,
      contrastStd: 55,
      centerProminence: 0.6,
      megapixels: 1.2,
      warmthIndex: 0.2,
    })
    expect(suggestions.map((s) => s.id)).toContain('sharpen-focus')
  })

  it('falls back to a positive note when nothing is wrong', () => {
    const suggestions = suggestionsFromMeasurements({
      sharpness: 0.6,
      brightnessMean: 130,
      shadowClipPct: 0,
      highlightClipPct: 0,
      contrastStd: 60,
      centerProminence: 0.8,
      megapixels: 2,
      warmthIndex: 0.3,
    })
    expect(suggestions.map((s) => s.id)).toEqual(['photo-clean'])
  })

  it('labels every result as a demonstration, never a trained-model prediction', async () => {
    const scorer = new DemoHeuristicScorer()
    const meta = await scorer.metadata()
    const scorerAny = scorer as unknown as { engineInfo(): { label: string; kind: string } }
    const info = scorerAny.engineInfo()
    expect(info.kind).toBe('demo-heuristic')
    expect(info.label).toMatch(/demonstration/i)
    expect(meta.notes.join(' ')).toMatch(/demonstration/i)
  })
})
