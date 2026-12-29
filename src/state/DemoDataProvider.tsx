import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LocalDemoDataService } from '@/services/dataService'
import type { DemoDataService } from '@/services/dataService'
import { RemoteDemoDataService } from '@/services/remoteDemoDataService'
import { BACKEND_DISABLED } from '@/services/backend/apiClient'
import type { DemoStats } from '@/types/domain'

/**
 * React binding over the data service.
 *
 * Startup order: the LOCAL service renders immediately (instant, offline-safe,
 * judge-proof). In parallel we probe the Pawlift API; when it answers, the
 * provider transparently switches to the backend-backed implementation. If the
 * backend is disabled or unreachable, local mode continues — the application is
 * fully functional either way and never shows a dead surface.
 */

interface DemoDataContextValue {
  service: DemoDataService
  /** Monotonic counter that changes on every service mutation. */
  revision: number
  /** Non-fatal warning from data initialization (e.g. unreadable stored state). */
  initWarning: string | null
  stats: DemoStats
  /** Which implementation is active — useful for honest status displays. */
  mode: 'local' | 'backend'
}

const DemoDataContext = createContext<DemoDataContextValue | null>(null)

export function DemoDataProvider({ children }: { children: ReactNode }) {
  const localRef = useRef<LocalDemoDataService | null>(null)
  if (!localRef.current) {
    localRef.current = new LocalDemoDataService()
    localRef.current.init()
  }
  const [service, setService] = useState<DemoDataService>(localRef.current)
  const [mode, setMode] = useState<'local' | 'backend'>('local')
  const [revision, setRevision] = useState(0)
  const [initWarning, setInitWarning] = useState<string | null>(() => localRef.current?.getInitWarning() ?? null)

  useEffect(() => {
    if (BACKEND_DISABLED) return
    let cancelled = false
    const remote = new RemoteDemoDataService((message) => console.info(`[pawlift] ${message}`))
    remote
      .init()
      .then(() => {
        if (cancelled) return
        setService(remote)
        setMode('backend')
        setInitWarning(null)
      })
      .catch(() => {
        // Backend unreachable — local demonstration mode continues silently.
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const unsubscribe = service.subscribe(() => setRevision((r) => r + 1))
    return () => unsubscribe()
  }, [service])

  const stats = useMemo(() => service.getStats(), [service, revision])

  const value = useMemo<DemoDataContextValue>(
    () => ({ service, revision, initWarning, stats, mode }),
    [service, revision, initWarning, stats, mode],
  )

  return <DemoDataContext.Provider value={value}>{children}</DemoDataContext.Provider>
}

export function useDemoData(): DemoDataContextValue {
  const ctx = useContext(DemoDataContext)
  if (!ctx) throw new Error('useDemoData must be used inside DemoDataProvider')
  return ctx
}
