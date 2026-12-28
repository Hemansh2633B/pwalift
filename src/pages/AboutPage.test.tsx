import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { ToastProvider } from '@/components/ui/toast'
import AboutPage from '@/pages/AboutPage'
import NotFoundPage from '@/pages/NotFoundPage'
import { DemoDataProvider } from '@/state/DemoDataProvider'

describe('AboutPage', () => {
  afterEach(cleanup)

  it('documents methodology and shows "Not connected" model metadata instead of fabricated values', async () => {
    render(
      <MemoryRouter>
        <DemoDataProvider>
          <ToastProvider>
            <AboutPage />
          </ToastProvider>
        </DemoDataProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText('Not connected')).toBeInTheDocument()
    expect(screen.getAllByText(/competition notebook/i).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/notebook link placeholder/i)).toBeInTheDocument()
    expect(screen.getByText(/synthetic donation data disclosure/i)).toBeInTheDocument()
    const repoLink = screen.getByRole('link', { name: /github\.com\/hemansh2633b\/pwalift/i })
    expect(repoLink).toHaveAttribute('href', 'https://github.com/Hemansh2633B/pwalift')
  })

  it('exposes all ten methodology sections', () => {
    render(
      <MemoryRouter>
        <DemoDataProvider>
          <ToastProvider>
            <AboutPage />
          </ToastProvider>
        </DemoDataProvider>
      </MemoryRouter>,
    )
    for (const id of ['what', 'model', 'pawpularity', 'ranking', 'synthetic', 'abuse', 'on-device', 'model-version', 'notebook', 'repository']) {
      expect(document.getElementById(id), `missing section #${id}`).not.toBeNull()
    }
  })
})

describe('NotFoundPage', () => {
  afterEach(cleanup)

  it('offers working navigation back to real pages', () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <NotFoundPage />
        </ToastProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: /score a photo/i })).toHaveAttribute('href', '/score')
  })
})
