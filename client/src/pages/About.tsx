import { Info } from 'lucide-react'

export default function About() {
  return (
    <div className="max-w-[1400px] mx-auto px-6 py-12">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <Info className="w-8 h-8" />
          <h1 className="text-4xl font-bold uppercase tracking-tighter">About Tahanan</h1>
        </div>
        <p className="text-muted-foreground">Home essentials, chosen well</p>
      </div>

      <div className="max-w-2xl space-y-6 text-muted-foreground leading-relaxed">
        <p className="text-lg text-foreground">
          Tahanan is a home commerce platform built around durable, useful objects: textiles,
          lighting, tableware, and small furniture chosen for everyday life.
        </p>
        <p>
          Prices are shown in Philippine pesos and include 12% VAT. Delivery is quoted through
          Lalamove at checkout, with a flat-rate fallback for areas outside the serviceable zone.
        </p>
      </div>
    </div>
  )
}
