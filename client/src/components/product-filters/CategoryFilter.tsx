import type { Category } from '../../types/product'
import { type CategoryNode, categoryTree } from './facets'

interface CategoryFilterProps {
  categories: Category[]
  /** Products per category id, for the other filters in effect. */
  counts: Record<string, number>
  selectedCategory?: string
  onSelect: (slug: string | undefined) => void
}

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black'

/** Two levels: departments as tabs, then the product types of the chosen department. */
export function CategoryFilter({ categories, counts, selectedCategory, onSelect }: CategoryFilterProps) {
  const tree = categoryTree(categories, counts)
  const isInside = (node: CategoryNode) =>
    node.category.slug === selectedCategory || node.types.some((type) => type.category.slug === selectedCategory)
  const active = tree.find(isInside)
  const departments = tree.filter((node) => node.count > 0 || node === active)
  const types = active?.types.filter((type) => type.count > 0 || type.category.slug === selectedCategory) ?? []
  const total = tree.reduce((sum, node) => sum + node.count, 0)

  const tab = (selected: boolean) =>
    `shrink-0 whitespace-nowrap border-b-2 pb-3 pt-1 text-sm font-bold transition-colors ${focus} ${
      selected ? 'border-black' : 'border-transparent text-muted-foreground hover:text-foreground'
    }`
  const chip = (selected: boolean) =>
    `inline-flex h-9 items-center gap-2 border px-4 text-xs font-semibold transition-colors ${focus} ${
      selected ? 'border-black bg-black text-white' : 'border-border bg-background hover:border-black'
    }`

  return (
    <div className="mt-8">
      <div
        role="group"
        aria-label="Filter by department"
        className="flex gap-7 overflow-x-auto border-b border-border [scrollbar-width:none]"
      >
        <button type="button" aria-pressed={!selectedCategory} onClick={() => onSelect(undefined)} className={tab(!selectedCategory)}>
          All {total > 0 && <span className="ml-1 font-normal">{total}</span>}
        </button>
        {departments.map((node) => (
          <button
            key={node.category.id}
            type="button"
            aria-pressed={node === active}
            onClick={() => onSelect(node.category.slug)}
            className={tab(node === active)}
          >
            {node.category.title} <span className="ml-1 font-normal">{node.count}</span>
          </button>
        ))}
      </div>
      {active && types.length > 0 && (
        <div role="group" aria-label={`Types of ${active.category.title}`} className="mt-4 flex flex-wrap gap-2">
          {types.map(({ category, count }) => {
            const selected = category.slug === selectedCategory
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(selected ? active.category.slug : category.slug)}
                className={chip(selected)}
              >
                {category.title} <span className="font-normal">{count}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
