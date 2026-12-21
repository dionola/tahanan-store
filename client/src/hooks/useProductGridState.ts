import { useEffect, useMemo, useRef, useState } from 'react'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import { useSearchParams } from 'react-router-dom'

import { getProducts } from '../services/products'
import { useDebouncedValue } from './useDebouncedValue'
import { addToWishlist, getWishlist, removeFromWishlist } from '../services/wishlists'
import { toast } from '../components/ui/toaster'
import type { ProductFilters as FilterType } from '../components/ProductFilters'
import { defaultVariant, type Product, type ProductVariant } from '../types/product'

type ViewMode = 'grid' | 'list'

interface UseProductGridStateArgs {
  isAuthenticated: boolean
  addItem: (productId: string, quantity?: number, variantId?: string) => Promise<void>
}

/** Keeps one filter and its URL parameter in step, so a filtered catalog can be shared and survives reload. */
function useUrlFilter(
  name: 'category' | 'color',
  value: string | undefined,
  setFilters: Dispatch<SetStateAction<FilterType>>,
  gridRef?: RefObject<HTMLDivElement | null>,
) {
  const [searchParams, setSearchParams] = useSearchParams()

  // URL -> filter (links, back/forward). Scrolls to the grid only when the URL made the change.
  useEffect(() => {
    const fromUrl = searchParams.get(name) ?? undefined
    if (fromUrl === value) return
    setFilters((prev) => ({ ...prev, [name]: fromUrl }))
    if (fromUrl && gridRef) {
      window.setTimeout(() => {
        gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 100)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // filter -> URL. Reads the live URL, so clearing both filters at once does not restore one.
  useEffect(() => {
    const current = new URLSearchParams(window.location.search)
    if ((current.get(name) ?? undefined) === value) return
    if (value) current.set(name, value)
    else current.delete(name)
    setSearchParams(current, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
}

export function useProductGridState({ isAuthenticated, addItem }: UseProductGridStateArgs) {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [total, setTotal] = useState<number | null>(null)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const [wishlistProductIds, setWishlistProductIds] = useState<Set<string>>(new Set())
  const [pendingCartProductIds, setPendingCartProductIds] = useState<Set<string>>(new Set())
  const [initialParams] = useSearchParams()
  const [filters, setFilters] = useState<FilterType>(() => ({
    category: initialParams.get('category') ?? undefined,
    color: initialParams.get('color') ?? undefined,
  }))
  const sentinelRef = useRef<HTMLDivElement>(null)
  const productGridRef = useRef<HTMLDivElement>(null)
  const requestId = useRef(0)
  const resettingRef = useRef(false)
  const debouncedSearch = useDebouncedValue(filters.search, 300)
  const effectiveFilters = useMemo(
    () => ({
      category: filters.category,
      color: filters.color,
      minPriceCentavos: filters.minPriceCentavos,
      maxPriceCentavos: filters.maxPriceCentavos,
      inStock: filters.inStock,
      sort: filters.sort,
      search: debouncedSearch,
    }),
    [
      filters.category,
      filters.color,
      filters.minPriceCentavos,
      filters.maxPriceCentavos,
      filters.inStock,
      filters.sort,
      debouncedSearch,
    ],
  )

  useUrlFilter('category', filters.category, setFilters, productGridRef)
  useUrlFilter('color', filters.color, setFilters)

  useEffect(() => {
    resettingRef.current = true
    setPage(1)
    setLoading(true)
    setProducts([])
    setTotal(null)
    setError(null)
  }, [effectiveFilters])

  useEffect(() => {
    // When filters change from page 2+, wait for the reset effect to move to page 1.
    if (resettingRef.current && page !== 1) return
    resettingRef.current = false

    const id = ++requestId.current
    const controller = new AbortController()
    const fetchProducts = async () => {
      if (page === 1) setLoading(true)
      else setIsLoadingMore(true)
      setError(null)
      try {
        const response = await getProducts(
          { ...effectiveFilters, page, limit: 20 },
          { signal: controller.signal },
        )
        if (id !== requestId.current) return
        setProducts((prev) => (page === 1 ? response.products : [...prev, ...response.products]))
        setHasMore(response.hasMore)
        setTotal(response.total)
      } catch (err) {
        if (controller.signal.aborted || id !== requestId.current) return
        setError(err instanceof Error ? err.message : 'Failed to load products')
      } finally {
        if (id === requestId.current) {
          setLoading(false)
          setIsLoadingMore(false)
        }
      }
    }
    void fetchProducts()
    return () => controller.abort()
  }, [effectiveFilters, page])

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore && !loading) {
          setPage((prev) => prev + 1)
        }
      },
      { threshold: 0.1 },
    )
    const currentSentinel = sentinelRef.current
    if (currentSentinel) observer.observe(currentSentinel)
    return () => {
      if (currentSentinel) observer.unobserve(currentSentinel)
    }
  }, [hasMore, isLoadingMore, loading])

  useEffect(() => {
    if (!isAuthenticated) {
      setWishlistProductIds(new Set())
      return
    }
    getWishlist()
      .then((items) => setWishlistProductIds(new Set(items.map((item) => item.productId))))
      .catch(() => undefined)
  }, [isAuthenticated])

  useEffect(() => {
    const handleHashChange = () => {
      if (window.location.hash === '#collection') {
        window.setTimeout(() => {
          productGridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 100)
      }
    }
    handleHashChange()
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const handleAddToCart = async (product: Product, quantity = 1, chosen?: ProductVariant) => {
    setPendingCartProductIds((prev) => new Set(prev).add(product.id))
    try {
      const variant = chosen ?? defaultVariant(product)
      await addItem(product.id, quantity, variant?.id)
      toast({
        title: 'Added to cart',
        description: `${product.name}${variant?.color ? `, ${variant.color},` : ''} has been added to your cart`,
        variant: 'success',
      })
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to add to cart',
        variant: 'destructive',
      })
    } finally {
      setPendingCartProductIds((prev) => {
        const next = new Set(prev)
        next.delete(product.id)
        return next
      })
    }
  }

  const handleToggleWishlist = async (event: React.MouseEvent, productId: string) => {
    event.preventDefault()
    event.stopPropagation()
    if (!isAuthenticated) {
      toast({
        title: 'Sign in required',
        description: 'Please sign in to use your wishlist',
        variant: 'default',
      })
      return
    }

    try {
      if (wishlistProductIds.has(productId)) {
        await removeFromWishlist(productId)
        setWishlistProductIds((prev) => {
          const next = new Set(prev)
          next.delete(productId)
          return next
        })
        toast({ title: 'Removed from wishlist', variant: 'success' })
      } else {
        await addToWishlist(productId)
        setWishlistProductIds((prev) => new Set(prev).add(productId))
        toast({ title: 'Added to wishlist', variant: 'success' })
      }
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to update wishlist',
        variant: 'destructive',
      })
    }
  }

  return {
    products,
    loading,
    error,
    filters,
    viewMode,
    wishlistProductIds,
    pendingCartProductIds,
    total,
    hasMore,
    isLoadingMore,
    sentinelRef,
    productGridRef,
    setFilters,
    setViewMode,
    handleAddToCart,
    handleToggleWishlist,
  }
}
