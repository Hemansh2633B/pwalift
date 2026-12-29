import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { DemoDataProvider } from '@/state/DemoDataProvider'
import { ToastProvider } from '@/components/ui/toast'
import SharePage from '@/pages/SharePage'

describe('SharePage — unknown card', () => {
  afterEach(cleanup)

  it('explains that cards live locally and offers working next steps', () => {
    render(
      <MemoryRouter initialEntries={['/share/PWL-NOPE00']}>
        <DemoDataProvider>
          <ToastProvider>
            <Routes>
              <Route path="/share/:shareId" element={<SharePage />} />
            </Routes>
          </ToastProvider>
        </DemoDataProvider>
      </MemoryRouter>,
    )
    expect(screen.getByText('Share card not found')).toBeInTheDocument()
    expect(
      screen.getByText(/cards are stored on the device that created them/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /score a photo to create one/i })).toHaveAttribute('href', '/score')
    expect(screen.getByRole('link', { name: /open the ledger/i })).toHaveAttribute('href', '/ledger')
  })
})
