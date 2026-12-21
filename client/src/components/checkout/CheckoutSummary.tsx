import { Loader2 } from 'lucide-react'

import { formatCurrency } from '../../lib/currency'
import type { CartItem } from '../../services/customer'
import { toProduct } from '../../types/product'
import { variantImages } from '../../types/variants'
import { ProductImage } from '../ProductImage'
import { Button } from '../ui/button'

type CheckoutSummaryProps = {
  items: CartItem[]
  subtotalCentavos: number
  shippingLabel: string
  promoCode: string
  promoDiscountCentavos: number
  totalCentavos: number
  error: string | null
  submitting: boolean
  paymentMethod: 'paymongo' | 'stripe' | 'cod'
}

export function CheckoutSummary({
  items,
  subtotalCentavos,
  shippingLabel,
  promoCode,
  promoDiscountCentavos,
  totalCentavos,
  error,
  submitting,
  paymentMethod,
}: CheckoutSummaryProps) {
  return (
    <aside className="lg:col-span-5">
      <div className="border border-border p-6 space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-[0.3em] mb-4">Order summary</h2>
        {items.map((item) => {
          const product = toProduct(item.product)
          const variant = product.variants.find((entry) => String(entry.id) === String(item.variantId))
          return (
            <div key={item.id} className="flex gap-3">
              <ProductImage src={variantImages(product, variant)[0]} alt={product.name} className="w-14 h-16 object-cover" />
              <div className="flex-1 text-xs">
                <p className="font-bold uppercase">{product.name}</p>
                <p className="text-muted-foreground">{item.variantName} · ×{item.quantity}</p>
              </div>
              <p className="text-xs font-bold">{formatCurrency(item.unitPriceCentavos * item.quantity)}</p>
            </div>
          )
        })}
        <div className="border-t border-border pt-4 space-y-2 text-xs">
          <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(subtotalCentavos)}</span></div>
          <div className="flex justify-between"><span>Delivery</span><span>{shippingLabel}</span></div>
          {promoDiscountCentavos > 0 && (
            <div className="flex justify-between text-green-700">
              <span>Discount{promoCode ? ` (${promoCode})` : ''}</span>
              <span>-{formatCurrency(promoDiscountCentavos)}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-bold border-t border-border pt-3"><span>Total</span><span>{formatCurrency(totalCentavos)}</span></div>
          <p className="text-[10px] text-muted-foreground">VAT included. Apply a promo before continuing.</p>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <Button type="submit" disabled={submitting} className="w-full h-14 rounded-none uppercase tracking-[0.3em] text-xs">
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : paymentMethod === 'cod' ? 'Place COD order' : 'Continue to payment'}
        </Button>
      </div>
    </aside>
  )
}
