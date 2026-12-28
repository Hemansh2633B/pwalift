import { motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, CircleHelp, Info } from 'lucide-react'
import type { ScoreResult } from '@/services/scoring/types'
import { Badge } from '@/components/ui/primitives'

const VERDICT_COLORS = {
  good: 'bg-success',
  fair: 'bg-warn',
  poor: 'bg-accent',
} as const

const VERDICT_ICONS = {
  good: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />,
  fair: <Info className="h-3.5 w-3.5" aria-hidden />,
  poor: <AlertTriangle className="h-3.5 w-3.5" aria-hidden />,
} as const

export function ScoreDial({ score, isDemonstration }: { score: number; isDemonstration: boolean }) {
  const rounded = Math.round(score)
  const circumference = 2 * Math.PI * 52
  const filled = (score / 100) * circumference
  return (
    <div className="flex items-center gap-5">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="60" cy="60" r="52" fill="none" stroke="#E2D9C8" strokeWidth="10" />
          <motion.circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            stroke={isDemonstration ? '#9C3B2E' : '#336B4E'}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: circumference - filled }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-4xl text-ink [font-variant-numeric:tabular-nums]">{rounded}</span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint">/ 100</span>
        </div>
      </div>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Fundability estimate</p>
        <p className="mt-1 font-display text-2xl text-ink">
          {isDemonstration ? 'Demonstration heuristic' : 'Trained model'}
        </p>
        <p className="mt-1.5 max-w-[26ch] text-[13px] leading-snug text-ink-muted">
          {isDemonstration
            ? 'Computed by rule-based photo diagnostics on this device.'
            : 'Computed by the trained ONNX model on this device.'}
        </p>
      </div>
    </div>
  )
}

export function ModelStatusBar({ result, disconnectedReason }: { result: ScoreResult; disconnectedReason: string }) {
  if (result.source !== 'trained-model') {
    return (
      <div className="flex items-start gap-3 rounded-md border border-warn/40 bg-warn-soft/70 px-4 py-3 text-sm text-warn">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold">Model not connected — this is a demonstration result.</p>
          <p className="mt-0.5 leading-snug text-warn/90">{disconnectedReason || result.disclosure}</p>
        </div>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-3 rounded-md border border-success/30 bg-success-soft/70 px-4 py-3 text-sm text-success">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>
        <p className="font-semibold">Trained model connected — inference ran on this device.</p>
        <p className="mt-0.5 leading-snug text-success/90">{result.disclosure}</p>
      </div>
    </div>
  )
}

export function DiagnosticsList({ result }: { result: ScoreResult }) {
  if (result.diagnostics.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        The trained model provides the composite estimate; detailed subscores for this model configuration are not
        available.
      </p>
    )
  }
  return (
    <ul className="space-y-3">
      {result.diagnostics.map((d) => (
        <li key={d.id} className="rounded-md border border-line bg-paper p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-medium text-ink">{d.label}</p>
            <span className="text-[13px] text-ink-muted [font-variant-numeric:tabular-nums]">{d.valueLabel}</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-cream-sunk" role="presentation">
            <motion.div
              className={`h-full rounded-full ${VERDICT_COLORS[d.verdict]}`}
              initial={{ width: 0 }}
              animate={{ width: `${d.subscore}%` }}
              transition={{ duration: 0.7, ease: 'easeOut' }}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-faint">
            <span className="inline-flex items-center gap-1">
              {VERDICT_ICONS[d.verdict]}
              {d.summary}
            </span>
            <span className="inline-flex items-center gap-1.5 [font-variant-numeric:tabular-nums]">
              <Badge tone="muted">{d.verdict}</Badge>
              weight {Math.round(d.weight * 100)}%
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function SuggestionsList({ result }: { result: ScoreResult }) {
  return (
    <ul className="space-y-3">
      {result.suggestions.map((s) => (
        <li key={s.id} className="flex gap-3 rounded-md border border-line bg-paper p-4">
          <span
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
              s.severity === 'high' ? 'bg-accent-soft text-accent' : s.severity === 'medium' ? 'bg-warn-soft text-warn' : 'bg-success-soft text-success'
            }`}
            aria-hidden
          >
            <CircleHelp className="h-4 w-4" />
          </span>
          <div>
            <p className="font-medium text-ink">{s.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">{s.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function ConfidencePanel({ result }: { result: ScoreResult }) {
  const c = result.confidence
  return (
    <div className="rounded-md border border-line bg-cream-deep/60 p-4 text-sm">
      <p className="font-medium text-ink">{c.label}</p>
      <p className="mt-1 leading-snug text-ink-muted">{c.detail}</p>
      <p className="mt-2 text-xs text-ink-faint">
        Subject detection confidence: {result.subjectConfidence === null ? 'not available (requires the trained model)' : `${Math.round(result.subjectConfidence * 100)}%`}
      </p>
    </div>
  )
}
