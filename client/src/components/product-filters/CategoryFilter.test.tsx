import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Category } from '../../types/product'
import { CategoryFilter } from './CategoryFilter'
import { ColorFilter } from './ColorFilter'

afterEach(cleanup)

const categories = [
  { id: 1, title: 'Lighting', slug: 'lighting' },
  { id: 2, title: 'Table lamps', slug: 'table-lamps', parent: 1 },
  { id: 3, title: 'Floor lamps', slug: 'floor-lamps', parent: 1 },
  { id: 4, title: 'Bath', slug: 'bath' },
] as unknown as Category[]

function show(selected?: string, counts: Record<string, number> = { '2': 5, '3': 4 }) {
  const onSelect = vi.fn()
  render(<CategoryFilter categories={categories} counts={counts} selectedCategory={selected} onSelect={onSelect} />)
  return onSelect
}

describe('CategoryFilter', () => {
  it('starts with departments only and hides empty ones', () => {
    const onSelect = show()
    expect(screen.getByRole('button', { name: 'All 9' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /Bath/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Table lamps/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Lighting 9' }))
    expect(onSelect).toHaveBeenCalledWith('lighting')
  })

  it('opens the department of a chosen type, and a second press returns to the department', () => {
    const onSelect = show('table-lamps')
    const types = screen.getByRole('group', { name: 'Types of Lighting' })
    const chosen = within(types).getByRole('button', { name: 'Table lamps 5' })
    expect(chosen).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Lighting 9' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(chosen)
    expect(onSelect).toHaveBeenCalledWith('lighting')
    fireEvent.click(within(types).getByRole('button', { name: 'Floor lamps 4' }))
    expect(onSelect).toHaveBeenLastCalledWith('floor-lamps')
  })

  it('keeps the chosen department visible when a color leaves it empty', () => {
    show('bath')
    expect(screen.getByRole('button', { name: /Bath/ })).toBeVisible()
  })
})

describe('ColorFilter', () => {
  it('offers the colors in stock of the current category and toggles', () => {
    const onSelect = vi.fn()
    const { rerender } = render(<ColorFilter counts={{ Green: 3 }} onSelect={onSelect} />)
    expect(screen.queryByRole('button', { name: /Red/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Green, 3 products' }))
    expect(onSelect).toHaveBeenCalledWith('Green')
    rerender(<ColorFilter counts={{ Green: 3 }} selectedColor="Green" onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: 'Green, 3 products' }))
    expect(onSelect).toHaveBeenLastCalledWith(undefined)
  })

  it('renders nothing when the catalog has no colors', () => {
    const { container } = render(<ColorFilter counts={{}} onSelect={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })
})
