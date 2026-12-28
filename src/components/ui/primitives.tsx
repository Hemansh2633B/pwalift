import type { ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

/* ------------------------------------------------------------------ Card */

type CardTone = 'paper' | 'cream' | 'quiet'

const CARD_TONES: Record<CardTone, string> = {
  paper: 'bg-paper border-line',
  cream: 'bg-cream-deep/55 border-line',
  quiet: 'bg-cream-sunk/60 border-line',
}

export function Card({
  tone = 'paper',
  className = '',
  children,
}: {
  tone?: CardTone
  className?: string
  children: ReactNode
}) {
  return <div className={`rounded-lg border ${CARD_TONES[tone]} ${className}`}>{children}</div>
}

/* ----------------------------------------------------------------- Badge */

type BadgeTone = 'neutral' | 'accent' | 'success' | 'warn' | 'muted' | 'outline'

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: 'bg-ink/85 text-cream-soft',
  accent: 'bg-accent text-cream-soft',
  success: 'bg-success-soft text-success border border-success/30',
  warn: 'bg-warn-soft text-warn border border-warn/40',
  muted: 'bg-cream-deep text-ink-soft border border-line-strong',
  outline: 'bg-transparent text-ink-muted border border-line-strong',
}

export function Badge({
  tone = 'muted',
  className = '',
  children,
}: {
  tone?: BadgeTone
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.07em] ${BADGE_TONES[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

/* ------------------------------------------------------- Section heading */

export function SectionHeading({
  eyebrow,
  title,
  lede,
  align = 'left',
  className = '',
}: {
  eyebrow?: string
  title: string
  lede?: string
  align?: 'left' | 'center'
  className?: string
}) {
  return (
    <div className={`${align === 'center' ? 'text-center mx-auto' : ''} max-w-prose ${className}`}>
      {eyebrow ? (
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">{eyebrow}</p>
      ) : null}
      <h2 className="mt-2 font-display text-display-md text-ink">{title}</h2>
      {lede ? <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">{lede}</p> : null}
    </div>
  )
}

/* ------------------------------------------------------------ EmptyState */

export function EmptyState({
  icon,
  title,
  body,
  action,
  className = '',
}: {
  icon: ReactNode
  title: string
  body: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={`flex flex-col items-center rounded-lg border border-dashed border-line-strong bg-cream-deep/40 px-6 py-14 text-center ${className}`}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cream-sunk text-ink-muted" aria-hidden>
        {icon}
      </div>
      <h3 className="mt-4 font-display text-xl text-ink">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-muted">{body}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

/* --------------------------------------------------------------- Spinner */

export function Spinner({ label, className = '' }: { label: string; className?: string }) {
  return (
    <span role="status" className={`inline-flex items-center gap-2 text-sm text-ink-muted ${className}`}>
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {label}
    </span>
  )
}

/* ------------------------------------------------------------ Disclosure */

export function DisclosureNote({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={`flex items-start gap-2 rounded-md border border-warn/40 bg-warn-soft/70 px-3.5 py-2.5 text-[13px] leading-snug text-warn ${className}`}
    >
      {children}
    </p>
  )
}

/* ------------------------------------------------------------ DemoRibbon */

export function DemoRibbon({ label = 'Demonstration data' }: { label?: string }) {
  return (
    <Badge tone="warn">
      {label}
    </Badge>
  )
}
