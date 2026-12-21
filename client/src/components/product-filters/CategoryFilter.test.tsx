import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Category } from '../../types/product'
import { CategoryFilter, VISIBLE_CHIPS } from './CategoryFilter'

const make = (n: number): Category[] =>
  Array.from({ length: n }, (_, i) => ({ id: String(i + 1), title: `Cat ${i + 1}`, slug: `cat-${i + 1}` }) as Category)

describe('CategoryFilter', () => {
  it('shows All plus counted chips, hides empty categories, and reports selection', () => {
    const onSelect = vi.fn()
    render(
      <CategoryFilter
        categories={make(3)}
        counts={{ "1": 5, "2": 9 }}
        selectedCategory="cat-1"
        onSelect={onSelect}
      />,
    )
    expect(screen.getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: /^Cat 30/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^Cat 15/ })).toHaveAttribute('aria-pressed', 'true')
    // busiest first: Cat 2 (9) before Cat 1 (5); textContent includes the count
    const labels = screen.getAllByRole('button').map((b) => b.textContent)
    expect(labels.indexOf('Cat 29')).toBeLessThan(labels.indexOf('Cat 15'))
    fireEvent.click(screen.getByRole('button', { name: /^Cat 29/ }))
    expect(onSelect).toHaveBeenCalledWith('cat-2')
    fireEvent.click(screen.getByRole('button', { name: /^Cat 15/ }))
    expect(onSelect).toHaveBeenCalledWith(undefined)
    fireEvent.click(screen.getByRole('button', { name: /^All/ }))
    expect(onSelect).toHaveBeenLastCalledWith(undefined)
  })

  it('collapses long lists behind a toggle and keeps the selected chip visible', () => {
    const count = VISIBLE_CHIPS + 5
    const counts = Object.fromEntries(make(count).map((c, i) => [c.id, count - i]))
    render(
      <CategoryFilter categories={make(count)} counts={counts} selectedCategory={`cat-${count}`} onSelect={() => {}} />,
    )
    expect(screen.getByRole('button', { name: new RegExp(`^Cat ${count}\\d`) })).toBeVisible()
    expect(screen.queryByRole('button', { name: /^Cat 12\d/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /more/ }))
    expect(screen.getByRole('button', { name: /^Cat 12\d/ })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true')
  })
})
