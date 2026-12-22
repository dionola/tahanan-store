import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, Loader2, ShoppingCart, Trash2 } from 'lucide-react'

import { Button } from '../components/ui/button'
import { toast } from '../components/ui/toaster'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { ProductImage } from '../components/ProductImage'
import { formatCurrency } from '../lib/currency'
import {
  getWishlist,
  removeFromWishlist,
  type WishlistItem,
} from '../services/wishlists'
import { defaultVariant, toProduct } from '../types/product'

export default function Wishlist() {
  const [items, setItems] = useState<WishlistItem[]>([])
  const [loading, setLoading] = useState(true)
  const [pendingRemove, setPendingRemove] = useState<string | null>(null)
  const [pendingCart, setPendingCart] = useState<string | null>(null)
  const { addItem } = useCart()
  const { isAuthenticated, setSignInOpen } = useAuth()

  useEffect(() => {
    if (!isAuthenticated) {
      setItems([])
      setLoading(false)
      return
    }
    getWishlist()
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false))
  }, [isAuthenticated])

  const handleRemove = async (productId: string) => {
    setPendingRemove(productId)
    try {
      setItems(await removeFromWishlist(productId))
      toast({ title: 'Removed from wishlist', variant: 'success' })
    } catch {
      toast({ title: 'Error', description: 'Failed to remove from wishlist', variant: 'destructive' })
    } finally {
      setPendingRemove(null)
    }
  }

  const handleAddToCart = async (item: WishlistItem) => {
    const product = toProduct(item.product)
    const variant = defaultVariant(product)
    if (!variant) return
    setPendingCart(product.id)
    try {
      await addItem(product.id, 1, variant.id)
      toast({ title: 'Added to cart', variant: 'success' })
    } catch {
      toast({ title: 'Error', description: 'Failed to add to cart', variant: 'destructive' })
    } finally {
      setPendingCart(null)
    }
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-[1400px] mx-auto px-6 py-24 text-center">
        <Heart className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
        <h1 className="text-2xl font-bold mb-4">Sign in to see your wishlist</h1>
        <div className="flex justify-center gap-3">
          <Button onClick={() => setSignInOpen(true)}>Sign in</Button>
          <Button asChild variant="outline"><Link to="/">Back to the catalog</Link></Button>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-[1400px] mx-auto px-6 py-12">
      <div className="mb-12">
        <div className="flex items-center gap-3 mb-2">
          <Heart className="w-8 h-8" />
          <h1 className="text-4xl font-bold uppercase tracking-tighter">Wishlist</h1>
        </div>
        <p className="text-muted-foreground">Your saved items</p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="border border-border h-96 bg-secondary/40" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-24">
          <Heart className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
          <p className="text-muted-foreground mb-6">Your wishlist is empty</p>
          <Link to="/">
            <Button variant="outline">Browse the catalog</Button>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {items.map((item) => {
            const product = toProduct(item.product)
            return (
              <div key={product.id} className="border border-border overflow-hidden group">
                <Link to={`/product/${product.slug}`}>
                  <ProductImage
                    src={product.mainImage}
                    alt={product.name}
                    className="w-full aspect-[3/4] object-cover group-hover:scale-105 transition-transform"
                  />
                </Link>
                <div className="p-4">
                  <Link to={`/product/${product.slug}`}>
                    <h3 className="font-bold uppercase mb-2 hover:underline">{product.name}</h3>
                  </Link>
                  <p className="text-lg font-bold mb-4">{formatCurrency(product.price)}</p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleAddToCart(item)}
                      disabled={pendingCart === product.id || pendingRemove === product.id || !product.inStock}
                      className="flex-1"
                    >
                      {pendingCart === product.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          <ShoppingCart className="w-4 h-4 mr-2" />
                          Add to Cart
                        </>
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleRemove(product.id)}
                      disabled={pendingRemove === product.id || pendingCart === product.id}
                      aria-label="Remove from wishlist"
                    >
                      {pendingRemove === product.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
