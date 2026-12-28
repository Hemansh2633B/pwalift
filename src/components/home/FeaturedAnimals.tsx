import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useDemoData } from '@/state/DemoDataProvider'
import { speciesLabel } from '@/data/lookup'
import { DemoRibbon, SectionHeading } from '@/components/ui/primitives'
import { ROUTES } from '@/config/appConfig'

export function FeaturedAnimals() {
  const { service, revision } = useDemoData()
  const ranked = service.getAnimalRanking()
  const topThree = ranked.slice(0, 3)
  void revision

  return (
    <section aria-labelledby="featured-animals" className="border-y border-line bg-cream-deep/40">
      <div className="mx-auto max-w-shell px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            eyebrow="Featured animals"
            title="Meet the demonstration residents"
            lede="Three fictional animals with seeded priority data. They exist so the ranking and campaign flows are fully exercisable before real shelter data or the prioritization model connect."
          />
          <DemoRibbon />
        </div>

        <div id="featured-animals" className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {topThree.map((entry) => (
            <article key={entry.animal.id} className="group overflow-hidden rounded-lg border border-line bg-paper transition-shadow duration-200 hover:shadow-card">
              <div className="relative aspect-[4/3] overflow-hidden bg-cream-sunk">
                <img
                  src={entry.animal.photo}
                  alt={entry.animal.photoAlt}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
                <span className="absolute left-3 top-3 rounded-full bg-paper/95 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.07em] text-ink-soft shadow-card">
                  Priority position {ranked.indexOf(entry) + 1}
                </span>
              </div>
              <div className="p-5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-xl text-ink">{entry.animal.name}</h3>
                  <span className="text-[13px] text-ink-muted">{speciesLabel(entry.animal.species)} · {entry.animal.ageLabel}</span>
                </div>
                <p className="mt-1 text-[13px] font-medium text-ink-soft">
                  {service.getState().shelters.find((s) => s.id === entry.animal.shelterId)?.name}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink-muted">{entry.animal.bio}</p>
                <dl className="mt-4 grid grid-cols-2 gap-2 text-[13px]">
                  <div className="rounded-md bg-cream-deep/70 px-3 py-2">
                    <dt className="text-ink-faint">Demonstration need</dt>
                    <dd className="font-display text-lg text-ink">{Math.round(entry.components.need)}</dd>
                  </div>
                  <div className="rounded-md bg-cream-deep/70 px-3 py-2">
                    <dt className="text-ink-faint">Fundability (demo)</dt>
                    <dd className="font-display text-lg text-ink">{Math.round(entry.animal.fundabilityDemo)}</dd>
                  </div>
                </dl>
              </div>
            </article>
          ))}
        </div>

        <p className="mt-6 text-sm text-ink-muted">
          Need and fundability values are seeded illustrations, not model outputs.{' '}
          <Link to={ROUTES.shelter} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
            See the full demonstration ranking
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </p>
      </div>
    </section>
  )
}
