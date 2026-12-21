import { useState } from "react"
import { Link } from "react-router-dom"
import { Heart, Loader2 } from "lucide-react"
import { ProductImage } from "../ProductImage"
import { ProductStatusBadge } from "../ProductStatusBadge"
import { formatCurrency } from "../../lib/currency"
import type { Product, ProductVariant } from "../../types/product"
import { type ColorHint, colorVariants, pickVariant, productPath, variantImages } from "../../types/variants"
import { ColorDots } from "./ColorDots"

interface ProductCardProps {
  product: Product
  /** Color the shopper filtered by or typed; the card opens on it. */
  colorHint?: ColorHint
  isAuthenticated: boolean
  isWishlisted: boolean
  isAddingToCart: boolean
  onToggleWishlist: (event: React.MouseEvent, productId: string) => void
  onAddToCart: (product: Product, quantity?: number, variant?: ProductVariant) => void
}

export function ProductCard({
  product,
  colorHint,
  isAuthenticated,
  isWishlisted,
  isAddingToCart,
  onToggleWishlist,
  onAddToCart,
}: ProductCardProps) {
  const [chosen, setChosen] = useState<ProductVariant>()
  const variant = chosen ?? pickVariant(product, colorHint)
  const image = variantImages(product, variant)[0]
  const inStock = variant ? variant.stock > 0 : product.inStock
  return (
    <div className="group block">
      <Link to={productPath(product, variant)} className="block">
        <div className="aspect-[3/4] overflow-hidden bg-secondary mb-6 relative group/image">
          <ProductImage
            src={image}
            alt={variant?.color ? `${product.name}, ${variant.color}` : product.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-all duration-700 ease-out"
          />
          <ProductStatusBadge statuses={product.statuses || []} />
          {isAuthenticated && (
            <button
              onClick={(event) => onToggleWishlist(event, product.id)}
              className={`absolute top-4 right-4 transition-all cursor-pointer ${
                isWishlisted
                  ? "p-0 group-hover/image:p-2 group-hover/image:bg-background/80 group-hover/image:backdrop-blur-sm"
                  : "p-2 bg-background/80 backdrop-blur-sm"
              } hover:bg-background`}
              aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
            >
              <Heart
                className={`w-5 h-5 transition-all ${
                  isWishlisted ? "fill-red-500 text-red-500 hover:scale-110 hover:opacity-80" : ""
                }`}
              />
            </button>
          )}
        </div>
        <div className="flex justify-between items-start">
          <div className="min-w-0 flex-1 pr-4">
            <h3 className="text-lg font-bold uppercase tracking-tight group-hover:underline decoration-2 underline-offset-4 line-clamp-2 min-h-[2.75rem] leading-snug">
              {product.name}
            </h3>
          </div>
          <p className="font-bold text-lg tracking-tighter flex-shrink-0">{formatCurrency(variant?.priceCentavos ?? product.price)}</p>
        </div>
      </Link>
      <ColorDots
        productName={product.name}
        variants={colorVariants(product)}
        selectedId={variant?.id}
        onSelect={setChosen}
      />
      <button
        onClick={(event) => {
          event.preventDefault()
          if (!inStock || isAddingToCart) return
          onAddToCart(product, 1, variant)
        }}
        disabled={!inStock || isAddingToCart}
        className="mt-4 w-full bg-black text-white px-4 py-2 text-xs font-bold uppercase tracking-widest hover:bg-zinc-800 transition-colors disabled:bg-zinc-300 disabled:text-zinc-500 disabled:cursor-not-allowed"
      >
        {isAddingToCart ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : inStock ? "Add to Cart" : "Out of Stock"}
      </button>
    </div>
  )
}
