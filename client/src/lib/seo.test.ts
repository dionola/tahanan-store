import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'

import { useSeo } from './seo'

afterEach(() => {
  cleanup()
  document.head.innerHTML = ''
  document.title = ''
})

describe('useSeo', () => {
  it('sets the title, description and social tags', () => {
    renderHook(() =>
      useSeo({
        title: 'Abaca Basket — Tahanan',
        description: 'Woven by hand',
        image: 'https://cdn.example.com/basket.png',
      }),
    )

    expect(document.title).toBe('Abaca Basket — Tahanan')
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      'Woven by hand',
    )
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
      'https://cdn.example.com/basket.png',
    )
    expect(document.head.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe(
      'website',
    )
  })

  it('adds product structured data and removes it on unmount', () => {
    const { unmount } = renderHook(() =>
      useSeo({
        title: 'Product',
        jsonLd: { '@type': 'Product', name: 'Basket' },
      }),
    )

    const script = document.head.querySelector('script[type="application/ld+json"]')
    expect(script?.textContent).toContain('"Product"')
    expect(document.head.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe(
      'product',
    )

    unmount()
    expect(document.head.querySelector('script[type="application/ld+json"]')).toBeNull()
  })
})
