import { Camera, Gauge, Share2 } from 'lucide-react'
import { SectionHeading } from '@/components/ui/primitives'

const STEPS = [
  {
    icon: Camera,
    title: 'Photograph an animal',
    body: 'Use your phone or laptop. The photo stays on your device — Pawlift resizes and measures it locally.',
  },
  {
    icon: Gauge,
    title: 'Discover photo-fundability insights',
    body: 'A scored reading of focus, light, framing and colour — plus concrete ways to make the photo stronger.',
  },
  {
    icon: Share2,
    title: 'Share the result to support a shelter',
    body: 'Generate a share card and simulate a boost or sponsor share. Every simulated action lands in a public-style ledger.',
  },
] as const

export function HowItWorks() {
  return (
    <section aria-labelledby="how-it-works" className="mx-auto max-w-shell px-4 py-16 sm:px-6 lg:px-8">
      <SectionHeading
        eyebrow="How it works"
        title="Three steps, no guesswork"
        lede="Pawlift is built around one measurable question — how fundable is this photograph? — and one transparent answer about where support goes."
      />
      <ol id="how-it-works" className="mt-10 grid gap-4 md:grid-cols-3">
        {STEPS.map((step, index) => {
          const Icon = step.icon
          return (
            <li key={step.title}>
              <div className="group h-full rounded-lg border border-line bg-paper p-6 transition-shadow duration-200 hover:shadow-card">
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-md bg-accent-soft text-accent" aria-hidden>
                    <Icon className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <span className="font-display text-3xl text-ink-faint/70" aria-hidden>
                    {String(index + 1).padStart(2, '0')}
                  </span>
                </div>
                <h3 className="mt-5 font-display text-lg text-ink">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{step.body}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
