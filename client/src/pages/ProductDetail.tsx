import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Heart, Loader2, Minus, Plus } from 'lucide-react'

import { Button } from '../components/ui/button'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from '../components/ui/carousel'
import { toast } from '../components/ui/toaster'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { ProductImage } from '../components/ProductImage'
import { formatCurrency } from '../lib/currency'
import { cn } from '../lib/utils'
import { useSeo } from '../lib/seo'
import { getProduct } from '../services/products'
import { addToWishlist, getWishlist, removeFromWishlist } from '../services/wishlists'
import { defaultVariant, type Product, type ProductVariant } from '../types/product'
import { ProductReviews } from '../components/product/ProductReviews'

function Skeleton() {
  return (
    <div className="max-w-[1400px] mx-auto px-6 py-12 animate-pulse">
      <div className="h-4 w-32 bg-secondary mb-12" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-16">
        <div className="lg:col-span-7 aspect-[3/4] bg-secondary" />
        <div className="lg:col-span-5 space-y-6">
          <div className="h-12 w-4/5 bg-secondary" />
          <div className="h-8 w-32 bg-secondary" />
          <div className="h-32 w-full bg-secondary" />
        </div>
      </div>
    </div>
  )
}

export default function ProductDetail() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const [api, setApi] = useState<CarouselApi>()
  const [current, setCurrent] = useState(0)
  const [quantity, setQuantity] = useState(1)
  const [product, setProduct] = useState<Product | null>(null)
  const [variant, setVariant] = useState<ProductVariant | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isInWishlist, setIsInWishlist] = useState(false)
  const [wishlistPending, setWishlistPending] = useState(false)
  const [cartPending, setCartPending] = useState(false)
  const { addItem } = useCart()
  const { isAuthenticated } = useAuth()

  useEffect(() => {
    if (!slug) return
    setLoading(true)
    setError(null)
    getProduct(slug)
      .then((next) => {
        setProduct(next)
        setVariant(defaultVariant(next) ?? null)
        setQuantity(1)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load product'))
      .finally(() => setLoading(false))
  }, [slug])

  useEffect(() => {
    if (!isAuthenticated || !product) return
    getWishlist()
      .then((items) => setIsInWishlist(items.some((item) => item.productId === product.id)))
      .catch(() => undefined)
  }, [isAuthenticated, product])

  useEffect(() => {
    if (!api) return
    setCurrent(api.selectedScrollSnap())
    api.on('select', () => setCurrent(api.selectedScrollSnap()))
  }, [api])

  const images = useMemo(() => {
    if (!product) return []
    return product.images.length > 0 ? product.images.map((image) => image.url) : [product.mainImage]
  }, [product])

  const price = variant?.priceCentavos ?? product?.price ?? 0
  const stock = variant?.stock ?? 0

  const seo = useMemo(
    () =>
      product
        ? {
            title: `${product.name} — Tahanan`,
            description: product.description,
            image: product.mainImage,
            jsonLd: {
              '@context': 'https://schema.org',
              '@type': 'Product',
              name: product.name,
              description: product.description,
              image: product.images.map((image) => image.url),
              offers: {
                '@type': 'Offer',
                priceCurrency: 'PHP',
                price: (price / 100).toFixed(2),
                availability:
                  stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              },
            },
          }
        : { title: 'Product — Tahanan' },
    [product, price, stock],
  )
  useSeo(seo)

  const handleAddToCart = async () => {
    if (!product || !variant) return
    setCartPending(true)
    try {
      await addItem(product.id, quantity, variant.id)
      toast({
        title: 'Added to cart',
        description: `${quantity} × ${product.name} (${variant.name})`,
        variant: 'success',
      })
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to add to cart',
        variant: 'destructive',
      })
    } finally {
      setCartPending(false)
    }
  }

  const handleToggleWishlist = async () => {
    if (!product) return
    if (!isAuthenticated) {
      toast({ title: 'Sign in required', description: 'Sign in to use your wishlist', variant: 'default' })
      return
    }
    setWishlistPending(true)
    try {
      if (isInWishlist) {
        await removeFromWishlist(product.id)
        setIsInWishlist(false)
        toast({ title: 'Removed from wishlist', variant: 'success' })
      } else {
        await addToWishlist(product.id)
        setIsInWishlist(true)
        toast({ title: 'Added to wishlist', variant: 'success' })
      }
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to update wishlist',
        variant: 'destructive',
      })
    } finally {
      setWishlistPending(false)
    }
  }

  if (loading) return <Skeleton />

  if (error || !product) {
    return (
      <div className="max-w-[1400px] mx-auto px-6 py-24 text-center">
        <p className="text-destructive mb-6">{error || 'Product not found'}</p>
        <Button onClick={() => navigate('/')}>Back to Home</Button>
      </div>
    )
  }

  return (
    <div className="max-w-[1400px] mx-auto px-6 py-12">
      <button
        onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] mb-12 hover:opacity-50 transition-opacity"
      >
        <ArrowLeft className="w-3 h-3" />
        Back to Catalog
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-16">
        <div className="lg:col-span-7 space-y-6">
          <Carousel setApi={setApi} className="w-full">
            <CarouselContent>
              {images.map((image, index) => (
                <CarouselItem key={`${image}-${index}`}>
                  <div className="aspect-[3/4] bg-secondary overflow-hidden">
                    <ProductImage
                      src={image}
                      alt={`${product.name} — view ${index + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </CarouselItem>
              ))}
            </CarouselContent>
            <CarouselPrevious className="left-4 h-12 w-12 rounded-none border-none bg-background/80 hover:bg-background" />
            <CarouselNext className="right-4 h-12 w-12 rounded-none border-none bg-background/80 hover:bg-background" />
          </Carousel>

          {images.length > 1 && (
            <div className="flex gap-4">
              {images.map((image, index) => (
                <button
                  key={`${image}-thumb-${index}`}
                  type="button"
                  aria-label={`Show image ${index + 1} of ${images.length}`}
                  aria-current={current === index ? 'true' : undefined}
                  onClick={() => api?.scrollTo(index)}
                  className={cn(
                    'w-24 aspect-[3/4] bg-secondary overflow-hidden border-2 transition-all duration-300',
                    current === index ? 'border-black' : 'border-transparent opacity-50 grayscale',
                  )}
                >
                  <ProductImage src={image} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between py-4">
          <div>
            <div className="flex items-center gap-4 mb-8">
              <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-muted-foreground">
                {product.category?.title ?? 'Catalog'}
              </span>
              {product.brand && (
                <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-muted-foreground">
                  {product.brand.name}
                </span>
              )}
            </div>

            <div className="flex items-start justify-between mb-6">
              <h1 className="text-6xl font-bold uppercase tracking-tighter leading-[0.9] flex-1">
                {product.name}
              </h1>
              {isAuthenticated && (
                <button
                  onClick={handleToggleWishlist}
                  disabled={wishlistPending}
                  className="p-3 hover:bg-secondary transition-colors ml-4 disabled:cursor-wait"
                  aria-label={isInWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
                >
                  {wishlistPending ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <Heart className={`w-6 h-6 ${isInWishlist ? 'fill-red-500 text-red-500' : ''}`} />
                  )}
                </button>
              )}
            </div>

            <p className="text-3xl font-bold tracking-tighter mb-4">{formatCurrency(price)}</p>
            {product.compareAtCentavos && product.compareAtCentavos > price && (
              <p className="text-sm text-muted-foreground line-through mb-8">
                {formatCurrency(product.compareAtCentavos)}
              </p>
            )}

            <p className="text-sm text-muted-foreground leading-relaxed border-t border-border pt-8">
              {product.description}
            </p>

            {product.variants.length > 1 && (
              <div className="mt-8">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] mb-3">Variant</p>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((entry) => (
                    <button
                      key={entry.id}
                      onClick={() => {
                        setVariant(entry)
                        setQuantity(1)
                      }}
                      className={cn(
                        'border px-4 py-2 text-xs font-bold uppercase tracking-widest transition-colors',
                        entry.id === variant?.id
                          ? 'border-black bg-black text-white'
                          : 'border-border hover:border-black',
                        entry.stock === 0 && 'opacity-40',
                      )}
                      disabled={entry.stock === 0}
                    >
                      {entry.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-8 flex items-center justify-between border-y border-border py-6">
              <span className="text-[10px] font-bold uppercase tracking-[0.2em]">Quantity</span>
              <div className="flex items-center gap-8">
                <button onClick={() => setQuantity(Math.max(1, quantity - 1))} aria-label="Decrease quantity">
                  <Minus className="w-4 h-4" />
                </button>
                <span className="text-lg font-bold w-4 text-center">{quantity}</span>
                <button
                  onClick={() => setQuantity(Math.min(stock, quantity + 1))}
                  aria-label="Increase quantity"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="mt-8">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground mb-4">
              {stock > 0 ? `${stock} in stock` : 'Out of stock'}
            </p>
            <Button
              onClick={handleAddToCart}
              disabled={stock === 0 || cartPending}
              className="w-full rounded-none h-16 text-xs font-bold uppercase tracking-[0.4em] bg-black hover:bg-zinc-900 text-white disabled:bg-zinc-300"
            >
              {cartPending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : stock > 0 ? (
                'Add to Shopping Bag'
              ) : (
                'Currently Unavailable'
              )}
            </Button>
          </div>
        </div>
      </div>
      <ProductReviews productId={Number(product.id)} isAuthenticated={isAuthenticated} />
    </div>
  )
}
