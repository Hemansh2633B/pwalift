import { Link } from 'react-router-dom'
import { ArrowRight, Inbox } from 'lucide-react'
import { useDemoData } from '@/state/DemoDataProvider'
import { formatRelative, formatUsd } from '@/lib/format'
import { ButtonLink } from '@/components/ui/Button'
import { EmptyState, SectionHeading } from '@/components/ui/primitives'
import { ROUTES } from '@/config/appConfig'

export function ImpactStats() {
  const { stats } = useDemoData()

  return (
    <section aria-labelledby="impact" className="border-t border-line bg-cream-deep/40">
      <div className="mx-auto max-w-shell px-4 py-16 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Demonstration impact"
          title="Where simulated support has gone"
          lede="These figures are derived only from actions performed inside this application since its data was last reset. Nothing is manufactured to look impressive."
        />

        <div id="impact" className="mt-10">
          {stats.completedActions === 0 && stats.pendingActions === 0 ? (
            <EmptyState
              icon={<Inbox className="h-5 w-5" aria-hidden />}
              title="The demonstration ledger is empty"
              body="No simulated boosts or sponsor shares have been recorded on this device yet. Score a photo and share the card — or open the ledger to create the first demonstration entry."
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <ButtonLink to={ROUTES.score}>Score a photo</ButtonLink>
                  <ButtonLink to={ROUTES.ledger} variant="secondary">
                    Open the ledger
                  </ButtonLink>
                </div>
              }
            />
          ) : (
            <>
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Total simulated allocations" value={formatUsd(stats.totalSimulatedUsd)} hint="Not real money" />
                <Stat label="Completed demo actions" value={String(stats.completedActions)} hint="Simulated boosts & shares" />
                <Stat label="Animals supported" value={String(stats.animalsSupported)} hint="Distinct demonstration animals" />
                <Stat
                  label="Last activity"
                  value={stats.lastEventAt ? formatRelative(stats.lastEventAt) : '—'}
                  hint={stats.pendingActions > 0 ? `${stats.pendingActions} pending` : 'Ledger up to date'}
                />
              </dl>
              <p className="mt-6 text-sm text-ink-muted">
                Every figure above is a demonstration.{' '}
                <Link to={ROUTES.ledger} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                  Inspect the ledger entries
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-line bg-paper p-5">
      <dt className="text-[13px] font-medium text-ink-muted">{label}</dt>
      <dd className="mt-1 font-display text-3xl text-ink [font-variant-numeric:tabular-nums]">{value}</dd>
      <p className="mt-1 text-xs text-ink-faint">{hint}</p>
    </div>
  )
}
