import { useState } from 'react'

import type { Category } from '../../types/product'

export const VISIBLE_CHIPS = 10

interface CategoryFilterProps {
  categories: Category[]
  counts: Record<string, number>
  selectedCategory?: string
  onSelect: (slug: string | undefined) => void
}

const chipBase =
  'inline-flex items-center gap-2 h-9 px-4 border text-[10px] font-bold uppercase tracking-widest transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black'

function chipClass(active: boolean): string {
  return `${chipBase} ${
    active
      ? 'bg-black text-white border-black'
      : 'bg-background text-foreground border-border hover:border-black'
  }`
}

/** Black and white chip row: "All" plus the busiest categories, the rest behind "More". */
export function CategoryFilter({ categories, counts, selectedCategory, onSelect }: CategoryFilterProps) {
  const [expanded, setExpanded] = useState(false)
  const withCounts = categories
    .map((category) => ({ category, count: counts[String(category.id)] ?? 0 }))
    .filter((entry) => entry.count > 0 || entry.category.slug === selectedCategory)
    .sort((a, b) => b.count - a.count || a.category.title.localeCompare(b.category.title))
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  const collapsed = withCounts.slice(0, VISIBLE_CHIPS)
  // A selected category outside the first chips stays visible instead of vanishing.
  const selectedEntry = withCounts.find((entry) => entry.category.slug === selectedCategory)
  const shown = expanded
    ? withCounts
    : selectedEntry && !collapsed.includes(selectedEntry)
      ? [...collapsed, selectedEntry]
      : collapsed
  const hidden = withCounts.length - shown.length

  return (
    <div role="group" aria-label="Filter by category" className="mt-6 flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={!selectedCategory}
        onClick={() => onSelect(undefined)}
        className={chipClass(!selectedCategory)}
      >
        All{total > 0 && <span className="opacity-60">{total}</span>}
      </button>
      {shown.map(({ category, count }) => {
        const active = category.slug === selectedCategory
        return (
          <button
            key={category.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(active ? undefined : category.slug)}
            className={chipClass(active)}
          >
            {category.title}
            <span className="opacity-60">{count}</span>
          </button>
        )
      })}
      {(hidden > 0 || expanded) && withCounts.length > VISIBLE_CHIPS && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className={`${chipBase} border-dashed border-border text-muted-foreground hover:text-foreground hover:border-black`}
        >
          {expanded ? 'Show fewer' : `${hidden} more`}
        </button>
      )}
    </div>
  )
}
