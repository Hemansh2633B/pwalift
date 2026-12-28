import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Route, Routes } from 'react-router-dom'
import { ROUTES } from '@/config/appConfig'
import { AppShell } from '@/components/layout/AppShell'
import { DemoDataProvider } from '@/state/DemoDataProvider'
import { ToastProvider } from '@/components/ui/toast'
import { Button } from '@/components/ui/Button'
import HomePage from '@/pages/HomePage'
import ScorePage from '@/pages/ScorePage'
import SharePage from '@/pages/SharePage'
import LedgerPage from '@/pages/LedgerPage'
import ShelterPage from '@/pages/ShelterPage'
import AboutPage from '@/pages/AboutPage'
import NotFoundPage from '@/pages/NotFoundPage'

interface ErrorBoundaryState {
  error: Error | null
}

/** Top-level guard: failures are surfaced honestly, never swallowed. */
class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Pawlift encountered an unexpected error:', error, info.componentStack)
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-cream px-4">
          <div className="max-w-md rounded-lg border border-line bg-paper p-8 text-center shadow-card">
            <h1 className="font-display text-2xl text-ink">Something went wrong</h1>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Pawlift hit an unexpected error. Your demonstration data is stored locally and untouched. Reloading the
              page usually resolves this.
            </p>
            <p className="mt-3 break-all rounded-md bg-cream-deep px-3 py-2 text-left text-xs text-ink-muted">
              {this.state.error.message}
            </p>
            <div className="mt-5">
              <Button onClick={() => window.location.reload()}>Reload Pawlift</Button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <DemoDataProvider>
        <ToastProvider>
          <Routes>
            <Route element={<AppShell />}>
              <Route path={ROUTES.home} element={<HomePage />} />
              <Route path={ROUTES.score} element={<ScorePage />} />
              <Route path="/share/:shareId" element={<SharePage />} />
              <Route path={ROUTES.ledger} element={<LedgerPage />} />
              <Route path={ROUTES.shelter} element={<ShelterPage />} />
              <Route path={ROUTES.about} element={<AboutPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </ToastProvider>
      </DemoDataProvider>
    </ErrorBoundary>
  )
}
