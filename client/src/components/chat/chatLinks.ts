import { formatCurrency } from '../../lib/currency'

/** Absolute storefront URLs from the agent become in-app paths so navigation never reloads. */
export function toAppPath(url: string | undefined, fallback = '/'): string {
  if (!url) return fallback
  if (url.startsWith('/')) return url
  try {
    const parsed = new URL(url)
    return `${parsed.pathname}${parsed.search}` || fallback
  } catch {
    return fallback
  }
}

export function formatMoney(value: string | number | undefined): string | null {
  if (value === undefined || value === null || value === '') return null
  return typeof value === 'number' ? formatCurrency(value) : value
}
