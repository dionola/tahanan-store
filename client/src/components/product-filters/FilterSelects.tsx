import { Label } from '../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { Switch } from '../ui/switch'

interface FilterSelectsProps {
  minPrice: string
  maxPrice: string
  selectedSort: string
  inStockOnly: boolean
  onMinPriceChange: (value: string) => void
  onMaxPriceChange: (value: string) => void
  onSortChange: (value: string) => void
  onStockChange: (checked: boolean) => void
}

export function FilterSelects({
  minPrice,
  maxPrice,
  selectedSort,
  inStockOnly,
  onMinPriceChange,
  onMaxPriceChange,
  onSortChange,
  onStockChange,
}: FilterSelectsProps) {
  return (
    <>
      <div className="space-y-4">
        <Label className="text-[10px] font-bold uppercase tracking-widest">Price Range (PHP)</Label>
        <div className="flex items-center gap-4">
          <input
            type="number"
            placeholder="Min"
            value={minPrice}
            className="flex h-9 w-full rounded-none border border-border bg-background px-3 py-1 text-xs uppercase shadow-xs transition-[color,box-shadow] outline-none"
            onChange={(event) => onMinPriceChange(event.target.value)}
          />
          <input
            type="number"
            placeholder="Max"
            value={maxPrice}
            className="flex h-9 w-full rounded-none border border-border bg-background px-3 py-1 text-xs uppercase shadow-xs transition-[color,box-shadow] outline-none"
            onChange={(event) => onMaxPriceChange(event.target.value)}
          />
        </div>
      </div>

      <div className="space-y-4">
        <Label htmlFor="sort-by" className="text-[10px] font-bold uppercase tracking-widest">Sort By</Label>
        <Select value={selectedSort} onValueChange={onSortChange}>
          <SelectTrigger id="sort-by" className="rounded-none border-border bg-background text-xs uppercase font-bold tracking-widest">
            <SelectValue placeholder="Latest" />
          </SelectTrigger>
          <SelectContent className="rounded-none border-border">
            <SelectItem value="newest" className="text-xs uppercase font-bold">Newest</SelectItem>
            <SelectItem value="price-asc" className="text-xs uppercase font-bold">Price: Low to High</SelectItem>
            <SelectItem value="price-desc" className="text-xs uppercase font-bold">Price: High to Low</SelectItem>
            <SelectItem value="name" className="text-xs uppercase font-bold">Name</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-4">
        <Label className="text-[10px] font-bold uppercase tracking-widest">Availability</Label>
        <div className="flex items-center gap-4 h-9">
          <Switch
            id="in-stock"
            checked={inStockOnly}
            className="data-[state=checked]:bg-black"
            onCheckedChange={onStockChange}
          />
          <Label htmlFor="in-stock" className="text-[10px] font-bold uppercase tracking-widest cursor-pointer">
            In Stock Only
          </Label>
        </div>
      </div>
    </>
  )
}
