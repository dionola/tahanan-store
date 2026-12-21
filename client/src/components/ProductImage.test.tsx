import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ProductImage } from './ProductImage'

describe('ProductImage', () => {
  it('falls back to the placeholder after a load error', () => {
    render(<ProductImage src="https://example.com/missing.jpg" alt="Missing product" />)
    const image = screen.getByAltText('Missing product') as HTMLImageElement

    fireEvent.error(image)

    expect(image.src).toContain('/placeholder.svg')
  })

  it('uses the placeholder when no source is provided', () => {
    render(<ProductImage alt="No image" />)
    expect((screen.getByAltText('No image') as HTMLImageElement).src).toContain('/placeholder.svg')
  })
})
