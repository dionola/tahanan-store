const phpFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Amounts are stored as integer centavos everywhere in the app. */
export function formatCurrency(amountCentavos: number): string {
  return phpFormatter.format(amountCentavos / 100)
}

export function centavosToPesos(amountCentavos: number): number {
  return amountCentavos / 100
}
