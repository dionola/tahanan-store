import { cn } from '../../lib/utils'
import type { Product, ProductVariant } from '../../types/product'
import { colorVariants, variantImages } from '../../types/variants'
import { ProductImage } from '../ProductImage'

interface VariantPickerProps {
  product: Product
  selected: ProductVariant | null
  onSelect: (variant: ProductVariant) => void
}

/** Color thumbnails when the product comes in several colors, plain option buttons otherwise. */
export function VariantPicker({ product, selected, onSelect }: VariantPickerProps) {
  const colors = colorVariants(product)
  return (
    <>
      {colors.length > 0 && (
        <div className="mt-8">
          <p className="mb-3 text-sm">
            <span className="font-bold">Color:</span> {selected?.color}
          </p>
          <div role="group" aria-label="Choose a color" className="flex flex-wrap gap-2">
            {colors.map((entry) => (
              <button
                key={entry.id}
                type="button"
                title={entry.color}
                aria-label={entry.stock === 0 ? `${entry.color}, out of stock` : entry.color}
                aria-pressed={entry.id === selected?.id}
                onClick={() => onSelect(entry)}
                className={cn(
                  'w-16 border-2 p-0.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black',
                  entry.id === selected?.id ? 'border-black' : 'border-transparent hover:border-black/30',
                )}
              >
                <span className="block aspect-square overflow-hidden bg-secondary">
                  <ProductImage
                    src={variantImages(product, entry)[0]}
                    alt=""
                    className={cn('h-full w-full object-cover', entry.stock === 0 && 'opacity-40')}
                  />
                </span>
                <span className="mt-0.5 block h-1.5" style={{ background: entry.swatch }} />
              </button>
            ))}
          </div>
        </div>
      )}

      {colors.length === 0 && product.variants.length > 1 && (
        <div className="mt-8">
          <p className="mb-3 text-sm font-bold">Option</p>
          <div className="flex flex-wrap gap-2">
            {product.variants.map((entry) => (
              <button
                key={entry.id}
                onClick={() => onSelect(entry)}
                className={cn(
                  'border px-4 py-2 text-xs font-bold uppercase tracking-widest transition-colors',
                  entry.id === selected?.id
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
    </>
  )
}
