import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Menu, PawPrint, X, FlaskConical } from 'lucide-react'
import { ROUTES } from '@/config/appConfig'
import { ButtonLink } from '@/components/ui/Button'

const NAV_ITEMS = [
  { to: ROUTES.score, label: 'Score a photo' },
  { to: ROUTES.ledger, label: 'Ledger' },
  { to: ROUTES.shelter, label: 'Shelter desk' },
  { to: ROUTES.about, label: 'About' },
] as const

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-md bg-accent text-cream-soft" aria-hidden>
        <PawPrint className="h-5 w-5" strokeWidth={2.2} />
      </span>
      {!compact && (
        <span className="font-display text-[22px] font-semibold tracking-[-0.01em] text-ink">Pawlift</span>
      )}
    </span>
  )
}

export function NavBar() {
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const panelRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  // Close the mobile panel whenever the route changes.
  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  // Focus management: move focus into the open panel, keep Tab cycling inside
  // it while open, restore focus to the trigger on close.
  useEffect(() => {
    if (!menuOpen) return
    const panel = panelRef.current
    const focusables = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      )
    focusables()[0]?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        menuButtonRef.current?.focus()
        return
      }
      if (e.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) return
      const activeIdx = list.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey && activeIdx <= 0) {
        e.preventDefault()
        list[list.length - 1].focus()
      } else if (!e.shiftKey && activeIdx === list.length - 1) {
        e.preventDefault()
        list[0].focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const linkClasses = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
      isActive ? 'bg-cream-deep font-semibold text-ink' : 'font-medium text-ink-soft hover:bg-cream-deep/70 hover:text-ink'
    }`

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-cream/95 backdrop-blur supports-[backdrop-filter]:bg-cream/88">
      <nav aria-label="Primary" className="mx-auto flex h-16 max-w-shell items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to={ROUTES.home} aria-label="Pawlift — home" className="rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          <BrandMark />
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === ROUTES.score} className={linkClasses}>
              {item.label}
            </NavLink>
          ))}
        </div>

        <div className="hidden items-center gap-3 md:flex">
          <span className="flex items-center gap-1.5 rounded-full border border-warn/40 bg-warn-soft px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-warn">
            <FlaskConical className="h-3 w-3" aria-hidden />
            Demo prototype
          </span>
          <ButtonLink to={ROUTES.score} size="sm">
            Score a photo
          </ButtonLink>
        </div>

        <button
          ref={menuButtonRef}
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-line-strong text-ink transition-colors hover:bg-cream-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent md:hidden"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav-panel"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMenuOpen((v) => !v)}
        >
          {menuOpen ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
        </button>
      </nav>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            id="mobile-nav-panel"
            ref={panelRef}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="overflow-hidden border-t border-line bg-cream md:hidden"
          >
            <div className="flex flex-col gap-1 px-4 py-4">
              {NAV_ITEMS.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.to === ROUTES.score} className={linkClasses}>
                  {item.label}
                </NavLink>
              ))}
              <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-4">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-warn">
                  <FlaskConical className="h-3 w-3" aria-hidden />
                  Demo prototype — simulated funds
                </span>
                <ButtonLink to={ROUTES.score} size="sm">
                  Score a photo
                </ButtonLink>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}
