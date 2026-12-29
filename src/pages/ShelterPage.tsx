import { useMemo } from 'react'
import { CalendarCheck, HandHeart, Info, Sparkles, Trophy } from 'lucide-react'
import { useDemoData } from '@/state/DemoDataProvider'
import type { Animal } from '@/types/domain'
import { speciesLabel } from '@/data/lookup'
import { formatDate, formatRelative, formatUsd } from '@/lib/format'
import { Badge, DemoRibbon, DisclosureNote, SectionHeading } from '@/components/ui/primitives'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/toast'
import { Modal } from '@/components/ui/Modal'
import { useState } from 'react'
import { DocumentTitle } from '@/components/layout/DocumentTitle'
import { STATUS_LABELS, StatusBadge, TYPE_LABELS, entryDestinationLabel } from '@/components/ledger/LedgerPieces'
import { Link } from 'react-router-dom'
import { ROUTES } from '@/config/appConfig'
import { AnimalEditor } from '@/components/shelter/AnimalEditor'
import { PencilLine, Plus } from 'lucide-react'

export default function ShelterPage() {
  const { service, stats, revision } = useDemoData()
  const { showToast } = useToast()
  const [confirmTarget, setConfirmTarget] = useState<{ id: string; name: string } | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<Animal | null>(null)

  const state = useMemo(() => service.getState(), [service, revision])
  const shelterRanking = useMemo(() => service.getShelterRanking(), [service, revision])
  const animalRanking = useMemo(() => service.getAnimalRanking(), [service, revision])
  const featured = state.featuredAnimalId
    ? state.animals.find((a) => a.id === state.featuredAnimalId) ?? null
    : null
  const featuredSinceLabel = state.featuredSince ? formatRelative(state.featuredSince) : null

  const recentEvents = useMemo(() => service.filterLedger('all').slice(0, 8), [service, revision])
  const historyByShelter = useMemo(
    () =>
      shelterRanking.map((r) => ({
        shelter: r.shelter,
        entries: service
          .filterLedger('all')
          .filter((e) => e.status === 'simulated' && e.destination.kind === 'shelter' && e.destination.shelterId === r.shelter.id),
      })),
    [service, shelterRanking, revision],
  )

  const setFeatured = async (animalId: string, animalName: string) => {
    await service.setFeaturedAnimal(animalId)
    setConfirmTarget(null)
    showToast({
      kind: 'success',
      title: `${animalName} is this week's featured animal`,
      detail: 'Exactly one animal is featured at a time. Rankings recalculate immediately.',
    })
  }

  return (
    <div className="mx-auto max-w-shell px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <DocumentTitle title="Shelter desk" />

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-prose">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Shelter desk</p>
          <h1 className="mt-2 font-display text-display-lg text-ink">Demonstration shelter operations</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
            A working view of the ranking mechanism, campaign selection and simulated fundraising history — the same
            surfaces shelters would use with real data once integrations exist.
          </p>
        </div>
        <DemoRibbon label="Seeded demonstration data" />
      </header>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <OverviewCard label="Animals in demonstration care" value={String(state.animals.length)} hint="Across 3 fictional shelters" />
        <OverviewCard
          label="Featured animal"
          value={featured ? featured.name : 'Not set'}
          hint={featuredSinceLabel ? `Set ${featuredSinceLabel}` : 'Choose one below'}
        />
        <OverviewCard label="Sponsor budget remaining" value={formatUsd(state.sponsor.budgetRemainingUsd)} hint={`of ${formatUsd(state.sponsor.budgetStartUsd)} demonstration budget`} />
        <OverviewCard label="Simulated support (14 days)" value={formatUsd(stats.totalSimulatedUsd)} hint="Ledger-derived, not real money" />
      </div>

      <DisclosureNote className="mt-6">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          All rankings below are demonstration results from documented, deterministic heuristics over seeded data. They
          are not outputs of a trained prioritization model (“Model B”), which is not connected in Phase 1.
        </span>
      </DisclosureNote>

      {/* Weekly campaign / featured animal */}
      <section aria-labelledby="weekly-campaign" className="mt-12">
        <SectionHeading
          eyebrow="Weekly campaign"
          title="Featured animal selection"
          lede="Exactly one animal is featured at a time. Featuring boosts that animal's priority, feeds the fairness term of the shelter ranking, and anchors the week's campaign."
        />
        <div id="weekly-campaign" className="mt-6 grid gap-5 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <div className="overflow-hidden rounded-lg border border-line bg-paper">
            {featured ? (
              <>
                <div className="relative aspect-[4/3] bg-cream-sunk">
                  <img src={featured.photo} alt={featured.photoAlt} className="h-full w-full object-cover" />
                  <span className="absolute left-3 top-3">
                    <Badge tone="accent">
                      <Trophy className="mr-1 h-3 w-3" aria-hidden />
                      Featured now
                    </Badge>
                  </span>
                </div>
                <div className="p-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-xl text-ink">{featured.name}</h3>
                    <span className="text-[13px] text-ink-muted">{speciesLabel(featured.species)} · {featured.ageLabel}</span>
                  </div>
                  <p className="mt-1 text-[13px] font-medium text-ink-soft">
                    {state.shelters.find((s) => s.id === featured.shelterId)?.name}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">{featured.bio}</p>
                  <p className="mt-4 text-xs text-ink-faint">Featured {featuredSinceLabel ?? '—'} · set from the ranking table.</p>
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center px-6 py-14 text-center">
                <CalendarCheck className="h-8 w-8 text-ink-faint" aria-hidden />
                <h3 className="mt-3 font-display text-lg text-ink">No featured animal yet</h3>
                <p className="mt-1.5 max-w-xs text-sm text-ink-muted">
                  Pick one from the ranking table to anchor this week's demonstration campaign.
                </p>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-lg border border-line bg-paper">
            <div className="border-b border-line px-5 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-ink">Animal ranking — demonstration priority</h3>
                  <p className="mt-1 text-xs text-ink-faint">
                    55% need + 20% fundability gap + 15% featured bonus + 10% care tenure · recompute instantly
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => {
                    setEditTarget(null)
                    setEditorOpen(true)
                  }}
                >
                  <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                  Add animal
                </Button>
              </div>
            </div>
            <table className="w-full text-left">
              <caption className="sr-only">Demonstration animal ranking with priority components</caption>
              <thead>
                <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                  <th scope="col" className="px-5 py-2.5">#</th>
                  <th scope="col" className="px-5 py-2.5">Animal</th>
                  <th scope="col" className="px-5 py-2.5">Need</th>
                  <th scope="col" className="px-5 py-2.5">Fundability (demo)</th>
                  <th scope="col" className="px-5 py-2.5">Priority</th>
                  <th scope="col" className="px-5 py-2.5"><span className="sr-only">Feature this animal</span></th>
                </tr>
              </thead>
              <tbody>
                {animalRanking.map((entry, idx) => (
                  <tr key={entry.animal.id} className={`border-b border-line/70 last:border-0 ${entry.featured ? 'bg-accent-wash/60' : ''}`}>
                    <td className="px-5 py-3 text-[13px] text-ink-faint [font-variant-numeric:tabular-nums]">{idx + 1}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <img src={entry.animal.photo} alt="" className="h-9 w-9 rounded-sm border border-line object-cover" aria-hidden />
                        <div>
                          <span className="text-sm font-medium text-ink">{entry.animal.name}</span>
                          <span className="block text-xs text-ink-faint">
                            {speciesLabel(entry.animal.species)} · {entry.animal.ageLabel}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-[13px] text-ink-soft [font-variant-numeric:tabular-nums]">{entry.components.need}</td>
                    <td className="px-5 py-3 text-[13px] text-ink-soft [font-variant-numeric:tabular-nums]">{entry.animal.fundabilityDemo}</td>
                    <td className="px-5 py-3">
                      <span className="font-display text-[17px] text-ink [font-variant-numeric:tabular-nums]">{entry.priority}</span>
                      {entry.featured && <Badge tone="accent" className="ml-2">Featured</Badge>}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditTarget(entry.animal)
                            setEditorOpen(true)
                          }}
                        >
                          <PencilLine className="mr-1.5 h-4 w-4" aria-hidden />
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant={entry.featured ? 'ghost' : 'subtle'}
                          disabled={entry.featured}
                          onClick={() => setConfirmTarget({ id: entry.animal.id, name: entry.animal.name })}
                        >
                          {entry.featured ? 'Current pick' : 'Set as featured'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Shelter ranking */}
      <section aria-labelledby="shelter-ranking" className="mt-14">
        <SectionHeading
          eyebrow="Transparent ranking"
          title="How shelters are ordered"
          lede="This is the mechanism that selects where a visitor's boost is directed. Every term is published; nothing is hidden or arbitrary."
        />
        <div id="shelter-ranking" className="mt-6 space-y-4">
          {shelterRanking.map((r) => (
            <div key={r.shelter.id} className="rounded-lg border border-line bg-paper p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-md bg-cream-deep font-display text-lg text-ink" aria-hidden>
                    {r.shelter.monogram}
                  </span>
                  <div>
                    <h3 className="font-display text-lg text-ink">
                      <span className="mr-2 text-ink-faint">#{r.rank}</span>
                      {r.shelter.name}
                    </h3>
                    <p className="text-[13px] text-ink-muted">{r.shelter.city}, {r.shelter.region} · {r.shelter.focus}</p>
                    <p className="mt-1 text-xs text-ink-faint">Fictional demonstration shelter · {r.shelter.intakeNote}</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-display text-3xl text-ink [font-variant-numeric:tabular-nums]">{r.score}</span>
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">demo rank score</span>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
                <Term term="Need" value={r.components.need} weight="45%" />
                <Term term="Fundability" value={r.components.fundability} weight="15%" />
                <Term term="Fairness" value={r.components.fairness} weight="25%" />
                <Term term="Support deficit" value={r.components.supportDeficit} weight="15%" />
              </dl>
            </div>
          ))}
        </div>
      </section>

      {/* Fundraising history + recent events */}
      <section aria-labelledby="history" className="mt-14 grid gap-6 lg:grid-cols-2 lg:items-start">
        <div>
          <SectionHeading
            eyebrow="Fundraising history"
            title="Simulated allocations by shelter"
            lede="Derived only from ledger entries created in this application. Empty when nothing has been simulated yet."
          />
          <div id="history" className="mt-6 space-y-3">
            {historyByShelter.map((row) => {
              const total = row.entries.reduce((sum, e) => sum + e.amountUsd, 0)
              return (
                <div key={row.shelter.id} className="rounded-lg border border-line bg-paper p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-ink">{row.shelter.name}</span>
                    <span className="font-display text-lg text-ink [font-variant-numeric:tabular-nums]">{formatUsd(total)}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-faint">
                    {row.entries.length} simulated {row.entries.length === 1 ? 'entry' : 'entries'} · last{' '}
                    {row.entries[0] ? formatDate(row.entries[0].createdAt) : '—'}
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-cream-sunk">
                    <div
                      className="h-full rounded-full bg-accent/80"
                      style={{ width: `${Math.min(100, (total / Math.max(10, stats.totalSimulatedUsd)) * 100)}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div>
          <SectionHeading
            eyebrow="Recent events"
            title="Latest ledger activity"
            lede="The most recent demonstration actions, newest first."
          />
          <div className="mt-6 overflow-hidden rounded-lg border border-line bg-paper">
            {recentEvents.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <HandHeart className="mx-auto h-6 w-6 text-ink-faint" aria-hidden />
                <p className="mt-2 text-sm text-ink-muted">
                  No demonstration events yet.{' '}
                  <Link to={ROUTES.ledger} className="font-medium text-accent hover:underline">
                    Create the first one
                  </Link>
                  .
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {recentEvents.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div>
                      <span className="text-sm font-medium text-ink">{TYPE_LABELS[entry.type]}</span>
                      <span className="block text-xs text-ink-faint">
                        {entryDestinationLabel(entry)} · {formatRelative(entry.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-display text-[15px] text-ink [font-variant-numeric:tabular-nums]">
                        {entry.status === 'rejected' ? '—' : formatUsd(entry.amountUsd)}
                      </span>
                      <StatusBadge status={entry.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="mt-3 text-xs text-ink-faint">
            Statuses: {STATUS_LABELS.pending} → {STATUS_LABELS.simulated}, or {STATUS_LABELS.rejected} when the demo
            processor declines the action. Amounts are always simulated.
          </p>
        </div>
      </section>

      <section aria-labelledby="sponsor" className="mt-14">
        <SectionHeading
          eyebrow="Sponsorship"
          title="Demonstration sponsor budget"
          lede="A fictional sponsor with a fixed demo allowance that sponsor-backed share actions draw down. When it empties, further sponsor shares are rejected transparently."
        />
        <div id="sponsor" className="mt-6 rounded-lg border border-line bg-paper p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-md bg-warn-soft text-warn" aria-hidden>
                <Sparkles className="h-5 w-5" />
              </span>
              <div>
                <h3 className="font-display text-lg text-ink">{state.sponsor.name}</h3>
                <p className="text-[13px] text-ink-muted">{state.sponsor.disclosure}</p>
              </div>
            </div>
            <div className="text-right">
              <span className="font-display text-3xl text-ink [font-variant-numeric:tabular-nums]">
                {formatUsd(state.sponsor.budgetRemainingUsd)}
              </span>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
                of {formatUsd(state.sponsor.budgetStartUsd)} remaining
              </span>
            </div>
          </div>
          <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-cream-sunk">
            <div
              className="h-full rounded-full bg-warn"
              style={{ width: `${(state.sponsor.budgetRemainingUsd / state.sponsor.budgetStartUsd) * 100}%` }}
            />
          </div>
        </div>
      </section>

      <AnimalEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        service={service}
        shelters={state.shelters.map((s) => ({ id: s.id, name: s.name }))}
        editing={editTarget}
      />

      <Modal
        open={confirmTarget !== null}
        onClose={() => setConfirmTarget(null)}
        title="Set featured animal?"
        description={
          confirmTarget
            ? `${confirmTarget.name} becomes the single featured animal for this week's demonstration campaign. The previous pick is replaced.`
            : ''
        }
      >
        <div className="flex flex-col gap-3 sm:flex-row-reverse">
          <Button
            variant="primary"
            onClick={() => {
              if (confirmTarget) setFeatured(confirmTarget.id, confirmTarget.name)
            }}
          >
            Set as featured
          </Button>
          <Button variant="secondary" onClick={() => setConfirmTarget(null)}>
            Cancel
          </Button>
        </div>
      </Modal>
    </div>
  )
}

function OverviewCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-line bg-paper p-5">
      <p className="text-[13px] font-medium text-ink-muted">{label}</p>
      <p className="mt-1 font-display text-2xl text-ink">{value}</p>
      <p className="mt-1 text-xs text-ink-faint">{hint}</p>
    </div>
  )
}

function Term({ term, value, weight }: { term: string; value: number; weight: string }) {
  return (
    <div className="rounded-md bg-cream-deep/60 px-3 py-2">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
        {term} <span className="font-normal">· {weight}</span>
      </dt>
      <dd className="mt-0.5 font-display text-lg text-ink [font-variant-numeric:tabular-nums]">{value}</dd>
    </div>
  )
}
