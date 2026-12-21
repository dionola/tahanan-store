import { Truck } from 'lucide-react'

export default function Shipping() {
  return (
    <div className="max-w-[1400px] mx-auto px-6 py-12">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <Truck className="w-8 h-8" />
          <h1 className="text-4xl font-bold uppercase tracking-tighter">Shipping</h1>
        </div>
        <p className="text-muted-foreground">Metro Manila and provincial delivery</p>
      </div>

      <div className="max-w-2xl space-y-8 text-muted-foreground leading-relaxed">
        <section>
          <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">Delivery options</h2>
          <p>
            Delivery is a flat PHP 120 anywhere in the Philippines, and free on orders of PHP 3,000
            or more. Lalamove quotes are shown at checkout for serviceable addresses instead of the
            flat rate. Cash on delivery is available up to PHP 5,000 with no extra fee. We currently
            ship within the Philippines only.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">Processing time</h2>
          <p>
            Orders are prepared within one working day after payment. Metro Manila deliveries
            usually arrive in 1–3 working days, other Luzon provinces in 3–5, Visayas and Mindanao
            in 5–7, and remote islands in 7–10 working days. Couriers deliver Monday to Saturday.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-bold uppercase tracking-tight text-foreground mb-3">Tracking</h2>
          <p>
            Once a booking is confirmed, the order timeline in your account shows the Lalamove
            status and tracking number.
          </p>
        </section>
      </div>
    </div>
  )
}
