import { RotateCcw } from 'lucide-react'

export default function Returns() {
  return (
    <div className="max-w-[1400px] mx-auto px-6 py-12">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <RotateCcw className="w-8 h-8" />
          <h1 className="text-4xl font-bold uppercase tracking-tighter">Returns</h1>
        </div>
        <p className="text-muted-foreground">Seven-day returns on unused items</p>
      </div>

      <div className="max-w-2xl space-y-8 text-muted-foreground leading-relaxed">
        <section>
          <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">Return window</h2>
          <p>
            Unused items in their original packaging can be returned within 7 days of delivery.
            Handmade pieces with natural variation are accepted unless the item is damaged.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">How to return</h2>
          <p>
            Contact support with your order number and reason. We will arrange a pickup or drop-off
            and confirm the refund method with you.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">Return shipping and exceptions</h2>
          <p>
            If you changed your mind, you pay the return shipping. For damaged, defective or wrong
            items, send photos within 7 days and we cover it. Opened candles, used linens and
            towels, and made-to-order items cannot be returned.
          </p>
        </section>
        <section id="warranty">
          <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">Warranty</h2>
          <p>Every item has a 6-month warranty against manufacturing defects.</p>
        </section>
        <section>
          <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">Refunds</h2>
          <p>
            Refunds are returned to the original payment method. GCash and Maya refunds usually
            settle within 3–5 working days; card refunds take 7–14 working days depending on the
            issuing bank, and COD refunds go by bank transfer or GCash in 5–7 working days.
          </p>
        </section>
      </div>
    </div>
  )
}
