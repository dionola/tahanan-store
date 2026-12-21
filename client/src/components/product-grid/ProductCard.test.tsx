import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { toProduct } from '../../types/product'
import { ProductCard } from './ProductCard'

afterEach(cleanup)

const colors = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Black', 'White']
const lamp = toProduct({
  id: 'p1',
  title: 'Lamp',
  slug: 'lamp',
  priceCentavos: 1000,
  inStock: true,
  createdAt: '2020-01-01T00:00:00.000Z',
  externalImages: colors.map((color) => ({ url: `https://image.hm.com/${color}.jpg`, variantSku: color })),
  variants: colors.map((color) => ({
    id: color, name: color, sku: color, priceCentavos: 1000, stock: color === 'Orange' ? 0 : 4,
    color, colorFamily: color, swatch: '#123456',
  })),
} as never)

function show(hint?: { family?: string }) {
  const onAddToCart = vi.fn()
  render(
    <MemoryRouter>
      <ProductCard
        product={lamp}
        colorHint={hint}
        isAuthenticated={false}
        isWishlisted={false}
        isAddingToCart={false}
        onToggleWishlist={() => {}}
        onAddToCart={onAddToCart}
      />
    </MemoryRouter>,
  )
  return onAddToCart
}
const photo = () => screen.getByRole('img', { name: /^Lamp/ }).getAttribute('src')

describe('ProductCard colors', () => {
  it('swaps the photo, link and cart item when a color is pressed', () => {
    const onAddToCart = show()
    expect(photo()).toContain('Red.jpg')
    fireEvent.click(screen.getByRole('button', { name: 'Green' }))
    expect(photo()).toContain('Green.jpg')
    expect(screen.getAllByRole('link')[0]).toHaveAttribute('href', '/product/lamp?color=green')
    fireEvent.click(screen.getByRole('button', { name: /add to cart/i }))
    expect(onAddToCart).toHaveBeenCalledWith(lamp, 1, expect.objectContaining({ id: 'Green' }))
  })

  it('blocks adding a color that is out of stock', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Orange' }))
    expect(screen.getByRole('button', { name: /out of stock/i })).toBeDisabled()
  })

  it('opens on the filtered color even when its dot is past the first six', () => {
    show({ family: 'White' })
    expect(photo()).toContain('White.jpg')
    expect(screen.getByRole('button', { name: 'White' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('+2')).toBeVisible()
  })
})
