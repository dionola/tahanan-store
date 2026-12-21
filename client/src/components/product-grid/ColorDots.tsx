import type { ProductVariant } from '../../types/product'

export const MAX_DOTS = 6

interface ColorDotsProps {
  productName: string
  variants: ProductVariant[]
  selectedId?: string
  onSelect: (variant: ProductVariant) => void
}

/** Color dots on a product card. Choosing one swaps the card's photo to that color. */
export function ColorDots({ productName, variants, selectedId, onSelect }: ColorDotsProps) {
  if (variants.length < 2) return <div className="h-6" aria-hidden="true" />
  const first = variants.slice(0, MAX_DOTS)
  const selected = variants.find((variant) => variant.id === selectedId)
  const shown = selected && !first.includes(selected) ? [...first.slice(0, MAX_DOTS - 1), selected] : first
  return (
    <div role="group" aria-label={`Colors of ${productName}`} className="flex h-6 items-center gap-1">
      {shown.map((variant) => (
        <button
          key={variant.id}
          type="button"
          title={variant.color}
          aria-label={variant.color}
          aria-pressed={variant.id === selectedId}
          onClick={() => onSelect(variant)}
          className="grid h-6 w-6 place-items-center rounded-full border border-transparent transition-colors hover:border-black/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-black aria-pressed:border-black"
        >
          <span
            className="h-4 w-4 rounded-full border border-black/15"
            style={{ background: variant.swatch ?? '#e5e5e5' }}
          />
        </button>
      ))}
      {variants.length > shown.length && (
        <span className="ml-1 text-xs text-muted-foreground">+{variants.length - shown.length}</span>
      )}
    </div>
  )
}
