import { Check } from 'lucide-react'

import { COLOR_FAMILIES } from '../../lib/colors'

interface ColorFilterProps {
  /** Products per color family, for the category in effect. */
  counts: Record<string, number>
  selectedColor?: string
  onSelect: (color: string | undefined) => void
}

const LIGHT = new Set(['White', 'Beige', 'Clear', 'Silver', 'Gold', 'Pink', 'Yellow'])

/** Color swatches. Choosing one filters the catalog and opens every card on that color. */
export function ColorFilter({ counts, selectedColor, onSelect }: ColorFilterProps) {
  const shown = COLOR_FAMILIES.filter(({ name }) => (counts[name] ?? 0) > 0 || name === selectedColor)
  if (shown.length === 0) return null
  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3" role="group" aria-label="Filter by color">
      <span className="text-sm font-bold">Color</span>
      <div className="flex flex-wrap gap-2">
        {shown.map(({ name, swatch }) => {
          const selected = name === selectedColor
          return (
            <button
              key={name}
              type="button"
              title={`${name} (${counts[name] ?? 0})`}
              aria-label={`${name}, ${counts[name] ?? 0} products`}
              aria-pressed={selected}
              onClick={() => onSelect(selected ? undefined : name)}
              className="grid h-9 w-9 place-items-center rounded-full border border-transparent transition-colors hover:border-black/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-black aria-pressed:border-black"
            >
              <span
                className="grid h-7 w-7 place-items-center rounded-full border border-black/15"
                style={{ background: swatch }}
              >
                {selected && <Check className={`h-4 w-4 ${LIGHT.has(name) ? 'text-black' : 'text-white'}`} />}
              </span>
            </button>
          )
        })}
      </div>
      {selectedColor && <span className="text-sm text-muted-foreground">{selectedColor}</span>}
    </div>
  )
}
