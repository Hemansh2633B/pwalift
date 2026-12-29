import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, HandCoins, Inbox } from 'lucide-react'
import { ROUTES } from '@/config/appConfig'
import { useDemoData } from '@/state/DemoDataProvider'
import { formatRelative, formatUsd } from '@/lib/format'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Badge, EmptyState, SectionHeading } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/toast'
import { DocumentTitle } from '@/components/layout/DocumentTitle'
import {
  AmountCell,
  EntryDateTime,
  STATUS_LABELS,
  StatusBadge,
  TYPE_LABELS,
  entryDestinationLabel,
} from '@/components/ledger/LedgerPieces'

import type { LedgerFilter } from '@/services/dataService'

const FILTERS: Array<{ id: LedgerFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'owner-boost', label: 'Owner boosts' },
  { id: 'sponsor-share', label: 'Sponsor shares' },
  { id: 'rejected', label: 'Rejected actions' },
]

export default function LedgerPage() {
  const { service, stats } = useDemoData()
  const { showToast } = useToast()
  const [filter, setFilter] = useState<LedgerFilter>('all')
  const entries = service.filterLedger(filter)
  const animals = service.getState().animals

  const createFirstEntry = async () => {
    const result = await service.createOwnerBoost({ amountUsd: 2, shelterId: 'transparent' })
    if (result.kind === 'created') {
      showToast({
        kind: 'info',
        title: `Simulated ${formatUsd(2)} boost recorded`,
        detail: `Queued for ${result.rankedShelter?.shelter.name ?? 'general care'}. Demonstration entry — not real money.`,
      })
    } else {
      // BUG-006 fix: refused actions must surface, never vanish.
      showToast({ kind: 'error', title: 'Boost not created', detail: result.reason })
    }
  }

  return (
    <div className="mx-auto max-w-shell px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <DocumentTitle title="Fundraising ledger" />

      <header className="max-w-prose">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Fundraising ledger</p>
        <h1 className="mt-2 font-display text-display-lg text-ink">Every simulated action, traceable</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          A ledger of demonstration boosts and sponsor shares performed in this application. Amounts are simulated
          units — never real money, never shown as funds received by a shelter.
        </p>
      </header>

      <dl className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total simulated allocations" value={formatUsd(stats.totalSimulatedUsd)} />
        <Stat label="Completed demo actions" value={String(stats.completedActions)} />
        <Stat label="Pending" value={String(stats.pendingActions)} />
        <Stat label="Rejected" value={String(stats.rejectedActions)} />
      </dl>

      <div className="mt-10 rounded-lg border border-line bg-paper">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-4 py-3 sm:px-5">
          <div role="tablist" aria-label="Ledger filters" className="flex flex-wrap gap-1">
            {FILTERS.map((f) => {
              const active = filter === f.id
              return (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(f.id)}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                    active ? 'bg-ink text-cream-soft' : 'text-ink-soft hover:bg-cream-deep'
                  }`}
                >
                  {f.label}
                </button>
              )
            })}
          </div>
          <Button size="sm" variant="subtle" onClick={createFirstEntry}>
            <HandCoins className="h-3.5 w-3.5" aria-hidden />
            Simulate a {formatUsd(2)} demo boost
          </Button>
        </div>

        {entries.length === 0 ? (
          <div className="p-6 sm:p-8">
            {stats.completedActions + stats.pendingActions + stats.rejectedActions === 0 ? (
              <EmptyState
                icon={<Inbox className="h-5 w-5" aria-hidden />}
                title="No entries yet"
                body="The ledger is empty because no simulated fundraising action has happened on this device yet. Score a photo and share the card, or use the button above to create the first demonstration boost. Every entry that follows is traceable here."
                action={
                  <ButtonLink to={ROUTES.score}>
                    Score a photo
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </ButtonLink>
                }
              />
            ) : (
              <EmptyState
                icon={<Inbox className="h-5 w-5" aria-hidden />}
                title="Nothing matches this filter"
                body="Switch filters to see the rest of the demonstration ledger."
              />
            )}
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <table className="hidden w-full text-left md:table">
              <caption className="sr-only">Demonstration fundraising ledger entries with simulated amounts</caption>
              <thead>
                <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                  <th scope="col" className="px-5 py-3">Date</th>
                  <th scope="col" className="px-5 py-3">Type</th>
                  <th scope="col" className="px-5 py-3">Destination</th>
                  <th scope="col" className="px-5 py-3">Amount</th>
                  <th scope="col" className="px-5 py-3">Payer / action</th>
                  <th scope="col" className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b border-line/70 last:border-0 align-top">
                    <td className="px-5 py-4"><EntryDateTime entry={entry} /></td>
                    <td className="px-5 py-4">
                      <span className="text-sm font-medium text-ink">{TYPE_LABELS[entry.type]}</span>
                      {entry.shareCardId ? (
                        <span className="block text-xs text-ink-faint">
                          card{' '}
                          <Link to={ROUTES.share(entry.shareCardId)} className="underline decoration-line-strong underline-offset-2 hover:text-ink">
                            {entry.shareCardId}
                          </Link>
                        </span>
                      ) : null}
                    </td>
                    <td className="px-5 py-4">
                      <span className="text-sm text-ink">{entryDestinationLabel(entry)}</span>
                      {entry.animalId ? (
                        <span className="block text-xs text-ink-faint">
                          for {animals.find((a) => a.id === entry.animalId)?.name ?? entry.animalId}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-5 py-4"><AmountCell entry={entry} /></td>
                    <td className="px-5 py-4">
                      <span className="text-[13px] text-ink-soft">{entry.payerLabel}</span>
                      {entry.rejectionReason ? (
                        <span className="mt-1 block max-w-[26ch] text-xs leading-snug text-accent">{entry.rejectionReason}</span>
                      ) : null}
                    </td>
                    <td className="px-5 py-4"><StatusBadge status={entry.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile stacked list */}
            <ul className="divide-y divide-line md:hidden">
              {entries.map((entry) => (
                <li key={entry.id} className="px-4 py-4 sm:px-5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-ink">{TYPE_LABELS[entry.type]}</span>
                    <StatusBadge status={entry.status} />
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <span className="text-[13px] text-ink-muted">{entryDestinationLabel(entry)}</span>
                    <AmountCell entry={entry} />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3 text-xs text-ink-faint">
                    <EntryDateTime entry={entry} />
                    <span>{entry.payerLabel}</span>
                  </div>
                  {entry.rejectionReason ? (
                    <p className="mt-2 rounded-md bg-cream-deep px-2.5 py-1.5 text-xs leading-snug text-accent">
                      {entry.rejectionReason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <SectionHeading
        className="mt-12"
        eyebrow="How statuses work"
        title="Pending, simulated, rejected — in plain terms"
      />
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-line bg-paper p-5">
          <Badge tone="warn">Pending</Badge>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            The demonstration processor has accepted the action and will resolve it after a short delay (or on your
            next visit, if you refreshed in between).
          </p>
        </div>
        <div className="rounded-lg border border-line bg-paper p-5">
          <Badge tone="outline">Simulated</Badge>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            The demonstration action completed. The amount is a simulated unit in a demo ledger. It is not money and
            no shelter received anything.
          </p>
        </div>
        <div className="rounded-lg border border-line bg-paper p-5">
          <Badge tone="muted">Rejected</Badge>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            The action could not proceed — for example when the demonstration sponsor budget is exhausted. The
            rejection reason is recorded for transparency, and stays visible.
          </p>
        </div>
      </div>

      <p className="mt-8 text-sm text-ink-muted">
        Statuses update live; pending entries resolve a few seconds after creation or on your next visit. Last activity:{' '}
        <span className="font-medium text-ink">{stats.lastEventAt ? formatRelative(stats.lastEventAt) : 'no events yet'}</span>.
        {' '}Amounts use the {STATUS_LABELS.simulated.toLowerCase()} vocabulary on purpose — see{' '}
        <Link to={ROUTES.about} className="font-medium text-accent hover:underline">the methodology</Link>.
      </p>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-paper p-5">
      <dt className="text-[13px] font-medium text-ink-muted">{label}</dt>
      <dd className="mt-1 font-display text-3xl text-ink [font-variant-numeric:tabular-nums]">{value}</dd>
    </div>
  )
}
