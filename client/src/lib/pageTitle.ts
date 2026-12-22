import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const SITE = 'Tahanan'

const TITLES: Record<string, string> = {
  '/': 'Tahanan — Home essentials',
  '/orders': 'My orders',
  '/wishlist': 'Wishlist',
  '/checkout': 'Checkout',
  '/checkout/return': 'Order status',
  '/about': 'About us',
  '/shipping': 'Shipping',
  '/returns': 'Returns and refunds',
  '/contact': 'Contact us',
  '/faq': 'FAQ',
  '/privacy': 'Privacy Policy',
}

/** Title for a route; product pages set their own (useSeo), so they return null here. */
export function titleForPath(pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (path.startsWith('/product/')) return null
  const title = TITLES[path]
  if (!title) return `Page not found — ${SITE}`
  return path === '/' ? title : `${title} — ${SITE}`
}

export function usePageTitle(): void {
  const { pathname } = useLocation()
  useEffect(() => {
    const title = titleForPath(pathname)
    if (title) document.title = title
  }, [pathname])
}
