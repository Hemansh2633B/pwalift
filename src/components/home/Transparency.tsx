import { Cpu, Scale, ReceiptText } from 'lucide-react'
import { SectionHeading } from '@/components/ui/primitives'

const ITEMS = [
  {
    icon: Cpu,
    title: 'On-device photo processing',
    body: 'Photographs are decoded, resized, measured and scored entirely in your browser. Nothing is uploaded for inference; nothing is stored on a server.',
  },
  {
    icon: Scale,
    title: 'Engagement estimates ≠ donations',
    body: 'Photo-fundability scores are estimates of how engaging a photograph may be, based on Pawpularity-style data. They are not predictions that a photo raises money, and Pawlift never claims otherwise.',
  },
  {
    icon: ReceiptText,
    title: 'Simulated fundraising events',
    body: 'Boosts and sponsor shares create clearly labelled, traceable demonstration ledger entries. No payment provider is connected; no money moves; simulated amounts are never shown as funds received.',
  },
] as const

export function Transparency() {
  return (
    <section aria-labelledby="transparency" className="mx-auto max-w-shell px-4 py-16 sm:px-6 lg:px-8">
      <SectionHeading
        eyebrow="Transparency"
        title="What is real, and what is demonstration"
        lede="Pawlift draws a hard line between measured insights, estimated engagement and simulated money. Here is the honest version of each."
      />
      <div id="transparency" className="mt-10 grid gap-4 md:grid-cols-3">
        {ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <div key={item.title} className="h-full rounded-lg border border-line bg-paper p-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-md bg-cream-deep text-ink-soft" aria-hidden>
                <Icon className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <h3 className="mt-5 font-display text-lg text-ink">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{item.body}</p>
            </div>
          )
        })}
      </div>
    </section>
  )
}
