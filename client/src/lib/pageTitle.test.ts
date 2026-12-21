import { describe, expect, it } from 'vitest'

import { titleForPath } from './pageTitle'

describe('titleForPath', () => {
  it('gives every static route its own title', () => {
    const paths = ['/', '/orders', '/wishlist', '/checkout', '/checkout/return', '/about', '/shipping', '/returns', '/contact', '/faq']
    const titles = paths.map((path) => titleForPath(path))
    expect(new Set(titles).size).toBe(paths.length)
    expect(titleForPath('/faq')).toBe('FAQ — Tahanan')
    expect(titleForPath('/faq/')).toBe('FAQ — Tahanan')
  })

  it('leaves product pages to their own SEO title and titles unknown routes', () => {
    expect(titleForPath('/product/abaca-basket')).toBeNull()
    expect(titleForPath('/nope')).toBe('Page not found — Tahanan')
  })
})
