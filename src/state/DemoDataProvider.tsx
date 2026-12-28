import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LocalDemoDataService, type DemoDataService } from '@/services/dataService'
import type { DemoStats } from '@/types/domain'

/**
 * React binding over the data service. Components read state and call actions;
 * all business logic stays in the service (testable without React).
 */

interface DemoDataContextValue {
  service: DemoDataService
  /** Monotonic counter that changes on every service mutation. */
  revision: number
  /** Non-fatal warning from data initialization (e.g. unreadable stored state). */
  initWarning: string | null
  stats: DemoStats
}

const DemoDataContext = createContext<DemoDataContextValue | null>(null)

export function DemoDataProvider({ children }: { children: ReactNode }) {
  const serviceRef = useRef<LocalDemoDataService | null>(null)
  if (!serviceRef.current) {
    serviceRef.current = new LocalDemoDataService()
    serviceRef.current.init()
  }
  const service = serviceRef.current
  const [revision, setRevision] = useState(0)
  const [initWarning] = useState<string | null>(() => service.getInitWarning())

  useEffect(() => {
    const unsubscribe = service.subscribe(() => setRevision((r) => r + 1))
    return () => unsubscribe()
  }, [service])

  const stats = useMemo(() => service.getStats(), [service, revision])

  const value = useMemo<DemoDataContextValue>(
    () => ({ service, revision, initWarning, stats }),
    [service, revision, initWarning, stats],
  )

  return <DemoDataContext.Provider value={value}>{children}</DemoDataContext.Provider>
}

export function useDemoData(): DemoDataContextValue {
  const ctx = useContext(DemoDataContext)
  if (!ctx) throw new Error('useDemoData must be used inside DemoDataProvider')
  return ctx
}
