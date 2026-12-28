import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cpu, ExternalLink, FlaskConical, Lock, ScrollText, ShieldCheck } from 'lucide-react'
import { APP_VERSION, LINKS } from '@/config/appConfig'
import { SCORING_WEIGHTS } from '@/services/scoring/demoScorer'
import { resolveScoringService } from '@/services/scoring/index'
import type { ModelMetadata } from '@/services/scoring/types'
import { Badge, Card, SectionHeading } from '@/components/ui/primitives'
import { DocumentTitle } from '@/components/layout/DocumentTitle'

const SECTIONS = [
  { id: 'what', label: 'What Pawlift does' },
  { id: 'model', label: 'The photo-fundability model' },
  { id: 'pawpularity', label: 'The role of Pawpularity data' },
  { id: 'ranking', label: 'How shelter ranking works' },
  { id: 'synthetic', label: 'Synthetic donation data' },
  { id: 'abuse', label: 'Abuse prevention' },
  { id: 'on-device', label: 'On-device inference' },
  { id: 'model-version', label: 'Model version & SHA-256' },
  { id: 'notebook', label: 'Competition notebook' },
  { id: 'repository', label: 'Repository' },
] as const

export default function AboutPage() {
  const [modelMetadata, setModelMetadata] = useState<ModelMetadata | null>(null)

  useEffect(() => {
    let cancelled = false
    resolveScoringService()
      .then((r) => {
        if (!cancelled) void r.scorer.metadata().then((m) => !cancelled && setModelMetadata(m))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="mx-auto max-w-shell px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <DocumentTitle title="About & methodology" />

      <header className="max-w-prose">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">About &amp; methodology</p>
        <h1 className="mt-2 font-display text-display-lg text-ink">How Pawlift works, honestly</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          A competition prototype lives or dies by trust. This page documents exactly what is measured, what is
          estimated, what is simulated, and what is simply not connected yet.
        </p>
      </header>

      <nav aria-label="Methodology sections" className="mt-6 flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="rounded-full border border-line-strong bg-paper px-3 py-1 text-[13px] font-medium text-ink-soft transition-colors hover:border-ink-faint hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            {s.label}
          </a>
        ))}
      </nav>

      <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="max-w-prose space-y-12">
          <Section id="what" title="What Pawlift does">
            <p>
              Pawlift is an ML-powered digital fundraising platform concept for animal shelters, individual rescuers
              and pet owners. A visitor uploads or photographs an animal; the browser analyses the photo and produces a{' '}
              <strong className="font-semibold text-ink">photo-fundability estimate</strong> with concrete improvement
              suggestions; a transparent ranking mechanism chooses which shelter a share supports; and the visitor can
              generate a share card and simulate boosts or sponsor-backed actions, all recorded in a traceable ledger.
            </p>
            <p>
              This build is <strong className="font-semibold text-ink">Phase 1</strong> (version {APP_VERSION}): the full
              product experience with demonstration data and simulation only. No payments, transfers or real sponsor
              payouts exist.
            </p>
          </Section>

          <Section id="model" title="How the photo-fundability model works">
            <p>
              The intended production scorer is a vision model trained on the PetFinder.my Pawpularity dataset
              (competition: AI Fur Good), exported to ONNX and executed in the browser via ONNX Runtime Web. Its output
              — an engagement-style 1–100 estimate — is presented as a photo-fundability estimate and is explicitly an{' '}
              <strong className="font-semibold text-ink">engagement proxy</strong>.
            </p>
            <p>
              In this deployment the trained artifact is <Badge tone="warn">Not connected</Badge>, so scoring falls back
              to a rule-based demonstration engine that measures real properties of the image — sharpness (Laplacian
              variance), exposure (mean luminance plus clipping), contrast (luminance standard deviation), subject
              prominence (centre-vs-edge detail contrast), resolution and colour balance — and blends them with these
              published weights:
            </p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {Object.entries(SCORING_WEIGHTS).map(([key, weight]) => (
                <li key={key} className="flex items-center justify-between rounded-md bg-cream-deep/50 px-3 py-2">
                  <span className="font-medium text-ink">{key}</span>
                  <span className="font-display [font-variant-numeric:tabular-nums]">{Math.round(weight * 100)}%</span>
                </li>
              ))}
            </ul>
            <p>
              The engine's configuration is fingerprinted (SHA-256, shown on every result) so results stay reproducible
              and auditable. It is not a trained model and never claims to be one.
            </p>
          </Section>

          <Section id="pawpularity" title="The role of Pawpularity data">
            <p>
              PetFinder.my's Pawpularity dataset scores pet photos 1–100 on predicted engagement. That is exactly what
              it is: an engagement proxy derived from human attention patterns. Pawlift treats it as a useful signal
              for making shelter photos stronger — and nothing more.
            </p>
            <p>
              A higher engagement estimate does <em>not</em> prove that a photograph causes donations. Pawlift's copy,
              cards and results consistently use “estimate” language and never claim donation causality.
            </p>
          </Section>

          <Section id="ranking" title="How shelter ranking works">
            <p>
              Boosts default to the top-ranked shelter under a published, deterministic formula over the demonstration
              data set (45% mean need, 15% mean fundability gap, 25% spotlight fairness, 15% recent support deficit —
              full terms on the{' '}
              <Link to="/shelter" className="font-medium text-accent hover:underline">shelter desk</Link>). Fairness
              prevents one shelter from absorbing all attention; the support-deficit term spreads simulated funds.
            </p>
            <p>
              These are hand-designed heuristics over seeded, fictional data — labelled “Model B” in the roadmap. When a
              real prioritization model connects, this formula becomes its documented, auditable predecessor.
            </p>
          </Section>

          <Section id="synthetic" title="Synthetic donation data disclosure">
            <p>
              There is no real donation data in Pawlift. Ledger amounts, sponsor budgets and impact statistics are
              synthetic demonstration values created by actions you perform in the app. If real fundraising observations
              ever become available, the data-service interface is designed to swap them in — until then, every
              monetary figure is labelled <strong className="font-semibold text-ink">simulated</strong>.
            </p>
            <p>
              Animal and shelter entities are fictional, with AI-generated portraits. They are never presented as
              verified real organizations.
            </p>
          </Section>

          <Section id="abuse" title="Abuse prevention">
            <p>
              Simulation boundaries double as the abuse-prevention story for later phases: rate-limiting hooks live in
              the data service (one featured animal at a time, fixed sponsor budget, capped card storage), payment
              actions are impossible by construction in Phase 1, and every ledger entry records its payer label and
              status so an authorized organization can later audit real transactions. Rejected actions remain visible
              instead of disappearing.
            </p>
          </Section>

          <Section id="on-device" title="On-device inference">
            <p>
              Photographs are decoded, resized and scored inside your browser tab. Model weights, when connected, are
              fetched like any static asset and executed by ONNX Runtime Web's WebAssembly backend. No photo, original
              or downscaled, is uploaded to any server for inference or storage. The share card is rendered from the
              downscaled local copy with the Canvas API.
            </p>
          </Section>

          <Section id="model-version" title="Model version and SHA-256">
            <Card tone="cream" className="p-5">
              {modelMetadata === null ? (
                <p className="text-sm text-ink-muted">Checking for a connected model…</p>
              ) : modelMetadata.status === 'connected' ? (
                <dl className="space-y-2 text-sm">
                  <MetaTerm term="Model">{modelMetadata.name}</MetaTerm>
                  <MetaTerm term="Version">{modelMetadata.version}</MetaTerm>
                  <MetaTerm term="SHA-256 (as declared in manifest)">{modelMetadata.sha256}</MetaTerm>
                  <MetaTerm term="Input">{modelMetadata.inputSummary}</MetaTerm>
                </dl>
              ) : (
                <div>
                  <p className="flex items-center gap-2 font-display text-lg text-ink">
                    <Lock className="h-4 w-4 text-ink-faint" aria-hidden />
                    Not connected
                  </p>
                  <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-muted">
                    {modelMetadata.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs text-ink-faint">
                    Integration point: <code className="text-ink-soft">public/models/manifest.json</code> (see the
                    repository's <code className="text-ink-soft">public/models/README.md</code>).
                  </p>
                </div>
              )}
            </Card>
          </Section>

          <Section id="notebook" title="Competition notebook">
            <p>
              The Kaggle training notebook for the photo-fundability model will be linked here once it is published.
            </p>
            <p className="mt-3 inline-flex items-center gap-2 rounded-md border border-dashed border-line-strong bg-cream-deep/40 px-3.5 py-2.5 text-[13px] text-ink-muted">
              <FlaskConical className="h-4 w-4 text-ink-faint" aria-hidden />
              Notebook link placeholder — added after the Kaggle notebook is submitted (Phase 2).
            </p>
          </Section>

          <Section id="repository" title="Repository">
            <p>
              The full source of this prototype, including tests and documentation:
            </p>
            <a
              href={LINKS.repository}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-2 rounded-md border border-line-strong bg-paper px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink-faint focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <ScrollText className="h-4 w-4 text-ink-faint" aria-hidden />
              github.com/Hemansh2633B/pwalift
              <ExternalLink className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
            </a>
          </Section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card tone="cream" className="p-5">
            <h2 className="flex items-center gap-2 font-display text-lg text-ink">
              <ShieldCheck className="h-4 w-4 text-success" aria-hidden />
              Integrity snapshot
            </h2>
            <ul className="mt-3 space-y-2.5 text-[13px] leading-snug text-ink-soft">
              <li className="flex gap-2"><Badge tone="success">Real</Badge> On-device photo measurements & diagnostics</li>
              <li className="flex gap-2"><Badge tone="warn">Estimate</Badge> Fundability score (engagement proxy)</li>
              <li className="flex gap-2"><Badge tone="warn">Simulated</Badge> All ledger amounts & sponsor budget</li>
              <li className="flex gap-2"><Badge tone="muted">Fictional</Badge> Shelters, animals, sponsor</li>
              <li className="flex gap-2"><Badge tone="muted">Missing</Badge> Trained model, payments, notebook link</li>
            </ul>
          </Card>
          <Card tone="cream" className="p-5">
            <h2 className="flex items-center gap-2 font-display text-lg text-ink">
              <Cpu className="h-4 w-4 text-ink-faint" aria-hidden />
              Privacy in one line
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
              Your photo never leaves this device — not for inference, not for storage, not for the share card.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <SectionHeading title={title} />
      <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-ink-muted">{children}</div>
    </section>
  )
}

function MetaTerm({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line/70 pb-2 last:border-0">
      <dt className="text-[13px] font-medium text-ink-muted">{term}</dt>
      <dd className="break-all text-right font-mono text-[13px] text-ink">{children}</dd>
    </div>
  )
}
