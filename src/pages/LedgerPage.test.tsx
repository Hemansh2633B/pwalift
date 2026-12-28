import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DemoDataProvider } from '@/state/DemoDataProvider'
import { ToastProvider } from '@/components/ui/toast'
import LedgerPage from '@/pages/LedgerPage'
import { clearDemoState } from '@/services/storage'

function renderLedger() {
  return render(
    <MemoryRouter initialEntries={['/ledger']}>
      <DemoDataProvider>
        <ToastProvider>
          <LedgerPage />
        </ToastProvider>
      </DemoDataProvider>
    </MemoryRouter>,
  )
}

describe('LedgerPage integration', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
    clearDemoState()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('shows an honest empty state on a fresh install', () => {
    renderLedger()
    expect(screen.getByText('No entries yet')).toBeInTheDocument()
    expect(screen.getByText(/no simulated fundraising action has happened/i)).toBeInTheDocument()
    expect(screen.getByText('$0.00')).toBeInTheDocument()
  })

  it('creates a simulated boost from the empty state, marks it simulated after processing, and keeps the simulation labels', () => {
    renderLedger()

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /simulate a \$2\.00 demo boost/i }))
    })
    expect(screen.getAllByText('Owner boost').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/simulated queue/i).length).toBeGreaterThan(0)

    // Demo processor resolves after its short delay.
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.getByText('$2.00')).toBeInTheDocument()
    // The word "simulated" remains attached to entries — never presented as real money.
    expect(screen.getAllByText('Simulated').length).toBeGreaterThan(0)
    expect(screen.getByText('Total simulated allocations')).toBeInTheDocument()
  })

  it('filters by type', () => {
    renderLedger()
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /simulate a \$2\.00 demo boost/i }))
    })
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: 'Owner boosts' }))
    })
    expect(screen.getAllByText('Owner boost').length).toBeGreaterThan(0)
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: 'Sponsor shares' }))
    })
    expect(screen.getByText('Nothing matches this filter')).toBeInTheDocument()
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: 'Rejected actions' }))
    })
    expect(screen.getByText('Nothing matches this filter')).toBeInTheDocument()
    act(() => {
      fireEvent.click(screen.getByRole('tab', { name: 'All' }))
    })
    expect(screen.getAllByText('Owner boost').length).toBeGreaterThan(0)
  })
})
