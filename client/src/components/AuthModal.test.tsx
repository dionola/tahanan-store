import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const signInAsDemo = vi.fn()
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ signInAsDemo, signInWithGoogle: vi.fn() }) }))

async function openModal(demo: boolean) {
  vi.resetModules()
  vi.stubEnv('VITE_DEMO_MODE', demo ? 'true' : '')
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '')
  const { AuthModal } = await import('./AuthModal')
  const onClose = vi.fn()
  render(<MemoryRouter><AuthModal isOpen onClose={onClose} /></MemoryRouter>)
  return onClose
}
const signIn = () => fireEvent.click(screen.getByRole('button', { name: 'Continue as demo customer' }))

beforeEach(() => {
  signInAsDemo.mockReset()
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

describe('sign-in on the public demo', () => {
  it('never asks for an email, and remembers the account it was given', async () => {
    signInAsDemo.mockResolvedValue({ email: 'demo-abc@tahanan.example' })
    const onClose = await openModal(true)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByText(/private account on this browser/)).toBeInTheDocument()
    signIn()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(signInAsDemo).toHaveBeenLastCalledWith(undefined)

    cleanup()
    await openModal(true)
    signIn()
    await waitFor(() => expect(signInAsDemo).toHaveBeenLastCalledWith('demo-abc@tahanan.example'))
  })

  it('shows why sign-in failed and stays open', async () => {
    signInAsDemo.mockRejectedValue(new Error('Too many requests'))
    const onClose = await openModal(true)
    signIn()
    expect(await screen.findByText('Too many requests')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('sign-in on a developer machine', () => {
  it('signs in as the typed address', async () => {
    signInAsDemo.mockResolvedValue({ email: 'maria@example.com' })
    await openModal(false)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'maria@example.com' } })
    signIn()
    await waitFor(() => expect(signInAsDemo).toHaveBeenCalledWith('maria@example.com'))
    expect(localStorage).toHaveLength(0)
  })
})
