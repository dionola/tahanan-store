import { useEffect, useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'

import { getCategories, getFacets, type ProductFacet } from '../services/categories'
import type { Category } from '../types/product'
import { CategoryFilter } from './product-filters/CategoryFilter'
import { ColorFilter } from './product-filters/ColorFilter'
import { countCategories, countColors } from './product-filters/facets'
import { FilterSelects } from './product-filters/FilterSelects'
import { Input } from './ui/input'

function useSyncedValue<T>(
  value: T | undefined,
  setValue: Dispatch<SetStateAction<T>>,
  fallback: T,
) {
  useEffect(() => {
    setValue(value ?? fallback)
  }, [value, fallback, setValue])
}

function useSyncedPrice(
  value: number | undefined,
  setValue: Dispatch<SetStateAction<string>>,
) {
  useEffect(() => {
    setValue((previous) => {
      if (value === undefined) return ''
      if (previous && Math.round(Number(previous) * 100) === value) return previous
      return String(value / 100)
    })
  }, [value, setValue])
}

export interface ProductFilters {
  search?: string
  minPriceCentavos?: number
  maxPriceCentavos?: number
  inStock?: boolean
  sort?: 'newest' | 'price-asc' | 'price-desc' | 'name'
  category?: string
  color?: string
}

type Props = {
  onFilterChange: (filters: ProductFilters) => void
  initialCategory?: string
  currentFilters?: ProductFilters
  defaultOpen?: boolean
}

// The panel composes many independent controls; splitting it would add prop plumbing.
// eslint-disable-next-line complexity
export function ProductFilters({
  onFilterChange,
  initialCategory,
  currentFilters,
  defaultOpen = false,
}: Props) {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const [categories, setCategories] = useState<Category[]>([])
  const [facets, setFacets] = useState<ProductFacet[]>([])
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(
    currentFilters?.category ?? initialCategory,
  )
  const [searchValue, setSearchValue] = useState(currentFilters?.search ?? '')
  const [minPrice, setMinPrice] = useState(
    currentFilters?.minPriceCentavos ? String(currentFilters.minPriceCentavos / 100) : '',
  )
  const [maxPrice, setMaxPrice] = useState(
    currentFilters?.maxPriceCentavos ? String(currentFilters.maxPriceCentavos / 100) : '',
  )
  const [selectedSort, setSelectedSort] = useState<NonNullable<ProductFilters['sort']>>(currentFilters?.sort ?? 'newest')
  const [inStockOnly, setInStockOnly] = useState(currentFilters?.inStock ?? false)

  useEffect(() => {
    getCategories()
      .then(setCategories)
      .catch(() => setCategories([]))
    getFacets()
      .then(setFacets)
      .catch(() => setFacets([]))
  }, [])

  useEffect(() => {
    setSelectedCategory(currentFilters?.category ?? initialCategory)
  }, [currentFilters?.category, initialCategory])

  useSyncedValue(currentFilters?.search, setSearchValue, '')
  useSyncedPrice(currentFilters?.minPriceCentavos, setMinPrice)
  useSyncedPrice(currentFilters?.maxPriceCentavos, setMaxPrice)
  useSyncedValue(currentFilters?.sort, setSelectedSort, 'newest')
  useSyncedValue(currentFilters?.inStock, setInStockOnly, false)

  const color = currentFilters?.color
  const categoryCounts = useMemo(() => countCategories(facets, color), [facets, color])
  const colorCounts = useMemo(
    () => countColors(facets, categories, selectedCategory),
    [facets, categories, selectedCategory],
  )
  const hasFilters = Boolean(
    color || selectedCategory || minPrice || maxPrice || inStockOnly || searchValue,
  )
  const clearAll = () =>
    onFilterChange({
      search: undefined,
      category: undefined,
      color: undefined,
      minPriceCentavos: undefined,
      maxPriceCentavos: undefined,
      inStock: undefined,
    })

  const selectCategory = (slug: string | undefined) => {
    setSelectedCategory(slug)
    onFilterChange({ category: slug })
  }

  return (
    <div className="mb-12 border-b border-border pb-8">
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="relative flex-1 min-w-[300px]">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search Catalog..."
            aria-label="Search catalog"
            value={searchValue}
            className="pl-12 h-12 rounded-none border-none bg-secondary text-xs uppercase font-bold tracking-widest focus-visible:ring-0"
            onChange={(event) => {
              setSearchValue(event.target.value)
              onFilterChange({ search: event.target.value || undefined })
            }}
          />
        </div>

        <button
          onClick={() => setIsOpen((open) => !open)}
          aria-expanded={isOpen}
          className="flex items-center gap-3 px-6 h-12 bg-black text-white text-[10px] font-bold uppercase tracking-[0.2em] hover:bg-zinc-800 transition-colors"
        >
          <SlidersHorizontal className="w-4 h-4" />
          Price and sort
        </button>
      </div>

      <CategoryFilter
        categories={categories}
        counts={categoryCounts}
        selectedCategory={selectedCategory}
        onSelect={selectCategory}
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <ColorFilter
          counts={colorCounts}
          selectedColor={color}
          onSelect={(next) => onFilterChange({ color: next })}
        />
        {hasFilters && (
          <button type="button" onClick={clearAll} className="h-9 text-sm font-semibold underline underline-offset-4">
            Clear all filters
          </button>
        )}
      </div>

      {isOpen && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mt-8 p-8 bg-secondary animate-in fade-in slide-in-from-top-4 duration-300">
          <FilterSelects
            minPrice={minPrice}
            maxPrice={maxPrice}
            selectedSort={selectedSort}
            inStockOnly={inStockOnly}
            onMinPriceChange={(value) => {
              setMinPrice(value)
              onFilterChange({ minPriceCentavos: value ? Math.round(Number(value) * 100) : undefined })
            }}
            onMaxPriceChange={(value) => {
              setMaxPrice(value)
              onFilterChange({ maxPriceCentavos: value ? Math.round(Number(value) * 100) : undefined })
            }}
            onSortChange={(value) => {
              setSelectedSort(value as NonNullable<ProductFilters['sort']>)
              onFilterChange({ sort: value as ProductFilters['sort'] })
            }}
            onStockChange={(checked) => {
              setInStockOnly(checked)
              onFilterChange({ inStock: checked || undefined })
            }}
          />
        </div>
      )}
    </div>
  )
}
