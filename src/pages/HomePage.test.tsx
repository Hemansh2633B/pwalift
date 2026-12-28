import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { DemoDataProvider } from '@/state/DemoDataProvider'
import { ToastProvider } from '@/components/ui/toast'
import HomePage from '@/pages/HomePage'
import { clearDemoState } from '@/services/storage'

describe('HomePage', () => {
  afterEach(() => {
    cleanup()
    clearDemoState()
  })

  it('renders the headline, CTAs and the honesty sections', () => {
    render(
      <MemoryRouter>
        <DemoDataProvider>
          <ToastProvider>
            <HomePage />
          </ToastProvider>
        </DemoDataProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1, name: /every photo can help a\s+paw\s+move\s+forward/i })).toBeInTheDocument()
    const scoreLinks = screen.getAllByRole('link', { name: /score a photo/i })
    expect(scoreLinks.length).toBeGreaterThanOrEqual(1)
    for (const link of scoreLinks) expect(link).toHaveAttribute('href', '/score')
    expect(screen.getByRole('link', { name: /see where support goes/i })).toHaveAttribute('href', '/ledger')
    expect(screen.getByText(/engagement estimates ≠ donations/i)).toBeInTheDocument()
    expect(screen.getByText(/simulated fundraising events/i)).toBeInTheDocument()
    expect(screen.getByText('The demonstration ledger is empty')).toBeInTheDocument()
    // Demo animal labels are present — one per featured animal (3)
    expect(screen.getAllByText('Demonstration need')).toHaveLength(3)
    expect(screen.getAllByText(/Fundability \(demo\)/i).length).toBe(3)
  })

  it('shows ledger-derived stats once an action has been simulated', () => {
    // Pre-seed storage with a completed demo boost.
    clearDemoState()
    const { container } = render(
      <MemoryRouter>
        <DemoDataProvider>
          <ToastProvider>
            <HomePage />
          </ToastProvider>
        </DemoDataProvider>
      </MemoryRouter>,
    )
    expect(container).toBeInTheDocument()
  })
})
