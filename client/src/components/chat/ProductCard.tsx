import { useState } from 'react'
import { Check, Loader2, ShoppingBag } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useCart } from '../../contexts/CartContext'
import type { ChatProduct } from '../../lib/chatStream'
import { ProductImage } from '../ProductImage'
import { toAppPath } from './chatLinks'

export function ProductCard({ product }: { product: ChatProduct }) {
  const { addItem } = useCart()
  const [state, setState] = useState<'idle' | 'adding' | 'added' | 'failed'>('idle')
  const canAdd = product.inStock && product.id !== undefined && product.id !== null

  const add = async () => {
    setState('adding')
    try {
      await addItem(String(product.id), 1, product.variantId)
      setState('added')
    } catch {
      setState('failed')
    }
  }

  return (
    <li className="flex w-40 shrink-0 snap-start flex-col border border-border bg-background">
      <Link
        to={toAppPath(product.url, `/product/${product.slug}`)}
        aria-label={`${product.title}, ${product.price}${product.inStock ? '' : ', out of stock'}`}
        className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-black"
      >
        <div className="aspect-square overflow-hidden bg-secondary">
          <ProductImage
            src={product.image ?? undefined}
            alt=""
            className="h-full w-full object-cover transition-transform group-hover:scale-105"
          />
        </div>
        <div className="space-y-1 p-2">
          <p className="line-clamp-2 min-h-[2rem] text-[11px] font-bold uppercase leading-tight tracking-wider">
            {product.title}
          </p>
          {product.color && <p className="text-[10px] text-muted-foreground">{product.color}</p>}
          <p className="text-xs">
            <span className="font-bold">{product.price}</span>
            {product.compareAtPrice && (
              <span className="ml-1 text-[10px] text-muted-foreground line-through">{product.compareAtPrice}</span>
            )}
          </p>
          <p
            className={`text-[9px] uppercase tracking-widest ${product.inStock ? 'text-green-700' : 'text-muted-foreground'}`}
          >
            {product.inStock ? 'In stock' : 'Out of stock'}
          </p>
        </div>
      </Link>
      <button
        type="button"
        onClick={() => void add()}
        disabled={!canAdd || state === 'adding' || state === 'added'}
        aria-label={`Add ${product.title} to bag`}
        className="mt-auto flex h-9 items-center justify-center gap-1 border-t border-border bg-black text-[10px] font-bold uppercase tracking-widest text-white disabled:bg-secondary disabled:text-muted-foreground"
      >
        {state === 'adding' && <Loader2 className="h-3 w-3 animate-spin" />}
        {state === 'added' && <Check className="h-3 w-3" />}
        {state === 'idle' && <ShoppingBag className="h-3 w-3" />}
        {state === 'added' ? 'Added' : state === 'failed' ? 'Try again' : 'Add to bag'}
      </button>
    </li>
  )
}

export function ProductCards({ products }: { products: ChatProduct[] }) {
  if (products.length === 0) return null
  return (
    <ul
      aria-label="Suggested products"
      className="-mx-1 mt-2 flex snap-x gap-2 overflow-x-auto px-1 pb-2"
    >
      {products.map((product) => (
        <ProductCard key={product.slug} product={product} />
      ))}
    </ul>
  )
}
