import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import type { ChatHandlers } from '../../services/chat'
import { ChatWidget } from './ChatWidget'

const sent: string[] = []
vi.mock('../../contexts/CartContext', () => ({ useCart: () => ({ addItem: vi.fn(), refreshCart: vi.fn() }) }))
vi.mock('../../services/chat', () => ({
  ChatError: class extends Error {},
  ChatSessionExpired: class extends Error {},
  startChatSession: async () => 'token',
  streamChat: async (message: string, _id: string, handlers: ChatHandlers) => {
    sent.push(message)
    handlers.onDelta('Here you go.')
    handlers.onCards?.({
      products: [{ id: 1, title: 'Abaca Basket', slug: 'abaca-basket', price: '₱1.00', inStock: true }],
      orders: [],
      confirm: { message: 'Cancel it?' },
    })
    handlers.onDone({ citations: [], handoff: false, cartChanged: false, tools: [], stop: '' })
  },
}))

describe('ChatWidget cards', () => {
  it('renders streamed cards and sends the confirm reply as the next message', async () => {
    render(
      <MemoryRouter>
        <ChatWidget />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByLabelText('Open shopping assistant'))
    fireEvent.change(screen.getByLabelText('Chat message'), { target: { value: 'baskets' } })
    fireEvent.submit(screen.getByLabelText('Chat message').closest('form')!)
    expect(await screen.findByRole('link', { name: /Abaca Basket/ })).toBeTruthy()
    fireEvent.click(screen.getByText('Confirm'))
    await screen.findAllByText('Here you go.')
    expect(sent).toEqual(['baskets', 'Yes, confirm'])
    expect(screen.getByRole('log')).toBeTruthy()
  })
})
