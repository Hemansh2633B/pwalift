import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { DemoDataProvider } from '@/state/DemoDataProvider'
import { ToastProvider } from '@/components/ui/toast'
import ScorePage from '@/pages/ScorePage'
import { clearDemoState } from '@/services/storage'

describe('ScorePage', () => {
  afterEach(() => {
    cleanup()
    clearDemoState()
  })

  it('explains on-device processing and shows the honest model-not-connected state', () => {
    render(
      <MemoryRouter>
        <DemoDataProvider>
          <ToastProvider>
            <ScorePage />
          </ToastProvider>
        </DemoDataProvider>
      </MemoryRouter>,
    )
    expect(
      screen.getByText(/your photograph is processed on this device\. it is not uploaded for model inference\./i),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /choose a photo/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /use camera/i })).toBeEnabled()
    expect(screen.getByText(/the trained model is not connected in this deployment/i)).toBeInTheDocument()
    expect(screen.getByText(/what you will get/i)).toBeInTheDocument()
  })

  it('lists sample photos that can be analysed without a personal upload', () => {
    render(
      <MemoryRouter>
        <DemoDataProvider>
          <ToastProvider>
            <ScorePage />
          </ToastProvider>
        </DemoDataProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: /dim-cat\.jpg/i })).toBeEnabled()
    expect(screen.getByRole('button', { name: /warm-dog\.jpg/i })).toBeEnabled()
  })
})
