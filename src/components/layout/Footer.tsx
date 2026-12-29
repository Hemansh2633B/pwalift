import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PawPrint, RotateCcw } from 'lucide-react'
import { LINKS, ROUTES } from '@/config/appConfig'
import { useDemoData } from '@/state/DemoDataProvider'
import { useToast } from '@/components/ui/toast'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'

export function Footer() {
  const { service } = useDemoData()
  const { showToast } = useToast()
  const [confirmOpen, setConfirmOpen] = useState(false)

  const handleReset = async () => {
    await service.reset()
    setConfirmOpen(false)
    showToast({
      kind: 'success',
      title: 'Demonstration data reset',
      detail: 'The demo store is back to its seed state. Nothing was ever real money.',
    })
  }

  return (
    <footer className="mt-20 border-t border-line bg-cream-deep/50">
      <div className="mx-auto grid max-w-shell gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-cream-soft" aria-hidden>
              <PawPrint className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <span className="font-display text-lg font-semibold text-ink">Pawlift</span>
          </div>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-muted">
            A competition prototype for AI-powered photo-fundability insights and transparent shelter fundraising.
            All money events are simulated. Not affiliated with PetFinder.my.
          </p>
          <div className="mt-5">
            <Button variant="danger-quiet" size="sm" onClick={() => setConfirmOpen(true)}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Reset demonstration data
            </Button>
          </div>
        </div>

        <nav aria-label="Footer" className="text-sm">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Explore</h2>
          <ul className="mt-3 space-y-2">
            <li><Link className="text-ink-soft hover:text-ink hover:underline" to={ROUTES.score}>Score a photo</Link></li>
            <li><Link className="text-ink-soft hover:text-ink hover:underline" to={ROUTES.ledger}>Fundraising ledger</Link></li>
            <li><Link className="text-ink-soft hover:text-ink hover:underline" to={ROUTES.shelter}>Shelter desk</Link></li>
            <li><Link className="text-ink-soft hover:text-ink hover:underline" to={ROUTES.about}>About &amp; methodology</Link></li>
          </ul>
        </nav>

        <div className="text-sm">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Integrity</h2>
          <ul className="mt-3 space-y-2 text-ink-soft">
            <li>Photos never leave your device.</li>
            <li>Every ledger entry is labelled simulated.</li>
            <li>Shelters and animals are fictional demonstrations.</li>
            <li>
              <a
                className="underline decoration-line-strong underline-offset-2 hover:text-ink"
                href={LINKS.repository}
                target="_blank"
                rel="noreferrer"
              >
                Source repository
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="mx-auto flex max-w-shell flex-col gap-1 px-4 py-5 text-xs text-ink-faint sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span>© {new Date().getFullYear()} Pawlift — AI Fur Good competition entry. Phase 1 prototype.</span>
          <span>Animal portraits are AI-generated for fictional demonstration animals.</span>
        </div>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Reset demonstration data?"
        description="This clears every simulated ledger entry, share card and featured-animal choice on this device, restoring the original seed data."
      >
        <div className="flex flex-col gap-3 sm:flex-row-reverse">
          <Button variant="primary" onClick={handleReset}>
            Reset demonstration data
          </Button>
          <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
            Cancel
          </Button>
        </div>
      </Modal>
    </footer>
  )
}
