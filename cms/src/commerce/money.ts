export function vatFromInclusive(totalCentavos: number, ratePercent: number): number {
  if (totalCentavos <= 0 || ratePercent <= 0) return 0
  const net = Math.round((totalCentavos * 100) / (100 + ratePercent))
  return totalCentavos - net
}

export function percentDiscount(subtotalCentavos: number, percent: number): number {
  if (subtotalCentavos <= 0 || percent <= 0) return 0
  return Math.min(subtotalCentavos, Math.round((subtotalCentavos * percent) / 100))
}

export function fixedDiscount(subtotalCentavos: number, amountCentavos: number): number {
  return Math.max(0, Math.min(subtotalCentavos, Math.round(amountCentavos)))
}

export function grandTotal(
  subtotalCentavos: number,
  discountCentavos: number,
  shippingCentavos: number,
): number {
  return Math.max(0, subtotalCentavos - discountCentavos) + shippingCentavos
}
