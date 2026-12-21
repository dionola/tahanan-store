import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ScrollToTop } from './ScrollToTop'

describe('ScrollToTop', () => {
  const scrollTo = vi.fn()
  beforeEach(() => vi.stubGlobal('scrollTo', scrollTo))
  afterEach(() => {
    vi.unstubAllGlobals()
    scrollTo.mockReset()
  })

  const open = (path: string) => {
    const router = createMemoryRouter([{ path: '*', element: <ScrollToTop /> }], { initialEntries: [path] })
    render(<RouterProvider router={router} />)
    scrollTo.mockClear()
    return router
  }

  it('stays put when a catalog filter rewrites the URL and drops the hash', async () => {
    const router = open('/#collection')
    await act(() => router.navigate('/?category=vases', { replace: true }))
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('goes to the top on a new page and when a link drops the hash', async () => {
    const router = open('/#collection')
    await act(() => router.navigate('/'))
    expect(scrollTo).toHaveBeenCalledTimes(1)
    await act(() => router.navigate('/product/vase'))
    expect(scrollTo).toHaveBeenCalledTimes(2)
  })
})
