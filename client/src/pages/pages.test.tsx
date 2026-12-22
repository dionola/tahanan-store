import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Footer } from '../components/Footer'
import { titleForPath } from '../lib/pageTitle'
import Orders from './Orders'
import Privacy from './Privacy'
import Wishlist from './Wishlist'

const setSignInOpen = vi.fn()
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: false, setSignInOpen }),
}))
vi.mock('../contexts/CartContext', () => ({ useCart: () => ({ addItem: vi.fn() }) }))

const show = (page: React.ReactNode) => render(<MemoryRouter>{page}</MemoryRouter>)

beforeEach(() => setSignInOpen.mockClear())
afterEach(cleanup)

describe('signed-out pages', () => {
  it.each([
    ['orders', <Orders key="o" />],
    ['wishlist', <Wishlist key="w" />],
  ])('offers sign-in on %s', async (_name, page) => {
    show(page)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
    expect(setSignInOpen).toHaveBeenCalledWith(true)
    expect(screen.getByRole('link', { name: 'Back to the catalog' })).toHaveAttribute('href', '/')
  })
})

describe('privacy policy', () => {
  it('is linked from the footer, titled, and says this is a demo', () => {
    show(<Footer />)
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
    expect(titleForPath('/privacy')).toBe('Privacy Policy — Tahanan')
    cleanup()
    show(<Privacy />)
    expect(screen.getByRole('heading', { name: 'This is a demo store' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'contact page' })).toHaveAttribute('href', '/contact')
  })
})
