import { ChevronDown, Search, X } from 'lucide-react'

import type { Category } from '../../types/product'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { getCategoryIcon } from './categoryIcons'

interface CategoryFilterProps {
  categories: Category[]
  selectedCategory?: string
  categorySearch: string
  isOpen: boolean
  dropdownRef: React.RefObject<HTMLDivElement | null>
  onToggleOpen: () => void
  onSearchChange: (value: string) => void
  onToggleCategory: (slug: string) => void
  onClearCategories: () => void
}

export function CategoryFilter({
  categories,
  selectedCategory,
  categorySearch,
  isOpen,
  dropdownRef,
  onToggleOpen,
  onSearchChange,
  onToggleCategory,
  onClearCategories,
}: CategoryFilterProps) {
  const filtered = categories.filter((category) =>
    category.title.toLowerCase().includes(categorySearch.toLowerCase()),
  )
  const selected = categories.find((category) => category.slug === selectedCategory)

  return (
    <div className="space-y-4">
      <Label className="text-[10px] font-bold uppercase tracking-widest">Category</Label>
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={onToggleOpen}
          className="w-full flex items-center justify-between px-3 py-2 h-9 rounded-none border border-border bg-background text-xs uppercase font-bold tracking-widest hover:bg-secondary transition-colors"
        >
          <span className={selected ? '' : 'text-muted-foreground'}>
            {selected ? selected.title : 'All Categories'}
          </span>
          <ChevronDown className={`w-4 h-4 transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
        </button>
        {isOpen && (
          <div className="absolute bottom-full left-0 right-0 mb-1 bg-background border border-border shadow-lg z-50 max-h-[300px] overflow-hidden flex flex-col">
            <div className="p-2 border-b border-border">
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search categories..."
                  value={categorySearch}
                  onChange={(event) => onSearchChange(event.target.value)}
                  className="pl-8 h-8 text-xs rounded-none border-border"
                />
              </div>
            </div>
            <div className="overflow-y-auto max-h-[250px]">
              {selectedCategory && (
                <button
                  type="button"
                  onClick={onClearCategories}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-secondary transition-colors flex items-center gap-2 text-muted-foreground"
                >
                  <X className="w-4 h-4 shrink-0" />
                  <span>Clear All</span>
                </button>
              )}
              {filtered.length === 0 ? (
                <div className="px-3 py-2 text-xs text-muted-foreground">No categories found</div>
              ) : (
                filtered.map((category) => {
                  const Icon = getCategoryIcon(category.title)
                  const isSelected = selectedCategory === category.slug
                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => onToggleCategory(category.slug)}
                      className={`w-full text-left px-3 py-2 text-xs hover:bg-secondary transition-colors flex items-center gap-2 ${isSelected ? 'bg-secondary' : ''}`}
                    >
                      <div className={`w-4 h-4 border border-border flex items-center justify-center shrink-0 ${isSelected ? 'bg-black border-black' : ''}`}>
                        {isSelected && <span className="text-white text-[10px]">✓</span>}
                      </div>
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{category.title}</span>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
