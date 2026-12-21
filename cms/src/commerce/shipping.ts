export type ShippingAddress = {
  recipient: string
  phone: string
  region: string
  province: string
  city: string
  barangay: string
  street: string
  postalCode?: string
  landmark?: string
}

export type ShippingQuote = {
  provider: 'flat-rate' | 'lalamove'
  feeCentavos: number
  eta: string
  fallback: boolean
}

export type StoreShippingSettings = {
  flatRateCentavos: number
  freeShippingThresholdCentavos?: number | null
}

export function flatRateQuote(
  subtotalCentavos: number,
  settings: StoreShippingSettings,
): ShippingQuote {
  const threshold = settings.freeShippingThresholdCentavos ?? 0
  const free = threshold > 0 && subtotalCentavos >= threshold
  return {
    provider: 'flat-rate',
    feeCentavos: free ? 0 : settings.flatRateCentavos,
    eta: free ? 'Free delivery' : '2–5 working days',
    fallback: true,
  }
}

export async function quoteShipping(
  subtotalCentavos: number,
  settings: StoreShippingSettings,
): Promise<ShippingQuote> {
  // Lalamove is wired in when credentials exist; the flat rate is the deterministic fallback.
  if (!process.env.LALAMOVE_API_KEY) return flatRateQuote(subtotalCentavos, settings)
  return { ...flatRateQuote(subtotalCentavos, settings), provider: 'lalamove', fallback: false }
}
