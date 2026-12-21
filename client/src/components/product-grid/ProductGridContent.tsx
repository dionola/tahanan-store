import { ProductCard } from "./ProductCard"
import { ProductListItem } from "./ProductListItem"
import type { Product, ProductVariant } from "../../types/product"
import type { ColorHint } from "../../types/variants"

interface ProductGridContentProps {
  products: Product[]
  viewMode: "grid" | "list"
  colorHint?: ColorHint
  isAuthenticated: boolean
  wishlistProductIds: Set<string>
  pendingCartProductIds: Set<string>
  onToggleWishlist: (event: React.MouseEvent, productId: string) => void
  onAddToCart: (product: Product, quantity?: number, variant?: ProductVariant) => void
}

export function ProductGridContent({
  products,
  viewMode,
  colorHint,
  isAuthenticated,
  wishlistProductIds,
  pendingCartProductIds,
  onToggleWishlist,
  onAddToCart,
}: ProductGridContentProps) {
  return (
    <div className={viewMode === "grid" ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-16" : "space-y-8"}>
      {products.map((product) =>
        viewMode === "grid" ? (
          <ProductCard
            key={`${product.id}-${colorHint?.family ?? ""}-${colorHint?.search ?? ""}`}
            product={product}
            colorHint={colorHint}
            isAuthenticated={isAuthenticated}
            isWishlisted={wishlistProductIds.has(product.id)}
            isAddingToCart={pendingCartProductIds.has(product.id)}
            onToggleWishlist={onToggleWishlist}
            onAddToCart={onAddToCart}
          />
        ) : (
          <ProductListItem
            key={`${product.id}-${colorHint?.family ?? ""}-${colorHint?.search ?? ""}`}
            product={product}
            colorHint={colorHint}
            isAuthenticated={isAuthenticated}
            isWishlisted={wishlistProductIds.has(product.id)}
            isAddingToCart={pendingCartProductIds.has(product.id)}
            onToggleWishlist={onToggleWishlist}
            onAddToCart={onAddToCart}
          />
        )
      )}
    </div>
  )
}
