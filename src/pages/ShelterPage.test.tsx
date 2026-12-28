import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { DemoDataProvider } from '@/state/DemoDataProvider'
import { ToastProvider } from '@/components/ui/toast'
import ShelterPage from '@/pages/ShelterPage'
import { clearDemoState } from '@/services/storage'

function renderShelter() {
  return render(
    <MemoryRouter initialEntries={['/shelter']}>
      <DemoDataProvider>
        <ToastProvider>
          <ShelterPage />
        </ToastProvider>
      </DemoDataProvider>
    </MemoryRouter>,
  )
}

describe('ShelterPage', () => {
  afterEach(() => {
    cleanup()
    clearDemoState()
  })

  it('shows seeded demonstration data with the fictional labels and empty featured slot', () => {
    renderShelter()
    expect(screen.getByText('Not set')).toBeInTheDocument()
    expect(screen.getAllByText(/fictional demonstration shelter/i).length).toBe(3)
    expect(screen.getByText(/demonstration sponsor budget/i)).toBeInTheDocument()
    expect(screen.getAllByText('$20.00').length).toBeGreaterThanOrEqual(1) // demo sponsor budget
    expect(screen.getByText('No featured animal yet')).toBeInTheDocument()
  })

  it('features exactly one animal at a time through the confirm dialog', async () => {
    renderShelter()
    const featureButtons = screen.getAllByRole('button', { name: /set as featured/i })
    expect(featureButtons).toHaveLength(6)

    fireEvent.click(featureButtons[0])
    const dialog = screen.getByRole('dialog', { name: /set featured animal\?/i })
    expect(dialog).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: /set as featured/i }))
    expect(await screen.findByText(/is this week's featured animal/i)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    expect(screen.getByText('Featured now')).toBeInTheDocument()
    // Exactly one "Current pick" button; the other five animals keep their buttons.
    expect(screen.getAllByRole('button', { name: /current pick/i })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /set as featured/i })).toHaveLength(5)
  })

  it('allows cancelling the featured-animal dialog', async () => {
    renderShelter()
    fireEvent.click(screen.getAllByRole('button', { name: /set as featured/i })[1])
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByText('Not set')).toBeInTheDocument()
  })
})
