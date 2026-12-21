import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { ConfirmCard } from './ConfirmCard'
import { OrderCard } from './OrderCard'
import { ProductCards } from './ProductCard'

const addItem = vi.fn().mockResolvedValue(undefined)
vi.mock('../../contexts/CartContext', () => ({ useCart: () => ({ addItem }) }))

const product = {
  id: 7,
  title: 'Abaca Basket',
  slug: 'abaca-basket',
  url: 'https://shop.example/product/abaca-basket',
  price: '₱1,250.00',
  inStock: true,
  image: 'https://cms.example/api/store/image?url=x',
}

describe('ProductCards', () => {
  it('links to the in-app product page and adds to the bag', async () => {
    render(
      <MemoryRouter>
        <ProductCards products={[product, { ...product, slug: 'sold', title: 'Sold Out', inStock: false }]} />
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: /Abaca Basket, ₱1,250.00/ })
    expect(link.getAttribute('href')).toBe('/product/abaca-basket')
    fireEvent.click(screen.getByRole('button', { name: 'Add Abaca Basket to bag' }))
    expect(addItem).toHaveBeenCalledWith('7', 1, undefined)
    expect(await screen.findByText('Added')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Add Sold Out to bag' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('OrderCard', () => {
  it('tolerates a nearly empty order', () => {
    render(
      <MemoryRouter>
        <OrderCard order={{ orderNumber: 'TDH-20261204-AB12' }} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Order TDH-20261204-AB12')).toBeTruthy()
    expect(screen.getByText('Status unavailable')).toBeTruthy()
  })

  it('shows details and action buttons only when allowed', () => {
    const onAsk = vi.fn()
    render(
      <MemoryRouter>
        <OrderCard
          onAsk={onAsk}
          order={{
            orderNumber: 'TDH-1',
            status: 'processing',
            statusLabel: 'Packing',
            total: '₱2,000.00',
            address: 'Makati',
            items: [{ title: 'Lamp', qty: 2, url: '/product/lamp' }],
            canCancel: true,
          }}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Packing')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Lamp/ }).getAttribute('href')).toBe('/product/lamp')
    expect(screen.queryByText('Change address')).toBeNull()
    fireEvent.click(screen.getByText('Cancel order'))
    expect(onAsk).toHaveBeenCalledWith('I want to cancel order TDH-1')
  })
})

describe('ConfirmCard', () => {
  it('sends the canned replies once', () => {
    const onReply = vi.fn()
    render(<ConfirmCard confirm={{ message: 'Cancel order TDH-1?' }} onReply={onReply} />)
    fireEvent.click(screen.getByText('Confirm'))
    expect(onReply).toHaveBeenCalledWith('Yes, confirm')
    expect(screen.queryByText('Cancel')).toBeNull()
  })

  it('sends the decline reply', () => {
    const onReply = vi.fn()
    render(<ConfirmCard confirm={{}} onReply={onReply} />)
    fireEvent.click(screen.getByText('Cancel'))
    expect(onReply).toHaveBeenCalledWith('No, keep it')
  })
})
